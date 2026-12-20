/**
 * @fileoverview Shared Decoupled Capsule Bar Primitives & Widget (`CapsuleBarWidget.js`).
 * Powers both the live host window capsule (`WindowOverlayShell.js`) and the
 * real-UI structure preview (`SettingsStructureTab.js`), ensuring 100% DOM/CSS parity.
 */

import { isModernUiActiveForElement } from '../../core/appearance.js';
import { defineComponent } from '../../core/component.js';
import { h, patchAttr, patchClasses, patchStyleVar, patchText } from '../../core/domPatch.js';
import { getEffectiveLocale, t } from '../../i18n/index.js';
import { createSvgIcon, SVG_NS } from '../../icons/SvgIcon.js';
import { resolveCapsuleMetricPresentation } from '../../registries/metricRegistry.js';
import {
  normalizeClientComposerBottomAlign,
  normalizeClientComposerBottomStyle,
  normalizeClientTopbarSlots,
  normalizeClientWindowMountMode,
  resolveOverlayCtxInspectorAgentId,
  resolveScopedConversation,
} from '../../store/telemetryStore.js';
import { buildFallbackRunningConversations } from './LiveActivityWidget.js';

export const RING_RADIUS = 5.2;
export const RING_CIRCUMFERENCE = +(2 * Math.PI * RING_RADIUS).toFixed(2);

export const QUOTA_CAPSULE_SLOT_KEYS = new Set([
  'quota_auto',
  'current_model_quota',
  'gemini_5h',
  'gemini_weekly',
  'argon_weekly',
  'claude_5h',
  'claude_weekly',
]);

/**
 * 在「输入框下方挂载」模式下隐藏胶囊内配额用量槽位，避免与上方 AI 额度条重复展示。
 */
export function filterCapsuleSlotsForMountMode(slotKeys, mountMode) {
  const safe = Array.isArray(slotKeys) ? slotKeys : [];
  if (mountMode !== 'composer-bottom') return safe;
  const filtered = safe.filter((key) => !QUOTA_CAPSULE_SLOT_KEYS.has(key));
  return filtered.length > 0 ? filtered : safe;
}

const ODOMETER_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const capsuleOdometerState = new WeakMap();

/**
 * 将胶囊指标文本拆分为「按数位对齐的数字滚轮 + 静态字符片段」：
 * - 整数部分从右向左按位次键控（个位 `i:0`、十位 `i:1`...），小数部分从左向右键控（`f:0`...）；
 * - 位数增减时既有数位节点原地复用，仅发生变化的数字位执行 0.15s 老虎机垂直滚动，未变位与单位纹丝不动。
 *
 * @param {string} rawText
 * @returns {Array<{ key: string, kind: 'digit' | 'static', digit?: number, text?: string }>}
 */
export function tokenizeCapsuleOdometerText(rawText) {
  const str = String(rawText ?? '');
  if (!str) return [];
  const parts = str.split(/(\d+(?:\.\d+)?)/g);
  const tokens = [];
  let numIdx = 0;
  let staticIdx = 0;

  for (let p = 0; p < parts.length; p += 1) {
    const seg = parts[p];
    if (!seg) continue;
    if (/^\d+(?:\.\d+)?$/.test(seg)) {
      const dotPos = seg.indexOf('.');
      const intPart = dotPos >= 0 ? seg.slice(0, dotPos) : seg;
      const fracPart = dotPos >= 0 ? seg.slice(dotPos + 1) : '';
      const intLen = intPart.length;
      for (let i = 0; i < intLen; i += 1) {
        const place = intLen - 1 - i;
        tokens.push({
          key: `n:${numIdx}:i:${place}`,
          kind: 'digit',
          digit: Number(intPart[i]),
        });
      }
      if (dotPos >= 0) {
        tokens.push({ key: `n:${numIdx}:dot`, kind: 'static', text: '.' });
        for (let j = 0; j < fracPart.length; j += 1) {
          tokens.push({
            key: `n:${numIdx}:f:${j}`,
            kind: 'digit',
            digit: Number(fracPart[j]),
          });
        }
      }
      numIdx += 1;
    } else {
      tokens.push({ key: `s:${staticIdx}`, kind: 'static', text: seg });
      staticIdx += 1;
    }
  }
  return tokens;
}

function createOdometerDigitReel(initialDigit) {
  const cells = ODOMETER_DIGITS.map((d) => h('span', { className: 'wm-od-cell', text: d }));
  const trackEl = h('span', { className: 'wm-od-track' }, cells);
  patchStyleVar(trackEl, '--od-val', String(initialDigit));
  const digitEl = h('span', { className: 'wm-od-digit', 'aria-hidden': 'true' }, [trackEl]);
  return { el: digitEl, trackEl, kind: 'digit', digit: initialDigit };
}

/**
 * 在实验性新 UI (`[data-modern-ui="true"]`) 下将胶囊数字渲染为 0.15s 老虎机垂直滚轮；
 * 经典 UI 或无数字占位文本（如 `-- t/s`）严格退回原生纯文本 `patchText`，零多余 DOM 与动画。
 */
export function patchCapsuleOdometerText(
  el,
  nextValue,
  { resetKey = '', modernUi = undefined } = {}
) {
  if (!el) return false;
  const nextStr = String(nextValue ?? '');
  const isModern = typeof modernUi === 'boolean' ? modernUi : isModernUiActiveForElement(el);
  const prev = capsuleOdometerState.get(el);

  if (!isModern || !/\d/.test(nextStr)) {
    if (prev?.active) {
      el.textContent = '';
      while (el.firstChild) el.removeChild(el.firstChild);
      patchAttr(el, 'data-od-active', null);
      patchAttr(el, 'data-od-value', null);
      patchAttr(el, 'aria-label', null);
    }
    const changed = patchText(el, nextStr);
    capsuleOdometerState.set(el, { active: false, text: nextStr, resetKey, nodes: null });
    return changed;
  }

  if (prev?.active && prev.text === nextStr && prev.resetKey === resetKey) {
    return false;
  }

  let nodes;
  if (!prev?.active || prev.resetKey !== resetKey || !(prev.nodes instanceof Map)) {
    el.textContent = '';
    while (el.firstChild) el.removeChild(el.firstChild);
    nodes = new Map();
  } else {
    nodes = prev.nodes;
  }

  const tokens = tokenizeCapsuleOdometerText(nextStr);
  const nextKeys = new Set();
  const orderedEls = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    nextKeys.add(tok.key);
    let rec = nodes.get(tok.key);
    if (!rec || rec.kind !== tok.kind) {
      if (rec?.el?.parentNode === el) {
        el.removeChild(rec.el);
      }
      if (tok.kind === 'digit') {
        rec = createOdometerDigitReel(tok.digit);
      } else {
        rec = {
          el: h('span', { className: 'wm-od-static', 'aria-hidden': 'true', text: tok.text }),
          trackEl: null,
          kind: 'static',
          text: tok.text,
        };
      }
      nodes.set(tok.key, rec);
    } else if (tok.kind === 'digit') {
      if (rec.digit !== tok.digit) {
        patchStyleVar(rec.trackEl, '--od-val', String(tok.digit));
        rec.digit = tok.digit;
      }
    } else if (rec.text !== tok.text) {
      patchText(rec.el, tok.text);
      rec.text = tok.text;
    }
    orderedEls.push(rec.el);
  }

  for (const [oldKey, rec] of nodes.entries()) {
    if (!nextKeys.has(oldKey)) {
      if (rec.el?.parentNode === el) {
        el.removeChild(rec.el);
      }
      nodes.delete(oldKey);
    }
  }

  for (let i = 0; i < orderedEls.length; i += 1) {
    const targetNode = orderedEls[i];
    const currentNode = el.children[i] || null;
    if (currentNode !== targetNode) {
      el.insertBefore(targetNode, currentNode);
    }
  }

  patchAttr(el, 'data-od-active', '1');
  patchAttr(el, 'data-od-value', nextStr);
  patchAttr(el, 'aria-label', nextStr);
  capsuleOdometerState.set(el, { active: true, text: nextStr, resetKey, nodes });
  return true;
}

function isValidTtftSec(val) {
  return val != null && Number.isFinite(Number(val)) && Number(val) >= 0;
}

function isValidTpsVal(val) {
  return val != null && Number.isFinite(Number(val)) && Number(val) > 0;
}

function findFallbackRecentStepTps(steps) {
  if (!Array.isArray(steps) || steps.length === 0) return null;
  const firstIdx = Number(steps[0]?.stepIndex ?? 0);
  const lastIdx = Number(steps[steps.length - 1]?.stepIndex ?? 0);
  if (firstIdx >= lastIdx) {
    for (let i = 0; i < steps.length; i += 1) {
      const candidate = steps[i]?.tokPerSec;
      if (isValidTpsVal(candidate)) return Number(candidate);
    }
    return null;
  }
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const candidate = steps[i]?.tokPerSec;
    if (isValidTpsVal(candidate)) return Number(candidate);
  }
  return null;
}

function findFallbackRecentStepTtft(steps) {
  if (!Array.isArray(steps) || steps.length === 0) return null;
  const firstIdx = Number(steps[0]?.stepIndex ?? 0);
  const lastIdx = Number(steps[steps.length - 1]?.stepIndex ?? 0);
  if (firstIdx >= lastIdx) {
    for (let i = 0; i < steps.length; i += 1) {
      const candidate = steps[i]?.ttftSec;
      if (isValidTtftSec(candidate)) return Number(candidate);
    }
    return null;
  }
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const candidate = steps[i]?.ttftSec;
    if (isValidTtftSec(candidate)) return Number(candidate);
  }
  return null;
}

/**
 * Compute shared context ring + 1..5 capsule slot metric payload from telemetry & scoped conversation.
 */
export function buildCapsuleSlotContext(
  data,
  { scopedConv = null, overviewConv = null, ctxAgent = null, aggregated = null } = {}
) {
  if (!data) return { hasTelemetry: false };
  const activeConv = data.activeConversation || {};
  const overviewActive = overviewConv || scopedConv || aggregated || activeConv;
  const capActive = scopedConv || aggregated || activeConv || {};
  const ctx = ctxAgent?.context || overviewActive.context || activeConv.context || {};
  const limitTokens = Number(ctx.compactionLimitTokens || ctx.limitTokens || 256000);
  const totalTokens = Number(ctx.totalTokens || 0);
  const usedPct =
    limitTokens > 0 ? Math.min(100, +((totalTokens / limitTokens) * 100).toFixed(1)) : 0;
  const dashOffset = +(
    RING_CIRCUMFERENCE *
    (1 - Math.max(0, Math.min(100, usedPct)) / 100)
  ).toFixed(2);

  const isRunning = Boolean(aggregated?.isRunning || activeConv.isRunning);
  const convId = String(capActive.cascadeId || activeConv.cascadeId || '')
    .trim()
    .toLowerCase();
  const scopeId = String(scopedConv?.agentId || aggregated?.agentId || 'main');
  const conversationKey = convId ? `${convId}::${scopeId}` : '';
  const stepCount = Math.max(0, Number(capActive.stepCount ?? activeConv.stepCount ?? 0));

  const rawTtft =
    scopedConv?.latestTtftSec ?? aggregated?.latestTtftSec ?? activeConv.latestTtftSec ?? null;
  const fallbackTtft = isValidTtftSec(rawTtft)
    ? Number(rawTtft)
    : scopedConv?.lastKnownTtftSec ??
      findFallbackRecentStepTtft(scopedConv?.recentSteps) ??
      aggregated?.lastKnownTtftSec ??
      activeConv.lastKnownTtftSec ??
      findFallbackRecentStepTtft(activeConv.recentSteps);
  const resolvedTtft = isValidTtftSec(fallbackTtft) ? Number(fallbackTtft) : null;

  const capInTok = Math.max(0, Number(capActive.inputTokens || 0));
  const capCacheTok = Math.max(0, Number(capActive.cacheReadTokens || 0));
  const capOutTok = Math.max(0, Number(capActive.outputTokens || 0));
  const sessionTokens =
    stepCount > 0 ||
    capActive.totalTokens != null ||
    capInTok + capCacheTok + capOutTok > 0
      ? Math.max(0, Number(capActive.totalTokens ?? capInTok + capCacheTok + capOutTok))
      : null;

  const rawTps =
    scopedConv?.latestTokPerSec ?? aggregated?.latestTokPerSec ?? activeConv.latestTokPerSec ?? null;
  const fallbackTps = isValidTpsVal(rawTps)
    ? Number(rawTps)
    : scopedConv?.lastKnownTokPerSec ??
      findFallbackRecentStepTps(scopedConv?.recentSteps) ??
      aggregated?.lastKnownTokPerSec ??
      activeConv.lastKnownTokPerSec ??
      findFallbackRecentStepTps(activeConv.recentSteps);
  const resolvedTps = isValidTpsVal(fallbackTps) ? Number(fallbackTps) : null;

  const rawStreamTps =
    scopedConv?.latestStreamingTokPerSec ??
    aggregated?.latestStreamingTokPerSec ??
    activeConv.latestStreamingTokPerSec ??
    null;
  const fallbackStreamTps = isValidTpsVal(rawStreamTps)
    ? Number(rawStreamTps)
    : scopedConv?.lastKnownStreamingTokPerSec ??
      activeConv.lastKnownStreamingTokPerSec ??
      null;
  const resolvedStreamTps = isValidTpsVal(fallbackStreamTps) ? Number(fallbackStreamTps) : null;

  return {
    hasTelemetry: true,
    conversationKey,
    stepCount,
    usedPct,
    dashOffset,
    isRunning,
    tps: resolvedTps,
    streamTps: resolvedStreamTps,
    avgTps: scopedConv?.avgTokPerSec ?? aggregated?.avgTokPerSec ?? activeConv.avgTokPerSec ?? null,
    ttft: resolvedTtft,
    stepCost:
      scopedConv?.latestStepCostUsd ??
      aggregated?.latestStepCostUsd ??
      activeConv.latestStepCostUsd ??
      null,
    sessionCost:
      scopedConv?.sessionCostUsd ?? aggregated?.sessionCostUsd ?? activeConv.sessionCostUsd ?? null,
    cacheHitPct:
      Number(capActive.stepCount || 0) > 0
        ? capActive.sessionCacheHitPct ?? capActive.latestCacheHitPct ?? null
        : null,
    latestPromptTokens: capActive.latestPromptTokens ?? null,
    sessionTokens,
    activeModel:
      capActive.activeModelLabel ||
      activeConv.activeModelLabel ||
      activeConv.promptCache?.modelLabel ||
      capActive.recentSteps?.[0]?.modelLabel ||
      activeConv.recentSteps?.[0]?.modelLabel ||
      '',
    activeModelFamily:
      activeConv.promptCache?.modelFamily ||
      capActive.recentSteps?.[0]?.family ||
      activeConv.recentSteps?.[0]?.family ||
      '',
    quotas: data.quotas,
    promptCache: activeConv.promptCache || null,
    settings: data.settings || null,
  };
}

/**
 * Compute multi-session button state & normalized running conversation list.
 */
export function resolveMultiSessionCapsuleState(
  data,
  { agents = [], aggregated = null, latestTokPerSec = undefined, contextUsedPct = undefined } = {}
) {
  const rawRunningList = buildFallbackRunningConversations(data, {
    agents,
    aggregated,
    latestTokPerSec,
    contextUsedPct,
  });
  const runningCount = rawRunningList.length;
  const runningSubCount = rawRunningList.reduce(
    (acc, item) => acc + Number(item.runningSubagentCount || 0),
    0
  );
  const runningSwarmCount = rawRunningList.reduce(
    (acc, item) => acc + Number(item.runningSwarmCount || 0),
    0
  );
  const isPureSwarmSubs = runningSubCount > 0 && runningSwarmCount === runningSubCount;
  const isRealUserWait = (act) => {
    if (!act) return false;
    if (act.waitingApproval || act.actionKey === 'ask_user') return true;
    if (act.phase !== 'waiting') return false;
    return (
      act.actionKey !== 'waiting_subagent' &&
      act.actionKey !== 'waiting_swarm' &&
      act.actionKey !== 'swarm_wait'
    );
  };
  const hasWaiting = rawRunningList.some(
    (item) =>
      isRealUserWait(item.mainActivity) ||
      (Array.isArray(item.subagents) &&
        item.subagents.some((sub) => sub?.isRunning && isRealUserWait(sub?.liveActivity)))
  );
  const multiBtnText =
    runningCount > 0
      ? runningSubCount > 0
        ? t(isPureSwarmSubs ? 'capsule.multiRunningWithSwarm' : 'capsule.multiRunningWithSubs', {
            count: runningCount,
            subs: runningSubCount,
          })
        : t('capsule.multiRunning', { count: runningCount })
      : t('capsule.multiZero');
  return {
    rawRunningList,
    runningCount,
    runningSubCount,
    runningSwarmCount,
    hasWaiting,
    multiBtnText,
  };
}

/**
 * Create a single reusable capsule metric slot node (`0..4`) with an optional SVG context ring.
 */
export function createCapsuleSlotNode(slotIndex, initialMetric) {
  const ringSvg = document.createElementNS(SVG_NS, 'svg');
  ringSvg.setAttribute('viewBox', '0 0 14 14');
  ringSvg.setAttribute('class', 'wm-ring-svg');
  ringSvg.setAttribute('aria-hidden', 'true');

  const ringTrack = document.createElementNS(SVG_NS, 'circle');
  ringTrack.setAttribute('cx', '7');
  ringTrack.setAttribute('cy', '7');
  ringTrack.setAttribute('r', String(RING_RADIUS));
  ringTrack.setAttribute('class', 'wm-ring-track');

  const ringFill = document.createElementNS(SVG_NS, 'circle');
  ringFill.setAttribute('cx', '7');
  ringFill.setAttribute('cy', '7');
  ringFill.setAttribute('r', String(RING_RADIUS));
  ringFill.setAttribute('class', 'wm-ring-fill');
  ringFill.setAttribute('stroke-dasharray', String(RING_CIRCUMFERENCE));
  ringFill.setAttribute('stroke-dashoffset', String(RING_CIRCUMFERENCE));

  ringSvg.appendChild(ringTrack);
  ringSvg.appendChild(ringFill);

  const isNone = initialMetric === 'none';
  const isCtx = initialMetric === 'context';
  const prefixSpan = h('span', { className: 'wm-slot-prefix' });
  const textSpan = h('span', {
    className: isCtx ? 'wm-slot-text wm-ctx-pct' : 'wm-slot-text',
    text: isNone
      ? ''
      : isCtx
        ? '--%'
        : initialMetric === 'tps'
          ? '-- t/s'
          : initialMetric === 'ttft'
            ? '--s'
            : '--%',
  });
  const el = h(
    'span',
    {
      className: isNone
        ? 'wm-cap-slot'
        : isCtx
          ? 'wm-cap-slot wm-ctx-seg'
          : initialMetric === 'tps'
            ? 'wm-cap-slot wm-seg-speed'
            : initialMetric === 'ttft'
              ? 'wm-cap-slot wm-seg-metric'
              : 'wm-cap-slot wm-seg-quota',
      hidden: isNone,
      'data-slot-idx': String(slotIndex),
      'data-metric': initialMetric,
      'data-vis-rank': isNone ? '' : String(slotIndex + 1),
    },
    isCtx ? [ringSvg, textSpan] : [textSpan]
  );

  return {
    el,
    ringSvg,
    ringFill,
    prefixSpan,
    textSpan,
    ringMounted: isCtx,
    prefixMounted: false,
    heldTtft: null,
  };
}

/**
 * Patch 5 pre-allocated capsule slots and 4 separators in-place via `metricRegistry`.
 */
export function syncCapsuleSlotNodes(capsuleSlots, capsuleSeps, slotKeys, slotCtx) {
  let visRank = 0;
  const visRanks = [0, 0, 0, 0, 0];
  for (let i = 0; i < capsuleSlots.length; i += 1) {
    const slot = capsuleSlots[i];
    const metricKey = i < slotKeys.length ? slotKeys[i] : 'none';
    if (!slotCtx?.hasTelemetry || metricKey !== 'ttft') {
      slot.heldTtft = null;
    }
    let pres = resolveCapsuleMetricPresentation(metricKey, slotCtx, RING_CIRCUMFERENCE);
    if (metricKey === 'ttft' && slotCtx?.hasTelemetry) {
      const convKey = String(slotCtx.conversationKey || '');
      if (isValidTtftSec(slotCtx.ttft)) {
        slot.heldTtft = convKey ? { conversationKey: convKey, pres } : null;
      } else if (
        convKey &&
        slot.heldTtft &&
        slot.heldTtft.conversationKey === convKey &&
        (slotCtx.isRunning || Number(slotCtx.stepCount) > 0)
      ) {
        pres = { ...slot.heldTtft.pres, running: Boolean(slotCtx.isRunning) };
      } else {
        slot.heldTtft = null;
      }
    }
    if (pres.hidden) {
      patchAttr(slot.el, 'hidden', true);
      patchAttr(slot.el, 'data-metric', 'none');
      patchAttr(slot.el, 'data-vis-rank', '');
      continue;
    }
    visRank += 1;
    visRanks[i] = visRank;
    patchAttr(slot.el, 'hidden', false);
    patchAttr(slot.el, 'data-metric', pres.metric);
    patchAttr(slot.el, 'data-vis-rank', String(visRank));

    if (pres.showRing && !slot.ringMounted) {
      slot.el.insertBefore(slot.ringSvg, slot.el.firstChild || slot.textSpan);
      slot.ringMounted = true;
    } else if (!pres.showRing && slot.ringMounted) {
      slot.ringSvg.remove();
      slot.ringMounted = false;
    }

    const prefixText = String(pres.prefix || '');
    if (prefixText) {
      patchText(slot.prefixSpan, prefixText);
      if (!slot.prefixMounted) {
        slot.el.insertBefore(slot.prefixSpan, slot.textSpan);
        slot.prefixMounted = true;
      }
    } else if (slot.prefixMounted) {
      slot.prefixSpan.remove();
      slot.prefixMounted = false;
    }

    const toneCls =
      pres.toneClass || (pres.danger ? 'tone-danger' : pres.warn ? 'tone-warn' : '');
    const fullSegClass = `${pres.segClass}${pres.running ? ' state-running' : ''}${toneCls ? ` ${toneCls}` : ''}`;
    patchAttr(slot.el, 'class', fullSegClass);
    const fullTextClass = `${pres.textClass}${toneCls ? ` ${toneCls}` : ''}`;
    patchAttr(slot.textSpan, 'class', fullTextClass);
    patchCapsuleOdometerText(slot.textSpan, pres.text, { resetKey: pres.metric });

    if (pres.showRing) {
      slot.ringFill.setAttribute('stroke-dashoffset', String(pres.dashOffset));
      patchClasses(slot.ringFill, {
        'is-quota': pres.ringKind === 'quota',
        'is-empty': pres.ringEmpty === true,
        'tone-warn': pres.warn,
        'tone-danger': pres.danger,
      });
    }
  }

  for (let s = 0; s < capsuleSeps.length; s += 1) {
    const sepEl = capsuleSeps[s];
    const nextRank = visRanks[s + 1] || 0;
    const showSep = nextRank >= 2;
    patchAttr(sepEl, 'hidden', !showSep);
    patchAttr(sepEl, 'data-sep-for-rank', showSep ? String(nextRank) : '');
  }
}

function getCbMetricLabel(metricKey, isEn, style) {
  if (style === 'cli') {
    switch (metricKey) {
      case 'tps':
        return 'spd';
      case 'avg_tps':
        return 'avg';
      case 'ttft':
        return 'ttft';
      case 'context':
        return 'ctx';
      case 'cache_hit':
        return 'hit';
      case 'cost':
        return 'step';
      case 'session_cost':
        return 'cost';
      case 'session_tokens':
        return 'tok';
      case 'current_model_quota':
        return 'mod';
      default:
        return metricKey;
    }
  }
  if (style === 'stacked') {
    switch (metricKey) {
      case 'tps':
        return 'SPEED';
      case 'avg_tps':
        return 'AVG SPD';
      case 'ttft':
        return 'TTFT';
      case 'context':
        return 'CONTEXT';
      case 'cache_hit':
        return 'CACHE';
      case 'cost':
        return 'STEP';
      case 'session_cost':
        return 'COST';
      case 'session_tokens':
        return 'TOKENS';
      case 'current_model_quota':
        return 'MODEL';
      default:
        return String(metricKey || '').toUpperCase();
    }
  }
  if (style === 'segmented') {
    switch (metricKey) {
      case 'ttft':
        return isEn ? 'TTFT' : '延迟';
      case 'cache_hit':
        return isEn ? 'Hit' : '命中';
      case 'context':
        return isEn ? 'CTX' : '上下文';
      case 'avg_tps':
        return isEn ? 'Avg' : '均速';
      case 'cost':
        return isEn ? 'Step' : '本步';
      case 'session_cost':
        return isEn ? 'Cost' : '费用';
      case 'session_tokens':
        return isEn ? 'Tok' : '总量';
      case 'current_model_quota':
        return isEn ? 'Model' : '当前';
      default:
        return '';
    }
  }
  switch (metricKey) {
    case 'ttft':
      return style === 'split-anchor' ? (isEn ? 'TTFT' : '首字') : 'TTFT';
    case 'context':
      return isEn ? 'CTX' : '上下文';
    case 'cache_hit':
      return isEn ? 'Cache' : '缓存';
    case 'avg_tps':
      return isEn ? 'Avg' : '均速';
    case 'cost':
      return isEn ? 'Step' : '本步';
    case 'session_cost':
      return isEn ? 'Cost' : '费用';
    case 'session_tokens':
      return isEn ? 'Tok' : '总量';
    case 'current_model_quota':
      return isEn ? 'Model' : '当前';
    default:
      return '';
  }
}

function resolveCbToneClass(metricKey, pres, val) {
  if (pres?.danger) return 'tone-danger';
  if (pres?.warn) return 'tone-warn';
  if (pres?.toneClass) return pres.toneClass;
  if (metricKey === 'context' && Number.isFinite(val)) {
    if (val >= 90) return 'tone-danger';
    if (val >= 75) return 'tone-warn';
    return 'tone-good';
  }
  if (metricKey === 'cache_hit' && Number.isFinite(val)) {
    if (val >= 80) return 'tone-good';
    if (val >= 50) return 'tone-info';
  }
  if ((metricKey === 'tps' || metricKey === 'avg_tps') && Number.isFinite(val) && val > 0) {
    return val >= 60 ? 'tone-good' : 'tone-warn';
  }
  return '';
}

function createCbSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createSparklineSvgNode(points) {
  const w = 26;
  const hPx = 11;
  const svg = createCbSvgEl('svg', {
    width: w,
    height: hPx,
    viewBox: `0 0 ${w} ${hPx}`,
    class: 'wm-cb-spark',
    'aria-hidden': 'true',
  });
  const safePts = Array.isArray(points) && points.length >= 2 ? points : [50, 56, 52, 60, 58, 62];
  const min = Math.min(...safePts) - 6;
  const max = Math.max(...safePts) + 6;
  const span = max - min || 1;
  const coordStr = safePts
    .map((v, i) => {
      const x = (i / (safePts.length - 1)) * (w - 2) + 1;
      const y = hPx - 1.5 - ((v - min) / span) * (hPx - 3);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  svg.appendChild(
    createCbSvgEl('polyline', {
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.4',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      points: coordStr,
    })
  );
  return svg;
}

function createSemiArcSvgNode(pct) {
  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const r = 7;
  const len = Math.PI * r;
  const dash = (clamped / 100) * len;
  const svg = createCbSvgEl('svg', {
    width: 18,
    height: 11,
    viewBox: '0 0 18 11',
    class: 'wm-cb-arc',
    'aria-hidden': 'true',
  });
  svg.appendChild(
    createCbSvgEl('path', {
      d: 'M 2 9 A 7 7 0 0 1 16 9',
      fill: 'none',
      class: 'wm-cb-arc-track',
      'stroke-width': '2.2',
      'stroke-linecap': 'round',
    })
  );
  svg.appendChild(
    createCbSvgEl('path', {
      d: 'M 2 9 A 7 7 0 0 1 16 9',
      fill: 'none',
      class: 'wm-cb-arc-fill',
      stroke: 'currentColor',
      'stroke-width': '2.2',
      'stroke-linecap': 'round',
      'stroke-dasharray': `${dash.toFixed(1)} ${len.toFixed(1)}`,
    })
  );
  return svg;
}

function createPieSvgNode(pct) {
  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const svg = createCbSvgEl('svg', {
    width: 12,
    height: 12,
    viewBox: '0 0 12 12',
    class: 'wm-cb-pie',
    'aria-hidden': 'true',
  });
  if (clamped >= 99.5) {
    svg.appendChild(
      createCbSvgEl('circle', { cx: 6, cy: 6, r: 5.4, fill: 'currentColor' })
    );
    return svg;
  }
  svg.appendChild(
    createCbSvgEl('circle', { cx: 6, cy: 6, r: 5.4, class: 'wm-cb-pie-track' })
  );
  if (clamped > 0.5) {
    const r = 5.4;
    const rad = (clamped / 100) * 2 * Math.PI - Math.PI / 2;
    const x = 6 + r * Math.cos(rad);
    const y = 6 + r * Math.sin(rad);
    const large = clamped > 50 ? 1 : 0;
    svg.appendChild(
      createCbSvgEl('path', {
        d: `M 6 6 L 6 0.6 A 5.4 5.4 0 ${large} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`,
        fill: 'currentColor',
      })
    );
  }
  return svg;
}

function createClockMiniSvgNode() {
  const svg = createCbSvgEl('svg', {
    width: 11,
    height: 11,
    viewBox: '0 0 12 12',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.3',
    class: 'wm-cb-ico',
    'aria-hidden': 'true',
  });
  svg.appendChild(createCbSvgEl('circle', { cx: 6, cy: 6, r: 4.5 }));
  svg.appendChild(createCbSvgEl('path', { d: 'M6 3.5V6l1.7 1', 'stroke-linecap': 'round' }));
  return svg;
}

function createBoltMiniSvgNode() {
  const svg = createCbSvgEl('svg', {
    width: 11,
    height: 11,
    viewBox: '0 0 12 12',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.3',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: 'wm-cb-ico',
    'aria-hidden': 'true',
  });
  svg.appendChild(createCbSvgEl('path', { d: 'M6.8 1.5L3 6.6h3l-.8 3.9L9 5.4H6l.8-3.9z' }));
  return svg;
}

function createLinearBarNode(pct, widthClass) {
  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const fill = h('span', { className: 'wm-cb-fill' });
  fill.style.width = `${clamped.toFixed(1)}%`;
  return h('span', { className: `wm-cb-track ${widthClass || ''}` }, [fill]);
}

function resolveMetricNumericPct(metricKey, slotCtx) {
  if (!slotCtx?.hasTelemetry) return null;
  if (metricKey === 'context') return Number.isFinite(slotCtx.usedPct) ? slotCtx.usedPct : 0;
  if (metricKey === 'cache_hit') {
    return slotCtx.cacheHitPct != null && Number.isFinite(Number(slotCtx.cacheHitPct))
      ? Math.max(0, Math.min(100, Number(slotCtx.cacheHitPct)))
      : 0;
  }
  return null;
}

function buildComposerBottomItemEl(entry, style, isEn, ctxInfo) {
  const { metricKey, pres, pct, toneCls } = entry;
  const itemToneCls = toneCls ? ` ${toneCls}` : '';
  const lbl = getCbMetricLabel(metricKey, isEn, style);
  const valText = String(pres.text || '--');

  if (style === 'stacked') {
    const children = [
      h('span', { className: 'wm-cb-stack-lbl', text: lbl }),
      h('span', { className: 'wm-cb-stack-val', text: valText }),
    ];
    if (metricKey === 'context' && pct !== null) {
      children.push(createLinearBarNode(pct, 'is-stack'));
    }
    return h('span', {
      className: `wm-cb-item wm-cb-stack${itemToneCls}`,
      'data-metric': metricKey,
    }, children);
  }

  if (style === 'cli') {
    const cliValText = metricKey === 'tps' || metricKey === 'avg_tps'
      ? valText.replace(/\s*t\/s$/, '/s')
      : valText;
    const children = [h('span', { className: 'wm-cb-lbl is-cli', text: lbl })];
    if (metricKey === 'context' && pct !== null) {
      const blocks = 8;
      const onCount = Math.round((pct / 100) * blocks);
      const barTxt = `${'█'.repeat(onCount)}${'░'.repeat(blocks - onCount)}`;
      children.push(h('span', { className: 'wm-cb-cli-bar', text: barTxt }));
    }
    children.push(h('span', { className: 'wm-cb-val', text: cliValText }));
    return h('span', {
      className: `wm-cb-item wm-cb-cli${itemToneCls}`,
      'data-metric': metricKey,
    }, children);
  }

  if (style === 'underline') {
    if ((metricKey === 'context' || metricKey === 'cache_hit') && pct !== null) {
      const topRow = h('span', { className: 'wm-cb-ul-row' }, [
        h('span', { className: 'wm-cb-lbl', text: lbl }),
        h('span', { className: 'wm-cb-val', text: valText }),
      ]);
      const fill = h('span', { className: 'wm-cb-ul-fill' });
      fill.style.width = `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`;
      const track = h('span', { className: 'wm-cb-ul-track' }, [fill]);
      return h('span', {
        className: `wm-cb-item wm-cb-ul-wrap${itemToneCls}`,
        'data-metric': metricKey,
      }, [topRow, track]);
    }
    return h('span', {
      className: `wm-cb-item${itemToneCls}`,
      'data-metric': metricKey,
    }, [
      ...(lbl ? [h('span', { className: 'wm-cb-lbl', text: lbl })] : []),
      h('span', { className: 'wm-cb-val', text: valText }),
    ]);
  }

  if (style === 'segmented') {
    if (metricKey === 'tps' || metricKey === 'avg_tps') {
      const numVal = Number(metricKey === 'tps' ? ctxInfo.tps : ctxInfo.avgTps);
      const barsOn = !Number.isFinite(numVal) || numVal <= 0 ? 1 : numVal >= 95 ? 3 : numVal >= 40 ? 2 : 1;
      const sigBars = [5, 7.5, 10].map((pxH, idx) => {
        const b = h('span', {
          className: `wm-cb-sig-bar${idx < barsOn ? ' is-on' : ''}`,
        });
        b.style.height = `${pxH}px`;
        return b;
      });
      return h('span', {
        className: `wm-cb-item${itemToneCls}`,
        'data-metric': metricKey,
      }, [
        h('span', { className: 'wm-cb-sig' }, sigBars),
        h('span', { className: 'wm-cb-val', text: valText }),
      ]);
    }
    if (metricKey === 'context' && pct !== null) {
      const segTotal = 10;
      const filled = Math.round((pct / 100) * segTotal);
      const segs = [];
      for (let i = 0; i < segTotal; i += 1) {
        const isOn = i < filled;
        const isHot = isOn && i >= 8 && pct >= 85;
        segs.push(
          h('span', {
            className: `wm-cb-seg${isOn ? ' is-on' : ''}${isHot ? ' is-hot' : ''}`,
          })
        );
      }
      return h('span', {
        className: `wm-cb-item${itemToneCls}`,
        'data-metric': metricKey,
      }, [
        h('span', { className: 'wm-cb-segs' }, segs),
        h('span', { className: 'wm-cb-val', text: valText }),
      ]);
    }
    return h('span', {
      className: `wm-cb-item${itemToneCls}`,
      'data-metric': metricKey,
    }, [
      ...(lbl ? [h('span', { className: 'wm-cb-lbl', text: lbl })] : []),
      h('span', { className: 'wm-cb-val', text: valText }),
    ]);
  }

  if (style === 'spark-arc') {
    if (metricKey === 'tps' || metricKey === 'avg_tps') {
      return h('span', {
        className: `wm-cb-item${itemToneCls}`,
        'data-metric': metricKey,
      }, [createSparklineSvgNode(ctxInfo.spark), h('span', { className: 'wm-cb-val', text: valText })]);
    }
    if (metricKey === 'ttft') {
      return h('span', {
        className: `wm-cb-item${itemToneCls}`,
        'data-metric': metricKey,
      }, [createClockMiniSvgNode(), h('span', { className: 'wm-cb-val', text: valText })]);
    }
    if (metricKey === 'context' && pct !== null) {
      return h('span', {
        className: `wm-cb-item${itemToneCls}`,
        'data-metric': metricKey,
      }, [createSemiArcSvgNode(pct), h('span', { className: 'wm-cb-val', text: valText })]);
    }
    if (metricKey === 'cache_hit') {
      return h('span', {
        className: `wm-cb-item${itemToneCls}`,
        'data-metric': metricKey,
      }, [createBoltMiniSvgNode(), h('span', { className: 'wm-cb-val', text: valText })]);
    }
  }

  if (style === 'dot-pie') {
    if (metricKey === 'tps' || metricKey === 'avg_tps') {
      return h('span', {
        className: `wm-cb-item${itemToneCls}`,
        'data-metric': metricKey,
      }, [
        h('span', { className: `wm-cb-pulse-dot${ctxInfo.isRunning ? ' is-running' : ''}` }),
        h('span', { className: 'wm-cb-val', text: valText }),
      ]);
    }
    if (metricKey === 'context' && pct !== null) {
      const totalDots = 8;
      const litDots = Math.round((pct / 100) * totalDots);
      const dots = [];
      for (let i = 0; i < totalDots; i += 1) {
        const isOn = i < litDots;
        const isHot = isOn && i >= 6 && pct >= 85;
        dots.push(
          h('span', {
            className: `wm-cb-dot${isOn ? ' is-on' : ''}${isHot ? ' is-hot' : ''}`,
          })
        );
      }
      return h('span', {
        className: `wm-cb-item${itemToneCls}`,
        'data-metric': metricKey,
      }, [
        h('span', { className: 'wm-cb-dots' }, dots),
        h('span', { className: 'wm-cb-val', text: valText }),
      ]);
    }
    if (metricKey === 'cache_hit' && pct !== null) {
      return h('span', {
        className: `wm-cb-item${itemToneCls}`,
        'data-metric': metricKey,
      }, [createPieSvgNode(pct), h('span', { className: 'wm-cb-val', text: valText })]);
    }
  }

  if (style === 'split-anchor') {
    const children = [];
    if ((metricKey === 'tps' || metricKey === 'avg_tps') && ctxInfo.markLeadDot) {
      children.push(
        h('span', { className: `wm-cb-pulse-dot${ctxInfo.isRunning ? ' is-running' : ''}` })
      );
    }
    if (lbl) children.push(h('span', { className: 'wm-cb-lbl', text: lbl }));
    if (metricKey === 'context' && pct !== null) {
      children.push(createLinearBarNode(pct, 'is-wide'));
    }
    children.push(h('span', { className: 'wm-cb-val', text: valText }));
    return h('span', {
      className: `wm-cb-item${itemToneCls}`,
      'data-metric': metricKey,
    }, children);
  }

  // 默认 dual-bar 及通用指标兜底
  const children = [];
  if (lbl) children.push(h('span', { className: 'wm-cb-lbl', text: lbl }));
  if ((metricKey === 'context' || metricKey === 'cache_hit') && pct !== null) {
    children.push(createLinearBarNode(pct, metricKey === 'context' ? 'is-ctx' : 'is-cache'));
  }
  children.push(h('span', { className: 'wm-cb-val', text: valText }));
  return h('span', {
    className: `wm-cb-item${itemToneCls}`,
    'data-metric': metricKey,
  }, children);
}

/**
 * 创建「输入框下方挂载」专属 8 样式无框监控条容器。
 */
export function createComposerBottomBarNode() {
  const el = h('span', {
    className: 'wm-cb-bar',
    'data-agy-zh-guard': '1',
    hidden: true,
  });
  return {
    el,
    sparkHistory: [],
    lastTpsSample: null,
    heldTtft: null,
    lastConversationKey: '',
    lastSig: '',
  };
}

/**
 * 将最新遥测槽位以选定的 8 套无框样式之一原地同步到 `composerBottomBar`（零背景、零分割线）。
 */
export function syncComposerBottomBarNode(
  cbNode,
  { slotKeys = [], slotCtx = { hasTelemetry: false }, style = 'dual-bar', align = 'center', locale } = {}
) {
  if (!cbNode?.el) return;
  const normStyle = normalizeClientComposerBottomStyle(style);
  const normAlign = normalizeClientComposerBottomAlign(align);
  const isEn = (locale || getEffectiveLocale()) === 'en-US';
  const convKey = String(slotCtx?.conversationKey || '');

  if (!slotCtx?.hasTelemetry || convKey !== cbNode.lastConversationKey) {
    cbNode.lastConversationKey = convKey;
    cbNode.sparkHistory = [];
    cbNode.lastTpsSample = null;
    cbNode.heldTtft = null;
  }

  const curTps = Number(slotCtx?.tps);
  if (slotCtx?.hasTelemetry && Number.isFinite(curTps) && curTps > 0) {
    const rounded = +curTps.toFixed(1);
    if (cbNode.lastTpsSample !== rounded || cbNode.sparkHistory.length === 0) {
      cbNode.lastTpsSample = rounded;
      cbNode.sparkHistory.push(rounded);
      if (cbNode.sparkHistory.length > 8) {
        cbNode.sparkHistory.splice(0, cbNode.sparkHistory.length - 8);
      }
    }
  }
  const sparkPoints =
    cbNode.sparkHistory.length >= 2
      ? cbNode.sparkHistory
      : Number.isFinite(curTps) && curTps > 0
        ? [curTps * 0.86, curTps * 0.94, curTps * 0.9, curTps * 1.03, curTps * 0.97, curTps]
        : [44, 52, 48, 56, 53, 58];

  const items = [];
  for (let i = 0; i < slotKeys.length; i += 1) {
    const metricKey = slotKeys[i];
    if (!metricKey || metricKey === 'none') continue;
    let pres = resolveCapsuleMetricPresentation(metricKey, slotCtx, RING_CIRCUMFERENCE);
    if (metricKey === 'ttft' && slotCtx?.hasTelemetry) {
      if (isValidTtftSec(slotCtx.ttft)) {
        cbNode.heldTtft = convKey ? { conversationKey: convKey, pres } : null;
      } else if (
        convKey &&
        cbNode.heldTtft &&
        cbNode.heldTtft.conversationKey === convKey &&
        (slotCtx.isRunning || Number(slotCtx.stepCount) > 0)
      ) {
        pres = { ...cbNode.heldTtft.pres, running: Boolean(slotCtx.isRunning) };
      } else {
        cbNode.heldTtft = null;
      }
    }
    if (pres.hidden) continue;
    const pct = resolveMetricNumericPct(metricKey, slotCtx);
    const rawNumeric =
      metricKey === 'context'
        ? slotCtx.usedPct
        : metricKey === 'cache_hit'
          ? slotCtx.cacheHitPct
          : metricKey === 'tps'
            ? slotCtx.tps
            : metricKey === 'avg_tps'
              ? slotCtx.avgTps
              : null;
    const toneCls = resolveCbToneClass(metricKey, pres, Number(rawNumeric));
    items.push({ metricKey, pres, pct, toneCls });
  }

  const sig = JSON.stringify({
    style: normStyle,
    align: normAlign,
    locale: isEn ? 'en' : 'zh',
    run: Boolean(slotCtx?.isRunning),
    spark: normStyle === 'spark-arc' ? sparkPoints : null,
    items: items.map((it) => [it.metricKey, it.pres.text, it.pct, it.toneCls]),
  });
  if (cbNode.lastSig === sig) return;
  cbNode.lastSig = sig;

  patchAttr(cbNode.el, 'data-style', normStyle);
  patchAttr(cbNode.el, 'data-align', normAlign);

  const ctxInfo = {
    tps: slotCtx?.tps,
    avgTps: slotCtx?.avgTps,
    isRunning: Boolean(slotCtx?.isRunning),
    spark: sparkPoints,
    markLeadDot: true,
  };

  cbNode.el.replaceChildren();
  if (normStyle === 'split-anchor' && items.length >= 2) {
    const leftSet = new Set(['tps', 'avg_tps', 'ttft', 'cost', 'session_cost']);
    let leftItems = items.filter((it) => leftSet.has(it.metricKey));
    let rightItems = items.filter((it) => !leftSet.has(it.metricKey));
    if (leftItems.length === 0 || rightItems.length === 0) {
      const mid = Math.ceil(items.length / 2);
      leftItems = items.slice(0, mid);
      rightItems = items.slice(mid);
    }
    let dotMarked = false;
    const leftGroup = h(
      'span',
      { className: 'wm-cb-split-left' },
      leftItems.map((it) => {
        const useDot = !dotMarked && (it.metricKey === 'tps' || it.metricKey === 'avg_tps');
        if (useDot) dotMarked = true;
        return buildComposerBottomItemEl(it, normStyle, isEn, { ...ctxInfo, markLeadDot: useDot });
      })
    );
    const rightGroup = h(
      'span',
      { className: 'wm-cb-split-right' },
      rightItems.map((it) =>
        buildComposerBottomItemEl(it, normStyle, isEn, { ...ctxInfo, markLeadDot: false })
      )
    );
    cbNode.el.appendChild(leftGroup);
    cbNode.el.appendChild(rightGroup);
    return;
  }

  for (const it of items) {
    cbNode.el.appendChild(buildComposerBottomItemEl(it, normStyle, isEn, ctxInfo));
  }
}

/**
 * Standalone Capsule Bar Preview Widget mounting the real `.wm-multi-btn` and `.wm-capsule-btn`
 * inside a contextual host bar (`dual` titlebar, `composer` toolbar, or `sidebar` disabled state).
 */
export const CapsuleBarWidget = defineComponent({
  name: 'CapsuleBarWidget',
  setup() {
    const multiDot = h('span', { className: 'wm-multi-dot' });
    const multiLabel = h('span', {
      className: 'wm-multi-label',
      text: t('capsule.multiZero'),
    });
    const multiBtn = h(
      'button',
      {
        type: 'button',
        className: 'wm-multi-btn',
        tabindex: '-1',
        'aria-hidden': 'true',
      },
      [multiDot, multiLabel]
    );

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

    const cbBarNode = createComposerBottomBarNode();

    const capsuleBtn = h(
      'button',
      {
        type: 'button',
        className: 'wm-capsule-btn',
        tabindex: '-1',
        'aria-hidden': 'true',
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
        cbBarNode.el,
      ]
    );

    const capsuleCluster = h('div', { className: 'preview-capsule-cluster' }, [
      multiBtn,
      capsuleBtn,
    ]);

    // Contextual host chrome affordances for Titlebar vs Composer vs Sidebar-only
    const titlebarLeftMock = h('div', { className: 'preview-host-left is-titlebar' }, [
      h('span', { className: 'preview-win-title', text: 'Antigravity' }),
    ]);
    const composerLeftMock = h(
      'div',
      { className: 'preview-host-left is-composer', hidden: true },
      [
        h('span', { className: 'preview-composer-chip' }, [
          h('span', { text: 'Carbon (High)' }),
          createSvgIcon('chevron-down', { size: 10 }),
        ]),
      ]
    );

    const composerSendMock = h(
      'span',
      { className: 'preview-composer-send', 'aria-hidden': 'true', hidden: true },
      [createSvgIcon('arrow-up', { size: 11 })]
    );

    const composerBottomTargetMock = h(
      'div',
      { className: 'preview-composer-bottom-target', hidden: true },
      [
        h('span', { className: 'preview-composer-bottom-line' }),
        h('span', { className: 'preview-composer-bottom-send', 'aria-hidden': 'true' }, [
          createSvgIcon('arrow-up', { size: 10 }),
        ]),
      ]
    );

    const hostBarEl = h(
      'div',
      { className: 'preview-capsule-bar', 'data-mount-mode': 'dual' },
      [titlebarLeftMock, composerLeftMock, composerBottomTargetMock, capsuleCluster, composerSendMock]
    );

    const sidebarHintEl = h('div', {
      className: 'preview-sidebar-note',
      hidden: true,
      text: t('settings.str.previewMountSidebarHint'),
    });

    const rootEl = h('div', { className: 'capsule-preview-widget' }, [hostBarEl, sidebarHintEl]);

    function update({ data } = {}) {
      const settings = data?.settings || {};
      const mountMode = normalizeClientWindowMountMode(
        settings.windowMountMode,
        settings.enableWindowOverlay
      );
      const showMulti = settings.showTopbarMultiSession !== false;
      const rawSlotKeys = normalizeClientTopbarSlots(settings.topbarCapsuleSlots);
      const slotKeys = filterCapsuleSlotsForMountMode(rawSlotKeys, mountMode);

      const isComposer = mountMode === 'composer';
      const isComposerBottom = mountMode === 'composer-bottom';
      const isSidebar = mountMode === 'sidebar';
      const cbStyle = normalizeClientComposerBottomStyle(settings.composerBottomStyle);
      const cbAlign = normalizeClientComposerBottomAlign(settings.composerBottomAlign);
      patchAttr(hostBarEl, 'data-mount-mode', mountMode);
      patchAttr(hostBarEl, 'data-cb-style', isComposerBottom ? cbStyle : null);
      patchAttr(hostBarEl, 'data-cb-align', isComposerBottom ? cbAlign : null);
      patchClasses(hostBarEl, {
        'is-composer': isComposer,
        'is-composer-bottom': isComposerBottom,
        'is-sidebar-only': isSidebar,
      });

      patchAttr(titlebarLeftMock, 'hidden', isComposer || isComposerBottom);
      patchAttr(composerLeftMock, 'hidden', !isComposer);
      patchAttr(composerSendMock, 'hidden', !isComposer);
      patchAttr(composerBottomTargetMock, 'hidden', !isComposerBottom);
      patchAttr(sidebarHintEl, 'hidden', !isSidebar);
      patchText(sidebarHintEl, t('settings.str.previewMountSidebarHint'));

      patchAttr(multiBtn, 'hidden', !showMulti || isComposer || isComposerBottom);
      patchAttr(cbBarNode.el, 'hidden', !isComposerBottom);

      if (!data) {
        patchClasses(multiBtn, { 'is-running': false, 'is-waiting': false });
        patchCapsuleOdometerText(multiLabel, t('capsule.multiZero'), { resetKey: 'multi' });
        syncCapsuleSlotNodes(capsuleSlots, capsuleSeps, slotKeys, { hasTelemetry: false });
        if (isComposerBottom) {
          syncComposerBottomBarNode(cbBarNode, {
            slotKeys,
            slotCtx: { hasTelemetry: false },
            style: cbStyle,
            align: cbAlign,
          });
        }
        return;
      }

      const { agents, scopedConv, ctxAgent, aggregated } = resolveScopedConversation(
        data,
        'all',
        resolveOverlayCtxInspectorAgentId(data, 'auto')
      );
      const slotCtx = buildCapsuleSlotContext(data, { scopedConv, ctxAgent, aggregated });
      const { runningCount, hasWaiting, multiBtnText } = resolveMultiSessionCapsuleState(data, {
        agents,
        aggregated,
        contextUsedPct: slotCtx.usedPct,
      });

      patchClasses(multiBtn, {
        'is-running': runningCount > 0 && !hasWaiting,
        'is-waiting': runningCount > 0 && hasWaiting,
      });
      patchCapsuleOdometerText(multiLabel, multiBtnText, { resetKey: 'multi' });

      patchClasses(capsuleBtn, { 'is-running': slotCtx.isRunning });
      syncCapsuleSlotNodes(capsuleSlots, capsuleSeps, slotKeys, slotCtx);
      if (isComposerBottom) {
        syncComposerBottomBarNode(cbBarNode, {
          slotKeys,
          slotCtx,
          style: cbStyle,
          align: cbAlign,
        });
      }
    }

    return {
      el: rootEl,
      refs: {
        update,
        multiBtn,
        capsuleBtn,
        capsuleSlots,
        capsuleSeps,
        hostBarEl,
      },
    };
  },
});
