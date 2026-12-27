#!/usr/bin/env node
/**
 * KuroGravity — 纯净 CDP 套件热重载工具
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
const VALID_CANVAS_BACKDROPS = new Set(['silk', 'aurora', 'prism', 'topo', 'off']);
const VALID_THEME_PRESETS = new Set(['kuromi', 'claude']);
const VALID_EFFORT_STYLES = new Set(['claude', 'codex', 'slosh', 'smoke', 'bands', 'grain', 'liquid']);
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

function normalizeCanvasBackdrop(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return VALID_CANVAS_BACKDROPS.has(clean) ? clean : 'silk';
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
  return VALID_EFFORT_STYLES.has(clean) ? clean : 'claude';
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
    canvasBackdrop: normalizeCanvasBackdrop(raw.canvasBackdrop),
    runningEffect: normalizeRunningEffect(raw.runningEffect),
    runningEffectIntensity: normalizeRunningEffectIntensity(raw.runningEffectIntensity),
    runningEffectRange: normalizeRunningEffectRange(raw.runningEffectRange),
    innerFlameEnabled: raw.innerFlameEnabled !== false,
    idleDitherBeamEnabled: raw.idleDitherBeamEnabled === true,
    composerSnowEnabled: raw.composerSnowEnabled === true,
    effortSliderEnabled: raw.effortSliderEnabled !== false,
    effortSliderStyle: normalizeEffortSliderStyle(raw.effortSliderStyle),
    effortSliderShake: raw.effortSliderShake !== false,
    effortSliderTintTrigger: raw.effortSliderTintTrigger !== false,
    effortSliderInkFade: normalizeEffortSliderInkFade(raw.effortSliderInkFade),
    modelSelectorPosition: normalizeModelSelectorPosition(raw.modelSelectorPosition),
    effortConfigExplicit: hasExplicitEffortConfig(raw),
    performanceMode: normalizePerformanceMode(raw.performanceMode),
    forceTurboEnabled: raw.forceTurboEnabled === true,
    workbenchEnabled: raw.workbenchEnabled !== false,
  };
}

function readPluginVersion() {
  const raw = safeReadJson(path.join(PLUGIN_ROOT, 'plugin.json'), {});
  return typeof raw?.version === 'string' && raw.version.trim() ? raw.version.trim() : '2.4.1';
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
  const workbenchFile = path.join(PLUGIN_ROOT, 'modules', 'workbench', 'workbench.js');

  const cfg = readSuiteConfigSnapshot();
  const themeCode = fs.existsSync(themeFile) ? fs.readFileSync(themeFile, 'utf8') : '';
  const effortCode = fs.existsSync(effortFile) ? fs.readFileSync(effortFile, 'utf8') : '';
  const forceTurboCode = fs.existsSync(forceTurboFile) ? fs.readFileSync(forceTurboFile, 'utf8') : '';
  const workbenchCode = fs.existsSync(workbenchFile) ? fs.readFileSync(workbenchFile, 'utf8') : '';

  const pluginVer = readPluginVersion();
  const themeVer = `${getMtime(themeFile)}:${pluginVer}:${cfg.themeEnabled ? 1 : 0}:${cfg.themePreset}:${cfg.canvasBackdrop}:${cfg.runningEffect}:${cfg.innerFlameEnabled ? 1 : 0}:${cfg.idleDitherBeamEnabled ? 1 : 0}:${cfg.composerSnowEnabled ? 1 : 0}:${cfg.runningEffectIntensity}:${cfg.runningEffectRange}:${cfg.performanceMode}`;
  const effortVer = `${getMtime(effortFile)}:${pluginVer}:${cfg.effortSliderEnabled ? 1 : 0}:${cfg.effortSliderStyle}:${cfg.effortSliderShake ? 1 : 0}:${cfg.effortSliderTintTrigger ? 1 : 0}:${cfg.effortSliderInkFade}:${cfg.modelSelectorPosition}:${cfg.performanceMode}`;
  const forceTurboVer = `${getMtime(forceTurboFile)}:${pluginVer}:${cfg.forceTurboEnabled ? 1 : 0}`;
  const workbenchVer = `${getMtime(workbenchFile)}:${pluginVer}:${cfg.workbenchEnabled ? 1 : 0}:${cfg.themeEnabled ? 1 : 0}:${cfg.themePreset}`;

  const legacyI18nCleanupExpr = `(() => {
    try {
      if (typeof window.__KUROMI_I18N_CLEANUP__ === 'function') window.__KUROMI_I18N_CLEANUP__();
    } catch {}
    try {
      delete window.__KUROMI_I18N_ENABLED__;
      delete window.__KUROMI_I18N_SHOW_LEGACY_BADGE__;
      delete window.__KUROMI_I18N_CUSTOM_DICT__;
      delete window.__KUROMI_I18N_VERSION__;
      delete window.__KUROMI_I18N_FORCE_RELOAD__;
      delete window.__KUROMI_I18N_SHADOW_ROOTS__;
      delete window.__KUROMI_I18N_ON_SHADOW__;
      delete window.__KUROMI_I18N_ACTIVE__;
      delete window.__KUROMI_I18N_CLEANUP__;
    } catch {}
  })();`;

  const nativeI18nUnlockExpr = `(() => {
    try {
      if (window.__KUROMI_NATIVE_I18N_UNSUPPORTED__ === true) return;
      const now = Date.now();
      if (window.__KUROMI_NATIVE_I18N_INFLIGHT__ && now - Number(window.__KUROMI_NATIVE_I18N_INFLIGHT__ || 0) < 4000) return;
      let i18nObj = window.__KUROMI_HOST_I18N_REF__ || null;
      if (i18nObj && (typeof i18nObj.setEnabled !== 'function' || i18nObj.isDisposed === true)) {
        i18nObj = null;
        window.__KUROMI_HOST_I18N_REF__ = null;
      }
      if (!i18nObj) {
        const root = document.getElementById('root') || (document.body && document.body.firstElementChild);
        const fk = root ? Object.keys(root).find((k) => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$')) : null;
        if (fk && root[fk]) {
          const q = [root[fk]];
          const visited = new Set();
          let seen = 0;
          while (q.length > 0 && seen < 6000) {
            const n = q.shift();
            if (!n || visited.has(n)) continue;
            visited.add(n);
            seen++;
            const p = n.memoizedProps;
            if (p && p.i18n && typeof p.i18n.setEnabled === 'function' && typeof p.i18n.setLocale === 'function') {
              i18nObj = p.i18n;
              break;
            }
            if (n.child) q.push(n.child);
            if (n.sibling) q.push(n.sibling);
          }
        }
        if (i18nObj) window.__KUROMI_HOST_I18N_REF__ = i18nObj;
      }
      if (i18nObj && i18nObj.enabled !== true) {
        window.__KUROMI_NATIVE_I18N_INFLIGHT__ = now;
        Promise.resolve(i18nObj.setEnabled(true)).catch(() => {}).finally(() => {
          window.__KUROMI_NATIVE_I18N_INFLIGHT__ = 0;
        });
      }
    } catch {}
  })();`;

  const themeExpr = themeCode
    ? `(() => {
        window.__KUROMI_THEME_ENABLED__ = ${JSON.stringify(Boolean(cfg.themeEnabled))};
        window.__KUROMI_THEME_PRESET__ = ${JSON.stringify(cfg.themePreset)};
        window.__KUROMI_CANVAS_BACKDROP__ = ${JSON.stringify(cfg.canvasBackdrop)};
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

  const workbenchExpr = workbenchCode
    ? `(() => {
        window.__KUROMI_PLUGIN_VERSION__ = ${JSON.stringify(pluginVer)};
        window.__KUROMI_THEME_ENABLED__ = ${JSON.stringify(Boolean(cfg.themeEnabled))};
        window.__KUROMI_THEME_PRESET__ = ${JSON.stringify(cfg.themePreset)};
        window.__KUROMI_WORKBENCH_ENABLED__ = ${JSON.stringify(Boolean(cfg.workbenchEnabled))};
        window.__KUROMI_WORKBENCH_VERSION__ = ${JSON.stringify(workbenchVer)};
        window.__KUROMI_WORKBENCH_FORCE_RELOAD__ = true;
      })();\n${workbenchCode}`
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
      await evaluateViaWebSocket(target.webSocketDebuggerUrl, `${legacyI18nCleanupExpr}\n;true;`);
      await evaluateViaWebSocket(target.webSocketDebuggerUrl, `${nativeI18nUnlockExpr}\n;true;`);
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
      if (workbenchExpr) {
        const r5 = await evaluateViaWebSocket(target.webSocketDebuggerUrl, `${workbenchExpr}\n;true;`);
        if (r5.ok) targetOk = true;
      }
      if (targetOk) count += 1;
    }
    return { ok: count > 0, count, themeVer, effortVer, forceTurboVer, workbenchVer };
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
