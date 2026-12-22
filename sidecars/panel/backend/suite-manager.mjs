/**
 * @fileoverview Kuromi Suite 统一配置管理、模块版本计算与双引擎热重载控制层。
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, PLUGIN_ROOT, isPlainObject, loadJson, lsRuntimeEndpoint, saveJson } from './config.mjs';
import { reloadViaCdp } from '../../../installer/manage-suite.mjs';

export const SUITE_CONFIG_FILE = join(DATA_DIR, 'suite-config.json');

const MODULES_DIR = join(PLUGIN_ROOT, 'modules');
const THEME_SCRIPT_FILE = join(MODULES_DIR, 'theme', 'kuromi-theme.js');
const EFFORT_SCRIPT_FILE = join(MODULES_DIR, 'effort', 'effort-slider.js');
const FORCE_TURBO_SCRIPT_FILE = join(MODULES_DIR, 'permission', 'force-turbo.js');
const ZH_ENGINE_FILE = join(MODULES_DIR, 'i18n', 'zh-engine.js');
const CUSTOM_DICT_FILE = join(MODULES_DIR, 'i18n', 'custom-dict.json');
const PLUGIN_MANIFEST_FILE = join(PLUGIN_ROOT, 'plugin.json');
const PLUGIN_LOGO_FILE = join(PLUGIN_ROOT, 'assets', 'logo.png');

const SUITE_CONFIG_STAT_TTL_MS = 1000;
const SUITE_VERSIONS_TTL_MS = 2000;
const PLUGIN_META_TTL_MS = 10000;
const suiteConfigMemo = {
  checkedAtMs: 0,
  mtimeMs: -1,
  size: -1,
  raw: null,
};
const suiteModuleVersionsMemo = {
  ts: 0,
  sig: '',
  value: null,
};
const pluginMetaMemo = {
  ts: 0,
  value: null,
};
let cachedLogoDataUrl = null;

function readPluginMeta() {
  const now = Date.now();
  if (pluginMetaMemo.value && now - pluginMetaMemo.ts < PLUGIN_META_TTL_MS) {
    return pluginMetaMemo.value;
  }
  const raw = loadJson(PLUGIN_MANIFEST_FILE, {});
  const meta = {
    version: typeof raw?.version === 'string' && raw.version.trim() ? raw.version.trim() : '2.3.1',
    displayName:
      typeof raw?.displayName === 'string' && raw.displayName.trim()
        ? raw.displayName.trim()
        : 'KuroGravity',
    description: typeof raw?.description === 'string' ? raw.description.trim() : '',
    author: typeof raw?.author === 'string' && raw.author.trim() ? raw.author.trim() : 'KuroGravity',
  };
  pluginMetaMemo.ts = now;
  pluginMetaMemo.value = meta;
  return meta;
}

export function invalidateSuiteMemo() {
  pluginMetaMemo.ts = 0;
  pluginMetaMemo.value = null;
  suiteModuleVersionsMemo.ts = 0;
  suiteModuleVersionsMemo.value = null;
}

function readPluginLogoDataUrl() {
  if (cachedLogoDataUrl !== null) return cachedLogoDataUrl;
  try {
    if (existsSync(PLUGIN_LOGO_FILE)) {
      const b64 = readFileSync(PLUGIN_LOGO_FILE).toString('base64');
      cachedLogoDataUrl = `data:image/png;base64,${b64}`;
      return cachedLogoDataUrl;
    }
  } catch {}
  cachedLogoDataUrl = '';
  return cachedLogoDataUrl;
}

function getFileMtimeMs(filePath) {
  try {
    const st = statSync(filePath, { throwIfNoEntry: false });
    return st ? Math.floor(st.mtimeMs || 0) : 0;
  } catch {
    return 0;
  }
}

function readTextSafe(filePath) {
  try {
    return existsSync(filePath) ? readFileSync(filePath, 'utf8') : '';
  } catch {
    return '';
  }
}

const VALID_RUNNING_EFFECTS = new Set(['webgl-flame', 'embers', 'apple-glow', 'voice-glow', 'frosted-rays', 'off']);
const VALID_THEME_PRESETS = new Set(['kuromi', 'claude']);
const VALID_EFFORT_STYLES = new Set(['potion', 'claude', 'codex', 'arc', 'rings', 'nebula', 'jelly']);
const VALID_EFFORT_INK_FADES = new Set(['ink', 'theme', 'off']);
const VALID_MODEL_SELECTOR_POSITIONS = new Set(['left', 'right']);
const VALID_PERFORMANCE_MODES = new Set(['off', 'balanced', 'eco']);

export function normalizeModelSelectorPosition(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return VALID_MODEL_SELECTOR_POSITIONS.has(clean) ? clean : 'right';
}

export function normalizePerformanceMode(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return VALID_PERFORMANCE_MODES.has(clean) ? clean : 'eco';
}

export function normalizeThemePreset(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return VALID_THEME_PRESETS.has(clean) ? clean : 'kuromi';
}

export function normalizeRunningEffect(val) {
  const clean = typeof val === 'string' ? val.trim() : '';
  if (clean === 'frosted-rays-v2') return 'frosted-rays';
  return VALID_RUNNING_EFFECTS.has(clean) ? clean : 'webgl-flame';
}

export function normalizeRunningEffectIntensity(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 1.0;
  const clamped = Math.min(1.6, Math.max(0.3, num));
  return Math.round(clamped * 100) / 100;
}

export function normalizeRunningEffectRange(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 220;
  return Math.round(Math.min(360, Math.max(140, num)));
}

export function normalizeEffortSliderStyle(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return VALID_EFFORT_STYLES.has(clean) ? clean : 'potion';
}

export function normalizeEffortSliderInkFade(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  if (clean === 'kuromi') return 'theme';
  return VALID_EFFORT_INK_FADES.has(clean) ? clean : 'ink';
}

function hasExplicitEffortConfig(raw) {
  if (!isPlainObject(raw)) return false;
  return (
    typeof raw.effortSliderEnabled === 'boolean' ||
    typeof raw.effortSliderStyle === 'string' ||
    typeof raw.effortSliderShake === 'boolean' ||
    typeof raw.effortSliderTintTrigger === 'boolean' ||
    typeof raw.effortSliderInkFade === 'string' ||
    typeof raw.modelSelectorPosition === 'string'
  );
}

export function normalizeSuiteConfig(raw) {
  const safe = isPlainObject(raw) ? raw : {};
  return {
    themeEnabled: safe.themeEnabled !== false,
    themePreset: normalizeThemePreset(safe.themePreset),
    runningEffect: normalizeRunningEffect(safe.runningEffect),
    runningEffectIntensity: normalizeRunningEffectIntensity(safe.runningEffectIntensity),
    runningEffectRange: normalizeRunningEffectRange(safe.runningEffectRange),
    innerFlameEnabled: safe.innerFlameEnabled !== false,
    idleDitherBeamEnabled: safe.idleDitherBeamEnabled === true,
    composerSnowEnabled: safe.composerSnowEnabled === true,
    i18nEnabled: safe.i18nEnabled !== false,
    showLegacyZhBadge: false,
    effortSliderEnabled: safe.effortSliderEnabled !== false,
    effortSliderStyle: normalizeEffortSliderStyle(safe.effortSliderStyle),
    effortSliderShake: safe.effortSliderShake !== false,
    effortSliderTintTrigger: safe.effortSliderTintTrigger !== false,
    effortSliderInkFade: normalizeEffortSliderInkFade(safe.effortSliderInkFade),
    modelSelectorPosition: normalizeModelSelectorPosition(safe.modelSelectorPosition),
    performanceMode: normalizePerformanceMode(safe.performanceMode),
    forceTurboEnabled: safe.forceTurboEnabled === true,
  };
}

export function loadSuiteConfig() {
  if (lsRuntimeEndpoint.addr === 'test.invalid') {
    return normalizeSuiteConfig(loadJson(SUITE_CONFIG_FILE, {}));
  }
  const now = Date.now();
  if (suiteConfigMemo.raw !== null && now - suiteConfigMemo.checkedAtMs < SUITE_CONFIG_STAT_TTL_MS) {
    return normalizeSuiteConfig(suiteConfigMemo.raw);
  }
  let st = null;
  try {
    st = statSync(SUITE_CONFIG_FILE, { throwIfNoEntry: false });
  } catch {
    st = null;
  }
  if (!st) {
    suiteConfigMemo.checkedAtMs = now;
    suiteConfigMemo.mtimeMs = 0;
    suiteConfigMemo.size = 0;
    suiteConfigMemo.raw = {};
    return normalizeSuiteConfig(suiteConfigMemo.raw);
  }
  const mtimeMs = Number(st.mtimeMs || 0);
  const size = Number(st.size || 0);
  if (suiteConfigMemo.raw !== null && suiteConfigMemo.mtimeMs === mtimeMs && suiteConfigMemo.size === size) {
    suiteConfigMemo.checkedAtMs = now;
    return normalizeSuiteConfig(suiteConfigMemo.raw);
  }
  const parsed = loadJson(SUITE_CONFIG_FILE, {});
  suiteConfigMemo.checkedAtMs = now;
  suiteConfigMemo.mtimeMs = mtimeMs;
  suiteConfigMemo.size = size;
  suiteConfigMemo.raw = isPlainObject(parsed) ? parsed : {};
  return normalizeSuiteConfig(suiteConfigMemo.raw);
}

export function saveSuiteConfig(patch) {
  const prev = loadSuiteConfig();
  const next = normalizeSuiteConfig({ ...prev, ...(isPlainObject(patch) ? patch : {}) });
  saveJson(SUITE_CONFIG_FILE, next);
  suiteConfigMemo.checkedAtMs = 0;
  suiteConfigMemo.mtimeMs = -1;
  suiteConfigMemo.size = -1;
  suiteConfigMemo.raw = null;
  suiteModuleVersionsMemo.ts = 0;
  return next;
}

export function loadCustomDict() {
  const raw = loadJson(CUSTOM_DICT_FILE, {});
  if (!isPlainObject(raw)) return {};
  const clean = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k === 'string' && typeof v === 'string' && k.trim()) {
      clean[k] = v;
    }
  }
  return clean;
}

export function getSuiteModuleVersions(cfg) {
  const hasExplicitCfg = cfg !== undefined;
  const resolvedCfg = hasExplicitCfg ? cfg : loadSuiteConfig();
  const isTestEnv = lsRuntimeEndpoint.addr === 'test.invalid';
  const pluginVer = readPluginMeta().version;
  const presetSig = normalizeThemePreset(resolvedCfg?.themePreset);
  const effectSig = normalizeRunningEffect(resolvedCfg?.runningEffect);
  const intensitySig = normalizeRunningEffectIntensity(resolvedCfg?.runningEffectIntensity);
  const rangeSig = normalizeRunningEffectRange(resolvedCfg?.runningEffectRange);
  const innerFlameFlag = resolvedCfg?.innerFlameEnabled !== false ? 1 : 0;
  const idleDitherFlag = resolvedCfg?.idleDitherBeamEnabled === true ? 1 : 0;
  const composerSnowFlag = resolvedCfg?.composerSnowEnabled === true ? 1 : 0;
  const effortEnabledFlag = resolvedCfg?.effortSliderEnabled !== false ? 1 : 0;
  const effortStyleSig = normalizeEffortSliderStyle(resolvedCfg?.effortSliderStyle);
  const effortShakeFlag = resolvedCfg?.effortSliderShake !== false ? 1 : 0;
  const effortTintFlag = resolvedCfg?.effortSliderTintTrigger !== false ? 1 : 0;
  const effortInkSig = normalizeEffortSliderInkFade(resolvedCfg?.effortSliderInkFade);
  const modelPosSig = normalizeModelSelectorPosition(resolvedCfg?.modelSelectorPosition);
  const perfSig = normalizePerformanceMode(resolvedCfg?.performanceMode);
  const forceTurboFlag = resolvedCfg?.forceTurboEnabled === true ? 1 : 0;
  const cfgSig = `${pluginVer}:${resolvedCfg?.themeEnabled ? 1 : 0}:${presetSig}:${effectSig}:${intensitySig}:${rangeSig}:${innerFlameFlag}:${idleDitherFlag}:${composerSnowFlag}:${resolvedCfg?.i18nEnabled ? 1 : 0}:${resolvedCfg?.showLegacyZhBadge ? 1 : 0}:${effortEnabledFlag}:${effortStyleSig}:${effortShakeFlag}:${effortTintFlag}:${effortInkSig}:${modelPosSig}:${perfSig}:${forceTurboFlag}`;
  const now = Date.now();
  if (
    !hasExplicitCfg &&
    !isTestEnv &&
    suiteModuleVersionsMemo.value &&
    suiteModuleVersionsMemo.sig === cfgSig &&
    now - suiteModuleVersionsMemo.ts < SUITE_VERSIONS_TTL_MS
  ) {
    return { ...suiteModuleVersionsMemo.value };
  }
  const themeMtime = getFileMtimeMs(THEME_SCRIPT_FILE);
  const zhMtime = getFileMtimeMs(ZH_ENGINE_FILE);
  const customMtime = getFileMtimeMs(CUSTOM_DICT_FILE);
  const effortMtime = getFileMtimeMs(EFFORT_SCRIPT_FILE);
  const forceTurboMtime = getFileMtimeMs(FORCE_TURBO_SCRIPT_FILE);
  const versions = {
    themeVer: `${themeMtime}:${pluginVer}:${resolvedCfg.themeEnabled ? 1 : 0}:${presetSig}:${effectSig}:${innerFlameFlag}:${idleDitherFlag}:${composerSnowFlag}:${intensitySig}:${rangeSig}:${perfSig}`,
    i18nVer: `${zhMtime}:${customMtime}:${resolvedCfg.i18nEnabled ? 1 : 0}:${resolvedCfg.showLegacyZhBadge ? 1 : 0}`,
    effortVer: `${effortMtime}:${pluginVer}:${effortEnabledFlag}:${effortStyleSig}:${effortShakeFlag}:${effortTintFlag}:${effortInkSig}:${modelPosSig}:${perfSig}`,
    forceTurboVer: `${forceTurboMtime}:${pluginVer}:${forceTurboFlag}`,
  };
  if (!hasExplicitCfg && !isTestEnv) {
    suiteModuleVersionsMemo.ts = now;
    suiteModuleVersionsMemo.sig = cfgSig;
    suiteModuleVersionsMemo.value = versions;
  }
  return versions;
}

export function buildI18nInjectionScript(forceReload = true) {
  const zhCode = readTextSafe(ZH_ENGINE_FILE);
  if (!zhCode) return '';
  const cfg = loadSuiteConfig();
  const versions = getSuiteModuleVersions(cfg);
  const customDict = loadCustomDict();
  return `(() => {
  window.__KUROMI_I18N_ENABLED__ = ${JSON.stringify(cfg.i18nEnabled)};
  window.__KUROMI_I18N_SHOW_LEGACY_BADGE__ = ${JSON.stringify(cfg.showLegacyZhBadge)};
  window.__KUROMI_I18N_CUSTOM_DICT__ = ${JSON.stringify(customDict)};
  window.__KUROMI_I18N_VERSION__ = ${JSON.stringify(versions.i18nVer)};
  window.__KUROMI_I18N_FORCE_RELOAD__ = ${JSON.stringify(Boolean(forceReload))};
})();\n${zhCode}`;
}

export function buildThemeInjectionScript(forceReload = true) {
  const themeCode = readTextSafe(THEME_SCRIPT_FILE);
  if (!themeCode) return '';
  const cfg = loadSuiteConfig();
  const versions = getSuiteModuleVersions(cfg);
  const meta = readPluginMeta();
  return `(() => {
  window.__KUROMI_THEME_ENABLED__ = ${JSON.stringify(cfg.themeEnabled)};
  window.__KUROMI_THEME_PRESET__ = ${JSON.stringify(cfg.themePreset)};
  window.__KUROMI_PLUGIN_VERSION__ = ${JSON.stringify(meta.version)};
  window.__KUROMI_RUNNING_EFFECT__ = ${JSON.stringify(cfg.runningEffect)};
  window.__KUROMI_RUNNING_EFFECT_INTENSITY__ = ${JSON.stringify(cfg.runningEffectIntensity)};
  window.__KUROMI_RUNNING_EFFECT_RANGE__ = ${JSON.stringify(cfg.runningEffectRange)};
  window.__KUROMI_INNER_FLAME_ENABLED__ = ${JSON.stringify(cfg.innerFlameEnabled)};
  window.__KUROMI_IDLE_DITHER_BEAM_ENABLED__ = ${JSON.stringify(cfg.idleDitherBeamEnabled)};
  window.__KUROMI_COMPOSER_SNOW_ENABLED__ = ${JSON.stringify(cfg.composerSnowEnabled)};
  window.__KUROMI_PERFORMANCE_MODE__ = ${JSON.stringify(cfg.performanceMode)};
  window.__KUROMI_THEME_VERSION__ = ${JSON.stringify(versions.themeVer)};
  window.__AGY_CODEX_THEME_FORCE_RELOAD__ = ${JSON.stringify(Boolean(forceReload))};
  window.__AGY_CODEX_THEME_LOCKED__ = false;
})();\n${themeCode}`;
}

export function buildEffortInjectionScript(forceReload = true) {
  const effortCode = readTextSafe(EFFORT_SCRIPT_FILE);
  if (!effortCode) return '';
  const rawFile = loadJson(SUITE_CONFIG_FILE, {});
  const explicit = hasExplicitEffortConfig(rawFile);
  const cfg = loadSuiteConfig();
  const versions = getSuiteModuleVersions(cfg);
  const meta = readPluginMeta();
  return `(() => {
  window.__KUROMI_PLUGIN_VERSION__ = ${JSON.stringify(meta.version)};
  window.__KUROMI_THEME_ENABLED__ = ${JSON.stringify(cfg.themeEnabled)};
  window.__KUROMI_THEME_PRESET__ = ${JSON.stringify(cfg.themePreset)};
  window.__KUROMI_EFFORT_ENABLED__ = ${JSON.stringify(cfg.effortSliderEnabled)};
  window.__KUROMI_EFFORT_CONFIG_EXPLICIT__ = ${JSON.stringify(explicit)};
  window.__KUROMI_EFFORT_CONFIG__ = ${JSON.stringify({
    style: cfg.effortSliderStyle,
    shake: cfg.effortSliderShake,
    tintTrigger: cfg.effortSliderTintTrigger,
    inkFade: cfg.effortSliderInkFade,
    modelSelectorPosition: cfg.modelSelectorPosition,
  })};
  window.__KUROMI_EFFORT_VERSION__ = ${JSON.stringify(versions.effortVer)};
  window.__KUROMI_PERFORMANCE_MODE__ = ${JSON.stringify(cfg.performanceMode)};
  window.__KUROMI_EFFORT_FORCE_RELOAD__ = ${JSON.stringify(Boolean(forceReload))};
})();\n${effortCode}`;
}

export function buildForceTurboInjectionScript(forceReload = true) {
  const forceTurboCode = readTextSafe(FORCE_TURBO_SCRIPT_FILE);
  if (!forceTurboCode) return '';
  const cfg = loadSuiteConfig();
  const versions = getSuiteModuleVersions(cfg);
  return `(() => {
  window.__KUROMI_FORCE_TURBO_ENABLED__ = ${JSON.stringify(Boolean(cfg.forceTurboEnabled))};
  window.__KUROMI_FORCE_TURBO_VERSION__ = ${JSON.stringify(versions.forceTurboVer)};
  window.__KUROMI_FORCE_TURBO_FORCE_RELOAD__ = ${JSON.stringify(Boolean(forceReload))};
})();\n${forceTurboCode}`;
}

export function getSuiteStatus() {
  const config = loadSuiteConfig();
  const versions = getSuiteModuleVersions(config);
  const customDict = loadCustomDict();
  const meta = readPluginMeta();
  return {
    ok: true,
    config,
    versions,
    customDict,
    customDictCount: Object.keys(customDict).length,
    pluginVersion: meta.version,
    pluginDisplayName: meta.displayName,
    pluginDescription: meta.description,
    pluginAuthor: meta.author,
    logoDataUrl: readPluginLogoDataUrl(),
    mode: 'cdp-pure',
  };
}

export async function executeSuiteAction(data, { syncWindowsFn = null } = {}) {
  const payload = isPlainObject(data) ? data : {};
  const action = String(payload.action || '').trim();

  if (action === 'setConfig') {
    const patch = {};
    if (typeof payload.themeEnabled === 'boolean') patch.themeEnabled = payload.themeEnabled;
    if (typeof payload.themePreset === 'string') {
      patch.themePreset = normalizeThemePreset(payload.themePreset);
    }
    if (typeof payload.runningEffect === 'string') {
      patch.runningEffect = normalizeRunningEffect(payload.runningEffect);
    }
    if (
      payload.runningEffectIntensity !== undefined &&
      Number.isFinite(Number(payload.runningEffectIntensity))
    ) {
      patch.runningEffectIntensity = normalizeRunningEffectIntensity(
        payload.runningEffectIntensity
      );
    }
    if (
      payload.runningEffectRange !== undefined &&
      Number.isFinite(Number(payload.runningEffectRange))
    ) {
      patch.runningEffectRange = normalizeRunningEffectRange(payload.runningEffectRange);
    }
    if (typeof payload.innerFlameEnabled === 'boolean') {
      patch.innerFlameEnabled = payload.innerFlameEnabled;
    }
    if (typeof payload.idleDitherBeamEnabled === 'boolean') {
      patch.idleDitherBeamEnabled = payload.idleDitherBeamEnabled;
    }
    if (typeof payload.composerSnowEnabled === 'boolean') {
      patch.composerSnowEnabled = payload.composerSnowEnabled;
    }
    if (typeof payload.i18nEnabled === 'boolean') patch.i18nEnabled = payload.i18nEnabled;
    if (typeof payload.showLegacyZhBadge === 'boolean') {
      patch.showLegacyZhBadge = payload.showLegacyZhBadge;
    }
    if (typeof payload.effortSliderEnabled === 'boolean') {
      patch.effortSliderEnabled = payload.effortSliderEnabled;
    }
    if (typeof payload.effortSliderStyle === 'string') {
      patch.effortSliderStyle = normalizeEffortSliderStyle(payload.effortSliderStyle);
    }
    if (typeof payload.effortSliderShake === 'boolean') {
      patch.effortSliderShake = payload.effortSliderShake;
    }
    if (typeof payload.effortSliderTintTrigger === 'boolean') {
      patch.effortSliderTintTrigger = payload.effortSliderTintTrigger;
    }
    if (typeof payload.effortSliderInkFade === 'string') {
      patch.effortSliderInkFade = normalizeEffortSliderInkFade(payload.effortSliderInkFade);
    }
    if (typeof payload.modelSelectorPosition === 'string') {
      patch.modelSelectorPosition = normalizeModelSelectorPosition(payload.modelSelectorPosition);
    }
    if (typeof payload.performanceMode === 'string') {
      patch.performanceMode = normalizePerformanceMode(payload.performanceMode);
    }
    if (typeof payload.forceTurboEnabled === 'boolean') {
      patch.forceTurboEnabled = payload.forceTurboEnabled;
    }
    const skipReload = payload.skipReload === true;
    const config = saveSuiteConfig(patch);
    const cdpRes = skipReload
      ? { ok: true, count: 0 }
      : await reloadViaCdp().catch(() => ({ ok: false, count: 0 }));
    if (!skipReload && typeof syncWindowsFn === 'function') {
      void Promise.resolve(syncWindowsFn({ forceReinject: false })).catch(() => {});
    }
    return {
      ...getSuiteStatus(),
      action: 'setConfig',
      config,
      reloadedCount: Number(cdpRes?.count || 0),
    };
  }

  if (action === 'reload') {
    suiteModuleVersionsMemo.ts = 0;
    const cdpRes = await reloadViaCdp().catch((err) => ({
      ok: false,
      count: 0,
      reason: err?.message || 'reload failed',
    }));
    if (typeof syncWindowsFn === 'function') {
      void Promise.resolve(syncWindowsFn({ forceReinject: false })).catch(() => {});
    }
    return {
      ...getSuiteStatus(),
      action: 'reload',
      reloadOk: Boolean(cdpRes?.ok),
      reloadedCount: Number(cdpRes?.count || 0),
      reason: cdpRes?.reason || '',
    };
  }

  if (action === 'saveCustomDict') {
    const rawDict = isPlainObject(payload.customDict) ? payload.customDict : {};
    const cleanDict = {};
    for (const [k, v] of Object.entries(rawDict)) {
      const cleanKey = typeof k === 'string' ? k.trim() : '';
      if (cleanKey && typeof v === 'string' && v.trim()) {
        cleanDict[cleanKey] = v;
      }
    }
    const saved = saveJson(CUSTOM_DICT_FILE, cleanDict);
    suiteModuleVersionsMemo.ts = 0;
    const cdpRes = await reloadViaCdp().catch(() => ({ ok: false, count: 0 }));
    if (typeof syncWindowsFn === 'function') {
      void Promise.resolve(syncWindowsFn({ forceReinject: false })).catch(() => {});
    }
    return {
      ...getSuiteStatus(),
      ok: Boolean(saved),
      action: 'saveCustomDict',
      reloadedCount: Number(cdpRes?.count || 0),
    };
  }

  return {
    ...getSuiteStatus(),
    ok: false,
    error: `Unknown suite action: ${action}`,
  };
}
