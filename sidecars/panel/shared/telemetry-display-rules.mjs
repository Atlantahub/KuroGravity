/**
 * @fileoverview 跨 Backend / Frontend / CLI 共用的纯展示阈值、紧凑格式化、第三方配额分池与精确整数缩放规则。
 */

import {
  DEFAULT_METRIC_STAGE_RULES,
  normalizeMetricStageRules,
  normalizePromptCacheAlertEnabled,
  normalizePromptCacheMinContextPct,
  normalizePromptCacheWarnBeforeSec,
  resolvePromptCacheTtlSec,
} from './settings-normalization.mjs';

let runtimeMetricStageRules = normalizeMetricStageRules(DEFAULT_METRIC_STAGE_RULES);

export function setMetricStageRulesRuntime(rawRules) {
  runtimeMetricStageRules = normalizeMetricStageRules(rawRules);
}

export function getMetricStageRulesRuntime() {
  return runtimeMetricStageRules;
}

export const THIRD_PARTY_POOL_RE =
  /3p|claude|anthropic|fable|gpt|openai|oss|sonnet|opus|haiku|third[-_\s]?party/i;

/**
 * 判断模型或配额桶文本是否归属第三方模型池（Claude & GPT / OSS / 3P）。
 *
 * @param {unknown} text
 * @returns {boolean}
 */
export function isThirdPartyPoolText(text) {
  return THIRD_PARTY_POOL_RE.test(String(text || ''));
}

/**
 * 输出速度四档语义色阶分类（`'muted'|'good'|'info'|'warn'|'danger'`）。
 */
export function classifySpeedTier(tokPerSec, rulesOverride = null) {
  if (tokPerSec == null || !Number.isFinite(Number(tokPerSec)) || Number(tokPerSec) <= 0) {
    return 'muted';
  }
  const rules = (rulesOverride ? normalizeMetricStageRules(rulesOverride) : runtimeMetricStageRules).speed;
  const v = Number(tokPerSec);
  if (v >= rules.good) return 'good';
  if (v >= rules.info) return 'info';
  if (v >= rules.warn) return 'warn';
  return 'danger';
}

/**
 * 缓存命中率四档语义色阶分类（`'muted'|'good'|'info'|'warn'|'danger'`）。
 */
export function classifyCacheTier(cacheHitPct, promptTokens = null, rulesOverride = null) {
  if (cacheHitPct == null || !Number.isFinite(Number(cacheHitPct))) {
    return 'muted';
  }
  const v = Number(cacheHitPct);
  if (promptTokens != null && Number(promptTokens) <= 0 && v <= 0) {
    return 'muted';
  }
  const rules = (rulesOverride ? normalizeMetricStageRules(rulesOverride) : runtimeMetricStageRules).cache;
  if (v >= rules.good) return 'good';
  if (v >= rules.info) return 'info';
  if (v >= rules.warn) return 'warn';
  return 'danger';
}

/**
 * 单步费用告警色阶分类（`''|'warn'|'danger'`）。
 */
export function classifyStepCostTier(costUsd) {
  if (costUsd == null || !Number.isFinite(Number(costUsd))) return '';
  const v = Number(costUsd);
  if (v >= 0.3) return 'danger';
  if (v >= 0.15) return 'warn';
  return '';
}

/**
 * 首字延迟告警色阶分类（`'muted'|''|'warn'|'danger'`）。
 */
export function classifyTtftTier(ttftSec, rulesOverride = null) {
  if (ttftSec == null || !Number.isFinite(Number(ttftSec)) || Number(ttftSec) < 0) {
    return 'muted';
  }
  const rules = (rulesOverride ? normalizeMetricStageRules(rulesOverride) : runtimeMetricStageRules).ttft;
  const v = Number(ttftSec);
  if (v >= rules.danger) return 'danger';
  if (v >= rules.warn) return 'warn';
  return '';
}

let runtimeTokenUnitMode = 'compact';
let runtimeTokenLocaleIsZh = false;

export function setTokenUnitRuntime(mode, isZhLocale = false) {
  const clean = String(mode ?? '').trim().toLowerCase();
  if (clean === 'cjk' || clean === 'auto' || clean === 'compact') {
    runtimeTokenUnitMode = clean;
  } else {
    runtimeTokenUnitMode = 'compact';
  }
  runtimeTokenLocaleIsZh = Boolean(isZhLocale);
}

export function getEffectiveTokenUnit(modeOverride = null, isZhOverride = null) {
  const mode = modeOverride || runtimeTokenUnitMode;
  if (mode === 'cjk') return 'cjk';
  if (mode === 'auto') {
    const isZh = typeof isZhOverride === 'boolean' ? isZhOverride : runtimeTokenLocaleIsZh;
    return isZh ? 'cjk' : 'compact';
  }
  return 'compact';
}

export function formatCompactTokens(num, opts = null) {
  const n = Number(num || 0);
  const unit = getEffectiveTokenUnit(opts?.tokenUnitMode || null, opts?.isZhLocale);
  if (unit === 'cjk') {
    if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(2)}亿`;
    if (n >= 10_000) return `${(n / 10_000).toFixed(1)}万`;
    return String(Math.round(n));
  }
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

export function formatCompactCapsuleCost(costUsd) {
  if (costUsd == null || !Number.isFinite(Number(costUsd))) return '--';
  const val = Math.max(0, Number(costUsd));
  if (val === 0) return '$0.00';
  if (val < 0.001) return '<$0.001';
  if (val < 1) return `$${val.toFixed(3)}`;
  if (val < 100) return `$${val.toFixed(2)}`;
  return `$${Math.round(val)}`;
}

export function formatCompactCapsuleTtft(ttftSec) {
  if (ttftSec == null || !Number.isFinite(Number(ttftSec)) || Number(ttftSec) < 0) return '--s';
  const val = Number(ttftSec);
  if (val < 1) return `${val.toFixed(2)}s`;
  if (val < 100) return `${val.toFixed(1)}s`;
  return `${Math.round(val)}s`;
}

function readPool5hRemainingPct(pool) {
  if (!pool || typeof pool !== 'object') return null;
  const raw = pool.remainingPct;
  return raw != null && Number.isFinite(Number(raw)) ? Number(raw) : null;
}

function readPoolWeeklyRemainingPct(pool) {
  if (!pool || typeof pool !== 'object') return null;
  const raw = pool.weeklyRemainingPct ?? pool.remainingWeeklyPct;
  return raw != null && Number.isFinite(Number(raw)) ? Number(raw) : null;
}

function isClaudePoolObject(pool) {
  if (!pool || typeof pool !== 'object') return false;
  if (pool.poolKey === 'Claude & GPT' || pool.family === 'Claude & GPT') return true;
  return isThirdPartyPoolText(pool.poolKey || pool.poolLabel || pool.family || '');
}

function hasPoolQuotaNumbers(pool) {
  if (!pool || typeof pool !== 'object' || pool.isAvailable === false) return false;
  return readPool5hRemainingPct(pool) != null || readPoolWeeklyRemainingPct(pool) != null;
}

export function hasAnyAvailableQuotaPool(quotas) {
  if (!quotas || typeof quotas !== 'object') return false;
  const pools = Array.isArray(quotas.pools) ? quotas.pools : [];
  if (pools.some(hasPoolQuotaNumbers)) return true;
  if (hasPoolQuotaNumbers(quotas.activePool)) return true;
  if (readPool5hRemainingPct(quotas.weekly) != null) return true;
  return false;
}

export function hasClaudeQuotaPool(quotas) {
  if (!quotas || typeof quotas !== 'object') return false;
  const pools = Array.isArray(quotas.pools) ? quotas.pools : [];
  if (pools.some((p) => isClaudePoolObject(p) && hasPoolQuotaNumbers(p))) {
    return true;
  }
  if (isClaudePoolObject(quotas.activePool) && hasPoolQuotaNumbers(quotas.activePool)) {
    return true;
  }
  return false;
}

function isArgonPoolObject(pool) {
  if (!pool || typeof pool !== 'object') return false;
  if (pool.poolKey === 'Argon' || pool.family === 'Argon') return true;
  return /\bargon\b/i.test(String(pool.poolKey || pool.poolLabel || pool.family || ''));
}

/**
 * 判断当前配额摘要中是否存在独立的 Argon 周限配额池（如 Google AI Pro 账号）。
 *
 * @param {object|null|undefined} quotas
 * @returns {boolean}
 */
export function hasArgonWeeklyQuotaPool(quotas) {
  if (!quotas || typeof quotas !== 'object') return false;
  const pools = Array.isArray(quotas.pools) ? quotas.pools : [];
  const argonPool = pools.find(isArgonPoolObject);
  if (argonPool && readPoolWeeklyRemainingPct(argonPool) != null) {
    return true;
  }
  const activePool = quotas.activePool;
  if (activePool && isArgonPoolObject(activePool) && readPoolWeeklyRemainingPct(activePool) != null) {
    return true;
  }
  return false;
}

function resolveCurrentModelMatchedPool(quotas, activeModelInfo = null) {
  if (!quotas || typeof quotas !== 'object') return null;
  const pools = Array.isArray(quotas.pools) ? quotas.pools : [];
  const activePool = quotas.activePool || null;
  const rawModelText = String(
    activeModelInfo?.model ||
      activeModelInfo?.activeModel ||
      activeModelInfo?.modelLabel ||
      activeModelInfo?.family ||
      activeModelInfo?.modelFamily ||
      ''
  ).trim();
  const rawFamilyText = String(
    activeModelInfo?.family || activeModelInfo?.modelFamily || ''
  ).trim();
  const combined = `${rawModelText} ${rawFamilyText}`.trim();

  if (combined) {
    if (/claude|gpt|opus|sonnet|haiku|fable|oss|astra|\bsol\b|third/i.test(combined)) {
      const claudePool =
        pools.find((p) => isClaudePoolObject(p) && hasPoolQuotaNumbers(p)) ||
        (isClaudePoolObject(activePool) && hasPoolQuotaNumbers(activePool) ? activePool : null);
      if (claudePool) return claudePool;
    } else if (/\bargon\b/i.test(combined)) {
      const argonPool =
        pools.find((p) => isArgonPoolObject(p) && hasPoolQuotaNumbers(p)) ||
        (isArgonPoolObject(activePool) && hasPoolQuotaNumbers(activePool) ? activePool : null);
      if (argonPool) return argonPool;
    } else if (/gemini|carbon|neon|hydrogen|helium|flash|\bpro\b|nano|orchestrator/i.test(combined)) {
      const stdGemini =
        pools.find(
          (p) =>
            (p?.poolKey === 'Gemini' ||
              (/gemini/i.test(String(p?.poolKey || p?.poolLabel || '')) &&
                !/argon/i.test(String(p?.poolKey || '')))) &&
            hasPoolQuotaNumbers(p)
        ) ||
        pools.find((p) => !isClaudePoolObject(p) && hasPoolQuotaNumbers(p)) ||
        (!isClaudePoolObject(activePool) && hasPoolQuotaNumbers(activePool) ? activePool : null);
      if (stdGemini) return stdGemini;
    }
  }

  if (hasPoolQuotaNumbers(activePool)) return activePool;
  return pools.find(hasPoolQuotaNumbers) || null;
}

/**
 * 解析当前会话正在使用模型对应的专属配额池摘要（动态随活跃模型在 Gemini / Argon / Claude & GPT 间切换）。
 *
 * @param {object|null|undefined} quotas
 * @param {object|null|undefined} [activeModelInfo]
 * @param {{ isEn?: boolean }} [opts]
 * @returns {{ roundedPct: number, poolPrefix: string, poolLabel: string, windowTag: string, subLabelText: string } | null}
 */
export function resolveCurrentModelQuotaSlotSummary(
  quotas,
  activeModelInfo = null,
  { isEn = false } = {}
) {
  const pool = resolveCurrentModelMatchedPool(quotas, activeModelInfo);
  if (!pool) return null;
  const wkTag = isEn ? 'Wk' : '周';
  const poolLabel = String(pool.poolLabel || pool.poolKey || pool.family || (isEn ? 'Model' : '当前池'));
  const candidates = [];
  const p5h = readPool5hRemainingPct(pool);
  if (p5h != null) candidates.push({ pct: p5h, windowTag: '5h' });
  const pWk = readPoolWeeklyRemainingPct(pool);
  if (pWk != null) candidates.push({ pct: pWk, windowTag: wkTag });
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.pct - b.pct);
  const tightest = candidates[0];
  const runnerUp = candidates.length > 1 ? candidates[1] : null;
  const roundedPct = Math.max(0, Math.min(100, Math.round(tightest.pct)));
  const winShort = tightest.windowTag === '5h' ? '5h' : isEn ? 'w' : '周';
  const poolPrefix = isClaudePoolObject(pool)
    ? `C${winShort}`
    : isArgonPoolObject(pool)
      ? `A${winShort}`
      : `G${winShort}`;
  const subLabelText = runnerUp
    ? `${poolLabel} ${tightest.windowTag} · ${runnerUp.windowTag} ${Math.max(0, Math.min(100, Math.round(runnerUp.pct)))}%`
    : `${poolLabel} · ${tightest.windowTag}`;
  return {
    roundedPct,
    poolPrefix,
    poolLabel,
    windowTag: tightest.windowTag,
    subLabelText,
  };
}

/**
 * 解析胶囊指定配额槽位（`quota_auto` / `current_model_quota` / `gemini_5h` / `gemini_weekly` / `argon_weekly` / `claude_5h` / `claude_weekly`）的整数剩余百分比。
 *
 * @param {object|null|undefined} quotas
 * @param {string} slotKey
 * @param {object|null|undefined} [activeModelInfo]
 * @returns {number|null}
 */
export function resolveCapsuleQuotaSlotPct(quotas, slotKey, activeModelInfo = null) {
  if (!quotas || typeof quotas !== 'object') return null;
  const pools = Array.isArray(quotas.pools) ? quotas.pools : [];
  const activePool = quotas.activePool || null;
  const weekly = quotas.weekly || null;

  if (slotKey === 'current_model_quota') {
    const curSum = resolveCurrentModelQuotaSlotSummary(quotas, activeModelInfo);
    if (curSum && Number.isFinite(curSum.roundedPct)) return curSum.roundedPct;
    return resolveCapsuleQuotaSlotPct(quotas, 'quota_auto');
  }

  if (slotKey === 'quota_auto') {
    const candidates = [];
    const active5h = readPool5hRemainingPct(activePool);
    if (active5h != null) {
      candidates.push(active5h);
    }
    const activeWk = readPoolWeeklyRemainingPct(activePool);
    if (activeWk != null) {
      candidates.push(activeWk);
    }
    const weeklyFallback = readPool5hRemainingPct(weekly);
    if (!candidates.length && weeklyFallback != null) {
      candidates.push(weeklyFallback);
    }
    if (!candidates.length && pools.length > 0) {
      for (const p of pools) {
        const p5h = readPool5hRemainingPct(p);
        if (p5h != null) candidates.push(p5h);
        const pWk = readPoolWeeklyRemainingPct(p);
        if (pWk != null) candidates.push(pWk);
      }
    }
    if (!candidates.length) return null;
    return Math.max(0, Math.min(100, Math.round(Math.min(...candidates))));
  }

  if (slotKey === 'argon_weekly') {
    const argonPool = pools.find(isArgonPoolObject);
    let argonPct = readPoolWeeklyRemainingPct(argonPool);
    if (argonPct == null && isArgonPoolObject(activePool)) {
      argonPct = readPoolWeeklyRemainingPct(activePool);
    }
    if (argonPct == null || !Number.isFinite(argonPct)) return null;
    return Math.max(0, Math.min(100, Math.round(argonPct)));
  }

  const isClaude = slotKey.startsWith('claude_');
  const isWeekly = slotKey.endsWith('_weekly');
  let rawPct = null;

  if (isClaude) {
    const claudePool =
      pools.find((p) => p?.poolKey === 'Claude & GPT') ||
      pools.find((p) => isThirdPartyPoolText(p?.poolKey || p?.poolLabel || ''));
    const cand = isWeekly ? readPoolWeeklyRemainingPct(claudePool) : claudePool?.remainingPct;
    if (cand != null && Number.isFinite(Number(cand))) {
      rawPct = Number(cand);
    } else if (activePool && isThirdPartyPoolText(activePool.family || activePool.poolLabel || '')) {
      const fb = isWeekly ? readPoolWeeklyRemainingPct(activePool) : activePool.remainingPct;
      if (fb != null && Number.isFinite(Number(fb))) rawPct = Number(fb);
    }
  } else {
    const stdGemini =
      pools.find((p) => p?.poolKey === 'Gemini') ||
      pools.find(
        (p) =>
          /gemini/i.test(String(p?.poolKey || p?.poolLabel || '')) &&
          !/carbon|argon/i.test(String(p?.poolKey || ''))
      );
    const geminiFamilyPools = pools.filter((p) =>
      /gemini|carbon|argon/i.test(String(p?.poolKey || p?.poolLabel || ''))
    );
    const primaryCand = isWeekly ? readPoolWeeklyRemainingPct(stdGemini) : stdGemini?.remainingPct;
    if (primaryCand != null && Number.isFinite(Number(primaryCand))) {
      rawPct = Number(primaryCand);
    } else {
      const familyVals = geminiFamilyPools
        .map((p) => (isWeekly ? readPoolWeeklyRemainingPct(p) : p?.remainingPct))
        .filter((v) => v != null && Number.isFinite(Number(v)))
        .map(Number);
      if (familyVals.length > 0) {
        rawPct = Math.min(...familyVals);
      } else if (
        activePool &&
        !isThirdPartyPoolText(activePool.family || activePool.poolLabel || '')
      ) {
        const fb = isWeekly ? readPoolWeeklyRemainingPct(activePool) : activePool.remainingPct;
        if (fb != null && Number.isFinite(Number(fb))) rawPct = Number(fb);
      }
      if (
        rawPct == null &&
        isWeekly &&
        weekly &&
        !isThirdPartyPoolText(weekly.poolFamily || '') &&
        weekly.remainingPct != null &&
        Number.isFinite(Number(weekly.remainingPct))
      ) {
        rawPct = Number(weekly.remainingPct);
      }
    }
  }

  if (rawPct == null || !Number.isFinite(rawPct)) return null;
  return Math.max(0, Math.min(100, Math.round(rawPct)));
}

/**
 * 使用最大余数法（Hamilton 方法）将各非零分桶等比缩放至目标整数总和，
 * 保证 0 值通道绝不被凭空分配余数，且缩放后各分桶之和精确等于 `targetTotal`。
 *
 * @param {Record<string, number>} buckets
 * @param {readonly string[]} keys
 * @param {number} targetTotal
 * @returns {Record<string, number>}
 */
export function scaleBucketsExact(buckets, keys, targetTotal) {
  const safeTarget = Math.max(0, Math.round(Number(targetTotal || 0)));
  const out = {};
  let currentSum = 0;
  for (const k of keys) {
    const val = Math.max(0, Number(buckets[k] || 0));
    out[k] = val;
    currentSum += val;
  }
  if (safeTarget === 0 || currentSum <= 0) {
    for (const k of keys) out[k] = 0;
    return out;
  }
  if (currentSum === safeTarget) {
    for (const k of keys) out[k] = Math.round(out[k]);
    return out;
  }
  const remainders = [];
  let assigned = 0;
  for (const k of keys) {
    const rawVal = out[k];
    if (rawVal <= 0) {
      out[k] = 0;
      continue;
    }
    const exact = (rawVal * safeTarget) / currentSum;
    const floored = Math.floor(exact);
    out[k] = floored;
    assigned += floored;
    remainders.push({ key: k, rem: exact - floored, orig: rawVal });
  }
  const diff = safeTarget - assigned;
  if (diff > 0 && remainders.length > 0) {
    remainders.sort((a, b) => b.rem - a.rem || b.orig - a.orig);
    for (let i = 0; i < diff; i++) {
      out[remainders[i % remainders.length].key] += 1;
    }
  }
  return out;
}

export function formatPromptCacheCountdown(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) {
    return remSec > 0 ? `${mins}m${String(remSec).padStart(2, '0')}s` : `${mins}m`;
  }
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin > 0 ? `${hrs}h${String(remMin).padStart(2, '0')}m` : `${hrs}h`;
}

export function formatPromptCacheContextSummary(contextPct, contextTokens = 0) {
  const pctNum = Number(contextPct);
  const tokNum = Math.max(0, Number(contextTokens || 0));
  const hasPct = Number.isFinite(pctNum) && pctNum > 0;
  const pctStr = hasPct ? `${Math.round(pctNum)}%` : '';
  const tokStr = tokNum > 0 ? formatCompactTokens(tokNum) : '';
  if (pctStr && tokStr) return `${pctStr} (${tokStr})`;
  return pctStr || tokStr || '0%';
}

export function evaluatePromptCacheStatus(promptCache, settings = null, nowMs = Date.now()) {
  const enabled = normalizePromptCacheAlertEnabled(settings?.promptCacheAlertEnabled);
  const minContextPct = normalizePromptCacheMinContextPct(settings?.promptCacheMinContextPct);
  const configuredWarnSec = normalizePromptCacheWarnBeforeSec(settings?.promptCacheWarnBeforeSec);
  const contextTokens = Math.max(0, Number(promptCache?.contextTokens || 0));
  const contextLimitTokens = Math.max(0, Number(promptCache?.contextLimitTokens || 0));
  const rawPct = Number(promptCache?.contextPct);
  const contextPct =
    Number.isFinite(rawPct) && rawPct > 0
      ? Math.round(rawPct * 10) / 10
      : contextLimitTokens > 0 && contextTokens > 0
        ? Math.round((contextTokens / contextLimitTokens) * 1000) / 10
        : 0;
  const base = {
    enabled,
    state: 'disabled',
    toneClass: '',
    tier: 'muted',
    ttlSec: 0,
    ttlSource: 'disabled',
    warnBeforeSec: configuredWarnSec,
    minContextPct,
    elapsedSec: 0,
    remainingSec: 0,
    shouldAlert: false,
    cycleKey: '',
    lastTouchMs: 0,
    cascadeId: String(promptCache?.cascadeId || ''),
    title: String(promptCache?.title || ''),
    hasRunningSubagents: Boolean(promptCache?.hasRunningSubagents),
    waitingApproval: Boolean(promptCache?.waitingApproval),
    contextTokens,
    contextPct,
    modelLabel: String(promptCache?.modelLabel || ''),
    modelFamily: String(promptCache?.modelFamily || 'Other'),
    modelGroupId: String(promptCache?.modelGroupId || ''),
  };

  if (!enabled) return base;
  if (!promptCache || typeof promptCache !== 'object') {
    return { ...base, state: 'idle_empty' };
  }

  const lastTouchMs = Number(promptCache.lastTouchMs || 0);
  const resolvedTtl = resolvePromptCacheTtlSec(promptCache, settings);
  const ttlSec = resolvedTtl.ttlSec;
  const effectiveWarnSec =
    ttlSec > 0 ? Math.min(configuredWarnSec, Math.max(15, ttlSec - 10)) : configuredWarnSec;
  const common = {
    ...base,
    ttlSec,
    ttlSource: resolvedTtl.source,
    warnBeforeSec: effectiveWarnSec,
    lastTouchMs: lastTouchMs > 0 ? Math.floor(lastTouchMs) : 0,
    modelFamily: resolvedTtl.family,
    cycleKey:
      promptCache.cascadeId && lastTouchMs > 0
        ? `${String(promptCache.cascadeId).toLowerCase()}:${Math.floor(lastTouchMs)}`
        : '',
  };

  if (ttlSec <= 0) return { ...common, state: 'model_disabled' };
  if (promptCache.isMainRunning === true) {
    return { ...common, state: 'running', toneClass: 'tone-info', tier: 'info' };
  }
  if (!(lastTouchMs > 0)) return { ...common, state: 'idle_empty' };
  if (promptCache.lastStepIsCompaction === true) return { ...common, state: 'compacted' };
  if (minContextPct > 0 && common.contextPct < minContextPct) {
    return { ...common, state: 'below_threshold' };
  }

  const safeNow = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const elapsedSec = Math.max(0, Math.floor((safeNow - lastTouchMs) / 1000));
  const remainingSec = ttlSec - elapsedSec;

  if (remainingSec <= 0) {
    return {
      ...common,
      state: 'expired',
      toneClass: 'tone-danger',
      tier: 'danger',
      elapsedSec,
      remainingSec: 0,
      shouldAlert: false,
    };
  }

  if (remainingSec <= effectiveWarnSec) {
    return {
      ...common,
      state: 'expiring',
      toneClass: 'tone-warn',
      tier: 'warn',
      elapsedSec,
      remainingSec,
      shouldAlert: !common.hasRunningSubagents && !common.waitingApproval,
    };
  }

  return {
    ...common,
    state: 'warm',
    toneClass: 'tone-good',
    tier: 'good',
    elapsedSec,
    remainingSec,
    shouldAlert: false,
  };
}
