/**
 * @fileoverview 热切换账号后消除 Antigravity 初次引导确认弹窗的宿主注入表达式生成器。
 *
 * 根因防护设计（消除“切号几分钟后延迟弹出「开始前的最后一步」”竞态）：
 * 1. 禁止在前端 React `userStatus` 原子（`rB.email`）尚未刷新为新邮箱前强行把
 *    `agy.onboarding.lastLoginUsername` 预写成 `targetEmail`：否则 `storageService.onDidChange`
 *    会立刻触发 `storage(targetEmail) !== rB(oldEmail)`（`account_changed`），在 `t=0s` 提前弹出旧号弹窗，
 *    而自动点击「继续」又会让 React `onAccept()` 把 `oldEmail` 重新写回 `storageService` 并销毁守卫；
 *    等 5~6 分钟后前端 `rB.email` 真正轮询刷新为 `targetEmail` 时，再次触发 `oldEmail !== targetEmail` 裸弹窗。
 * 2. 长周期多轮守卫（默认 30 分钟）：仅在弹窗已关闭且 `storageService` 中的 `lastLoginUsername`
 *    真正收敛为 `targetEmail` 后才销毁观察器；若中途消除了过渡态弹窗，重置重试计数继续驻留守卫。
 * 3. 切号完成后主动派发轻量 `focus` 事件催促前端提前同步最新账号状态，全程零复选框篡改、失败必还原可见性。
 */

const DEFAULT_GUARD_WINDOW_MS = 30 * 60 * 1000;
const MAX_GUARD_WINDOW_MS = 60 * 60 * 1000;

/**
 * 构造在 Antigravity 主窗口 / 聊天页面执行的自包含热切号引导抑制脚本。
 *
 * @param {string} targetEmail 目标切换账号邮箱
 * @param {{ guardWindowMs?: number }} [options]
 * @returns {string} 可通过 CDP `Runtime.evaluate` 执行的 JS 表达式
 */
export function buildHotSwitchOnboardingSuppressionExpr(
  targetEmail,
  { guardWindowMs = DEFAULT_GUARD_WINDOW_MS } = {}
) {
  const cleanEmail = String(targetEmail || '').trim().toLowerCase();
  const parsedWindowMs = Number(guardWindowMs);
  const safeGuardMs = Number.isFinite(parsedWindowMs)
    ? Math.max(200, Math.min(MAX_GUARD_WINDOW_MS, Math.round(parsedWindowMs)))
    : DEFAULT_GUARD_WINDOW_MS;

  return `(() => {
    try {
      const targetEmail = ${JSON.stringify(cleanEmail)};
      const guardWindowMs = ${JSON.stringify(safeGuardMs)};
      const GUARD_KEY = '__AGY_HOT_SWITCH_ONBOARDING_GUARD__';

      const cfg = typeof window !== 'undefined' &&
        window.__APP_CONFIG__ &&
        typeof window.__APP_CONFIG__ === 'object'
        ? window.__APP_CONFIG__
        : null;
      const title = String((typeof document !== 'undefined' && document?.title) || '');
      const isRemoteHost = Boolean(
        cfg?.isRemoteControl === true ||
        cfg?.isRemote === true ||
        cfg?.isSsh === true ||
        /^ssh/i.test(String(cfg?.connectionType || cfg?.windowMode || '')) ||
        cfg?.sshHost ||
        cfg?.sshHostName ||
        cfg?.remoteHost ||
        cfg?.remoteAuthority ||
        /\\[SSH:\\s*[^\\]]+\\]/i.test(title)
      );
      if (isRemoteHost) {
        return { ok: true, skipped: 'remote' };
      }

      function findStorageService() {
        try {
          if (typeof document === 'undefined') return null;
          const root = document.getElementById('root') || document.body?.firstElementChild;
          if (!root) return null;
          const fiberKey = Object.keys(root).find(
            (k) => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$')
          );
          if (!fiberKey) return null;
          const visited = new Set();
          const stack = [root[fiberKey]];
          let steps = 0;
          while (stack.length && steps < 4000) {
            const node = stack.pop();
            if (!node || visited.has(node)) continue;
            visited.add(node);
            steps += 1;
            const vals = [node.memoizedProps?.value, node.memoizedProps?.core, node.stateNode];
            for (let i = 0; i < vals.length; i += 1) {
              const v = vals[i];
              const cand = v?.storageService || v?.core?.storageService;
              if (
                cand &&
                typeof cand.get === 'function' &&
                typeof cand.store === 'function' &&
                typeof cand.remove === 'function'
              ) {
                return cand;
              }
            }
            if (node.child) stack.push(node.child);
            if (node.sibling) stack.push(node.sibling);
          }
        } catch {}
        return null;
      }

      const storage = findStorageService();
      let prewritten = false;
      let prevEmail = null;
      if (storage) {
        try {
          prevEmail = storage.get('agy.onboarding.lastLoginUsername') ?? null;
          const normPrev = String(prevEmail || '').trim().toLowerCase();
          // 仅预置 welcomeModalSeen，不提前篡改非空且与 targetEmail 不同的 lastLoginUsername，杜绝触发旧号反向回写竞态
          if (storage.get('agy.onboarding.welcomeModalSeen') !== 'true') {
            storage.store('agy.onboarding.welcomeModalSeen', 'true');
            try { storage.remove('jetski.onboarding.welcomeModalSeen'); } catch {}
            prewritten = true;
          }
          if (targetEmail && normPrev === targetEmail) {
            prewritten = true;
          }
          if (prewritten && typeof storage.flush === 'function') {
            try { storage.flush(); } catch {}
          }
        } catch {}
      }

      try {
        const prevGuard = window[GUARD_KEY];
        if (prevGuard && typeof prevGuard.cleanup === 'function') {
          prevGuard.cleanup(false);
        }
      } catch {}

      const hiddenStyles = new Map();
      let closed = false;
      let retryCount = 0;
      const MAX_RETRIES = 8;
      let verifyTimer = null;
      let expireTimer = null;
      let throttleTimer = null;
      const focusTimers = [];
      let observer = null;

      function hideModalRoot(el) {
        if (!el || !el.style) return;
        if (!hiddenStyles.has(el)) {
          hiddenStyles.set(el, {
            opacity: el.style.opacity || '',
            pointerEvents: el.style.pointerEvents || '',
          });
        }
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      }

      function restoreHidden() {
        for (const [el, orig] of hiddenStyles.entries()) {
          try {
            if (el && el.style) {
              el.style.opacity = orig.opacity;
              el.style.pointerEvents = orig.pointerEvents;
            }
          } catch {}
        }
        hiddenStyles.clear();
      }

      function findModalRoot(bodyEl) {
        let cur = bodyEl;
        let fixedCandidate = null;
        for (let depth = 0; cur && depth < 8 && cur !== document.body; depth += 1) {
          try {
            const pos = typeof window.getComputedStyle === 'function'
              ? window.getComputedStyle(cur)?.position
              : '';
            if (pos === 'fixed' || cur.style?.position === 'fixed') {
              fixedCandidate = cur;
            }
          } catch {}
          cur = cur.parentElement;
        }
        return (
          fixedCandidate ||
          (typeof bodyEl.closest === 'function' ? bodyEl.closest('[role="dialog"]') : null) ||
          bodyEl.parentElement ||
          bodyEl
        );
      }

      function isActionableConfirmBtn(btn, bodyEl) {
        if (!btn || typeof btn.click !== 'function') return false;
        if (bodyEl && typeof bodyEl.contains === 'function' && bodyEl.contains(btn)) return false;
        const testId = typeof btn.getAttribute === 'function' ? btn.getAttribute('data-testid') : '';
        if (testId === 'onboarding-back') return false;
        const ariaDisabled = typeof btn.getAttribute === 'function'
          ? btn.getAttribute('aria-disabled')
          : '';
        if (btn.disabled === true || ariaDisabled === 'true') return false;
        return true;
      }

      function findConfirmButton(modalRoot, bodyEl) {
        if (!modalRoot || typeof modalRoot.querySelectorAll !== 'function') return null;
        const allBtns = Array.from(modalRoot.querySelectorAll('button'));
        for (let i = 0; i < allBtns.length; i += 1) {
          const btn = allBtns[i];
          if (!isActionableConfirmBtn(btn, bodyEl)) continue;
          const label = String(btn.textContent || '').trim();
          if (/^(continue|继续)$/i.test(label)) return btn;
        }
        const siblingBtns = Array.from(modalRoot.querySelectorAll('.justify-end button'));
        for (let i = 0; i < siblingBtns.length; i += 1) {
          const btn = siblingBtns[i];
          if (isActionableConfirmBtn(btn, bodyEl)) return btn;
        }
        return null;
      }

      function isTargetEmailSettledInStorage() {
        if (!targetEmail) return true;
        const ss = findStorageService() || storage;
        if (!ss || typeof ss.get !== 'function') return false;
        try {
          const cur = String(ss.get('agy.onboarding.lastLoginUsername') || '').trim().toLowerCase();
          return cur === targetEmail;
        } catch {
          return false;
        }
      }

      const guardApi = {
        targetEmail,
        cleanup(dismissed = false) {
          if (closed) return;
          closed = true;
          if (verifyTimer !== null) {
            clearTimeout(verifyTimer);
            verifyTimer = null;
          }
          if (expireTimer !== null) {
            clearTimeout(expireTimer);
            expireTimer = null;
          }
          if (throttleTimer !== null) {
            clearTimeout(throttleTimer);
            throttleTimer = null;
          }
          while (focusTimers.length > 0) {
            clearTimeout(focusTimers.pop());
          }
          if (observer) {
            try { observer.disconnect(); } catch {}
            observer = null;
          }
          if (!dismissed) {
            restoreHidden();
          } else {
            hiddenStyles.clear();
          }
          try {
            if (window[GUARD_KEY] === guardApi) {
              delete window[GUARD_KEY];
            }
          } catch {
            window[GUARD_KEY] = undefined;
          }
        },
      };

      function handleWelcomeModal() {
        const welcomeEl = document.querySelector('[data-testid="post-onboarding-welcome-modal"]');
        if (!welcomeEl) return false;
        const ss = findStorageService() || storage;
        if (ss) {
          try {
            ss.store('agy.onboarding.welcomeModalSeen', 'true');
            try { ss.remove('jetski.onboarding.welcomeModalSeen'); } catch {}
            if (typeof ss.flush === 'function') ss.flush();
          } catch {}
        }
        const welcomeRoot = findModalRoot(welcomeEl);
        hideModalRoot(welcomeRoot);
        const btns = Array.from((welcomeRoot || welcomeEl).querySelectorAll('button'));
        const dismissBtn = btns.find((btn) => {
          if (!btn || typeof btn.click !== 'function' || btn.disabled) return false;
          const label = String(btn.textContent || '').trim();
          return /^(got it|get started|continue|close|dismiss|跳过|继续|知道了|开始使用)$/i.test(label);
        });
        if (dismissBtn) {
          try { dismissBtn.click(); } catch {}
        }
        return true;
      }

      function scheduleVerify() {
        if (closed || verifyTimer !== null) return;
        verifyTimer = setTimeout(() => {
          verifyTimer = null;
          if (closed) return;
          const stillThere = document.querySelector('[data-testid="post-onboarding-terms-body"]');
          if (!stillThere) {
            hiddenStyles.clear();
            retryCount = 0;
            // 仅当 storageService 已真正写入 targetEmail 时才卸载守卫；否则保持驻留以拦截后续延迟刷新的新号弹窗
            if (isTargetEmailSettledInStorage()) {
              guardApi.cleanup(true);
            }
            return;
          }
          retryCount += 1;
          if (retryCount >= MAX_RETRIES) {
            restoreHidden();
            retryCount = 0;
            return;
          }
          scanAndAct();
        }, 120);
      }

      let immediateDismissed = false;
      function scanAndAct() {
        if (closed || typeof document === 'undefined') return false;
        handleWelcomeModal();
        const bodyEl = document.querySelector('[data-testid="post-onboarding-terms-body"]');
        if (!bodyEl) return false;
        const modalRoot = findModalRoot(bodyEl);
        hideModalRoot(modalRoot);
        const confirmBtn = findConfirmButton(modalRoot, bodyEl);
        if (confirmBtn) {
          try {
            confirmBtn.click();
          } catch {}
        }
        scheduleVerify();
        return true;
      }

      window[GUARD_KEY] = guardApi;
      const immediateHit = scanAndAct();
      if (
        immediateHit &&
        !document.querySelector('[data-testid="post-onboarding-terms-body"]') &&
        isTargetEmailSettledInStorage()
      ) {
        immediateDismissed = true;
        guardApi.cleanup(true);
      }

      let guardArmed = false;
      if (!closed) {
        const rootNode = document.body || document.documentElement;
        if (rootNode && typeof MutationObserver === 'function') {
          observer = new MutationObserver(() => {
            if (closed || throttleTimer !== null) return;
            throttleTimer = setTimeout(() => {
              throttleTimer = null;
              scanAndAct();
            }, 24);
          });
          observer.observe(rootNode, { childList: true, subtree: true });
        }
        for (const delayMs of [350, 1800, 5000]) {
          const ft = setTimeout(() => {
            if (closed) return;
            try {
              window.dispatchEvent?.(new Event('focus'));
            } catch {}
          }, delayMs);
          focusTimers.push(ft);
        }
        expireTimer = setTimeout(() => {
          guardApi.cleanup(false);
        }, guardWindowMs);
        guardArmed = true;
      }

      return {
        ok: true,
        prewritten,
        prevEmail,
        nextEmail: targetEmail,
        guardArmed,
        immediateDismissed,
      };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'hot_switch_onboarding_eval_error',
      };
    }
  })()`;
}
