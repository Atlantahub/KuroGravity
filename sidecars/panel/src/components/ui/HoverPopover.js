/**
 * @fileoverview Reusable floating hover popover (`HoverPopover.js`) for
 * Context 5-channel injection details and Quota tooltips, compatible with both
 * standalone/sidecar documents and WindowOverlayShell ShadowRoots.
 */

import { h, patchAttr, patchClasses } from '../../core/domPatch.js';
import { attachCustomScrollbar } from './CustomScrollbar.js';

export function createHoverPopover({
  getHostEl,
  className = 'kg-hover-popover',
  maxWidth = 340,
  onCleanup = null,
  onHide = null,
} = {}) {
  const bodyEl = h('div', { className: 'kg-hover-popover-body' });
  const popEl = h(
    'div',
    {
      className: `kg-hover-popover ${className}`.trim(),
      role: 'tooltip',
      hidden: true,
      'data-agy-zh-guard': '1',
    },
    [bodyEl]
  );

  let mountedParent = null;
  let hideTimer = null;
  let isVisible = false;
  let pointerInside = false;
  let currentSig = '';
  let scrollbarHandle = null;

  function resolveContainer() {
    const host = typeof getHostEl === 'function' ? getHostEl() : null;
    if (host) {
      const root = typeof host.getRootNode === 'function' ? host.getRootNode() : null;
      if (root && root.host && root.appendChild) {
        const portal = root.querySelector?.('.wm-portal-root') || root;
        return portal;
      }
      if (host.ownerDocument?.body) return host.ownerDocument.body;
    }
    return typeof document !== 'undefined' ? document.body : null;
  }

  function ensureMounted() {
    const container = resolveContainer();
    if (!container) return false;
    if (popEl.parentNode !== container) {
      container.appendChild(popEl);
      mountedParent = container;
    }
    return true;
  }

  function cancelHide() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

  function hideImmediate() {
    cancelHide();
    if (!isVisible && popEl.hidden) return;
    isVisible = false;
    pointerInside = false;
    currentSig = '';
    patchAttr(popEl, 'hidden', true);
    patchClasses(popEl, { 'is-open': false });
    if (typeof onHide === 'function') onHide();
  }

  function scheduleHide(delayMs = 150) {
    cancelHide();
    hideTimer = setTimeout(() => {
      hideTimer = null;
      if (!pointerInside) hideImmediate();
    }, delayMs);
  }

  function positionNear(anchorEl, pointerX = null) {
    if (!anchorEl || typeof anchorEl.getBoundingClientRect !== 'function') return;
    const rect = anchorEl.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth || 1200 : 1200;
    const vh = typeof window !== 'undefined' ? window.innerHeight || 800 : 800;
    popEl.style.maxWidth = `${Math.min(maxWidth, Math.max(220, vw - 24))}px`;
    const popRect = popEl.getBoundingClientRect();
    const pw = Math.max(180, popRect.width || Math.min(maxWidth, 300));
    const ph = Math.max(48, popRect.height || 160);
    const margin = 10;

    let left =
      pointerX != null && Number.isFinite(pointerX)
        ? pointerX - pw * 0.35
        : rect.left + rect.width / 2 - pw / 2;
    left = Math.max(margin, Math.min(vw - pw - margin, left));

    // Prefer opening below anchor so hovered Context legend details never occlude top KPI cards or Cache TTL pill
    let top = rect.bottom + 8;
    if (top + ph > vh - margin && rect.top - ph - 8 >= margin) {
      top = rect.top - ph - 8;
    }
    if (top + ph > vh - margin) {
      top = Math.max(margin, vh - ph - margin);
    }

    popEl.style.left = `${Math.round(left)}px`;
    popEl.style.top = `${Math.round(top)}px`;
  }

  function show({ anchorEl, nodes, sig = '', pointerX = null } = {}) {
    if (!anchorEl || !ensureMounted()) return;
    cancelHide();
    if (sig !== currentSig) {
      currentSig = sig;
      if (scrollbarHandle) {
        scrollbarHandle.destroy?.();
        scrollbarHandle = null;
      }
      bodyEl.textContent = '';
      const list = Array.isArray(nodes) ? nodes : nodes ? [nodes] : [];
      for (const n of list) {
        if (n) bodyEl.appendChild(n);
      }
      const scrollList = bodyEl.querySelector?.('.ctx-detail-list, .quota-detail-list');
      if (scrollList && typeof attachCustomScrollbar === 'function') {
        try {
          scrollbarHandle = attachCustomScrollbar(scrollList, { compact: true });
        } catch {}
      }
    }
    isVisible = true;
    patchAttr(popEl, 'hidden', false);
    patchClasses(popEl, { 'is-open': true });
    positionNear(anchorEl, pointerX);
    scrollbarHandle?.refresh?.();
  }

  popEl.addEventListener('mouseenter', () => {
    pointerInside = true;
    cancelHide();
  });
  popEl.addEventListener('mouseleave', () => {
    pointerInside = false;
    scheduleHide(130);
  });

  function destroy() {
    hideImmediate();
    if (scrollbarHandle) {
      scrollbarHandle.destroy?.();
      scrollbarHandle = null;
    }
    if (popEl.parentNode) {
      popEl.parentNode.removeChild(popEl);
    }
    mountedParent = null;
  }

  if (typeof onCleanup === 'function') {
    onCleanup(destroy);
  }

  return {
    el: popEl,
    show,
    hide: hideImmediate,
    scheduleHide,
    cancelHide,
    isVisible: () => isVisible,
    destroy,
  };
}
