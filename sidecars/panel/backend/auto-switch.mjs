/**
 * @fileoverview 5h 配额自动热切换账号 + 同等级及以上选号 + 同模型自动续聊协调器 (`auto-switch.mjs`)。
 *
 * 设计约束：
 * 1. 纯热切换、零重启：仅通过系统凭据写入 + LS `GetAuthStatus` / `GetUserStatus` 确认热生效；
 *    若未热确认则中止并报错，绝不自动重启 Antigravity。
 * 2. 订阅等级严格不降级：仅允许切换至 `candidateTierRank >= currentTierRank` 的同等级及以上账号。
 * 3. 会话完整性保护：不在生成中途打断，不覆盖用户已有输入草稿，目标账号不支持原模型时中止发送。
 */

import {
  AUTO_SWITCH_PRIORITY_SKIP,
  DEFAULT_AUTO_SWITCH_PROMPT_TEXT,
  DEFAULT_AUTO_SWITCH_STRATEGY,
  DEFAULT_AUTO_SWITCH_TIER_POLICY,
  normalizeAutoSwitchAccountPriorities,
  normalizeAutoSwitchEnabled,
  normalizeAutoSwitchPromptText,
  normalizeAutoSwitchStrategy,
  normalizeAutoSwitchThresholdPct,
  normalizeAutoSwitchTierPolicy,
} from '../shared/settings-normalization.mjs';
import { normalizeAccountEmail } from './account-switch.mjs';

export const TIER_RANK = Object.freeze({
  free: 1,
  plus: 2,
  pro: 3,
  ultra: 4,
});

const DEFAULT_POLL_INTERVAL_MS = 6000;
const DEFAULT_COOLDOWN_MS = 45_000;
const DEFAULT_BLOCKED_BACKOFF_MS = 60_000;
const DEFAULT_STABILITY_DELAY_MS = 1500;
const DEFAULT_POST_SWITCH_WAIT_MS = 1500;
const DEFAULT_QUOTA_CACHE_MAX_AGE_MS = 45_000;
const DEFAULT_ACTIVE_WINDOW_MS = 10 * 60_000;
const DEFAULT_CONFIRM_POLL_ATTEMPTS = 8;
const DEFAULT_CONFIRM_POLL_INTERVAL_MS = 500;

/**
 * 解析订阅等级数值权重（`free=1 < plus=2 < pro=3 < ultra=4`，未知返回 `0`）。
 *
 * @param {...unknown} sources
 * @returns {number}
 */
export function getAccountTierRank(...sources) {
  const items = sources.map((raw) => String(raw || '').trim()).filter(Boolean);
  for (const text of items) {
    if (/\bultra\b/i.test(text)) return TIER_RANK.ultra;
    if (/\bpro\b/i.test(text)) return TIER_RANK.pro;
    if (/\bplus\b/i.test(text)) return TIER_RANK.plus;
  }
  for (const text of items) {
    if (/\bfree\b|\bstarter\b|\bstandard\b|\blegacy\b|\bbasic\b/i.test(text)) {
      return TIER_RANK.free;
    }
  }
  return 0;
}

/**
 * 依据用户设置的订阅等级策略判断候选账号是否允许被自动切入。
 *
 * @param {unknown} currentTier
 * @param {unknown} candidateTier
 * @param {'same_or_higher'|'exact'|'any'} [tierPolicy='same_or_higher']
 * @returns {boolean}
 */
export function isTierEligibleForPolicy(
  currentTier,
  candidateTier,
  tierPolicy = DEFAULT_AUTO_SWITCH_TIER_POLICY
) {
  const policy = normalizeAutoSwitchTierPolicy(tierPolicy);
  if (policy === 'any') return true;
  const currentRank =
    typeof currentTier === 'number' ? currentTier : getAccountTierRank(currentTier);
  const candidateRank =
    typeof candidateTier === 'number' ? candidateTier : getAccountTierRank(candidateTier);
  if (currentRank <= 0 || candidateRank <= 0) return false;
  if (policy === 'exact') return candidateRank === currentRank;
  return candidateRank >= currentRank;
}

/**
 * 判断候选账号订阅等级是否满足“同等级及以上”要求（兼容既有默认策略封装）。
 *
 * @param {unknown} currentTier
 * @param {unknown} candidateTier
 * @returns {boolean}
 */
export function isTierEligibleForAutoSwitch(currentTier, candidateTier) {
  return isTierEligibleForPolicy(currentTier, candidateTier, 'same_or_higher');
}

/**
 * 将模型按钮/菜单显示名规范化为跨中英文一致的比对字符串。
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeModelLabelForCompare(raw) {
  let text = String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/^[⌃⌄▾▴∨∧^<>›‹+\s]+|[⌃⌄▾▴∨∧^<>›‹\s]+$/g, '')
    .trim();
  if (!text) return '';
  text = text
    .replace(/^select model,\s*current:\s*/i, '')
    .replace(/^选择模型[，,]\s*当前[：:]\s*/i, '')
    .replace(/^编排器\s*\(/i, 'orchestrator (')
    .replace(/\(\s*(?:极高|超高|extra\s*high)\s*\)/gi, '(extra high)')
    .replace(/\(\s*(?:最大|max)\s*\)/gi, '(max)')
    .replace(/\(\s*(?:高|high)\s*\)/gi, '(high)')
    .replace(/\(\s*(?:中等?|medium)\s*\)/gi, '(medium)')
    .replace(/\(\s*(?:低|low)\s*\)/gi, '(low)')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return text;
}

/**
 * 剥离尾部 `(high)` / `(medium)` 等思考强度标注，用于宽松比对。
 *
 * @param {unknown} normLabel
 * @returns {string}
 */
export function stripModelEffortSuffix(normLabel) {
  return normalizeModelLabelForCompare(normLabel).replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function normalizePoolLookupKey(val) {
  return String(val || '').trim().toLowerCase();
}

function findMatchingPoolForKey(pools, activePoolKey) {
  if (!Array.isArray(pools) || !pools.length) return null;
  const target = normalizePoolLookupKey(activePoolKey);
  if (!target || target === 'unknown') return null;

  const exact = pools.find(
    (p) =>
      normalizePoolLookupKey(p?.poolKey) === target ||
      normalizePoolLookupKey(p?.family) === target ||
      normalizePoolLookupKey(p?.poolLabel) === target
  );
  if (exact) return exact;

  if (target === 'claude & gpt' || target.includes('claude') || target.includes('gpt')) {
    return (
      pools.find((p) => {
        const k = normalizePoolLookupKey(p?.poolKey || p?.poolLabel || p?.family);
        return k.includes('claude') || k.includes('gpt') || k === 'other';
      }) || null
    );
  }
  return null;
}

function resolvePoolQuotasAtNow(pool, nowMs) {
  if (!pool || typeof pool !== 'object') {
    return { remainingPct: null, weeklyRemainingPct: null };
  }
  let rem5h =
    pool.remainingPct !== null && pool.remainingPct !== undefined && pool.remainingPct !== ''
      ? Number(pool.remainingPct)
      : null;
  if (rem5h !== null && Number.isFinite(rem5h)) {
    const resetMs = pool.resetTime ? Date.parse(pool.resetTime) : NaN;
    if (Number.isFinite(resetMs) && resetMs > 0 && resetMs <= nowMs) {
      rem5h = 100;
    }
    rem5h = Math.max(0, Math.min(100, rem5h));
  } else {
    rem5h = null;
  }

  let remWk =
    pool.weeklyRemainingPct !== null &&
    pool.weeklyRemainingPct !== undefined &&
    pool.weeklyRemainingPct !== ''
      ? Number(pool.weeklyRemainingPct)
      : null;
  if (remWk !== null && Number.isFinite(remWk)) {
    const resetWkMs = pool.weeklyResetTime ? Date.parse(pool.weeklyResetTime) : NaN;
    if (Number.isFinite(resetWkMs) && resetWkMs > 0 && resetWkMs <= nowMs) {
      remWk = 100;
    }
    remWk = Math.max(0, Math.min(100, remWk));
  } else {
    remWk = null;
  }

  return { remainingPct: rem5h, weeklyRemainingPct: remWk };
}

/**
 * 依据自定义策略（余量优先 / 优先级顺序 / 顺序轮询）、订阅等级策略与每账号优先级筛选最优候选账号。
 *
 * @param {{
 *   currentEmail: string,
 *   currentTier: string|number,
 *   activePoolKey: string,
 *   thresholdPct: number,
 *   strategy?: 'quota'|'priority'|'round_robin',
 *   tierPolicy?: 'same_or_higher'|'exact'|'any',
 *   accountPriorities?: Record<string, number>,
 *   accounts: string[],
 *   accountMeta: Record<string, object>,
 *   nowFn?: () => number,
 * }} params
 */
export function selectAutoSwitchCandidate({
  currentEmail,
  currentTier,
  activePoolKey,
  thresholdPct,
  strategy = DEFAULT_AUTO_SWITCH_STRATEGY,
  tierPolicy = DEFAULT_AUTO_SWITCH_TIER_POLICY,
  accountPriorities = {},
  accounts,
  accountMeta,
  nowFn = Date.now,
}) {
  const cleanCurrent = String(currentEmail || '').trim().toLowerCase();
  const safeThreshold = normalizeAutoSwitchThresholdPct(thresholdPct);
  const safeStrategy = normalizeAutoSwitchStrategy(strategy);
  const safeTierPolicy = normalizeAutoSwitchTierPolicy(tierPolicy);
  const safePriorities = normalizeAutoSwitchAccountPriorities(accountPriorities);
  const currentRank =
    typeof currentTier === 'number' ? currentTier : getAccountTierRank(currentTier);
  const cleanPoolKey = String(activePoolKey || '').trim();
  const stats = {
    totalOtherAccounts: 0,
    excludedCount: 0,
    eligibleByTierCount: 0,
    lowerTierCount: 0,
    unknownTierCount: 0,
    lowQuotaCount: 0,
    missingQuotaCount: 0,
  };

  if (safeTierPolicy !== 'any' && !currentRank) {
    return { candidate: null, reasonCode: 'unknown_current_tier', stats };
  }
  if (!cleanPoolKey || cleanPoolKey === 'Unknown') {
    return { candidate: null, reasonCode: 'unknown_active_pool', stats };
  }

  const allNormalized = [];
  const seen = new Set();
  for (const raw of Array.isArray(accounts) ? accounts : []) {
    const em = String(raw || '').trim().toLowerCase();
    if (!em || seen.has(em)) continue;
    seen.add(em);
    allNormalized.push(em);
  }

  const normalizedOthers = allNormalized.filter((em) => em !== cleanCurrent);
  stats.totalOtherAccounts = normalizedOthers.length;
  if (!normalizedOthers.length) {
    return { candidate: null, reasonCode: 'need_more_accounts', stats };
  }

  const ringCandidates = allNormalized
    .map((em, listIndex) => {
      const prio = safePriorities[em] ?? 0;
      return {
        email: em,
        prio,
        priorityRank: prio >= 1 ? prio : 1000,
        listIndex,
      };
    })
    .filter((item) => item.email === cleanCurrent || item.prio !== AUTO_SWITCH_PRIORITY_SKIP)
    .sort((a, b) => a.priorityRank - b.priorityRank || a.listIndex - b.listIndex);

  const curRingIdx = ringCandidates.findIndex((item) => item.email === cleanCurrent);
  const ringLen = ringCandidates.length;
  const rrDistanceByEmail = new Map();
  ringCandidates.forEach((item, idx) => {
    const dist =
      curRingIdx >= 0 && ringLen > 0
        ? (idx - curRingIdx - 1 + ringLen) % ringLen
        : idx;
    rrDistanceByEmail.set(item.email, dist);
  });

  const nowMs = nowFn();
  const eligible = [];

  for (let listIndex = 0; listIndex < normalizedOthers.length; listIndex += 1) {
    const email = normalizedOthers[listIndex];
    const prio = safePriorities[email] ?? 0;
    if (prio === AUTO_SWITCH_PRIORITY_SKIP) {
      stats.excludedCount += 1;
      continue;
    }

    const meta =
      accountMeta && typeof accountMeta === 'object' ? accountMeta[email] || null : null;
    const candRank = getAccountTierRank(meta?.tierName, meta?.tierId, meta?.tier);
    if (safeTierPolicy !== 'any' && !candRank) {
      stats.unknownTierCount += 1;
      continue;
    }
    if (!isTierEligibleForPolicy(currentRank, candRank, safeTierPolicy)) {
      stats.lowerTierCount += 1;
      continue;
    }
    stats.eligibleByTierCount += 1;

    const matchedPool = findMatchingPoolForKey(meta?.pools, cleanPoolKey);
    if (!matchedPool) {
      stats.missingQuotaCount += 1;
      continue;
    }
    const { remainingPct, weeklyRemainingPct } = resolvePoolQuotasAtNow(matchedPool, nowMs);
    if (remainingPct === null) {
      stats.missingQuotaCount += 1;
      continue;
    }
    const minRequiredPct = Math.max(1, safeThreshold);
    const has5hRoom = remainingPct > safeThreshold && remainingPct >= minRequiredPct;
    const hasWeeklyRoom = weeklyRemainingPct === null || weeklyRemainingPct > 0;
    if (!has5hRoom || !hasWeeklyRoom) {
      stats.lowQuotaCount += 1;
      continue;
    }

    eligible.push({
      email,
      tierRank: candRank,
      tier: String(meta?.tier || ''),
      tierName: String(meta?.tierName || ''),
      remainingPct,
      weeklyRemainingPct,
      tierDelta: currentRank > 0 && candRank > 0 ? candRank - currentRank : 0,
      priority: prio,
      priorityRank: prio >= 1 ? prio : 1000,
      listIndex,
      rrDistance: rrDistanceByEmail.get(email) ?? listIndex,
    });
  }

  if (!eligible.length) {
    const reasonCode =
      stats.excludedCount === stats.totalOtherAccounts
        ? 'all_excluded'
        : stats.eligibleByTierCount === 0
          ? 'no_eligible_tier'
          : 'no_eligible_quota';
    return { candidate: null, reasonCode, stats };
  }

  eligible.sort((a, b) => {
    if (safeStrategy === 'round_robin') {
      if (a.rrDistance !== b.rrDistance) return a.rrDistance - b.rrDistance;
      return a.listIndex - b.listIndex;
    }
    if (safeStrategy === 'priority') {
      if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
      const remDiff = b.remainingPct - a.remainingPct;
      if (Math.abs(remDiff) > 1) return remDiff;
      if (a.tierDelta !== b.tierDelta) return a.tierDelta - b.tierDelta;
      const wkA = a.weeklyRemainingPct ?? 100;
      const wkB = b.weeklyRemainingPct ?? 100;
      if (wkB !== wkA) return wkB - wkA;
      return a.listIndex - b.listIndex;
    }
    // 'quota'
    const remDiff = b.remainingPct - a.remainingPct;
    if (Math.abs(remDiff) > 1) return remDiff;
    if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
    if (a.tierDelta !== b.tierDelta) return a.tierDelta - b.tierDelta;
    if (remDiff !== 0) return remDiff;
    const wkA = a.weeklyRemainingPct ?? 100;
    const wkB = b.weeklyRemainingPct ?? 100;
    if (wkB !== wkA) return wkB - wkA;
    return a.listIndex - b.listIndex;
  });

  return { candidate: eligible[0], reasonCode: 'ok', stats };
}

const CHAT_DOM_HELPERS_SOURCE = `
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const EXCLUDED_IDS = new Set([
    'ag-usage-monitor-capsule',
    'ag-usage-monitor-topbar-actions',
    'ag-usage-monitor-portal',
    'agy-kuromi-suite-stage',
  ]);
  const EXCLUDED_ANCESTOR_SEL = [
    '#ag-usage-monitor-capsule',
    '#ag-usage-monitor-topbar-actions',
    '#ag-usage-monitor-portal',
    '#agy-kuromi-suite-stage',
    '.quick-input-widget',
    '.suggest-widget',
    '.find-widget',
    '.scm-editor',
    '.search-view',
    '[data-testid*="settings" i]',
    '.monaco-dialog-box',
  ].join(', ');
  const QUOTA_BANNER_RE =
    /Your quota for\\s+.+?\\s+has been reached|Your plan's baseline quota will refresh on|You have used all of your\\s+.+?\\s+limit|Switch to another available model to continue|配额已达上限|基础配额将于|已用完所有.+?限额|已到达配额上限|请切换至其他可用模型/i;
  const STOP_BTN_RE =
    /^(?:stop|cancel|abort|停止|取消)$|stop\\s*(?:generation|generating|response|run)|cancel\\s*(?:generation|run)|停止生成|取消生成|终止对话/i;
  const VOICE_BTN_RE = /voice|mic|microphone|dictat|语音|麦克风/i;
  const MODEL_TEXT_RE =
    /gemini|claude|gpt|opus|sonnet|haiku|carbon|argon|neon|orchestrator|编排器|select model|选择模型/i;

  function normModel(raw) {
    let text = String(raw || '')
      .replace(/[\\u200B-\\u200D\\uFEFF]/g, '')
      .replace(/^[⌃⌄▾▴∨∧^<>›‹+\\s]+|[⌃⌄▾▴∨∧^<>›‹\\s]+$/g, '')
      .trim();
    if (!text) return '';
    return text
      .replace(/^select model,\\s*current:\\s*/i, '')
      .replace(/^选择模型[，,]\\s*当前[：:]\\s*/i, '')
      .replace(/^编排器\\s*\\(/i, 'orchestrator (')
      .replace(/\\(\\s*(?:极高|超高|extra\\s*high)\\s*\\)/gi, '(extra high)')
      .replace(/\\(\\s*(?:最大|max)\\s*\\)/gi, '(max)')
      .replace(/\\(\\s*(?:高|high)\\s*\\)/gi, '(high)')
      .replace(/\\(\\s*(?:中等?|medium)\\s*\\)/gi, '(medium)')
      .replace(/\\(\\s*(?:低|low)\\s*\\)/gi, '(low)')
      .replace(/\\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function stripEffort(norm) {
    return normModel(norm).replace(/\\s*\\([^)]*\\)\\s*$/, '').trim();
  }

  function stripModelPrefix(raw) {
    return String(raw || '')
      .replace(/[\\u200B-\\u200D\\uFEFF]/g, '')
      .replace(/^Select model,\\s*current:\\s*/i, '')
      .replace(/^选择模型[，,]\\s*当前[：:]\\s*/i, '')
      .replace(/^[⌃⌄▾▴∨∧^<>›‹+\\s]+|[⌃⌄▾▴∨∧^<>›‹\\s]+$/g, '')
      .replace(/\\s+/g, ' ')
      .trim();
  }

  function isExcludedNode(el) {
    if (!el || el.nodeType !== 1) return true;
    if (EXCLUDED_IDS.has(el.id)) return true;
    try {
      if (typeof el.closest === 'function' && el.closest(EXCLUDED_ANCESTOR_SEL)) return true;
    } catch {}
    return false;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return false;
    try {
      const cs = window.getComputedStyle(el);
      if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) {
        return false;
      }
      const r = el.getBoundingClientRect();
      return Boolean(r && r.width > 0 && r.height > 0);
    } catch {
      return false;
    }
  }

  function extractCascadeId(preferredId) {
    const pm = String(window.location?.pathname || '').match(/^\\/c\\/([a-f0-9-]{36})(?:\\/|$)/i);
    if (pm && UUID_RE.test(pm[1])) return pm[1];
    const views = Array.from(document.querySelectorAll('[data-testid="conversation-view"][data-cascade-id]'));
    const visible = views.filter((v) => !v.hasAttribute('hidden') && isVisible(v));
    if (preferredId) {
      const matched = visible.find((v) => String(v.getAttribute('data-cascade-id') || '').toLowerCase() === preferredId.toLowerCase());
      if (matched) return String(matched.getAttribute('data-cascade-id') || '');
    }
    const active = document.activeElement;
    if (active) {
      const focused = visible.find((v) => v.contains(active));
      if (focused) return String(focused.getAttribute('data-cascade-id') || '');
    }
    if (visible.length) return String(visible[0].getAttribute('data-cascade-id') || '');
    const selectedRow = document.querySelector('[data-testid^="conversation-row-"][data-selected="true"][data-cascade-id]');
    const rowCid = String(selectedRow?.getAttribute('data-cascade-id') || '');
    return UUID_RE.test(rowCid) ? rowCid : '';
  }

  function findChatEditor(cascadeId) {
    const selectors = [
      '[data-lexical-editor="true"]',
      '.ProseMirror[contenteditable="true"]',
      '[contenteditable="true"][role="textbox"]',
      '[contenteditable="true"]',
      'textarea',
    ];
    const seen = new Set();
    const scored = [];
    for (const sel of selectors) {
      let list = [];
      try { list = document.querySelectorAll(sel); } catch { list = []; }
      for (const el of list) {
        if (!el || seen.has(el)) continue;
        seen.add(el);
        if (isExcludedNode(el) || !isVisible(el)) continue;
        const r = el.getBoundingClientRect();
        if (!r || r.width < 80 || r.height < 12 || r.height > 540) continue;
        let score = Math.min(1200, r.width) + Math.max(0, r.bottom) * 0.25;
        if (el.getAttribute('data-lexical-editor') === 'true' || el.classList.contains('ProseMirror')) {
          score += 300;
        }
        if (cascadeId) {
          const view = el.closest?.('[data-cascade-id]');
          const vCid = String(view?.getAttribute?.('data-cascade-id') || '');
          if (vCid) score += vCid.toLowerCase() === cascadeId.toLowerCase() ? 4000 : -2000;
        }
        if (document.activeElement && (el === document.activeElement || el.contains(document.activeElement))) {
          score += 1000;
        }
        scored.push({ el, score });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored[0]?.el || null;
  }

  function getEditorText(editorEl) {
    if (!editorEl) return '';
    const tag = String(editorEl.tagName || '').toLowerCase();
    const raw = tag === 'textarea' || tag === 'input'
      ? String(editorEl.value || '')
      : String(editorEl.innerText || editorEl.textContent || '');
    return raw.replace(/[\\u200B-\\u200D\\uFEFF]/g, '').trim();
  }

  function isBtnDisabled(btn) {
    if (!btn) return true;
    return Boolean(
      btn.disabled ||
      btn.getAttribute('aria-disabled') === 'true' ||
      btn.hasAttribute('data-disabled')
    );
  }

  function readModelButtonMeta(btn) {
    if (!btn) return { raw: '', label: '' };
    const aria = String(btn.getAttribute('aria-label') || '').trim();
    const txt = String(btn.innerText || btn.textContent || '').replace(/\\s+/g, ' ').trim();
    const raw = /^select model|^选择模型/i.test(aria) ? aria : (txt || aria);
    return { raw, label: stripModelPrefix(raw) };
  }

  function findModelSelectorButton(composerCard, editorEl) {
    const scope = composerCard || document.querySelector('[data-main-content-body]') || document.body;
    if (!scope) return null;
    const btns = Array.from(scope.querySelectorAll('button, [role="button"], [aria-haspopup]')).filter(
      (b) => b && b !== editorEl && !editorEl?.contains(b) && !isExcludedNode(b) && isVisible(b)
    );
    const byTestId = btns.find((b) => /model-selector/i.test(String(b.getAttribute('data-testid') || '')));
    if (byTestId) return byTestId;
    const byAria = btns.find((b) => /select model|选择模型/i.test(String(b.getAttribute('aria-label') || '')));
    if (byAria) return byAria;
    return (
      btns.find((b) => {
        const meta = readModelButtonMeta(b);
        return Boolean(meta.label && MODEL_TEXT_RE.test(meta.label));
      }) || null
    );
  }

  function findComposerCard(editorEl) {
    if (!editorEl) return null;
    let cur = editorEl.parentElement;
    let fallback = null;
    for (let depth = 0; depth < 10 && cur && cur !== document.body; depth += 1) {
      const r = cur.getBoundingClientRect();
      if (r && r.height > 720) break;
      if (r && r.width >= 180 && r.height >= 40) {
        fallback = cur;
        const btns = cur.querySelectorAll('button, [role="button"]');
        if (btns.length >= 2 && findModelSelectorButton(cur, editorEl)) {
          return cur;
        }
      }
      cur = cur.parentElement;
    }
    return fallback || editorEl.parentElement;
  }

  function detectStopButton(composerCard) {
    const scope = composerCard || document.querySelector('[data-main-content-body]') || document.body;
    if (!scope) return false;
    const btns = scope.querySelectorAll('button, [role="button"]');
    for (const btn of btns) {
      if (isExcludedNode(btn) || !isVisible(btn) || isBtnDisabled(btn)) continue;
      const meta = [
        btn.getAttribute('data-testid') || '',
        btn.getAttribute('aria-label') || '',
        btn.getAttribute('title') || '',
        btn.textContent || '',
      ]
        .join(' ')
        .trim();
      if (!meta || VOICE_BTN_RE.test(meta)) continue;
      if (STOP_BTN_RE.test(meta)) return true;
    }
    return false;
  }

  function detectQuotaBanner() {
    const root = document.querySelector('[data-main-content-body]') || document.body;
    if (!root) return false;
    const nodes = root.querySelectorAll('[role="alert"], [class*="banner" i], [class*="quota" i], [class*="limit" i], [class*="callout" i]');
    let checked = 0;
    for (const el of nodes) {
      if (checked > 160) break;
      if (isExcludedNode(el) || !isVisible(el)) continue;
      if (el.closest && el.closest('[data-testid="agent-response"], .agy-user-bubble, [data-author="user"], pre, code')) continue;
      const t = String(el.textContent || '').trim();
      if (!t || t.length > 360) continue;
      checked += 1;
      if (QUOTA_BANNER_RE.test(t)) return true;
    }
    return false;
  }

  function findSendButton(composerCard, editorEl) {
    const scope = composerCard || document.querySelector('[data-main-content-body]') || document.body;
    if (!scope) return null;
    const btns = Array.from(scope.querySelectorAll('button, [role="button"]')).filter(
      (b) => b && b !== editorEl && !editorEl?.contains(b) && !isExcludedNode(b) && isVisible(b)
    );
    const tagged = btns.find((b) => b.getAttribute('data-kuromi-send-btn') === '1' && !isBtnDisabled(b));
    if (tagged) return tagged;
    for (const btn of btns) {
      if (isBtnDisabled(btn)) continue;
      const tid = String(btn.getAttribute('data-testid') || '').toLowerCase();
      const aria = String(btn.getAttribute('aria-label') || btn.getAttribute('title') || '').toLowerCase();
      const joined = tid + ' ' + aria;
      if (STOP_BTN_RE.test(joined) || VOICE_BTN_RE.test(joined)) continue;
      if (/send|submit|发送|提交/i.test(joined)) return btn;
    }
    return btns.find((b) => String(b.getAttribute('type') || '').toLowerCase() === 'submit' && !isBtnDisabled(b)) || null;
  }
`;

/**
 * 构建用于探测本地聊天窗口状态的 CDP 表达式。
 *
 * @param {string} [expectedCascadeId='']
 * @returns {string}
 */
export function buildInspectChatWindowExpr(expectedCascadeId = '') {
  return `(() => {
    try {
      ${CHAT_DOM_HELPERS_SOURCE}
      const cascadeId = extractCascadeId(${JSON.stringify(String(expectedCascadeId || ''))});
      const editorEl = findChatEditor(cascadeId);
      const composerCard = findComposerCard(editorEl);
      const modelBtn = findModelSelectorButton(composerCard, editorEl);
      const modelMeta = readModelButtonMeta(modelBtn);
      return {
        ok: true,
        cascadeId,
        hasEditor: Boolean(editorEl),
        hasDraftText: getEditorText(editorEl).length > 0,
        isStreamingOrBusy: detectStopButton(composerCard),
        hasQuotaBanner: detectQuotaBanner(),
        modelSelectorFound: Boolean(modelBtn),
        currentModelRaw: modelMeta.raw,
        currentModelLabel: modelMeta.label,
      };
    } catch (err) {
      return {
        ok: false,
        reason: 'inspect_error',
        error: err && err.message ? String(err.message) : 'inspect failed',
      };
    }
  })()`;
}

/**
 * 构建在热切完成后核验同模型并填入自定义文本发送的 CDP 异步表达式。
 *
 * @param {{ expectedCascadeId?: string, expectedModelLabel?: string, promptText?: string }} params
 * @returns {string}
 */
export function buildVerifyModelAndSendExpr({
  expectedCascadeId = '',
  expectedModelLabel = '',
  promptText = DEFAULT_AUTO_SWITCH_PROMPT_TEXT,
} = {}) {
  const safePrompt = normalizeAutoSwitchPromptText(promptText);
  return `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    try {
      ${CHAT_DOM_HELPERS_SOURCE}
      const expectedCid = ${JSON.stringify(String(expectedCascadeId || ''))};
      const expectedModel = ${JSON.stringify(String(expectedModelLabel || ''))};
      const promptText = ${JSON.stringify(safePrompt)};

      const liveCid = extractCascadeId(expectedCid);
      if (expectedCid && liveCid && liveCid.toLowerCase() !== expectedCid.toLowerCase()) {
        return { ok: false, reason: 'conversation_changed', cascadeId: liveCid };
      }

      const editorEl = findChatEditor(expectedCid || liveCid);
      if (!editorEl) {
        return { ok: false, reason: 'editor_not_found', cascadeId: liveCid };
      }
      const composerCard = findComposerCard(editorEl);
      if (detectStopButton(composerCard)) {
        return { ok: false, reason: 'conversation_running', cascadeId: liveCid };
      }
      if (getEditorText(editorEl).length > 0) {
        return { ok: false, reason: 'draft_present', cascadeId: liveCid };
      }

      let modelBtn = findModelSelectorButton(composerCard, editorEl);
      let modelMeta = readModelButtonMeta(modelBtn);
      let modelRestored = false;
      const normExpected = normModel(expectedModel);
      const baseExpected = stripEffort(normExpected);

      if (normExpected) {
        if (!modelBtn) {
          return { ok: false, reason: 'model_selector_missing', cascadeId: liveCid };
        }
        const normCurrent = normModel(modelMeta.label);
        if (normCurrent !== normExpected) {
          modelBtn.click();
          let items = [];
          for (let i = 0; i < 10; i += 1) {
            await sleep(90);
            const rawItems = Array.from(
              document.querySelectorAll(
                '[role="menuitem"], [role="option"], [role="menuitemradio"], [data-base-ui-portal] [role="menuitem"], [data-base-ui-portal] button, .agy-overlay [role="menuitem"], [data-radix-collection-item], [data-radix-menu-content] button, [data-radix-popper-content-wrapper] button'
              )
            );
            items = rawItems.filter(
              (item) =>
                item &&
                composerCard &&
                !composerCard.contains(item) &&
                !isExcludedNode(item) &&
                isVisible(item)
            );
            if (items.length > 0) break;
          }

          const enabledItems = items.filter((item) => !isBtnDisabled(item));
          let matchedItem =
            enabledItems.find((item) => normModel(item.innerText || item.textContent || item.getAttribute('aria-label') || '') === normExpected) ||
            (baseExpected
              ? enabledItems.find(
                  (item) => stripEffort(item.innerText || item.textContent || item.getAttribute('aria-label') || '') === baseExpected
                )
              : null);

          if (!matchedItem) {
            try {
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
              modelBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
            } catch {}
            return {
              ok: false,
              reason: 'model_unavailable',
              cascadeId: liveCid,
              currentModelLabel: modelMeta.label,
              expectedModelLabel: expectedModel,
            };
          }

          matchedItem.click();
          await sleep(320);
          modelBtn = findModelSelectorButton(composerCard, editorEl);
          modelMeta = readModelButtonMeta(modelBtn);
          const normAfter = normModel(modelMeta.label);
          if (normAfter !== normExpected && stripEffort(normAfter) !== baseExpected) {
            return {
              ok: false,
              reason: 'model_switch_failed',
              cascadeId: liveCid,
              currentModelLabel: modelMeta.label,
              expectedModelLabel: expectedModel,
            };
          }
          modelRestored = true;
        }
      }

      if (detectStopButton(composerCard)) {
        return { ok: false, reason: 'conversation_running', cascadeId: liveCid };
      }
      if (getEditorText(editorEl).length > 0) {
        return { ok: false, reason: 'draft_present', cascadeId: liveCid };
      }

      editorEl.focus();
      const tag = String(editorEl.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'input') {
        const proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(editorEl, promptText);
        else editorEl.value = promptText;
        editorEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: promptText, inputType: 'insertText' }));
        editorEl.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        try {
          const sel = window.getSelection();
          if (sel) {
            const range = document.createRange();
            range.selectNodeContents(editorEl);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        } catch {}
        try {
          document.execCommand('insertText', false, promptText);
        } catch {}
        await sleep(120);
        if (!getEditorText(editorEl)) {
          try {
            editorEl.dispatchEvent(
              new InputEvent('beforeinput', {
                bubbles: true,
                cancelable: true,
                inputType: 'insertText',
                data: promptText,
              })
            );
          } catch {}
        }
        await sleep(80);
        if (!getEditorText(editorEl) && typeof DataTransfer === 'function' && typeof ClipboardEvent === 'function') {
          try {
            const dt = new DataTransfer();
            dt.setData('text/plain', promptText);
            editorEl.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
          } catch {}
          await sleep(80);
        }
      }

      if (!getEditorText(editorEl)) {
        return { ok: false, reason: 'editor_insert_failed', cascadeId: liveCid };
      }

      await sleep(160);
      const sendBtn = findSendButton(composerCard, editorEl);
      let submittedVia = '';
      if (sendBtn && !isBtnDisabled(sendBtn)) {
        sendBtn.click();
        submittedVia = 'button';
      } else {
        editorEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        editorEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        submittedVia = 'enter';
      }

      await sleep(450);
      const remainingText = getEditorText(editorEl);
      const nowBusy = detectStopButton(composerCard);
      if (remainingText && !nowBusy) {
        return {
          ok: false,
          reason: 'send_not_confirmed',
          cascadeId: liveCid,
          submittedVia,
        };
      }

      return {
        ok: true,
        sent: true,
        cascadeId: liveCid,
        modelMatched: true,
        modelRestored,
        modelLabel: modelMeta.label || expectedModel,
        submittedVia,
      };
    } catch (err) {
      return {
        ok: false,
        reason: 'send_exception',
        error: err && err.message ? String(err.message) : 'send failed',
      };
    }
  })()`;
}

/**
 * 创建 5h 限额自动热切换与续聊后台协调器。
 *
 * @param {{
 *   platform?: string,
 *   loadSettings: () => object,
 *   getTelemetry: (cascadeId?: string, force?: boolean) => Promise<object|null>,
 *   rpc: (method: string, body?: object, timeoutMs?: number) => Promise<object|null>,
 *   accountAction: (data: object) => Promise<object>,
 *   getAccountMeta: () => Record<string, object>,
 *   recordAccountMeta: (meta: object) => void,
 *   clearTelemetryMemo: () => void,
 *   refreshOfficialQuota: (email: string) => Promise<object|null>,
 *   evalChatWindow: (expr: string, opts?: object) => Promise<object>,
 *   isLeaderActive?: () => boolean,
 *   delayFn?: (ms: number) => Promise<void>,
 *   nowFn?: () => number,
 *   pollIntervalMs?: number,
 *   cooldownMs?: number,
 *   blockedBackoffMs?: number,
 *   stabilityDelayMs?: number,
 *   postSwitchWaitMs?: number,
 *   quotaCacheMaxAgeMs?: number,
 *   activeWindowMs?: number,
 *   confirmPollAttempts?: number,
 *   confirmPollIntervalMs?: number,
 * }} deps
 */
export function createAutoSwitchCoordinator(deps) {
  const {
    platform = process.platform,
    loadSettings,
    getTelemetry,
    rpc,
    accountAction,
    getAccountMeta,
    recordAccountMeta,
    clearTelemetryMemo,
    refreshOfficialQuota,
    evalChatWindow,
    isLeaderActive = () => true,
    delayFn = (ms) => new Promise((r) => setTimeout(r, ms)),
    nowFn = Date.now,
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    cooldownMs = DEFAULT_COOLDOWN_MS,
    blockedBackoffMs = DEFAULT_BLOCKED_BACKOFF_MS,
    stabilityDelayMs = DEFAULT_STABILITY_DELAY_MS,
    postSwitchWaitMs = DEFAULT_POST_SWITCH_WAIT_MS,
    quotaCacheMaxAgeMs = DEFAULT_QUOTA_CACHE_MAX_AGE_MS,
    activeWindowMs = DEFAULT_ACTIVE_WINDOW_MS,
    confirmPollAttempts = DEFAULT_CONFIRM_POLL_ATTEMPTS,
    confirmPollIntervalMs = DEFAULT_CONFIRM_POLL_INTERVAL_MS,
  } = deps || {};

  let started = false;
  let timer = null;
  let inFlight = null;
  let handledSnapshotKey = '';
  let lastQuotaBannerProbeAtMs = 0;
  const lastSeenRunningByCascade = new Map();

  let status = {
    enabled: false,
    phase: 'disabled',
    reasonCode: '',
    strategy: DEFAULT_AUTO_SWITCH_STRATEGY,
    tierPolicy: DEFAULT_AUTO_SWITCH_TIER_POLICY,
    activePoolKey: '',
    remainingPct: null,
    thresholdPct: 0,
    currentEmail: '',
    targetEmail: '',
    modelLabel: '',
    cooldownUntilMs: 0,
    updatedAtMs: 0,
    lastSwitch: null,
  };

  function setStatus(patch) {
    status = {
      ...status,
      ...patch,
      updatedAtMs: nowFn(),
    };
  }

  function getStatus() {
    return {
      ...status,
      lastSwitch: status.lastSwitch ? { ...status.lastSwitch } : null,
    };
  }

  function getActivePoolFromTelemetry(tel) {
    const activePool = tel?.quotas?.activePool || null;
    const poolKey = String(activePool?.poolKey || '').trim();
    const has5h = Boolean(activePool?.has5h);
    const remRaw = activePool?.remainingPct;
    const remainingPct =
      remRaw !== null && remRaw !== undefined && Number.isFinite(Number(remRaw))
        ? Math.max(0, Math.min(100, Number(remRaw)))
        : null;
    return { poolKey, has5h, remainingPct };
  }

  function isConversationRecentlyActive(tel, cascadeId, hasQuotaBanner, now) {
    if (hasQuotaBanner) return true;
    const cid = String(cascadeId || '').trim();
    if (!cid) return false;
    const seenAt = Number(lastSeenRunningByCascade.get(cid) || 0);
    if (seenAt > 0 && now - seenAt <= activeWindowMs) return true;
    const convRow = Array.isArray(tel?.conversations)
      ? tel.conversations.find((c) => String(c?.cascadeId || '') === cid)
      : null;
    const modMs = Number(convRow?.lastModifiedMs || 0);
    return modMs > 0 && now - modMs <= activeWindowMs;
  }

  function resolveTelemetryStepCount(tel) {
    return Number(
      tel?.activeConversation?.totalStepsAllAgents ?? tel?.activeConversation?.stepCount ?? 0
    );
  }

  function resolveSnapshotKey(tel, cascadeId, currentEmail, poolState) {
    return `${cascadeId}|${currentEmail}|${resolveTelemetryStepCount(tel)}|${poolState.poolKey}`;
  }

  async function refreshStaleCandidateQuotas(otherEmails, metaStore, now) {
    for (const email of otherEmails) {
      const meta = metaStore?.[email] || null;
      const updatedAt = Number(meta?.updatedAt || 0);
      const hasPools = Array.isArray(meta?.pools) && meta.pools.length > 0;
      const hasTier = getAccountTierRank(meta?.tierName, meta?.tierId, meta?.tier) > 0;
      if (hasPools && hasTier && now - updatedAt <= quotaCacheMaxAgeMs) {
        continue;
      }
      const qRes = await accountAction({ action: 'quota', email }).catch(() => null);
      if (qRes && !qRes.error) {
        recordAccountMeta({
          email,
          tier: qRes.tier || '',
          tierId: qRes.tierId || '',
          tierName: qRes.tierName || '',
          pools: qRes.pools || [],
        });
      }
    }
  }

  async function confirmHotSwitch(targetEmail) {
    const cleanTarget = String(targetEmail || '').trim().toLowerCase();
    for (let attempt = 0; attempt < confirmPollAttempts; attempt += 1) {
      await delayFn(confirmPollIntervalMs);
      await rpc('GetAuthStatus', {}, 1500).catch(() => null);
      const userRes = await rpc('GetUserStatus', {}, 1500).catch(() => null);
      const liveEmail = normalizeAccountEmail(userRes?.userStatus?.email);
      if (liveEmail === cleanTarget) {
        return true;
      }
    }
    return false;
  }

  async function runCheckOnce({ manual = false } = {}) {
    if (inFlight) return inFlight;
    inFlight = (async () => {
      const settings = loadSettings() || {};
      const enabled = normalizeAutoSwitchEnabled(settings.autoSwitchEnabled);
      const thresholdPct = normalizeAutoSwitchThresholdPct(settings.autoSwitchThresholdPct);
      const promptText = normalizeAutoSwitchPromptText(settings.autoSwitchPromptText);
      const strategy = normalizeAutoSwitchStrategy(settings.autoSwitchStrategy);
      const tierPolicy = normalizeAutoSwitchTierPolicy(settings.autoSwitchTierPolicy);
      const accountPriorities = normalizeAutoSwitchAccountPriorities(
        settings.autoSwitchAccountPriorities
      );

      if (!enabled) {
        setStatus({
          enabled: false,
          phase: 'disabled',
          reasonCode: '',
          strategy,
          tierPolicy,
          thresholdPct,
          targetEmail: '',
        });
        return getStatus();
      }

      if (platform !== 'win32') {
        setStatus({
          enabled: true,
          phase: 'blocked',
          reasonCode: 'unsupported',
          strategy,
          tierPolicy,
          thresholdPct,
          targetEmail: '',
        });
        return getStatus();
      }

      if (!manual && !isLeaderActive()) {
        setStatus({
          enabled: true,
          phase: 'monitoring',
          reasonCode: 'follower_standby',
          strategy,
          tierPolicy,
          thresholdPct,
        });
        return getStatus();
      }

      const now = nowFn();
      if (!manual && status.cooldownUntilMs > now) {
        return getStatus();
      }

      let tel = await getTelemetry('', false).catch(() => null);
      const currentEmail = normalizeAccountEmail(tel?.account?.email);
      if (!tel || tel?.account?.status !== 'signedIn' || !currentEmail) {
        setStatus({
          enabled: true,
          phase: 'monitoring',
          reasonCode: 'signed_out',
          strategy,
          tierPolicy,
          thresholdPct,
          currentEmail: '',
          targetEmail: '',
        });
        return getStatus();
      }

      const cascadeId = String(tel?.activeConversation?.cascadeId || '').trim();
      const convRunning = Boolean(tel?.activeConversation?.isRunning);
      if (cascadeId && convRunning) {
        lastSeenRunningByCascade.set(cascadeId, now);
      }

      let poolState = getActivePoolFromTelemetry(tel);
      const baseUpdate = {
        enabled: true,
        strategy,
        tierPolicy,
        thresholdPct,
        currentEmail,
        activePoolKey: poolState.poolKey,
        remainingPct: poolState.remainingPct,
        targetEmail: '',
      };

      const isBelowThreshold =
        poolState.has5h &&
        poolState.remainingPct !== null &&
        poolState.remainingPct <= thresholdPct;
      const seenRunningRecently =
        Boolean(cascadeId) &&
        Number(lastSeenRunningByCascade.get(cascadeId) || 0) > 0 &&
        now - Number(lastSeenRunningByCascade.get(cascadeId) || 0) <= 3 * 60_000;
      const shouldProbeWindowForBanner =
        manual ||
        isBelowThreshold ||
        status.phase === 'waiting_turn_end' ||
        (!convRunning &&
          seenRunningRecently &&
          now - lastQuotaBannerProbeAtMs >= 10_000);

      if (!shouldProbeWindowForBanner) {
        setStatus({
          ...baseUpdate,
          phase: 'monitoring',
          reasonCode: 'quota_sufficient',
        });
        return getStatus();
      }

      if (!isBelowThreshold && !manual) {
        lastQuotaBannerProbeAtMs = now;
      }

      const inspectRes = await evalChatWindow(buildInspectChatWindowExpr(cascadeId), {
        preferredCascadeId: cascadeId,
        timeoutMs: 5000,
      }).catch(() => ({ ok: false, reason: 'eval_failed' }));
      const win = inspectRes?.ok && inspectRes.value?.ok ? inspectRes.value : null;

      if (win?.hasQuotaBanner && !isBelowThreshold) {
        clearTelemetryMemo();
        await refreshOfficialQuota(currentEmail).catch(() => null);
        const refreshedTel = await getTelemetry(cascadeId, true).catch(() => null);
        if (refreshedTel) {
          tel = refreshedTel;
          poolState = getActivePoolFromTelemetry(tel);
          baseUpdate.activePoolKey = poolState.poolKey;
          baseUpdate.remainingPct = poolState.remainingPct;
        }
      }

      const officialConfirmedSufficient =
        poolState.has5h &&
        poolState.remainingPct !== null &&
        poolState.remainingPct > thresholdPct;
      const effectiveTrigger =
        (poolState.has5h &&
          poolState.remainingPct !== null &&
          poolState.remainingPct <= thresholdPct) ||
        (Boolean(win?.hasQuotaBanner) && !officialConfirmedSufficient);

      if (!effectiveTrigger) {
        setStatus({
          ...baseUpdate,
          phase: 'monitoring',
          reasonCode: 'quota_sufficient',
        });
        return getStatus();
      }

      const targetCascadeId = String(win?.cascadeId || cascadeId || '').trim();
      if (!targetCascadeId) {
        setStatus({
          ...baseUpdate,
          phase: 'monitoring',
          reasonCode: 'no_active_conversation',
        });
        return getStatus();
      }

      const snapKey = resolveSnapshotKey(tel, targetCascadeId, currentEmail, poolState);
      if (!manual && handledSnapshotKey === snapKey) {
        setStatus({
          ...baseUpdate,
          phase: 'cooldown',
          reasonCode: status.reasonCode || 'already_handled',
        });
        return getStatus();
      }

      if (!manual && !isConversationRecentlyActive(tel, targetCascadeId, Boolean(win?.hasQuotaBanner), now)) {
        setStatus({
          ...baseUpdate,
          phase: 'monitoring',
          reasonCode: 'idle_conversation',
        });
        return getStatus();
      }

      if (!win) {
        setStatus({
          ...baseUpdate,
          phase: 'blocked',
          reasonCode: inspectRes?.reason || 'cdp_unavailable',
          cooldownUntilMs: manual ? 0 : now + blockedBackoffMs,
        });
        return getStatus();
      }

      if (convRunning || win.isStreamingOrBusy) {
        setStatus({
          ...baseUpdate,
          phase: 'waiting_turn_end',
          reasonCode: 'waiting_turn_end',
        });
        return getStatus();
      }

      if (win.hasDraftText) {
        setStatus({
          ...baseUpdate,
          phase: 'blocked',
          reasonCode: 'draft_present',
        });
        return getStatus();
      }

      if (stabilityDelayMs > 0) {
        await delayFn(stabilityDelayMs);
        const recheckTel = await getTelemetry(targetCascadeId, false).catch(() => null);
        const recheckEmail = normalizeAccountEmail(recheckTel?.account?.email);
        const recheckPool = getActivePoolFromTelemetry(recheckTel);
        if (!recheckTel || recheckEmail !== currentEmail) {
          setStatus({
            ...baseUpdate,
            phase: 'monitoring',
            reasonCode: 'account_changed_externally',
          });
          return getStatus();
        }
        if (recheckTel?.activeConversation?.isRunning) {
          setStatus({
            ...baseUpdate,
            phase: 'waiting_turn_end',
            reasonCode: 'waiting_turn_end',
          });
          return getStatus();
        }
        const recheckInspect = await evalChatWindow(
          buildInspectChatWindowExpr(targetCascadeId),
          { preferredCascadeId: targetCascadeId, timeoutMs: 5000 }
        ).catch(() => null);
        const recheckWin =
          recheckInspect?.ok && recheckInspect.value?.ok ? recheckInspect.value : null;
        if (recheckWin?.isStreamingOrBusy) {
          setStatus({
            ...baseUpdate,
            phase: 'waiting_turn_end',
            reasonCode: 'waiting_turn_end',
          });
          return getStatus();
        }
        if (recheckWin?.hasDraftText) {
          setStatus({
            ...baseUpdate,
            phase: 'blocked',
            reasonCode: 'draft_present',
          });
          return getStatus();
        }
        if (recheckPool.remainingPct !== null) {
          poolState = recheckPool;
          baseUpdate.remainingPct = poolState.remainingPct;
          baseUpdate.activePoolKey = poolState.poolKey;
        }
      }

      setStatus({
        ...baseUpdate,
        phase: 'checking_accounts',
        reasonCode: 'checking_accounts',
      });

      const listRes = await accountAction({ action: 'list' }).catch(() => null);
      const savedAccounts = Array.isArray(listRes?.accounts) ? listRes.accounts : [];
      const otherAccounts = savedAccounts
        .map((e) => normalizeAccountEmail(e))
        .filter((e) => e && e !== currentEmail);

      await refreshStaleCandidateQuotas(otherAccounts, getAccountMeta(), nowFn());
      const latestMeta = getAccountMeta();

      const currentRank = getAccountTierRank(
        tel?.account?.tierName,
        tel?.account?.tierId,
        tel?.account?.planName,
        latestMeta?.[currentEmail]?.tierName,
        latestMeta?.[currentEmail]?.tierId,
        latestMeta?.[currentEmail]?.tier
      );

      const selection = selectAutoSwitchCandidate({
        currentEmail,
        currentTier: currentRank,
        activePoolKey: poolState.poolKey,
        thresholdPct,
        strategy,
        tierPolicy,
        accountPriorities,
        accounts: savedAccounts,
        accountMeta: latestMeta,
        nowFn,
      });

      if (!selection.candidate) {
        setStatus({
          ...baseUpdate,
          phase: 'blocked',
          reasonCode: selection.reasonCode,
          cooldownUntilMs: nowFn() + blockedBackoffMs,
        });
        return getStatus();
      }

      const candidate = selection.candidate;
      const expectedModelLabel = String(
        win.currentModelLabel || tel?.activeConversation?.activeModelLabel || ''
      ).trim();

      setStatus({
        ...baseUpdate,
        phase: 'switching',
        reasonCode: 'switching',
        targetEmail: candidate.email,
        modelLabel: expectedModelLabel,
      });

      const switchRes = await accountAction({
        action: 'switch',
        email: candidate.email,
        ...(currentEmail ? { activeEmail: currentEmail } : {}),
      }).catch(
        (err) => ({ error: err?.message || 'storeFailed' })
      );
      if (!switchRes || switchRes.error) {
        setStatus({
          ...baseUpdate,
          phase: 'error',
          reasonCode: switchRes?.error || 'storeFailed',
          targetEmail: candidate.email,
          cooldownUntilMs: nowFn() + blockedBackoffMs,
        });
        return getStatus();
      }

      const hotConfirmed = switchRes.confirmed
        ? true
        : await confirmHotSwitch(candidate.email);
      if (!hotConfirmed) {
        setStatus({
          ...baseUpdate,
          phase: 'error',
          reasonCode: 'hot_switch_unconfirmed',
          targetEmail: candidate.email,
          cooldownUntilMs: nowFn() + blockedBackoffMs,
        });
        return getStatus();
      }

      clearTelemetryMemo();
      await refreshOfficialQuota(candidate.email).catch(() => null);
      if (postSwitchWaitMs > 0) {
        await delayFn(postSwitchWaitMs);
      }

      setStatus({
        ...baseUpdate,
        phase: 'restoring_model',
        reasonCode: 'restoring_model',
        currentEmail: candidate.email,
        targetEmail: candidate.email,
        modelLabel: expectedModelLabel,
      });

      const sendRes = await evalChatWindow(
        buildVerifyModelAndSendExpr({
          expectedCascadeId: targetCascadeId,
          expectedModelLabel,
          promptText,
        }),
        { preferredCascadeId: targetCascadeId, timeoutMs: 12000 }
      ).catch((err) => ({ ok: false, reason: 'send_failed', error: err?.message }));

      const postSwitchSnapKey = resolveSnapshotKey(tel, targetCascadeId, candidate.email, poolState);
      const sendVal = sendRes?.ok ? sendRes.value : null;
      if (!sendRes?.ok || !sendVal?.ok) {
        handledSnapshotKey = postSwitchSnapKey;
        setStatus({
          ...baseUpdate,
          phase: 'error',
          reasonCode: sendVal?.reason || sendRes?.reason || 'send_failed',
          currentEmail: candidate.email,
          targetEmail: candidate.email,
          modelLabel: expectedModelLabel,
          cooldownUntilMs: nowFn() + blockedBackoffMs,
        });
        return getStatus();
      }

      const finalModelLabel = String(sendVal.modelLabel || expectedModelLabel).trim();
      handledSnapshotKey = postSwitchSnapKey;
      setStatus({
        enabled: true,
        phase: 'cooldown',
        reasonCode: 'switched_and_sent',
        activePoolKey: poolState.poolKey,
        remainingPct: candidate.remainingPct,
        thresholdPct,
        currentEmail: candidate.email,
        targetEmail: candidate.email,
        modelLabel: finalModelLabel,
        cooldownUntilMs: nowFn() + cooldownMs,
        lastSwitch: {
          fromEmail: currentEmail,
          toEmail: candidate.email,
          modelLabel: finalModelLabel,
          modelRestored: Boolean(sendVal.modelRestored),
          poolKey: poolState.poolKey,
          promptText,
          triggerRemainingPct: poolState.remainingPct,
          targetRemainingPct: candidate.remainingPct,
          atMs: nowFn(),
        },
      });
      return getStatus();
    })().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  function scheduleNext() {
    if (!started) return;
    if (timer) clearTimeout(timer);
    const settings = loadSettings() || {};
    if (!normalizeAutoSwitchEnabled(settings.autoSwitchEnabled)) {
      timer = null;
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      runCheckOnce({ manual: false })
        .catch(() => {})
        .finally(() => {
          scheduleNext();
        });
    }, pollIntervalMs);
    timer.unref?.();
  }

  function notifySettingsChanged(nextSettings = null) {
    const s = nextSettings || loadSettings() || {};
    const enabled = normalizeAutoSwitchEnabled(s.autoSwitchEnabled);
    const thresholdPct = normalizeAutoSwitchThresholdPct(s.autoSwitchThresholdPct);
    const strategy = normalizeAutoSwitchStrategy(s.autoSwitchStrategy);
    const tierPolicy = normalizeAutoSwitchTierPolicy(s.autoSwitchTierPolicy);
    if (!enabled) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      setStatus({
        enabled: false,
        phase: 'disabled',
        reasonCode: '',
        strategy,
        tierPolicy,
        thresholdPct,
        cooldownUntilMs: 0,
      });
      return getStatus();
    }
    setStatus({
      enabled: true,
      phase: status.phase === 'disabled' ? 'monitoring' : status.phase,
      strategy,
      tierPolicy,
      thresholdPct,
      cooldownUntilMs: 0,
    });
    if (started && !timer) {
      void runCheckOnce({ manual: false })
        .catch(() => {})
        .finally(() => {
          scheduleNext();
        });
    }
    return getStatus();
  }

  function start() {
    if (started) return;
    started = true;
    notifySettingsChanged(loadSettings());
  }

  function stop() {
    started = false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function triggerCheckNow() {
    return runCheckOnce({ manual: true });
  }

  return {
    start,
    stop,
    notifySettingsChanged,
    getStatus,
    triggerCheckNow,
    runCheckOnce,
  };
}

let defaultCoordinator = null;

export function startDefaultAutoSwitchCoordinator(deps) {
  if (!defaultCoordinator) {
    defaultCoordinator = createAutoSwitchCoordinator(deps);
  }
  defaultCoordinator.start();
  return defaultCoordinator;
}

export function stopDefaultAutoSwitchCoordinator() {
  if (!defaultCoordinator) return;
  defaultCoordinator.stop();
  defaultCoordinator = null;
}

export function notifyAutoSwitchSettingsChanged(nextSettings = null) {
  if (!defaultCoordinator) return null;
  return defaultCoordinator.notifySettingsChanged(nextSettings);
}

export function getAutoSwitchStatus() {
  if (!defaultCoordinator) {
    return {
      enabled: false,
      phase: 'disabled',
      reasonCode: '',
      strategy: DEFAULT_AUTO_SWITCH_STRATEGY,
      tierPolicy: DEFAULT_AUTO_SWITCH_TIER_POLICY,
      activePoolKey: '',
      remainingPct: null,
      thresholdPct: 0,
      currentEmail: '',
      targetEmail: '',
      modelLabel: '',
      cooldownUntilMs: 0,
      updatedAtMs: 0,
      lastSwitch: null,
    };
  }
  return defaultCoordinator.getStatus();
}

export function triggerAutoSwitchCheckNow() {
  if (!defaultCoordinator) return Promise.resolve(getAutoSwitchStatus());
  return defaultCoordinator.triggerCheckNow();
}
