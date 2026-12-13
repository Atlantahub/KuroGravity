/**
 * @fileoverview Standalone decoupled Quota Pools Widget (`QuotaPoolsWidget.js`).
 * Renders dynamic multi-pool quota bars (Gemini, Argon/Carbon, Claude & GPT)
 * and weekly summary footer for both `LiveOverviewView` and `WindowOverlayShell`.
 */

import { defineComponent } from '../../core/component.js';
import {
  h,
  patchAttr,
  patchClasses,
  patchKeyedList,
  patchStyleVar,
  patchText,
} from '../../core/domPatch.js';
import {
  formatAlternateResetTime,
  formatCompactDurationMs,
  formatCountdown,
  formatPctNumber,
  formatTokens,
  formatUsd,
  getActiveCurrencyInfo,
} from '../../core/formatters.js';
import {
  normalizeQuotaDisplayMode,
  normalizeQuotaPaceMarker,
  normalizeQuotaResetTimeFormat,
  normalizeQuotaVisualStyle,
} from '../../../shared/settings-normalization.mjs';
import { createSvgIcon } from '../../icons/SvgIcon.js';
import { getEffectiveLocale, t } from '../../i18n/index.js';

export const QUOTA_5H_WINDOW_MS = 5 * 3600_000;
export const QUOTA_WEEKLY_WINDOW_MS = 7 * 86400_000;
export const QUOTA_PACE_WINDOW_TOLERANCE_MS = 5 * 60_000;
export const QUOTA_PACE_OVERPACE_THRESHOLD_PCT = 105;

const RING_RADIUS = 19;
const RING_CIRCUMFERENCE = +(2 * Math.PI * RING_RADIUS).toFixed(2);

/**
 * 计算配额周期的匀速参考位置与动态耗尽预测（带冷启动防抖）。
 */
export function computeQuotaPaceInfo({
  hasData,
  resetTime,
  windowMs,
  isRemaining,
  remVal,
  usedVal,
  nowMs = Date.now(),
}) {
  if (!hasData || !resetTime || !(windowMs > 0)) return null;
  const resetMs = Date.parse(resetTime);
  if (!Number.isFinite(resetMs) || resetMs <= nowMs) return null;
  const rawRemainingMs = resetMs - nowMs;
  if (rawRemainingMs > windowMs + QUOTA_PACE_WINDOW_TOLERANCE_MS) return null;
  const remainingMs = Math.max(0, Math.min(windowMs, rawRemainingMs));
  const elapsedMs = windowMs - remainingMs;
  const elapsedRatio = elapsedMs / windowMs;
  const safeUsed = Number.isFinite(Number(usedVal))
    ? Math.max(0, Math.min(100, Number(usedVal)))
    : 0;
  const safeRem = Number.isFinite(Number(remVal))
    ? Math.max(0, Math.min(100, Number(remVal)))
    : Math.max(0, 100 - safeUsed);

  if (safeUsed < 0.05 && elapsedRatio < 0.02) return null;

  const evenRemPct = (remainingMs / windowMs) * 100;
  const evenUsedPct = 100 - evenRemPct;
  const markerPct = +Math.max(0, Math.min(100, isRemaining ? evenRemPct : evenUsedPct)).toFixed(2);
  const actualAxisPct = isRemaining ? safeRem : safeUsed;
  const canForecast =
    safeUsed < 99.95 &&
    ((elapsedRatio >= 0.05 && safeUsed >= 1) || (elapsedMs >= 60_000 && safeUsed >= 15));

  let projectedEndUsedPct = null;
  let isOverPace = false;
  let msToDeplete = null;
  let earlyByMs = null;
  let tipText = '';
  const elapsedStr = formatPctNumber(evenUsedPct);
  const remTimeStr = formatPctNumber(evenRemPct);
  const actualStr = formatPctNumber(actualAxisPct);

  if (canForecast && elapsedMs > 0) {
    projectedEndUsedPct = safeUsed / elapsedRatio;
    const burnRatePerMs = safeUsed / elapsedMs;
    if (
      projectedEndUsedPct > QUOTA_PACE_OVERPACE_THRESHOLD_PCT &&
      safeRem > 0 &&
      burnRatePerMs > 0
    ) {
      const estDepleteMs = safeRem / burnRatePerMs;
      const estEarlyMs = remainingMs - estDepleteMs;
      if (estEarlyMs >= 60_000) {
        isOverPace = true;
        msToDeplete = estDepleteMs;
        earlyByMs = estEarlyMs;
        tipText = t(isRemaining ? 'quota.paceTipOverPaceRemaining' : 'quota.paceTipOverPaceUsed', {
          elapsed: elapsedStr,
          remTime: remTimeStr,
          actual: actualStr,
          depleteIn: formatCompactDurationMs(estDepleteMs),
          earlyBy: formatCompactDurationMs(estEarlyMs),
        });
      }
    }
    if (!tipText) {
      const projEndUsed = Math.min(100, projectedEndUsedPct);
      const projAxis = isRemaining ? Math.max(0, 100 - projEndUsed) : projEndUsed;
      tipText = t(isRemaining ? 'quota.paceTipSafeRemaining' : 'quota.paceTipSafeUsed', {
        elapsed: elapsedStr,
        remTime: remTimeStr,
        actual: actualStr,
        proj: formatPctNumber(projAxis),
      });
    }
  } else {
    tipText = t('quota.paceTipEarlyStage', {
      elapsed: elapsedStr,
      actual: formatPctNumber(safeUsed),
    });
  }

  return {
    markerPct,
    evenUsedPct,
    evenRemPct,
    projectedEndUsedPct,
    isOverPace,
    msToDeplete,
    earlyByMs,
    tipText,
  };
}

/**
 * 归一化动态配额池列表；在官方配额尚未返回时回退预占 Gemini 与 Claude 两个标准池槽位。
 *
 * @param {object|null|undefined} quotas
 * @param {number} minuteTick
 * @param {object} [options]
 * @returns {Array<object>}
 */
export function buildQuotaPoolItems(
  quotas,
  minuteTick = 0,
  {
    isPending = false,
    showReserved = false,
    showSafety = false,
    showExternal = false,
    displayMode = 'remaining',
    visualStyle = 'bar',
    resetFormat = 'relative',
    paceMode = 'off',
    currencyKey = '',
  } = {}
) {
  const safeQuotas = quotas || {};
  const activePool = safeQuotas.activePool || {};
  const rawPools =
    Array.isArray(safeQuotas.pools) && safeQuotas.pools.length > 0
      ? safeQuotas.pools
      : [
          { poolKey: 'Gemini', poolLabel: 'Gemini', family: 'Gemini' },
          { poolKey: 'Claude & GPT', poolLabel: 'Claude', family: 'Claude & GPT' },
        ];
  const weekly = safeQuotas.weekly || {};
  const normDisplayMode = normalizeQuotaDisplayMode(displayMode);
  const normVisualStyle = normalizeQuotaVisualStyle(visualStyle);
  const normResetFormat = normalizeQuotaResetTimeFormat(resetFormat);
  const normPaceMode = normalizeQuotaPaceMarker(paceMode);
  const poolItems = rawPools.map((p) => {
    const key = p.poolKey || p.family || p.poolLabel || 'Other';
    const rawPoolLabel = p.poolLabel || p.family || key;
    const poolLabel = /^claude\s*[&/]\s*gpt$/i.test(String(rawPoolLabel).trim())
      ? 'Claude'
      : rawPoolLabel;
    const isActivePool =
      Boolean(activePool.family) &&
      (activePool.poolKey === key ||
        activePool.family === p.family ||
        (key === 'Claude & GPT' && ['Claude', 'GPT'].includes(activePool.family)));
    return {
      key,
      poolLabel,
      poolData: p,
      fallbackWeekly: weekly,
      isActivePool,
      minuteTick,
      isPending,
      showReserved: Boolean(showReserved),
      showSafety: Boolean(showSafety),
      showExternal: Boolean(showExternal),
      displayMode: normDisplayMode,
      visualStyle: normVisualStyle,
      resetFormat: normResetFormat,
      paceMode: normPaceMode,
      currencyKey: String(currencyKey || ''),
    };
  });
  if (
    weekly?.isOfficial === false &&
    poolItems.length > 0 &&
    !poolItems.some((item) => item.isActivePool)
  ) {
    poolItems[0].isActivePool = true;
  }
  return poolItems;
}

function createQuotaRingCard() {
  const svgNs = 'http://www.w3.org/2000/svg';
  const createSvgEl = (tag, attrs) => {
    const node =
      typeof document !== 'undefined' && typeof document.createElementNS === 'function'
        ? document.createElementNS(svgNs, tag)
        : h(tag, attrs);
    if (node && typeof node.setAttribute === 'function' && attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
      }
    }
    return node;
  };
  const trackCircle = createSvgEl('circle', {
    class: 'quota-ring-track',
    cx: '24',
    cy: '24',
    r: String(RING_RADIUS),
  });
  const fillCircle = createSvgEl('circle', {
    class: 'quota-ring-fill',
    cx: '24',
    cy: '24',
    r: String(RING_RADIUS),
    'stroke-dasharray': String(RING_CIRCUMFERENCE),
    'stroke-dashoffset': String(RING_CIRCUMFERENCE),
  });
  const safetyCircle = createSvgEl('circle', {
    class: 'quota-ring-safety',
    cx: '24',
    cy: '24',
    r: String(RING_RADIUS),
    'stroke-dasharray': `0 ${RING_CIRCUMFERENCE}`,
    'stroke-dashoffset': '0',
  });
  const svg = createSvgEl('svg', {
    class: 'quota-ring-svg',
    viewBox: '0 0 48 48',
    width: '48',
    height: '48',
    'aria-hidden': 'true',
  });
  svg.appendChild(trackCircle);
  svg.appendChild(fillCircle);
  svg.appendChild(safetyCircle);

  const pctText = h('span', { className: 'quota-ring-pct text-mono', text: '--' });
  const ringWrap = h('div', { className: 'quota-ring-gauge' }, [svg, pctText]);
  const titleEl = h('span', { className: 'quota-ring-title', text: '5h' });
  const metaEl = h('span', { className: 'quota-ring-meta text-mono', text: '--' });
  const usageEl = h('span', { className: 'quota-ring-usage text-mono', hidden: true, text: '' });
  const paceBadgeEl = h('span', { className: 'quota-ring-pace', hidden: true, text: '' });
  const infoEl = h('div', { className: 'quota-ring-info' }, [
    h('div', { className: 'quota-ring-head' }, [titleEl, paceBadgeEl]),
    metaEl,
    usageEl,
  ]);
  const el = h('div', { className: 'quota-ring-card' }, [ringWrap, infoEl]);

  return {
    el,
    refs: {
      fillCircle,
      safetyCircle,
      pctText,
      titleEl,
      metaEl,
      usageEl,
      paceBadgeEl,
    },
  };
}

/**
 * 创建单个配额池的 DOM 行结构，支持条形 4 段进度条与环形仪表两种可视化形态。
 */
export function createPoolQuotaRow() {
  const title5h = h('span', { className: 'quota-win-title', text: '5h' });
  const usage5h = h('span', { className: 'quota-win-usage', hidden: true, text: '' });
  const left5h = h('span', { className: 'quota-win-left' }, [title5h, usage5h]);
  const meta5h = h('span', { className: 'panel-meta quota-win-meta text-mono', text: '--' });
  const fill5h = h('div', { className: 'progress-fill' });
  const fillSafety5h = h('div', { className: 'progress-fill-safety' });
  const fillExternal5h = h('div', { className: 'progress-fill-external' });
  const fillReserved5h = h('div', { className: 'progress-fill-reserved' });
  const pace5h = h('div', { className: 'quota-pace-marker', hidden: true });
  const track5h = h('div', { className: 'progress-track' }, [
    fill5h,
    fillSafety5h,
    fillExternal5h,
    fillReserved5h,
    pace5h,
  ]);
  const row5h = h('div', { className: 'quota-bar-row' }, [
    h('div', { className: 'panel-header quota-win-head' }, [left5h, meta5h]),
    track5h,
  ]);

  const titleWk = h('span', { className: 'quota-win-title', text: t('quota.weeklyShort') });
  const usageWk = h('span', { className: 'quota-win-usage', hidden: true, text: '' });
  const leftWk = h('span', { className: 'quota-win-left' }, [titleWk, usageWk]);
  const metaWk = h('span', { className: 'panel-meta quota-win-meta text-mono', text: '--' });
  const fillWk = h('div', { className: 'progress-fill' });
  const fillSafetyWk = h('div', { className: 'progress-fill-safety' });
  const fillExternalWk = h('div', { className: 'progress-fill-external' });
  const fillReservedWk = h('div', { className: 'progress-fill-reserved' });
  const paceWk = h('div', { className: 'quota-pace-marker', hidden: true });
  const trackWk = h('div', { className: 'progress-track' }, [
    fillWk,
    fillSafetyWk,
    fillExternalWk,
    fillReservedWk,
    paceWk,
  ]);
  const rowWk = h('div', { className: 'quota-bar-row' }, [
    h('div', { className: 'panel-header quota-win-head' }, [leftWk, metaWk]),
    trackWk,
  ]);

  const barWrap = h('div', { className: 'quota-bar-wrap' }, [row5h, rowWk]);
  const ring5h = createQuotaRingCard();
  const ringWk = createQuotaRingCard();
  const ringGrid = h('div', { className: 'quota-ring-grid', hidden: true }, [
    ring5h.el,
    ringWk.el,
  ]);

  const el = h('div', { className: 'quota-pool-row' }, [barWrap, ringGrid]);

  return {
    el,
    refs: {
      barWrap,
      ringGrid,
      ring5h,
      ringWk,
      row5h,
      left5h,
      title5h,
      usage5h,
      meta5h,
      track5h,
      fill5h,
      fillSafety5h,
      fillExternal5h,
      fillReserved5h,
      pace5h,
      rowWk,
      leftWk,
      titleWk,
      usageWk,
      metaWk,
      trackWk,
      fillWk,
      fillSafetyWk,
      fillExternalWk,
      fillReservedWk,
      paceWk,
    },
  };
}

/**
 * 格式化可用额度面板底部的汇总行文案（官方配额模式下展示各池周期合计，自定义预算模式下展示自然周累计）。
 */
export function formatQuotaSummaryFooter(quotas, account) {
  const weekly = quotas?.weekly || {};
  const isCustomLocal = weekly.isOfficial === false;
  const tokStr = formatTokens(weekly.tokens || 0);
  const costStr = formatUsd(weekly.costUsd || 0);
  const leftText = isCustomLocal
    ? t('quota.footTokensCustom', { tok: tokStr, cost: costStr })
    : t('quota.footTokensCycle', { tok: tokStr, cost: costStr });
  const rightText =
    Number(account?.aiCredits) > 0
      ? t('quota.footCredits', { credits: account.aiCredits })
      : isCustomLocal
        ? t('quota.footCallsCustom', { calls: weekly.calls || 0 })
        : t('quota.footCallsCycle', { calls: weekly.calls || 0 });
  const tooltip = isCustomLocal ? t('quota.footTipCustom') : t('quota.footTipCycle');
  return { leftText, rightText, tooltip };
}

function syncQuotaWindowMeter({
  hasData,
  usedVal,
  remVal,
  resetTime,
  windowMs,
  isWeekly,
  fallbackMetaText,
  displayMode,
  resetFormat,
  paceMode,
  showReserved,
  rawReservedPct,
  leaseCount,
  showSafety,
  rawSafetyPct,
  showExternal,
  rawExternalPct,
  metaEl,
  trackEl,
  fillEl,
  fillSafetyEl,
  fillExternalEl,
  fillReservedEl,
  paceEl,
  ringCard,
  ringTitle,
  ringUsageText,
}) {
  const isRemaining = displayMode !== 'used';
  const clampedUsed = hasData ? Math.max(0, Math.min(100, Number(usedVal) || 0)) : 0;
  const clampedRem = hasData
    ? Math.max(0, Math.min(100, Number.isFinite(remVal) ? remVal : 100 - clampedUsed))
    : 0;

  const numSafety = showSafety && hasData ? Number(rawSafetyPct || 0) : 0;
  const safetyVal =
    Number.isFinite(numSafety) && numSafety >= 0.05 ? Math.min(clampedUsed, numSafety) : 0;

  const numExternal = showExternal && hasData ? Number(rawExternalPct || 0) : 0;
  const externalVal =
    Number.isFinite(numExternal) && numExternal >= 0.05
      ? Math.min(Math.max(0, clampedUsed - safetyVal), numExternal)
      : 0;

  const numReserved = showReserved && hasData ? Number(rawReservedPct || 0) : 0;
  const rsvVal =
    Number.isFinite(numReserved) && numReserved >= 0.05
      ? Math.min(Math.max(0, clampedUsed - safetyVal - externalVal), numReserved)
      : 0;

  const selfUsedVal = Math.max(0, clampedUsed - safetyVal - externalVal - rsvVal);
  const nowMs = Date.now();
  const isIdleReset = hasData && !resetTime && clampedRem >= 99.95;
  const resetStr = hasData
    ? isIdleReset
      ? t('fmt.resetIdle')
      : formatCountdown(resetTime, nowMs, { format: resetFormat })
    : '';
  const altResetStr = hasData ? formatAlternateResetTime(resetTime, nowMs, resetFormat) : '';

  const metaText = hasData
    ? isRemaining
      ? t('quota.leftOnly', { reset: resetStr, rem: formatPctNumber(clampedRem) })
      : t('quota.usedOnly', { reset: resetStr, used: formatPctNumber(clampedUsed) })
    : fallbackMetaText;
  patchText(metaEl, metaText);

  const primaryWidth = hasData ? +(isRemaining ? clampedRem : selfUsedVal).toFixed(2) : 0;
  const availSecondary = Math.max(0, 100 - primaryWidth);
  const safetyWidth = +Math.min(availSecondary, safetyVal).toFixed(2);
  const externalWidth = +Math.min(Math.max(0, availSecondary - safetyWidth), externalVal).toFixed(2);
  const rsvWidth = +Math.min(
    Math.max(0, availSecondary - safetyWidth - externalWidth),
    rsvVal
  ).toFixed(2);

  patchStyleVar(fillEl, '--fill-w', `${primaryWidth}%`);
  patchStyleVar(fillSafetyEl, '--safety-w', `${safetyWidth}%`);
  patchStyleVar(fillExternalEl, '--external-w', `${externalWidth}%`);
  patchStyleVar(fillReservedEl, '--reserved-w', `${rsvWidth}%`);

  patchClasses(fillSafetyEl, { 'is-active': safetyWidth > 0, 'has-sep': primaryWidth > 0 });
  patchClasses(fillExternalEl, {
    'is-active': externalWidth > 0,
    'has-sep': primaryWidth + safetyWidth > 0,
  });
  patchClasses(fillReservedEl, {
    'is-active': rsvWidth > 0,
    'has-sep': primaryWidth + safetyWidth + externalWidth > 0,
  });

  const isWarn = clampedUsed >= 70 && clampedUsed < 85;
  const isDanger = clampedUsed >= 85;
  patchClasses(fillEl, {
    'tone-warn': isWarn,
    'tone-danger': isDanger,
  });

  // Pace Marker & Burn-Rate Forecast
  const paceAllowed =
    hasData &&
    paceMode !== 'off' &&
    (paceMode === 'all' || paceMode === 'overpace' || (paceMode === 'weekly' && isWeekly));
  const paceInfo = paceAllowed
    ? computeQuotaPaceInfo({
        hasData,
        resetTime,
        windowMs,
        isRemaining,
        remVal: clampedRem,
        usedVal: clampedUsed,
        nowMs,
      })
    : null;
  const showPace = Boolean(
    paceInfo && (paceMode !== 'overpace' || paceInfo.isOverPace)
  );
  patchAttr(paceEl, 'hidden', !showPace);
  if (showPace && paceInfo) {
    patchStyleVar(paceEl, '--pace-pos', `${paceInfo.markerPct}%`);
    patchClasses(paceEl, { 'is-overpace': paceInfo.isOverPace });
    patchAttr(paceEl, 'title', paceInfo.tipText || null);
  } else {
    patchClasses(paceEl, { 'is-overpace': false });
    patchAttr(paceEl, 'title', null);
  }

  // Hover tooltips (compose breakdown + alternate reset clock + pace)
  const tipParts = [];
  if (hasData) {
    if (altResetStr) {
      tipParts.push(altResetStr);
    }
    if (safetyVal > 0 && externalVal === 0 && rsvVal === 0) {
      tipParts.push(
        t('quota.safetyTip', {
          self: formatPctNumber(selfUsedVal),
          safety: formatPctNumber(safetyVal),
        })
      );
    } else if (externalVal > 0 && rsvVal > 0) {
      tipParts.push(
        t('quota.externalReservedTip', {
          self: formatPctNumber(selfUsedVal),
          ext: formatPctNumber(externalVal),
          rsv: formatPctNumber(rsvVal),
        })
      );
      if (safetyVal > 0) {
        tipParts.push(t('quota.safetyReviewTipSuffix', { pct: formatPctNumber(safetyVal) }));
      }
    } else if (externalVal > 0) {
      tipParts.push(
        t('quota.externalTip', {
          self: formatPctNumber(selfUsedVal),
          ext: formatPctNumber(externalVal),
        })
      );
      if (safetyVal > 0) {
        tipParts.push(t('quota.safetyReviewTipSuffix', { pct: formatPctNumber(safetyVal) }));
      }
    } else if (rsvVal > 0) {
      const leases = Math.max(1, Number(leaseCount) || 1);
      tipParts.push(
        leases >= 2
          ? t('quota.reservedTipMulti', {
              rsv: formatPctNumber(rsvVal),
              leases,
              actual: formatPctNumber(selfUsedVal + safetyVal),
            })
          : t('quota.reservedTip', {
              rsv: formatPctNumber(rsvVal),
              actual: formatPctNumber(selfUsedVal + safetyVal),
            })
      );
      if (safetyVal > 0) {
        tipParts.push(t('quota.safetyReviewTipSuffix', { pct: formatPctNumber(safetyVal) }));
      }
    }
    if (showPace && paceInfo?.tipText) {
      tipParts.push(paceInfo.tipText);
    }
  }
  const combinedTip = tipParts.length > 0 ? tipParts.join('\n') : null;
  patchAttr(metaEl, 'title', combinedTip);
  patchAttr(trackEl, 'title', combinedTip);

  // Sync optional Ring Gauge Card
  if (ringCard?.refs) {
    const rr = ringCard.refs;
    const ringPct = hasData ? (isRemaining ? clampedRem : clampedUsed) : 0;
    const offset = +(RING_CIRCUMFERENCE * (1 - ringPct / 100)).toFixed(2);
    rr.fillCircle.setAttribute?.('stroke-dashoffset', String(offset));
    patchClasses(rr.fillCircle, { 'tone-warn': isWarn, 'tone-danger': isDanger });
    const safetyArc = +((RING_CIRCUMFERENCE * safetyVal) / 100).toFixed(2);
    rr.safetyCircle.setAttribute?.(
      'stroke-dasharray',
      safetyArc > 0 ? `${safetyArc} ${RING_CIRCUMFERENCE}` : `0 ${RING_CIRCUMFERENCE}`
    );
    patchText(rr.pctText, hasData ? `${formatPctNumber(ringPct)}%` : '--');
    patchText(rr.titleEl, ringTitle || '');
    patchText(rr.metaEl, hasData ? resetStr : fallbackMetaText);
    if (ringUsageText) {
      rr.usageEl.hidden = false;
      patchText(rr.usageEl, ringUsageText);
    } else {
      rr.usageEl.hidden = true;
      patchText(rr.usageEl, '');
    }
    const showOverpaceBadge = Boolean(showPace && paceInfo?.isOverPace && paceInfo.msToDeplete);
    rr.paceBadgeEl.hidden = !showOverpaceBadge;
    if (showOverpaceBadge) {
      patchText(rr.paceBadgeEl, `⚡ ${formatCompactDurationMs(paceInfo.msToDeplete)}`);
      patchAttr(rr.paceBadgeEl, 'title', paceInfo.tipText || null);
    }
    patchAttr(ringCard.el, 'title', combinedTip);
  }
}

/**
 * 同步单个配额池行的 5h 及每周窗口状态。
 */
export function syncPoolQuotaRow(refs, item, idx, rowEl) {
  const {
    poolData,
    poolLabel,
    fallbackWeekly,
    isActivePool,
    isPending,
    showReserved,
    showSafety,
    showExternal,
    displayMode,
    visualStyle,
    resetFormat,
    paceMode,
  } = item;
  const isRingMode = visualStyle === 'ring';
  patchClasses(rowEl, {
    'quota-pool-row': true,
    'has-divider': idx > 0,
    'is-ring-mode': isRingMode,
  });
  refs.barWrap.hidden = isRingMode;
  refs.barWrap.style.display = isRingMode ? 'none' : 'flex';
  refs.ringGrid.hidden = !isRingMode;
  refs.ringGrid.style.display = isRingMode ? 'grid' : 'none';

  const has5h = poolData?.usedPct != null && poolData?.remainingPct != null;
  const used5hVal = has5h ? Number(poolData.usedPct) : 0;
  const rem5hVal = has5h ? Number(poolData.remainingPct) : 0;

  const useCustomWeekly = Boolean(isActivePool && fallbackWeekly?.isOfficial === false);
  const wkUsedRaw = useCustomWeekly
    ? fallbackWeekly?.usedPct
    : poolData?.weeklyUsedPct ?? (isActivePool ? fallbackWeekly?.usedPct : null);
  const wkRemRaw = useCustomWeekly
    ? fallbackWeekly?.remainingPct
    : poolData?.weeklyRemainingPct ?? (isActivePool ? fallbackWeekly?.remainingPct : null);
  const wkResetRaw = useCustomWeekly
    ? fallbackWeekly?.resetTime || poolData?.weeklyResetTime
    : poolData?.weeklyResetTime || (isActivePool ? fallbackWeekly?.resetTime : null);
  const hasWk = wkUsedRaw != null && wkRemRaw != null;
  const usedWkVal = hasWk ? Number(wkUsedRaw) : 0;
  const remWkVal = hasWk ? Number(wkRemRaw) : 0;

  const hide5h = !has5h && hasWk;
  const hideWk = !hasWk && has5h;
  refs.row5h.hidden = hide5h;
  refs.row5h.style.display = hide5h ? 'none' : 'flex';
  refs.rowWk.hidden = hideWk;
  refs.rowWk.style.display = hideWk ? 'none' : 'flex';
  refs.ring5h.el.hidden = hide5h;
  refs.ring5h.el.style.display = hide5h ? 'none' : 'flex';
  refs.ringWk.el.hidden = hideWk;
  refs.ringWk.el.style.display = hideWk ? 'none' : 'flex';

  const fallbackMetaText = isPending ? t('quota.loading') : t('quota.failed');
  const allowReserved = Boolean(showReserved && !isPending);
  const allowSafety = Boolean(showSafety && !isPending);
  const allowExternal = Boolean(showExternal && !isPending);

  const title5hText = `5h (${poolLabel})`;
  patchText(refs.title5h, title5hText);
  const c5h = poolData?.cycle5h;
  const est = poolData?.rateEstimate;
  let usage5hSummary = '';
  if (!isPending && has5h && c5h && (c5h.tokens != null || c5h.costUsd != null)) {
    const tok5h = formatTokens(c5h.tokens || 0);
    const cost5h = formatUsd(c5h.costUsd || 0);
    const calls5h = Number(c5h.calls || 0);
    const full5hRef = formatPoolFullCapRef(est?.eqFull5hUsd, est?.eqFull5hTokens);
    const baseTip5h = t('quota.cycle5hTitle', {
      pool: poolLabel,
      tok: tok5h,
      cost: cost5h,
      calls: calls5h,
    });
    usage5hSummary = `${tok5h} (${cost5h})`;
    refs.usage5h.hidden = false;
    patchText(refs.usage5h, `· ${usage5hSummary}`);
    patchAttr(
      refs.left5h,
      'title',
      full5hRef ? `${baseTip5h} · ${t('quota.cycleFullSuffix', { full: full5hRef })}` : baseTip5h
    );
  } else {
    refs.usage5h.hidden = true;
    patchText(refs.usage5h, '');
    patchAttr(refs.left5h, 'title', null);
  }
  syncQuotaWindowMeter({
    hasData: has5h,
    usedVal: used5hVal,
    remVal: rem5hVal,
    resetTime: poolData?.resetTime,
    windowMs: QUOTA_5H_WINDOW_MS,
    isWeekly: false,
    fallbackMetaText,
    displayMode,
    resetFormat,
    paceMode,
    showReserved: allowReserved,
    rawReservedPct: poolData?.reservedPct,
    leaseCount: poolData?.reservedLeaseCount,
    showSafety: allowSafety,
    rawSafetyPct: poolData?.safetyReviewPct,
    showExternal: allowExternal,
    rawExternalPct: poolData?.externalUsedPct ?? est?.externalUsage?.used5hPct,
    metaEl: refs.meta5h,
    trackEl: refs.track5h,
    fillEl: refs.fill5h,
    fillSafetyEl: refs.fillSafety5h,
    fillExternalEl: refs.fillExternal5h,
    fillReservedEl: refs.fillReserved5h,
    paceEl: refs.pace5h,
    ringCard: refs.ring5h,
    ringTitle: title5hText,
    ringUsageText: usage5hSummary,
  });

  const customTitle =
    useCustomWeekly && fallbackWeekly?.title
      ? fallbackWeekly.title
      : t('quota.weeklyPool', { pool: poolLabel });
  patchText(refs.titleWk, customTitle);
  const cWk = useCustomWeekly
    ? fallbackWeekly
    : poolData?.cycleWeekly || (isActivePool ? fallbackWeekly : null);
  let usageWkSummary = '';
  if (!isPending && hasWk && cWk && (cWk.tokens != null || cWk.costUsd != null)) {
    const tokWk = formatTokens(cWk.tokens || 0);
    const costWk = formatUsd(cWk.costUsd || 0);
    const callsWk = Number(cWk.calls || 0);
    const fullWkRef = !useCustomWeekly
      ? formatPoolFullCapRef(est?.eqFullWeeklyUsd, est?.eqFullWeeklyTokens)
      : '';
    const baseTipWk = useCustomWeekly
      ? t('quota.cycleWkCustomTitle', { tok: tokWk, cost: costWk, calls: callsWk })
      : t('quota.cycleWkPoolTitle', {
          pool: poolLabel,
          tok: tokWk,
          cost: costWk,
          calls: callsWk,
        });
    usageWkSummary = `${tokWk} (${costWk})`;
    refs.usageWk.hidden = false;
    patchText(refs.usageWk, `· ${usageWkSummary}`);
    patchAttr(
      refs.leftWk,
      'title',
      fullWkRef ? `${baseTipWk} · ${t('quota.cycleFullSuffix', { full: fullWkRef })}` : baseTipWk
    );
  } else {
    refs.usageWk.hidden = true;
    patchText(refs.usageWk, '');
    patchAttr(refs.leftWk, 'title', null);
  }
  syncQuotaWindowMeter({
    hasData: hasWk,
    usedVal: usedWkVal,
    remVal: remWkVal,
    resetTime: wkResetRaw,
    windowMs: QUOTA_WEEKLY_WINDOW_MS,
    isWeekly: true,
    fallbackMetaText,
    displayMode,
    resetFormat,
    paceMode: useCustomWeekly ? 'off' : paceMode,
    showReserved: allowReserved && !useCustomWeekly,
    rawReservedPct: poolData?.weeklyReservedPct,
    leaseCount: poolData?.weeklyReservedLeaseCount,
    showSafety: allowSafety && !useCustomWeekly,
    rawSafetyPct: poolData?.weeklySafetyReviewPct,
    showExternal: allowExternal && !useCustomWeekly,
    rawExternalPct: poolData?.weeklyExternalUsedPct ?? est?.externalUsage?.usedWeeklyPct,
    metaEl: refs.metaWk,
    trackEl: refs.trackWk,
    fillEl: refs.fillWk,
    fillSafetyEl: refs.fillSafetyWk,
    fillExternalEl: refs.fillExternalWk,
    fillReservedEl: refs.fillReservedWk,
    paceEl: refs.paceWk,
    ringCard: refs.ringWk,
    ringTitle: customTitle,
    ringUsageText: usageWkSummary,
  });
}

export function quotaPoolRowSig(item, idx) {
  const c5h = item.poolData?.cycle5h;
  const cWk = item.poolData?.cycleWeekly;
  const est = item.poolData?.rateEstimate;
  const fw = item.fallbackWeekly;
  return `${getEffectiveLocale()}:${idx}:${item.poolLabel}:${item.isActivePool}:${Boolean(item.isPending)}:${Boolean(item.showReserved)}:${Boolean(item.showSafety)}:${Boolean(item.showExternal)}:${item.displayMode}:${item.visualStyle}:${item.resetFormat}:${item.paceMode}:${item.currencyKey}:${item.minuteTick}:${item.poolData?.usedPct}:${item.poolData?.remainingPct}:${item.poolData?.reservedPct}:${item.poolData?.reservedLeaseCount}:${item.poolData?.safetyReviewPct}:${item.poolData?.externalUsedPct ?? est?.externalUsage?.used5hPct}:${item.poolData?.resetTime}:${item.poolData?.weeklyUsedPct}:${item.poolData?.weeklyRemainingPct}:${item.poolData?.weeklyReservedPct}:${item.poolData?.weeklyReservedLeaseCount}:${item.poolData?.weeklySafetyReviewPct}:${item.poolData?.weeklyExternalUsedPct ?? est?.externalUsage?.usedWeeklyPct}:${item.poolData?.weeklyResetTime}:${c5h?.tokens}:${c5h?.costUsd}:${c5h?.calls}:${cWk?.tokens}:${cWk?.costUsd}:${cWk?.calls}:${est?.eqFull5hUsd}:${est?.eqFull5hTokens}:${est?.eqFullWeeklyUsd}:${est?.eqFullWeeklyTokens}:${fw?.isOfficial}:${fw?.usedPct}:${fw?.remainingPct}:${fw?.resetTime}:${fw?.title}:${fw?.tokens}:${fw?.costUsd}:${fw?.calls}`;
}

/**
 * 格式化可用额度面板右上角的账号订阅徽章（区分 Ultra 5x / 20x，并对 Pro / Free 去重）。
 *
 * @param {object|null|undefined} account
 * @returns {string}
 */
export function formatAccountTierBadge(account) {
  const tierName = String(account?.tierName || '').trim() || 'Google AI';
  const tierId = String(account?.tierId || '').trim().toLowerCase();
  const explicitMult = String(account?.tierMultiplier || '').trim();
  const inferredMult =
    explicitMult ||
    (/(?:^|[-_\s])5x(?:$|[-_\s])|ultra[-_]?lite/i.test(`${tierId} ${tierName}`)
      ? '5x'
      : /(?:^|[-_\s])20x(?:$|[-_\s])/i.test(`${tierId} ${tierName}`) || tierId === 'g1-ultra-tier'
        ? '20x'
        : '');
  const rawPlan = String(account?.planName || '').trim();
  const isUltra = /\bultra\b/i.test(tierName) || /ultra/i.test(tierId);

  if (isUltra) {
    if (inferredMult) {
      const hasMultInTier = new RegExp(`(?:^|\\s|·)${inferredMult}(?:$|\\s)`, 'i').test(tierName);
      return hasMultInTier ? tierName : `${tierName} · ${inferredMult}`;
    }
    if (rawPlan && !/^(?:pro|ultra)$/i.test(rawPlan)) {
      return `${tierName} · ${rawPlan}`;
    }
    return tierName;
  }

  if (!rawPlan) return tierName;
  const escapedPlan = rawPlan.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(?:^|\\s|·)${escapedPlan}(?:$|\\s)`, 'i').test(tierName)) {
    return tierName;
  }
  return `${tierName} · ${rawPlan}`;
}

/**
 * 对账号邮箱或名称做轻量隐私脱敏（如 `alice.dev@example.com` -> `al***ev@example.com`），
 * 兼顾多账号辨识度及截图分享隐私安全。
 *
 * @param {string|null|undefined} raw
 * @returns {string}
 */
export function maskAccountLabel(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  const atIdx = str.indexOf('@');
  if (atIdx > 0 && atIdx < str.length - 1) {
    const local = str.slice(0, atIdx);
    const domain = str.slice(atIdx);
    const chars = Array.from(local);
    if (chars.length <= 1) return `*${domain}`;
    if (chars.length === 2) return `${chars[0]}*${domain}`;
    if (chars.length <= 4) return `${chars[0]}***${chars[chars.length - 1]}${domain}`;
    return `${chars.slice(0, 2).join('')}***${chars.slice(-2).join('')}${domain}`;
  }
  const chars = Array.from(str);
  if (chars.length <= 1) return '*';
  if (chars.length === 2) return `${chars[0]}*`;
  if (chars.length <= 4) return `${chars[0]}***${chars[chars.length - 1]}`;
  return `${chars.slice(0, 2).join('')}***${chars[chars.length - 1]}`;
}

function formatRateEqUsd(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return '--';
  return formatUsd(num);
}

function formatPoolFullCapRef(eqUsd, eqTok) {
  const usdNum = Number(eqUsd);
  if (!Number.isFinite(usdNum) || usdNum <= 0) return '';
  const usdStr = formatRateEqUsd(usdNum);
  const tokNum = Number(eqTok);
  if (Number.isFinite(tokNum) && tokNum > 0) {
    return `${usdStr} (${formatTokens(tokNum)})`;
  }
  return usdStr;
}

function formatRatePerUsdValue(rate) {
  const num = Number(rate);
  if (!Number.isFinite(num) || num <= 0) return '--';
  return String(Number(num.toFixed(2)));
}

function formatRateMultiplier(mult) {
  const num = Number(mult);
  if (!Number.isFinite(num) || num <= 0) return '';
  return `${Number(num.toFixed(1))}x`;
}

function createRateModelCard({
  name,
  isMutedName = false,
  isFallback = false,
  multiplier = null,
  rate5hPctPerUsd = null,
  rateWeeklyPctPerUsd = null,
  eqFull5hUsd = null,
  eqFullWeeklyUsd = null,
  eqFull5hTokens = null,
  eqFullWeeklyTokens = null,
  samples = 0,
  source = null,
  isPreliminary = false,
}) {
  const leftNodes = [
    h('span', {
      className: `quota-rate-model-name${isMutedName ? ' is-muted' : ''}`,
      text: name,
    }),
  ];
  const multText = formatRateMultiplier(multiplier);
  if (multText) {
    leftNodes.push(
      h('span', {
        className: `quota-rate-mult-badge${Number(multiplier) >= 1.5 ? ' is-high' : ''}`,
        text: multText,
      })
    );
  }

  const has5hRate = rate5hPctPerUsd != null;
  const primaryRate = has5hRate ? rate5hPctPerUsd : rateWeeklyPctPerUsd;
  const subParts = [];
  if (primaryRate != null) {
    subParts.push(
      t('quota.ratePopPerUsd', {
        win: has5hRate ? '5h' : t('quota.weeklyShort'),
        rate: formatRatePerUsdValue(primaryRate),
      })
    );
  }
  if (isPreliminary) {
    subParts.push(
      source === 'anchor_slope' ? t('quota.ratePopPrelimSlope') : t('quota.ratePopPrelimCycle')
    );
  } else if (Number(samples) > 0) {
    subParts.push(t('quota.ratePopSamples', { n: Number(samples) }));
  }

  const eqCells = [];
  if (eqFull5hUsd != null) {
    const cell5hChildren = [
      h('span', { className: 'quota-rate-eq-k', text: t('quota.ratePopEq5hLabel') }),
      h('span', {
        className: 'quota-rate-eq-v text-mono',
        text: `≈ ${formatRateEqUsd(eqFull5hUsd)}`,
      }),
    ];
    if (Number.isFinite(Number(eqFull5hTokens)) && Number(eqFull5hTokens) > 0) {
      cell5hChildren.push(
        h('span', {
          className: 'quota-rate-eq-tok text-mono',
          text: `· ${formatTokens(Number(eqFull5hTokens))}`,
        })
      );
    }
    eqCells.push(h('div', { className: 'quota-rate-eq-cell' }, cell5hChildren));
  }
  if (eqFullWeeklyUsd != null) {
    const cellWkChildren = [
      h('span', { className: 'quota-rate-eq-k', text: t('quota.ratePopEqWkLabel') }),
      h('span', {
        className: 'quota-rate-eq-v text-mono',
        text: `≈ ${formatRateEqUsd(eqFullWeeklyUsd)}`,
      }),
    ];
    if (Number.isFinite(Number(eqFullWeeklyTokens)) && Number(eqFullWeeklyTokens) > 0) {
      cellWkChildren.push(
        h('span', {
          className: 'quota-rate-eq-tok text-mono',
          text: `· ${formatTokens(Number(eqFullWeeklyTokens))}`,
        })
      );
    }
    eqCells.push(h('div', { className: 'quota-rate-eq-cell' }, cellWkChildren));
  }

  const cardChildren = [
    h('div', { className: 'quota-rate-row-top' }, [
      h('div', { className: 'quota-rate-model-left' }, leftNodes),
      ...(subParts.length > 0
        ? [h('span', { className: 'quota-rate-meta text-mono', text: subParts.join(' · ') })]
        : []),
    ]),
  ];
  if (eqCells.length > 0) {
    cardChildren.push(
      h(
        'div',
        { className: `quota-rate-eq-grid${eqCells.length === 1 ? ' is-single' : ''}` },
        eqCells
      )
    );
  }

  return h('div', { className: `quota-rate-model-row${isFallback ? ' is-fallback' : ''}` }, cardChildren);
}

function buildRatePopoverSig(data) {
  const locale = getEffectiveLocale();
  const cur = getActiveCurrencyInfo();
  const acct = String(data?.account?.email || data?.account?.name || '').trim();
  const pools = Array.isArray(data?.quotas?.pools) ? data.quotas.pools : [];
  const poolSig = pools
    .map((p) => `${p.poolKey || ''}:${p.poolLabel || ''}:${JSON.stringify(p.rateEstimate || null)}`)
    .join('|');
  return `${locale}|${cur.mode}:${cur.code}:${cur.rate}|${acct}|${poolSig}`;
}

export const QuotaPoolsWidget = defineComponent({
  name: 'QuotaPoolsWidget',
  setup({ props, onCleanup }) {
    const compactHover = Boolean(props.compactHover);
    const titleTextEl = h('span', { text: t('module.quotas') });
    const tierBadge = h('span', { className: 'panel-meta', text: 'Google AI · Pro' });

    const ratePopTitleEl = h('span', {
      className: 'quota-rate-pop-title',
      text: t('quota.ratePopTitle'),
    });
    const ratePopAccountEl = h('span', {
      className: 'quota-rate-pop-account',
      text: t('quota.ratePopAccountCurrent'),
    });
    const ratePopBodyEl = h('div', { className: 'quota-rate-pop-body' });
    const ratePopoverEl = h(
      'div',
      {
        className: 'quota-rate-popover',
        role: 'tooltip',
        hidden: true,
      },
      [
        h('div', { className: 'quota-rate-pop-head' }, [ratePopTitleEl, ratePopAccountEl]),
        ratePopBodyEl,
      ]
    );
    ratePopoverEl.hidden = true;

    let ratePopOpen = false;
    let ratePopCloseTimer = null;
    let lastRatePopSig = '';

    const cancelRatePopClose = () => {
      if (ratePopCloseTimer) {
        clearTimeout(ratePopCloseTimer);
        ratePopCloseTimer = null;
      }
    };

    const setRatePopOpen = (open) => {
      const next = Boolean(open);
      ratePopOpen = next;
      ratePopoverEl.hidden = !next;
      patchAttr(ratePopoverEl, 'hidden', !next);
      patchAttr(rateHelpBtn, 'aria-expanded', next ? 'true' : 'false');
      patchClasses(rateHelpBtn, { 'is-open': next });
    };

    const openRatePop = () => {
      cancelRatePopClose();
      if (!ratePopOpen) setRatePopOpen(true);
    };

    const scheduleRatePopClose = () => {
      cancelRatePopClose();
      ratePopCloseTimer = setTimeout(() => {
        ratePopCloseTimer = null;
        setRatePopOpen(false);
      }, 130);
    };

    const rateHelpBtn = h(
      'button',
      {
        type: 'button',
        className: 'quota-rate-help-btn',
        'aria-label': t('quota.rateHelpAria'),
        'aria-haspopup': 'true',
        'aria-expanded': 'false',
        onMouseenter: openRatePop,
        onMouseleave: scheduleRatePopClose,
        onFocus: openRatePop,
        onBlur: scheduleRatePopClose,
        onClick: (ev) => {
          ev?.stopPropagation?.();
          cancelRatePopClose();
          setRatePopOpen(!ratePopOpen);
        },
        onKeydown: (ev) => {
          if (ev?.key === 'Escape' && ratePopOpen) {
            ev.stopPropagation?.();
            cancelRatePopClose();
            setRatePopOpen(false);
          }
        },
      },
      [createSvgIcon('help-circle', { size: 13 })]
    );

    ratePopoverEl.addEventListener?.('mouseenter', openRatePop);
    ratePopoverEl.addEventListener?.('mouseleave', scheduleRatePopClose);
    onCleanup?.(() => {
      cancelRatePopClose();
    });

    function syncRatePopoverContent(data) {
      const sig = buildRatePopoverSig(data);
      if (sig === lastRatePopSig) return;
      lastRatePopSig = sig;

      patchText(ratePopTitleEl, t('quota.ratePopTitle'));
      patchAttr(rateHelpBtn, 'aria-label', t('quota.rateHelpAria'));

      const acctMasked = maskAccountLabel(data?.account?.email || data?.account?.name || '');
      patchText(
        ratePopAccountEl,
        acctMasked
          ? t('quota.ratePopAccountScope', { account: acctMasked })
          : t('quota.ratePopAccountCurrent')
      );
      patchAttr(ratePopAccountEl, 'title', acctMasked || null);

      while (ratePopBodyEl.firstChild) {
        ratePopBodyEl.removeChild(ratePopBodyEl.firstChild);
      }

      const rawPools = Array.isArray(data?.quotas?.pools) ? data.quotas.pools : [];
      const populatedGroups = [];

      for (const p of rawPools) {
        const est = p?.rateEstimate;
        if (!est || typeof est !== 'object') continue;
        const models = Array.isArray(est.models) ? est.models : [];
        const hasPoolFallback =
          models.length === 0 &&
          (Number.isFinite(est.rate5hPctPerUsd) || Number.isFinite(est.rateWeeklyPctPerUsd));
        const ext = est.externalUsage && est.externalUsage.detected ? est.externalUsage : null;
        if (models.length === 0 && !hasPoolFallback && !ext) continue;

        const poolLabel = String(p.poolLabel || p.family || p.poolKey || 'Pool').replace(
          /^claude\s*[&/]\s*gpt$/i,
          'Claude'
        );
        const fallbackPrimaryIs5h = est.rate5hPctPerUsd != null;
        const anyModelHasWeekly = models.some((m) => m?.eqFullWeeklyUsd != null);
        const needsWeeklyFallbackRow =
          models.length > 0 &&
          !anyModelHasWeekly &&
          Number.isFinite(est.rateWeeklyPctPerUsd) &&
          est.eqFullWeeklyUsd != null;
        const rows =
          models.length > 0
            ? [
                ...models.map((item) =>
                  createRateModelCard({
                    name: item.model,
                    multiplier: item.multiplier,
                    rate5hPctPerUsd: item.rate5hPctPerUsd,
                    rateWeeklyPctPerUsd: item.rateWeeklyPctPerUsd,
                    eqFull5hUsd: item.eqFull5hUsd,
                    eqFullWeeklyUsd: item.eqFullWeeklyUsd,
                    eqFull5hTokens: item.eqFull5hTokens,
                    eqFullWeeklyTokens: item.eqFullWeeklyTokens,
                    samples: item.samples,
                  })
                ),
                ...(needsWeeklyFallbackRow
                  ? [
                      createRateModelCard({
                        name: t('quota.ratePopPoolFallback'),
                        isMutedName: true,
                        isFallback: true,
                        rateWeeklyPctPerUsd: est.rateWeeklyPctPerUsd,
                        eqFullWeeklyUsd: est.eqFullWeeklyUsd,
                        eqFullWeeklyTokens: est.eqFullWeeklyTokens,
                        samples: Number(est.samplesWeekly) || 0,
                        source: est.sourceWeekly || null,
                        isPreliminary: Boolean(est.isPreliminaryWeekly),
                      }),
                    ]
                  : []),
              ]
            : hasPoolFallback
              ? [
                  createRateModelCard({
                    name: t('quota.ratePopPoolFallback'),
                    isMutedName: true,
                    isFallback: true,
                    rate5hPctPerUsd: est.rate5hPctPerUsd,
                    rateWeeklyPctPerUsd: est.rateWeeklyPctPerUsd,
                    eqFull5hUsd: est.eqFull5hUsd,
                    eqFullWeeklyUsd: est.eqFullWeeklyUsd,
                    eqFull5hTokens: est.eqFull5hTokens,
                    eqFullWeeklyTokens: est.eqFullWeeklyTokens,
                    samples: Math.max(Number(est.samples5h) || 0, Number(est.samplesWeekly) || 0),
                    source: fallbackPrimaryIs5h ? est.source5h || null : est.sourceWeekly || null,
                    isPreliminary: fallbackPrimaryIs5h
                      ? Boolean(est.isPreliminary5h)
                      : Boolean(est.isPreliminaryWeekly),
                  }),
                ]
              : [];

        const headChildren = [h('div', { className: 'quota-rate-pool-label', text: poolLabel })];
        if (ext?.activeRecently) {
          headChildren.push(
            h('span', {
              className: 'quota-rate-shared-badge',
              text: t('quota.ratePopSharedBadge'),
              title: t('quota.ratePopSharedBadgeTip'),
            })
          );
        }

        const groupChildren = [h('div', { className: 'quota-rate-pool-head' }, headChildren)];
        if (rows.length > 0) {
          groupChildren.push(h('div', { className: 'quota-rate-model-list' }, rows));
        } else {
          groupChildren.push(
            h('div', { className: 'quota-rate-pop-empty', text: t('quota.ratePopEmpty') })
          );
        }
        if (ext) {
          const extParts = [];
          if (Number(ext.used5hPct) >= 0.1) {
            extParts.push(
              t('quota.ratePopExt5h', { pct: formatPctNumber(Number(ext.used5hPct)) })
            );
          }
          if (Number(ext.usedWeeklyPct) >= 0.1) {
            extParts.push(
              t('quota.ratePopExtWk', { pct: formatPctNumber(Number(ext.usedWeeklyPct)) })
            );
          }
          const extText =
            extParts.length > 0
              ? t('quota.ratePopExternalDetail', { detail: extParts.join(' · ') })
              : t('quota.ratePopExternalBaseline');
          groupChildren.push(
            h('div', {
              className: `quota-rate-ext-banner${ext.activeRecently ? ' is-active' : ''}`,
              text: extText,
            })
          );
        }

        populatedGroups.push(h('div', { className: 'quota-rate-pool-group' }, groupChildren));
      }

      if (populatedGroups.length === 0) {
        ratePopBodyEl.appendChild(
          h('div', { className: 'quota-rate-pop-empty', text: t('quota.ratePopEmpty') })
        );
      } else {
        for (const grp of populatedGroups) {
          ratePopBodyEl.appendChild(grp);
        }
      }
    }

    const poolsListEl = h(
      'div',
      compactHover
        ? { className: 'wm-hover-quota-pools' }
        : { style: 'display: flex; flex-direction: column; gap: 0;' }
    );

    if (compactHover) {
      patchKeyedList(poolsListEl, buildQuotaPoolItems(null, 0, { isPending: true }), {
        keyFn: (item) => item.key,
        sigFn: quotaPoolRowSig,
        createRow: createPoolQuotaRow,
        updateRow: syncPoolQuotaRow,
      });
    }

    const legendActualTextEl = h('span', { text: t('quota.legendRemaining') });
    const legendSafetyTextEl = h('span', { text: t('quota.legendSafety') });
    const legendExternalTextEl = h('span', { text: t('quota.legendExternal') });
    const legendReservedTextEl = h('span', { text: t('quota.legendReserved') });
    const legendSafetyItemEl = h('span', { className: 'quota-legend-item', hidden: true }, [
      h('span', { className: 'quota-legend-line is-safety', 'aria-hidden': 'true' }),
      legendSafetyTextEl,
    ]);
    const legendExternalItemEl = h('span', { className: 'quota-legend-item', hidden: true }, [
      h('span', { className: 'quota-legend-line is-external', 'aria-hidden': 'true' }),
      legendExternalTextEl,
    ]);
    const legendReservedItemEl = h('span', { className: 'quota-legend-item', hidden: true }, [
      h('span', { className: 'quota-legend-line is-reserved', 'aria-hidden': 'true' }),
      legendReservedTextEl,
    ]);
    const reserveLegendEl = h(
      'div',
      { className: 'quota-reserve-legend', hidden: true },
      [
        h('span', { className: 'quota-legend-item' }, [
          h('span', { className: 'quota-legend-line is-actual', 'aria-hidden': 'true' }),
          legendActualTextEl,
        ]),
        legendSafetyItemEl,
        legendExternalItemEl,
        legendReservedItemEl,
      ]
    );

    const quotaPanel = h('section', { className: 'panel quota-panel' }, [
      h('div', { className: 'panel-header' }, [
        h('span', { className: 'panel-title' }, [
          createSvgIcon('pulse', { size: 13 }),
          titleTextEl,
          rateHelpBtn,
        ]),
        tierBadge,
      ]),
      poolsListEl,
      reserveLegendEl,
      ratePopoverEl,
    ]);

    syncRatePopoverContent(null);

    function update({ data, minuteTick } = {}) {
      const settings = data?.settings || {};
      const displayMode = normalizeQuotaDisplayMode(settings.quotaDisplayMode);
      const visualStyle = normalizeQuotaVisualStyle(settings.quotaVisualStyle);
      const resetFormat = normalizeQuotaResetTimeFormat(settings.quotaResetTimeFormat);
      const paceMode = normalizeQuotaPaceMarker(settings.quotaPaceMarker);
      const showSafety = settings.safetyAuditMonitorEnabled === true;
      const showExternal = settings.detectExternalQuotaUsage === true;
      const showReserved = settings.experimentalQuotaReservation !== false;
      const activeCur = getActiveCurrencyInfo();
      const currencyKey = `${activeCur.mode}:${activeCur.code}:${activeCur.rate}`;

      patchText(titleTextEl, t('module.quotas'));
      patchText(
        legendActualTextEl,
        displayMode === 'used' ? t('quota.legendSelf') : t('quota.legendRemaining')
      );
      patchText(legendSafetyTextEl, t('quota.legendSafety'));
      patchText(legendExternalTextEl, t('quota.legendExternal'));
      patchText(legendReservedTextEl, t('quota.legendReserved'));
      syncRatePopoverContent(data);
      if (!data) {
        reserveLegendEl.hidden = true;
        if (compactHover) {
          patchKeyedList(poolsListEl, buildQuotaPoolItems(null, 0, { isPending: true }), {
            keyFn: (item) => item.key,
            sigFn: quotaPoolRowSig,
            createRow: createPoolQuotaRow,
            updateRow: syncPoolQuotaRow,
          });
        }
        return;
      }

      const quotas = data.quotas || {};
      const poolsArr = Array.isArray(quotas.pools) ? quotas.pools : [];
      const anySafety =
        showSafety &&
        poolsArr.some(
          (p) => Number(p?.safetyReviewPct) >= 0.05 || Number(p?.weeklySafetyReviewPct) >= 0.05
        );
      const anyExternal =
        showExternal &&
        poolsArr.some(
          (p) =>
            Number(p?.externalUsedPct ?? p?.rateEstimate?.externalUsage?.used5hPct) >= 0.05 ||
            Number(p?.weeklyExternalUsedPct ?? p?.rateEstimate?.externalUsage?.usedWeeklyPct) >= 0.05
        );
      legendSafetyItemEl.hidden = !anySafety;
      legendExternalItemEl.hidden = !anyExternal;
      legendReservedItemEl.hidden = !showReserved;
      reserveLegendEl.hidden =
        visualStyle === 'ring' || (!showReserved && !anySafety && !anyExternal);

      const effTick = Number.isFinite(minuteTick) ? minuteTick : Math.floor(Date.now() / 30000);
      patchText(tierBadge, formatAccountTierBadge(data.account));
      patchKeyedList(
        poolsListEl,
        buildQuotaPoolItems(quotas, effTick, {
          showReserved,
          showSafety,
          showExternal,
          displayMode,
          visualStyle,
          resetFormat,
          paceMode,
          currencyKey,
        }),
        {
          keyFn: (item) => item.key,
          sigFn: quotaPoolRowSig,
          createRow: createPoolQuotaRow,
          updateRow: syncPoolQuotaRow,
        }
      );
    }

    return {
      el: quotaPanel,
      refs: { update, poolsListEl, rateHelpBtn, ratePopoverEl },
    };
  },
});
