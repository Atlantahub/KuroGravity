/**
 * @fileoverview 折甲楔 · SunderWedge 品牌钛金徽标与新对话开局居中 8 秒原画透明动画控制器。
 *
 * 设计要点：
 * 1. 顶栏胶囊与悬浮卡片采用内联 2x Retina 透明微缩钛金尖楔图标（零网络等待，离线/退楔态亦可即时渲染）；
 * 2. 18.56 MB 透明 APNG (`wedge-clear-motion.png`, 120帧 / 8.0秒单轮) 通过本地 `:50100/__agarmor_asset/`
 *    后台流式预取为共享内存 `ArrayBuffer`，每次触发时生成一次性 `Blob URL` 强制 Chromium 从第 0 帧起播，
 *    完整播放 8 秒后柔和消隐并立即 `revokeObjectURL` 释放句柄；
 * 3. 全程 `pointer-events: none`，严格对齐右侧主对话视口水平中轴线，且仅在「楔入中」开启新对话或手动点击「进楔」时触发，
 *    日常点击左侧栏切换历史旧会话绝不误闪。
 */

import { h, patchAttr, patchClasses } from '../../core/domPatch.js';

export const SUNDERWEDGE_MINI_ICON_DATA_URI =
  'data:image/png;base64,' +
  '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';

const MOTION_DURATION_MS = 8000;
const MOTION_FADE_START_MS = 7620;
const MOTION_TOTAL_MS = 8160;
const DEFAULT_DIVERT_PORT = 50100;

let sharedMotionBytes = null;
let sharedMotionFetching = null;

function ensureMotionPrefetched(port = DEFAULT_DIVERT_PORT) {
  if (sharedMotionBytes || typeof fetch !== 'function') {
    return Promise.resolve(sharedMotionBytes);
  }
  if (sharedMotionFetching) return sharedMotionFetching;
  const targetPort = Number(port) > 0 ? Number(port) : DEFAULT_DIVERT_PORT;
  const url = `http://127.0.0.1:${targetPort}/__agarmor_asset/wedge-clear-motion.png`;
  sharedMotionFetching = fetch(url, { method: 'GET', mode: 'cors', cache: 'force-cache' })
    .then((res) => (res && res.ok ? res.arrayBuffer() : null))
    .then((buf) => {
      if (buf && buf.byteLength > 1024) {
        sharedMotionBytes = buf;
      }
      return sharedMotionBytes;
    })
    .catch(() => null)
    .finally(() => {
      sharedMotionFetching = null;
    });
  return sharedMotionFetching;
}

export function createSunderWedgeMiniLogoEl({ className = '' } = {}) {
  return h('img', {
    className: className ? `wm-armor-logo ${className}` : 'wm-armor-logo',
    src: SUNDERWEDGE_MINI_ICON_DATA_URI,
    alt: '',
    draggable: 'false',
    decoding: 'async',
    'aria-hidden': 'true',
  });
}

export function createSunderWedgeLaunchController({
  portalShadow,
  getLeftSidebarRightEdge,
  getTelemetry,
  extractRouteId,
  onPulseTopbar,
} = {}) {
  const glowEl = h('div', { className: 'wm-sw-launch-glow', 'aria-hidden': 'true' });
  const motionImgEl = h('img', {
    className: 'wm-sw-launch-img',
    alt: '',
    draggable: 'false',
    decoding: 'async',
  });
  const stageEl = h(
    'div',
    {
      className: 'wm-sw-launch-stage',
      hidden: true,
      'aria-hidden': 'true',
      'data-agy-zh-guard': '1',
    },
    [glowEl, motionImgEl]
  );

  if (portalShadow && typeof portalShadow.appendChild === 'function') {
    portalShadow.appendChild(stageEl);
  }

  let disposed = false;
  let activeObjectUrl = '';
  let fadeTimer = null;
  let hideTimer = null;
  let prefetchTimer = null;
  let lastTriggeredAtMs = 0;
  let lastSidebarNavAtMs = 0;

  function resolveCurrentPort() {
    const p = Number(getTelemetry?.()?.agarmorProxy?.port || DEFAULT_DIVERT_PORT);
    return Number.isInteger(p) && p >= 1 && p <= 65535 ? p : DEFAULT_DIVERT_PORT;
  }

  function isWedgeEngaged() {
    const ag = getTelemetry?.()?.agarmorProxy;
    if (!ag || !ag.alive) return false;
    return ag.enabled !== false && ag.mode !== 'passthrough';
  }

  function revokeActiveObjectUrl() {
    if (!activeObjectUrl) return;
    try {
      URL.revokeObjectURL?.(activeObjectUrl);
    } catch {}
    activeObjectUrl = '';
  }

  function clearTimers() {
    if (fadeTimer) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

  function syncStageCenterPosition() {
    if (disposed || typeof window === 'undefined') return;
    const vw = Number(window.innerWidth || 1280);
    const vh = Number(window.innerHeight || 800);
    const navRight = Math.max(0, Number(getLeftSidebarRightEdge?.(vw) || 0));
    const cx = Math.round(navRight + (vw - navRight) / 2);
    const cy = Math.round(vh * 0.46);
    stageEl.style.left = `${cx}px`;
    stageEl.style.top = `${cy}px`;
  }

  function stopAndHide() {
    clearTimers();
    patchClasses(stageEl, { 'is-playing': false, 'is-exiting': false });
    patchAttr(stageEl, 'hidden', true);
    try {
      motionImgEl.removeAttribute('src');
    } catch {}
    revokeActiveObjectUrl();
  }

  function play({ force = false } = {}) {
    if (disposed) return false;
    if (!force && !isWedgeEngaged()) return false;
    const now = Date.now();
    if (!force && now - lastTriggeredAtMs < 2200) return false;
    lastTriggeredAtMs = now;

    clearTimers();
    revokeActiveObjectUrl();
    syncStageCenterPosition();

    const port = resolveCurrentPort();
    let srcUrl = '';
    if (sharedMotionBytes && typeof Blob === 'function' && typeof URL?.createObjectURL === 'function') {
      try {
        activeObjectUrl = URL.createObjectURL(new Blob([sharedMotionBytes], { type: 'image/png' }));
        srcUrl = activeObjectUrl;
      } catch {
        srcUrl = '';
      }
    }
    if (!srcUrl) {
      srcUrl = `http://127.0.0.1:${port}/__agarmor_asset/wedge-clear-motion.png?t=${now}`;
      void ensureMotionPrefetched(port);
    }

    // 重置 src 强制每轮从 APNG 第 0 帧起播
    motionImgEl.removeAttribute('src');
    patchClasses(stageEl, { 'is-playing': false, 'is-exiting': false });
    patchAttr(stageEl, 'hidden', false);
    void stageEl.offsetWidth;
    motionImgEl.src = srcUrl;
    patchClasses(stageEl, { 'is-playing': true, 'is-exiting': false });

    fadeTimer = setTimeout(() => {
      fadeTimer = null;
      if (disposed) return;
      patchClasses(stageEl, { 'is-exiting': true });
      try {
        onPulseTopbar?.();
      } catch {}
    }, MOTION_FADE_START_MS);

    hideTimer = setTimeout(() => {
      hideTimer = null;
      if (disposed) return;
      stopAndHide();
    }, MOTION_TOTAL_MS);

    return true;
  }

  function isFreshConversationSurface() {
    if (typeof document === 'undefined') return false;
    const cid = String(extractRouteId?.() || '').trim();
    if (!cid) return true;
    try {
      const turns = document.querySelectorAll(
        '[data-testid="user-message"], [data-testid="agent-response"]'
      );
      return turns.length === 0;
    } catch {
      return false;
    }
  }

  function resolveComposerElement(target) {
    if (!target || typeof target.closest !== 'function') return null;
    return target.closest('textarea, [contenteditable="true"], [role="textbox"]');
  }

  function hasNonEmptyComposerText(composerEl) {
    if (!composerEl) return false;
    const raw =
      typeof composerEl.value === 'string'
        ? composerEl.value
        : String(composerEl.textContent || '');
    return raw.trim().length > 0;
  }

  function findActiveComposerOnPage() {
    if (typeof document === 'undefined') return null;
    const active = resolveComposerElement(document.activeElement);
    if (active) return active;
    try {
      return document.querySelector('textarea, [contenteditable="true"]');
    } catch {
      return null;
    }
  }

  const onCaptureKeyDown = (e) => {
    if (disposed || !e || e.defaultPrevented) return;
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) {
      return;
    }
    if (!isWedgeEngaged()) return;
    const composer = resolveComposerElement(e.target);
    if (!composer || !hasNonEmptyComposerText(composer)) return;
    if (!isFreshConversationSurface()) return;
    play({ force: false });
  };

  const onCaptureClick = (e) => {
    if (disposed || !e || !e.target || typeof e.target.closest !== 'function') return;
    // 点击左侧栏历史对话列表时记录时间戳，防止路由切换误判为新开对话
    const historyRow = e.target.closest(
      '[data-testid^="conversation-row-"], a[href*="/c/"]'
    );
    if (historyRow) {
      lastSidebarNavAtMs = Date.now();
      return;
    }
    if (!isWedgeEngaged() || !isFreshConversationSurface()) return;
    const btn = e.target.closest('button, [role="button"]');
    if (!btn) return;
    const composer = findActiveComposerOnPage();
    if (!composer || !hasNonEmptyComposerText(composer)) return;
    const composerBox = composer.closest(
      'form, [data-testid*="composer"], [class*="rounded-2xl"], [class*="rounded-xl"]'
    );
    if (composerBox && composerBox.contains(btn)) {
      // 排除附件/模型选择/语音等前置辅助按钮（通常含有菜单弹窗属性或位于输入区左侧）
      const ariaHasPopup = btn.getAttribute('aria-haspopup');
      if (ariaHasPopup === 'menu' || ariaHasPopup === 'listbox' || ariaHasPopup === 'dialog') {
        return;
      }
      const label = String(
        btn.getAttribute('aria-label') || btn.getAttribute('title') || btn.textContent || ''
      ).toLowerCase();
      if (/attach|upload|voice|mic|model|plus|\+|附件|上传|语音|模型/.test(label)) {
        return;
      }
      play({ force: false });
    }
  };

  function notifyRouteChanged(prevRouteId, nextRouteId) {
    if (disposed) return;
    const prev = String(prevRouteId || '').trim();
    const next = String(nextRouteId || '').trim();
    // 从欢迎空页（prev === ''）跃迁至全新会话 `/c/<uuid>` 时的自动兜底触发
    if (!prev && next && isWedgeEngaged()) {
      const now = Date.now();
      if (now - lastSidebarNavAtMs > 1800 && now - lastTriggeredAtMs > 3200) {
        play({ force: false });
      }
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener?.('keydown', onCaptureKeyDown, true);
    document.addEventListener?.('mousedown', onCaptureClick, true);
  }

  prefetchTimer = setTimeout(() => {
    prefetchTimer = null;
    if (!disposed) {
      void ensureMotionPrefetched(resolveCurrentPort());
    }
  }, 900);

  return {
    el: stageEl,
    play,
    syncPosition: syncStageCenterPosition,
    notifyRouteChanged,
    prefetch: () => ensureMotionPrefetched(resolveCurrentPort()),
    getDurationMs: () => MOTION_DURATION_MS,
    destroy() {
      if (disposed) return;
      disposed = true;
      if (prefetchTimer) {
        clearTimeout(prefetchTimer);
        prefetchTimer = null;
      }
      stopAndHide();
      if (typeof document !== 'undefined') {
        document.removeEventListener?.('keydown', onCaptureKeyDown, true);
        document.removeEventListener?.('mousedown', onCaptureClick, true);
      }
      try {
        stageEl.remove();
      } catch {}
    },
  };
}
