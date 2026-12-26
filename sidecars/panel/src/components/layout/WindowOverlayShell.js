/**
 * @fileoverview 主窗口双栖挂载外壳 (WindowOverlayShell.js).
 *
 * 采用「分离式双 Shadow Host」架构，彻底规避宿主顶栏层叠上下文 (`z-0` / `overflow: hidden`) 裁切与路由重绘卸载问题：
 * 1. `#ag-usage-monitor-capsule`：轻量顶栏胶囊，优先内嵌停靠至 `[class*="@container/titlebar"]` 右侧按钮组，
 *    支持四级迟滞宽度自适应折叠（`wide` -> `compact` -> `minimal` -> `ring-only`），找不到顶栏时自动回退至右上角固定定位；
 * 2. `#ag-usage-monitor-portal`：常驻 `document.body` 顶层的无遮挡浮层宿主，承载悬停速览卡与完整四标签 `App()` 监控面板，
 *    在宿主切换会话重建顶栏 DOM 时始终保持组件实例、滚动位置与动画状态不丢失。
 */

import {
  LOCAL_ENDPOINT_ID,
  WINDOW_BRIDGE_ENDPOINT_KEY,
  WINDOW_BRIDGE_KEY,
  WINDOW_OVERLAY_KEY,
  WINDOW_OVERLAY_METHODS,
  readInjectedWindowBridge,
} from '../../../shared/window-bridge-protocol.mjs';
import { App } from '../../App.js';
import { KuromiSuiteConsole } from '../../kuromi/SuiteConsole.js';
import {
  PANEL_SCALE_FACTORS,
  applyAppearanceToRoot,
  normalizeClientFontScale,
  resolveSettingsModernUi,
} from '../../core/appearance.js';
import {
  h,
  isEventInside,
  patchAttr,
  patchClasses,
  patchStyleVar,
  patchText,
} from '../../core/domPatch.js';
import { formatCountdown, formatMsCompact, formatPctNumber } from '../../core/formatters.js';
import { copyTextWithFeedback } from '../../core/fileExportClient.js';
import {
  normalizePromptCacheOverlayAlert,
} from '../../../shared/settings-normalization.mjs';
import {
  evaluatePromptCacheStatus,
  formatPromptCacheContextSummary,
  formatPromptCacheCountdown,
} from '../../../shared/telemetry-display-rules.mjs';
import {
  callSidecarApi,
  deliverCdpBridgeResponses,
  getWindowBridgeConfig,
} from '../../core/httpClient.js';
import { i18nStore, isEnglishLocale, setI18nLanguage, t } from '../../i18n/index.js';
import { createSvgIcon, patchSvgIcon } from '../../icons/SvgIcon.js';
import {
  buildCapsuleSlotContext,
  createCapsuleSlotNode,
  createComposerBottomBarNode,
  filterCapsuleSlotsForMountMode,
  patchCapsuleOdometerText,
  resolveMultiSessionCapsuleState,
  syncCapsuleSlotNodes,
  syncComposerBottomBarNode,
} from '../widgets/CapsuleBarWidget.js';
import { LiveActivityWidget } from '../widgets/LiveActivityWidget.js';
import {
  createSunderWedgeLaunchController,
  createSunderWedgeMiniLogoEl,
} from '../widgets/SunderWedgeLaunchFx.js';
import { createDynamicWidgetHost } from '../../registries/widgetRegistry.js';
import {
  DEFAULT_CLIENT_HOVER_MODULES,
  extractHostRouteCascadeId,
  fetchTelemetry,
  getDefaultCtxInspectorAgentId,
  isMacHostPlatform,
  normalizeClientComposerBottomAlign,
  normalizeClientComposerBottomStyle,
  normalizeClientComposerQuotaBarStyle,
  normalizeClientHoverModules,
  normalizeClientPopoverWidth,
  normalizeClientPopoverWidthMode,
  normalizeClientTopbarSlots,
  normalizeClientUpdateMode,
  normalizeClientWindowMountMode,
  resetTelemetryForEndpointSwitch,
  resolveHostRouteMatch,
  resolveOverlayCtxInspectorAgentId,
  resolveScopedConversation,
  selectConversation,
  startAsyncTelemetryLoop,
  stopAsyncTelemetryLoop,
  telemetryStore,
  triggerBridgeHostRelaunch,
  triggerPluginUpdate,
} from '../../store/telemetryStore.js';
import { uiStore } from '../../store/uiStore.js';

import {
  CAPSULE_HOST_ID,
  PORTAL_HOST_ID,
  TOPBAR_ACTIONS_HOST_ID,
  TOPBAR_ARMOR_HOST_ID,
  attachShadowStyles,
  computeCapsuleLayoutMode,
  findHostComposerTopTarget,
  findNativeTopRightAnchor,
  getLeftSidebarRightEdge,
  isIdeExtensionChatFrame,
  isImmediatelyAfterNode,
  isImmediatelyBeforeNode,
  readActiveComposerModelText,
  resolveActiveDockTarget,
  resolveTitlebarDockTarget,
} from './overlayHostAnchors.js';

const COMPOSER_QUOTA_HOST_ID = 'ag-composer-quota-bar';

export { computeCapsuleLayoutMode };


const FLOATING_CARD_WIDTH = 522;
const POPOVER_BASE_WIDTH = 540;
const POPOVER_MAX_AUTO_WIDTH = 960;
const MULTI_PANEL_WIDTH = 464;


export function mountWindowOverlay() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  // 先读取旧实例缓存的遥测快照与展开态（热升级时无缝承接数据与悬停状态，杜绝闪烁或关开），再安全卸载旧实例
  let carryOverTelemetry = null;
  let carryOverTooltipOpen = false;
  let carryOverPopoverOpen = false;
  let carryOverMultiHoverOpen = false;
  let carryOverMultiPinnedOpen = false;
  let carryOverPointer = null;
  try {
    const prevOv = window[WINDOW_OVERLAY_KEY];
    carryOverTelemetry = prevOv?.getTelemetrySnapshot?.() || null;
    carryOverTooltipOpen = Boolean(prevOv?.isHoverOpen?.());
    carryOverPopoverOpen = Boolean(prevOv?.isOpen?.());
    carryOverMultiHoverOpen = Boolean(prevOv?.isMultiHoverOpen?.());
    carryOverMultiPinnedOpen = Boolean(prevOv?.isMultiPinnedOpen?.());
    carryOverPointer = prevOv?.getLastPointer?.() || null;
    prevOv?.[WINDOW_OVERLAY_METHODS.dispose]?.();
  } catch {
    // 忽略旧实例卸载异常
  }
  try {
    document.getElementById(CAPSULE_HOST_ID)?.remove?.();
    document.getElementById(TOPBAR_ACTIONS_HOST_ID)?.remove?.();
    document.getElementById(TOPBAR_ARMOR_HOST_ID)?.remove?.();
    document.getElementById(PORTAL_HOST_ID)?.remove?.();
  } catch {
    // 忽略残留节点清理异常
  }

  const bridgeConfig = getWindowBridgeConfig();
  const bundleVersion = String(bridgeConfig?.bundleVersion || '');
  const stylesCss = String(bridgeConfig?.stylesCss || '');
  const activeBridgeEndpointId = String(
    bridgeConfig?.[WINDOW_BRIDGE_ENDPOINT_KEY] || LOCAL_ENDPOINT_ID
  );
  const reusableCarryOver =
    carryOverTelemetry &&
    String(carryOverTelemetry?.endpoint?.id || LOCAL_ENDPOINT_ID) === activeBridgeEndpointId
      ? carryOverTelemetry
      : null;
  const seedTelemetry =
    (bridgeConfig?.initialTelemetry && typeof bridgeConfig.initialTelemetry === 'object'
      ? bridgeConfig.initialTelemetry
      : null) || reusableCarryOver;
  if (bridgeConfig?.initialTelemetry) {
    delete bridgeConfig.initialTelemetry;
  }
  if (seedTelemetry) {
    setI18nLanguage(
      seedTelemetry?.settings?.language,
      seedTelemetry?.hostLocale || seedTelemetry?.windowBridge?.hostLocale || ''
    );
    telemetryStore.setState({
      telemetry: seedTelemetry,
      minuteTick: Math.floor(Date.now() / 30000),
      syncState: 'idle',
    });
  } else {
    const curTel = telemetryStore.getState().telemetry;
    setI18nLanguage(
      curTel?.settings?.language,
      curTel?.hostLocale || curTel?.windowBridge?.hostLocale || ''
    );
  }

  let disposed = false;
  let popoverOpen = false;
  let tooltipOpen = false;
  let multiOpen = false;
  let multiPinned = false;
  let hoverLeaveTimer = null;
  let multiLeaveTimer = null;
  let hasPointerCoords = Boolean(
    carryOverPointer &&
      Number.isFinite(carryOverPointer.x) &&
      Number.isFinite(carryOverPointer.y)
  );
  let lastPointerX = hasPointerCoords ? carryOverPointer.x : -1;
  let lastPointerY = hasPointerCoords ? carryOverPointer.y : -1;
  let layoutMode = 'wide';
  let observedTitlebar = null;
  let dockRafId = 0;
  let lastObservedRouteId = extractHostRouteCascadeId();

  function recordPointerCoords(e) {
    if (e && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      hasPointerCoords = true;
    }
  }

  function isPointerStillInCapsule() {
    if (!hasPointerCoords || document.hidden || !capsuleBtn.getBoundingClientRect) {
      return false;
    }
    const r = capsuleBtn.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    let rightBound = r.right;
    if (!isTopbarSplitMode && !topbarUpdateBtn.hasAttribute('hidden') && topbarUpdateBtn.getBoundingClientRect) {
      const ur = topbarUpdateBtn.getBoundingClientRect();
      if (ur.width > 0 && ur.height > 0) {
        rightBound = Math.max(rightBound, ur.right);
      }
    }
    return (
      lastPointerX >= r.left - 1 &&
      lastPointerX <= rightBound + 1 &&
      lastPointerY >= r.top - 1 &&
      lastPointerY <= r.bottom + 1
    );
  }

  function isPointerInMultiZone() {
    if (!hasPointerCoords || document.hidden || multiBtn.hasAttribute('hidden')) {
      return false;
    }
    const bridgePad = multiOpen ? 12 : 1;
    if (multiBtn.getBoundingClientRect) {
      const mr = multiBtn.getBoundingClientRect();
      if (
        mr.width > 0 &&
        mr.height > 0 &&
        lastPointerX >= mr.left - 1 &&
        lastPointerX <= mr.right + 1 &&
        lastPointerY >= mr.top - bridgePad &&
        lastPointerY <= mr.bottom + bridgePad
      ) {
        return true;
      }
    }
    if (multiOpen && multiPanelEl.getBoundingClientRect) {
      const pr = multiPanelEl.getBoundingClientRect();
      if (
        pr.width > 0 &&
        pr.height > 0 &&
        lastPointerX >= pr.left - 1 &&
        lastPointerX <= pr.right + 1 &&
        lastPointerY >= pr.top - 8 &&
        lastPointerY <= pr.bottom + 12
      ) {
        return true;
      }
    }
    return false;
  }

  function scheduleMultiHoverClose() {
    if (multiLeaveTimer) {
      clearTimeout(multiLeaveTimer);
    }
    multiLeaveTimer = setTimeout(() => {
      multiLeaveTimer = null;
      if (disposed || multiPinned || !multiOpen) return;
      let nativeHover = false;
      try {
        nativeHover = Boolean(
          multiBtn.matches?.(':hover') || multiPanelEl.matches?.(':hover')
        );
      } catch {
        nativeHover = false;
      }
      if (nativeHover || isPointerInMultiZone()) {
        return;
      }
      setMultiOpen(false);
    }, 90);
  }

  function inspectSessionInMonitor(cascadeId) {
    if (!cascadeId || cascadeId === 'current') return;
    uiStore.setState({
      activeView: 'overview',
      selectedAgentScope: 'all',
      ctxInspectorAgentId: getDefaultCtxInspectorAgentId(
        telemetryStore.getState().telemetry?.settings
      ),
    });
    void selectConversation(cascadeId);
    setMultiOpen(false);
    setPopoverOpen(true);
  }

  // --- 1. 创建顶栏/输入框双胶囊 Shadow Host（左：多会话实时信息；右：单会话指标胶囊） ---
  const capsuleHost = document.createElement('div');
  capsuleHost.id = CAPSULE_HOST_ID;
  capsuleHost.className = 'wm-capsule-host';
  capsuleHost.setAttribute('data-dock', 'fixed');
  capsuleHost.setAttribute('data-layout', layoutMode);
  // 隔离冒泡事件，防止嵌入输入框工具栏时点击或回车误触外层编辑框聚焦或表单提交
  capsuleHost.addEventListener?.('mousedown', (e) => e.stopPropagation?.());
  capsuleHost.addEventListener?.('click', (e) => e.stopPropagation?.());
  capsuleHost.addEventListener?.('keydown', (e) => {
    if (e?.key !== 'Escape') {
      e.stopPropagation?.();
    }
  });
  const capsuleShadow = capsuleHost.attachShadow({ mode: 'open' });
  attachShadowStyles(capsuleShadow, stylesCss, { slimCapsule: true });

  // 输入框挂载模式下，将「运行中」「重启」「新版本」保留在原顶栏位置的独立宿主
  const topbarActionsHost = document.createElement('div');
  topbarActionsHost.id = TOPBAR_ACTIONS_HOST_ID;
  topbarActionsHost.className = 'wm-capsule-host wm-topbar-actions-host';
  topbarActionsHost.setAttribute('data-dock', 'flow');
  topbarActionsHost.setAttribute('data-layout', 'wide');
  topbarActionsHost.addEventListener?.('mousedown', (e) => e.stopPropagation?.());
  topbarActionsHost.addEventListener?.('click', (e) => e.stopPropagation?.());
  topbarActionsHost.addEventListener?.('keydown', (e) => {
    if (e?.key !== 'Escape') {
      e.stopPropagation?.();
    }
  });
  const topbarActionsShadow = topbarActionsHost.attachShadow({ mode: 'open' });
  attachShadowStyles(topbarActionsShadow, stylesCss, { slimCapsule: true });
  let isTopbarSplitMode = false;
  let patchedTopbarActionToolbar = null;
  let patchedTopbarActionToolbarPrevMargin = '';

  // 顶栏居中独立「折甲楔 · SunderWedge」实时状态 HUD 宿主
  const topbarArmorHost = document.createElement('div');
  topbarArmorHost.id = TOPBAR_ARMOR_HOST_ID;
  topbarArmorHost.className = 'wm-capsule-host wm-topbar-armor-host';
  topbarArmorHost.setAttribute('data-dock', 'titlebar');
  topbarArmorHost.setAttribute('data-layout', 'wide');
  topbarArmorHost.setAttribute('data-agy-zh-guard', '1');
  topbarArmorHost.addEventListener?.('mousedown', (e) => e.stopPropagation?.());
  topbarArmorHost.addEventListener?.('click', (e) => e.stopPropagation?.());
  topbarArmorHost.addEventListener?.('keydown', (e) => {
    if (e?.key !== 'Escape') {
      e.stopPropagation?.();
    }
  });
  const topbarArmorShadow = topbarArmorHost.attachShadow({ mode: 'open' });
  attachShadowStyles(topbarArmorShadow, stylesCss, { slimCapsule: true });

  let armorHoverOpen = false;
  let armorHoverLeaveTimer = null;
  let isArmorReprobing = false;
  let isArmorToggling = false;
  let armorCompactMode = false;
  let patchedArmorTitlebarEl = null;
  let patchedArmorTitlebarPrevPos = '';

  function clearArmorHoverLeaveTimer() {
    if (armorHoverLeaveTimer) {
      clearTimeout(armorHoverLeaveTimer);
      armorHoverLeaveTimer = null;
    }
  }

  function scheduleArmorHoverClose() {
    clearArmorHoverLeaveTimer();
    armorHoverLeaveTimer = setTimeout(() => {
      armorHoverLeaveTimer = null;
      setArmorHoverOpen(false);
    }, 160);
  }

  function restorePatchedArmorTitlebarPosition() {
    if (!patchedArmorTitlebarEl) return;
    try {
      if (patchedArmorTitlebarEl.style) {
        patchedArmorTitlebarEl.style.position = patchedArmorTitlebarPrevPos;
      }
    } catch {}
    patchedArmorTitlebarEl = null;
    patchedArmorTitlebarPrevPos = '';
  }

  const armorLogoEl = createSunderWedgeMiniLogoEl({ className: 'wm-armor-top-logo' });
  const armorDot = h('span', { className: 'wm-multi-dot wm-armor-dot', 'aria-hidden': 'true' });
  const armorLabel = h('span', {
    className: 'wm-multi-label wm-armor-label',
    text: t('armor.checking'),
  });
  const armorBtn = h(
    'button',
    {
      type: 'button',
      className: 'wm-multi-btn wm-armor-btn',
      'data-agy-zh-guard': '1',
      'aria-label': t('armor.ariaHud'),
      onClick: async (e) => {
        e.stopPropagation();
        if (!popoverOpen && !multiPinned && !armorHoverOpen) {
          setArmorHoverOpen(true);
        }
        if (isArmorReprobing) return;
        isArmorReprobing = true;
        patchClasses(armorBtn, { 'is-probing': true });
        try {
          await fetchTelemetry({ force: true });
        } catch {
          // 忽略手动探活异常
        } finally {
          isArmorReprobing = false;
          patchClasses(armorBtn, { 'is-probing': false });
        }
      },
      onContextmenu: (e) => {
        e.preventDefault();
        e.stopPropagation();
        void fetchTelemetry({ force: true });
      },
      onMouseenter: (e) => {
        recordPointerCoords(e);
        clearArmorHoverLeaveTimer();
        if (!popoverOpen && !multiPinned) {
          if (multiOpen) setMultiOpen(false);
          if (tooltipOpen) setTooltipOpen(false);
          if (quotaHoverOpen) setQuotaHoverOpen(false);
          setArmorHoverOpen(true);
        }
      },
      onMouseleave: (e) => {
        recordPointerCoords(e);
        scheduleArmorHoverClose();
      },
    },
    [armorLogoEl, armorDot, armorLabel]
  );
  topbarArmorShadow.appendChild(armorBtn);

  // 对话输入栏上方独立「AI 额度条」Shadow Host（始终随选中模型动态切换当前池 5h / 周限额）
  const composerQuotaHost = document.createElement('div');
  composerQuotaHost.id = COMPOSER_QUOTA_HOST_ID;
  composerQuotaHost.className = 'wm-composer-quota-host';
  composerQuotaHost.setAttribute('data-quota-style', 'transparent');
  composerQuotaHost.setAttribute('data-agy-zh-guard', '1');
  composerQuotaHost.addEventListener?.('mousedown', (e) => e.stopPropagation?.());
  composerQuotaHost.addEventListener?.('click', (e) => e.stopPropagation?.());
  composerQuotaHost.addEventListener?.('keydown', (e) => {
    if (e?.key !== 'Escape') {
      e.stopPropagation?.();
    }
  });
  const composerQuotaShadow = composerQuotaHost.attachShadow({ mode: 'open' });
  attachShadowStyles(composerQuotaShadow, stylesCss, { slimCapsule: true });

  const quotaDotEl = h('span', { className: 'wm-cqb-dot', 'aria-hidden': 'true' });
  const quotaPoolNameEl = h('span', { className: 'wm-cqb-pool', text: 'Gemini' });
  const quotaFill5h = h('span', { className: 'wm-cqb-fill' });
  const quotaTrack5h = h('span', { className: 'wm-cqb-track' }, [quotaFill5h]);
  const quotaPct5h = h('span', { className: 'wm-cqb-pct', text: '--%' });
  const quotaReset5h = h('span', { className: 'wm-cqb-reset', hidden: true, text: '' });
  const quotaSeg5h = h('span', { className: 'wm-cqb-seg' }, [
    h('span', { className: 'wm-cqb-label', text: '5h' }),
    quotaTrack5h,
    quotaPct5h,
    quotaReset5h,
  ]);
  const quotaSepEl = h('span', { className: 'wm-cqb-sep', 'aria-hidden': 'true', text: '·' });
  const quotaLabelWk = h('span', { className: 'wm-cqb-label', text: t('quota.weeklyShort') });
  const quotaFillWk = h('span', { className: 'wm-cqb-fill' });
  const quotaTrackWk = h('span', { className: 'wm-cqb-track is-wk' }, [quotaFillWk]);
  const quotaPctWk = h('span', { className: 'wm-cqb-pct', text: '--%' });
  const quotaSegWk = h('span', { className: 'wm-cqb-seg' }, [
    quotaLabelWk,
    quotaTrackWk,
    quotaPctWk,
  ]);
  const quotaLeftEl = h('div', { className: 'wm-cqb-side is-left', 'data-agy-zh-guard': '1' }, [
    quotaDotEl,
    quotaPoolNameEl,
    quotaSeg5h,
  ]);
  const quotaRightEl = h('div', { className: 'wm-cqb-side is-right', 'data-agy-zh-guard': '1' }, [
    quotaSegWk,
  ]);
  const quotaBarEl = h(
    'div',
    {
      className: 'wm-cqb-bar',
      'data-agy-zh-guard': '1',
    },
    [quotaLeftEl, quotaSepEl, quotaRightEl]
  );
  composerQuotaShadow.appendChild(quotaBarEl);


  // 左侧无边框多会话实时触发按钮（固定预占宽度，不随运行数跳动）
  const multiDot = h('span', { className: 'wm-multi-dot' });
  const multiLabel = h('span', { className: 'wm-multi-label', text: t('capsule.multiZero') });
  const multiBtn = h(
    'button',
    {
      type: 'button',
      className: 'wm-multi-btn',
      'aria-label': t('capsule.ariaMulti'),
      'aria-expanded': 'false',
      onClick: (e) => {
        e.stopPropagation();
        if (multiOpen && multiPinned) {
          setMultiOpen(false);
        } else {
          setMultiOpen(true, { pinned: true });
        }
      },
      onContextmenu: (e) => {
        e.preventDefault();
        e.stopPropagation();
        void fetchTelemetry({ force: true });
      },
      onMouseenter: (e) => {
        recordPointerCoords(e);
        if (multiLeaveTimer) {
          clearTimeout(multiLeaveTimer);
          multiLeaveTimer = null;
        }
        if (!popoverOpen && !multiPinned) {
          setMultiOpen(true, { pinned: false });
        }
      },
      onMouseleave: (e) => {
        recordPointerCoords(e);
        if (!multiPinned) {
          scheduleMultiHoverClose();
        }
      },
    },
    [multiDot, multiLabel]
  );

  // 构建可复用的预占胶囊槽位节点（由 CapsuleBarWidget 共享创建，支持 1..5 项动态槽位）
  const capsuleSlots = [
    createCapsuleSlotNode(0, 'tps'),
    createCapsuleSlotNode(1, 'ttft'),
    createCapsuleSlotNode(2, 'context'),
    createCapsuleSlotNode(3, 'none'),
    createCapsuleSlotNode(4, 'none'),
  ];
  const capsuleSeps = [
    h('span', { className: 'wm-sep wm-sep-speed', 'data-sep-for-rank': '2' }),
    h('span', { className: 'wm-sep wm-sep-quota', 'data-sep-for-rank': '3' }),
    h('span', { className: 'wm-sep', 'data-sep-for-rank': '', hidden: true }),
    h('span', { className: 'wm-sep', 'data-sep-for-rank': '', hidden: true }),
  ];
  const composerBottomBar = createComposerBottomBarNode();
  let lastSlotCount = 3;
  let lastShowMulti = true;
  let lastShowUpdate = false;
  let isTopbarUpdating = false;

  const updateDot = h('span', { className: 'wm-update-dot', hidden: true });
  const topbarUpdateIcon = createSvgIcon('arrow-down', { size: 10 });
  const topbarUpdateLabel = h('span', {
    className: 'wm-update-label',
    text: t('capsule.newVersion'),
  });
  const topbarUpdateBtn = h(
    'button',
    {
      type: 'button',
      className: 'wm-update-btn',
      hidden: true,
      'aria-label': t('capsule.ariaUpdateTitle'),
      title: t('capsule.ariaUpdateTitle'),
      onClick: async (e) => {
        e.stopPropagation();
        if (isTopbarUpdating) return;
        isTopbarUpdating = true;
        patchClasses(topbarUpdateBtn, { 'is-updating': true });
        patchSvgIcon(topbarUpdateIcon, 'refresh');
        patchText(topbarUpdateLabel, t('capsule.updating'));
        patchAttr(topbarUpdateBtn, 'disabled', true);
        try {
          const res = await triggerPluginUpdate();
          if (!res?.ok) {
            if (typeof openSuiteStageFn === 'function') {
              openSuiteStageFn('about');
            } else {
              uiStore.setState({ activeView: 'settings' });
              setPopoverOpen(true);
            }
          }
        } catch {
          if (typeof openSuiteStageFn === 'function') {
            openSuiteStageFn('about');
          } else {
            uiStore.setState({ activeView: 'settings' });
            setPopoverOpen(true);
          }
        } finally {
          isTopbarUpdating = false;
          patchClasses(topbarUpdateBtn, { 'is-updating': false });
          patchSvgIcon(topbarUpdateIcon, 'arrow-down');
          patchAttr(topbarUpdateBtn, 'disabled', false);
          const cs = telemetryStore.getState().telemetry?.cloudStatus;
          patchText(
            topbarUpdateLabel,
            cs?.latestPluginVersion ? `v${cs.latestPluginVersion}` : t('capsule.newVersion')
          );
        }
      },
      onMouseenter: (e) => {
        recordPointerCoords(e);
        if (hoverLeaveTimer) {
          clearTimeout(hoverLeaveTimer);
          hoverLeaveTimer = null;
        }
        if (!isTopbarSplitMode && !popoverOpen && !multiPinned) {
          if (multiOpen) {
            setMultiOpen(false);
          }
          setTooltipOpen(true);
        }
      },
      onMouseleave: (e) => {
        recordPointerCoords(e);
        if (hoverLeaveTimer) {
          clearTimeout(hoverLeaveTimer);
        }
        if (isTopbarSplitMode) return;
        hoverLeaveTimer = setTimeout(() => {
          hoverLeaveTimer = null;
          if (disposed || popoverOpen) return;
          let nativeHover = false;
          try {
            nativeHover = Boolean(
              capsuleBtn.matches?.(':hover') || topbarUpdateBtn.matches?.(':hover')
            );
          } catch {
            nativeHover = false;
          }
          if (nativeHover || isPointerStillInCapsule()) {
            return;
          }
          setTooltipOpen(false);
        }, 40);
      },
    },
    [topbarUpdateIcon, topbarUpdateLabel]
  );

  const capsuleBtn = h(
    'button',
    {
      type: 'button',
      className: 'wm-capsule-btn',
      'aria-label': t('capsule.ariaMonitor'),
      'aria-expanded': 'false',
      onClick: (e) => {
        e.stopPropagation();
        setPopoverOpen(!popoverOpen);
      },
      onContextmenu: (e) => {
        e.preventDefault();
        e.stopPropagation();
        void fetchTelemetry({ force: true });
      },
      onMouseenter: (e) => {
        recordPointerCoords(e);
        if (hoverLeaveTimer) {
          clearTimeout(hoverLeaveTimer);
          hoverLeaveTimer = null;
        }
        if (!popoverOpen && !multiPinned) {
          if (multiOpen) {
            setMultiOpen(false);
          }
          setTooltipOpen(true);
        }
      },
      onMouseleave: (e) => {
        recordPointerCoords(e);
        if (hoverLeaveTimer) {
          clearTimeout(hoverLeaveTimer);
        }
        hoverLeaveTimer = setTimeout(() => {
          hoverLeaveTimer = null;
          if (disposed || popoverOpen) return;
          let nativeHover = false;
          try {
            nativeHover = Boolean(
              capsuleBtn.matches?.(':hover') || topbarUpdateBtn.matches?.(':hover')
            );
          } catch {
            nativeHover = false;
          }
          if (nativeHover || isPointerStillInCapsule()) {
            return;
          }
          setTooltipOpen(false);
        }, 40);
      },
    },
    [
      capsuleSlots[0].el,
      capsuleSeps[0],
      capsuleSlots[1].el,
      capsuleSeps[1],
      capsuleSlots[2].el,
      capsuleSeps[2],
      capsuleSlots[3].el,
      capsuleSeps[3],
      capsuleSlots[4].el,
      composerBottomBar.el,
      updateDot,
    ]
  );
  // --- 左侧栏「新建对话」上方快捷账号切换器 ---
  let topbarAccountList = [];
  let topbarCurrentEmail = '';
  let topbarAccountBusy = false;
  let topbarAccountMenuOpen = false;
  let openSuiteStageFn = null;

  const sidebarAccountHost = document.createElement('div');
  sidebarAccountHost.id = 'wm-sidebar-account-host';
  sidebarAccountHost.className = 'wm-sidebar-account-host';
  sidebarAccountHost.style.cssText = 'display:block;width:100%;margin-top:6px;margin-bottom:0px;box-sizing:border-box;';
  const sidebarAccountShadow = sidebarAccountHost.attachShadow({ mode: 'open' });
  attachShadowStyles(sidebarAccountShadow, stylesCss, { slimCapsule: false });
  const sidebarAccountStyleEl = document.createElement('style');
  sidebarAccountStyleEl.textContent = `
    :host {
      display: block;
      width: 100%;
      box-sizing: border-box;
      font-family: var(--font-sans, system-ui, -apple-system, sans-serif);
    }
    .wm-topbar-account-btn {
      width: 100%;
      min-height: 46px;
      height: auto;
      padding: 6px 10px 6px 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: color-mix(in srgb, var(--surface-panel, #ffffff) 82%, transparent);
      border: 1px solid var(--border-hairline, rgba(128, 128, 128, 0.22));
      border-radius: 12px;
      color: var(--text-primary);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      box-sizing: border-box;
      transition: all var(--dur-instant, 120ms) var(--ease-fast, ease);
    }
    .wm-topbar-account-btn:hover,
    .wm-topbar-account-btn.is-open {
      background: var(--surface-hover, rgba(128, 128, 128, 0.12));
      border-color: var(--border-strong, rgba(128, 128, 128, 0.34));
    }
    :host([data-kuromi-theme="on"]) .wm-topbar-account-btn {
      background: linear-gradient(135deg, rgba(255, 255, 255, 0.84) 0%, rgba(245, 239, 252, 0.80) 100%);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(98, 70, 168, 0.16);
      box-shadow: 0 2px 8px -2px rgba(74, 49, 138, 0.08);
    }
    :host([data-kuromi-theme="on"]) .wm-topbar-account-btn:hover,
    :host([data-kuromi-theme="on"]) .wm-topbar-account-btn.is-open {
      background: linear-gradient(135deg, rgba(255, 255, 255, 0.94) 0%, rgba(240, 232, 252, 0.90) 100%);
      border-color: rgba(124, 77, 219, 0.34);
      box-shadow: 0 3px 12px -2px rgba(98, 70, 168, 0.16);
    }
    :host([data-kuromi-theme="on"][data-color-scheme="dark"]) .wm-topbar-account-btn {
      background: linear-gradient(135deg, rgba(32, 28, 43, 0.88) 0%, rgba(38, 32, 54, 0.84) 100%);
      border: 1px solid rgba(179, 136, 255, 0.16);
      color: #eee9f8;
      box-shadow: inset 0 1px 0 rgba(235, 226, 255, 0.06), 0 3px 10px -2px rgba(0, 0, 0, 0.34);
    }
    :host([data-kuromi-theme="on"][data-color-scheme="dark"]) .wm-topbar-account-btn:hover,
    :host([data-kuromi-theme="on"][data-color-scheme="dark"]) .wm-topbar-account-btn.is-open {
      background: linear-gradient(135deg, rgba(44, 37, 62, 0.92) 0%, rgba(56, 45, 82, 0.88) 100%);
      border-color: rgba(179, 136, 255, 0.36);
      box-shadow: inset 0 1px 0 rgba(235, 226, 255, 0.10), 0 4px 14px -2px rgba(115, 86, 186, 0.24);
    }
    :host([data-color-scheme="dark"]) .wm-account-tier-tag.tier-pro {
      background: rgba(156, 128, 224, 0.22);
      color: #e4d8ff;
      border-color: rgba(179, 136, 255, 0.34);
    }
    :host([data-color-scheme="dark"]) .wm-account-tier-tag.tier-plus {
      background: rgba(156, 128, 224, 0.22);
      color: #e4d8ff;
      border-color: rgba(179, 136, 255, 0.34);
    }
    :host([data-color-scheme="dark"]) .wm-account-tier-tag.tier-free {
      background: rgba(148, 163, 184, 0.20);
      color: #cbd5e1;
      border-color: rgba(148, 163, 184, 0.32);
    }
    .wm-sidebar-account-left {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
      flex: 1;
    }
    .wm-topbar-account-avatar {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      overflow: hidden;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: color-mix(in srgb, var(--accent-primary, #7c5cc9) 18%, transparent);
      color: var(--accent-primary, #7c5cc9);
      font-size: 12.5px;
      font-weight: 700;
      flex-shrink: 0;
      position: relative;
    }
    .wm-topbar-account-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      border-radius: 50%;
    }
    :host([data-kuromi-theme="on"]) .wm-topbar-account-avatar {
      background: linear-gradient(135deg, rgba(124, 77, 219, 0.24) 0%, rgba(156, 128, 224, 0.22) 100%);
      color: var(--accent-primary, #7c5cc9);
    }
    .wm-sidebar-account-text {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 1px;
      min-width: 0;
      flex: 1;
      text-align: left;
    }
    .wm-sidebar-account-title-row {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .wm-topbar-account-name {
      font-size: 13px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      line-height: 17px;
      text-align: left;
      min-width: 0;
    }
    .wm-topbar-account-email {
      font-size: 11px;
      font-weight: 400;
      line-height: 14px;
      color: var(--text-secondary, rgba(160, 152, 185, 0.78));
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: left;
      min-width: 0;
    }
    .wm-topbar-account-email[hidden] {
      display: none !important;
    }
    :host([data-kuromi-theme="on"]) .wm-topbar-account-email {
      color: rgba(74, 58, 108, 0.66);
    }
    :host([data-kuromi-theme="on"][data-color-scheme="dark"]) .wm-topbar-account-email {
      color: rgba(214, 206, 234, 0.66);
    }
    .wm-account-tier-tag {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 16px;
      padding: 0 5px;
      border-radius: 999px;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      line-height: 1;
      flex-shrink: 0;
    }
    .wm-account-tier-tag[hidden] {
      display: none !important;
    }
    .wm-account-tier-tag.tier-pro {
      background: rgba(124, 77, 219, 0.14);
      color: #6246a8;
      border: 1px solid rgba(124, 77, 219, 0.30);
    }
    .wm-account-tier-tag.tier-ultra {
      background: linear-gradient(135deg, #563a9c 0%, #7c56cf 58%, #9c7ae6 100%);
      color: #ffffff;
      border: 1px solid rgba(179, 136, 255, 0.36);
      box-shadow: 0 1px 6px -1px rgba(124, 77, 219, 0.34);
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"]) .wm-topbar-account-btn {
      background: #efe7da;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      border: 1px solid rgba(54, 38, 22, 0.13);
      color: #201a14;
      border-radius: 6px;
      box-shadow: 0 1px 2px rgba(54, 38, 22, 0.06);
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"]) .wm-topbar-account-btn:hover,
    :host([data-kuromi-theme="on"][data-theme-preset="claude"]) .wm-topbar-account-btn.is-open {
      background: #f6efe3;
      border-color: rgba(184, 80, 43, 0.40);
      box-shadow: 0 2px 6px -1px rgba(54, 38, 22, 0.09);
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"][data-color-scheme="dark"]) .wm-topbar-account-btn {
      background: #1b1a18;
      border: 1px solid rgba(245, 240, 230, 0.10);
      color: #f2efe9;
      box-shadow: none;
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"][data-color-scheme="dark"]) .wm-topbar-account-btn:hover,
    :host([data-kuromi-theme="on"][data-theme-preset="claude"][data-color-scheme="dark"]) .wm-topbar-account-btn.is-open {
      background: #22201d;
      border-color: rgba(217, 119, 87, 0.44);
      box-shadow: none;
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"]) .wm-topbar-account-avatar {
      background: rgba(194, 89, 52, 0.16);
      color: #c25934;
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"][data-color-scheme="dark"]) .wm-topbar-account-avatar {
      background: rgba(217, 119, 87, 0.22);
      color: #f0a37e;
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"]) .wm-topbar-account-email {
      color: rgba(87, 79, 69, 0.78);
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"][data-color-scheme="dark"]) .wm-topbar-account-email {
      color: rgba(163, 158, 147, 0.80);
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"]) .wm-account-tier-tag.tier-pro,
    :host([data-kuromi-theme="on"][data-theme-preset="claude"]) .wm-account-tier-tag.tier-plus {
      background: rgba(194, 89, 52, 0.12);
      color: #a94724;
      border-color: rgba(194, 89, 52, 0.28);
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"][data-color-scheme="dark"]) .wm-account-tier-tag.tier-pro,
    :host([data-kuromi-theme="on"][data-theme-preset="claude"][data-color-scheme="dark"]) .wm-account-tier-tag.tier-plus {
      background: rgba(217, 119, 87, 0.20);
      color: #f5c69e;
      border-color: rgba(217, 119, 87, 0.34);
    }
    :host([data-kuromi-theme="on"][data-theme-preset="claude"]) .wm-account-tier-tag.tier-ultra {
      background: linear-gradient(135deg, #b54d28 0%, #d97757 100%);
      border-color: rgba(240, 163, 126, 0.36);
    }
    .wm-account-tier-tag.tier-plus {
      background: rgba(156, 128, 224, 0.16);
      color: #7c4ddb;
      border: 1px solid rgba(156, 128, 224, 0.34);
    }
    .wm-account-tier-tag.tier-free {
      background: rgba(148, 163, 184, 0.16);
      color: #64748b;
      border: 1px solid rgba(148, 163, 184, 0.30);
    }
    .wm-topbar-account-chevron {
      opacity: 0.65;
      flex-shrink: 0;
      transition: transform var(--dur-instant, 120ms) var(--ease-fast, ease);
    }
    .wm-topbar-account-btn.is-open .wm-topbar-account-chevron {
      transform: rotate(180deg);
      opacity: 1;
    }
  `;
  sidebarAccountShadow.appendChild(sidebarAccountStyleEl);

  const topbarAccountAvatar = h('span', { className: 'wm-topbar-account-avatar' }, [
    createSvgIcon('user', { size: 14 }),
  ]);
  const topbarAccountName = h('span', { className: 'wm-topbar-account-name', text: '加载中…' });
  const topbarAccountTierTag = h('span', { className: 'wm-account-tier-tag', hidden: true });
  const topbarAccountEmail = h('span', { className: 'wm-topbar-account-email', hidden: true });
  const topbarAccountChevron = createSvgIcon('chevron-down', { size: 12, className: 'wm-topbar-account-chevron' });

  function renderAvatarInto(containerEl, avatarUrl, fallbackText = '', fallbackIconSize = 14) {
    if (!containerEl) return;
    const safeUrl =
      typeof avatarUrl === 'string' &&
      (avatarUrl.startsWith('data:image/') || avatarUrl.startsWith('https://'))
        ? avatarUrl
        : '';
    const renderKey = safeUrl ? `img:${safeUrl.length}:${safeUrl.slice(0, 48)}` : `txt:${fallbackText}`;
    if (containerEl.dataset.avatarKey === renderKey) return;
    containerEl.dataset.avatarKey = renderKey;
    if (safeUrl) {
      const img = document.createElement('img');
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => {
        if (img.parentElement === containerEl) {
          containerEl.dataset.avatarKey = `txt:${fallbackText}`;
          containerEl.replaceChildren();
          if (fallbackText) {
            containerEl.textContent = fallbackText;
          } else {
            containerEl.appendChild(createSvgIcon('user', { size: fallbackIconSize }));
          }
        }
      };
      img.src = safeUrl;
      containerEl.replaceChildren(img);
    } else {
      containerEl.replaceChildren();
      if (fallbackText) {
        containerEl.textContent = fallbackText;
      } else {
        containerEl.appendChild(createSvgIcon('user', { size: fallbackIconSize }));
      }
    }
  }

  const topbarAccountBtn = h(
    'button',
    {
      type: 'button',
      className: 'wm-topbar-account-btn',
      title: '切换 Antigravity 账号',
      'aria-label': '切换 Antigravity 账号',
      onMousedown: (e) => e.stopPropagation(),
      onClick: (e) => {
        e.stopPropagation();
        setAccountMenuOpen(!topbarAccountMenuOpen);
      },
    },
    [
      h('span', { className: 'wm-sidebar-account-left' }, [
        topbarAccountAvatar,
        h('span', { className: 'wm-sidebar-account-text' }, [
          h('span', { className: 'wm-sidebar-account-title-row' }, [
            topbarAccountName,
            topbarAccountTierTag,
          ]),
          topbarAccountEmail,
        ]),
      ]),
      topbarAccountChevron,
    ]
  );
  sidebarAccountShadow.appendChild(topbarAccountBtn);

  const ACCOUNT_META_STORAGE_KEY = 'wm_kuromi_account_meta_v1';
  const topbarAccountMetaMap = new Map();
  const probedProfileEmails = new Set();
  let topbarAccountQuotaRefreshing = false;
  let topbarAccountNonce = '';

  try {
    const rawSavedMeta = window.localStorage?.getItem(ACCOUNT_META_STORAGE_KEY);
    if (rawSavedMeta) {
      const parsed = JSON.parse(rawSavedMeta);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (k && v && typeof v === 'object') {
            topbarAccountMetaMap.set(k.toLowerCase(), v);
          }
        }
      }
    }
  } catch {}

  function persistAccountMetaCache() {
    try {
      const obj = {};
      for (const [k, v] of topbarAccountMetaMap.entries()) {
        obj[k] = {
          name: v.name || '',
          gemini5hPct: v.gemini5hPct ?? null,
          resetTime: v.resetTime || '',
          quotaWindow: v.quotaWindow || '5h',
          tier: v.tier || '',
          manualTier: v.manualTier || '',
          tierId: v.tierId || '',
          tierName: v.tierName || '',
          fetchedAt: v.fetchedAt || 0,
        };
      }
      window.localStorage?.setItem(ACCOUNT_META_STORAGE_KEY, JSON.stringify(obj));
    } catch {}
  }

  const TIER_CYCLE_ORDER = ['pro', 'plus', 'ultra', 'free'];

  async function cycleAccountTier(email) {
    const key = String(email || '').trim().toLowerCase();
    if (!key) return;
    const prev = topbarAccountMetaMap.get(key) || {};
    const curTier =
      normalizeAccountTier(prev.manualTier) ||
      normalizeAccountTier(prev.tierId, prev.tierName, prev.tier) ||
      'free';
    const nextIdx = (TIER_CYCLE_ORDER.indexOf(curTier) + 1) % TIER_CYCLE_ORDER.length;
    const nextTier = TIER_CYCLE_ORDER[nextIdx];
    topbarAccountMetaMap.set(key, { ...prev, tier: nextTier, manualTier: nextTier });
    persistAccountMetaCache();
    syncTopbarAccountOptions();
    if (topbarAccountMenuOpen) renderAccountMenuItems();
    try {
      let res = await callSidecarApi('/api/accounts/update', {
        method: 'POST',
        body: {
          action: 'setTier',
          email: key,
          tier: nextTier,
          ...(topbarAccountNonce ? { actionNonce: topbarAccountNonce } : {}),
        },
      });
      if (typeof res?.actionNonce === 'string' && res.actionNonce) {
        topbarAccountNonce = res.actionNonce;
      }
      if (res?.error === 'invalidActionNonce' && topbarAccountNonce) {
        res = await callSidecarApi('/api/accounts/update', {
          method: 'POST',
          body: {
            action: 'setTier',
            email: key,
            tier: nextTier,
            actionNonce: topbarAccountNonce,
          },
        });
        if (typeof res?.actionNonce === 'string' && res.actionNonce) {
          topbarAccountNonce = res.actionNonce;
        }
      }
    } catch {}
  }

  function normalizeAccountTier(...sources) {
    for (const raw of sources) {
      const text = String(raw || '').trim();
      if (!text) continue;
      if (/\bultra\b/i.test(text)) return 'ultra';
      if (/\bpro\b/i.test(text)) return 'pro';
      if (/\bplus\b/i.test(text)) return 'plus';
      if (/\bfree\b|\bstarter\b|\bstandard\b|\blegacy\b|\bbasic\b/i.test(text)) return 'free';
    }
    return '';
  }

  function parseOptionalPct(val) {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    return Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num))) : null;
  }

  function extractGemini5hFromPools(pools) {
    if (!Array.isArray(pools) || !pools.length) return null;
    const stdGemini =
      pools.find((p) => p?.poolKey === 'Gemini') ||
      pools.find(
        (p) =>
          /gemini/i.test(String(p?.poolKey || p?.poolLabel || '')) &&
          !/carbon|argon/i.test(String(p?.poolKey || p?.poolLabel || ''))
      ) ||
      pools.find((p) => /gemini/i.test(String(p?.poolKey || p?.poolLabel || '')));
    if (!stdGemini) return null;
    const pct5h = parseOptionalPct(stdGemini.remainingPct);
    if (pct5h !== null) {
      return {
        remainingPct: pct5h,
        resetTime: stdGemini.resetTime || '',
        quotaWindow: '5h',
      };
    }
    const pctWk = parseOptionalPct(stdGemini.weeklyRemainingPct);
    if (pctWk !== null) {
      return {
        remainingPct: pctWk,
        resetTime: stdGemini.weeklyResetTime || '',
        quotaWindow: '周',
      };
    }
    return null;
  }

  function getHostAccountStatus(tel) {
    const t = tel || telemetryStore.getState().telemetry;
    return String(t?.account?.status || '').trim();
  }

  function getHostActiveEmail(tel) {
    const t = tel || telemetryStore.getState().telemetry;
    if (getHostAccountStatus(t) === 'signedOut') return '';
    return String(t?.account?.email || t?.user?.email || '').trim().toLowerCase();
  }

  function syncActiveAccountMetaFromTelemetry() {
    const tel = telemetryStore.getState().telemetry;
    const hostEmail = getHostActiveEmail(tel);
    if (!hostEmail) return;
    const prev = topbarAccountMetaMap.get(hostEmail) || {};
    const g5h = extractGemini5hFromPools(tel?.quotas?.pools);
    const tierName = tel?.account?.tierName || prev.tierName || '';
    const tierId = tel?.account?.tierId || prev.tierId || '';
    const tier =
      normalizeAccountTier(tierId, tierName, tel?.account?.planName) ||
      normalizeAccountTier(prev.tierId, prev.tierName, prev.tier) ||
      '';
    const liveName = String(tel?.account?.name || '').trim();
    const liveAvatar =
      typeof tel?.account?.avatarUrl === 'string' && tel.account.avatarUrl.startsWith('data:image/')
        ? tel.account.avatarUrl
        : '';
    const next = {
      ...prev,
      name: liveName || prev.name || '',
      avatarUrl: liveAvatar || prev.avatarUrl || '',
      tier,
      manualTier: prev.manualTier || '',
      tierId,
      tierName,
      gemini5hPct: g5h ? g5h.remainingPct : (parseOptionalPct(prev.gemini5hPct)),
      resetTime: g5h ? g5h.resetTime : (prev.resetTime || ''),
      quotaWindow: g5h ? g5h.quotaWindow : (prev.quotaWindow || '5h'),
      fetchedAt: Date.now(),
      loading: false,
    };
    topbarAccountMetaMap.set(hostEmail, next);
    persistAccountMetaCache();
  }

  function applyPublicAccountMetaMap(rawMeta) {
    if (!rawMeta || typeof rawMeta !== 'object') return;
    for (const [rawEmail, info] of Object.entries(rawMeta)) {
      const k = String(rawEmail || '').trim().toLowerCase();
      if (!k || !info || typeof info !== 'object') continue;
      const prev = topbarAccountMetaMap.get(k) || {};
      const infoPct = parseOptionalPct(info.gemini5hPct);
      const infoManualTier = normalizeAccountTier(info.manualTier);
      const resolvedManualTier = infoManualTier || normalizeAccountTier(prev.manualTier) || '';
      const resolvedTier =
        resolvedManualTier ||
        normalizeAccountTier(info.tierId, info.tierName, info.tier) ||
        normalizeAccountTier(prev.tierId, prev.tierName, prev.tier) ||
        '';
      topbarAccountMetaMap.set(k, {
        ...prev,
        name: String(info.name || prev.name || '').trim(),
        avatarUrl: info.avatarUrl || prev.avatarUrl || '',
        tier: resolvedTier,
        manualTier: resolvedManualTier,
        tierId: info.tierId || prev.tierId || '',
        tierName: info.tierName || prev.tierName || '',
        gemini5hPct: infoPct !== null ? infoPct : parseOptionalPct(prev.gemini5hPct),
        resetTime: info.resetTime || prev.resetTime || '',
        quotaWindow: info.quotaWindow || prev.quotaWindow || '5h',
        fetchedAt: Math.max(Number(prev.fetchedAt || 0), Number(info.updatedAt || 0)),
        loading: false,
      });
    }
    persistAccountMetaCache();
  }

  async function refreshAllAccountsQuota({ force = false } = {}) {
    if (topbarAccountQuotaRefreshing || disposed) return;
    topbarAccountQuotaRefreshing = true;
    if (topbarAccountMenuOpen) renderAccountMenuItems();
    try {
      if (force) {
        await fetchTelemetry({ force: true }).catch(() => {});
      }
      syncActiveAccountMetaFromTelemetry();
      const res = await callSidecarApi('/api/accounts', { method: 'GET' }).catch(() => null);
      if (typeof res?.actionNonce === 'string' && res.actionNonce) {
        topbarAccountNonce = res.actionNonce;
      }
      if (res && !res.error && Array.isArray(res.accounts)) {
        topbarAccountList = res.accounts;
        const liveStatus = getHostAccountStatus();
        const liveHost = getHostActiveEmail();
        if (liveStatus === 'signedOut') {
          topbarCurrentEmail = '';
        } else if (liveHost) {
          topbarCurrentEmail = liveHost;
        } else if (res.selectedEmail) {
          topbarCurrentEmail = res.selectedEmail;
        }
        applyPublicAccountMetaMap(res.accountMeta);
      }
      syncActiveAccountMetaFromTelemetry();
      syncTopbarAccountOptions();

      const hostEmail = getHostActiveEmail();
      const candidates = topbarAccountList.filter((rawEm) => {
        const em = String(rawEm || '').trim().toLowerCase();
        if (!em || em === hostEmail) return false;
        if (force) return true;
        if (probedProfileEmails.has(em)) return false;
        const meta = topbarAccountMetaMap.get(em);
        return !meta?.avatarUrl || !meta?.name;
      });
      for (const rawEm of candidates) {
        if (disposed) break;
        const em = String(rawEm || '').trim().toLowerCase();
        probedProfileEmails.add(em);
        const qRes = await callSidecarApi('/api/accounts/update', {
          method: 'POST',
          body: { action: 'quota', email: em },
          cdpTimeoutMs: 26000,
        }).catch(() => null);
        if (typeof qRes?.actionNonce === 'string' && qRes.actionNonce) {
          topbarAccountNonce = qRes.actionNonce;
        }
        if (qRes && !qRes.error) {
          if (qRes.accountMeta) {
            applyPublicAccountMetaMap(qRes.accountMeta);
          } else {
            const prev = topbarAccountMetaMap.get(em) || {};
            topbarAccountMetaMap.set(em, {
              ...prev,
              name: qRes.name || prev.name || '',
              tier: normalizeAccountTier(qRes.tierId, qRes.tierName, qRes.tier) || prev.tier || '',
              tierId: qRes.tierId || prev.tierId || '',
              tierName: qRes.tierName || prev.tierName || '',
            });
          }
          syncTopbarAccountOptions();
          if (topbarAccountMenuOpen) renderAccountMenuItems();
        }
      }
    } finally {
      topbarAccountQuotaRefreshing = false;
      if (topbarAccountMenuOpen) renderAccountMenuItems();
    }
  }

  const topbarAccountMenu = h(
    'div',
    {
      className: 'wm-topbar-account-menu',
      hidden: true,
      onClick: (e) => e.stopPropagation(),
      onMousedown: (e) => e.stopPropagation(),
    }
  );

  function positionAccountMenu() {
    if (!topbarAccountMenuOpen || !topbarAccountBtn.getBoundingClientRect) return;
    const rect = topbarAccountBtn.getBoundingClientRect();
    const menuW = Math.max(244, Math.round(rect.width || 244));
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    let left = Math.max(10, Math.round(rect.left));
    if (left + menuW > vw - 12) left = Math.max(10, vw - menuW - 12);
    topbarAccountMenu.style.width = `${menuW}px`;
    const spaceBelow = vh - rect.bottom - 12;
    if (spaceBelow < 180 && rect.top > spaceBelow) {
      topbarAccountMenu.style.top = '';
      topbarAccountMenu.style.bottom = `${Math.round(vh - rect.top + 6)}px`;
    } else {
      topbarAccountMenu.style.bottom = '';
      topbarAccountMenu.style.top = `${Math.round(rect.bottom + 6)}px`;
    }
    topbarAccountMenu.style.left = `${left}px`;
  }

  function setAccountMenuOpen(nextOpen) {
    topbarAccountMenuOpen = Boolean(nextOpen);
    patchClasses(topbarAccountBtn, { 'is-open': topbarAccountMenuOpen });
    patchAttr(topbarAccountMenu, 'hidden', !topbarAccountMenuOpen);
    if (topbarAccountMenuOpen) {
      if (popoverOpen) setPopoverOpen(false);
      if (multiOpen) setMultiOpen(false);
      setTooltipOpen(false);
      syncActiveAccountMetaFromTelemetry();
      renderAccountMenuItems();
      positionAccountMenu();
      void refreshAllAccountsQuota({ force: false });
    }
  }

  function renderAccountMenuItems() {
    syncActiveAccountMetaFromTelemetry();
    const tel = telemetryStore.getState().telemetry;
    const hostStatus = getHostAccountStatus(tel);
    const liveHostEmail = getHostActiveEmail(tel);
    const hostEmail = hostStatus === 'signedOut' ? '' : liveHostEmail || topbarCurrentEmail || '';
    const emails = Array.from(
      new Set([...topbarAccountList, hostEmail].map((e) => String(e || '').trim().toLowerCase()).filter(Boolean))
    );
    const activeEmail = hostStatus === 'signedOut' ? '' : hostEmail;
    topbarCurrentEmail = activeEmail;

    topbarAccountMenu.replaceChildren();

    const refreshBtn = h(
      'button',
      {
        type: 'button',
        className: `wm-account-menu-refresh-btn${topbarAccountQuotaRefreshing ? ' is-spinning' : ''}`,
        title: '刷新所有账号的 5h Gemini 额度与套餐',
        onClick: (e) => {
          e.stopPropagation();
          void refreshAllAccountsQuota({ force: true });
        },
      },
      [createSvgIcon('refresh', { size: 11 })]
    );

    const headerEl = h('div', { className: 'wm-account-menu-header' }, [
      h('span', { text: '切换账号' }),
      h('span', { className: 'wm-account-menu-header-right' }, [
        h('span', { className: 'wm-account-menu-count', text: `${emails.length} 个可用` }),
        refreshBtn,
      ]),
    ]);
    topbarAccountMenu.appendChild(headerEl);

    if (emails.length === 0) {
      topbarAccountMenu.appendChild(
        h('div', {
          className: 'text-muted',
          style: 'padding: 8px 10px; font-size: 11.5px;',
          text: '暂无已保存账号',
        })
      );
    } else {
      for (const email of emails) {
        const isActive = email === activeEmail;
        const shortEmail = email.split('@')[0] || email;
        const meta = topbarAccountMetaMap.get(email) || {};
        const displayName = meta.name || shortEmail;
        const initial = ((displayName || shortEmail)[0] || 'U').toUpperCase();
        const tier = normalizeAccountTier(meta.manualTier, meta.tierId, meta.tierName, meta.tier);
        const qWinLabel = meta.quotaWindow || '5h';
        let pct = parseOptionalPct(meta.gemini5hPct);
        const resetMs = meta.resetTime ? Date.parse(meta.resetTime) : NaN;
        if (pct !== null && Number.isFinite(resetMs) && resetMs > 0 && resetMs <= Date.now()) {
          pct = 100;
        }
        const pctTone = pct !== null && pct <= 15 ? ' is-danger' : pct !== null && pct <= 30 ? ' is-warn' : '';
        const pctLabel = pct !== null ? `${pct}%` : meta.loading ? '…' : '--';
        const tipParts = [email];
        if (tier) tipParts.push(tier.toUpperCase());
        if (meta.tierName) tipParts.push(meta.tierName);
        if (pct !== null) {
          tipParts.push(`${qWinLabel} Gemini 可用 ${pct}%`);
        } else {
          tipParts.push('切至该账号一次后自动记录额度与套餐');
        }

        const avatarEl = h('span', { className: 'wm-account-item-avatar' });
        renderAvatarInto(avatarEl, meta.avatarUrl, initial, 13);

        const itemEl = h(
          'div',
          {
            className: `wm-account-menu-item${isActive ? ' is-active' : ''}`,
            title: tipParts.join(' · '),
            onClick: async () => {
              if (isActive || topbarAccountBusy) {
                setAccountMenuOpen(false);
                return;
              }
              topbarAccountBusy = true;
              patchText(topbarAccountName, '切换中…');
              setAccountMenuOpen(false);
              try {
                const switchPayload = {
                  action: 'switch',
                  email,
                  ...(liveHostEmail ? { activeEmail: liveHostEmail } : {}),
                  ...(topbarAccountNonce ? { actionNonce: topbarAccountNonce } : {}),
                };
                let res = await callSidecarApi('/api/accounts/update', {
                  method: 'POST',
                  body: switchPayload,
                  cdpTimeoutMs: 18000,
                });
                if (typeof res?.actionNonce === 'string' && res.actionNonce) {
                  topbarAccountNonce = res.actionNonce;
                }
                if (res?.error === 'invalidActionNonce' && topbarAccountNonce) {
                  res = await callSidecarApi('/api/accounts/update', {
                    method: 'POST',
                    body: {
                      action: 'switch',
                      email,
                      ...(liveHostEmail ? { activeEmail: liveHostEmail } : {}),
                      actionNonce: topbarAccountNonce,
                    },
                    cdpTimeoutMs: 18000,
                  });
                  if (typeof res?.actionNonce === 'string' && res.actionNonce) {
                    topbarAccountNonce = res.actionNonce;
                  }
                }
                if (res?.error) {
                  alert('切换账号失败: ' + (res.error || 'storeFailed'));
                } else {
                  if (Array.isArray(res?.accounts)) topbarAccountList = res.accounts;
                  if (res?.accountMeta) applyPublicAccountMetaMap(res.accountMeta);
                  if (res?.confirmed) {
                    topbarCurrentEmail = email;
                  }
                  syncTopbarAccountOptions();
                  void fetchTelemetry({ force: true });
                  if (!res?.confirmed) {
                    setTimeout(() => {
                      void fetchTelemetry({ force: true });
                    }, 1800);
                  }
                }
              } catch (err) {
                alert('切换账号异常: ' + (err?.message || err));
              } finally {
                topbarAccountBusy = false;
                syncTopbarAccountOptions();
              }
            },
          },
          [
            avatarEl,
            h('div', { className: 'wm-account-item-info' }, [
              h('div', { className: 'wm-account-name-row' }, [
                h('span', { className: 'wm-account-item-email', text: displayName }),
                h('span', {
                  className: `wm-account-tier-tag tier-${tier || 'free'}`,
                  text: (tier || 'free').toUpperCase(),
                }),
              ]),
              h('div', { className: 'wm-account-quota-row' }, [
                h('span', { className: 'wm-account-quota-label', text: qWinLabel }),
                h('div', { className: 'wm-account-quota-track' }, [
                  h('div', {
                    className: `wm-account-quota-fill${pctTone}${meta.loading && pct === null ? ' is-loading' : ''}`,
                    style: `width: ${pct !== null ? pct : meta.loading ? 36 : 0}%`,
                  }),
                ]),
                h('span', {
                  className: `wm-account-quota-pct${pctTone}`,
                  text: pctLabel,
                }),
              ]),
            ]),
            isActive
              ? h('span', { className: 'wm-account-item-check' }, [
                  createSvgIcon('check', { size: 12 }),
                ])
              : null,
          ].filter(Boolean)
        );
        topbarAccountMenu.appendChild(itemEl);
      }
    }

    topbarAccountMenu.appendChild(h('div', { className: 'wm-account-menu-divider' }));
    const manageBtn = h(
      'button',
      {
        type: 'button',
        className: 'wm-account-menu-manage-btn',
        onClick: () => {
          setAccountMenuOpen(false);
          if (typeof openSuiteStageFn === 'function') {
            openSuiteStageFn('account');
          } else {
            uiStore.setState({ activeView: 'settings', settingsSubTab: 'other' });
            setPopoverOpen(true);
          }
        },
      },
      [createSvgIcon('sliders', { size: 12 }), h('span', { text: '管理凭证与额度…' })]
    );
    topbarAccountMenu.appendChild(manageBtn);
  }

  function syncTopbarAccountOptions() {
    syncActiveAccountMetaFromTelemetry();
    const tel = telemetryStore.getState().telemetry;
    const hostStatus = getHostAccountStatus(tel);
    const liveHostEmail = getHostActiveEmail(tel);
    const hostEmail = hostStatus === 'signedOut' ? '' : liveHostEmail || topbarCurrentEmail || '';
    const activeEmail = hostStatus === 'signedOut' ? '' : hostEmail;
    topbarCurrentEmail = activeEmail;

    const shortName = activeEmail ? activeEmail.split('@')[0] : '未登录';
    const activeMeta = activeEmail ? topbarAccountMetaMap.get(activeEmail) : null;
    const displayName = activeMeta?.name || (activeEmail === hostEmail ? tel?.account?.name : '') || shortName;
    const avatarUrl =
      activeMeta?.avatarUrl || (activeEmail === hostEmail ? tel?.account?.avatarUrl : '') || '';
    const fallbackInitial = activeEmail ? (displayName[0] || shortName[0] || 'U').toUpperCase() : '';

    renderAvatarInto(topbarAccountAvatar, avatarUrl, fallbackInitial, 14);
    patchText(topbarAccountName, displayName);
    if (activeEmail) {
      patchText(topbarAccountEmail, activeEmail);
      patchAttr(topbarAccountEmail, 'hidden', false);
    } else {
      patchText(topbarAccountEmail, '');
      patchAttr(topbarAccountEmail, 'hidden', true);
    }

    const tier = normalizeAccountTier(
      activeMeta?.manualTier,
      activeMeta?.tierId,
      activeMeta?.tierName,
      activeMeta?.tier
    );
    if (tier) {
      patchText(topbarAccountTierTag, tier.toUpperCase());
      topbarAccountTierTag.className = `wm-account-tier-tag tier-${tier}`;
      patchAttr(topbarAccountTierTag, 'hidden', false);
    } else {
      patchAttr(topbarAccountTierTag, 'hidden', true);
    }

    const activePct = parseOptionalPct(activeMeta?.gemini5hPct);
    const g5hText = activePct !== null ? ` · 5h Gemini 余 ${activePct}%` : '';
    topbarAccountBtn.title = `当前账号: ${displayName}${activeEmail ? ` (${activeEmail})` : ''}${tier ? ` · ${tier.toUpperCase()}` : ''}${g5hText}`;
  }

  async function loadTopbarAccounts() {
    try {
      const res = await callSidecarApi('/api/accounts', { method: 'GET' });
      if (typeof res?.actionNonce === 'string' && res.actionNonce) {
        topbarAccountNonce = res.actionNonce;
      }
      if (res && !res.error && Array.isArray(res.accounts)) {
        topbarAccountList = res.accounts;
        const liveStatus = getHostAccountStatus();
        const liveHost = getHostActiveEmail();
        if (liveStatus === 'signedOut') {
          topbarCurrentEmail = '';
        } else if (liveHost) {
          topbarCurrentEmail = liveHost;
        } else if (res.selectedEmail) {
          topbarCurrentEmail = res.selectedEmail;
        }
        applyPublicAccountMetaMap(res.accountMeta);
        syncTopbarAccountOptions();
        void refreshAllAccountsQuota({ force: false });
      }
    } catch {}
  }

  void loadTopbarAccounts();
  const onAccountsChanged = () => {
    if (!disposed) void refreshAllAccountsQuota({ force: false });
  };
  window.addEventListener?.('agy:accounts-changed', onAccountsChanged);

  // --- 顶栏一键重启 Antigravity 按钮 ---
  const topbarRestartIcon = createSvgIcon('refresh', { size: 12 });
  const topbarRestartLabel = h('span', { text: '重启' });
  let isTopbarRestarting = false;
  let topbarRestartResetTimer = null;
  function resetTopbarRestartBtn() {
    if (topbarRestartResetTimer) {
      clearTimeout(topbarRestartResetTimer);
      topbarRestartResetTimer = null;
    }
    isTopbarRestarting = false;
    patchClasses(topbarRestartBtn, { 'is-restarting': false });
    patchText(topbarRestartLabel, '重启');
    patchAttr(topbarRestartBtn, 'disabled', false);
  }

  const topbarRestartBtn = h(
    'button',
    {
      type: 'button',
      className: 'wm-topbar-restart-btn',
      title: '重启 Antigravity 客户端',
      'aria-label': '重启 Antigravity',
      onClick: async (e) => {
        e.stopPropagation();
        if (isTopbarRestarting) return;
        isTopbarRestarting = true;
        patchClasses(topbarRestartBtn, { 'is-restarting': true });
        patchText(topbarRestartLabel, '重启中…');
        patchAttr(topbarRestartBtn, 'disabled', true);
        if (topbarRestartResetTimer) clearTimeout(topbarRestartResetTimer);
        topbarRestartResetTimer = setTimeout(() => {
          if (!disposed) resetTopbarRestartBtn();
        }, 9000);
        try {
          const res = await triggerBridgeHostRelaunch();
          if (res?.ok === false) {
            alert('重启失败: ' + (res?.error || '无法定位 Antigravity 进程'));
            resetTopbarRestartBtn();
          }
        } catch (err) {
          alert('重启异常: ' + (err?.message || err));
          resetTopbarRestartBtn();
        }
      },
    },
    [topbarRestartIcon, topbarRestartLabel]
  );

  function syncShadowButtonGroup(shadowRoot, buttons) {
    const currentBtns = Array.from(shadowRoot.children).filter(
      (el) => el.tagName && el.tagName.toUpperCase() !== 'STYLE'
    );
    const alreadyMatch =
      currentBtns.length === buttons.length &&
      buttons.every((btn, idx) => currentBtns[idx] === btn);
    if (alreadyMatch) return;
    for (const btn of buttons) {
      shadowRoot.appendChild(btn);
    }
  }

  function restorePatchedTopbarActionToolbar() {
    if (!patchedTopbarActionToolbar) return;
    try {
      if (patchedTopbarActionToolbar.style) {
        patchedTopbarActionToolbar.style.marginLeft = patchedTopbarActionToolbarPrevMargin;
      }
    } catch {
      // 忽略还原宿主工具栏边距异常
    }
    patchedTopbarActionToolbar = null;
    patchedTopbarActionToolbarPrevMargin = '';
  }

  function syncSplitHostChildren(splitToTopbar) {
    if (splitToTopbar) {
      syncShadowButtonGroup(capsuleShadow, [capsuleBtn]);
      syncShadowButtonGroup(topbarActionsShadow, [
        multiBtn,
        topbarRestartBtn,
        topbarUpdateBtn,
      ]);
      isTopbarSplitMode = true;
    } else {
      syncShadowButtonGroup(capsuleShadow, [
        multiBtn,
        capsuleBtn,
        topbarRestartBtn,
        topbarUpdateBtn,
      ]);
      restorePatchedTopbarActionToolbar();
      try {
        topbarActionsHost.remove();
      } catch {}
      isTopbarSplitMode = false;
    }
  }

  syncSplitHostChildren(false);

  // --- 2. 创建 Body 顶层浮层 Portal Shadow Host ---
  const portalHost = document.createElement('div');
  portalHost.id = PORTAL_HOST_ID;
  portalHost.className = 'wm-portal-host';
  const portalShadow = portalHost.attachShadow({ mode: 'open' });
  attachShadowStyles(portalShadow, stylesCss, { slimCapsule: false });

  const initialSettings = telemetryStore.getState().telemetry?.settings;

  // 悬停全景概览浮层（完全解耦至 widgetRegistry，由 hoverModules 动态驱动 0..4 个独立组件，零硬编码）
  const hoverUpdateVerText = h('span', { text: t('capsule.hoverNewVerGeneric') });
  const hoverUpdateHintText = h('span', {
    className: 'wm-hover-update-hint',
    text: t('capsule.hoverUpdateHintTopbarGeneric'),
  });
  const hoverUpdateBar = h(
    'div',
    {
      className: 'wm-hover-update-bar',
      hidden: true,
    },
    [
      h('span', { className: 'wm-hover-update-left' }, [
        createSvgIcon('arrow-down', { size: 11 }),
        hoverUpdateVerText,
      ]),
      hoverUpdateHintText,
    ]
  );

  const hoverWidgetsContainer = h('div', { className: 'wm-hover-widgets' });
  const hoverWidgetHost = createDynamicWidgetHost({
    containerEl: hoverWidgetsContainer,
    mode: 'hover',
    isVisibleFn: () => Boolean(tooltipOpen && !disposed),
    initialModuleKeys: DEFAULT_CLIENT_HOVER_MODULES,
    getCtxAgentId: () =>
      resolveOverlayCtxInspectorAgentId(
        telemetryStore.getState().telemetry,
        uiStore.getState().ctxInspectorAgentId
      ),
  });

  const hoverTipEl = h(
    'div',
    {
      className: 'wm-hover-tip',
      hidden: true,
    },
    [hoverUpdateBar, hoverWidgetsContainer]
  );

  // 对话栏上方 AI 额度条专属极简全部配额悬浮面板（无需焦点，鼠标放上即显示所有模型池详情）
  const quotaHoverBodyEl = h('div', {
    className: 'wm-cqb-pop-body',
    'data-agy-zh-guard': '1',
  });
  const quotaHoverEl = h(
    'div',
    {
      className: 'wm-hover-tip wm-cqb-hover-panel',
      'data-agy-zh-guard': '1',
      hidden: true,
    },
    [quotaHoverBodyEl]
  );

  // 顶栏居中折甲楔代理（SunderWedge Divert）悬浮状态详情卡片
  const armorHoverBodyEl = h('div', {
    className: 'wm-armor-pop-body',
    'data-agy-zh-guard': '1',
  });
  const armorHoverEl = h(
    'div',
    {
      className: 'wm-hover-tip wm-armor-hover-panel',
      'data-agy-zh-guard': '1',
      hidden: true,
    },
    [armorHoverBodyEl]
  );
  armorHoverEl.addEventListener?.('mouseenter', () => {
    clearArmorHoverLeaveTimer();
  });
  armorHoverEl.addEventListener?.('mouseleave', () => {
    scheduleArmorHoverClose();
  });
  armorHoverEl.addEventListener?.('mousedown', (e) => {
    e.stopPropagation?.();
  });
  armorHoverEl.addEventListener?.('click', (e) => {
    e.stopPropagation?.();
  });

  // 左侧多会话实时看板浮层（受控复用 LiveActivityWidget，保持零硬编码与同一套计时器状态机）
  const multiPinBadge = h('span', {
    className: 'wm-pin-badge',
    hidden: true,
    text: t('multi.pinned'),
  });
  const multiRunningMetaEl = h('span', {
    className: 'panel-meta text-mono',
    text: t('multi.loading'),
  });
  const multiEmptyTextEl = h('span', { text: t('multi.empty') });
  const multiEmptyEl = h('div', { className: 'wm-multi-empty' }, [
    h('span', { className: 'wm-multi-empty-left' }, [
      h('span', { className: 'wm-idle-dot' }),
      multiEmptyTextEl,
    ]),
  ]);
  const multiRunningWidget = LiveActivityWidget({
    defaultExpandRunningSubs: true,
    showSessionExtras: true,
    isVisibleFn: () => Boolean(multiOpen && !document.hidden && !disposed),
    onSelectSession: inspectSessionInMonitor,
    onLayoutChange: () => {
      if (multiOpen) {
        patchClasses(multiPanelEl, { 'is-instant': true });
        positionFloatingElements();
      }
    },
  });

  const multiTitleTextEl = h('span', { text: t('multi.title') });
  const multiHeaderEl = h('div', { className: 'panel-header wm-multi-header' }, [
    h('span', { className: 'panel-title' }, [
      createSvgIcon('pulse', { size: 13 }),
      multiTitleTextEl,
      multiPinBadge,
    ]),
    multiRunningMetaEl,
  ]);

  const multiPanelEl = h(
    'div',
    {
      className: 'wm-multi-panel',
      role: 'dialog',
      'aria-label': t('multi.ariaDialog'),
      hidden: true,
      onMouseenter: (e) => {
        recordPointerCoords(e);
        if (multiLeaveTimer) {
          clearTimeout(multiLeaveTimer);
          multiLeaveTimer = null;
        }
      },
      onMouseleave: (e) => {
        recordPointerCoords(e);
        if (!multiPinned) {
          scheduleMultiHoverClose();
        }
      },
    },
    [multiHeaderEl, multiEmptyEl, multiRunningWidget.el]
  );

  // 完整四标签悬浮容器（首次打开主弹窗时按需懒挂载 App，彻底消除宿主窗口冷启动开销）
  uiStore.setState({ monitorVisible: false });
  let appInstance = null;
  const popoverEl = h(
    'div',
    {
      className: 'wm-popover-panel',
      role: 'dialog',
      'aria-label': t('capsule.ariaMonitor'),
      hidden: true,
    },
    []
  );

  // --- 2b. 左侧边栏 Kuromi Suite 扳手入口 + 主工作区全屏设置台 ---
  const SUITE_HOST_STYLE_ID = 'agy-kuromi-suite-stage-host-styles';
  const SUITE_NAV_ID = 'agy-kuromi-suite-nav';
  const SUITE_STAGE_ID = 'agy-kuromi-suite-stage';
  const SUITE_DEFAULT_NAV_CLASS =
    'agy-button agy-button-custom inline-flex items-center font-medium transition-colors select-none outline-none cursor-pointer disabled:opacity-50 flex-grow w-full justify-start select-none font-normal h-8 min-w-0 gap-1.5 px-2 py-1 rounded-lg bg-transparent text-secondary-foreground hover:bg-sidebar-muted hover:text-foreground';
  const SUITE_WRENCH_SVG =
    '<svg class="agy-kuromi-suite-nav-svg" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M450-140v-200h60v70h310v60H510v70h-60Zm-310-70v-60h230v60H140Zm170-140v-70H140v-60h170v-70h60v200h-60Zm140-70v-60h370v60H450Zm140-170v-200h60v70h170v60H650v70h-60Zm-450-70v-60h370v60H140Z"/></svg>';

  let suiteStageActive = false;

  const SUITE_HOST_CSS_TEXT = `
      #${SUITE_NAV_ID} {
        box-sizing: border-box;
        border: none !important;
        margin: 0;
        text-decoration: none;
        outline: none !important;
      }
      #${SUITE_NAV_ID}[data-active="true"] {
        background-color: rgba(124, 77, 219, 0.08) !important;
        background-image: linear-gradient(90deg, rgba(124, 77, 219, 0.14) 0%, rgba(154, 114, 232, 0.06) 62%, rgba(124, 77, 219, 0.02) 100%) !important;
        color: #4b3488 !important;
        box-shadow: inset 3.5px 0 0 0 #7c4ddb, inset 0 0 0 1px rgba(124, 77, 219, 0.22);
        font-weight: 500;
      }
      body.theme-dark #${SUITE_NAV_ID}[data-active="true"],
      body.dark #${SUITE_NAV_ID}[data-active="true"] {
        background-color: #262038 !important;
        background-image: linear-gradient(90deg, rgba(156, 128, 224, 0.22) 0%, rgba(115, 86, 186, 0.10) 62%, rgba(38, 32, 56, 0.25) 100%) !important;
        color: #f2eefb !important;
        box-shadow: inset 3.5px 0 0 0 #b388ff, inset 0 0 0 1px rgba(179, 136, 255, 0.24);
      }
      .agy-kuromi-suite-nav-svg {
        width: 16px;
        height: 16px;
        flex-shrink: 0;
        display: block;
      }
      body[data-agy-kuromi-suite-active="true"] [data-testid="sidebar-navigation-items"] :is(a, button):not(#${SUITE_NAV_ID}):not([data-testid="new-conversation-button"]),
      body[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-selected="true"]:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):not([data-kuromi-live="done"]) {
        background-color: transparent !important;
        background-image: none !important;
        box-shadow: none !important;
      }
      body[data-agy-kuromi-suite-active="true"] [data-testid="sidebar-navigation-items"] :is(a, button):not(#${SUITE_NAV_ID}):not([data-testid="new-conversation-button"])::before,
      body[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-selected="true"]:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):not([data-kuromi-live="done"])::before {
        opacity: 0 !important;
      }
      .agy-kuromi-suite-sheet-row {
        display: flex !important;
        flex-direction: row !important;
        align-items: stretch !important;
        min-width: 0 !important;
        min-height: 0 !important;
      }
      #${SUITE_STAGE_ID} {
        position: relative;
        flex: 1 1 0%;
        min-width: 0;
        min-height: 0;
        margin: 6px 8px 8px 8px;
        height: calc(100% - 14px);
        display: none;
        flex-direction: column;
        overflow: hidden;
        background: #faf8fd;
        border-radius: 18px;
        border: 1px solid rgba(42, 30, 72, 0.10);
        box-shadow: 0 4px 16px -4px rgba(28, 20, 48, 0.08);
        box-sizing: border-box;
      }
      body.theme-dark #${SUITE_STAGE_ID},
      body.dark #${SUITE_STAGE_ID} {
        background: #181521;
        border-color: rgba(235, 226, 255, 0.10);
        box-shadow: 0 8px 24px -8px rgba(0, 0, 0, 0.45);
      }
      body[data-agy-kuromi-suite-active="true"] #${SUITE_STAGE_ID} {
        display: flex;
      }
      body[data-agy-kuromi-suite-active="true"] .agy-kuromi-suite-main-col {
        position: fixed !important;
        right: -9999px !important;
        top: 0 !important;
        width: 400px !important;
        height: 680px !important;
        opacity: 0 !important;
        pointer-events: none !important;
        overflow: hidden !important;
      }
      body[data-agy-kuromi-suite-active="true"] [data-side-panel-body],
      body[data-agy-kuromi-suite-active="true"] [data-side-panel-strip] {
        display: none !important;
      }
      body[data-kuromi-theme-preset="claude"] #${SUITE_NAV_ID} {
        position: relative;
        border-radius: 6px !important;
      }
      body[data-kuromi-theme-preset="claude"] #${SUITE_NAV_ID}[data-active="true"] {
        background-color: #f6efe3 !important;
        background-image: none !important;
        color: #201a14 !important;
        box-shadow: 0 1px 2px rgba(54, 38, 22, 0.07), inset 0 0 0 1px rgba(54, 38, 22, 0.10) !important;
        font-weight: 500;
      }
      body.theme-dark[data-kuromi-theme-preset="claude"] #${SUITE_NAV_ID}[data-active="true"],
      body.dark[data-kuromi-theme-preset="claude"] #${SUITE_NAV_ID}[data-active="true"] {
        background-color: rgba(255, 255, 255, 0.065) !important;
        background-image: none !important;
        color: #f2efe9 !important;
        box-shadow: inset 0 0 0 1px rgba(245, 240, 230, 0.08) !important;
      }
      body[data-kuromi-theme-preset="claude"] #${SUITE_NAV_ID}[data-active="true"]::before {
        content: "";
        position: absolute;
        left: 4px;
        top: 7px;
        bottom: 7px;
        width: 2px;
        border-radius: 999px;
        background: linear-gradient(180deg, #d97757 0%, #b8502b 100%);
        box-shadow: 0 0 6px rgba(184, 80, 43, 0.34);
        pointer-events: none;
        z-index: 2;
      }
      body.theme-dark[data-kuromi-theme-preset="claude"] #${SUITE_NAV_ID}[data-active="true"]::before,
      body.dark[data-kuromi-theme-preset="claude"] #${SUITE_NAV_ID}[data-active="true"]::before {
        background: linear-gradient(180deg, #f0a37e 0%, #d97757 100%);
        box-shadow: 0 0 8px rgba(217, 119, 87, 0.48);
      }
      body[data-kuromi-theme-preset="claude"] #${SUITE_STAGE_ID} {
        margin: 0 !important;
        height: 100% !important;
        border-radius: 0 !important;
        border: 0 !important;
        box-shadow: none !important;
        background: #eee7da !important;
      }
      body.theme-dark[data-kuromi-theme-preset="claude"] #${SUITE_STAGE_ID},
      body.dark[data-kuromi-theme-preset="claude"] #${SUITE_STAGE_ID} {
        background: #141413 !important;
        border: 0 !important;
        box-shadow: none !important;
      }
    `;

  function ensureSuiteHostCss() {
    let stEl = document.getElementById(SUITE_HOST_STYLE_ID);
    const created = !stEl;
    if (!stEl) {
      stEl = document.createElement('style');
      stEl.id = SUITE_HOST_STYLE_ID;
    }
    if (created || stEl.textContent !== SUITE_HOST_CSS_TEXT) {
      stEl.textContent = SUITE_HOST_CSS_TEXT;
    }
    if (created) {
      (document.head || document.documentElement).appendChild(stEl);
    }
  }

  function findSuiteNavAnchor() {
    const cowartNav =
      document.getElementById('agy-cowart-nav-item') ||
      document.getElementById('agy-cowart-sidebar-nav');
    if (cowartNav && cowartNav.parentElement) {
      return { anchor: cowartNav, pos: 'afterend', container: cowartNav.parentElement };
    }
    const navContainer = document.querySelector('[data-testid="sidebar-navigation-items"]');
    if (!navContainer) return null;
    const candidates = [...navContainer.querySelectorAll('a, button')].filter(
      (el) => el.id !== SUITE_NAV_ID
    );
    for (const el of candidates) {
      const text = (el.innerText || el.textContent || '').trim();
      const href = String(el.getAttribute('href') || '').toLowerCase();
      if (href.includes('automation') || text === '自动化' || text === 'Automations' || text.includes('自动化')) {
        return { anchor: el, pos: 'afterend', container: el.parentElement };
      }
    }
    for (const el of candidates) {
      const href = String(el.getAttribute('href') || '').toLowerCase();
      if (href.includes('customization')) {
        return { anchor: el, pos: 'beforebegin', container: el.parentElement };
      }
    }
    return candidates[0]
      ? { anchor: candidates[candidates.length - 1], pos: 'afterend', container: candidates[0].parentElement }
      : null;
  }

  function resolveSuiteSidebarNavClass(container, anchorEl) {
    const sibling = container
      ? [...container.querySelectorAll('a, button')].find(
          (el) =>
            el.id !== SUITE_NAV_ID &&
            el.id !== 'agy-cowart-nav-item' &&
            el.id !== 'agy-cowart-sidebar-nav' &&
            (el.getAttribute('href') === '/customizations' || (el.className || '').includes('agy-button'))
        )
      : null;
    const raw = String(sibling?.className || anchorEl?.className || '').trim();
    if (!raw) return SUITE_DEFAULT_NAV_CLASS;
    const tokens = raw.split(/\s+/).filter((cls) => {
      if (!cls) return false;
      if (cls === 'bg-sidebar-accent' || cls === '!bg-sidebar-accent') return false;
      if (cls === 'text-sidebar-accent-foreground' || cls === 'text-foreground') return false;
      return true;
    });
    if (!tokens.includes('bg-transparent')) tokens.push('bg-transparent');
    if (!tokens.includes('text-secondary-foreground')) tokens.push('text-secondary-foreground');
    return tokens.join(' ');
  }

  function findSuiteMainWorkspaceNodes() {
    const body = document.querySelector('[data-main-content-body]');
    if (!body) return null;
    let mainCol = body.parentElement;
    while (mainCol && mainCol.parentElement) {
      const parent = mainCol.parentElement;
      if (
        parent.matches?.('.agy-sheet[data-sheet-inset]') ||
        parent.closest?.('.agy-sheet[data-sheet-inset]')
      ) {
        if (
          mainCol.querySelector('[data-main-content-header]') ||
          mainCol.getBoundingClientRect().height > 200
        ) {
          return { sheetRow: parent, mainCol };
        }
      }
      mainCol = mainCol.parentElement;
    }
    const fallbackCol = body.parentElement;
    if (fallbackCol && fallbackCol.parentElement) {
      return { sheetRow: fallbackCol.parentElement, mainCol: fallbackCol };
    }
    return null;
  }

  const suiteStageHost = document.createElement('section');
  suiteStageHost.id = SUITE_STAGE_ID;
  suiteStageHost.className = 'wm-suite-stage-host';
  suiteStageHost.setAttribute('data-agy-zh-guard', '1');
  suiteStageHost.setAttribute('data-code', 'true');
  const suiteStageShadow = suiteStageHost.attachShadow({ mode: 'open' });
  attachShadowStyles(suiteStageShadow, stylesCss, { slimCapsule: false });

  let suiteConsole = null;
  function ensureSuiteConsoleMounted() {
    if (!suiteConsole) {
      suiteConsole = KuromiSuiteConsole({
        onClose: () => closeSuiteStage(),
        onHostAppearanceChange: () => syncPortalAppearance(telemetryStore.getState().telemetry?.settings),
      });
      suiteStageShadow.appendChild(suiteConsole.el);
    }
    return suiteConsole;
  }

  const suiteNavBtn = document.createElement('button');
  suiteNavBtn.type = 'button';
  suiteNavBtn.id = SUITE_NAV_ID;
  suiteNavBtn.className = SUITE_DEFAULT_NAV_CLASS;
  suiteNavBtn.setAttribute('data-testid', 'sidebar-kuromi-suite-button');
  suiteNavBtn.setAttribute('data-agy-zh-guard', '1');
  suiteNavBtn.setAttribute('data-code', 'true');
  suiteNavBtn.setAttribute('data-active', 'false');
  suiteNavBtn.innerHTML = `<span class="shrink-0 flex items-center">${SUITE_WRENCH_SVG}</span><span class="truncate">KuroGravity</span>`;
  suiteNavBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (suiteStageActive) {
      closeSuiteStage();
    } else {
      openSuiteStage('suite');
    }
  });

  function ensureSuiteStageDocked() {
    if (disposed || typeof document === 'undefined') return;
    ensureSuiteHostCss();
    const loc = findSuiteNavAnchor();
    if (loc && loc.container && loc.anchor) {
      const targetCls = resolveSuiteSidebarNavClass(loc.container, loc.anchor);
      if (suiteNavBtn.className !== targetCls) {
        suiteNavBtn.className = targetCls;
      }
      if (loc.pos === 'afterend') {
        if (loc.anchor.nextElementSibling !== suiteNavBtn) {
          loc.anchor.insertAdjacentElement('afterend', suiteNavBtn);
        }
      } else if (loc.anchor.previousElementSibling !== suiteNavBtn) {
        loc.anchor.insertAdjacentElement('beforebegin', suiteNavBtn);
      }
      const nextActive = suiteStageActive ? 'true' : 'false';
      if (suiteNavBtn.getAttribute('data-active') !== nextActive) {
        suiteNavBtn.setAttribute('data-active', nextActive);
      }
    }
    if (suiteStageActive) {
      const nodes = findSuiteMainWorkspaceNodes();
      if (nodes) {
        nodes.sheetRow.classList.add('agy-kuromi-suite-sheet-row');
        nodes.mainCol.classList.add('agy-kuromi-suite-main-col');
        if (suiteStageHost.parentElement !== nodes.sheetRow) {
          nodes.sheetRow.appendChild(suiteStageHost);
        }
      }
    }
  }

  function openSuiteStage(tabKey = 'suite') {
    if (disposed) return;
    setPopoverOpen(false);
    setMultiOpen(false);
    setAccountMenuOpen(false);
    try {
      window.dispatchEvent(new CustomEvent('agy:stage-activate', { detail: { source: 'kuromi-suite' } }));
    } catch {}
    ensureSuiteHostCss();
    const nodes = findSuiteMainWorkspaceNodes();
    if (nodes) {
      nodes.sheetRow.classList.add('agy-kuromi-suite-sheet-row');
      nodes.mainCol.classList.add('agy-kuromi-suite-main-col');
      if (suiteStageHost.parentElement !== nodes.sheetRow) {
        nodes.sheetRow.appendChild(suiteStageHost);
      }
    }
    suiteStageActive = true;
    document.body?.setAttribute('data-agy-kuromi-suite-active', 'true');
    suiteNavBtn.setAttribute('data-active', 'true');
    uiStore.setState({ suiteStageOpen: true, suiteStageTab: tabKey || 'suite' }, { sync: true });
    const consoleInst = ensureSuiteConsoleMounted();
    const curTel = telemetryStore.getState().telemetry;
    applyAppearanceToRoot(suiteStageHost, curTel?.settings, {
      includeFontScale: true,
    });
    applyAppearanceToRoot(consoleInst.el, curTel?.settings, {
      includeFontScale: true,
    });
    consoleInst.refs.onOpen(tabKey || 'suite');
    syncPromptCacheOverlayAlert(curTel);
    window.dispatchEvent(new Event('resize'));
  }

  function closeSuiteStage() {
    if (!suiteStageActive && !uiStore.getState().suiteStageOpen) return;
    suiteStageActive = false;
    document.body?.removeAttribute('data-agy-kuromi-suite-active');
    suiteNavBtn.setAttribute('data-active', 'false');
    uiStore.setState({ suiteStageOpen: false }, { sync: true });
    syncPromptCacheOverlayAlert(telemetryStore.getState().telemetry);
    window.dispatchEvent(new Event('resize'));
  }

  openSuiteStageFn = openSuiteStage;

  const onSuiteStageActivate = (e) => {
    const src = e?.detail?.source;
    if (src && src !== 'kuromi-suite' && suiteStageActive) {
      closeSuiteStage();
    }
  };
  const onSuiteNavDocClick = (e) => {
    if (!suiteStageActive) return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (target.closest(`#${SUITE_NAV_ID}`) || target.closest(`#${SUITE_STAGE_ID}`)) return;
    const clickedSidebar = target.closest(
      '[data-testid="sidebar-navigation-items"] a, [data-testid="sidebar-navigation-items"] button, .agy-sidebar-row, [data-testid="new-conversation-button"]'
    );
    if (clickedSidebar) {
      closeSuiteStage();
    }
  };
  window.addEventListener('agy:stage-activate', onSuiteStageActivate);
  document.addEventListener('click', onSuiteNavDocClick, true);


  function ensureAppMounted() {
    if (!appInstance) {
      appInstance = App();
      popoverEl.appendChild(appInstance.el);
    }
    return appInstance;
  }


  function syncPortalAppearance(settings) {
    applyAppearanceToRoot(capsuleHost, settings, { includeFontScale: false });
    applyAppearanceToRoot(topbarActionsHost, settings, { includeFontScale: false });
    applyAppearanceToRoot(topbarArmorHost, settings, { includeFontScale: false });
    applyAppearanceToRoot(composerQuotaHost, settings, { includeFontScale: false });
    applyAppearanceToRoot(sidebarAccountHost, settings, { includeFontScale: false });
    applyAppearanceToRoot(portalHost, settings, { includeFontScale: true });
    applyAppearanceToRoot(suiteStageHost, settings, { includeFontScale: true });
    if (suiteConsole) {
      applyAppearanceToRoot(suiteConsole.el, settings, { includeFontScale: true });
    }
    const scaleKey = portalHost.getAttribute?.('data-font-scale') || 'md';
    const fontScaleVar = portalHost.style?.getPropertyValue?.('--ui-font-scale') || '';
    const panelScaleVar = portalHost.style?.getPropertyValue?.('--ui-panel-scale') || '';
    const fontFamilyVar = portalHost.style?.getPropertyValue?.('--font-sans') || '';
    const colorScheme = portalHost.getAttribute?.('data-color-scheme') || 'light';
    const kuromiTheme = portalHost.getAttribute?.('data-kuromi-theme') || 'on';
    const themePreset = portalHost.getAttribute?.('data-theme-preset') || 'kuromi';
    const modernUi = portalHost.getAttribute?.('data-modern-ui') || 'true';
    for (const el of [popoverEl, hoverTipEl, quotaHoverEl, multiPanelEl, topbarAccountMenu, cacheAlertToastEl]) {
      if (!el) continue;
      if (el.getAttribute?.('data-font-scale') !== scaleKey) {
        el.setAttribute?.('data-font-scale', scaleKey);
      }
      if (el.getAttribute?.('data-color-scheme') !== colorScheme) {
        el.setAttribute?.('data-color-scheme', colorScheme);
      }
      if (el.getAttribute?.('data-kuromi-theme') !== kuromiTheme) {
        el.setAttribute?.('data-kuromi-theme', kuromiTheme);
      }
      if (el.getAttribute?.('data-theme-preset') !== themePreset) {
        el.setAttribute?.('data-theme-preset', themePreset);
      }
      if (el.getAttribute?.('data-modern-ui') !== modernUi) {
        el.setAttribute?.('data-modern-ui', modernUi);
      }
      if (fontScaleVar) el.style?.setProperty?.('--ui-font-scale', fontScaleVar);
      else el.style?.removeProperty?.('--ui-font-scale');
      if (panelScaleVar) el.style?.setProperty?.('--ui-panel-scale', panelScaleVar);
      else el.style?.removeProperty?.('--ui-panel-scale');
      if (fontFamilyVar) el.style?.setProperty?.('--font-sans', fontFamilyVar);
      else el.style?.removeProperty?.('--font-sans');
    }
  }

  // --- 2.5 主会话 Prompt Cache 临期悬浮提醒（含红光边缘与一键复制 /compact，避让顶部额度条和冬日积雪） ---
  const cacheAlertGlowEl = h('div', {
    className: 'wm-cache-alert-glow',
    'aria-hidden': 'true',
    hidden: true,
  });
  const cacheAlertTitleEl = h('div', { className: 'wm-cache-alert-title', text: '' });
  const cacheAlertMetaEl = h('div', { className: 'wm-cache-alert-meta text-mono', text: '' });
  const cacheAlertCopyTextEl = h('span', { text: t('promptCache.copyCompactBtn') });
  let activeCacheAlertCycleKey = '';
  let cacheAlertCopyTimer = null;
  let cacheAlertTickTimer = null;
  const dismissedCacheAlertCycles = new Set();

  function rememberDismissedCacheCycle(cycleKey) {
    if (!cycleKey) return;
    if (dismissedCacheAlertCycles.has(cycleKey)) dismissedCacheAlertCycles.delete(cycleKey);
    dismissedCacheAlertCycles.add(cycleKey);
    while (dismissedCacheAlertCycles.size > 32) {
      const oldest = dismissedCacheAlertCycles.values().next().value;
      if (!oldest) break;
      dismissedCacheAlertCycles.delete(oldest);
    }
  }

  function stopCacheAlertTicker() {
    if (cacheAlertTickTimer) {
      clearInterval(cacheAlertTickTimer);
      cacheAlertTickTimer = null;
    }
  }

  function hideCacheAlertBanner({ markDismissed = false } = {}) {
    if (markDismissed && activeCacheAlertCycleKey) {
      rememberDismissedCacheCycle(activeCacheAlertCycleKey);
    }
    activeCacheAlertCycleKey = '';
    if (cacheAlertCopyTimer) {
      clearTimeout(cacheAlertCopyTimer);
      cacheAlertCopyTimer = null;
    }
    patchText(cacheAlertCopyTextEl, t('promptCache.copyCompactBtn'));
    patchAttr(cacheAlertGlowEl, 'hidden', true);
    patchAttr(cacheAlertToastEl, 'hidden', true);
  }

  const cacheAlertCopyBtn = h(
    'button',
    {
      type: 'button',
      className: 'wm-cache-alert-copy-btn',
      onClick: async (e) => {
        e?.stopPropagation?.();
        const ok = await copyTextWithFeedback('/compact', t('promptCache.copiedCompactToast'));
        if (disposed) return;
        if (ok) {
          patchText(cacheAlertCopyTextEl, t('promptCache.copiedCompactBtn'));
          if (cacheAlertCopyTimer) clearTimeout(cacheAlertCopyTimer);
          cacheAlertCopyTimer = setTimeout(() => {
            cacheAlertCopyTimer = null;
            if (!disposed) patchText(cacheAlertCopyTextEl, t('promptCache.copyCompactBtn'));
          }, 1800);
        }
      },
    },
    [createSvgIcon('copy', { size: 11 }), cacheAlertCopyTextEl]
  );

  const cacheAlertDismissBtn = h(
    'button',
    {
      type: 'button',
      className: 'wm-cache-alert-dismiss-btn',
      'aria-label': t('promptCache.dismissAlert'),
      title: t('promptCache.dismissAlert'),
      onClick: (e) => {
        e?.stopPropagation?.();
        hideCacheAlertBanner({ markDismissed: true });
      },
    },
    [createSvgIcon('close', { size: 11 })]
  );

  const cacheAlertToastEl = h(
    'div',
    {
      className: 'wm-cache-alert-toast',
      role: 'status',
      'aria-live': 'polite',
      hidden: true,
      'data-agy-zh-guard': '1',
    },
    [
      h('div', { className: 'wm-cache-alert-icon' }, [createSvgIcon('clock', { size: 14 })]),
      h('div', { className: 'wm-cache-alert-copy' }, [cacheAlertTitleEl, cacheAlertMetaEl]),
      h('div', { className: 'wm-cache-alert-actions' }, [cacheAlertCopyBtn, cacheAlertDismissBtn]),
    ]
  );

  portalShadow.appendChild(multiPanelEl);
  portalShadow.appendChild(hoverTipEl);
  portalShadow.appendChild(quotaHoverEl);
  portalShadow.appendChild(armorHoverEl);
  portalShadow.appendChild(popoverEl);
  portalShadow.appendChild(topbarAccountMenu);
  portalShadow.appendChild(cacheAlertGlowEl);
  portalShadow.appendChild(cacheAlertToastEl);

  let armorPulseTimer = null;
  function pulseTopbarArmorCapsule() {
    if (disposed) return;
    if (armorPulseTimer) {
      clearTimeout(armorPulseTimer);
      armorPulseTimer = null;
    }
    patchClasses(armorBtn, { 'is-wedge-flash': false });
    void armorBtn.offsetWidth;
    patchClasses(armorBtn, { 'is-wedge-flash': true });
    armorPulseTimer = setTimeout(() => {
      armorPulseTimer = null;
      if (!disposed) patchClasses(armorBtn, { 'is-wedge-flash': false });
    }, 680);
  }

  const sunderWedgeFx = createSunderWedgeLaunchController({
    portalShadow,
    getLeftSidebarRightEdge: (vw) => getLeftSidebarRightEdge(vw),
    getTelemetry: () => telemetryStore.getState().telemetry,
    extractRouteId: () => extractHostRouteCascadeId(),
    onPulseTopbar: pulseTopbarArmorCapsule,
  });

  function positionPromptCacheAlertBanner() {
    if (cacheAlertToastEl.hidden) return;
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;
    let composerRect = null;
    try {
      const ed = document.querySelector('[contenteditable="true"]');
      const box =
        ed?.closest?.('form, [data-testid*="composer"], [class*="rounded-2xl"], [class*="rounded-xl"]') ||
        ed?.parentElement;
      if (box && typeof box.getBoundingClientRect === 'function') {
        const r = box.getBoundingClientRect();
        if (r.width >= 160 && r.height >= 28) composerRect = r;
      }
    } catch {}

    let topCeiling = composerRect ? composerRect.top : vh - 120;
    try {
      const qBar = document.getElementById('ag-composer-quota-bar');
      if (qBar && qBar.isConnected) {
        const qr = qBar.getBoundingClientRect();
        if (qr.height > 0 && qr.top < topCeiling && composerRect && Math.abs(qr.bottom - composerRect.top) < 60) {
          topCeiling = Math.min(topCeiling, qr.top);
        }
      }
      const snowCap = document.getElementById('agy-kuromi-composer-snowcap');
      if (snowCap && snowCap.isConnected) {
        const sr = snowCap.getBoundingClientRect();
        if (sr.height > 0 && sr.top < topCeiling && composerRect && Math.abs(sr.bottom - composerRect.top) < 60) {
          topCeiling = Math.min(topCeiling, sr.top);
        }
      }
    } catch {}

    const toastW = Math.min(460, Math.max(260, composerRect ? composerRect.width : 400));
    const left = composerRect
      ? Math.max(12, Math.min(vw - toastW - 12, composerRect.left + (composerRect.width - toastW) / 2))
      : Math.max(12, Math.round((vw - toastW) / 2));
    const toastH = cacheAlertToastEl.offsetHeight || 48;
    const top = Math.max(14, Math.min(vh - toastH - 14, Math.round(topCeiling - toastH - 10)));
    cacheAlertToastEl.style.width = `${Math.round(toastW)}px`;
    cacheAlertToastEl.style.left = `${Math.round(left)}px`;
    cacheAlertToastEl.style.top = `${top}px`;

    if (composerRect) {
      cacheAlertGlowEl.style.left = `${Math.max(0, Math.round(composerRect.left - 18))}px`;
      cacheAlertGlowEl.style.top = `${Math.max(0, Math.round(composerRect.top - 18))}px`;
      cacheAlertGlowEl.style.width = `${Math.min(vw, Math.round(composerRect.width + 36))}px`;
      cacheAlertGlowEl.style.height = `${Math.min(vh, Math.round(composerRect.height + 36))}px`;
    }
  }

  function syncPromptCacheOverlayAlert(telemetry) {
    const settings = telemetry?.settings || null;
    const overlayEnabled = normalizePromptCacheOverlayAlert(settings?.promptCacheOverlayAlert);
    const ev = evaluatePromptCacheStatus(telemetry?.activeConversation?.promptCache || null, settings);
    const canShow =
      !suiteStageActive &&
      overlayEnabled &&
      ev.enabled &&
      ev.shouldAlert &&
      ev.state === 'expiring' &&
      (!ev.cycleKey || !dismissedCacheAlertCycles.has(ev.cycleKey));

    if (!canShow) {
      hideCacheAlertBanner({ markDismissed: false });
      if (!ev.enabled || (ev.state !== 'warm' && ev.state !== 'expiring')) {
        stopCacheAlertTicker();
      }
      return;
    }

    activeCacheAlertCycleKey = ev.cycleKey || '';
    const remText = formatPromptCacheCountdown(ev.remainingSec);
    const ctxText = formatPromptCacheContextSummary(ev.contextPct, ev.contextTokens);
    patchText(cacheAlertTitleEl, t('promptCache.alertExpiringTitle', { time: remText }));
    patchText(
      cacheAlertMetaEl,
      t('promptCache.alertMeta', {
        model: ev.modelLabel || ev.modelFamily || t('fmt.unknownModel'),
        ctx: ctxText,
      })
    );
    patchAttr(cacheAlertDismissBtn, 'aria-label', t('promptCache.dismissAlert'));
    patchAttr(cacheAlertDismissBtn, 'title', t('promptCache.dismissAlert'));
    patchAttr(cacheAlertGlowEl, 'hidden', false);
    patchAttr(cacheAlertToastEl, 'hidden', false);
    positionPromptCacheAlertBanner();

    if (!cacheAlertTickTimer) {
      cacheAlertTickTimer = setInterval(() => {
        if (disposed) {
          stopCacheAlertTicker();
          return;
        }
        const curTel = telemetryStore.getState().telemetry;
        syncPromptCacheOverlayAlert(curTel);
      }, 1000);
    }
  }

  syncPortalAppearance(initialSettings);
  (document.body || document.documentElement).appendChild(portalHost);

  // --- 3. 几何测量、IDE 主题桥接、顶栏停靠与防溢出定位 ---
  let patchedActionToolbar = null;
  let patchedActionToolbarPrevMargin = '';
  let observedWorkbench = null;
  let themeObserver = null;
  const mirroredThemeVars = new Map();
  const mirroredTypographyVars = new Map();

  function isUsableHostFontStack(raw) {
    const val = String(raw || '').trim();
    if (!val) return false;
    const bare = val.replace(/["']/g, '').trim();
    return !/^(?:initial|inherit|unset|revert|serif|sans-serif|monospace|times new roman|arial)$/i.test(
      bare
    );
  }

  function syncHostTypographyVars(rootCs, bodyCs, wbCs) {
    const readProp = (cs, prop, fallbackKey = '') => {
      if (!cs) return '';
      const v = String(cs.getPropertyValue?.(prop) || (fallbackKey ? cs[fallbackKey] : '') || '').trim();
      return isUsableHostFontStack(v) ? v : '';
    };
    const hostFontSans =
      readProp(rootCs, '--font-sans') ||
      readProp(bodyCs, '--font-sans') ||
      readProp(wbCs, '--vscode-font-family') ||
      readProp(bodyCs, 'font-family', 'fontFamily') ||
      readProp(rootCs, 'font-family', 'fontFamily');
    const hostFontMono =
      readProp(rootCs, '--font-mono') ||
      readProp(bodyCs, '--font-mono') ||
      readProp(wbCs, '--vscode-editor-font-family') ||
      readProp(rootCs, '--font-code');

    for (const [cssVar, val] of [
      ['--font-sans', hostFontSans],
      ['--font-mono', hostFontMono],
    ]) {
      const prevVal = mirroredTypographyVars.get(cssVar) || '';
      if (val) {
        if (prevVal !== val) {
          portalHost.style.setProperty?.(cssVar, val);
          mirroredTypographyVars.set(cssVar, val);
        }
      } else if (prevVal) {
        if (typeof portalHost.style.removeProperty === 'function') {
          portalHost.style.removeProperty(cssVar);
        } else {
          portalHost.style.setProperty?.(cssVar, '');
        }
        mirroredTypographyVars.delete(cssVar);
      }
    }
  }

  function restorePatchedActionToolbar() {
    if (!patchedActionToolbar) return;
    try {
      if (patchedActionToolbar.style) {
        patchedActionToolbar.style.marginLeft = patchedActionToolbarPrevMargin;
      }
    } catch {
      // 忽略还原宿主工具栏边距异常
    }
    patchedActionToolbar = null;
    patchedActionToolbarPrevMargin = '';
  }

  function syncWorkbenchThemeVars() {
    if (disposed) return null;
    try {
      if (
        typeof document === 'undefined' ||
        typeof document.querySelector !== 'function' ||
        typeof window.getComputedStyle !== 'function'
      ) {
        return null;
      }
      const workbenchEl = document.querySelector('.monaco-workbench');
      const rootCs = document.documentElement
        ? window.getComputedStyle(document.documentElement)
        : null;
      const bodyCs = document.body ? window.getComputedStyle(document.body) : null;
      const wbOnlyCs = workbenchEl ? window.getComputedStyle(workbenchEl) : null;
      syncHostTypographyVars(rootCs, bodyCs, wbOnlyCs);
      const nativeRootBg = String(
        rootCs?.getPropertyValue?.('--background') ||
          bodyCs?.getPropertyValue?.('--background') ||
          ''
      ).trim();
      if (nativeRootBg) {
        if (mirroredThemeVars.size > 0) {
          for (const k of mirroredThemeVars.keys()) {
            portalHost.style.removeProperty?.(k);
            capsuleHost.style.removeProperty?.(k);
            topbarActionsHost.style.removeProperty?.(k);
            topbarArmorHost.style.removeProperty?.(k);
            composerQuotaHost.style.removeProperty?.(k);
            suiteStageHost.style.removeProperty?.(k);
          }
          mirroredThemeVars.clear();
        }
        return workbenchEl || document.documentElement || null;
      }

      const themeSourceEl = workbenchEl || document.documentElement || document.body;
      if (!themeSourceEl) return null;
      const wbCs = window.getComputedStyle(themeSourceEl);
      const pick = (...names) => {
        for (const name of names) {
          const val = String(wbCs?.getPropertyValue?.(name) || '').trim();
          if (val) return val;
        }
        return '';
      };

      const nextVars = [
        [
          '--background',
          pick('--vscode-sideBar-background', '--vscode-editor-background', '--vscode-panel-background'),
        ],
        [
          '--card',
          pick(
            '--vscode-editorWidget-background',
            '--vscode-sideBar-background',
            '--vscode-editor-background'
          ),
        ],
        ['--foreground', pick('--vscode-foreground', '--vscode-editor-foreground')],
        [
          '--muted-foreground',
          pick('--vscode-descriptionForeground', '--vscode-sideBarTitle-foreground'),
        ],
        [
          '--border',
          pick(
            '--vscode-widget-border',
            '--vscode-panel-border',
            '--vscode-commandCenter-border',
            '--vscode-contrastBorder'
          ),
        ],
        [
          '--primary',
          pick('--vscode-textLink-foreground', '--vscode-button-background', '--vscode-focusBorder'),
        ],
        ['--destructive', pick('--vscode-errorForeground', '--vscode-editorError-foreground')],
      ];

      for (const [cssVar, val] of nextVars) {
        const prevVal = mirroredThemeVars.get(cssVar) || '';
        if (val) {
          if (prevVal !== val) {
            portalHost.style.setProperty?.(cssVar, val);
            capsuleHost.style.setProperty?.(cssVar, val);
            topbarActionsHost.style.setProperty?.(cssVar, val);
            topbarArmorHost.style.setProperty?.(cssVar, val);
            composerQuotaHost.style.setProperty?.(cssVar, val);
            suiteStageHost.style.setProperty?.(cssVar, val);
            mirroredThemeVars.set(cssVar, val);
          }
        } else if (prevVal) {
          if (typeof portalHost.style.removeProperty === 'function') {
            portalHost.style.removeProperty(cssVar);
          } else {
            portalHost.style.setProperty?.(cssVar, '');
          }
          if (typeof capsuleHost.style.removeProperty === 'function') {
            capsuleHost.style.removeProperty(cssVar);
          } else {
            capsuleHost.style.setProperty?.(cssVar, '');
          }
          if (typeof topbarActionsHost.style.removeProperty === 'function') {
            topbarActionsHost.style.removeProperty(cssVar);
          } else {
            topbarActionsHost.style.setProperty?.(cssVar, '');
          }
          if (typeof topbarArmorHost.style.removeProperty === 'function') {
            topbarArmorHost.style.removeProperty(cssVar);
          } else {
            topbarArmorHost.style.setProperty?.(cssVar, '');
          }
          if (typeof composerQuotaHost.style.removeProperty === 'function') {
            composerQuotaHost.style.removeProperty(cssVar);
          } else {
            composerQuotaHost.style.setProperty?.(cssVar, '');
          }
          if (typeof suiteStageHost.style.removeProperty === 'function') {
            suiteStageHost.style.removeProperty(cssVar);
          } else {
            suiteStageHost.style.setProperty?.(cssVar, '');
          }
          mirroredThemeVars.delete(cssVar);
        }
      }
      return themeSourceEl;
    } catch {
      return null;
    }
  }

  function ensureWorkbenchThemeObserved() {
    const wb = syncWorkbenchThemeVars();
    syncPortalAppearance(telemetryStore.getState().telemetry?.settings);
    if (wb && wb !== observedWorkbench && themeObserver) {
      observedWorkbench = wb;
      try {
        themeObserver.observe(wb, { attributes: true, attributeFilter: ['class', 'style'] });
      } catch {
        // 忽略工作台属性观察异常
      }
    }
  }

  let cachedDockTarget = null;
  function isCachedDockTargetValid(dock) {
    if (!dock) return false;
    if (dock.kind === 'sidebar-hidden') {
      return Boolean(
        getEffectiveWindowMountMode() === 'sidebar' &&
          capsuleHost.getAttribute('data-dock') === 'sidebar-hidden'
      );
    }
    return Boolean(
      capsuleHost.isConnected &&
        dock.targetContainer?.isConnected &&
        dock.targetContainer.contains(capsuleHost) &&
        capsuleHost.getAttribute('data-dock') === dock.kind &&
        (!dock.titlebar || dock.titlebar.isConnected)
    );
  }
  function getFastRuntimeDockTarget() {
    if (isCachedDockTargetValid(cachedDockTarget)) {
      return cachedDockTarget;
    }
    const resolved = resolveRuntimeDockTarget();
    cachedDockTarget = resolved || null;
    return resolved;
  }

  function resolveRuntimeDockTarget() {
    return resolveActiveDockTarget({
      capsuleNode: capsuleHost,
      portalNode: portalHost,
      patchedNode: patchedActionToolbar,
    });
  }

  const isComposerDockKind = (kind) => kind === 'composer' || kind === 'composer-bottom';

  function isDockPlacementSynced(dock) {
    const curDockAttr = capsuleHost.getAttribute('data-dock');
    if (dock?.kind === 'sidebar-hidden') {
      return Boolean(
        portalHost.isConnected &&
        !capsuleHost.isConnected &&
        !topbarActionsHost.isConnected &&
        !isTopbarSplitMode &&
        curDockAttr === 'sidebar-hidden'
      );
    }
    if (!capsuleHost.isConnected || !portalHost.isConnected) return false;
    if (!dock) {
      if (isTopbarSplitMode || topbarActionsHost.isConnected) return false;
      if (isIdeExtensionChatFrame()) {
        return curDockAttr === 'pending-composer' && capsuleHost.style.display === 'none';
      }
      return curDockAttr === 'fixed';
    }
    if (capsuleHost.style.display === 'none') return false;
    if (!dock.targetContainer?.contains?.(capsuleHost) || curDockAttr !== dock.kind) return false;
    if (isComposerDockKind(dock.kind)) {
      if (dock.anchorNode) {
        if (dock.insertAfter) {
          if (!isImmediatelyAfterNode(capsuleHost, dock.anchorNode)) return false;
        } else if (!isImmediatelyBeforeNode(capsuleHost, dock.anchorNode)) {
          return false;
        }
      } else {
        const lastEl =
          dock.targetContainer.lastElementChild !== undefined
            ? dock.targetContainer.lastElementChild
            : dock.targetContainer.children?.[dock.targetContainer.children.length - 1] ||
              dock.targetContainer.lastChild;
        if (lastEl !== capsuleHost) return false;
      }
      if (!isIdeExtensionChatFrame()) {
        if (!isTopbarSplitMode || !topbarActionsHost.isConnected) return false;
        const tbDock = resolveTitlebarDockTarget();
        const curTbAttr = topbarActionsHost.getAttribute('data-dock');
        if (tbDock) {
          if (curTbAttr !== tbDock.kind || !tbDock.targetContainer?.contains?.(topbarActionsHost)) {
            return false;
          }
          if (tbDock.kind === 'ide-titlebar' && tbDock.targetContainer.firstChild !== topbarActionsHost) {
            return false;
          }
        } else if (curTbAttr !== 'fixed') {
          return false;
        }
      } else if (isTopbarSplitMode || topbarActionsHost.isConnected) {
        return false;
      }
    } else if (isTopbarSplitMode || topbarActionsHost.isConnected) {
      return false;
    }
    return true;
  }

  const isMac = () => isMacHostPlatform(telemetryStore.getState().telemetry);

  function updateFixedFallbackPositionFor(hostEl) {
    if (!hostEl) return;
    const dockMode = hostEl.getAttribute('data-dock');
    if (dockMode === 'flow' || dockMode === 'ide-titlebar' || isComposerDockKind(dockMode)) {
      hostEl.style.top = '';
      hostEl.style.right = '';
      return;
    }
    try {
      const vw = Number(window.innerWidth || 1280);
      const minRight = isMac() ? 12 : 144;
      let rightOffset = minRight;
      const anchor = findNativeTopRightAnchor();
      if (anchor?.getBoundingClientRect) {
        const r = anchor.getBoundingClientRect();
        if (r.width > 0 && r.left > 0 && r.left < vw) {
          rightOffset = Math.max(minRight, Math.ceil(vw - r.left + 6));
        }
      }
      hostEl.style.top = '7px';
      hostEl.style.right = `${rightOffset}px`;
    } catch {
      // 忽略回退坐标计算异常
    }
  }

  function updateFixedFallbackPosition() {
    updateFixedFallbackPositionFor(capsuleHost);
    if (isTopbarSplitMode) {
      updateFixedFallbackPositionFor(topbarActionsHost);
    }
  }

  function syncCapsuleOsAttr() {
    const nextOs = isMac() ? 'mac' : 'default';
    if (capsuleHost.getAttribute('data-os') !== nextOs) {
      patchAttr(capsuleHost, 'data-os', nextOs);
      if (capsuleHost.getAttribute('data-dock') === 'fixed') {
        updateFixedFallbackPositionFor(capsuleHost);
      }
    }
    if (topbarActionsHost.getAttribute('data-os') !== nextOs) {
      patchAttr(topbarActionsHost, 'data-os', nextOs);
      if (isTopbarSplitMode && topbarActionsHost.getAttribute('data-dock') === 'fixed') {
        updateFixedFallbackPositionFor(topbarActionsHost);
      }
    }
  }

  function measureAvailableTitlebarWidth(dockTarget) {
    try {
      const titlebar = dockTarget?.titlebar || null;
      if (dockTarget?.kind === 'composer-bottom' && titlebar?.getBoundingClientRect) {
        const cRect = titlebar.getBoundingClientRect();
        if (cRect.width > 0) {
          return cRect.width - 16;
        }
      }
      if (dockTarget?.kind === 'composer' && titlebar?.getBoundingClientRect) {
        const cRect = titlebar.getBoundingClientRect();
        const aRect = dockTarget.anchorNode?.getBoundingClientRect?.();
        if (cRect.width > 0) {
          const leftEdge =
            Number.isFinite(dockTarget.leftClusterRightEdge) &&
            dockTarget.leftClusterRightEdge > cRect.left + 12
              ? dockTarget.leftClusterRightEdge
              : cRect.left + 12;
          const leftOccupied = Math.max(12, leftEdge - cRect.left);
          const effectiveAnchorRect =
            aRect && aRect.width > 0
              ? aRect
              : dockTarget.targetContainer?.querySelector?.('[data-kes-footer-model="1"], [data-kes-footer-actions="1"]')?.getBoundingClientRect?.() || null;
          if (effectiveAnchorRect && effectiveAnchorRect.width > 0) {
            const rightOccupied = Math.max(
              effectiveAnchorRect.width + 8,
              cRect.right - effectiveAnchorRect.left
            );
            return cRect.width - leftOccupied - rightOccupied - 16;
          }
          if (!dockTarget.anchorNode) {
            return cRect.width - leftOccupied - 28;
          }
        }
      }

      if (dockTarget?.kind === 'ide-titlebar' && titlebar?.getBoundingClientRect) {
        const tbRect = titlebar.getBoundingClientRect();
        if (tbRect.width > 0) {
          let leftContentWidth = 12;
          const leftGroup =
            titlebar.querySelector?.(':scope > .titlebar-left') ||
            titlebar.querySelector?.('.titlebar-left');
          if (leftGroup) {
            let leftSum = 0;
            if (typeof window.getComputedStyle === 'function') {
              leftSum += parseFloat(window.getComputedStyle(leftGroup).paddingLeft) || 0;
            }
            if (leftGroup.children) {
              for (const child of leftGroup.children) {
                if (child?.getBoundingClientRect) {
                  leftSum += Math.max(0, child.getBoundingClientRect().width);
                }
              }
            }
            leftContentWidth = Math.min(Math.round(tbRect.width * 0.45), Math.max(12, leftSum));
          }

          let minCenterWidth = 0;
          const centerGroup =
            titlebar.querySelector?.(':scope > .titlebar-center') ||
            titlebar.querySelector?.('.titlebar-center');
          if (centerGroup?.getBoundingClientRect) {
            const cr = centerGroup.getBoundingClientRect();
            if (cr.width > 0 && cr.height > 0) {
              minCenterWidth = Math.min(220, Math.ceil(cr.width));
            }
          }

          let rightSiblingsWidth = 0;
          let hasVisibleWindowControls = false;
          const rightGroup = dockTarget.targetContainer;
          if (rightGroup?.children) {
            for (const child of rightGroup.children) {
              if (child === capsuleHost || !child?.getBoundingClientRect) continue;
              const cw = Math.max(0, child.getBoundingClientRect().width);
              rightSiblingsWidth += cw;
              if (cw > 0 && child.classList?.contains?.('window-controls-container')) {
                hasVisibleWindowControls = true;
              }
            }
          }
          if (navigator?.windowControlsOverlay?.visible) {
            const wcoRect = navigator.windowControlsOverlay.getTitlebarAreaRect?.();
            if (wcoRect && wcoRect.width > 0) {
              if (!hasVisibleWindowControls && tbRect.right > wcoRect.right + 4) {
                rightSiblingsWidth += tbRect.right - wcoRect.right;
              }
              const leftOverlayInset = wcoRect.left - tbRect.left;
              if (leftOverlayInset > leftContentWidth) {
                leftContentWidth = Math.min(
                  Math.round(tbRect.width * 0.45),
                  Math.ceil(leftOverlayInset)
                );
              }
            }
          }

          return tbRect.width - leftContentWidth - minCenterWidth - rightSiblingsWidth - 28;
        }
      }

      if (titlebar?.getBoundingClientRect) {
        const tbRect = titlebar.getBoundingClientRect();
        if (tbRect.width > 0) {
          const titleEl = titlebar.firstElementChild;
          const titleInner = titleEl?.firstElementChild;
          const macTrafficReserve = isMac() ? 80 : 168;
          const contentStart = titleInner?.getBoundingClientRect
            ? Math.max(8, titleInner.getBoundingClientRect().left - tbRect.left)
            : tbRect.left < macTrafficReserve
              ? macTrafficReserve - tbRect.left
              : 12;
          const minTitleWidth = 180;
          let siblingButtonsWidth = 64;
          let rightPad = 8;
          const rightGroup = capsuleHost.parentElement;
          if (rightGroup && rightGroup !== titlebar) {
            const auxOpen =
              typeof document.querySelector === 'function' &&
              Boolean(
                document.querySelector(
                  '[data-testid="aux-pane-sash"], [data-split-sash="true"], [data-side-panel-body]'
                )
              );
            const root =
              typeof document.querySelector === 'function'
                ? document.querySelector('div.h-screen.w-screen')
                : null;
            const rightClusterVar =
              root?.style?.getPropertyValue?.('--right-cluster-width')?.trim() || '';
            if (auxOpen) {
              rightPad = 8;
            } else if (rightClusterVar) {
              rightPad = Math.max(8, (parseFloat(rightClusterVar) || 44) - 4);
            } else if (typeof window.getComputedStyle === 'function') {
              rightPad = parseFloat(window.getComputedStyle(rightGroup).paddingRight) || 0;
            }
            if (rightGroup.children) {
              let sum = 0;
              for (const child of rightGroup.children) {
                if (child !== capsuleHost && child.getBoundingClientRect) {
                  sum += child.getBoundingClientRect().width;
                }
              }
              if (sum > 0) siblingButtonsWidth = sum + 8;
            }
          }
          return tbRect.width - contentStart - minTitleWidth - rightPad - siblingButtonsWidth;
        }
      }
      if (window.innerWidth) {
        return window.innerWidth - 360;
      }
    } catch {
      // 忽略测量异常
    }
    return 320;
  }

  function positionFloatingElements() {
    if (disposed || !capsuleBtn.getBoundingClientRect) return;
    try {
      if (topbarAccountMenuOpen) {
        positionAccountMenu();
      }
      if (quotaHoverOpen) {
        positionQuotaHoverPanel();
      }
      if (armorHoverOpen) {
        positionArmorHoverPanel();
      }
      const capRectRaw = capsuleBtn.getBoundingClientRect();
      const hasVisibleCap = Boolean(capRectRaw && (capRectRaw.width > 0 || capRectRaw.height > 0));
      const bRect = hasVisibleCap ? capRectRaw : quotaBarEl.getBoundingClientRect?.();
      if (!bRect || (bRect.width === 0 && bRect.height === 0)) return;
      const vw = Number(window.innerWidth || 1280);
      const vh = Number(window.innerHeight || 800);
      const navRight = getLeftSidebarRightEdge(vw);
      const minLeft = navRight > 0 ? Math.max(12, navRight + 12) : 12;
      const curSettings = telemetryStore.getState().telemetry?.settings;
      const panelScale =
        PANEL_SCALE_FACTORS[normalizeClientFontScale(curSettings?.fontScale)] ?? 1;
      const defaultCardW = Math.min(
        Math.round(FLOATING_CARD_WIDTH * panelScale),
        Math.max(280, vw - 24)
      );
      const defaultMultiW = Math.min(
        Math.round(MULTI_PANEL_WIDTH * panelScale),
        Math.max(280, vw - 24)
      );
      const curDockKind = capsuleHost.getAttribute('data-dock');
      const isDockComposer = isComposerDockKind(curDockKind);
      const isDockComposerBottom = curDockKind === 'composer-bottom';
      const isMultiInComposer = isDockComposer && !isTopbarSplitMode;

      if (multiOpen) {
        const mRect = multiBtn.getBoundingClientRect?.() || bRect;
        const anchorRect = mRect.width > 0 || mRect.height > 0 ? mRect : bRect;
        const rawW =
          Number(multiPanelEl.offsetWidth) ||
          Number(multiPanelEl.getBoundingClientRect?.().width) ||
          defaultMultiW;
        const panelW = Math.min(rawW, Math.max(280, vw - minLeft - 12));
        const panelH =
          Number(multiPanelEl.offsetHeight) ||
          Number(multiPanelEl.getBoundingClientRect?.().height) ||
          320;
        const spaceBelowMulti = vh - anchorRect.bottom - 12;
        const spaceAboveMulti = anchorRect.top - 16;
        const openMultiAbove =
          (isMultiInComposer && spaceAboveMulti > spaceBelowMulti) ||
          (anchorRect.bottom + 6 + panelH > vh - 8 && spaceAboveMulti > spaceBelowMulti);

        let top;
        let maxMultiH;
        if (openMultiAbove) {
          maxMultiH = Math.max(180, Math.floor(anchorRect.top - 20));
          multiPanelEl.style.maxHeight = `${maxMultiH}px`;
          const effMultiH = Math.min(Number(multiPanelEl.offsetHeight) || panelH, maxMultiH);
          top = Math.max(12, Math.round(anchorRect.top - effMultiH - 8));
        } else {
          top = Math.max(38, Math.round(anchorRect.bottom + 6));
          maxMultiH = Math.max(240, vh - top - 12);
          multiPanelEl.style.maxHeight = `${maxMultiH}px`;
        }
        patchClasses(multiPanelEl, { 'is-above': openMultiAbove });
        let left = Math.round(anchorRect.left);
        left = Math.min(left, vw - panelW - 12);
        left = Math.max(minLeft, left);
        multiPanelEl.style.top = `${top}px`;
        multiPanelEl.style.left = `${left}px`;
      }

      const rightAnchorEdge =
        !isTopbarSplitMode && !topbarUpdateBtn.hasAttribute('hidden') && topbarUpdateBtn.getBoundingClientRect
          ? Math.max(bRect.right, topbarUpdateBtn.getBoundingClientRect().right || 0)
          : bRect.right;

      if (popoverOpen) {
        const maxPopCardW = Math.max(280, vw - minLeft - 12);
        const popWidthMode = normalizeClientPopoverWidthMode(curSettings?.popoverWidthMode);
        let desiredPopW = Math.min(Math.round(POPOVER_BASE_WIDTH * panelScale), maxPopCardW);
        if (popWidthMode === 'custom') {
          desiredPopW = Math.min(
            normalizeClientPopoverWidth(curSettings?.popoverWidth),
            maxPopCardW
          );
        } else if (typeof popoverEl.querySelectorAll === 'function') {
          const panes = popoverEl.querySelectorAll('.table-viewport.is-step-table');
          for (const pane of panes) {
            let anc = pane;
            let inHiddenTree = false;
            while (anc && anc !== popoverEl) {
              if (anc.hasAttribute?.('hidden')) {
                inHiddenTree = true;
                break;
              }
              anc = anc.parentElement || anc.parentNode;
            }
            if (inHiddenTree) continue;
            const tableEl = pane.querySelector?.('.steps-data-table') || pane.firstElementChild;
            if (!tableEl) continue;
            const paneClientW = Number(pane.clientWidth || 0);
            const curPopW = Number(
              popoverEl.offsetWidth ||
                popoverEl.getBoundingClientRect?.().width ||
                POPOVER_BASE_WIDTH
            );
            let naturalTableW = 0;
            if (tableEl.style) {
              const prevW = tableEl.style.width || '';
              tableEl.style.width = 'max-content';
              naturalTableW = Math.ceil(
                Number(
                  tableEl.getBoundingClientRect?.().width ||
                    tableEl.scrollWidth ||
                    tableEl.offsetWidth ||
                    0
                )
              );
              tableEl.style.width = prevW;
            } else {
              naturalTableW = Math.ceil(Number(tableEl.scrollWidth || tableEl.offsetWidth || 0));
            }
            if (naturalTableW > 0) {
              const chromeW =
                paneClientW > 0 && curPopW >= paneClientW
                  ? Math.max(24, curPopW - paneClientW)
                  : 34;
              desiredPopW = Math.max(
                desiredPopW,
                Math.min(POPOVER_MAX_AUTO_WIDTH, maxPopCardW, naturalTableW + chromeW + 4)
              );
            }
          }
        }
        popoverEl.style.setProperty?.('--wm-popover-w', `${desiredPopW}px`);
        popoverEl.style.width = `${desiredPopW}px`;

        const rawW =
          Number(popoverEl.offsetWidth) ||
          Number(popoverEl.getBoundingClientRect?.().width) ||
          desiredPopW;
        const panelW = Math.min(rawW, maxPopCardW);
        const spaceBelowPop = vh - bRect.bottom - 12;
        const spaceAbovePop = bRect.top - 16;
        const openPopAbove =
          (isDockComposer && spaceAbovePop > spaceBelowPop) ||
          (spaceBelowPop < 360 && spaceAbovePop > spaceBelowPop);

        let top;
        if (openPopAbove) {
          const maxPopH = Math.max(240, Math.floor(bRect.top - 20));
          const targetPopH = Math.min(588, maxPopH);
          popoverEl.style.height = `${targetPopH}px`;
          popoverEl.style.maxHeight = `${maxPopH}px`;
          const actualPopH = Math.min(Number(popoverEl.offsetHeight) || targetPopH, maxPopH);
          top = Math.max(12, Math.round(bRect.top - actualPopH - 8));
        } else {
          popoverEl.style.height = '';
          top = Math.max(38, Math.min(vh - 140, Math.round(bRect.bottom + 6)));
          popoverEl.style.maxHeight = `${Math.max(240, vh - top - 12)}px`;
        }
        patchClasses(popoverEl, { 'is-above': openPopAbove });
        let left = isDockComposerBottom
          ? Math.round((bRect.left + bRect.right) / 2 - panelW / 2)
          : Math.round(rightAnchorEdge - panelW);
        left = Math.min(left, vw - panelW - 12);
        left = Math.max(minLeft, left);
        popoverEl.style.top = `${top}px`;
        popoverEl.style.left = `${left}px`;
      }

      if (tooltipOpen && !popoverOpen && !multiOpen) {
        const rawW =
          Number(hoverTipEl.offsetWidth) ||
          Number(hoverTipEl.getBoundingClientRect?.().width) ||
          defaultCardW;
        const tipW = Math.min(rawW, Math.max(280, vw - minLeft - 12));
        const tipH =
          Number(hoverTipEl.offsetHeight) ||
          Number(hoverTipEl.getBoundingClientRect?.().height) ||
          480;
        const spaceBelowTip = vh - bRect.bottom - 12;
        const spaceAboveTip = bRect.top - 16;
        const openTipAbove =
          (isDockComposer && spaceAboveTip > spaceBelowTip) ||
          (bRect.bottom + 6 + tipH > vh - 8 && spaceAboveTip > spaceBelowTip);

        let top;
        if (openTipAbove) {
          const maxTipH = Math.max(220, Math.floor(bRect.top - 20));
          hoverTipEl.style.maxHeight = `${maxTipH}px`;
          const effTipH = Math.min(Number(hoverTipEl.offsetHeight) || tipH, maxTipH);
          top = Math.max(12, Math.round(bRect.top - effTipH - 8));
        } else {
          top = Math.max(38, Math.round(bRect.bottom + 6));
          hoverTipEl.style.maxHeight = `${Math.max(240, vh - top - 12)}px`;
        }
        patchClasses(hoverTipEl, { 'is-above': openTipAbove });
        let left = isDockComposerBottom
          ? Math.round((bRect.left + bRect.right) / 2 - tipW / 2)
          : Math.round(rightAnchorEdge - tipW);
        left = Math.min(left, vw - tipW - 12);
        left = Math.max(minLeft, left);
        hoverTipEl.style.top = `${top}px`;
        hoverTipEl.style.left = `${left}px`;
      }

    } catch {
      // 忽略定位异常
    }
  }

  function updateResponsiveLayout(dockOverride = undefined) {
    if (disposed) return;
    const dockTarget = dockOverride === undefined ? getFastRuntimeDockTarget() : dockOverride;
    if (dockTarget?.kind === 'sidebar-hidden') {
      syncSidebarAccountAlignment();
      if (topbarAccountMenuOpen || quotaHoverOpen) {
        positionFloatingElements();
      }
      return;
    }
    const avail = measureAvailableTitlebarWidth(dockTarget);
    // 先完成标题栏宽度读取再写入侧栏账号外边距，避免同帧读写交错触发强制重排
    syncSidebarAccountAlignment();
    const curTel = telemetryStore.getState().telemetry;
    const showMulti = curTel?.settings?.showTopbarMultiSession !== false;
    const curUpdateMode = normalizeClientUpdateMode(
      curTel?.settings?.pluginUpdateMode,
      curTel?.settings?.autoUpdatePlugin
    );
    const hasUpdate = Boolean(curTel?.cloudStatus?.updateAvailable) && curUpdateMode !== 'off';
    const rawSlots = normalizeClientTopbarSlots(curTel?.settings?.topbarCapsuleSlots);
    const activeDockKind =
      dockTarget?.kind || String(capsuleHost.getAttribute('data-dock') || '');
    const slotCount = filterCapsuleSlotsForMountMode(rawSlots, activeDockKind).length;
    const nextMode = computeCapsuleLayoutMode(avail, layoutMode, {
      showMulti: isTopbarSplitMode ? false : showMulti,
      hasUpdate: isTopbarSplitMode ? false : hasUpdate,
      slotCount,
    });
    if (nextMode !== layoutMode) {
      layoutMode = nextMode;
      capsuleHost.setAttribute('data-layout', layoutMode);
    }
    if (
      capsuleHost.getAttribute('data-dock') === 'fixed' ||
      (isTopbarSplitMode && topbarActionsHost.getAttribute('data-dock') === 'fixed')
    ) {
      updateFixedFallbackPosition();
    }
    if (popoverOpen || tooltipOpen || multiOpen || topbarAccountMenuOpen || quotaHoverOpen || armorHoverOpen) {
      positionFloatingElements();
    }
    updateArmorHudLayout();
  }

  let resizeObserver = null;
  let responsiveLayoutRafId = 0;
  function cancelResponsiveLayoutRaf() {
    if (!responsiveLayoutRafId) return;
    const cancelRaf =
      (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function'
        ? window.cancelAnimationFrame.bind(window)
        : null) || (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : null);
    cancelRaf?.(responsiveLayoutRafId);
    responsiveLayoutRafId = 0;
  }
  function scheduleResponsiveLayout() {
    if (disposed) return;
    const rafFn =
      (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame.bind(window)
        : null) || (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null);
    if (!rafFn) {
      updateResponsiveLayout();
      return;
    }
    if (responsiveLayoutRafId) return;
    responsiveLayoutRafId = rafFn(() => {
      responsiveLayoutRafId = 0;
      updateResponsiveLayout();
    });
  }

  function syncSidebarAccountAlignment() {
    if (disposed || typeof document === 'undefined') return;
    try {
      const parent = sidebarAccountHost.parentElement;
      const mbody =
        (suiteStageActive ? document.getElementById(SUITE_STAGE_ID) : null) ||
        document.querySelector('[data-main-content-body]');
      let desired = sidebarAccountHost.getAttribute('data-kuromi-theme') === 'on' ? 6 : 0;
      if (parent && mbody) {
        const pRect = parent.getBoundingClientRect();
        const mRect = mbody.getBoundingClientRect();
        if (pRect.height > 0 && mRect.height > 0) {
          desired = Math.max(0, Math.min(16, Math.round(mRect.top - pRect.top)));
        }
      }
      const nextVal = `${desired}px`;
      if (sidebarAccountHost.style.marginTop !== nextVal) {
        sidebarAccountHost.style.marginTop = nextVal;
      }
      if (sidebarAccountHost.style.marginBottom !== '0px') {
        sidebarAccountHost.style.marginBottom = '0px';
      }
    } catch {}
  }

  function ensureSidebarAccountDocked() {
    if (disposed || typeof document === 'undefined') return;
    try {
      const newConvBtn = document.querySelector('[data-testid="new-conversation-button"]');
      if (!newConvBtn || !newConvBtn.parentElement) return;
      const parent = newConvBtn.parentElement;
      if (
        sidebarAccountHost.parentElement !== parent ||
        sidebarAccountHost.nextElementSibling !== newConvBtn
      ) {
        parent.insertBefore(sidebarAccountHost, newConvBtn);
      }
      syncSidebarAccountAlignment();
    } catch {}
  }

  function ensureTopbarActionsDocked() {
    if (disposed) return;
    syncSplitHostChildren(true);
    const bodyOrDoc = document.body || document.documentElement;
    const tbDock = resolveTitlebarDockTarget();
    if (tbDock?.kind === 'ide-titlebar') {
      if (patchedTopbarActionToolbar !== tbDock.actionToolbar) {
        restorePatchedTopbarActionToolbar();
        if (tbDock.actionToolbar?.style) {
          patchedTopbarActionToolbar = tbDock.actionToolbar;
          patchedTopbarActionToolbarPrevMargin = tbDock.actionToolbar.style.marginLeft || '';
          tbDock.actionToolbar.style.marginLeft = '0px';
        }
      }
      if (
        topbarActionsHost.parentElement !== tbDock.targetContainer ||
        tbDock.targetContainer.firstChild !== topbarActionsHost
      ) {
        if (tbDock.targetContainer.firstChild) {
          tbDock.targetContainer.insertBefore(topbarActionsHost, tbDock.targetContainer.firstChild);
        } else {
          tbDock.targetContainer.appendChild(topbarActionsHost);
        }
      }
      patchAttr(topbarActionsHost, 'data-dock', 'ide-titlebar');
      if (topbarActionsHost.style.top) topbarActionsHost.style.top = '';
      if (topbarActionsHost.style.right) topbarActionsHost.style.right = '';
    } else if (tbDock?.kind === 'flow') {
      restorePatchedTopbarActionToolbar();
      if (topbarActionsHost.parentElement !== tbDock.targetContainer) {
        if (tbDock.targetContainer.firstChild && tbDock.targetContainer !== tbDock.titlebar) {
          tbDock.targetContainer.insertBefore(topbarActionsHost, tbDock.targetContainer.firstChild);
        } else {
          tbDock.targetContainer.appendChild(topbarActionsHost);
        }
      }
      patchAttr(topbarActionsHost, 'data-dock', 'flow');
      if (topbarActionsHost.style.top) topbarActionsHost.style.top = '';
      if (topbarActionsHost.style.right) topbarActionsHost.style.right = '';
    } else if (bodyOrDoc) {
      restorePatchedTopbarActionToolbar();
      if (topbarActionsHost.parentElement !== bodyOrDoc) {
        bodyOrDoc.appendChild(topbarActionsHost);
      }
      patchAttr(topbarActionsHost, 'data-dock', 'fixed');
      updateFixedFallbackPositionFor(topbarActionsHost);
    }
  }

  let cachedQuotaBarTarget = null;
  let observedModelTrigger = null;
  let modelTriggerObserver = null;
  let quotaBarRafId = 0;
  let quotaHoverOpen = false;

  function formatArmorUptimeShort(secRaw) {
    const sec = Number(secRaw);
    if (!Number.isFinite(sec) || sec < 0) return '--';
    if (sec < 60) return `${Math.round(sec)}s`;
    const mins = Math.floor(sec / 60);
    if (mins < 60) return `${mins}m ${Math.round(sec % 60)}s`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ${mins % 60}m`;
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h`;
  }

  function resolveArmorTitlebarElement() {
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function') {
      return null;
    }
    const tbDock = resolveTitlebarDockTarget();
    if (
      tbDock?.titlebar &&
      tbDock.titlebar.getAttribute?.('data-has-browser-hole') !== 'true'
    ) {
      return tbDock.titlebar;
    }
    const headerEl = document.querySelector(
      '[data-main-content-header]:not([data-has-browser-hole="true"])'
    );
    if (headerEl?.getBoundingClientRect) {
      const r = headerEl.getBoundingClientRect();
      if (r.width > 40 && r.height >= 24 && r.height <= 68) return headerEl;
    }
    const menuEl = document.querySelector(
      '[data-testid="title-menu-bar"]:not([data-has-browser-hole="true"])'
    );
    if (menuEl?.getBoundingClientRect) {
      const r = menuEl.getBoundingClientRect();
      if (r.width > 40 && r.height >= 24 && r.height <= 68) return menuEl;
    }
    return null;
  }

  function ensureTopbarArmorDocked() {
    if (disposed || typeof document === 'undefined') return;
    const curTel = telemetryStore.getState().telemetry;
    if (isIdeExtensionChatFrame() || curTel?.endpoint?.isRemote) {
      clearArmorHoverLeaveTimer();
      setArmorHoverOpen(false);
      restorePatchedArmorTitlebarPosition();
      try {
        topbarArmorHost.remove();
      } catch {}
      return;
    }

    const tbEl = resolveArmorTitlebarElement();
    if (tbEl) {
      if (patchedArmorTitlebarEl && patchedArmorTitlebarEl !== tbEl) {
        restorePatchedArmorTitlebarPosition();
      }
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try {
          const pos = String(window.getComputedStyle(tbEl)?.position || '');
          if (pos === 'static') {
            patchedArmorTitlebarEl = tbEl;
            patchedArmorTitlebarPrevPos = tbEl.style?.position || '';
            if (tbEl.style) tbEl.style.position = 'relative';
          }
        } catch {}
      }
      const lastChild = tbEl.lastElementChild || null;
      if (topbarArmorHost.parentElement !== tbEl) {
        if (lastChild && lastChild !== tbEl.firstElementChild) {
          tbEl.insertBefore(topbarArmorHost, lastChild);
        } else {
          tbEl.appendChild(topbarArmorHost);
        }
      }
      patchAttr(topbarArmorHost, 'data-dock', 'titlebar');
      patchAttr(topbarArmorHost, 'hidden', false);
      updateArmorHudLayout(tbEl);
      return;
    }

    restorePatchedArmorTitlebarPosition();
    const bodyOrDoc = document.body || document.documentElement;
    if (bodyOrDoc) {
      if (topbarArmorHost.parentElement !== bodyOrDoc) {
        bodyOrDoc.appendChild(topbarArmorHost);
      }
      patchAttr(topbarArmorHost, 'data-dock', 'fixed');
      patchAttr(topbarArmorHost, 'hidden', false);
      updateArmorHudLayout(null);
    }
  }

  function updateArmorHudLayout(tbOverride = undefined) {
    if (disposed || !topbarArmorHost.isConnected) return;
    try {
      const tbEl =
        tbOverride !== undefined
          ? tbOverride
          : topbarArmorHost.getAttribute('data-dock') === 'titlebar'
            ? topbarArmorHost.parentElement
            : null;
      if (!tbEl?.getBoundingClientRect) {
        patchStyleVar(topbarArmorHost, '--wm-armor-shift-x', '0px');
        return;
      }
      const tbRect = tbEl.getBoundingClientRect();
      if (tbRect.width <= 0 || tbRect.height <= 0) return;

      let leftLimit = tbRect.left + 16;
      const firstChild = tbEl.firstElementChild;
      if (firstChild && firstChild !== topbarArmorHost) {
        const fcRect = firstChild.getBoundingClientRect?.();
        const maxLeftCap = tbRect.left + Math.round(tbRect.width * 0.44);
        if (fcRect && fcRect.width > 0 && fcRect.right < tbRect.left + tbRect.width * 0.48) {
          leftLimit = Math.max(leftLimit, Math.min(maxLeftCap, Math.ceil(fcRect.right)));
        } else if (typeof firstChild.querySelectorAll === 'function') {
          const innerItems = firstChild.querySelectorAll(
            '[data-testid="breadcrumb-segment"], button, a, h1, h2, span'
          );
          let maxInnerRight = leftLimit;
          for (const node of innerItems) {
            if (!node?.getBoundingClientRect) continue;
            const nr = node.getBoundingClientRect();
            if (nr.width <= 0 || nr.height <= 0) continue;
            if (fcRect && nr.width >= fcRect.width - 12) continue;
            if (nr.right > maxInnerRight && nr.right <= maxLeftCap) {
              maxInnerRight = Math.ceil(nr.right);
            }
          }
          leftLimit = maxInnerRight;
        }
      }

      let rightLimit = tbRect.right - (isMac() ? 16 : 144);
      const rightCandidates = [
        capsuleHost.isConnected && tbEl.contains(capsuleHost) ? capsuleHost : null,
        topbarActionsHost.isConnected && tbEl.contains(topbarActionsHost)
          ? topbarActionsHost
          : null,
        tbEl.lastElementChild &&
        tbEl.lastElementChild !== topbarArmorHost &&
        tbEl.lastElementChild !== firstChild
          ? tbEl.lastElementChild
          : null,
      ];
      for (const cand of rightCandidates) {
        const cr = cand?.getBoundingClientRect?.();
        if (cr && cr.width > 0 && cr.height > 0 && cr.left > tbRect.left + 48) {
          rightLimit = Math.min(rightLimit, Math.floor(cr.left));
        }
      }

      const gap = rightLimit - leftLimit;
      if (gap < 68) {
        patchAttr(armorBtn, 'hidden', true);
        if (armorHoverOpen) setArmorHoverOpen(false);
        return;
      }
      patchAttr(armorBtn, 'hidden', false);

      const nextCompact = armorCompactMode ? gap < 152 : gap < 134;
      if (nextCompact !== armorCompactMode) {
        armorCompactMode = nextCompact;
        renderArmorHudState(telemetryStore.getState().telemetry);
      }

      const btnW = Math.ceil(armorBtn.getBoundingClientRect?.().width || (armorCompactMode ? 68 : 114));
      const idealCenter = tbRect.left + tbRect.width / 2;
      let center = idealCenter;
      if (center + btnW / 2 > rightLimit - 8) {
        center = rightLimit - 8 - btnW / 2;
      }
      if (center - btnW / 2 < leftLimit + 8) {
        center = Math.min(rightLimit - 8 - btnW / 2, leftLimit + 8 + btnW / 2);
      }
      const shiftPx = Math.round(center - idealCenter);
      patchStyleVar(topbarArmorHost, '--wm-armor-shift-x', `${shiftPx}px`);
    } catch {
      // 忽略居中测量异常
    }
  }

  function positionArmorHoverPanel() {
    if (disposed || !armorHoverOpen) return;
    try {
      const aRect = armorBtn.getBoundingClientRect?.();
      if (!aRect || (aRect.width === 0 && aRect.height === 0)) return;
      const vw = Number(window.innerWidth || 1280);
      const navRight = getLeftSidebarRightEdge(vw);
      const minLeft = navRight > 0 ? Math.max(12, navRight + 12) : 12;
      const rawW =
        Number(armorHoverEl.offsetWidth) ||
        Number(armorHoverEl.getBoundingClientRect?.().width) ||
        296;
      const tipW = Math.min(rawW, Math.max(240, vw - minLeft - 12));
      const top = Math.max(36, Math.round(aRect.bottom + 6));
      let left = Math.round((aRect.left + aRect.right) / 2 - tipW / 2);
      left = Math.min(left, vw - tipW - 12);
      left = Math.max(minLeft, left);
      patchClasses(armorHoverEl, { 'is-above': false });
      armorHoverEl.style.top = `${top}px`;
      armorHoverEl.style.left = `${left}px`;
    } catch {}
  }

  let lastArmorHoverSig = '';

  async function handleArmorToggle(patchOrEnabled) {
    if (disposed || isArmorToggling) return;
    const patch =
      patchOrEnabled && typeof patchOrEnabled === 'object'
        ? patchOrEnabled
        : { enabled: Boolean(patchOrEnabled) };
    isArmorToggling = true;
    lastArmorHoverSig = '';
    renderArmorHoverPanel(telemetryStore.getState().telemetry);
    try {
      const res = await callSidecarApi('/api/settings', {
        method: 'POST',
        body: { __agarmorAction: 'toggle', ...patch },
      });
      if (res?.agarmorProxy && typeof res.agarmorProxy === 'object') {
        const cur = telemetryStore.getState().telemetry;
        if (cur) {
          telemetryStore.setState({
            telemetry: {
              ...cur,
              agarmorProxy: res.agarmorProxy,
            },
          });
        }
        if (patch?.enabled === true && res.agarmorProxy.alive && res.agarmorProxy.enabled !== false) {
          sunderWedgeFx.play({ force: true });
        }
      }
      void fetchTelemetry({ force: true });
    } catch {
      void fetchTelemetry({ force: true });
    } finally {
      isArmorToggling = false;
      lastArmorHoverSig = '';
      const latest = telemetryStore.getState().telemetry;
      renderArmorHudState(latest);
      renderArmorHoverPanel(latest);
    }
  }

  function renderArmorHoverPanel(telemetry) {
    if (disposed || !armorHoverOpen) return;
    const ag = telemetry?.agarmorProxy || null;
    const port = Number(ag?.port || 50100);
    const alive = Boolean(ag?.alive);
    const mode = String(ag?.mode || (alive ? 'inject' : ''));
    const isPass = alive && (ag?.enabled === false || mode === 'passthrough');
    const isLoaded = alive && !isPass;
    const currentCid = String(extractHostRouteCascadeId() || '')
      .trim()
      .toLowerCase();
    const cleanList = Array.isArray(ag?.cleanSessions)
      ? ag.cleanSessions.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
      : [];
    const cleanHistory = Boolean(currentCid && cleanList.includes(currentCid));
    const tone = !alive ? 'tone-danger' : isPass ? 'tone-warn' : 'tone-ok';
    const badgeState = !ag
      ? '...'
      : !alive
        ? t('armor.stateOffline')
        : isPass
          ? t('armor.statePass')
          : t('armor.stateOnline');
    const sig = JSON.stringify([
      i18nStore.getState().locale,
      Boolean(ag),
      alive,
      isLoaded,
      currentCid,
      cleanHistory,
      isArmorToggling,
      port,
      mode,
      ag?.configuredMode || '',
      ag?.frame || '',
      Boolean(ag?.probeGate),
      ag?.egress || '',
      ag?.requests || 0,
      ag?.shaped || 0,
      ag?.bypassed || 0,
      ag?.sysCacheHits || 0,
      ag?.probeRetries || 0,
      ag?.uptimeSec ?? null,
      ag?.latencyMs ?? null,
      ag?.perf?.samples ?? 0,
      ag?.perf?.lastTurn?.at ?? 0,
      ag?.error || '',
    ]);
    if (sig === lastArmorHoverSig) return;
    lastArmorHoverSig = sig;

    const headLogoBtn = h(
      'button',
      {
        type: 'button',
        className: 'wm-armor-pop-logo-btn',
        title: '点击预览折甲楔居中动画',
        onClick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          sunderWedgeFx.play({ force: true });
        },
      },
      [createSunderWedgeMiniLogoEl({ className: `wm-armor-pop-logo ${tone}` })]
    );
    const headEl = h('div', { className: 'wm-armor-pop-head' }, [
      h('span', { className: 'wm-armor-pop-title' }, [
        headLogoBtn,
        h('span', { className: `wm-armor-pop-dot ${tone}`, 'aria-hidden': 'true' }),
        h('span', { text: t('armor.hoverTitle') }),
      ]),
      h('span', { className: `wm-armor-pop-badge ${tone}`, text: `:${port} · ${badgeState}` }),
    ]);

    const makeRow = (k, v) =>
      h('div', { className: 'wm-armor-pop-row' }, [
        h('span', { className: 'wm-armor-pop-key', text: k }),
        h('span', { className: 'wm-armor-pop-val', text: v, title: v }),
      ]);

    const children = [headEl];

    if (alive) {
      const switchRowEl = h('div', { className: 'wm-armor-switch-row' }, [
        h('span', {
          className: 'wm-armor-pop-key',
          text: isArmorToggling ? t('armor.switching') : t('armor.rowSwitch'),
        }),
        h(
          'div',
          {
            className: `wm-armor-seg-group${isArmorToggling ? ' is-busy' : ''}`,
            role: 'group',
          },
          [
            h(
              'button',
              {
                type: 'button',
                className: `wm-armor-seg-btn${isLoaded ? ' is-active tone-ok' : ''}`,
                disabled: isArmorToggling,
                'aria-pressed': isLoaded ? 'true' : 'false',
                'aria-label': t('armor.ariaSwitchLoad'),
                onClick: (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!isLoaded) void handleArmorToggle({ enabled: true });
                },
              },
              [
                h('span', { className: 'wm-armor-seg-dot', 'aria-hidden': 'true' }),
                h('span', { text: t('armor.actionLoad') }),
              ]
            ),
            h(
              'button',
              {
                type: 'button',
                className: `wm-armor-seg-btn${isPass ? ' is-active tone-warn' : ''}`,
                disabled: isArmorToggling,
                'aria-pressed': isPass ? 'true' : 'false',
                'aria-label': t('armor.ariaSwitchUnload'),
                onClick: (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!isPass) void handleArmorToggle({ enabled: false });
                },
              },
              [
                h('span', { className: 'wm-armor-seg-dot', 'aria-hidden': 'true' }),
                h('span', { text: t('armor.actionUnload') }),
              ]
            ),
          ]
        ),
      ]);
      children.push(switchRowEl);

      // 仅在退楔（isPass）状态下才显示「旧会话去头」，且严格按当前窗口会话 ID 独立开关
      if (isPass) {
        const hasSession = Boolean(currentCid);
        const cleanLabel = hasSession
          ? t('armor.rowCleanHistoryScoped', { id: `#${currentCid.slice(0, 6)}` })
          : t('armor.rowCleanHistory');
        const cleanRowEl = h('div', { className: 'wm-armor-switch-row' }, [
          h('span', {
            className: 'wm-armor-pop-key',
            text: cleanLabel,
            title: hasSession ? currentCid : t('armor.cleanNoSession'),
          }),
          hasSession
            ? h(
                'div',
                {
                  className: `wm-armor-seg-group${isArmorToggling ? ' is-busy' : ''}`,
                  role: 'group',
                },
                [
                  h(
                    'button',
                    {
                      type: 'button',
                      className: `wm-armor-seg-btn${!cleanHistory ? ' is-active tone-warn' : ''}`,
                      disabled: isArmorToggling,
                      'aria-pressed': !cleanHistory ? 'true' : 'false',
                      'aria-label': t('armor.ariaCleanOff'),
                      onClick: (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (cleanHistory) {
                          void handleArmorToggle({
                            conversationId: currentCid,
                            cleanHistory: false,
                          });
                        }
                      },
                    },
                    [
                      h('span', { className: 'wm-armor-seg-dot', 'aria-hidden': 'true' }),
                      h('span', { text: t('armor.cleanOff') }),
                    ]
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: `wm-armor-seg-btn${cleanHistory ? ' is-active tone-ok' : ''}`,
                      disabled: isArmorToggling,
                      'aria-pressed': cleanHistory ? 'true' : 'false',
                      'aria-label': t('armor.ariaCleanOn'),
                      onClick: (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (!cleanHistory) {
                          void handleArmorToggle({
                            conversationId: currentCid,
                            cleanHistory: true,
                          });
                        }
                      },
                    },
                    [
                      h('span', { className: 'wm-armor-seg-dot', 'aria-hidden': 'true' }),
                      h('span', { text: t('armor.cleanOn') }),
                    ]
                  ),
                ]
              )
            : h('span', {
                className: 'wm-armor-pop-val',
                text: t('armor.cleanNoSession'),
              }),
        ]);
        children.push(cleanRowEl);
      }
    }

    const rows = [];
    if (alive) {
      const gateLabel = ag?.probeGate ? t('armor.gateOn') : t('armor.gateOff');
      const modeDetail = isPass
        ? cleanHistory
          ? t('armor.modeUnloadedClean')
          : t('armor.modeUnloaded')
        : ag?.frame
          ? `${mode} (${ag.frame} · ${gateLabel})`
          : `${mode} · ${gateLabel}`;
      rows.push(makeRow(t('armor.rowMode'), modeDetail));
      rows.push(makeRow(t('armor.rowEgress'), ag?.egress || 'direct'));
      const bypassCount = Number(ag?.bypassed || 0);
      rows.push(
        makeRow(
          t('armor.rowTraffic'),
          isPass || bypassCount > 0
            ? t('armor.trafficBypassSummary', {
                req: Number(ag?.requests || 0),
                shaped: Number(ag?.shaped || 0),
                bypass: bypassCount,
              })
            : t('armor.trafficSummary', {
                req: Number(ag?.requests || 0),
                shaped: Number(ag?.shaped || 0),
                cache: Number(ag?.sysCacheHits || 0),
              })
        )
      );
      const latStr = ag?.latencyMs != null ? `${ag.latencyMs}ms` : '--';
      const upStr = formatArmorUptimeShort(ag?.uptimeSec);
      rows.push(makeRow(t('armor.rowHealth'), `${latStr} · ${upStr}`));
    } else {
      rows.push(makeRow(t('armor.rowMode'), `127.0.0.1:${port}`));
      rows.push(makeRow(t('armor.rowHealth'), ag?.error ? String(ag.error) : t('armor.stateOffline')));
    }

    children.push(h('div', { className: 'wm-armor-pop-rows' }, rows));
    if (alive && ag?.perf?.samples > 0 && ag?.perf?.lastTurn) {
      const lt = ag.perf.lastTurn;
      const pf = ag.perf;
      const pMs = Math.max(0, Number(lt.pluginOverheadMs || 0));
      const cMs = Math.max(0, Number(lt.proxyConnectMs || 0));
      const uMs = Math.max(0, Number(lt.upstreamTtfbMs || 0));
      const tMs = Math.max(0, Number(lt.thinkingMs || 0));
      const sMs = Math.max(0, Number(lt.streamMs || 0));
      const totalBar = Math.max(1, pMs + cMs + uMs + tMs + sMs);
      const wPct = (v) => `${Math.max(v > 0 ? 2 : 0, (v / totalBar) * 100).toFixed(1)}%`;

      const perfBoxEl = h('div', { className: 'wm-armor-perf-box' }, [
        h('div', { className: 'wm-armor-perf-head' }, [
          h('span', { text: t('armor.perfTitle') }),
          h('span', {
            className: 'wm-armor-perf-sub',
            text: `${t('armor.perfAvgTitle', { n: pf.samples })} · ${t('armor.perfReuseRate', { pct: pf.keepAliveHitPct ?? 0 })}`,
          }),
        ]),
        h('div', { className: 'wm-armor-perf-bar' }, [
          h('span', { className: 'wm-armor-pseg is-plugin', style: `width:${wPct(pMs)}` }),
          h('span', { className: 'wm-armor-pseg is-proxy', style: `width:${wPct(cMs)}` }),
          h('span', { className: 'wm-armor-pseg is-up', style: `width:${wPct(uMs)}` }),
          h('span', { className: 'wm-armor-pseg is-think', style: `width:${wPct(tMs)}` }),
          h('span', { className: 'wm-armor-pseg is-stream', style: `width:${wPct(sMs)}` }),
        ]),
        makeRow(
          t('armor.perfPlugin'),
          t('armor.perfPluginVal', {
            total: formatMsCompact(pMs),
            shape: lt.shapeMs || 0,
            gate: formatMsCompact(lt.gateBufferMs || 0),
            avg: formatMsCompact(pf.avgPluginOverheadMs || 0),
          })
        ),
        makeRow(
          t('armor.perfProxy'),
          t('armor.perfProxyVal', {
            cur: lt.reusedSocket ? t('armor.perfReused') : formatMsCompact(cMs),
            avg: formatMsCompact(pf.avgColdConnectMs || 0),
          })
        ),
        makeRow(
          t('armor.perfUpThinkLabel'),
          t('armor.perfUpThinkVal', {
            up: formatMsCompact(uMs),
            think: formatMsCompact(tMs),
            stream: formatMsCompact(sMs),
          })
        ),
      ]);
      children.push(perfBoxEl);
    }
    if (ag && !alive) {
      children.push(
        h('div', {
          className: 'wm-armor-pop-hint',
          text: t('armor.offlineHint', { port }),
        })
      );
    }
    armorHoverBodyEl.replaceChildren(...children);
  }

  function setArmorHoverOpen(nextOpen) {
    const targetOpen = Boolean(nextOpen && !disposed);
    if (targetOpen) {
      clearArmorHoverLeaveTimer();
      if (tooltipOpen) setTooltipOpen(false);
      if (quotaHoverOpen) setQuotaHoverOpen(false);
    }
    if (armorHoverOpen === targetOpen) {
      if (targetOpen) positionArmorHoverPanel();
      return;
    }
    armorHoverOpen = targetOpen;
    patchClasses(armorBtn, { 'is-open': armorHoverOpen });
    patchAttr(armorHoverEl, 'hidden', !armorHoverOpen);
    if (armorHoverOpen) {
      renderArmorHoverPanel(telemetryStore.getState().telemetry);
      positionArmorHoverPanel();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => positionArmorHoverPanel());
      }
    }
  }

  function renderArmorHudState(telemetry) {
    if (disposed) return;
    const ag = telemetry?.agarmorProxy || null;
    if (!telemetry || !ag) {
      patchClasses(armorBtn, {
        'is-running': false,
        'is-online': false,
        'is-waiting': false,
        'is-passthrough': false,
        'is-offline': false,
      });
      patchText(
        armorLabel,
        armorCompactMode ? t('armor.compactOnline') : t('armor.checking')
      );
      return;
    }
    const alive = Boolean(ag.alive);
    const isPass = alive && (ag.enabled === false || ag.mode === 'passthrough');
    const isOnline = alive && !isPass;
    const isOffline = !alive;
    patchClasses(armorBtn, {
      'is-running': isOnline,
      'is-online': isOnline,
      'is-waiting': isPass,
      'is-passthrough': isPass,
      'is-offline': isOffline,
    });
    const nextText = armorCompactMode
      ? isOnline
        ? t('armor.compactOnline')
        : isPass
          ? t('armor.compactPass')
          : t('armor.compactOffline')
      : isOnline
        ? t('armor.online')
        : isPass
          ? t('armor.passthrough')
          : t('armor.offline');
    patchText(armorLabel, nextText);
    if (armorHoverOpen) {
      renderArmorHoverPanel(telemetry);
      positionArmorHoverPanel();
    }
  }
  let quotaHoverLeaveTimer = null;
  let quotaHoverAnchorEl = null;

  function clearQuotaHoverLeaveTimer() {
    if (quotaHoverLeaveTimer) {
      clearTimeout(quotaHoverLeaveTimer);
      quotaHoverLeaveTimer = null;
    }
  }

  function scheduleQuotaHoverClose() {
    clearQuotaHoverLeaveTimer();
    quotaHoverLeaveTimer = setTimeout(() => {
      quotaHoverLeaveTimer = null;
      setQuotaHoverOpen(false);
    }, 160);
  }

  function positionQuotaHoverPanel() {
    if (disposed || !quotaHoverOpen) return;
    try {
      const styleMode = composerQuotaHost.getAttribute('data-quota-style') || 'transparent';
      const rawAnchor = quotaHoverAnchorEl && quotaHoverAnchorEl.isConnected !== false ? quotaHoverAnchorEl : quotaBarEl;
      const anchorRect =
        styleMode === 'tab'
          ? quotaBarEl.getBoundingClientRect?.() || rawAnchor.getBoundingClientRect?.()
          : rawAnchor.getBoundingClientRect?.();
      if (!anchorRect || (anchorRect.width === 0 && anchorRect.height === 0)) return;
      const vw = Number(window.innerWidth || 1280);
      const navRight = getLeftSidebarRightEdge(vw);
      const minLeft = navRight > 0 ? Math.max(12, navRight + 12) : 12;
      const maxTipW = Math.max(280, vw - minLeft - 12);
      const rawW =
        Number(quotaHoverEl.offsetWidth) ||
        Number(quotaHoverEl.getBoundingClientRect?.().width) ||
        312;
      const tipW = Math.min(rawW, maxTipW);
      const tipH =
        Number(quotaHoverEl.offsetHeight) ||
        Number(quotaHoverEl.getBoundingClientRect?.().height) ||
        140;
      const maxTipH = Math.max(120, Math.floor(anchorRect.top - 20));
      quotaHoverEl.style.maxHeight = `${maxTipH}px`;
      const effTipH = Math.min(Number(quotaHoverEl.offsetHeight) || tipH, maxTipH);
      const top = Math.max(12, Math.round(anchorRect.top - effTipH - 8));
      patchClasses(quotaHoverEl, { 'is-above': true });

      let left;
      if (styleMode === 'tab') {
        left = Math.round(anchorRect.left);
      } else if (rawAnchor === quotaRightEl) {
        left = Math.round(anchorRect.right - tipW);
      } else {
        left = Math.round(anchorRect.left);
      }
      left = Math.min(left, vw - tipW - 12);
      left = Math.max(minLeft, left);
      quotaHoverEl.style.top = `${top}px`;
      quotaHoverEl.style.left = `${left}px`;
    } catch {
      // 忽略全部额度悬浮面板定位异常
    }
  }

  let lastQuotaHoverSig = '';

  function formatQuotaHoverReset(iso) {
    if (!iso) return '';
    const raw = String(formatCountdown(iso) || '').trim();
    if (!raw || /未知|unknown/i.test(raw)) return '';
    return raw.replace(/(?:后重置|重置)$/, '').replace(/^in\s+/i, '').trim();
  }

  function renderComposerQuotaHoverPanel(telemetry, activePool) {
    if (disposed || !quotaHoverOpen) return;
    const quotas = telemetry?.quotas || {};
    const rawPools =
      Array.isArray(quotas.pools) && quotas.pools.length > 0
        ? quotas.pools
        : activePool
          ? [activePool]
          : [];
    const activeKey = String(activePool?.poolKey || activePool?.family || activePool?.poolLabel || '');
    const isSamePool = (p) => {
      if (!activeKey || !p) return false;
      const pk = String(p.poolKey || p.family || p.poolLabel || '');
      return pk === activeKey || (activePool?.poolLabel && p.poolLabel === activePool.poolLabel);
    };
    const ordered = [];
    for (const p of rawPools) {
      if (isSamePool(p)) ordered.push({ pool: p, isCurrent: true });
    }
    for (const p of rawPools) {
      if (!isSamePool(p)) ordered.push({ pool: p, isCurrent: false });
    }
    if (ordered.length === 0 && activePool) {
      ordered.push({ pool: activePool, isCurrent: true });
    }

    const isEn = isEnglishLocale();
    const wkLabel = t('quota.weeklyShort');
    const formatLeftText = (pctInt) => (isEn ? `${pctInt}% left` : `剩 ${pctInt}%`);
    const sigParts = [isEn ? 'en' : 'zh'];

    const poolEntries = ordered.map(({ pool, isCurrent }) => {
      const rawLabel = String(pool?.poolLabel || pool?.family || pool?.poolKey || 'AI').trim();
      const label = /^claude\s*[&/]\s*gpt$/i.test(rawLabel) ? 'Claude' : rawLabel;
      const rem5hRaw = pool?.remainingPct;
      const has5h = !pool?.pending && rem5hRaw != null && Number.isFinite(Number(rem5hRaw));
      const rem5h = has5h ? Math.max(0, Math.min(100, Number(rem5hRaw))) : 0;
      const used5h =
        has5h && pool?.usedPct != null && Number.isFinite(Number(pool.usedPct))
          ? Number(pool.usedPct)
          : Math.max(0, 100 - rem5h);

      const remWkRaw = pool?.weeklyRemainingPct;
      const hasWk = !pool?.pending && remWkRaw != null && Number.isFinite(Number(remWkRaw));
      const remWk = hasWk ? Math.max(0, Math.min(100, Number(remWkRaw))) : 0;
      const usedWk =
        hasWk && pool?.weeklyUsedPct != null && Number.isFinite(Number(pool.weeklyUsedPct))
          ? Number(pool.weeklyUsedPct)
          : Math.max(0, 100 - remWk);

      const reset5h = has5h && used5h > 0 ? formatQuotaHoverReset(pool?.resetTime) : '';
      const resetWk = hasWk && usedWk > 0 ? formatQuotaHoverReset(pool?.weeklyResetTime) : '';
      sigParts.push(
        `${isCurrent ? '1' : '0'}:${label}:${has5h ? Math.round(rem5h) : 'na'}:${reset5h}:${hasWk ? Math.round(remWk) : 'na'}:${resetWk}`
      );
      return { label, isCurrent, has5h, rem5h, used5h, reset5h, hasWk, remWk, usedWk, resetWk };
    });

    const sig = sigParts.join('|');
    if (sig === lastQuotaHoverSig) return;
    lastQuotaHoverSig = sig;

    const nodes = [];
    const buildTrackWindow = (leftLabel, pctVal, usedVal, resetStr, { isPrimaryDot = false, isWk = false, isActivePool = false } = {}) => {
      const remInt = Math.round(pctVal);
      const isDanger = usedVal >= 85;
      const isWarn = !isDanger && usedVal >= 70;
      const toneCls = isDanger ? 'tone-danger' : isWarn ? 'tone-warn' : isActivePool ? 'tone-active' : '';
      const fillTone = isDanger ? 'tone-danger' : isWarn ? 'tone-warn' : '';
      const metaText = resetStr ? `${formatLeftText(remInt)} · ${resetStr}` : formatLeftText(remInt);

      const leftChildren = [];
      if (isPrimaryDot) {
        leftChildren.push(
          h('span', {
            className: `wm-cqb-dot${fillTone ? ` ${fillTone}` : ''}`,
            'aria-hidden': 'true',
          })
        );
      }
      leftChildren.push(h('span', { text: leftLabel }));

      const fillEl = h('span', {
        className: `wm-cqb-pop-fill${isWk ? ' is-wk' : ''}${fillTone ? ` ${fillTone}` : ''}`,
      });
      patchStyleVar(fillEl, '--cqb-fill', `${+pctVal.toFixed(1)}%`);

      return h('div', { className: 'wm-cqb-pop-win' }, [
        h('div', { className: 'wm-cqb-pop-row' }, [
          h('span', { className: `wm-cqb-pop-left${isPrimaryDot ? '' : ' is-sub'}` }, leftChildren),
          h('span', {
            className: `wm-cqb-pop-meta${toneCls ? ` ${toneCls}` : ''}`,
            text: metaText,
          }),
        ]),
        h('div', { className: 'wm-cqb-pop-track' }, [fillEl]),
      ]);
    };

    poolEntries.forEach((entry, idx) => {
      if (idx > 0) {
        nodes.push(h('div', { className: 'wm-cqb-pop-divider' }));
      }
      const hasAnyUsage =
        (entry.has5h && entry.used5h > 0) ||
        (entry.hasWk && entry.usedWk > 0) ||
        Boolean(entry.reset5h) ||
        Boolean(entry.resetWk);

      if (!entry.isCurrent && !hasAnyUsage) {
        const parts = [];
        if (entry.has5h) parts.push(`5h ${formatLeftText(Math.round(entry.rem5h))}`);
        if (entry.hasWk) parts.push(`${wkLabel} ${Math.round(entry.remWk)}%`);
        const rightText = parts.length > 0 ? parts.join(' · ') : '--';
        nodes.push(
          h('div', { className: 'wm-cqb-pop-compact-row' }, [
            h('span', { className: 'wm-cqb-pop-compact-name', text: entry.label }),
            h('span', { className: 'wm-cqb-pop-compact-val', text: rightText }),
          ])
        );
        return;
      }

      const winEls = [];
      if (entry.has5h) {
        winEls.push(
          buildTrackWindow(`${entry.label} · 5h`, entry.rem5h, entry.used5h, entry.reset5h, {
            isPrimaryDot: entry.isCurrent,
            isWk: false,
            isActivePool: entry.isCurrent,
          })
        );
      }
      if (entry.hasWk) {
        winEls.push(
          buildTrackWindow(
            entry.has5h ? wkLabel : `${entry.label} · ${wkLabel}`,
            entry.remWk,
            entry.usedWk,
            entry.resetWk,
            {
              isPrimaryDot: entry.isCurrent && !entry.has5h,
              isWk: true,
              isActivePool: false,
            }
          )
        );
      }
      if (winEls.length === 0) {
        winEls.push(
          h('div', { className: 'wm-cqb-pop-compact-row' }, [
            h('span', { className: 'wm-cqb-pop-compact-name', text: entry.label }),
            h('span', { className: 'wm-cqb-pop-compact-val', text: '--' }),
          ])
        );
      }
      nodes.push(h('div', { className: 'wm-cqb-pop-block' }, winEls));
    });

    quotaHoverBodyEl.replaceChildren(...nodes);
  }

  function setQuotaHoverOpen(nextOpen, { anchorEl = null } = {}) {
    const targetOpen = Boolean(nextOpen && !disposed);
    if (targetOpen) {
      clearQuotaHoverLeaveTimer();
      if (anchorEl) quotaHoverAnchorEl = anchorEl;
      if (tooltipOpen) setTooltipOpen(false);
    }
    const needReposition = Boolean(targetOpen && anchorEl);
    if (quotaHoverOpen === targetOpen) {
      if (needReposition) positionQuotaHoverPanel();
      return;
    }
    quotaHoverOpen = targetOpen;
    patchAttr(quotaHoverEl, 'hidden', !quotaHoverOpen);
    if (quotaHoverOpen) {
      renderComposerQuotaBar();
      positionQuotaHoverPanel();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => positionQuotaHoverPanel());
      }
    }
  }

  const bindQuotaSideHover = (sideEl) => {
    sideEl.addEventListener?.('mouseenter', (e) => {
      e.stopPropagation?.();
      const styleMode = composerQuotaHost.getAttribute('data-quota-style') || 'transparent';
      setQuotaHoverOpen(true, { anchorEl: styleMode === 'tab' ? quotaBarEl : sideEl });
    });
    sideEl.addEventListener?.('mouseleave', (e) => {
      e.stopPropagation?.();
      scheduleQuotaHoverClose();
    });
  };
  bindQuotaSideHover(quotaLeftEl);
  bindQuotaSideHover(quotaRightEl);
  quotaBarEl.addEventListener?.('mouseenter', () => {
    if ((composerQuotaHost.getAttribute('data-quota-style') || 'transparent') === 'tab') {
      setQuotaHoverOpen(true, { anchorEl: quotaBarEl });
    }
  });
  quotaBarEl.addEventListener?.('mouseleave', () => {
    if ((composerQuotaHost.getAttribute('data-quota-style') || 'transparent') === 'tab') {
      scheduleQuotaHoverClose();
    }
  });
  quotaHoverEl.addEventListener?.('mouseenter', () => {
    clearQuotaHoverLeaveTimer();
  });
  quotaHoverEl.addEventListener?.('mouseleave', () => {
    scheduleQuotaHoverClose();
  });

  function resolveSelectedModelQuotaPool(quotas, modelText) {
    const pools = Array.isArray(quotas?.pools) ? quotas.pools : [];
    const txt = String(modelText || '').trim().toLowerCase();
    const isClaudeGpt =
      /claude|opus|sonnet|haiku|gpt|chatgpt|openai|\bo1\b|\bo3\b|\bo4\b|\boss\b/i.test(txt);
    const isArgon = !isClaudeGpt && /\bargon\b/i.test(txt);
    const isCarbon = !isClaudeGpt && !isArgon && /\bcarbon\b/i.test(txt);
    const isGemini =
      !isClaudeGpt &&
      !isArgon &&
      !isCarbon &&
      /gemini|orchestrator|neon|hydrogen|flash/i.test(txt);

    let matched = null;
    if (isClaudeGpt) {
      matched =
        pools.find((p) =>
          /claude|gpt|third/i.test(`${p?.poolKey || ''} ${p?.poolLabel || ''} ${p?.family || ''}`)
        ) || null;
    } else if (isArgon) {
      matched =
        pools.find((p) =>
          /\bargon\b/i.test(`${p?.poolKey || ''} ${p?.poolLabel || ''} ${p?.family || ''}`)
        ) || null;
    } else if (isCarbon) {
      matched =
        pools.find((p) =>
          /\bcarbon\b/i.test(`${p?.poolKey || ''} ${p?.poolLabel || ''} ${p?.family || ''}`)
        ) ||
        pools.find(
          (p) =>
            /gemini/i.test(`${p?.poolKey || ''} ${p?.poolLabel || ''} ${p?.family || ''}`) &&
            !/\bargon\b/i.test(`${p?.poolKey || ''} ${p?.poolLabel || ''}`)
        ) ||
        null;
    } else if (isGemini) {
      matched =
        pools.find(
          (p) =>
            /gemini/i.test(`${p?.poolKey || ''} ${p?.poolLabel || ''} ${p?.family || ''}`) &&
            !/\bargon\b|\bcarbon\b/i.test(`${p?.poolKey || ''} ${p?.poolLabel || ''}`)
        ) ||
        pools.find(
          (p) =>
            /gemini/i.test(`${p?.poolKey || ''} ${p?.poolLabel || ''} ${p?.family || ''}`) &&
            !/\bargon\b/i.test(`${p?.poolKey || ''} ${p?.poolLabel || ''}`)
        ) ||
        null;
    }

    if (!matched && quotas?.activePool) {
      const act = quotas.activePool;
      matched =
        pools.find(
          (p) =>
            (act.poolKey && p?.poolKey === act.poolKey) ||
            (act.family && p?.family === act.family)
        ) || act;
    }
    if (!matched && pools.length > 0) {
      matched = pools[0];
    }
    if (!matched) {
      return {
        poolLabel: isClaudeGpt ? 'Claude' : isArgon ? 'Argon' : isCarbon ? 'Carbon' : 'Gemini',
        pending: true,
      };
    }
    return matched;
  }

  function scheduleComposerQuotaBarRender() {
    if (disposed) return;
    if (typeof requestAnimationFrame === 'function') {
      if (quotaBarRafId) return;
      quotaBarRafId = requestAnimationFrame(() => {
        quotaBarRafId = 0;
        renderComposerQuotaBar();
      });
    } else {
      renderComposerQuotaBar();
    }
  }

  function bindModelTriggerObserver(titlebar) {
    const { buttonEl } = readActiveComposerModelText(titlebar);
    if (buttonEl === observedModelTrigger) return;
    try {
      modelTriggerObserver?.disconnect();
    } catch {}
    modelTriggerObserver = null;
    observedModelTrigger = buttonEl || null;
    if (buttonEl && typeof MutationObserver === 'function') {
      try {
        modelTriggerObserver = new MutationObserver(() => {
          scheduleComposerQuotaBarRender();
        });
        modelTriggerObserver.observe(buttonEl, {
          childList: true,
          characterData: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['aria-label'],
        });
      } catch {}
    }
  }

  function renderComposerQuotaBar() {
    if (disposed) return;
    const telSt = telemetryStore.getState();
    const telemetry = telSt.telemetry;
    const styleMode = normalizeClientComposerQuotaBarStyle(
      telemetry?.settings?.composerQuotaBarStyle
    );
    if (styleMode === 'off') return;

    let modelText = '';
    if (observedModelTrigger && observedModelTrigger.isConnected !== false) {
      modelText = String(
        observedModelTrigger.textContent || observedModelTrigger.getAttribute?.('aria-label') || ''
      )
        .replace(/\s+/g, ' ')
        .trim();
    }
    if (!modelText) {
      modelText = readActiveComposerModelText(cachedQuotaBarTarget?.titlebar || null).modelText;
    }

    const pool = resolveSelectedModelQuotaPool(telemetry?.quotas, modelText);
    const rawPoolLabel = String(pool?.poolLabel || pool?.family || 'AI').trim();
    const poolLabel = /^claude\s*[&/]\s*gpt$/i.test(rawPoolLabel) ? 'Claude' : rawPoolLabel;
    patchText(quotaPoolNameEl, poolLabel);
    patchText(quotaLabelWk, t('quota.weeklyShort'));

    const rem5hRaw = pool?.remainingPct;
    const used5hRaw = pool?.usedPct;
    const has5h =
      !pool?.pending &&
      rem5hRaw != null &&
      Number.isFinite(Number(rem5hRaw));
    const rem5h = has5h ? Math.max(0, Math.min(100, Number(rem5hRaw))) : 0;
    const used5h =
      has5h && used5hRaw != null && Number.isFinite(Number(used5hRaw))
        ? Number(used5hRaw)
        : Math.max(0, 100 - rem5h);

    const remWkRaw = pool?.weeklyRemainingPct;
    const usedWkRaw = pool?.weeklyUsedPct;
    const hasWk =
      !pool?.pending &&
      remWkRaw != null &&
      Number.isFinite(Number(remWkRaw));
    const remWk = hasWk ? Math.max(0, Math.min(100, Number(remWkRaw))) : 0;
    const usedWk =
      hasWk && usedWkRaw != null && Number.isFinite(Number(usedWkRaw))
        ? Number(usedWkRaw)
        : Math.max(0, 100 - remWk);

    const warn5h = has5h && used5h >= 70 && used5h < 85;
    const danger5h = has5h && used5h >= 85;
    const warnWk = hasWk && usedWk >= 70 && usedWk < 85;
    const dangerWk = hasWk && usedWk >= 85;

    const show5h = has5h || !hasWk;
    const showWk = hasWk || !has5h;
    patchAttr(quotaSeg5h, 'hidden', !show5h);
    patchAttr(quotaSegWk, 'hidden', !showWk);
    patchAttr(quotaSepEl, 'hidden', !(show5h && showWk));

    patchStyleVar(quotaFill5h, '--cqb-fill', `${has5h ? +rem5h.toFixed(1) : 0}%`);
    patchText(quotaPct5h, has5h ? `${Math.round(rem5h)}%` : '--%');
    patchClasses(quotaFill5h, { 'tone-warn': warn5h, 'tone-danger': danger5h });
    patchClasses(quotaPct5h, { 'tone-warn': warn5h, 'tone-danger': danger5h });

    const countdown5h = has5h && used5h > 0 && pool?.resetTime ? formatCountdown(pool.resetTime) : '';
    patchAttr(quotaReset5h, 'hidden', !countdown5h);
    patchText(quotaReset5h, countdown5h ? `(${countdown5h})` : '');

    patchStyleVar(quotaFillWk, '--cqb-fill', `${hasWk ? +remWk.toFixed(1) : 0}%`);
    patchText(quotaPctWk, hasWk ? `${Math.round(remWk)}%` : '--%');
    patchClasses(quotaFillWk, { 'tone-warn': warnWk, 'tone-danger': dangerWk });
    patchClasses(quotaPctWk, { 'tone-warn': warnWk, 'tone-danger': dangerWk });

    const overallDanger = danger5h || dangerWk;
    const overallWarn = !overallDanger && (warn5h || warnWk);
    patchClasses(quotaDotEl, { 'tone-warn': overallWarn, 'tone-danger': overallDanger });

    if (quotaHoverOpen) {
      renderComposerQuotaHoverPanel(telemetry, pool);
      positionQuotaHoverPanel();
    }
  }

  function isCachedQuotaBarTargetValid(target) {
    return Boolean(
      target &&
        composerQuotaHost.isConnected &&
        target.targetContainer?.isConnected &&
        target.targetContainer.contains(composerQuotaHost) &&
        target.titlebar?.isConnected &&
        target.anchorNode?.isConnected
    );
  }

  function ensureComposerQuotaBarDocked() {
    if (disposed) return;
    const settings = telemetryStore.getState().telemetry?.settings;
    const styleMode = normalizeClientComposerQuotaBarStyle(settings?.composerQuotaBarStyle);
    if (styleMode === 'off') {
      clearQuotaHoverLeaveTimer();
      setQuotaHoverOpen(false);
      try {
        modelTriggerObserver?.disconnect();
      } catch {}
      modelTriggerObserver = null;
      observedModelTrigger = null;
      cachedQuotaBarTarget = null;
      try {
        composerQuotaHost.remove();
      } catch {}
      return;
    }

    let dock = isCachedQuotaBarTargetValid(cachedQuotaBarTarget) ? cachedQuotaBarTarget : null;
    if (!dock) {
      dock = findHostComposerTopTarget(capsuleHost, portalHost, patchedActionToolbar);
      cachedQuotaBarTarget = dock || null;
    }
    if (!dock?.targetContainer || !dock?.anchorNode) {
      clearQuotaHoverLeaveTimer();
      setQuotaHoverOpen(false);
      try {
        composerQuotaHost.remove();
      } catch {}
      return;
    }

    if (
      (composerQuotaHost.parentElement || composerQuotaHost.parentNode) !== dock.targetContainer ||
      !isImmediatelyBeforeNode(composerQuotaHost, dock.anchorNode)
    ) {
      dock.targetContainer.insertBefore(composerQuotaHost, dock.anchorNode);
    }

    patchAttr(composerQuotaHost, 'data-quota-style', styleMode);
    const desiredMarginBottom = styleMode === 'tab' ? '4px' : '6px';
    const desiredZIndex = styleMode === 'tab' ? '2' : '';
    if (composerQuotaHost.style.marginBottom !== desiredMarginBottom) {
      composerQuotaHost.style.marginBottom = desiredMarginBottom;
    }
    if (composerQuotaHost.style.zIndex !== desiredZIndex) {
      composerQuotaHost.style.zIndex = desiredZIndex;
    }

    bindModelTriggerObserver(dock.titlebar);
    renderComposerQuotaBar();
    if (quotaHoverOpen) {
      positionQuotaHoverPanel();
    }
  }

  function ensureCapsuleDocked() {
    if (disposed) return false;
    const bodyOrDoc = document.body || document.documentElement;
    if (bodyOrDoc && !portalHost.isConnected) {
      bodyOrDoc.appendChild(portalHost);
    }
    ensureSidebarAccountDocked();
    ensureSuiteStageDocked();
    syncCapsuleOsAttr();
    ensureWorkbenchThemeObserved();

    const dockTarget = resolveRuntimeDockTarget();
    cachedDockTarget = dockTarget || null;
    if (dockTarget?.kind === 'sidebar-hidden') {
      syncSplitHostChildren(false);
      restorePatchedActionToolbar();
      if (popoverOpen) setPopoverOpen(false);
      if (multiOpen) setMultiOpen(false);
      if (tooltipOpen) setTooltipOpen(false);
      if (armorHoverOpen) setArmorHoverOpen(false);
      clearArmorHoverLeaveTimer();
      restorePatchedArmorTitlebarPosition();
      try {
        topbarArmorHost.remove();
      } catch {}
      try {
        capsuleHost.remove();
      } catch {}
      patchAttr(capsuleHost, 'data-dock', 'sidebar-hidden');
      patchAttr(capsuleHost, 'data-composer-push', null);
      if (capsuleHost.style.marginBottom) capsuleHost.style.marginBottom = '';
      if (capsuleHost.style.marginTop) capsuleHost.style.marginTop = '';
      return Boolean(portalHost.isConnected);
    }
    if (dockTarget) {
      if (capsuleHost.style.display === 'none') {
        capsuleHost.style.display = '';
      }
      const { kind, titlebar, targetContainer, actionToolbar } = dockTarget;
      if (isComposerDockKind(kind)) {
        if (!isIdeExtensionChatFrame()) {
          ensureTopbarActionsDocked();
        } else {
          syncSplitHostChildren(false);
        }
        if (patchedActionToolbar !== actionToolbar) {
          restorePatchedActionToolbar();
          if (actionToolbar?.style) {
            patchedActionToolbar = actionToolbar;
            patchedActionToolbarPrevMargin = actionToolbar.style.marginLeft || '';
            actionToolbar.style.marginLeft = '0px';
          }
        }
        if (dockTarget.anchorNode) {
          if (dockTarget.insertAfter) {
            if (
              (capsuleHost.parentElement || capsuleHost.parentNode) !== targetContainer ||
              !isImmediatelyAfterNode(capsuleHost, dockTarget.anchorNode)
            ) {
              targetContainer.insertBefore(capsuleHost, dockTarget.anchorNode.nextSibling || null);
            }
          } else if (
            (capsuleHost.parentElement || capsuleHost.parentNode) !== targetContainer ||
            !isImmediatelyBeforeNode(capsuleHost, dockTarget.anchorNode)
          ) {
            targetContainer.insertBefore(capsuleHost, dockTarget.anchorNode);
          }
        } else {
          const lastEl =
            targetContainer.lastElementChild !== undefined
              ? targetContainer.lastElementChild
              : targetContainer.children?.[targetContainer.children.length - 1] ||
                targetContainer.lastChild;
          if (
            (capsuleHost.parentElement || capsuleHost.parentNode) !== targetContainer ||
            lastEl !== capsuleHost
          ) {
            targetContainer.appendChild(capsuleHost);
          }
        }
        patchAttr(capsuleHost, 'data-dock', kind);
        patchAttr(
          capsuleHost,
          'data-composer-push',
          kind === 'composer' && dockTarget.needsAutoMarginTransfer ? '1' : null
        );
      } else if (kind === 'ide-titlebar') {
        syncSplitHostChildren(false);
        if (patchedActionToolbar !== actionToolbar) {
          restorePatchedActionToolbar();
          if (actionToolbar?.style) {
            patchedActionToolbar = actionToolbar;
            patchedActionToolbarPrevMargin = actionToolbar.style.marginLeft || '';
            actionToolbar.style.marginLeft = '0px';
          }
        }
        if (capsuleHost.parentElement !== targetContainer || targetContainer.firstChild !== capsuleHost) {
          if (targetContainer.firstChild) {
            targetContainer.insertBefore(capsuleHost, targetContainer.firstChild);
          } else {
            targetContainer.appendChild(capsuleHost);
          }
        }
        patchAttr(capsuleHost, 'data-dock', 'ide-titlebar');
        patchAttr(capsuleHost, 'data-composer-push', null);
      } else {
        syncSplitHostChildren(false);
        restorePatchedActionToolbar();
        if (capsuleHost.parentElement !== targetContainer) {
          if (targetContainer.firstChild && targetContainer !== titlebar) {
            targetContainer.insertBefore(capsuleHost, targetContainer.firstChild);
          } else {
            targetContainer.appendChild(capsuleHost);
          }
        }
        patchAttr(capsuleHost, 'data-dock', 'flow');
        patchAttr(capsuleHost, 'data-composer-push', null);
      }
      if (capsuleHost.style.top) capsuleHost.style.top = '';
      if (capsuleHost.style.right) capsuleHost.style.right = '';
      if (capsuleHost.style.marginBottom) capsuleHost.style.marginBottom = '';
      const desiredMarginTop = kind === 'composer-bottom' ? '5px' : '';
      if (capsuleHost.style.marginTop !== desiredMarginTop) {
        capsuleHost.style.marginTop = desiredMarginTop;
      }

      if (observedTitlebar !== titlebar) {
        observedTitlebar = titlebar;
        try {
          if (resizeObserver) {
            resizeObserver.disconnect();
            resizeObserver.observe(titlebar);
            if (document.body) resizeObserver.observe(document.body);
          }
        } catch {
          // 忽略观察器异常
        }
      }
    } else if (isIdeExtensionChatFrame()) {
      syncSplitHostChildren(false);
      restorePatchedActionToolbar();
      if (popoverOpen) setPopoverOpen(false);
      if (multiOpen) setMultiOpen(false);
      if (tooltipOpen) setTooltipOpen(false);
      if (bodyOrDoc && (capsuleHost.parentElement || capsuleHost.parentNode) !== bodyOrDoc) {
        bodyOrDoc.appendChild(capsuleHost);
      }
      capsuleHost.style.display = 'none';
      patchAttr(capsuleHost, 'data-dock', 'pending-composer');
      patchAttr(capsuleHost, 'data-composer-push', null);
      if (capsuleHost.style.marginBottom) capsuleHost.style.marginBottom = '';
      if (capsuleHost.style.marginTop) capsuleHost.style.marginTop = '';
    } else if (bodyOrDoc) {
      syncSplitHostChildren(false);
      if (capsuleHost.style.display === 'none') {
        capsuleHost.style.display = '';
      }
      restorePatchedActionToolbar();
      if (capsuleHost.parentElement !== bodyOrDoc) {
        bodyOrDoc.appendChild(capsuleHost);
      }
      patchAttr(capsuleHost, 'data-dock', 'fixed');
      patchAttr(capsuleHost, 'data-composer-push', null);
      if (capsuleHost.style.marginBottom) capsuleHost.style.marginBottom = '';
      if (capsuleHost.style.marginTop) capsuleHost.style.marginTop = '';
      updateFixedFallbackPosition();
    }

    ensureTopbarArmorDocked();
    ensureComposerQuotaBarDocked();
    updateResponsiveLayout(dockTarget);
    return Boolean(capsuleHost.isConnected && portalHost.isConnected);
  }

  function scheduleDockSync() {
    if (disposed) return;
    if (typeof requestAnimationFrame === 'function') {
      if (dockRafId) return;
      dockRafId = requestAnimationFrame(() => {
        dockRafId = 0;
        ensureCapsuleDocked();
      });
    } else {
      ensureCapsuleDocked();
    }
  }

  function refreshActiveViewScrollbars() {
    if (!appInstance) return;
    const activeView = uiStore.getState().activeView;
    const refs = appInstance.refs;
    if (activeView === 'overview') {
      refs?.overviewView?.refs?.viewScrollbar?.refresh();
    } else if (activeView === 'consumption') {
      refs?.consumptionView?.refs?.viewScrollbar?.refresh();
    } else if (activeView === 'steps') {
      refs?.stepsView?.refs?.refreshStepTableViewport?.();
      refs?.stepsView?.refs?.stepsScroll?.refresh();
      refs?.stepsView?.refs?.modelsScroll?.refresh();
    } else if (activeView === 'settings') {
      refs?.settingsView?.refs?.viewScrollbar?.refresh();
    }
  }

  function setMultiOpen(nextOpen, { pinned = false, instant = false } = {}) {
    const targetOpen = Boolean(nextOpen);
    if (targetOpen && multiLeaveTimer) {
      clearTimeout(multiLeaveTimer);
      multiLeaveTimer = null;
    }
    if (targetOpen) {
      setTooltipOpen(false);
      if (topbarAccountMenuOpen) setAccountMenuOpen(false);
      if (pinned && popoverOpen) {
        setPopoverOpen(false);
      }
    }
    const nextPinned = targetOpen ? Boolean(pinned) : false;
    const stateChanged = multiOpen !== targetOpen || multiPinned !== nextPinned;
    multiOpen = targetOpen;
    multiPinned = nextPinned;
    patchClasses(multiBtn, { 'is-open': multiOpen && multiPinned });
    patchAttr(multiBtn, 'aria-expanded', multiOpen ? 'true' : 'false');
    patchAttr(multiPinBadge, 'hidden', !multiPinned);
    if (!stateChanged) return;
    patchClasses(multiPanelEl, { 'is-instant': Boolean(instant && multiOpen) });
    patchAttr(multiPanelEl, 'hidden', !multiOpen);
    if (multiOpen) {
      renderCapsuleTelemetry();
      multiRunningWidget.refs.resumeTicker();
      positionFloatingElements();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => positionFloatingElements());
      }
    } else {
      multiRunningWidget.refs.pauseTicker();
    }
  }

  function canOpenHoverTooltip() {
    const curTel = telemetryStore.getState().telemetry;
    const hoverMods = normalizeClientHoverModules(curTel?.settings?.hoverModules);
    const curUpdateMode = normalizeClientUpdateMode(
      curTel?.settings?.pluginUpdateMode,
      curTel?.settings?.autoUpdatePlugin
    );
    const hasUpd = Boolean(curTel?.cloudStatus?.updateAvailable) && curUpdateMode !== 'off';
    return hoverMods.length > 0 || hasUpd;
  }

  function setTooltipOpen(nextOpen, { instant = false } = {}) {
    const targetOpen = Boolean(
      nextOpen && !popoverOpen && !(multiOpen && multiPinned) && canOpenHoverTooltip()
    );
    if (targetOpen && quotaHoverOpen) {
      clearQuotaHoverLeaveTimer();
      setQuotaHoverOpen(false);
    }
    if (targetOpen && hoverLeaveTimer) {
      clearTimeout(hoverLeaveTimer);
      hoverLeaveTimer = null;
    }
    if (targetOpen && multiOpen && !multiPinned) {
      setMultiOpen(false);
    }
    if (tooltipOpen === targetOpen) return;
    tooltipOpen = targetOpen;
    patchClasses(hoverTipEl, { 'is-instant': Boolean(instant && targetOpen) });
    patchAttr(hoverTipEl, 'hidden', !tooltipOpen);
    if (tooltipOpen) {
      renderHoverWidgets();
      hoverWidgetHost.resumeTickers();
      positionFloatingElements();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => positionFloatingElements());
      }
    } else {
      hoverWidgetHost.pauseTickers();
    }
  }

  function setPopoverOpen(nextOpen, { instant = false } = {}) {
    const targetOpen = Boolean(nextOpen);
    if (targetOpen) {
      setTooltipOpen(false);
      if (topbarAccountMenuOpen) setAccountMenuOpen(false);
      if (multiOpen) {
        setMultiOpen(false);
      }
    }
    if (popoverOpen === targetOpen) return;
    popoverOpen = targetOpen;
    if (popoverOpen) {
      ensureAppMounted();
    }
    patchClasses(capsuleBtn, { 'is-open': popoverOpen });
    patchClasses(popoverEl, { 'is-instant': Boolean(instant && popoverOpen) });
    patchAttr(capsuleBtn, 'aria-expanded', popoverOpen ? 'true' : 'false');
    patchAttr(popoverEl, 'hidden', !popoverOpen);
    uiStore.setState({ monitorVisible: popoverOpen && !document.hidden }, { sync: true });
    if (popoverOpen) {
      positionFloatingElements();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          positionFloatingElements();
          refreshActiveViewScrollbars();
        });
      } else {
        refreshActiveViewScrollbars();
      }
      if (!(typeof document !== 'undefined' && document.hidden)) {
        void fetchTelemetry({ force: false });
      }
    }
  }

  function applyCapsuleSlots(slotKeys, slotCtx) {
    syncCapsuleSlotNodes(capsuleSlots, capsuleSeps, slotKeys, slotCtx);
  }

  function renderMultiRunningPanel(
    rawRunningList,
    runningCount,
    runningSubCount,
    hostRouteConversationId,
    runningSwarmCount = 0
  ) {
    if (!multiOpen || document.hidden) {
      multiRunningWidget.refs.pauseTicker();
      return;
    }
    const isPureSwarm = runningSubCount > 0 && runningSwarmCount === runningSubCount;
    patchText(
      multiRunningMetaEl,
      runningCount > 0
        ? runningSubCount > 0
          ? t(isPureSwarm ? 'multi.metaWithSwarm' : 'multi.metaWithSubs', {
              main: runningCount,
              subs: runningSubCount,
            })
          : t('multi.metaMainOnly', { main: runningCount })
        : t('multi.allIdle')
    );
    patchAttr(multiEmptyEl, 'hidden', runningCount > 0);
    multiRunningWidget.refs.update({
      items: rawRunningList,
      hostRouteConversationId,
    });
  }

  function renderHoverWidgets() {
    const { telemetry, minuteTick } = telemetryStore.getState();
    hoverWidgetHost.update({
      moduleKeys: normalizeClientHoverModules(telemetry?.settings?.hoverModules),
      data: telemetry,
      minuteTick: Number(minuteTick || Math.floor(Date.now() / 30000)),
    });
  }

  // --- 4. 实时遥测状态绑定（双胶囊与多会话/动态组件浮层就地更新，零硬编码、零布局跳动） ---
  function renderCapsuleTelemetry() {
    if (disposed) return;
    const telSt = telemetryStore.getState();
    const uiSt = uiStore.getState();
    const telemetry = telSt.telemetry;

    setI18nLanguage(
      telemetry?.settings?.language,
      telemetry?.hostLocale || telemetry?.windowBridge?.hostLocale || ''
    );
    syncPortalAppearance(telemetry?.settings);
    syncCapsuleOsAttr();

    const showMulti = telemetry?.settings?.showTopbarMultiSession !== false;
    patchAttr(multiBtn, 'hidden', !showMulti);
    patchAttr(capsuleHost, 'data-multi', showMulti ? 'on' : 'off');
    patchAttr(topbarActionsHost, 'data-multi', showMulti ? 'on' : 'off');
    if (!showMulti && multiOpen) {
      setMultiOpen(false);
    }

    const rawSlotKeys = normalizeClientTopbarSlots(telemetry?.settings?.topbarCapsuleSlots);
    const activeDockKind =
      String(capsuleHost.getAttribute('data-dock') || '') || lastAppliedMountMode;
    const isComposerBottom = activeDockKind === 'composer-bottom';
    const cbStyle = normalizeClientComposerBottomStyle(telemetry?.settings?.composerBottomStyle);
    const cbAlign = normalizeClientComposerBottomAlign(telemetry?.settings?.composerBottomAlign);
    patchAttr(capsuleHost, 'data-cb-style', isComposerBottom ? cbStyle : null);
    patchAttr(capsuleHost, 'data-cb-align', isComposerBottom ? cbAlign : null);
    patchAttr(composerBottomBar.el, 'hidden', !isComposerBottom);

    const slotKeys = filterCapsuleSlotsForMountMode(rawSlotKeys, activeDockKind);
    const layoutInputsChanged =
      showMulti !== lastShowMulti || slotKeys.length !== lastSlotCount;
    if (layoutInputsChanged) {
      lastShowMulti = showMulti;
      lastSlotCount = slotKeys.length;
      updateResponsiveLayout();
    }

    if (!telemetry) {
      renderArmorHudState(null);
      patchClasses(multiBtn, { 'is-running': false, 'is-waiting': false });
      patchCapsuleOdometerText(multiLabel, t('capsule.multiZero'), { resetKey: 'multi' });
      patchText(multiRunningMetaEl, t('multi.loading'));
      multiRunningWidget.refs.stopLiveTicker();

      applyCapsuleSlots(slotKeys, { hasTelemetry: false });
      if (isComposerBottom) {
        syncComposerBottomBarNode(composerBottomBar, {
          slotKeys,
          slotCtx: { hasTelemetry: false },
          style: cbStyle,
          align: cbAlign,
        });
      }
      return;
    }

    const overlayCtxAgentId = resolveOverlayCtxInspectorAgentId(
      telemetry,
      uiSt.ctxInspectorAgentId
    );
    const { agents, scopedConv: overviewScopedConv, ctxAgent, aggregated } =
      resolveScopedConversation(telemetry, 'all', overlayCtxAgentId);
    const { scopedConv: capsuleScopedConv } = resolveScopedConversation(
      telemetry,
      uiSt.selectedAgentScope,
      overlayCtxAgentId
    );
    const overviewActive = overviewScopedConv || telemetry.activeConversation || {};
    const slotCtx = buildCapsuleSlotContext(telemetry, {
      scopedConv: capsuleScopedConv,
      overviewConv: overviewActive,
      ctxAgent,
      aggregated,
    });
    const {
      rawRunningList,
      runningCount,
      runningSubCount,
      runningSwarmCount,
      hasWaiting,
      multiBtnText,
    } = resolveMultiSessionCapsuleState(telemetry, {
      agents,
      aggregated,
      latestTokPerSec: overviewActive.latestTokPerSec ?? null,
      contextUsedPct: slotCtx.usedPct,
    });

    patchClasses(multiBtn, {
      'is-running': runningCount > 0 && !hasWaiting,
      'is-waiting': runningCount > 0 && hasWaiting,
    });
    patchCapsuleOdometerText(multiLabel, multiBtnText, { resetKey: 'multi' });

    renderMultiRunningPanel(
      rawRunningList,
      runningCount,
      runningSubCount,
      telSt.hostRouteConversationId,
      runningSwarmCount
    );
    syncSidebarRunningIndicators(
      rawRunningList,
      telSt.hostRouteConversationId,
      slotCtx.isRunning,
      telemetry.activeConversation?.cascadeId || ''
    );

    patchClasses(capsuleBtn, { 'is-running': slotCtx.isRunning });
    applyCapsuleSlots(slotKeys, slotCtx);
    if (isComposerBottom) {
      syncComposerBottomBarNode(composerBottomBar, {
        slotKeys,
        slotCtx,
        style: cbStyle,
        align: cbAlign,
      });
    }
    renderArmorHudState(telemetry);
    syncTopbarAccountOptions();
    syncPromptCacheOverlayAlert(telemetry);

    const updateMode = normalizeClientUpdateMode(
      telemetry.settings?.pluginUpdateMode,
      telemetry.settings?.autoUpdatePlugin
    );
    const showUpdatePrompt =
      Boolean(telemetry.cloudStatus?.updateAvailable) && updateMode !== 'off';
    const latestVer = telemetry.cloudStatus?.latestPluginVersion || '';
    patchAttr(updateDot, 'hidden', !showUpdatePrompt);
    patchAttr(topbarUpdateBtn, 'hidden', !showUpdatePrompt);
    patchAttr(hoverUpdateBar, 'hidden', !showUpdatePrompt);
    if (showUpdatePrompt) {
      if (!isTopbarUpdating) {
        patchText(topbarUpdateLabel, latestVer ? `v${latestVer}` : t('capsule.newVersion'));
      }
      patchAttr(topbarUpdateBtn, 'title', t('capsule.ariaUpdateTitle'));
      patchText(
        hoverUpdateVerText,
        latestVer
          ? t('capsule.hoverNewVer', { ver: latestVer })
          : t('capsule.hoverNewVerGeneric')
      );
      const isComposerDock = isComposerDockKind(capsuleHost.getAttribute('data-dock'));
      patchText(
        hoverUpdateHintText,
        latestVer
          ? isComposerDock
            ? t('capsule.hoverUpdateHintComposer', { ver: latestVer })
            : t('capsule.hoverUpdateHintTopbar', { ver: latestVer })
          : isComposerDock
            ? t('capsule.hoverUpdateHintComposerGeneric')
            : t('capsule.hoverUpdateHintTopbarGeneric')
      );
    }
    if (showUpdatePrompt !== lastShowUpdate) {
      lastShowUpdate = showUpdatePrompt;
      updateResponsiveLayout();
    }

    // --- 同步动态悬停组件宿主（0 项且无更新提示时自动关闭悬停窗，点击完整浮窗不受影响） ---
    const hoverModuleKeys = normalizeClientHoverModules(telemetry.settings?.hoverModules);
    patchAttr(hoverWidgetsContainer, 'hidden', hoverModuleKeys.length === 0);
    if (hoverModuleKeys.length === 0 && !showUpdatePrompt && tooltipOpen) {
      setTooltipOpen(false);
    }
    if (tooltipOpen) {
      renderHoverWidgets();
      positionFloatingElements();
    }
  }

  let lastAppliedMountMode = normalizeClientWindowMountMode(
    telemetryStore.getState().telemetry?.settings?.windowMountMode,
    telemetryStore.getState().telemetry?.settings?.enableWindowOverlay
  );
  let lastAppliedQuotaBarStyle = normalizeClientComposerQuotaBarStyle(
    telemetryStore.getState().telemetry?.settings?.composerQuotaBarStyle
  );

  const unsubStore = telemetryStore.subscribe(
    (st) => ({
      syncState: st.syncState,
      telemetry: st.telemetry,
      minuteTick: st.minuteTick,
      selectedConversationId: st.selectedConversationId,
    }),
    (slice) => {
      const nextMountMode = normalizeClientWindowMountMode(
        slice.telemetry?.settings?.windowMountMode,
        slice.telemetry?.settings?.enableWindowOverlay
      );
      const nextQuotaBarStyle = normalizeClientComposerQuotaBarStyle(
        slice.telemetry?.settings?.composerQuotaBarStyle
      );
      if (nextMountMode !== lastAppliedMountMode) {
        lastAppliedMountMode = nextMountMode;
        ensureCapsuleDocked();
      } else if (nextMountMode === 'sidebar' && (popoverOpen || multiOpen || tooltipOpen)) {
        if (popoverOpen) setPopoverOpen(false);
        if (multiOpen) setMultiOpen(false);
        if (tooltipOpen) setTooltipOpen(false);
      }
      if (nextQuotaBarStyle !== lastAppliedQuotaBarStyle) {
        lastAppliedQuotaBarStyle = nextQuotaBarStyle;
        ensureComposerQuotaBarDocked();
      } else {
        renderComposerQuotaBar();
      }
      lastAppliedMountMode = nextMountMode;
      lastAppliedQuotaBarStyle = nextQuotaBarStyle;
      renderCapsuleTelemetry();
      if (popoverOpen) {
        positionFloatingElements();
      }
    }
  );

  const unsubUiScope = uiStore.subscribe(
    (st) => ({
      selectedAgentScope: st.selectedAgentScope,
      ctxInspectorAgentId: st.ctxInspectorAgentId,
      activeView: st.activeView,
      stepsSubTab: st.stepsSubTab,
      settingsSubTab: st.settingsSubTab,
      settingsStructureTab: st.settingsStructureTab,
    }),
    () => {
      renderCapsuleTelemetry();
      if (popoverOpen) {
        positionFloatingElements();
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            if (!disposed && popoverOpen) {
              positionFloatingElements();
              refreshActiveViewScrollbars();
            }
          });
        }
      }
    }
  );

  const unsubI18n = i18nStore.subscribe(
    (st) => st.locale,
    () => {
      patchAttr(multiBtn, 'aria-label', t('capsule.ariaMulti'));
      patchAttr(armorBtn, 'aria-label', t('armor.ariaHud'));
      patchAttr(capsuleBtn, 'aria-label', t('capsule.ariaMonitor'));
      patchAttr(topbarUpdateBtn, 'aria-label', t('capsule.ariaUpdateTitle'));
      patchAttr(topbarUpdateBtn, 'title', t('capsule.ariaUpdateTitle'));
      patchAttr(multiPanelEl, 'aria-label', t('multi.ariaDialog'));
      patchAttr(popoverEl, 'aria-label', t('capsule.ariaMonitor'));
      patchText(multiPinBadge, t('multi.pinned'));
      patchText(multiEmptyTextEl, t('multi.empty'));
      patchText(multiTitleTextEl, t('multi.title'));
      renderCapsuleTelemetry();
      renderArmorHudState(telemetryStore.getState().telemetry);
      renderComposerQuotaBar();
    }
  );

  // --- 5. 宿主会话路由跟随与全局交互监听 ---
  let lastRunningRowMap = new Map();
  let lastSelectedRunningFlag = false;
  let lastActiveSelectedConvId = '';
  let lastSyncedHostRouteId = '';
  const completedUnreadSet = new Set();

  function findNativeDoneDot(row) {
    try {
      const existing = row.querySelector?.('[data-kuromi-hidden-dot="1"]');
      if (existing) {
        const cls = String(existing.className || '');
        if (!existing.hidden && !cls.includes('hidden') && !cls.includes('opacity-0')) {
          return existing;
        }
      }
      const nodes = row.querySelectorAll?.('span, div') || [];
      for (const el of nodes) {
        if (el.childElementCount > 0 || (el.textContent && el.textContent.trim())) continue;
        const cls = String(el.className || '');
        if (!cls.includes('rounded-full')) continue;
        const rect = el.getBoundingClientRect?.();
        if (!rect || rect.width < 3 || rect.width > 18 || rect.height < 3 || rect.height > 18) continue;
        if (Math.abs(rect.width - rect.height) > 3) continue;
        const bg = getComputedStyle(el).backgroundColor || '';
        if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') continue;
        const m = bg.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
        if (!m) continue;
        const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
        if (Math.max(r, g, b) - Math.min(r, g, b) >= 20) {
          let target = el;
          const p = el.parentElement;
          if (p && p !== row && !(p.textContent && p.textContent.trim())) {
            const pRect = p.getBoundingClientRect?.();
            if (pRect && pRect.width <= 26 && pRect.height <= 26) {
              target = p;
            }
          }
          target.setAttribute('data-kuromi-hidden-dot', '1');
          return target;
        }
      }
    } catch {}
    return null;
  }

  function resolveRowCascadeId(row) {
    let cid = String(row.getAttribute?.('data-cascade-id') || '').trim();
    if (!cid) {
      const href =
        row.getAttribute?.('href') ||
        row.querySelector?.('a[href*="/c/"]')?.getAttribute?.('href') ||
        '';
      const m = String(href).match(/\/c\/([a-f0-9-]{36})/i);
      if (m) cid = m[1];
    }
    return cid;
  }

  function syncSidebarRunningIndicators(
    runningList = null,
    hostRouteId = undefined,
    activeSelectedRunning = null,
    activeConvId = undefined
  ) {
    if (disposed || typeof document === 'undefined') return;
    try {
      const prevMap = lastRunningRowMap;
      let nextMap = prevMap;
      if (hostRouteId !== undefined && hostRouteId !== null) {
        lastSyncedHostRouteId = String(hostRouteId || '').trim().toLowerCase();
      }
      if (typeof activeConvId === 'string') {
        lastActiveSelectedConvId = activeConvId.trim().toLowerCase();
      }
      const normHostRouteId = lastSyncedHostRouteId;

      if (Array.isArray(runningList)) {
        nextMap = new Map();
        for (const item of runningList) {
          if (!item) continue;
          const phase = item.mainActivity?.phase === 'waiting' ? 'waiting' : 'running';
          const rawId = String(item.cascadeId || '').trim().toLowerCase();
          const cid = rawId === 'current' && normHostRouteId ? normHostRouteId : rawId;
          if (cid && cid !== 'current') {
            nextMap.set(cid, phase);
            completedUnreadSet.delete(cid);
          }
        }
        // 仅记录后台（非当前查看）从运行中变为完成的会话
        for (const [prevCid] of prevMap) {
          if (!nextMap.has(prevCid) && prevCid !== normHostRouteId) {
            completedUnreadSet.add(prevCid);
          }
        }
        lastRunningRowMap = nextMap;
      }

      if (typeof activeSelectedRunning === 'boolean') {
        lastSelectedRunningFlag = activeSelectedRunning;
      }

      const rows = document.querySelectorAll('.agy-sidebar-row, [data-testid^="conversation-row-"]');
      let selectedRowState = '';
      for (const row of rows) {
        const cid = resolveRowCascadeId(row).toLowerCase();
        const isSelected = row.getAttribute?.('data-selected') === 'true';
        if (isSelected && cid) {
          completedUnreadSet.delete(cid);
        }

        let state = cid ? lastRunningRowMap.get(cid) || '' : '';
        const selectedMatchesActiveConv =
          !cid || !lastActiveSelectedConvId || cid === lastActiveSelectedConvId;
        if (!state && lastSelectedRunningFlag && isSelected && selectedMatchesActiveConv) {
          state = 'running';
        }
        if (!state && row.querySelector?.('[data-testid="status-loading-spinner"]')) {
          state = 'running';
        }
        // 仅对「未选中」且已完成的后台会话显示完成灯效；正常选中的行始终保持原样
        if (!state && !isSelected) {
          const nativeDot = findNativeDoneDot(row);
          if (nativeDot || (cid && completedUnreadSet.has(cid))) {
            state = 'done';
          }
        }
        if (isSelected && state) {
          selectedRowState = state;
        }

        const cur = row.getAttribute?.('data-kuromi-live') || '';
        if (state) {
          if (cur !== state) row.setAttribute('data-kuromi-live', state);
        } else if (cur) {
          row.removeAttribute('data-kuromi-live');
        }
      }

      let activeChatLive = selectedRowState;
      if (!activeChatLive && normHostRouteId) {
        activeChatLive = lastRunningRowMap.get(normHostRouteId) || '';
      }
      const routeMatchesActiveConv =
        !normHostRouteId ||
        !lastActiveSelectedConvId ||
        normHostRouteId === lastActiveSelectedConvId;
      if (!activeChatLive && lastSelectedRunningFlag && routeMatchesActiveConv) {
        activeChatLive = 'running';
      }
      const bodyEl = document.body;
      if (bodyEl) {
        if (activeChatLive === 'running' || activeChatLive === 'waiting') {
          if (bodyEl.getAttribute('data-kuromi-chat-live') !== activeChatLive) {
            bodyEl.setAttribute('data-kuromi-chat-live', activeChatLive);
          }
        } else if (bodyEl.hasAttribute('data-kuromi-chat-live')) {
          bodyEl.removeAttribute('data-kuromi-chat-live');
        }
      }
    } catch {}
  }

  function syncHostRouteIfChanged() {
    if (disposed) return;
    const currentRouteId = extractHostRouteCascadeId();
    if (currentRouteId === lastObservedRouteId) return;
    const prevRouteId = lastObservedRouteId;
    lastObservedRouteId = currentRouteId;
    sunderWedgeFx.notifyRouteChanged(prevRouteId, currentRouteId);
    const st = telemetryStore.getState();
    const activeCascadeId = String(st.telemetry?.activeConversation?.cascadeId || '').trim();
    const isSameActiveRoot =
      Boolean(activeCascadeId) &&
      Boolean(currentRouteId) &&
      currentRouteId.toLowerCase() === activeCascadeId.toLowerCase();
    const isChildOfActiveRoot =
      Boolean(currentRouteId) &&
      Boolean(resolveHostRouteMatch(st.telemetry, currentRouteId)?.isChildRoute);
    const shouldPreserveSameSession =
      !currentRouteId || isSameActiveRoot || isChildOfActiveRoot;
    const nextSelectedId =
      currentRouteId && st.selectedConversationId && st.selectedConversationId !== currentRouteId
        ? ''
        : st.selectedConversationId;
    if (!shouldPreserveSameSession) {
      uiStore.setState({
        selectedAgentScope: 'all',
        ctxInspectorAgentId: getDefaultCtxInspectorAgentId(st.telemetry?.settings),
      });
    }
    void selectConversation(nextSelectedId, { hostRouteConversationId: currentRouteId });
    if (armorHoverOpen) {
      lastArmorHoverSig = '';
      renderArmorHoverPanel(st.telemetry);
    }
  }

  const onDocMouseDown = (e) => {
    if (
      popoverOpen &&
      !isEventInside(e, popoverEl) &&
      !isEventInside(e, capsuleHost) &&
      !isEventInside(e, topbarActionsHost) &&
      !isEventInside(e, composerQuotaHost)
    ) {
      setPopoverOpen(false);
    }
    if (
      multiOpen &&
      !isEventInside(e, multiPanelEl) &&
      !isEventInside(e, capsuleHost) &&
      !isEventInside(e, topbarActionsHost)
    ) {
      setMultiOpen(false);
    }
    if (
      quotaHoverOpen &&
      !isEventInside(e, quotaHoverEl) &&
      !isEventInside(e, composerQuotaHost)
    ) {
      clearQuotaHoverLeaveTimer();
      setQuotaHoverOpen(false);
    }
    if (
      armorHoverOpen &&
      !isEventInside(e, armorHoverEl) &&
      !isEventInside(e, topbarArmorHost)
    ) {
      clearArmorHoverLeaveTimer();
      setArmorHoverOpen(false);
    }
    if (
      topbarAccountMenuOpen &&
      !isEventInside(e, topbarAccountMenu) &&
      !isEventInside(e, sidebarAccountHost)
    ) {
      setAccountMenuOpen(false);
    }
  };

  const onDocKeyDown = (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented) {
      if (suiteStageActive) {
        closeSuiteStage();
      }
      if (popoverOpen) {
        setPopoverOpen(false);
      }
      if (multiOpen) {
        setMultiOpen(false);
      }
      if (quotaHoverOpen) {
        clearQuotaHoverLeaveTimer();
        setQuotaHoverOpen(false);
      }
      if (armorHoverOpen) {
        clearArmorHoverLeaveTimer();
        setArmorHoverOpen(false);
      }
      if (topbarAccountMenuOpen) {
        setAccountMenuOpen(false);
      }
    }
  };

  const onWindowPointerMove = (e) => recordPointerCoords(e);
  const onWindowBlur = () => {
    hasPointerCoords = false;
    if (tooltipOpen) {
      setTooltipOpen(false);
    }
    if (multiOpen && !multiPinned) {
      setMultiOpen(false);
    }
    if (armorHoverOpen) {
      clearArmorHoverLeaveTimer();
      setArmorHoverOpen(false);
    }
  };
  const onWindowResize = () => {
    sunderWedgeFx.syncPosition();
    scheduleResponsiveLayout();
  };
  const onPopState = () => syncHostRouteIfChanged();
  const onDocFocusIn = () => syncHostRouteIfChanged();
  let lastWindowFocusRefreshAtMs = 0;
  const onWindowFocus = () => {
    if (disposed || document.hidden) return;
    syncHostRouteIfChanged();
    ensureSidebarAccountDocked();
    ensureSuiteStageDocked();
    syncSidebarRunningIndicators();
    const nowMs = Date.now();
    if (nowMs - lastWindowFocusRefreshAtMs >= 1500) {
      lastWindowFocusRefreshAtMs = nowMs;
      void fetchTelemetry({ force: false });
    }
  };
  const onVisibilityChange = () => {
    if (document.hidden) {
      uiStore.setState({ monitorVisible: false });
      multiRunningWidget.refs.pauseTicker();
      hasPointerCoords = false;
      if (tooltipOpen) {
        setTooltipOpen(false);
      }
      if (quotaHoverOpen) {
        clearQuotaHoverLeaveTimer();
        setQuotaHoverOpen(false);
      }
      if (armorHoverOpen) {
        clearArmorHoverLeaveTimer();
        setArmorHoverOpen(false);
      }
      if (multiOpen && !multiPinned) {
        setMultiOpen(false);
      }
      return;
    }
    if (!document.hidden && !disposed) {
      uiStore.setState({ monitorVisible: popoverOpen });
      if (multiOpen) renderCapsuleTelemetry();
      syncHostRouteIfChanged();
      ensureSidebarAccountDocked();
      ensureSuiteStageDocked();
      syncSidebarRunningIndicators();
      lastWindowFocusRefreshAtMs = Date.now();
      void fetchTelemetry({ force: false });
    }
  };

  let hostDomObserver = null;
  let hostDomRafId = 0;
  let hostDomMicrotaskPending = false;
  let residentOnboardingRetryCount = 0;
  let residentOnboardingVerifyTimer = null;
  const residentOnboardingHidden = new Map();

  function findHostReactStorageService() {
    try {
      if (typeof document === 'undefined') return null;
      const root = document.getElementById('root') || document.body?.firstElementChild;
      if (!root) return null;
      const fk = Object.keys(root).find(
        (k) => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$')
      );
      if (!fk) return null;
      const visited = new Set();
      const stack = [root[fk]];
      let steps = 0;
      while (stack.length && steps < 4000) {
        const node = stack.pop();
        if (!node || visited.has(node)) continue;
        visited.add(node);
        steps += 1;
        const vals = [node.memoizedProps?.value, node.memoizedProps?.core, node.stateNode];
        for (let i = 0; i < vals.length; i += 1) {
          const cand = vals[i]?.storageService || vals[i]?.core?.storageService;
          if (cand && typeof cand.get === 'function' && typeof cand.store === 'function') {
            return cand;
          }
        }
        if (node.child) stack.push(node.child);
        if (node.sibling) stack.push(node.sibling);
      }
    } catch {}
    return null;
  }

  function restoreResidentOnboardingHidden() {
    for (const [el, orig] of residentOnboardingHidden.entries()) {
      try {
        if (el && el.style) {
          el.style.opacity = orig.opacity;
          el.style.pointerEvents = orig.pointerEvents;
        }
      } catch {}
    }
    residentOnboardingHidden.clear();
  }

  function dismissHotSwitchOnboardingModalIfPresent() {
    if (disposed || typeof document === 'undefined') return;
    try {
      if (typeof window !== 'undefined' && window.__AGY_HOT_SWITCH_ONBOARDING_GUARD__) return;
      const termsBody = document.querySelector('[data-testid="post-onboarding-terms-body"]');
      const welcomeBody = document.querySelector('[data-testid="post-onboarding-welcome-modal"]');
      if (!termsBody && !welcomeBody) return;

      const ss = findHostReactStorageService();
      const priorStoredEmail = String(ss?.get?.('agy.onboarding.lastLoginUsername') || '').trim();
      const priorWelcomeSeen = ss?.get?.('agy.onboarding.welcomeModalSeen') === 'true';
      if (!priorStoredEmail && !priorWelcomeSeen) return;

      const findModalBox = (el) => {
        let cur = el;
        let fixedEl = null;
        for (let d = 0; cur && d < 8 && cur !== document.body; d += 1) {
          const pos =
            typeof window.getComputedStyle === 'function'
              ? window.getComputedStyle(cur)?.position
              : '';
          if (pos === 'fixed' || cur.style?.position === 'fixed') fixedEl = cur;
          cur = cur.parentElement;
        }
        return fixedEl || el.closest?.('[role="dialog"]') || el.parentElement || el;
      };

      const hideBox = (el) => {
        if (!el?.style) return;
        if (!residentOnboardingHidden.has(el)) {
          residentOnboardingHidden.set(el, {
            opacity: el.style.opacity || '',
            pointerEvents: el.style.pointerEvents || '',
          });
        }
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      };

      if (welcomeBody) {
        const wRoot = findModalBox(welcomeBody);
        hideBox(wRoot);
        const wBtn = Array.from((wRoot || welcomeBody).querySelectorAll('button')).find((b) => {
          if (!b || b.disabled) return false;
          return /^(got it|get started|continue|close|dismiss|跳过|继续|知道了|开始使用)$/i.test(
            String(b.textContent || '').trim()
          );
        });
        wBtn?.click?.();
      }

      if (termsBody) {
        const mRoot = findModalBox(termsBody);
        hideBox(mRoot);
        const btns = Array.from(mRoot.querySelectorAll('button')).filter(
          (b) =>
            b &&
            !b.disabled &&
            b.getAttribute?.('aria-disabled') !== 'true' &&
            b.getAttribute?.('data-testid') !== 'onboarding-back' &&
            !termsBody.contains(b)
        );
        const confirmBtn =
          btns.find((b) => /^(continue|继续)$/i.test(String(b.textContent || '').trim())) ||
          Array.from(mRoot.querySelectorAll('.justify-end button')).find((b) => btns.includes(b));
        confirmBtn?.click?.();

        if (!residentOnboardingVerifyTimer) {
          residentOnboardingVerifyTimer = setTimeout(() => {
            residentOnboardingVerifyTimer = null;
            if (disposed) return;
            const stillOpen = document.querySelector('[data-testid="post-onboarding-terms-body"]');
            if (!stillOpen) {
              residentOnboardingHidden.clear();
              residentOnboardingRetryCount = 0;
              return;
            }
            residentOnboardingRetryCount += 1;
            if (residentOnboardingRetryCount >= 6) {
              restoreResidentOnboardingHidden();
              residentOnboardingRetryCount = 0;
            } else {
              dismissHotSwitchOnboardingModalIfPresent();
            }
          }, 120);
        }
      }
    } catch {}
  }

  function flushHostDomMutationCheck() {
    if (disposed) return;
    dismissHotSwitchOnboardingModalIfPresent();
    syncHostRouteIfChanged();
    if (!observedWorkbench) {
      ensureWorkbenchThemeObserved();
    }
    const dock = resolveRuntimeDockTarget();
    if (!isDockPlacementSynced(dock)) {
      scheduleDockSync();
    } else {
      ensureComposerQuotaBarDocked();
    }
  }
  function scheduleHostDomMutationCheck() {
    if (disposed) return;
    const rafFn =
      (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame.bind(window)
        : null) || (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null);
    if (rafFn) {
      if (hostDomRafId) return;
      hostDomRafId = rafFn(() => {
        hostDomRafId = 0;
        flushHostDomMutationCheck();
      });
      return;
    }
    if (hostDomMicrotaskPending) return;
    hostDomMicrotaskPending = true;
    queueMicrotask(() => {
      hostDomMicrotaskPending = false;
      flushHostDomMutationCheck();
    });
  }
  let themeSyncRafId = 0;
  let lastNormalizedBodyStyle = null;
  function stripKuromiFlameVars(cssText) {
    return String(cssText || '')
      .replace(/--kuromi-(?:flame|card|effect)-[a-z0-9-]+\s*:[^;]+;?/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function cancelThemeSyncRaf() {
    if (!themeSyncRafId) return;
    const cancelRaf =
      (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function'
        ? window.cancelAnimationFrame.bind(window)
        : null) || (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : null);
    cancelRaf?.(themeSyncRafId);
    themeSyncRafId = 0;
  }
  function scheduleThemeSync() {
    if (disposed) return;
    const syncNow = () => {
      const curTel = telemetryStore.getState().telemetry;
      setI18nLanguage('auto', curTel?.hostLocale || curTel?.windowBridge?.hostLocale || '');
      syncWorkbenchThemeVars();
      syncPortalAppearance(curTel?.settings);
    };
    const rafFn =
      (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame.bind(window)
        : null) || (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null);
    if (!rafFn) {
      syncNow();
      return;
    }
    if (themeSyncRafId) return;
    themeSyncRafId = rafFn(() => {
      themeSyncRafId = 0;
      if (disposed) return;
      syncNow();
    });
  }

  try {
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => scheduleResponsiveLayout());
      if (document.body) resizeObserver.observe(document.body);
    }
    if (typeof MutationObserver !== 'undefined') {
      if (document.body?.style) {
        lastNormalizedBodyStyle = stripKuromiFlameVars(document.body.style.cssText || '');
      }
      themeObserver = new MutationObserver((records) => {
        if (
          Array.isArray(records) &&
          records.some(
            (r) =>
              r?.type === 'attributes' &&
              r?.target === document.documentElement &&
              r?.attributeName === 'lang'
          )
        ) {
          const curTel = telemetryStore.getState().telemetry;
          setI18nLanguage('auto', curTel?.hostLocale || curTel?.windowBridge?.hostLocale || '');
        }
        if (
          Array.isArray(records) &&
          records.length > 0 &&
          records.every(
            (r) =>
              r?.type === 'attributes' && r?.target === document.body && r?.attributeName === 'style'
          )
        ) {
          const norm = stripKuromiFlameVars(document.body?.style?.cssText || '');
          if (lastNormalizedBodyStyle !== null && norm === lastNormalizedBodyStyle) {
            return;
          }
          lastNormalizedBodyStyle = norm;
        } else if (document.body?.style) {
          lastNormalizedBodyStyle = stripKuromiFlameVars(document.body.style.cssText || '');
        }
        scheduleThemeSync();
      });
      if (document.head) {
        themeObserver.observe(document.head, {
          childList: true,
          characterData: true,
          subtree: true,
        });
      }
      if (document.documentElement) {
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: [
            'lang',
            'class',
            'style',
            'data-theme',
            'data-vscode-theme-kind',
            'data-kuromi-theme-preset',
          ],
        });
      }
      if (document.body) {
        themeObserver.observe(document.body, {
          attributes: true,
          attributeFilter: [
            'class',
            'style',
            'data-theme',
            'data-vscode-theme-kind',
            'data-agy-font',
            'data-kuromi-theme-preset',
          ],
        });
      }
      if (document.body) {
        hostDomObserver = new MutationObserver((records) => {
          if (typeof document !== 'undefined' && document.hidden) return;
          if (
            Array.isArray(records) &&
            records.length > 0 &&
            records.every((r) => {
              const t = r?.target;
              if (
                t === capsuleHost ||
                t === portalHost ||
                t === sidebarAccountHost ||
                t === suiteStageHost ||
                t === suiteNavBtn
              ) {
                return true;
              }
              const el = t && (t.nodeType === 1 ? t : t.parentElement);
              return Boolean(el && el.closest?.('[data-testid="agent-response"]'));
            })
          ) {
            return;
          }
          scheduleHostDomMutationCheck();
        });
        hostDomObserver.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-cascade-id', 'data-selected'],
        });
      }
    }
  } catch {
    // 忽略观察器初始化异常
  }

  document.addEventListener?.('mousedown', onDocMouseDown, true);
  document.addEventListener?.('keydown', onDocKeyDown);
  document.addEventListener?.('focusin', onDocFocusIn);
  document.addEventListener?.('visibilitychange', onVisibilityChange);
  window.addEventListener?.('pointermove', onWindowPointerMove, { passive: true });
  window.addEventListener?.('blur', onWindowBlur);
  window.addEventListener?.('focus', onWindowFocus);
  window.addEventListener?.('resize', onWindowResize, { passive: true });
  window.addEventListener?.('popstate', onPopState);
  navigator?.windowControlsOverlay?.addEventListener?.('geometrychange', onWindowResize);

  let lastWatchdogRunAtMs = 0;
  const watchdogTimer = setInterval(() => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const perfMode = typeof window !== 'undefined' ? window.__KUROMI_PERFORMANCE_MODE__ : 'eco';
    const isUnfocused =
      perfMode !== 'off' &&
      typeof document !== 'undefined' &&
      typeof document.hasFocus === 'function' &&
      !document.hasFocus();
    const nowMs = Date.now();
    if (isUnfocused && nowMs - lastWatchdogRunAtMs < 8000) return;
    lastWatchdogRunAtMs = nowMs;
    const wdTel = telemetryStore.getState().telemetry;
    setI18nLanguage(wdTel?.settings?.language, wdTel?.hostLocale || wdTel?.windowBridge?.hostLocale || '');
    syncHostRouteIfChanged();
    ensureWorkbenchThemeObserved();
    const dock = resolveRuntimeDockTarget();
    if (!isDockPlacementSynced(dock)) {
      ensureCapsuleDocked();
    } else {
      ensureComposerQuotaBarDocked();
      if (dock?.kind === 'sidebar-hidden') {
        ensureSidebarAccountDocked();
        ensureSuiteStageDocked();
      }
    }
  }, 1200);

  ensureCapsuleDocked();
  renderCapsuleTelemetry();
  const allowMultiCarryOver =
    telemetryStore.getState().telemetry?.settings?.showTopbarMultiSession !== false;
  if (carryOverPopoverOpen) {
    setPopoverOpen(true, { instant: true });
  } else if (carryOverMultiPinnedOpen && allowMultiCarryOver) {
    setMultiOpen(true, { pinned: true, instant: true });
  } else if (carryOverMultiHoverOpen && allowMultiCarryOver) {
    setMultiOpen(true, { pinned: false, instant: true });
  } else if (carryOverTooltipOpen) {
    setTooltipOpen(true, { instant: true });
  }
  const stopPolling = startAsyncTelemetryLoop(2000);

  const handle = {
    bundleVersion,
    [WINDOW_OVERLAY_METHODS.ensureAlive]() {
      if (disposed) return false;
      return ensureCapsuleDocked();
    },
    [WINDOW_OVERLAY_METHODS.syncHostRoute]() {
      if (disposed) return false;
      syncHostRouteIfChanged();
      return true;
    },
    [WINDOW_OVERLAY_METHODS.updateBridge](nextBridge) {
      if (disposed || !nextBridge || typeof nextBridge !== 'object') return false;
      const port = Number(nextBridge.port || 0);
      const token = String(nextBridge.token || '');
      if (!Number.isInteger(port) || port <= 0 || !token) return false;
      const cur = readInjectedWindowBridge() || {};
      const prevEndpointId = String(cur[WINDOW_BRIDGE_ENDPOINT_KEY] || LOCAL_ENDPOINT_ID);
      const nextEndpointId =
        nextBridge[WINDOW_BRIDGE_ENDPOINT_KEY] !== undefined
          ? String(nextBridge[WINDOW_BRIDGE_ENDPOINT_KEY] || LOCAL_ENDPOINT_ID)
          : prevEndpointId;
      const portChanged = Number(cur.port || 0) !== port || String(cur.token || '') !== token;
      const endpointChanged = prevEndpointId !== nextEndpointId;
      cur.port = port;
      cur.token = token;
      cur[WINDOW_BRIDGE_ENDPOINT_KEY] = nextEndpointId;
      if (nextBridge.isRemoteEndpoint !== undefined) {
        cur.isRemoteEndpoint = Boolean(nextBridge.isRemoteEndpoint);
      }
      if (nextBridge.endpointLabel !== undefined) {
        cur.endpointLabel = String(nextBridge.endpointLabel || '');
      }
      if (portChanged || endpointChanged) {
        cur.transportMode = 'http';
      }
      if (endpointChanged) {
        if (Array.isArray(cur.rpcQueue)) {
          cur.rpcQueue.length = 0;
        }
        if (cur.rpcPending instanceof Map) {
          for (const pending of cur.rpcPending.values()) {
            try {
              const switchErr = new Error('Bridge endpoint switched');
              switchErr.name = 'AbortError';
              pending?.reject?.(switchErr);
            } catch {
              // 忽略旧端点回调异常
            }
          }
          cur.rpcPending.clear();
        }
      }
      window[WINDOW_BRIDGE_KEY] = cur;
      if (endpointChanged) {
        resetTelemetryForEndpointSwitch();
        void fetchTelemetry({ force: true });
      } else {
        void fetchTelemetry({ force: false });
      }
      return true;
    },
    getTelemetrySnapshot() {
      return telemetryStore.getState().telemetry;
    },
    getLastPointer() {
      return hasPointerCoords ? { x: lastPointerX, y: lastPointerY } : null;
    },
    [WINDOW_OVERLAY_METHODS.deliverRpc](responses) {
      if (disposed) return 0;
      return deliverCdpBridgeResponses(responses);
    },
    open() {
      setPopoverOpen(true);
    },
    close() {
      setPopoverOpen(false);
    },
    toggle() {
      setPopoverOpen(!popoverOpen);
    },
    openMulti(pinned = true) {
      setMultiOpen(true, { pinned: Boolean(pinned) });
    },
    closeMulti() {
      setMultiOpen(false);
    },
    isOpen: () => popoverOpen,
    isHoverOpen: () => tooltipOpen,
    isQuotaHoverOpen: () => quotaHoverOpen,
    isMultiOpen: () => multiOpen,
    isMultiHoverOpen: () => Boolean(multiOpen && !multiPinned),
    isMultiPinnedOpen: () => Boolean(multiOpen && multiPinned),
    getLayoutMode: () => layoutMode,
    getComposerQuotaStyle: () => String(composerQuotaHost.getAttribute('data-quota-style') || ''),
    [WINDOW_OVERLAY_METHODS.getDockKind]: () => String(capsuleHost.getAttribute('data-dock') || ''),
    [WINDOW_OVERLAY_METHODS.getMountMode]: () => lastAppliedMountMode,
    [WINDOW_OVERLAY_METHODS.applyMountMode](nextMode) {
      if (disposed) return false;
      const normalized = normalizeClientWindowMountMode(nextMode, nextMode !== 'sidebar');
      const bridgeConfig = readInjectedWindowBridge();
      if (bridgeConfig) bridgeConfig.mountMode = normalized;
      const curTel = telemetryStore.getState().telemetry;
      if (curTel?.settings) {
        telemetryStore.setState({
          telemetry: {
            ...curTel,
            settings: {
              ...curTel.settings,
              windowMountMode: normalized,
              enableWindowOverlay: normalized !== 'sidebar',
            },
          },
        });
      }
      lastAppliedMountMode = normalized;
      return ensureCapsuleDocked();
    },
    [WINDOW_OVERLAY_METHODS.dispose]() {
      if (disposed) return;
      disposed = true;
      clearInterval(watchdogTimer);
      if (hoverLeaveTimer) {
        clearTimeout(hoverLeaveTimer);
        hoverLeaveTimer = null;
      }
      if (multiLeaveTimer) {
        clearTimeout(multiLeaveTimer);
        multiLeaveTimer = null;
      }
      if (residentOnboardingVerifyTimer) {
        clearTimeout(residentOnboardingVerifyTimer);
        residentOnboardingVerifyTimer = null;
      }
      restoreResidentOnboardingHidden();
      if (armorPulseTimer) {
        clearTimeout(armorPulseTimer);
        armorPulseTimer = null;
      }
      try {
        sunderWedgeFx.destroy();
      } catch {}
      clearQuotaHoverLeaveTimer();
      clearArmorHoverLeaveTimer();
      restorePatchedArmorTitlebarPosition();
      multiRunningWidget.refs.stopLiveTicker();
      if (dockRafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(dockRafId);
        dockRafId = 0;
      }
      cachedDockTarget = null;
      cachedQuotaBarTarget = null;
      if (quotaBarRafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(quotaBarRafId);
        quotaBarRafId = 0;
      }
      cancelResponsiveLayoutRaf();
      cancelThemeSyncRaf();
      if (hostDomRafId) {
        const cancelRaf =
          (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function'
            ? window.cancelAnimationFrame.bind(window)
            : null) || (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : null);
        cancelRaf?.(hostDomRafId);
        hostDomRafId = 0;
      }
      stopPolling();
      stopAsyncTelemetryLoop();
      unsubStore();
      unsubUiScope();
      unsubI18n();
      try {
        modelTriggerObserver?.disconnect();
      } catch {}
      try {
        resizeObserver?.disconnect();
      } catch {}
      try {
        hostDomObserver?.disconnect();
      } catch {}
      try {
        themeObserver?.disconnect();
      } catch {}
      document.removeEventListener?.('mousedown', onDocMouseDown, true);
      document.removeEventListener?.('keydown', onDocKeyDown);
      document.removeEventListener?.('focusin', onDocFocusIn);
      document.removeEventListener?.('visibilitychange', onVisibilityChange);
      document.removeEventListener?.('click', onSuiteNavDocClick, true);
      window.removeEventListener?.('agy:stage-activate', onSuiteStageActivate);
      window.removeEventListener?.('agy:accounts-changed', onAccountsChanged);
      window.removeEventListener?.('pointermove', onWindowPointerMove);
      window.removeEventListener?.('blur', onWindowBlur);
      window.removeEventListener?.('focus', onWindowFocus);
      window.removeEventListener?.('resize', onWindowResize);
      window.removeEventListener?.('popstate', onPopState);
      navigator?.windowControlsOverlay?.removeEventListener?.('geometrychange', onWindowResize);
      if (topbarRestartResetTimer) {
        clearTimeout(topbarRestartResetTimer);
        topbarRestartResetTimer = null;
      }
      restorePatchedActionToolbar();
      restorePatchedTopbarActionToolbar();
      closeSuiteStage();
      try {
        multiRunningWidget.destroy();
      } catch {}
      try {
        stopCacheAlertTicker();
        hideCacheAlertBanner();
      } catch {}
      try {
        hoverWidgetHost.destroy();
      } catch {}
      try {
        appInstance?.destroy?.();
      } catch {}
      try {
        suiteConsole?.destroy?.();
      } catch {}
      try {
        document.body?.removeAttribute('data-kuromi-chat-live');
        for (const row of document.querySelectorAll('[data-kuromi-live]')) {
          row.removeAttribute('data-kuromi-live');
        }
        for (const dot of document.querySelectorAll('[data-kuromi-hidden-dot]')) {
          dot.removeAttribute('data-kuromi-hidden-dot');
        }
      } catch {}
      try {
        capsuleHost.remove();
      } catch {}
      try {
        topbarActionsHost.remove();
      } catch {}
      try {
        topbarArmorHost.remove();
      } catch {}
      try {
        armorHoverEl.remove();
      } catch {}
      try {
        composerQuotaHost.remove();
      } catch {}
      try {
        quotaHoverEl.remove();
      } catch {}
      try {
        sidebarAccountHost.remove();
      } catch {}
      try {
        suiteNavBtn.remove();
      } catch {}
      try {
        suiteStageHost.remove();
      } catch {}
      try {
        document.getElementById(SUITE_HOST_STYLE_ID)?.remove();
      } catch {}
      try {
        portalHost.remove();
      } catch {}
      if (window[WINDOW_OVERLAY_KEY] === handle) {
        delete window[WINDOW_OVERLAY_KEY];
      }
    },
  };

  window[WINDOW_OVERLAY_KEY] = handle;
  return handle;
}
