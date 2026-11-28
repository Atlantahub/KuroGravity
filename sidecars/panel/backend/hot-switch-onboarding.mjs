/**
 * @fileoverview 热切换账号后消除 Antigravity 初次引导确认弹窗的宿主注入表达式生成器。
 *
 * 采用“方案 C（源头预写 + 20 秒一次性兜底自动点击继续）”策略：
 * 1. 源头预写：在切号前/后通过 React Fiber 定位宿主 `storageService`，提前写入
 *    `agy.onboarding.lastLoginUsername` 与 `agy.onboarding.welcomeModalSeen`（保留原有
 *    `agy.onboarding.lastLoginIsGcpTos`，避免误覆盖 GCP 企业号状态）。
 * 2. 短时兜底：激活一个最多存活 20 秒（命中销毁）的 `MutationObserver` 窗口，
 *    一旦出现 `[data-testid="post-onboarding-terms-body"]`（覆盖普通版与 GCP 版），
 *    先临时透明消除闪烁并直接点击底部「继续 / Continue」完成原生提交；
 *    不改动任何遥测或邮件订阅复选框，若超时或失败必还原模态框可见性，永不藏死界面。
 */

const DEFAULT_GUARD_WINDOW_MS = 20000;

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
    ? Math.max(200, Math.min(120000, Math.round(parsedWindowMs)))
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
      if (storage && targetEmail) {
        try {
          prevEmail = storage.get('agy.onboarding.lastLoginUsername') ?? null;
          const prevIsGcpTos = storage.get('agy.onboarding.lastLoginIsGcpTos');
          storage.store('agy.onboarding.lastLoginUsername', targetEmail);
          try { storage.remove('jetski.onboarding.lastLoginUsername'); } catch {}
          if (prevIsGcpTos === undefined || prevIsGcpTos === null || prevIsGcpTos === '') {
            storage.store('agy.onboarding.lastLoginIsGcpTos', 'false');
            try { storage.remove('jetski.onboarding.lastLoginIsGcpTos'); } catch {}
          }
          if (storage.get('agy.onboarding.welcomeModalSeen') !== 'true') {
            storage.store('agy.onboarding.welcomeModalSeen', 'true');
            try { storage.remove('jetski.onboarding.welcomeModalSeen'); } catch {}
          }
          if (typeof storage.flush === 'function') {
            try { storage.flush(); } catch {}
          }
          prewritten = true;
        } catch {}
      }

      // 若之前已有未结束的热切号守卫，先彻底清理再重装，防止观察器叠加泄漏
      try {
        const prevGuard = window[GUARD_KEY];
        if (prevGuard && typeof prevGuard.cleanup === 'function') {
          prevGuard.cleanup(false);
        }
      } catch {}

      const hiddenStyles = new Map();
      let closed = false;
      let retryCount = 0;
      const MAX_RETRIES = 6;
      let verifyTimer = null;
      let expireTimer = null;
      let throttleTimer = null;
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

      const guardApi = {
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
        const ss = findStorageService();
        if (ss) {
          try {
            ss.store('agy.onboarding.welcomeModalSeen', 'true');
            try { ss.remove('jetski.onboarding.welcomeModalSeen'); } catch {}
            if (typeof ss.flush === 'function') ss.flush();
          } catch {}
        }
        const welcomeRoot = findModalRoot(welcomeEl);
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
            guardApi.cleanup(true);
            return;
          }
          retryCount += 1;
          if (retryCount >= MAX_RETRIES) {
            guardApi.cleanup(false);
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
      if (immediateHit && !document.querySelector('[data-testid="post-onboarding-terms-body"]')) {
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
            }, 30);
          });
          observer.observe(rootNode, { childList: true, subtree: true });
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
