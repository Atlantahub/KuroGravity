/**
 * @fileoverview 步骤搜索筛选、快捷诊断统计、耗时瀑布计算及单步诊断 Markdown 导出纯函数模块 (`stepInspector.js`)。
 * 保持零 DOM 耦合和单遍 O(N) 高性能，供 `StepsDetailView` 及单元测试直接复用。
 */

import { DEFAULT_PROMPT_CACHE_FAMILY_TTL_SEC } from '../../shared/settings-normalization.mjs';
import { classifyTtftTier } from '../../shared/telemetry-display-rules.mjs';
import {
  formatAnomalyKindLabel,
  formatCompactDateTime,
  formatMetric,
  formatMsCompact,
  formatPctNumber,
  formatSpeedMetric,
  formatTimingDetailSec,
  formatTokensPrecise,
  formatUsd,
  resolveModelDisplayInfo,
  speedReasonText,
} from './formatters.js';

export const STEP_LOW_CACHE_MIN_PROMPT_TOKENS = 2000;
export const STEP_LOW_CACHE_MAX_PCT = 50;
export const STEP_SLOW_TTFT_MIN_SEC = 30;
export const CACHE_MISS_MIN_PROMPT_TOKENS = 4096;
export const CACHE_MISS_MIN_UNCACHED_TOKENS = 2000;
export const CACHE_MISS_DILUTION_RATIO = 0.85;
export const CACHE_MISS_HEALTHY_PCT = 75;

/**
 * 同 `StepTableWidget` 保持一致的单步稳定选择键。
 *
 * @param {object|null|undefined} st
 * @param {string} [fallbackCascadeId='']
 * @returns {string}
 */
export function getStepSelectionKey(st, fallbackCascadeId = '') {
  if (!st || typeof st !== 'object') return '';
  const agentKey =
    st.agentCascadeId || st.agentId || st.cascadeId || fallbackCascadeId || 'conv';
  return `${agentKey}-${st.stepIndex}`;
}

export function isLowCacheStep(st) {
  if (!st || st.isCompactionStep) return false;
  const promptTok = Number(st.inputTokens || 0) + Number(st.cacheReadTokens || 0);
  if (promptTok < STEP_LOW_CACHE_MIN_PROMPT_TOKENS) return false;
  const pct =
    st.cacheHitPct != null && Number.isFinite(Number(st.cacheHitPct))
      ? Number(st.cacheHitPct)
      : promptTok > 0
        ? (Number(st.cacheReadTokens || 0) / promptTok) * 100
        : 0;
  return pct < STEP_LOW_CACHE_MAX_PCT;
}

export function isSlowTtftStep(st) {
  if (!st || st.isCompactionStep) return false;
  return classifyTtftTier(st.ttftSec) === 'danger';
}

function resolveStepModelIdentityKey(st) {
  if (!st || typeof st !== 'object') return '';
  return String(
    st.modelKey ||
      st.baseModelLabel ||
      st.modelUpstream ||
      st.responseModel ||
      st.modelLabel ||
      st.modelShort ||
      ''
  )
    .trim()
    .toLowerCase();
}

function resolveStepFamilyTtlSec(st, familyTtlSec = null) {
  const familyRaw = String(st?.family || '').trim();
  const normalizedFamily = /claude/i.test(familyRaw)
    ? 'Claude'
    : /gemini|carbon|neon|hydrogen|helium|argon/i.test(familyRaw)
      ? 'Gemini'
      : /gpt|openai|astra|sol/i.test(familyRaw)
        ? 'GPT'
        : 'Other';
  const customVal = Number(familyTtlSec?.[normalizedFamily] ?? familyTtlSec?.[familyRaw]);
  if (Number.isFinite(customVal) && customVal >= 30) return customVal;
  const defVal = Number(DEFAULT_PROMPT_CACHE_FAMILY_TTL_SEC?.[normalizedFamily] ?? 300);
  return Number.isFinite(defVal) && defVal >= 30 ? defVal : 300;
}

/**
 * 按会话代理内连续步骤分析 Prompt Cache 未命中原因（PR #174 诊断规则）：
 * - 自动过滤冷启动首步、低 Prompt (<4096 tok)、小新输入 (<2000 tok) 及纯稀释（cacheRead >= prevPrompt * 85%）；
 * - 严格按优先级归因：compaction > model_switch > ttl_expired > prefix_changed > upstream_miss；
 * - 保守量化丢失缓存 Token 与额外估算费用。
 *
 * @param {Array<object>} steps
 * @param {{ familyTtlSec?: Record<string, number>|null }} [opts]
 * @returns {Map<string, object>}
 */
export function annotateStepCacheMisses(steps, { familyTtlSec = null } = {}) {
  const result = new Map();
  if (!Array.isArray(steps) || steps.length < 2) return result;

  const byAgent = new Map();
  for (let i = 0; i < steps.length; i += 1) {
    const st = steps[i];
    if (!st || typeof st !== 'object') continue;
    const agentKey = String(st.agentCascadeId || st.agentId || st.cascadeId || 'main');
    let list = byAgent.get(agentKey);
    if (!list) {
      list = [];
      byAgent.set(agentKey, list);
    }
    list.push(st);
  }

  for (const agentSteps of byAgent.values()) {
    if (agentSteps.length < 2) continue;
    const sorted = [...agentSteps].sort((a, b) => {
      const ia = Number(a.stepIndex ?? 0);
      const ib = Number(b.stepIndex ?? 0);
      if (Number.isFinite(ia) && Number.isFinite(ib) && ia !== ib) return ia - ib;
      return Number(a.createdAtMs || 0) - Number(b.createdAtMs || 0);
    });

    let prev = null;
    let prevWasCompaction = false;

    for (let i = 0; i < sorted.length; i += 1) {
      const curr = sorted[i];
      if (curr.isCompactionStep) {
        prevWasCompaction = true;
        continue;
      }
      if (curr.isImageGenStep) {
        continue;
      }

      const inTok = Math.max(0, Number(curr.inputTokens || 0));
      const cacheTok = Math.max(0, Number(curr.cacheReadTokens || 0));
      const outTok = Math.max(0, Number(curr.outputTokens || 0));
      const promptTok = inTok + cacheTok;

      if (!prev) {
        prev = curr;
        prevWasCompaction = false;
        continue;
      }

      const prevIn = Math.max(0, Number(prev.inputTokens || 0));
      const prevCache = Math.max(0, Number(prev.cacheReadTokens || 0));
      const prevPromptTok = prevIn + prevCache;
      const cacheHitPct =
        curr.cacheHitPct != null && Number.isFinite(Number(curr.cacheHitPct))
          ? Number(curr.cacheHitPct)
          : promptTok > 0
            ? (cacheTok / promptTok) * 100
            : 0;

      const isPureDilution = prevPromptTok > 0 && cacheTok >= prevPromptTok * CACHE_MISS_DILUTION_RATIO;
      const isHealthy = cacheHitPct >= CACHE_MISS_HEALTHY_PCT;

      if (
        prevPromptTok >= CACHE_MISS_MIN_PROMPT_TOKENS &&
        promptTok >= CACHE_MISS_MIN_PROMPT_TOKENS &&
        inTok >= CACHE_MISS_MIN_UNCACHED_TOKENS &&
        !isPureDilution &&
        !isHealthy
      ) {
        const prevCtx = Math.max(0, Number(prev.contextTokens || prevPromptTok + Number(prev.outputTokens || 0)));
        const currCtx = Math.max(0, Number(curr.contextTokens || promptTok + outTok));
        const prevModelKey = resolveStepModelIdentityKey(prev);
        const currModelKey = resolveStepModelIdentityKey(curr);
        const prevMs = Number(prev.createdAtMs || 0);
        const currMs = Number(curr.createdAtMs || 0);
        const gapSec =
          prevMs > 0 && currMs > prevMs ? Math.round((currMs - prevMs) / 1000) : null;
        const ttlSec = resolveStepFamilyTtlSec(curr, familyTtlSec);

        let reason = 'upstream_miss';
        if (
          prevWasCompaction ||
          (prevCtx > 0 && currCtx > 0 && currCtx < prevCtx * 0.7 && cacheTok < prevPromptTok * 0.5)
        ) {
          reason = 'compaction';
        } else if (prevModelKey && currModelKey && prevModelKey !== currModelKey) {
          reason = 'model_switch';
        } else if (gapSec != null && gapSec >= ttlSec) {
          reason = 'ttl_expired';
        } else if (cacheTok > 0 && cacheTok < prevPromptTok * CACHE_MISS_DILUTION_RATIO) {
          reason = 'prefix_changed';
        } else {
          reason = 'upstream_miss';
        }

        const missedTokens = Math.max(0, Math.min(inTok, Math.round(prevPromptTok - cacheTok)));
        if (missedTokens >= 1000) {
          const stepCost = Math.max(0, Number(curr.costUsd || 0));
          let extraCostUsd = 0;
          if (stepCost > 0 && inTok > 0) {
            const weightedTotal = inTok + cacheTok * 0.12 + outTok * 4;
            const inputCostEst = stepCost * (inTok / Math.max(1, weightedTotal));
            extraCostUsd = +(inputCostEst * (missedTokens / inTok) * 0.85).toFixed(4);
          }
          const selKey = getStepSelectionKey(curr);
          if (selKey) {
            result.set(selKey, {
              reason,
              severity:
                missedTokens >= 32000 || reason === 'upstream_miss' ? 'danger' : 'warn',
              missedTokens,
              prevPromptTokens: prevPromptTok,
              cacheReadTokens: cacheTok,
              cacheHitPct: +cacheHitPct.toFixed(1),
              gapSec,
              ttlSec,
              extraCostUsd,
              prevModel: String(prev.baseModelLabel || prev.modelLabel || prev.modelShort || ''),
              currModel: String(curr.baseModelLabel || curr.modelLabel || curr.modelShort || ''),
            });
          }
        }
      }

      prev = curr;
      prevWasCompaction = false;
    }
  }

  return result;
}

export function isCacheMissStep(st, cacheMissMap) {
  if (!st || !(cacheMissMap instanceof Map) || cacheMissMap.size === 0) return false;
  return cacheMissMap.has(getStepSelectionKey(st));
}

/**
 * 按轮次聚合步骤列表，用于「按轮折叠」视图（PR #169）：
 * - 保持外层轮次与输入步骤一致的展示顺序（默认最新轮在前）；
 * - 每轮汇总步数、总耗时、上下文起止增量、加权缓存命中率、缓存异常数、总费用与子步骤数组。
 *
 * @param {Array<object>} steps
 * @param {{ useRootTurn?: boolean, cacheMissMap?: Map<string, object>|null, displaySettings?: object }} [opts]
 * @returns {Array<object>}
 */
export function buildTurnRollups(
  steps,
  { useRootTurn = false, cacheMissMap = null, displaySettings = {} } = {}
) {
  if (!Array.isArray(steps) || steps.length === 0) return [];
  const groups = [];
  const groupByKey = new Map();
  let untaggedSeq = 0;
  let lastUntaggedKey = '';

  for (let i = 0; i < steps.length; i += 1) {
    const st = steps[i];
    if (!st || typeof st !== 'object') continue;
    const rawTurnIdx = useRootTurn ? (st.rootTurnIndex ?? st.turnIndex) : st.turnIndex;
    let key;
    let turnNum = null;
    if (Number.isInteger(rawTurnIdx) && rawTurnIdx > 0) {
      turnNum = rawTurnIdx;
      key = useRootTurn ? `root:${rawTurnIdx}` : `${st.agentId || 'main'}:${rawTurnIdx}`;
      lastUntaggedKey = '';
    } else {
      if (!lastUntaggedKey) {
        untaggedSeq += 1;
        lastUntaggedKey = `untagged:${st.agentId || 'main'}:${untaggedSeq}`;
      }
      key = lastUntaggedKey;
    }

    let grp = groupByKey.get(key);
    if (!grp) {
      const promptRaw = String(
        (useRootTurn
          ? (st.rootTurnPromptClean ?? st.rootTurnPrompt ?? st.turnPromptClean ?? st.turnPrompt)
          : (st.turnPromptClean ?? st.turnPrompt)) || ''
      ).trim();
      grp = {
        turnKey: key,
        turnNum,
        promptText: promptRaw,
        hasMedia: Boolean(useRootTurn ? (st.rootTurnHasMedia ?? st.turnHasMedia) : st.turnHasMedia),
        mediaOnly: Boolean(
          useRootTurn ? (st.rootTurnMediaOnly ?? st.turnMediaOnly) : st.turnMediaOnly
        ),
        steps: [],
      };
      groupByKey.set(key, grp);
      groups.push(grp);
    } else if (!grp.promptText) {
      const promptRaw = String(
        (useRootTurn
          ? (st.rootTurnPromptClean ?? st.rootTurnPrompt ?? st.turnPromptClean ?? st.turnPrompt)
          : (st.turnPromptClean ?? st.turnPrompt)) || ''
      ).trim();
      if (promptRaw) grp.promptText = promptRaw;
    }
    grp.steps.push(st);
  }

  return groups.map((grp, idx) => {
    const chrono = [...grp.steps].sort((a, b) => {
      const ia = Number(a.stepIndex ?? 0);
      const ib = Number(b.stepIndex ?? 0);
      if (Number.isFinite(ia) && Number.isFinite(ib) && ia !== ib) return ia - ib;
      return Number(a.createdAtMs || 0) - Number(b.createdAtMs || 0);
    });
    let totalDurationSec = 0;
    let totalInput = 0;
    let totalCache = 0;
    let totalOutput = 0;
    let totalCostUsd = 0;
    let anomalyCount = 0;
    let compactionCount = 0;
    let cacheMissCount = 0;
    let createdAtMs = 0;
    const modelCounts = new Map();

    for (const st of chrono) {
      const dur = Number(st.totalDurationSec ?? st.streamDurationSec ?? st.durationSec ?? 0);
      if (Number.isFinite(dur) && dur > 0) totalDurationSec += dur;
      totalInput += Math.max(0, Number(st.inputTokens || 0));
      totalCache += Math.max(0, Number(st.cacheReadTokens || 0));
      totalOutput += Math.max(0, Number(st.outputTokens || 0));
      if (Number.isFinite(Number(st.costUsd))) totalCostUsd += Math.max(0, Number(st.costUsd));
      if (st.anomaly && Number(st.anomaly.count) > 0) anomalyCount += Number(st.anomaly.count);
      if (st.isCompactionStep) compactionCount += 1;
      if (isCacheMissStep(st, cacheMissMap)) cacheMissCount += 1;
      const ms = Number(st.createdAtMs || 0);
      if (ms > createdAtMs) createdAtMs = ms;
      const mLabel = resolveModelDisplayInfo(st, displaySettings).text || st.modelShort || '';
      if (mLabel) modelCounts.set(mLabel, (modelCounts.get(mLabel) || 0) + 1);
    }

    const firstStep = chrono[0];
    const lastStep = chrono[chrono.length - 1];
    const readCtx = (s) =>
      Math.max(
        0,
        Number(
          s?.contextTokens ||
            Number(s?.inputTokens || 0) +
              Number(s?.cacheReadTokens || 0) +
              Number(s?.outputTokens || 0)
        )
      );
    const startContextTokens = readCtx(firstStep);
    const endContextTokens = readCtx(lastStep);
    const contextDeltaTokens =
      chrono.length > 1 ? endContextTokens - startContextTokens : 0;
    const totalPrompt = totalInput + totalCache;
    const weightedCacheHitPct =
      totalPrompt > 0 ? +((totalCache / totalPrompt) * 100).toFixed(1) : null;

    let primaryModelLabel = '';
    let maxModelCnt = -1;
    for (const [label, cnt] of modelCounts.entries()) {
      if (cnt > maxModelCnt) {
        maxModelCnt = cnt;
        primaryModelLabel = label;
      }
    }

    return {
      turnKey: grp.turnKey,
      turnOrder: grp.turnNum ?? groups.length - idx,
      promptText: grp.promptText,
      hasMedia: grp.hasMedia,
      mediaOnly: grp.mediaOnly,
      steps: grp.steps,
      stepCount: grp.steps.length,
      startStepIndex: Number(firstStep?.stepIndex ?? 0),
      endStepIndex: Number(lastStep?.stepIndex ?? 0),
      createdAtMs,
      totalDurationSec: +totalDurationSec.toFixed(2),
      startContextTokens,
      endContextTokens,
      contextDeltaTokens,
      inputTokens: totalInput,
      cacheReadTokens: totalCache,
      outputTokens: totalOutput,
      totalTokens: totalInput + totalCache + totalOutput,
      weightedCacheHitPct,
      totalCostUsd: +totalCostUsd.toFixed(5),
      anomalyCount,
      compactionCount,
      cacheMissCount,
      primaryModelLabel,
      modelCount: modelCounts.size,
    };
  });
}

/**
 * 单遍 O(N) 统计当前步骤集中各诊断快捷筛选芯片的命中数量。
 *
 * @param {Array<object>} steps
 * @param {{ cacheMissMap?: Map<string, object>|null }} [opts]
 * @returns {{ anomaly: number, compaction: number, low_cache: number, cache_miss: number, slow_ttft: number }}
 */
export function computeStepQuickChipCounts(steps, { cacheMissMap = null } = {}) {
  let anomaly = 0;
  let compaction = 0;
  let lowCache = 0;
  let cacheMiss = 0;
  let slowTtft = 0;
  if (Array.isArray(steps)) {
    for (let i = 0; i < steps.length; i += 1) {
      const st = steps[i];
      if (!st) continue;
      if (st.anomaly && Number(st.anomaly.count) > 0) anomaly += 1;
      if (st.isCompactionStep) compaction += 1;
      if (isLowCacheStep(st)) lowCache += 1;
      if (isCacheMissStep(st, cacheMissMap)) cacheMiss += 1;
      if (isSlowTtftStep(st)) slowTtft += 1;
    }
  }
  return {
    anomaly,
    compaction,
    low_cache: lowCache,
    cache_miss: cacheMiss,
    slow_ttft: slowTtft,
  };
}

/**
 * 按快捷诊断芯片、异常类型及多词关键字过滤步骤列表（纯函数 O(N)）。
 *
 * @param {Array<object>} steps
 * @param {{ query?: string, quickChip?: string, anomalyKindFilter?: string, displaySettings?: object, cacheMissMap?: Map<string, object>|null }} [opts]
 * @returns {Array<object>}
 */
export function filterStepsBySearchAndChip(
  steps,
  {
    query = '',
    quickChip = '',
    anomalyKindFilter = '',
    displaySettings = {},
    cacheMissMap = null,
  } = {}
) {
  if (!Array.isArray(steps) || steps.length === 0) return [];
  const rawTerms = String(query || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const chip = String(quickChip || '').trim();
  const kind = String(anomalyKindFilter || '').trim();

  if (!chip && !kind && rawTerms.length === 0) {
    return steps;
  }

  const out = [];
  for (let i = 0; i < steps.length; i += 1) {
    const st = steps[i];
    if (!st) continue;

    if (chip === 'anomaly' || kind) {
      const a = st.anomaly;
      if (!a || !(Number(a.count) > 0)) continue;
      if (kind && !(Number(a.kinds?.[kind] || 0) > 0)) continue;
    } else if (chip === 'compaction') {
      if (!st.isCompactionStep) continue;
    } else if (chip === 'low_cache') {
      if (!isLowCacheStep(st)) continue;
    } else if (chip === 'cache_miss') {
      if (!isCacheMissStep(st, cacheMissMap)) continue;
    } else if (chip === 'slow_ttft') {
      if (!isSlowTtftStep(st)) continue;
    }

    if (rawTerms.length > 0) {
      const modelInfo = resolveModelDisplayInfo(st, displaySettings);
      const anomalyKinds = st.anomaly?.kinds ? Object.keys(st.anomaly.kinds).join(' ') : '';
      const anomalyEventsText = Array.isArray(st.anomaly?.events)
        ? st.anomaly.events
            .map((ev) => `${ev?.kind || ''} ${ev?.attempt ?? ''} ${ev?.message || ''}`)
            .join(' ')
        : '';
      const anomalyItemsText = Array.isArray(st.anomaly?.items)
        ? st.anomaly.items
            .map((it) => `${it?.kind || ''} ${it?.httpStatus || ''} ${it?.detail || ''}`)
            .join(' ')
        : '';
      const haystack = [
        `#${st.stepIndex ?? ''}`,
        String(st.stepIndex ?? ''),
        modelInfo.text,
        modelInfo.title,
        st.modelLabel || '',
        st.modelShort || '',
        st.modelKey || '',
        st.modelUpstream || '',
        st.responseModel || '',
        st.rawModelId || '',
        st.upstreamName || '',
        st.turnPrompt || '',
        st.rootTurnPrompt || '',
        st.agentLabel || '',
        st.agentRole || '',
        st.agentBadge || '',
        st.isCompactionStep ? 'compaction 压缩' : '',
        anomalyKinds,
        anomalyEventsText,
        anomalyItemsText,
      ]
        .join(' ')
        .toLowerCase();

      let matchedAll = true;
      for (let tIdx = 0; tIdx < rawTerms.length; tIdx += 1) {
        if (!haystack.includes(rawTerms[tIdx])) {
          matchedAll = false;
          break;
        }
      }
      if (!matchedAll) continue;
    }

    out.push(st);
  }
  return out;
}

/**
 * 在同代理步骤集合中定位目标步骤之前最近一步的上下文 Token 数，用于展示单步上下文增量。
 *
 * @param {Array<object>} allSteps
 * @param {object|null|undefined} targetStep
 * @returns {number|null}
 */
export function findPrevAgentContextTokens(allSteps, targetStep) {
  if (!Array.isArray(allSteps) || !targetStep || targetStep.stepIndex == null) return null;
  const targetIdx = Number(targetStep.stepIndex);
  const targetAgent = targetStep.agentId || 'main';
  if (!Number.isFinite(targetIdx)) return null;

  let bestIdx = -Infinity;
  let bestCtx = null;
  for (let i = 0; i < allSteps.length; i += 1) {
    const st = allSteps[i];
    if (!st) continue;
    if ((st.agentId || 'main') !== targetAgent) continue;
    const idx = Number(st.stepIndex);
    if (Number.isFinite(idx) && idx < targetIdx && idx > bestIdx) {
      const ctxVal = Number(
        st.contextTokens ||
          Number(st.inputTokens || 0) +
            Number(st.cacheReadTokens || 0) +
            Number(st.outputTokens || 0)
      );
      if (ctxVal > 0) {
        bestIdx = idx;
        bestCtx = ctxVal;
      }
    }
  }
  return bestCtx;
}

/**
 * 计算单步耗时瀑布分段比例（TTFT 首字等待 / 流式输出 / 工具及尾部阶段）。
 *
 * @param {object|null|undefined} st
 * @returns {{ totalSec: number, ttftSec: number, streamSec: number, otherSec: number, thinkingSec: number, ttftPct: number, streamPct: number, otherPct: number }|null}
 */
export function computeStepTimingWaterfall(st) {
  if (!st || typeof st !== 'object') return null;
  const rawTtft = st.ttftSec ?? st.nativeTtftSec;
  const ttft =
    rawTtft != null && Number.isFinite(Number(rawTtft)) && Number(rawTtft) >= 0
      ? Number(rawTtft)
      : 0;
  const rawStream = st.nativeStreamSec ?? st.streamDurationSec;
  const stream =
    rawStream != null && Number.isFinite(Number(rawStream)) && Number(rawStream) >= 0
      ? Number(rawStream)
      : 0;
  const thinking =
    st.thinkingDurationSec != null &&
    Number.isFinite(Number(st.thinkingDurationSec)) &&
    Number(st.thinkingDurationSec) >= 0
      ? Number(st.thinkingDurationSec)
      : 0;
  const rawDur = st.totalDurationSec ?? st.durationSec;
  const rawTotal =
    rawDur != null && Number.isFinite(Number(rawDur)) && Number(rawDur) > 0
      ? Number(rawDur)
      : ttft + stream;
  const totalSec = Math.max(rawTotal, ttft + stream);
  if (!(totalSec > 0)) return null;

  const effStream = Math.min(stream, Math.max(0, totalSec - ttft));
  const otherSec = Math.max(0, +(totalSec - ttft - effStream).toFixed(3));
  const ttftPct = +((ttft / totalSec) * 100).toFixed(2);
  const streamPct = +((effStream / totalSec) * 100).toFixed(2);
  const otherPct = Math.max(0, +(100 - ttftPct - streamPct).toFixed(2));

  return {
    totalSec: +totalSec.toFixed(3),
    ttftSec: +ttft.toFixed(3),
    streamSec: +effStream.toFixed(3),
    otherSec,
    thinkingSec: +thinking.toFixed(3),
    ttftPct,
    streamPct,
    otherPct,
  };
}

/**
 * 生成结构化的单步诊断 Markdown 文本，便于直接复制到工单、讨论或性能复盘中。
 *
 * @param {object} st
 * @param {{ prevContextTokens?: number|null, displaySettings?: object }} [opts]
 * @returns {string}
 */
export function buildStepDiagnosticMarkdown(
  st,
  { prevContextTokens = null, displaySettings = {} } = {}
) {
  if (!st || typeof st !== 'object') return '';
  const modelInfo = resolveModelDisplayInfo(st, displaySettings);
  const timeStr = st.createdAtMs ? formatCompactDateTime(st.createdAtMs) : '—';
  const promptTok = Number(st.inputTokens || 0) + Number(st.cacheReadTokens || 0);
  const cachePct =
    st.cacheHitPct != null && Number.isFinite(Number(st.cacheHitPct))
      ? formatPctNumber(st.cacheHitPct, { withSymbol: true })
      : promptTok > 0
        ? formatPctNumber((Number(st.cacheReadTokens || 0) / promptTok) * 100, {
            withSymbol: true,
          })
        : '0%';
  const ctxTok = Number(st.contextTokens || promptTok + Number(st.outputTokens || 0));
  const ctxDelta =
    prevContextTokens != null && ctxTok > 0
      ? ` (${ctxTok >= prevContextTokens ? '+' : '-'}${formatTokensPrecise(Math.abs(ctxTok - prevContextTokens))})`
      : '';
  const wf = computeStepTimingWaterfall(st);
  const lines = [
    `### Step #${st.stepIndex ?? '—'} · ${modelInfo.text}${st.isCompactionStep ? ' [Compaction]' : ''}`,
    `- **Time**: ${timeStr}`,
    ...(modelInfo.title && modelInfo.title !== modelInfo.text
      ? [`- **Model ID**: \`${modelInfo.title}\``]
      : []),
    `- **Speed / Timing**: ${formatSpeedMetric(st.tokPerSec, ' tok/s')} | TTFT ${formatMetric(st.ttftSec, 's')} | Total ${wf ? formatTimingDetailSec(wf.totalSec) : '—'}${st.selectedSpeedReason ? ` (${speedReasonText(st.selectedSpeedReason) || st.selectedSpeedReason})` : ''}`,
    ...(st.gwTiming
      ? [
          `- **Gateway Breakdown**: SunderWedge ${formatMsCompact(st.gwTiming.pluginOverheadMs)} (shape ${st.gwTiming.shapeMs}ms + gate ${formatMsCompact(st.gwTiming.gateBufferMs)}) | Proxy ${st.gwTiming.reusedSocket ? '0ms (Keep-Alive)' : formatMsCompact(st.gwTiming.proxyConnectMs)} | Upstream Prefill ${formatMsCompact(st.gwTiming.upstreamTtfbMs)} | Thinking ${formatMsCompact(st.gwTiming.thinkingMs)} | Stream ${formatMsCompact(st.gwTiming.streamMs)}`,
        ]
      : []),
    `- **Tokens**: Input ${formatTokensPrecise(st.inputTokens || 0)} | Cache ${formatTokensPrecise(st.cacheReadTokens || 0)} (${cachePct}) | Output ${formatTokensPrecise(st.outputTokens || 0)} (Think ${formatTokensPrecise(st.thinkingTokens || 0)} / Reply ${formatTokensPrecise(st.responseTokens || 0)})`,
    `- **Context / Cost**: ${formatTokensPrecise(ctxTok)}${ctxDelta} | ${formatUsd(st.costUsd, { precise: true })}`,
  ];
  if (st.anomaly && Number(st.anomaly.count) > 0) {
    const kinds = Object.entries(st.anomaly.kinds || {})
      .map(([k, v]) => `${formatAnomalyKindLabel(k)}×${v}`)
      .join(', ');
    lines.push(`- **Anomalies (${st.anomaly.count})**: ${kinds || st.anomaly.primaryKind || 'error'}`);
  }
  const promptText = String(st.turnPrompt || st.rootTurnPrompt || '').trim();
  if (promptText) {
    lines.push('', '> ' + promptText.replace(/\r?\n/g, '\n> '));
  }
  return lines.join('\n');
}

/**
 * 轻量剪贴板复制工具（优先 Clipboard API，降级至隐藏 textarea execCommand）。
 *
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyPlainTextToClipboard(text) {
  const str = String(text ?? '');
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch {
    // 降级到 DOM 复制
  }
  try {
    if (typeof document !== 'undefined' && document.body && typeof document.execCommand === 'function') {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select?.();
      const ok = document.execCommand('copy');
      if (typeof ta.remove === 'function') {
        ta.remove();
      } else {
        document.body.removeChild?.(ta);
      }
      return Boolean(ok);
    }
  } catch {
    // 忽略非浏览器环境异常
  }
  return false;
}

/**
 * 统一的「已复制」临时反馈计时器控制器（自动重置定时器并在组件销毁时清理）。
 *
 * @param {{
 *   durationMs?: number,
 *   onChange?: (copiedKey: any) => void,
 *   onCleanup?: (cleanupFn: () => void) => void,
 * }} [options={}]
 */
export function createCopiedFeedbackController({
  durationMs = 1800,
  onChange = null,
  onCleanup = null,
} = {}) {
  let activeKey = null;
  let timer = null;
  let disposed = false;

  function clear() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (activeKey !== null) {
      activeKey = null;
      if (!disposed) onChange?.(null);
    }
  }

  function trigger(key = true) {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    activeKey = key;
    onChange?.(activeKey);
    timer = setTimeout(() => {
      timer = null;
      if (disposed) return;
      activeKey = null;
      onChange?.(null);
    }, durationMs);
    timer?.unref?.();
  }

  onCleanup?.(() => {
    disposed = true;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    activeKey = null;
  });

  return {
    isCopied: (key = true) => activeKey === key,
    getActiveKey: () => activeKey,
    trigger,
    clear,
  };
}
