#!/usr/bin/env node
/**
 * KuroGravity — 纯净 CDP 主题与汉化热重载工具
 *
 * 用法：
 *   node installer/manage-suite.mjs reload
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');

function resolveSuiteDataDir() {
  const explicitDataDir = String(process.env.USAGE_MONITOR_DATA_DIR || process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR || '').trim();
  if (explicitDataDir) return explicitDataDir;
  const geminiBase = String(process.env.ANTIGRAVITY_GEMINI_DIR || '').trim() || path.join(os.homedir(), '.gemini');
  const desktopDir = path.join(geminiBase, 'antigravity', 'sidecar_data', 'kurogravity', 'panel', 'data');
  const cliDir = path.join(geminiBase, 'antigravity-cli', 'sidecar_data', 'kurogravity', 'panel', 'data');
  if (fs.existsSync(desktopDir)) return desktopDir;
  if (fs.existsSync(cliDir)) return cliDir;
  return desktopDir;
}

const SUITE_CONFIG_PATH = path.join(resolveSuiteDataDir(), 'suite-config.json');

function safeReadJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : fallback;
  } catch {
    return fallback;
  }
}

const VALID_RUNNING_EFFECTS = new Set(['webgl-flame', 'embers', 'apple-glow', 'voice-glow', 'frosted-rays', 'off']);
const VALID_THEME_PRESETS = new Set(['kuromi', 'claude']);
const VALID_EFFORT_STYLES = new Set(['potion', 'claude', 'codex', 'arc', 'rings', 'nebula', 'jelly']);
const VALID_EFFORT_INK_FADES = new Set(['ink', 'theme', 'off']);
const VALID_PERFORMANCE_MODES = new Set(['off', 'balanced', 'eco']);

function normalizePerformanceMode(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return VALID_PERFORMANCE_MODES.has(clean) ? clean : 'eco';
}

function normalizeThemePreset(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return VALID_THEME_PRESETS.has(clean) ? clean : 'kuromi';
}

function normalizeRunningEffect(val) {
  const clean = typeof val === 'string' ? val.trim() : '';
  if (clean === 'frosted-rays-v2') return 'frosted-rays';
  return VALID_RUNNING_EFFECTS.has(clean) ? clean : 'webgl-flame';
}

function normalizeRunningEffectIntensity(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 1.0;
  return Math.round(Math.min(1.6, Math.max(0.3, num)) * 100) / 100;
}

function normalizeRunningEffectRange(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 220;
  return Math.round(Math.min(360, Math.max(140, num)));
}

function normalizeEffortSliderStyle(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return VALID_EFFORT_STYLES.has(clean) ? clean : 'potion';
}

function normalizeEffortSliderInkFade(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  if (clean === 'kuromi') return 'theme';
  return VALID_EFFORT_INK_FADES.has(clean) ? clean : 'ink';
}

function normalizeModelSelectorPosition(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return clean === 'left' || clean === 'right' ? clean : 'right';
}

function hasExplicitEffortConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  return (
    typeof raw.effortSliderEnabled === 'boolean' ||
    typeof raw.effortSliderStyle === 'string' ||
    typeof raw.effortSliderShake === 'boolean' ||
    typeof raw.effortSliderTintTrigger === 'boolean' ||
    typeof raw.effortSliderInkFade === 'string' ||
    typeof raw.modelSelectorPosition === 'string'
  );
}

function readSuiteConfigSnapshot() {
  const raw = safeReadJson(SUITE_CONFIG_PATH, {});
  return {
    themeEnabled: raw.themeEnabled !== false,
    themePreset: normalizeThemePreset(raw.themePreset),
    runningEffect: normalizeRunningEffect(raw.runningEffect),
    runningEffectIntensity: normalizeRunningEffectIntensity(raw.runningEffectIntensity),
    runningEffectRange: normalizeRunningEffectRange(raw.runningEffectRange),
    innerFlameEnabled: raw.innerFlameEnabled !== false,
    idleDitherBeamEnabled: raw.idleDitherBeamEnabled === true,
    composerSnowEnabled: raw.composerSnowEnabled === true,
    i18nEnabled: raw.i18nEnabled !== false,
    showLegacyZhBadge: false,
    effortSliderEnabled: raw.effortSliderEnabled !== false,
    effortSliderStyle: normalizeEffortSliderStyle(raw.effortSliderStyle),
    effortSliderShake: raw.effortSliderShake !== false,
    effortSliderTintTrigger: raw.effortSliderTintTrigger !== false,
    effortSliderInkFade: normalizeEffortSliderInkFade(raw.effortSliderInkFade),
    modelSelectorPosition: normalizeModelSelectorPosition(raw.modelSelectorPosition),
    effortConfigExplicit: hasExplicitEffortConfig(raw),
    performanceMode: normalizePerformanceMode(raw.performanceMode),
    forceTurboEnabled: raw.forceTurboEnabled === true,
  };
}

function readPluginVersion() {
  const raw = safeReadJson(path.join(PLUGIN_ROOT, 'plugin.json'), {});
  return typeof raw?.version === 'string' && raw.version.trim() ? raw.version.trim() : '2.3.0';
}

function getMtime(filePath) {
  try {
    return fs.existsSync(filePath) ? Math.floor(fs.statSync(filePath).mtimeMs) : 0;
  } catch {
    return 0;
  }
}

function evaluateViaWebSocket(wsUrl, expression) {
  return new Promise((resolve) => {
    if (typeof WebSocket === 'undefined') {
      resolve({ ok: false, value: null });
      return;
    }
    const timer = setTimeout(() => resolve({ ok: false, value: null }), 3500);
    try {
      const ws = new WebSocket(wsUrl);
      ws.addEventListener('open', () => {
        ws.send(
          JSON.stringify({
            id: 1,
            method: 'Runtime.evaluate',
            params: {
              expression,
              returnByValue: true,
            },
          })
        );
      });
      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.id === 1) {
            clearTimeout(timer);
            ws.close();
            resolve({ ok: true, value: msg?.result?.result?.value ?? null });
          }
        } catch {}
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        resolve({ ok: false, value: null });
      });
    } catch {
      clearTimeout(timer);
      resolve({ ok: false, value: null });
    }
  });
}

function resolveDevToolsPortFileCandidates() {
  const out = [];
  const add = (p) => {
    const clean = String(p || '').trim();
    if (clean && !out.includes(clean)) out.push(clean);
  };
  add(process.env.ANTIGRAVITY_DEVTOOLS_PORT_FILE);
  if (process.platform === 'win32') {
    const appData = String(process.env.APPDATA || '').trim() || path.join(os.homedir(), 'AppData', 'Roaming');
    add(path.join(appData, 'Antigravity', 'DevToolsActivePort'));
    add(path.join(appData, 'Antigravity IDE', 'DevToolsActivePort'));
  } else if (process.platform === 'darwin') {
    add(path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'));
    add(path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity IDE', 'DevToolsActivePort'));
  } else {
    const xdgCfg = String(process.env.XDG_CONFIG_HOME || '').trim() || path.join(os.homedir(), '.config');
    add(path.join(xdgCfg, 'Antigravity', 'DevToolsActivePort'));
    add(path.join(xdgCfg, 'Antigravity IDE', 'DevToolsActivePort'));
  }
  return out;
}

function isReloadTargetUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  return (
    /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(url) ||
    url.startsWith('vscode-file://vscode-app/')
  );
}

export async function reloadViaCdp() {
  const portFile = resolveDevToolsPortFileCandidates().find((p) => fs.existsSync(p));
  if (!portFile) {
    return { ok: false, count: 0, reason: '未检测到运行中的 DevToolsActivePort 文件' };
  }

  const lines = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
  const port = Number(lines[0]);
  if (!port || Number.isNaN(port)) {
    return { ok: false, count: 0, reason: 'DevToolsActivePort 端口无效' };
  }

  const themeFile = path.join(PLUGIN_ROOT, 'modules', 'theme', 'kuromi-theme.js');
  const effortFile = path.join(PLUGIN_ROOT, 'modules', 'effort', 'effort-slider.js');
  const forceTurboFile = path.join(PLUGIN_ROOT, 'modules', 'permission', 'force-turbo.js');
  const zhFile = path.join(PLUGIN_ROOT, 'modules', 'i18n', 'zh-engine.js');
  const customDictFile = path.join(PLUGIN_ROOT, 'modules', 'i18n', 'custom-dict.json');

  const cfg = readSuiteConfigSnapshot();
  const customDict = safeReadJson(customDictFile, {});
  const themeCode = fs.existsSync(themeFile) ? fs.readFileSync(themeFile, 'utf8') : '';
  const effortCode = fs.existsSync(effortFile) ? fs.readFileSync(effortFile, 'utf8') : '';
  const forceTurboCode = fs.existsSync(forceTurboFile) ? fs.readFileSync(forceTurboFile, 'utf8') : '';
  const zhCode = fs.existsSync(zhFile) ? fs.readFileSync(zhFile, 'utf8') : '';

  const pluginVer = readPluginVersion();
  const themeVer = `${getMtime(themeFile)}:${pluginVer}:${cfg.themeEnabled ? 1 : 0}:${cfg.themePreset}:${cfg.runningEffect}:${cfg.innerFlameEnabled ? 1 : 0}:${cfg.idleDitherBeamEnabled ? 1 : 0}:${cfg.composerSnowEnabled ? 1 : 0}:${cfg.runningEffectIntensity}:${cfg.runningEffectRange}:${cfg.performanceMode}`;
  const i18nVer = `${getMtime(zhFile)}:${getMtime(customDictFile)}:${cfg.i18nEnabled ? 1 : 0}:0`;
  const effortVer = `${getMtime(effortFile)}:${pluginVer}:${cfg.effortSliderEnabled ? 1 : 0}:${cfg.effortSliderStyle}:${cfg.effortSliderShake ? 1 : 0}:${cfg.effortSliderTintTrigger ? 1 : 0}:${cfg.effortSliderInkFade}:${cfg.modelSelectorPosition}:${cfg.performanceMode}`;
  const forceTurboVer = `${getMtime(forceTurboFile)}:${pluginVer}:${cfg.forceTurboEnabled ? 1 : 0}`;

  const i18nExpr = zhCode
    ? `(() => {
        window.__KUROMI_I18N_ENABLED__ = ${JSON.stringify(Boolean(cfg.i18nEnabled))};
        window.__KUROMI_I18N_SHOW_LEGACY_BADGE__ = false;
        window.__KUROMI_I18N_CUSTOM_DICT__ = ${JSON.stringify(customDict)};
        window.__KUROMI_I18N_VERSION__ = ${JSON.stringify(i18nVer)};
      })();\n${zhCode}`
    : '';

  const themeExpr = themeCode
    ? `(() => {
        window.__KUROMI_THEME_ENABLED__ = ${JSON.stringify(Boolean(cfg.themeEnabled))};
        window.__KUROMI_THEME_PRESET__ = ${JSON.stringify(cfg.themePreset)};
        window.__KUROMI_PLUGIN_VERSION__ = ${JSON.stringify(pluginVer)};
        window.__KUROMI_RUNNING_EFFECT__ = ${JSON.stringify(cfg.runningEffect)};
        window.__KUROMI_RUNNING_EFFECT_INTENSITY__ = ${JSON.stringify(cfg.runningEffectIntensity)};
        window.__KUROMI_RUNNING_EFFECT_RANGE__ = ${JSON.stringify(cfg.runningEffectRange)};
        window.__KUROMI_INNER_FLAME_ENABLED__ = ${JSON.stringify(Boolean(cfg.innerFlameEnabled))};
        window.__KUROMI_IDLE_DITHER_BEAM_ENABLED__ = ${JSON.stringify(Boolean(cfg.idleDitherBeamEnabled))};
        window.__KUROMI_COMPOSER_SNOW_ENABLED__ = ${JSON.stringify(Boolean(cfg.composerSnowEnabled))};
        window.__KUROMI_PERFORMANCE_MODE__ = ${JSON.stringify(cfg.performanceMode)};
        window.__KUROMI_THEME_VERSION__ = ${JSON.stringify(themeVer)};
        window.__AGY_CODEX_THEME_FORCE_RELOAD__ = true;
        window.__AGY_CODEX_THEME_LOCKED__ = false;
      })();\n${themeCode}`
    : '';

  const effortExpr = effortCode
    ? `(() => {
        window.__KUROMI_PLUGIN_VERSION__ = ${JSON.stringify(pluginVer)};
        window.__KUROMI_THEME_ENABLED__ = ${JSON.stringify(Boolean(cfg.themeEnabled))};
        window.__KUROMI_THEME_PRESET__ = ${JSON.stringify(cfg.themePreset)};
        window.__KUROMI_EFFORT_ENABLED__ = ${JSON.stringify(Boolean(cfg.effortSliderEnabled))};
        window.__KUROMI_EFFORT_CONFIG_EXPLICIT__ = ${JSON.stringify(Boolean(cfg.effortConfigExplicit))};
        window.__KUROMI_EFFORT_CONFIG__ = ${JSON.stringify({
          style: cfg.effortSliderStyle,
          shake: cfg.effortSliderShake,
          tintTrigger: cfg.effortSliderTintTrigger,
          inkFade: cfg.effortSliderInkFade,
          modelSelectorPosition: cfg.modelSelectorPosition,
        })};
        window.__KUROMI_EFFORT_VERSION__ = ${JSON.stringify(effortVer)};
        window.__KUROMI_PERFORMANCE_MODE__ = ${JSON.stringify(cfg.performanceMode)};
        window.__KUROMI_EFFORT_FORCE_RELOAD__ = true;
      })();\n${effortCode}`
    : '';

  const forceTurboExpr = forceTurboCode
    ? `(() => {
        window.__KUROMI_FORCE_TURBO_ENABLED__ = ${JSON.stringify(Boolean(cfg.forceTurboEnabled))};
        window.__KUROMI_FORCE_TURBO_VERSION__ = ${JSON.stringify(forceTurboVer)};
        window.__KUROMI_FORCE_TURBO_FORCE_RELOAD__ = true;
      })();\n${forceTurboCode}`
    : '';

  try {
    const rawList = await new Promise((resolve, reject) => {
      const req = http.get(`http://127.0.0.1:${port}/json/list`, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`CDP HTTP ${res.statusCode}`));
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => resolve(body));
      });
      req.setTimeout(1500, () => req.destroy(new Error('CDP /json/list timeout')));
      req.on('error', reject);
    });
    const targets = JSON.parse(rawList);
    const hubTargets = Array.isArray(targets)
      ? targets.filter(
          (t) =>
            t.type === 'page' &&
            typeof t.webSocketDebuggerUrl === 'string' &&
            isReloadTargetUrl(t.url)
        )
      : [];

    let count = 0;
    for (const target of hubTargets) {
      let targetOk = false;
      if (i18nExpr) {
        const r1 = await evaluateViaWebSocket(target.webSocketDebuggerUrl, `${i18nExpr}\n;true;`);
        if (r1.ok) targetOk = true;
      }
      if (themeExpr) {
        const r2 = await evaluateViaWebSocket(target.webSocketDebuggerUrl, `${themeExpr}\n;true;`);
        if (r2.ok) targetOk = true;
      }
      if (effortExpr) {
        const r3 = await evaluateViaWebSocket(target.webSocketDebuggerUrl, `${effortExpr}\n;true;`);
        if (r3.ok) targetOk = true;
      }
      if (forceTurboExpr) {
        const r4 = await evaluateViaWebSocket(target.webSocketDebuggerUrl, `${forceTurboExpr}\n;true;`);
        if (r4.ok) targetOk = true;
      }
      if (targetOk) count += 1;
    }
    return { ok: count > 0, count, themeVer, i18nVer, effortVer, forceTurboVer };
  } catch (err) {
    return { ok: false, count: 0, reason: err?.message || 'CDP 连接失败' };
  }
}

async function runCli() {
  const cmd = String(process.argv[2] || 'reload').trim().toLowerCase();
  if (cmd === 'reload') {
    console.log(JSON.stringify(await reloadViaCdp(), null, 2));
    return;
  }
  console.log('用法: node installer/manage-suite.mjs reload');
}

const isDirectEntry =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectEntry) {
  void runCli();
}
