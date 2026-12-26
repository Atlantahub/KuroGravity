/**
 * @fileoverview 前后端与 CLI 共用的偏好设置枚举常量、默认值与无状态纯函数归一化规则。
 */

export const SUPPORTED_LANGUAGES = Object.freeze(['auto', 'zh-CN', 'en-US']);

export const THEME_ACCENT_KEYS = Object.freeze([
  'host',
  'blue',
  'emerald',
  'amber',
  'violet',
  'cyan',
  'rose',
]);

export const FONT_SCALE_KEYS = Object.freeze(['sm', 'md', 'lg', 'xl']);

export const TOPBAR_SLOT_KEYS = Object.freeze([
  'context',
  'tps',
  'stream_tps',
  'ttft',
  'avg_tps',
  'cost',
  'session_cost',
  'cache_hit',
  'cache_ttl',
  'session_tokens',
  'quota_auto',
  'current_model_quota',
  'gemini_5h',
  'gemini_weekly',
  'argon_weekly',
  'claude_5h',
  'claude_weekly',
]);

export const DEFAULT_TOPBAR_SLOTS = Object.freeze(['tps', 'ttft', 'context']);
export const MIN_TOPBAR_SLOTS = 1;
export const MAX_TOPBAR_SLOTS = 5;

export const DEFAULT_CLI_STATUSLINE_SLOTS = Object.freeze([
  'tps',
  'ttft',
  'session_cost',
  'quota_auto',
  'context',
]);
export const MIN_CLI_STATUSLINE_SLOTS = 1;
export const MAX_CLI_STATUSLINE_SLOTS = 6;
export const CLI_STATUSLINE_PRESETS = Object.freeze({
  compact: Object.freeze(['tps', 'ttft', 'context']),
  balanced: DEFAULT_CLI_STATUSLINE_SLOTS,
  full: Object.freeze(['tps', 'ttft', 'cache_hit', 'session_cost', 'quota_auto', 'context']),
});

export const OVERVIEW_MODULE_KEYS = Object.freeze([
  'metrics',
  'context',
  'quotas',
  'live_tasks',
]);

export const DEFAULT_OVERVIEW_MODULES = Object.freeze([
  'metrics',
  'context',
  'quotas',
  'live_tasks',
]);

export const DEFAULT_HOVER_MODULES = Object.freeze(['metrics', 'context', 'quotas']);

export const OVERVIEW_METRIC_KEYS = Object.freeze([
  'tps',
  'stream_tps',
  'ttft',
  'avg_tps',
  'step_cost',
  'session_cost',
  'cache_hit',
  'session_tokens',
  'context_usage',
  'quota_tightest',
]);

export const DEFAULT_OVERVIEW_METRICS = Object.freeze([
  'tps',
  'ttft',
  'avg_tps',
  'step_cost',
]);

export const STEP_TABLE_COLUMN_KEYS = Object.freeze([
  'step',
  'time',
  'model',
  'tps',
  'stream_tps',
  'ttft',
  'duration',
  'tokens_combo',
  'tokens_io_cache',
  'tokens_custom',
  'input_tokens',
  'cache_tokens',
  'output_tokens',
  'cache',
  'cost',
]);

export const DEFAULT_STEP_TABLE_COLUMNS = Object.freeze([
  'step',
  'model',
  'tps',
  'ttft',
  'tokens_combo',
  'cache',
  'cost',
]);

export const DEFAULT_STEP_TOKEN_COMBO_FORMAT = 'context:in:cache';

export const STEP_TOKEN_SEGMENT_ALIASES = Object.freeze({
  context: 'context',
  ctx: 'context',
  '上下文': 'context',
  in: 'in',
  new: 'in',
  input: 'in',
  '输入': 'in',
  '新输入': 'in',
  out: 'out',
  output: 'out',
  '输出': 'out',
  '总输出': 'out',
  cache: 'cache',
  cached: 'cache',
  cache_read: 'cache',
  cacheread: 'cache',
  '缓存': 'cache',
  '缓存读': 'cache',
  think: 'think',
  thinking: 'think',
  '思考': 'think',
  reply: 'reply',
  body: 'reply',
  resp: 'reply',
  response: 'reply',
  text: 'reply',
  '正文': 'reply',
  '回复': 'reply',
  total: 'total',
  all: 'total',
  sum: 'total',
  '总计': 'total',
  '总token': 'total',
});

export const POPOVER_WIDTH_MODES = Object.freeze(['auto', 'custom']);
export const MIN_POPOVER_WIDTH = 440;
export const MAX_POPOVER_WIDTH = 1080;
export const DEFAULT_POPOVER_WIDTH = 580;

export const DEFAULT_AUTO_SWITCH_THRESHOLD_PCT = 0;
export const MIN_AUTO_SWITCH_THRESHOLD_PCT = 0;
export const MAX_AUTO_SWITCH_THRESHOLD_PCT = 50;
export const DEFAULT_AUTO_SWITCH_PROMPT_TEXT = '继续';
export const MAX_AUTO_SWITCH_PROMPT_LEN = 200;
export const AUTO_SWITCH_STRATEGIES = Object.freeze(['quota', 'priority', 'round_robin']);
export const DEFAULT_AUTO_SWITCH_STRATEGY = 'quota';
export const AUTO_SWITCH_TIER_POLICIES = Object.freeze(['same_or_higher', 'exact', 'any']);
export const DEFAULT_AUTO_SWITCH_TIER_POLICY = 'same_or_higher';
export const MIN_AUTO_SWITCH_PRIORITY = 1;
export const MAX_AUTO_SWITCH_PRIORITY = 99;
export const AUTO_SWITCH_PRIORITY_SKIP = -1;

/**
 * 归一化界面语言枚举（默认 `'auto'`，支持 `'zh-CN'` 及 `'en-US'`）。
 *
 * @param {unknown} lang
 * @returns {'auto'|'zh-CN'|'en-US'}
 */
export function normalizeLanguageSetting(lang) {
  const raw = String(lang ?? '').trim();
  if (!raw) return 'auto';
  const lower = raw.toLowerCase();
  if (lower === 'auto' || lower === 'system') return 'auto';
  if (lower === 'en' || lower === 'en-us' || lower.startsWith('en-')) return 'en-US';
  if (lower === 'zh' || lower === 'zh-cn' || lower.startsWith('zh')) return 'zh-CN';
  return 'auto';
}

export const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function normalizeHexColor(raw, fallback = '') {
  const s = String(raw ?? '').trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  return HEX_COLOR_RE.test(s) ? s : fallback;
}

/**
 * 归一化主题强调色预设键或自定义 Hex 颜色（默认 `'host'` 跟随宿主原生主题）。
 *
 * @param {unknown} accent
 * @returns {string}
 */
export function normalizeThemeAccent(accent) {
  const clean = String(accent ?? '').trim().toLowerCase();
  if (THEME_ACCENT_KEYS.includes(clean)) return clean;
  const hex = normalizeHexColor(clean, '');
  return hex || 'host';
}

/**
 * 归一化面板字号档位（默认 `'md'` 标准 100%）。
 *
 * @param {unknown} scale
 * @returns {'sm'|'md'|'lg'|'xl'}
 */
export function normalizeFontScale(scale) {
  const clean = String(scale ?? '').trim().toLowerCase();
  return FONT_SCALE_KEYS.includes(clean) ? /** @type {any} */ (clean) : 'md';
}

/**
 * 归一化模型名称展示模式（`'short'` | `'upstream_compact'` | `'upstream'`），兼容历史 `showUpstreamModel`。
 *
 * @param {unknown} mode
 * @param {unknown} [legacyShowUpstream]
 * @returns {'short'|'upstream_compact'|'upstream'}
 */
export function normalizeModelDisplayMode(mode, legacyShowUpstream) {
  const m = String(mode ?? '').trim().toLowerCase();
  if (m === 'upstream' || m === 'raw' || m === 'full') return 'upstream';
  if (m === 'upstream_compact' || m === 'compact_upstream' || m === 'trimmed') {
    return 'upstream_compact';
  }
  if (m === 'short') return 'short';
  if (legacyShowUpstream === true) return 'upstream';
  return 'short';
}

/**
 * 归一化 Orchestrator 系列模型 ID 显示风格（`'compact'` vs `'full'`，默认 `'compact'`）。
 *
 * @param {unknown} mode
 * @returns {'compact'|'full'}
 */
export function normalizeOrchestratorIdMode(mode) {
  return String(mode ?? '').trim().toLowerCase() === 'full' ? 'full' : 'compact';
}

/**
 * 归一化悬浮主面板宽度模式（`'auto'` | `'custom'`，默认 `'auto'`）。
 *
 * @param {unknown} mode
 * @returns {'auto'|'custom'}
 */
export function normalizePopoverWidthMode(mode) {
  const m = String(mode ?? '').trim().toLowerCase();
  return m === 'custom' || m === 'fixed' ? 'custom' : 'auto';
}

/**
 * 归一化悬浮主面板自定义宽度像素值（范围 `440..1080`，默认 `580`）。
 *
 * @param {unknown} width
 * @returns {number}
 */
export function normalizePopoverWidth(width) {
  const num = Number(width);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_POPOVER_WIDTH;
  return Math.max(MIN_POPOVER_WIDTH, Math.min(MAX_POPOVER_WIDTH, Math.round(num)));
}

/**
 * 解析步骤表自定义 Token 组合表达式，支持 `:`、`/`、`,`、`|` 分隔与中英文别名（1~4 项不重复）。
 *
 * @param {unknown} raw
 * @returns {Array<'context'|'in'|'out'|'cache'|'think'|'reply'|'total'>}
 */
export function parseStepTokenComboSegments(raw) {
  const str = String(raw ?? '').trim();
  const out = [];
  const seen = new Set();
  if (str) {
    for (const part of str.split(/[:/,|]+/)) {
      const key = part.trim().toLowerCase();
      if (!key) continue;
      const mapped = Object.prototype.hasOwnProperty.call(STEP_TOKEN_SEGMENT_ALIASES, key)
        ? STEP_TOKEN_SEGMENT_ALIASES[key]
        : null;
      if (!mapped || seen.has(mapped)) continue;
      seen.add(mapped);
      out.push(/** @type {any} */ (mapped));
      if (out.length >= 4) break;
    }
  }
  return out.length > 0 ? out : ['context', 'in', 'cache'];
}

/**
 * 归一化步骤表自定义 Token 组合格式字符串（如 `'context:new:cache'` -> `'context:in:cache'`）。
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeStepTokenComboFormat(raw) {
  return parseStepTokenComboSegments(raw).join(':');
}

/**
 * 归一化插件更新策略枚举（兼容历史 `autoUpdatePlugin` 布尔开关，默认 `'manual'`）。
 *
 * @param {unknown} mode
 * @param {unknown} [legacyAutoUpdate]
 * @returns {'off'|'manual'|'auto'}
 */
export function normalizePluginUpdateMode(mode, legacyAutoUpdate) {
  const m = String(mode ?? '').trim().toLowerCase();
  if (m === 'off' || m === 'manual' || m === 'auto') return m;
  if (legacyAutoUpdate === true) return 'auto';
  return 'manual';
}

/**
 * 归一化面板挂载方式枚举（`'dual'` | `'composer'` | `'composer-bottom'` | `'sidebar'`），兼容历史 `enableWindowOverlay` 与 `'composer-top'`。
 *
 * @param {unknown} mode
 * @param {unknown} [legacyEnableOverlay]
 * @returns {'dual'|'composer'|'composer-bottom'|'sidebar'}
 */
export function normalizeWindowMountMode(mode, legacyEnableOverlay) {
  const m = String(mode ?? '').trim().toLowerCase();
  if (
    m === 'composer-bottom' ||
    m === 'composer_bottom' ||
    m === 'input_bottom' ||
    m === 'below_composer' ||
    m === 'composer-top' ||
    m === 'composer_top' ||
    m === 'input_top' ||
    m === 'above_composer'
  ) {
    return 'composer-bottom';
  }
  if (m === 'composer' || m === 'input') return 'composer';
  if (m === 'sidebar' || m === 'sidebar_only' || m === 'off') return 'sidebar';
  if (m === 'dual' || m === 'topbar') return 'dual';
  if (legacyEnableOverlay === false) return 'sidebar';
  return 'dual';
}

/**
 * 归一化对话栏上方 AI 额度条样式（`'transparent'` | `'tab'` | `'off'`）。
 *
 * @param {unknown} mode
 * @returns {'transparent'|'tab'|'off'}
 */
export function normalizeComposerQuotaBarStyle(mode) {
  const m = String(mode ?? '').trim().toLowerCase();
  if (m === 'tab' || m === 'attached' || m === 'docked' || m === 'd') return 'tab';
  if (m === 'off' || m === 'none' || m === 'false' || m === 'hide') return 'off';
  if (m === 'transparent' || m === 'clear' || m === 'a' || m === 'minimal') return 'transparent';
  return DEFAULT_COMPOSER_QUOTA_BAR_STYLE;
}

export const COMPOSER_BOTTOM_STYLE_KEYS = Object.freeze([
  'dual-bar',
  'segmented',
  'underline',
  'cli',
  'spark-arc',
  'split-anchor',
  'stacked',
  'dot-pie',
]);
export const DEFAULT_COMPOSER_BOTTOM_STYLE = 'dual-bar';

const COMPOSER_BOTTOM_STYLE_ALIASES = Object.freeze({
  '01': 'dual-bar',
  '1': 'dual-bar',
  dual_bar: 'dual-bar',
  dualbar: 'dual-bar',
  '02': 'segmented',
  '2': 'segmented',
  meter: 'segmented',
  grid: 'segmented',
  '03': 'underline',
  '3': 'underline',
  baseline: 'underline',
  '04': 'cli',
  '4': 'cli',
  terminal: 'cli',
  '05': 'spark-arc',
  '5': 'spark-arc',
  spark_arc: 'spark-arc',
  spark: 'spark-arc',
  arc: 'spark-arc',
  '06': 'split-anchor',
  '6': 'split-anchor',
  split_anchor: 'split-anchor',
  split: 'split-anchor',
  '07': 'stacked',
  '7': 'stacked',
  badge: 'stacked',
  '08': 'dot-pie',
  '8': 'dot-pie',
  dot_pie: 'dot-pie',
  dots: 'dot-pie',
});

/**
 * 归一化输入框下方监控条 8 套无框样式枚举。
 *
 * @param {unknown} mode
 * @returns {'dual-bar'|'segmented'|'underline'|'cli'|'spark-arc'|'split-anchor'|'stacked'|'dot-pie'}
 */
export function normalizeComposerBottomStyle(mode) {
  const m = String(mode ?? '').trim().toLowerCase();
  if (COMPOSER_BOTTOM_STYLE_KEYS.includes(m)) return /** @type {any} */ (m);
  if (Object.prototype.hasOwnProperty.call(COMPOSER_BOTTOM_STYLE_ALIASES, m)) {
    return COMPOSER_BOTTOM_STYLE_ALIASES[m];
  }
  return DEFAULT_COMPOSER_BOTTOM_STYLE;
}

export const COMPOSER_BOTTOM_ALIGN_KEYS = Object.freeze(['center', 'between']);
export const DEFAULT_COMPOSER_BOTTOM_ALIGN = 'center';

/**
 * 归一化输入框下方监控条对齐方式（`'center'` | `'between'`）。
 *
 * @param {unknown} mode
 * @returns {'center'|'between'}
 */
export function normalizeComposerBottomAlign(mode) {
  const m = String(mode ?? '').trim().toLowerCase();
  if (m === 'between' || m === 'edges' || m === 'split' || m === 'spread' || m === 'ends') {
    return 'between';
  }
  if (m === 'center' || m === 'centered') return 'center';
  return DEFAULT_COMPOSER_BOTTOM_ALIGN;
}

/**
 * 归一化每周额度统计模式枚举（`'official'` | `'custom_tokens'` | `'custom_cost'`）。
 *
 * @param {unknown} mode
 * @returns {'official'|'custom_tokens'|'custom_cost'}
 */
export function normalizeWeeklyLimitMode(mode) {
  const m = String(mode || '').trim().toLowerCase();
  if (m === 'custom_tokens' || m === 'tokens') return 'custom_tokens';
  if (m === 'custom_cost' || m === 'cost') return 'custom_cost';
  return 'official';
}

/**
 * 归一化顶栏/输入框胶囊槽位数组（1~5 项动态自添加，默认 3 项，自动清洗历史 `'none'` 与重复项）。
 *
 * @param {unknown} raw
 * @returns {string[]}
 */
export function normalizeTopbarCapsuleSlots(raw) {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_TOPBAR_SLOTS];
  }
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const val = String(item ?? '').trim();
    if (!val || val === 'none') continue;
    const mapped = val === 'step_cost' ? 'cost' : val;
    if (!TOPBAR_SLOT_KEYS.includes(mapped) || seen.has(mapped)) continue;
    seen.add(mapped);
    out.push(mapped);
    if (out.length >= MAX_TOPBAR_SLOTS) break;
  }
  if (out.length < MIN_TOPBAR_SLOTS) {
    return ['context'];
  }
  return out;
}

/**
 * 归一化 CLI 底部状态栏独立槽位配置（`null` 表示自动跟随宽屏默认或自定义顶栏槽位；
 * 支持预设名 `compact` / `balanced` / `full`、逗号分隔列表或数组，保留 1~6 个去重合法槽位）。
 *
 * @param {unknown} raw
 * @returns {string[]|null}
 */
export function normalizeCliStatusLineSlots(raw) {
  if (raw === undefined || raw === null) return null;
  let items = null;
  if (typeof raw === 'string') {
    const clean = raw.trim();
    const lower = clean.toLowerCase();
    if (!clean || lower === 'auto' || lower === 'default') {
      return null;
    }
    if (Object.prototype.hasOwnProperty.call(CLI_STATUSLINE_PRESETS, lower)) {
      return [...CLI_STATUSLINE_PRESETS[lower]];
    }
    items = clean.split(/[\s,|:]+/);
  } else if (Array.isArray(raw)) {
    items = raw;
  } else {
    return null;
  }
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const val = String(item ?? '').trim();
    if (!val || val === 'none') continue;
    const mapped = val === 'step_cost' ? 'cost' : val;
    if (!TOPBAR_SLOT_KEYS.includes(mapped) || seen.has(mapped)) continue;
    seen.add(mapped);
    out.push(mapped);
    if (out.length >= MAX_CLI_STATUSLINE_SLOTS) break;
  }
  return out.length >= MIN_CLI_STATUSLINE_SLOTS ? out : null;
}

/**
 * 解析当前生效的 CLI 底栏槽位列表：
 * 1. 若用户显式设置了 `cliStatusLineSlots`，优先使用；
 * 2. 若用户自定义了非默认 `topbarCapsuleSlots`，沿用其自定义顺序保持兼容；
 * 3. 否则采用面向宽终端的 5 槽默认组合（速度 / 首字 / 费用 / 配额 / 上下文）。
 *
 * @param {object|null|undefined} settings
 * @returns {string[]}
 */
export function resolveEffectiveCliStatusLineSlots(settings) {
  const customCli = normalizeCliStatusLineSlots(settings?.cliStatusLineSlots);
  if (customCli && customCli.length > 0) {
    return customCli;
  }
  const topbar = normalizeTopbarCapsuleSlots(settings?.topbarCapsuleSlots);
  const isDefaultTopbar =
    topbar.length === DEFAULT_TOPBAR_SLOTS.length &&
    topbar.every((k, i) => k === DEFAULT_TOPBAR_SLOTS[i]);
  if (!isDefaultTopbar) {
    return topbar;
  }
  return [...DEFAULT_CLI_STATUSLINE_SLOTS];
}

/**
 * 归一化实时监控第一行指标矩阵的槽位与顺序（1~4 项，默认 4 项）。
 *
 * @param {unknown} raw
 * @returns {string[]}
 */
export function normalizeOverviewMetrics(raw) {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_OVERVIEW_METRICS];
  }
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const rawVal = String(item ?? '').trim();
    const val = rawVal === 'cost' ? 'step_cost' : rawVal;
    if (!OVERVIEW_METRIC_KEYS.includes(val) || seen.has(val)) continue;
    seen.add(val);
    out.push(val);
    if (out.length >= 4) break;
  }
  return out.length > 0 ? out : ['tps'];
}

/**
 * 归一化实时监控视图展示的模块及上下顺序（1~4 项，默认 4 项全开）。
 *
 * @param {unknown} raw
 * @returns {string[]}
 */
export function normalizeOverviewModules(raw) {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_OVERVIEW_MODULES];
  }
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const val = String(item ?? '').trim();
    if (!OVERVIEW_MODULE_KEYS.includes(val) || seen.has(val)) continue;
    seen.add(val);
    out.push(val);
    if (out.length >= OVERVIEW_MODULE_KEYS.length) break;
  }
  return out.length > 0 ? out : ['metrics'];
}

/**
 * 归一化鼠标悬停速览窗展示的模块及上下顺序（0~4 项，默认 3 项；显式空数组 `[]` 表示禁用悬停弹窗）。
 *
 * @param {unknown} raw
 * @returns {string[]}
 */
export function normalizeHoverModules(raw) {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_HOVER_MODULES];
  }
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const val = String(item ?? '').trim();
    if (!OVERVIEW_MODULE_KEYS.includes(val) || seen.has(val)) continue;
    seen.add(val);
    out.push(val);
    if (out.length >= OVERVIEW_MODULE_KEYS.length) break;
  }
  return out;
}

/**
 * 归一化调用明细「按步查看」表格列配置与左右顺序（2~14 列，默认保留现有 7 列）。
 *
 * @param {unknown} raw
 * @returns {string[]}
 */
export function normalizeStepTableColumns(raw) {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_STEP_TABLE_COLUMNS];
  }
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const val = String(item ?? '').trim();
    if (!STEP_TABLE_COLUMN_KEYS.includes(val) || seen.has(val)) continue;
    seen.add(val);
    out.push(val);
    if (out.length >= STEP_TABLE_COLUMN_KEYS.length) break;
  }
  if (out.length < 2) {
    for (const fallbackCol of ['step', 'model', 'tps']) {
      if (!seen.has(fallbackCol)) {
        seen.add(fallbackCol);
        out.push(fallbackCol);
      }
      if (out.length >= 2) break;
    }
  }
  return out;
}

/**
 * 归一化独立 Web 服务自动托管端口（`0` 表示关闭自动拉起，合法监听端口范围 `1024..65535`）。
 *
 * @param {unknown} port
 * @returns {number}
 */
export function normalizeStandalonePort(port) {
  const num = Number(port);
  if (!Number.isInteger(num) || num <= 0) return 0;
  if (num >= 1024 && num <= 65535) return num;
  return 0;
}

/**
 * 归一化现代化 UI 开关（默认 `true`）。
 *
 * @param {unknown} val
 * @returns {boolean}
 */
export function normalizeModernUi(val) {
  if (val === undefined || val === null || val === '') return true;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === 'false' || lower === '0' || lower === 'off') return false;
    if (lower === 'true' || lower === '1' || lower === 'on') return true;
    return true;
  }
  return Boolean(val);
}

export const CONTEXT_AGENT_MODES = Object.freeze(['main', 'auto']);
export const DEFAULT_CONTEXT_AGENT_MODE = 'main';

export const DEFAULT_COMPOSER_QUOTA_BAR_STYLE = 'transparent';

export const ACCOUNT_QUOTA_REFRESH_MINUTES = Object.freeze([0, 10, 30, 60, 180, 360, 720, 1440]);
export const DEFAULT_ACCOUNT_QUOTA_REFRESH_MINUTES = 60;
export const DEFAULT_AGY_CLI_PATH = '';
export const MAX_AGY_CLI_PATH_LEN = 512;

/**
 * 归一化非当前账号的后台配额刷新间隔（分钟，支持 `0` 关闭自动刷新，默认 `60`）。
 *
 * @param {unknown} raw
 * @returns {0|10|30|60|180|360|720|1440}
 */
export function normalizeAccountQuotaRefreshMinutes(raw) {
  if (raw === 0 || raw === '0' || raw === 'off' || raw === false) return 0;
  if (raw === undefined || raw === null || raw === '') return DEFAULT_ACCOUNT_QUOTA_REFRESH_MINUTES;
  const num = Number(raw);
  return ACCOUNT_QUOTA_REFRESH_MINUTES.includes(num)
    ? /** @type {any} */ (num)
    : DEFAULT_ACCOUNT_QUOTA_REFRESH_MINUTES;
}

/**
 * 归一化手动指定的本机 `agy` CLI 可执行文件路径（留空表示自动检测）。
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeAgyCliPath(raw) {
  if (typeof raw !== 'string') return DEFAULT_AGY_CLI_PATH;
  let cleaned = raw.trim();
  if (!cleaned) return DEFAULT_AGY_CLI_PATH;
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned || /[\0\r\n]/.test(cleaned)) return DEFAULT_AGY_CLI_PATH;
  if (cleaned.length > MAX_AGY_CLI_PATH_LEN) {
    cleaned = cleaned.slice(0, MAX_AGY_CLI_PATH_LEN);
  }
  return cleaned;
}

/**
 * 归一化顶栏胶囊及悬停速览浮窗的上下文代理来源（默认 `'main'` 锁定主代理，可选 `'auto'` 跟随活跃）。
 *
 * @param {unknown} raw
 * @returns {'main'|'auto'}
 */
export function normalizeContextAgentMode(raw) {
  const val = String(raw || '').trim().toLowerCase();
  return val === 'auto' ? 'auto' : 'main';
}

/**
 * 归一化配额预占估算开关（默认 `true`）。
 *
 * @param {unknown} val
 * @returns {boolean}
 */
export function normalizeExperimentalQuotaReservation(val) {
  if (val === undefined || val === null || val === '') return true;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === 'false' || lower === '0' || lower === 'off') return false;
    if (lower === 'true' || lower === '1' || lower === 'on') return true;
    return true;
  }
  return Boolean(val);
}

/**
 * 归一化旧版实验性新 UI 字段（保留兼容，缺省返回 `false`）。
 *
 * @param {unknown} val
 * @returns {boolean}
 */
export function normalizeExperimentalModernUi(val) {
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    return lower === 'true' || lower === '1' || lower === 'on';
  }
  return Boolean(val);
}

/**
 * 归一化 5h 限额自动热切换总开关（默认 `false`）。
 *
 * @param {unknown} val
 * @returns {boolean}
 */
export function normalizeAutoSwitchEnabled(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    return lower === 'true' || lower === '1' || lower === 'on';
  }
  return val === 1;
}

/**
 * 归一化自动热切换触发阈值百分比（`0..50`，默认 `0`）。
 *
 * @param {unknown} val
 * @returns {number}
 */
export function normalizeAutoSwitchThresholdPct(val) {
  if (val === undefined || val === null || val === '') {
    return DEFAULT_AUTO_SWITCH_THRESHOLD_PCT;
  }
  const num = Number(val);
  if (!Number.isFinite(num)) return DEFAULT_AUTO_SWITCH_THRESHOLD_PCT;
  const rounded = Math.round(num);
  return Math.max(MIN_AUTO_SWITCH_THRESHOLD_PCT, Math.min(MAX_AUTO_SWITCH_THRESHOLD_PCT, rounded));
}

/**
 * 归一化自动热切换后在原对话发送的续聊文本（默认 `'继续'`，最长 200 字符）。
 *
 * @param {unknown} val
 * @returns {string}
 */
export function normalizeAutoSwitchPromptText(val) {
  const clean = String(val ?? '').trim();
  if (!clean) return DEFAULT_AUTO_SWITCH_PROMPT_TEXT;
  return clean.slice(0, MAX_AUTO_SWITCH_PROMPT_LEN);
}

/**
 * 归一化自动切号选号策略（`'quota'` / `'priority'` / `'round_robin'`，默认 `'quota'`）。
 *
 * @param {unknown} val
 * @returns {'quota'|'priority'|'round_robin'}
 */
export function normalizeAutoSwitchStrategy(val) {
  const clean = String(val ?? '').trim().toLowerCase();
  if (AUTO_SWITCH_STRATEGIES.includes(clean)) return clean;
  return DEFAULT_AUTO_SWITCH_STRATEGY;
}

/**
 * 归一化自动切号订阅等级限制策略（`'same_or_higher'` / `'exact'` / `'any'`，默认 `'same_or_higher'`）。
 *
 * @param {unknown} val
 * @returns {'same_or_higher'|'exact'|'any'}
 */
export function normalizeAutoSwitchTierPolicy(val) {
  const clean = String(val ?? '').trim().toLowerCase();
  if (AUTO_SWITCH_TIER_POLICIES.includes(clean)) return clean;
  return DEFAULT_AUTO_SWITCH_TIER_POLICY;
}

/**
 * 归一化每账号自定义优先级映射：
 * - `-1` 表示跳过自动切入；
 * - `1..99` 整数表示 `P1..P99` 优先级（数字越小优先级越高）；
 * - `0`、非法邮箱或无效值不存储，最多保留 64 条。
 *
 * @param {unknown} raw
 * @returns {Record<string, number>}
 */
export function normalizeAutoSwitchAccountPriorities(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  let count = 0;
  for (const [rawEmail, rawPrio] of Object.entries(raw)) {
    if (count >= 64) break;
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      continue;
    }
    const num = Number(rawPrio);
    if (!Number.isFinite(num)) continue;
    const rounded = Math.round(num);
    if (rounded === AUTO_SWITCH_PRIORITY_SKIP) {
      out[email] = AUTO_SWITCH_PRIORITY_SKIP;
      count += 1;
    } else if (rounded >= MIN_AUTO_SWITCH_PRIORITY) {
      out[email] = Math.min(MAX_AUTO_SWITCH_PRIORITY, rounded);
      count += 1;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 主会话 Prompt Cache 临期预警设置（纯本地估算、默认关闭、在运行设置中手动开启）
// ---------------------------------------------------------------------------

export const DEFAULT_PROMPT_CACHE_ALERT_ENABLED = false;
export const DEFAULT_PROMPT_CACHE_MIN_CONTEXT_PCT = 50;
export const PROMPT_CACHE_MIN_CONTEXT_PCT_PRESETS = Object.freeze([
  0,
  20,
  30,
  40,
  50,
  60,
  70,
  80,
  90,
]);
export const DEFAULT_PROMPT_CACHE_WARN_BEFORE_SEC = 60;
export const PROMPT_CACHE_WARN_BEFORE_PRESETS = Object.freeze([30, 60, 90, 120, 180]);
export const DEFAULT_PROMPT_CACHE_OVERLAY_ALERT = true;
export const DEFAULT_PROMPT_CACHE_DESKTOP_NOTIFY = false;
export const PROMPT_CACHE_FAMILIES = Object.freeze(['Claude', 'Gemini', 'GPT', 'Other']);
export const DEFAULT_PROMPT_CACHE_FAMILY_TTL_SEC = Object.freeze({
  Claude: 300,
  Gemini: 210,
  GPT: 300,
  Other: 0,
});
export const PROMPT_CACHE_TTL_PRESET_SECONDS = Object.freeze([
  0,
  120,
  180,
  210,
  240,
  300,
  480,
  600,
  900,
  1800,
  3600,
]);
export const MIN_PROMPT_CACHE_TTL_SEC = 60;
export const MAX_PROMPT_CACHE_TTL_SEC = 7200;
const MAX_PROMPT_CACHE_MODEL_OVERRIDES = 128;
const PROMPT_CACHE_MODEL_KEY_RE =
  /^(?:model:[a-z0-9][a-z0-9._-]{0,119}|MODEL_[A-Z0-9_]{1,120})$/;

export function normalizePromptCacheAlertEnabled(val) {
  return val === true;
}

export function normalizePromptCacheMinContextPct(val) {
  if (val === undefined || val === null || val === '') {
    return DEFAULT_PROMPT_CACHE_MIN_CONTEXT_PCT;
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return DEFAULT_PROMPT_CACHE_MIN_CONTEXT_PCT;
  return Math.min(100, Math.round(num));
}

export function normalizePromptCacheWarnBeforeSec(val) {
  if (val === undefined || val === null || val === '') {
    return DEFAULT_PROMPT_CACHE_WARN_BEFORE_SEC;
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_PROMPT_CACHE_WARN_BEFORE_SEC;
  return Math.max(15, Math.min(600, Math.round(num)));
}

export function normalizePromptCacheOverlayAlert(val) {
  return val !== false;
}

export function normalizePromptCacheDesktopNotify(val) {
  return val === true;
}

export function normalizePromptCacheTtlSeconds(val, fallback = null) {
  if (val === undefined || val === null || val === '') return fallback;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  if (num === 0) return 0;
  return Math.max(MIN_PROMPT_CACHE_TTL_SEC, Math.min(MAX_PROMPT_CACHE_TTL_SEC, Math.round(num)));
}

export function normalizePromptCacheFamilyTtlSec(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const family of PROMPT_CACHE_FAMILIES) {
    const defVal = DEFAULT_PROMPT_CACHE_FAMILY_TTL_SEC[family];
    const parsed = normalizePromptCacheTtlSeconds(src[family], defVal);
    out[family] = parsed === null ? defVal : parsed;
  }
  return out;
}

export function normalizePromptCacheModelTtlSec(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(src)) {
    if (count >= MAX_PROMPT_CACHE_MODEL_OVERRIDES) break;
    const key = String(rawKey || '').trim();
    if (!PROMPT_CACHE_MODEL_KEY_RE.test(key)) continue;
    const parsed = normalizePromptCacheTtlSeconds(rawVal, null);
    if (parsed === null) continue;
    out[key] = parsed;
    count += 1;
  }
  return out;
}

export function normalizePromptCacheFamilyName(rawFamily) {
  const text = String(rawFamily || '').trim().toLowerCase();
  if (text === 'claude' || text.includes('anthropic')) return 'Claude';
  if (text === 'gemini' || text.includes('google')) return 'Gemini';
  if (text === 'gpt' || text.includes('openai')) return 'GPT';
  return 'Other';
}

export function derivePromptCacheModelGroupId({
  modelKey = '',
  modelUpstream = '',
  modelLabel = '',
} = {}) {
  const cleanUpstream = String(modelUpstream || '')
    .trim()
    .replace(/·(?:压缩|Compact)\s*$/iu, '')
    .replace(/\s*\[[^\]]+\]\s*$/, '')
    .trim()
    .toLowerCase();
  const pickSlug = (raw) => {
    const s = String(raw || '').trim().toLowerCase();
    if (!s || /^model_placeholder_/i.test(s) || s === 'unknown') return '';
    const stripped = s
      .replace(/-(?:extra-high|extra-low|low|medium|high|xhigh|extra|max)$/i, '')
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');
    return stripped && /^[a-z0-9][a-z0-9._-]{0,119}$/.test(stripped) ? `model:${stripped}` : '';
  };
  const fromUpstream = pickSlug(cleanUpstream);
  if (fromUpstream) return fromUpstream;

  const cleanKey = String(modelKey || '').trim();
  if (
    /^MODEL_[A-Z0-9_]{1,120}$/.test(cleanKey) &&
    cleanKey !== 'MODEL_UNSPECIFIED' &&
    cleanKey !== 'MODEL_UNKNOWN'
  ) {
    return cleanKey;
  }
  const fromKey = pickSlug(cleanKey);
  if (fromKey) return fromKey;

  const cleanLabel = String(modelLabel || '')
    .trim()
    .replace(/\s*\[[^\]]+\]\s*$/, '')
    .replace(/\s*\((?:Max|XHigh|High|Medium|Low|Extra[ -]High|Extra[ -]Low|Extra)\)\s*$/i, '')
    .trim();
  return pickSlug(cleanLabel);
}

export function resolvePromptCacheTtlSec(info, settings = null) {
  const family = normalizePromptCacheFamilyName(info?.modelFamily);
  const familyMap = normalizePromptCacheFamilyTtlSec(settings?.promptCacheFamilyTtlSec);
  const modelMap = normalizePromptCacheModelTtlSec(settings?.promptCacheModelTtlSec);
  const familyDefaultSec = Number(familyMap[family] ?? DEFAULT_PROMPT_CACHE_FAMILY_TTL_SEC[family] ?? 0);
  const candidateKeys = [String(info?.modelGroupId || '').trim(), String(info?.modelKey || '').trim()].filter(Boolean);
  for (const key of candidateKeys) {
    if (Object.prototype.hasOwnProperty.call(modelMap, key)) {
      const overrideSec = Number(modelMap[key] || 0);
      return {
        ttlSec: overrideSec,
        source: overrideSec > 0 ? 'model' : 'disabled',
        family,
        familyDefaultSec,
      };
    }
  }
  return {
    ttlSec: familyDefaultSec,
    source: familyDefaultSec > 0 ? 'family' : 'disabled',
    family,
    familyDefaultSec,
  };
}

export function normalizeContextHoverSingleColumn(val) {
  return val !== false;
}

// ---------------------------------------------------------------------------
// Multi-Currency FX, Quota Display Four-Pack & Safety Audit Opt-In Settings
// ---------------------------------------------------------------------------

export const CURRENCY_META = Object.freeze({
  USD: Object.freeze({ code: 'USD', symbol: '$', decimals: 2, fallbackRate: 1 }),
  CNY: Object.freeze({ code: 'CNY', symbol: '¥', decimals: 2, fallbackRate: 7.25 }),
  TWD: Object.freeze({ code: 'TWD', symbol: 'NT$', decimals: 0, fallbackRate: 32.4 }),
  HKD: Object.freeze({ code: 'HKD', symbol: 'HK$', decimals: 2, fallbackRate: 7.78 }),
  JPY: Object.freeze({ code: 'JPY', symbol: '¥', decimals: 0, fallbackRate: 154.0 }),
  KRW: Object.freeze({ code: 'KRW', symbol: '₩', decimals: 0, fallbackRate: 1395.0 }),
  EUR: Object.freeze({ code: 'EUR', symbol: '€', decimals: 2, fallbackRate: 0.92 }),
  GBP: Object.freeze({ code: 'GBP', symbol: '£', decimals: 2, fallbackRate: 0.79 }),
  SGD: Object.freeze({ code: 'SGD', symbol: 'S$', decimals: 2, fallbackRate: 1.34 }),
  CAD: Object.freeze({ code: 'CAD', symbol: 'C$', decimals: 2, fallbackRate: 1.39 }),
});

export const DISPLAY_CURRENCIES = Object.freeze([
  'auto',
  'USD',
  'CNY',
  'TWD',
  'HKD',
  'JPY',
  'KRW',
  'EUR',
  'GBP',
  'SGD',
  'CAD',
]);
export const DEFAULT_DISPLAY_CURRENCY = 'auto';

export function normalizeDisplayCurrency(raw) {
  const clean = String(raw ?? '').trim();
  if (!clean) return DEFAULT_DISPLAY_CURRENCY;
  if (clean.toLowerCase() === 'auto') return 'auto';
  const upper = clean.toUpperCase();
  return Object.prototype.hasOwnProperty.call(CURRENCY_META, upper) ? upper : DEFAULT_DISPLAY_CURRENCY;
}

export const TOKEN_UNIT_MODES = Object.freeze(['compact', 'cjk', 'auto']);
export const DEFAULT_TOKEN_UNIT_MODE = 'compact';

export function normalizeTokenUnitMode(raw) {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (!clean) return DEFAULT_TOKEN_UNIT_MODE;
  if (clean === 'cjk' || clean === 'zh' || clean === 'wan') return 'cjk';
  if (clean === 'auto') return 'auto';
  if (clean === 'compact' || clean === 'en' || clean === 'intl') return 'compact';
  return DEFAULT_TOKEN_UNIT_MODE;
}

export const QUOTA_RESET_TIME_FORMATS = Object.freeze(['relative', 'exact']);
export const DEFAULT_QUOTA_RESET_TIME_FORMAT = 'relative';

export function normalizeQuotaResetTimeFormat(raw) {
  const val = String(raw ?? '').trim().toLowerCase();
  return val === 'exact' || val === 'clock' ? 'exact' : 'relative';
}

export const QUOTA_PACE_MARKER_MODES = Object.freeze(['off', 'overpace', 'weekly', 'all']);
export const DEFAULT_QUOTA_PACE_MARKER = 'off';

export function normalizeQuotaPaceMarker(raw) {
  if (raw === true) return 'all';
  if (raw === false || raw === null || raw === undefined) return DEFAULT_QUOTA_PACE_MARKER;
  const val = String(raw).trim().toLowerCase();
  if (val === 'overpace' || val === 'weekly' || val === 'all' || val === 'off') return val;
  if (val === 'subtle') return 'overpace';
  if (val === 'standard') return 'weekly';
  if (val === 'strict') return 'all';
  return DEFAULT_QUOTA_PACE_MARKER;
}

export const QUOTA_DISPLAY_MODES = Object.freeze(['remaining', 'used']);
export const DEFAULT_QUOTA_DISPLAY_MODE = 'remaining';

export function normalizeQuotaDisplayMode(raw) {
  const val = String(raw ?? '').trim().toLowerCase();
  return val === 'used' ? 'used' : 'remaining';
}

export const QUOTA_VISUAL_STYLES = Object.freeze(['bar', 'ring']);
export const DEFAULT_QUOTA_VISUAL_STYLE = 'bar';

export function normalizeQuotaVisualStyle(raw) {
  const val = String(raw ?? '').trim().toLowerCase();
  return val === 'ring' ? 'ring' : 'bar';
}

export function normalizeSafetyAuditMonitorEnabled(raw) {
  return raw === true;
}

export function normalizeDetectExternalQuotaUsage(raw) {
  return raw === true;
}

export function normalizeShowStepSafetyBadge(raw) {
  return raw === true;
}

// --- Phase 4: Structure Presets, Metric Stage Rules & Context Colors ---
export const DEFAULT_METRIC_STAGE_RULES = Object.freeze({
  speed: Object.freeze({ good: 60, info: 35, warn: 20 }),
  cache: Object.freeze({ good: 85, info: 65, warn: 30 }),
  ttft: Object.freeze({ warn: 18, danger: 30 }),
});

export function normalizeMetricStageRules(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const clampNum = (v, def, min, max) => {
    const safeDef = Math.min(max, Math.max(min, def));
    const n = Number(v);
    if (!Number.isFinite(n)) return +safeDef.toFixed(1);
    return +Math.min(max, Math.max(min, n)).toFixed(1);
  };
  const sp = src.speed && typeof src.speed === 'object' ? src.speed : {};
  const speedWarn = clampNum(sp.warn, DEFAULT_METRIC_STAGE_RULES.speed.warn, 1, 500);
  const speedInfo = clampNum(sp.info, DEFAULT_METRIC_STAGE_RULES.speed.info, speedWarn + 1, 800);
  const speedGood = clampNum(sp.good, DEFAULT_METRIC_STAGE_RULES.speed.good, speedInfo + 1, 1500);

  const ca = src.cache && typeof src.cache === 'object' ? src.cache : {};
  const cacheWarn = clampNum(ca.warn, DEFAULT_METRIC_STAGE_RULES.cache.warn, 1, 95);
  const cacheInfo = clampNum(ca.info, DEFAULT_METRIC_STAGE_RULES.cache.info, cacheWarn + 1, 98);
  const cacheGood = clampNum(ca.good, DEFAULT_METRIC_STAGE_RULES.cache.good, cacheInfo + 1, 100);

  const tt = src.ttft && typeof src.ttft === 'object' ? src.ttft : {};
  const ttftWarn = clampNum(tt.warn, DEFAULT_METRIC_STAGE_RULES.ttft.warn, 0.5, 300);
  const ttftDanger = clampNum(tt.danger, DEFAULT_METRIC_STAGE_RULES.ttft.danger, ttftWarn + 0.5, 600);

  return {
    speed: { good: speedGood, info: speedInfo, warn: speedWarn },
    cache: { good: cacheGood, info: cacheInfo, warn: cacheWarn },
    ttft: { warn: ttftWarn, danger: ttftDanger },
  };
}

export const CONTEXT_CHANNEL_COLOR_KEYS = Object.freeze([
  'assistant',
  'toolResults',
  'userInput',
  'subagent',
  'systemTools',
  'systemPrompt',
  'skills',
  'userRules',
  'mcpTools',
  'checkpoint',
]);

export function normalizeContextChannelColors(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const key of CONTEXT_CHANNEL_COLOR_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
    const hex = normalizeHexColor(src[key], '');
    if (hex) out[key] = hex;
  }
  return out;
}

export const MAX_CUSTOM_STRUCTURE_PRESETS = 8;

export const BUILTIN_STRUCTURE_PRESETS = Object.freeze({
  default: Object.freeze({
    id: 'default',
    builtin: true,
    patch: Object.freeze({
      topbarCapsuleSlots: [...DEFAULT_TOPBAR_SLOTS],
      hoverModules: [...DEFAULT_HOVER_MODULES],
      overviewModules: [...DEFAULT_OVERVIEW_MODULES],
      overviewMetrics: [...DEFAULT_OVERVIEW_METRICS],
      stepTableColumns: [...DEFAULT_STEP_TABLE_COLUMNS],
      quotaDisplayMode: DEFAULT_QUOTA_DISPLAY_MODE,
      quotaVisualStyle: DEFAULT_QUOTA_VISUAL_STYLE,
      quotaResetTimeFormat: DEFAULT_QUOTA_RESET_TIME_FORMAT,
      quotaPaceMarker: DEFAULT_QUOTA_PACE_MARKER,
    }),
  }),
  minimal: Object.freeze({
    id: 'minimal',
    builtin: true,
    patch: Object.freeze({
      topbarCapsuleSlots: ['context', 'quota_auto'],
      hoverModules: ['context', 'quotas'],
      overviewModules: ['context', 'quotas'],
      overviewMetrics: ['tps', 'ttft'],
      stepTableColumns: ['step', 'model', 'tps', 'cost'],
      quotaDisplayMode: 'remaining',
      quotaVisualStyle: 'bar',
      quotaResetTimeFormat: 'relative',
      quotaPaceMarker: 'overpace',
    }),
  }),
});

export function normalizeStructurePresets(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seenIds = new Set(['default', 'minimal']);
  for (const item of raw) {
    if (out.length >= MAX_CUSTOM_STRUCTURE_PRESETS) break;
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 40);
    const name = String(item.name || '').trim().slice(0, 32);
    if (!id || !name || seenIds.has(id)) continue;
    seenIds.add(id);
    const p = item.patch && typeof item.patch === 'object' ? item.patch : {};
    out.push({
      id,
      name,
      patch: {
        topbarCapsuleSlots: normalizeTopbarCapsuleSlots(p.topbarCapsuleSlots),
        hoverModules: normalizeHoverModules(p.hoverModules),
        overviewModules: normalizeOverviewModules(p.overviewModules),
        overviewMetrics: normalizeOverviewMetrics(p.overviewMetrics),
        stepTableColumns: normalizeStepTableColumns(p.stepTableColumns),
        quotaDisplayMode: normalizeQuotaDisplayMode(p.quotaDisplayMode),
        quotaVisualStyle: normalizeQuotaVisualStyle(p.quotaVisualStyle),
        quotaResetTimeFormat: normalizeQuotaResetTimeFormat(p.quotaResetTimeFormat),
        quotaPaceMarker: normalizeQuotaPaceMarker(p.quotaPaceMarker),
      },
    });
  }
  return out;
}
