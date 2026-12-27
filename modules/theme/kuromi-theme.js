/**
 * Antigravity Codex Aurora Theme — 极光冰蓝（顶部实色 + 左侧半透明玻璃透底）主题渲染注入脚本
 *
 * 视觉设计与交互规范：
 * 1. 仅在浅色模式（body.theme-light 且非 dark/theme-dark）生效，深色模式严格保持原版外观；
 * 2. 顶部菜单栏（含右上角 titleBarOverlay）与右侧工作区外框采用实心不透明 Codex 极光冰蓝（#eaf2fa → #eff4f9）；
 * 3. 仅左侧任务栏 [role="navigation"] 保留清透半透明浅冰蓝玻璃层，打通底层 Windows Acrylic 亚克力材质真实透底；
 * 4. 右侧主对话区卡片与辅助面板保持实心纯白 #ffffff + 柔和冷蓝描边与悬浮阴影，提升层次感；
 * 5. 左侧“新建对话”按钮、会话项悬停/选中态与左下角 Quota Pill 按钮同步适配为清透毛玻璃白质感；
 * 6. 完整兼容内置浏览器 browser-hole 打洞机制与实时深/浅色模式切换。
 */
(function installAntigravityCodexTheme() {
  if (window.__AGY_CODEX_THEME_LOCKED__ && !window.__AGY_CODEX_THEME_FORCE_RELOAD__) {
    return;
  }
  window.__AGY_CODEX_THEME_FORCE_RELOAD__ = false;
  window.__AGY_CODEX_THEME_LOCKED__ = true;

  if (typeof window.__AGY_CODEX_THEME_CLEANUP__ === 'function') {
    try {
      window.__AGY_CODEX_THEME_CLEANUP__(true);
    } catch {}
  }

  document.getElementById('agy-codex-theme-styles')?.remove();

  window.__AGY_CODEX_THEME_INSTALLED__ = true;
  const PLUGIN_VERSION =
    typeof window.__KUROMI_PLUGIN_VERSION__ === 'string' && window.__KUROMI_PLUGIN_VERSION__.trim()
      ? window.__KUROMI_PLUGIN_VERSION__.trim()
      : '2.4.1';
  window.__AGY_CODEX_THEME_VERSION__ = PLUGIN_VERSION;

  const VALID_RUNNING_EFFECTS = new Set(['webgl-flame', 'embers', 'apple-glow', 'voice-glow', 'frosted-rays', 'off']);
  const RAW_RUNNING_EFFECT =
    window.__KUROMI_RUNNING_EFFECT__ === 'frosted-rays-v2'
      ? 'frosted-rays'
      : window.__KUROMI_RUNNING_EFFECT__;
  const RUNNING_EFFECT = VALID_RUNNING_EFFECTS.has(RAW_RUNNING_EFFECT)
    ? RAW_RUNNING_EFFECT
    : 'webgl-flame';
  const IS_FROSTED_RAYS = RUNNING_EFFECT === 'frosted-rays';
  const THEME_PRESET = window.__KUROMI_THEME_PRESET__ === 'claude' ? 'claude' : 'kuromi';
  window.__AGY_CODEX_THEME_PRESET__ = THEME_PRESET;
  const VALID_CANVAS_BACKDROPS = new Set(['silk', 'aurora', 'prism', 'topo', 'off']);
  const RAW_CANVAS_BACKDROP =
    typeof window.__KUROMI_CANVAS_BACKDROP__ === 'string'
      ? window.__KUROMI_CANVAS_BACKDROP__.trim().toLowerCase()
      : 'silk';
  const CANVAS_BACKDROP = VALID_CANVAS_BACKDROPS.has(RAW_CANVAS_BACKDROP)
    ? RAW_CANVAS_BACKDROP
    : 'silk';
  const clampRunningNum = (val, min, max, fallback) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  const RUNNING_EFFECT_INTENSITY =
    Math.round(clampRunningNum(window.__KUROMI_RUNNING_EFFECT_INTENSITY__, 0.3, 1.6, 1.0) * 100) /
    100;
  const RUNNING_EFFECT_RANGE = Math.round(
    clampRunningNum(window.__KUROMI_RUNNING_EFFECT_RANGE__, 140, 360, 220)
  );
  const INNER_FLAME_ENABLED = window.__KUROMI_INNER_FLAME_ENABLED__ !== false;
  const IDLE_DITHER_BEAM_ENABLED = window.__KUROMI_IDLE_DITHER_BEAM_ENABLED__ === true;
  const COMPOSER_SNOW_ENABLED = window.__KUROMI_COMPOSER_SNOW_ENABLED__ === true;
  const VALID_PERF_MODES = new Set(['off', 'balanced', 'eco']);
  let PERFORMANCE_MODE = VALID_PERF_MODES.has(window.__KUROMI_PERFORMANCE_MODE__)
    ? window.__KUROMI_PERFORMANCE_MODE__
    : 'eco';

  const STYLE_ID = 'agy-codex-theme-styles';
  const INACTIVE_PAUSE_STYLE_ID = 'agy-kuromi-inactive-pause-style';
  const INACTIVE_PAUSE_CSS =
    'body[data-kuromi-window-inactive="1"]::before, body[data-kuromi-window-inactive="1"]::after, body[data-kuromi-window-inactive="1"] *, body[data-kuromi-window-inactive="1"] *::before, body[data-kuromi-window-inactive="1"] *::after { animation-play-state: paused !important; }';
  const OUTER_FLAME_CANVAS_ID = 'agy-kuromi-outer-flame-canvas';
  const OUTER_PARTICLE_CANVAS_ID = 'agy-kuromi-outer-particle-canvas';
  const OUTER_VOICE_CANVAS_ID = 'agy-kuromi-voice-glow-canvas';
  const OUTER_FROSTED_CANVAS_ID = 'agy-kuromi-frosted-rays-canvas';
  const IDLE_DITHER_CANVAS_ID = 'agy-kuromi-idle-dither-canvas';
  const BACKDROP_CANVAS_ID = 'agy-kuromi-backdrop-canvas';
  const COMPOSER_SNOW_CANVAS_ID = 'agy-kuromi-composer-snow-canvas';
  const COMPOSER_SNOWCAP_ID = 'agy-kuromi-composer-snowcap';
  const COMPOSER_FROST_ID = 'agy-kuromi-composer-frost';
  const APPLE_RIM_ID = 'agy-kuromi-apple-rim';
  const VOICE_RING_ID = 'agy-kuromi-voice-ring';
  const CLAUDE_GLIDE_PILL_ID = 'agy-claude-glide-pill';
  const LIGHT_OVERLAY = { color: '#ead9fa', symbolColor: '#581c87' };
  const DARK_OVERLAY = { color: '#13111a', symbolColor: '#e6e1f2' };
  const LIGHT_HEADER_OVERLAY = { color: '#f6f0fd', symbolColor: '#581c87' };
  const DARK_HEADER_OVERLAY = { color: '#15121d', symbolColor: '#e6e1f2' };
  const CLAUDE_LIGHT_OVERLAY = { color: '#e4dbca', symbolColor: '#201a14' };
  const CLAUDE_DARK_OVERLAY = { color: '#10100f', symbolColor: '#f2efe9' };
  const CLAUDE_LIGHT_HEADER_OVERLAY = { color: '#eee7da', symbolColor: '#201a14' };
  const CLAUDE_DARK_HEADER_OVERLAY = { color: '#141413', symbolColor: '#f2efe9' };
  const DEFAULT_LIGHT_OVERLAY = { color: '#f4f4f6', symbolColor: '#383A42' };
  const DEFAULT_DARK_OVERLAY = { color: '#131313', symbolColor: '#FAFAFA' };
  const NATIVE_PLUGIN_THEME_TYPE = 'jetbox_state_pb.CustomThemeSeeds';
  const NATIVE_PLUGIN_THEME_PREFIX = 'KuroGravity · ';
  const BACKDROP_PALETTES = {
    'kuromi-dark': {
      isDark: 1.0,
      c0: [0.094, 0.082, 0.129],
      c1: [0.305, 0.205, 0.560],
      c2: [0.510, 0.365, 0.855],
      c3: [0.865, 0.480, 0.705],
    },
    'kuromi-light': {
      isDark: 0.0,
      c0: [0.980, 0.973, 0.992],
      c1: [0.835, 0.755, 0.980],
      c2: [0.765, 0.828, 0.992],
      c3: [0.972, 0.780, 0.878],
    },
    'claude-dark': {
      isDark: 1.0,
      c0: [0.078, 0.078, 0.075],
      c1: [0.320, 0.155, 0.105],
      c2: [0.680, 0.310, 0.180],
      c3: [0.860, 0.560, 0.360],
    },
    'claude-light': {
      isDark: 0.0,
      c0: [0.933, 0.906, 0.855],
      c1: [0.898, 0.745, 0.635],
      c2: [0.865, 0.655, 0.525],
      c3: [0.955, 0.865, 0.755],
    },
  };
  let backdropCanvas = null;
  let backdropGl = null;
  let backdropProgram = null;
  let backdropUniforms = null;
  let backdrop2dCtx = null;
  let backdropRaf = 0;
  let backdropStartTs = 0;
  let backdropLastDrawTs = 0;
  let backdropHostEl = null;
  let backdropResizeObserver = null;
  let backdropChatMix = 1.0;

  let lastAppliedMode = null;
  let lastAppliedBackdropKey = null;
  let themeObserver = null;
  let domEnhanceObserver = null;
  let domEnhanceRaf = 0;
  let resizeSyncRaf = 0;
  let resizeSyncIsRaf = false;
  let syncTimers = [];
  let stageResizeObserver = null;
  let stageResizeTarget = null;
  let composerResizeObserver = null;
  let composerResizeTarget = null;
  let cachedChatStage = null;
  let cachedComposerCard = null;
  let lastOuterFlameGeom = '';
  let lastClaudeSelectedRow = null;
  let lastClaudeSelectedRect = null;
  let claudeGlidePillEl = null;
  let claudeGlideAnim = null;
  let claudeGlideTimer = 0;
  let outerFlameCanvas = null;
  let outerFlameGl = null;
  let outerFlameProgram = null;
  let outerFlameUniforms = null;
  let outerFlame2dCtx = null;
  let outerParticleCanvas = null;
  let outerParticleCtx = null;
  let outerEmbers = [];
  let outerEmbersTheme = null;
  let outerVoiceCanvas = null;
  let outerVoiceGl = null;
  let outerVoiceProgram = null;
  let outerVoiceUniforms = null;
  let outerVoice2dCtx = null;
  let outerFrostedCanvas = null;
  let outerFrostedGl = null;
  let outerFrostedProgram = null;
  let outerFrostedUniforms = null;
  let outerFrosted2dCtx = null;
  let appleRimEl = null;
  let voiceRingEl = null;
  let outerFlameRaf = 0;
  let outerFlameStartTs = 0;
  let outerFlameLastTs = 0;
  let outerFlameFade = 0;
  let outerFlameDesired = false;
  let idleDitherCanvas = null;
  let idleDitherGl = null;
  let idleDitherProgram = null;
  let idleDitherUniforms = null;
  let idleDither2dCtx = null;
  let idleDitherRaf = 0;
  let idleDitherStartTs = 0;
  let idleDitherLastTs = 0;
  let idleDitherLastDrawTs = 0;
  let idleDitherFade = 0;
  let idleDitherDesired = false;
  let idleDitherExitProg = 0;
  let idleDitherExitStartTs = 0;
  let idleDitherWasActive = false;
  let idleDitherFrozenTime = 0;
  let idleDitherCalm = 0;
  let idleDitherCalmTarget = 0;
  let idleDitherCalmHoldUntil = 0;
  let moodLastX = 0;
  let moodLastY = 0;
  let moodLastDx = 0;
  let moodLastTs = 0;
  let moodReversalScore = 0;
  let lastIdleDitherGeom = '';
  let idleDitherGeom = {
    left: 0,
    width: 820,
    bottom: 0,
    height: 204,
    cardCx: 410,
    cardCy: 102,
    cardHx: 0,
    cardHy: 0,
    cardRadius: 18,
  };
  let isWindowBlurred =
    typeof document !== 'undefined' && typeof document.hasFocus === 'function'
      ? !document.hasFocus()
      : false;
  let isBlurSettled = isWindowBlurred;
  let blurSleepTimer = 0;
  let pendingDomSyncOnWake = false;
  let outerFlameLastDrawTs = 0;
  let outerFlameGeom = {
    left: 0,
    width: 940,
    bottom: 8,
    height: 300,
    cardCx: 470,
    cardCy: 70,
    cardHx: 0,
    cardHy: 0,
    cardRadius: 18,
  };
  const COMPOSER_SNOWCAP_HEIGHT = 20;
  let composerSnowCanvas = null;
  let composerSnowCtx = null;
  let composerSnowcapEl = null;
  let composerSnowcapCanvas = null;
  let composerSnowcapCtx = null;
  let composerSnowMelting = false;
  let composerSnowLevel = 0.92;
  let lastDrawnSnowCapKey = '';
  let composerSnowFlakes = [];
  let composerSnowRaf = 0;
  let composerSnowLastTs = 0;
  let composerSnowLastDrawTs = 0;
  let composerSnowDesired = false;
  let lastComposerSnowGeom = '';
  let composerSnowGeom = {
    left: 0,
    top: 0,
    width: 720,
    height: 210,
    capLeft: 0,
    capTop: 0,
    capWidth: 720,
    capRadius: 12,
    quotaStartU: -1,
    quotaEndU: -1,
  };

  function isLightTheme() {
    try {
      const body = document.body;
      const root = document.documentElement;
      if (
        body?.classList.contains('theme-dark') ||
        body?.classList.contains('dark') ||
        root?.classList.contains('dark')
      ) {
        return false;
      }
      if (body?.classList.contains('theme-light')) {
        return true;
      }
      return getComputedStyle(root).colorScheme === 'light';
    } catch {
      return false;
    }
  }

  function resolveTopRightTitleBarInfo() {
    try {
      const vw = window.innerWidth || document.documentElement?.clientWidth || 1200;
      // 优先检测贴顶的右侧主画布顶栏 / 侧栏顶条（Antigravity 2.38+ 单行一体化顶栏布局，即使存在底层 title-menu-bar 也以顶层画布顶栏为准）
      let best = null;
      const headerCandidates = document.querySelectorAll(
        '[data-side-panel-strip], [data-main-content-header]'
      );
      for (const el of headerCandidates) {
        if (!el || el.getAttribute?.('data-has-browser-hole') === 'true') continue;
        const r = el.getBoundingClientRect?.();
        if (!r || r.width < 40 || r.height < 24 || r.height > 64 || r.top > 8) continue;
        if (r.right < vw - 220) continue;
        if (!best || r.right > best.right || (r.right === best.right && r.height > best.height)) {
          best = { kind: 'content-header', el, height: Math.round(r.height), right: r.right };
        }
      }
      if (best) {
        return { kind: best.kind, el: best.el, height: best.height };
      }
      const menuBar = document.querySelector('[data-testid="title-menu-bar"]');
      if (menuBar && menuBar.getAttribute?.('data-has-browser-hole') !== 'true') {
        const mr = menuBar.getBoundingClientRect?.();
        if (mr && mr.width > 0 && mr.height >= 24 && mr.height <= 64 && mr.top <= 8 && mr.right >= vw - 48) {
          return { kind: 'menu-bar', el: menuBar, height: Math.round(mr.height) };
        }
      }
      const fallbackTb = document.querySelector('[class*="@container/titlebar"]');
      if (fallbackTb && fallbackTb.getAttribute?.('data-has-browser-hole') !== 'true') {
        const fr = fallbackTb.getBoundingClientRect?.();
        if (fr && fr.width >= 40 && fr.height >= 24 && fr.height <= 64 && fr.top <= 8 && fr.right >= vw - 220) {
          return { kind: 'content-header', el: fallbackTb, height: Math.round(fr.height) };
        }
      }
    } catch {}
    return { kind: 'menu-bar', el: null, height: 0 };
  }

  function applyTitleBarOverlay(options, rawHeightOverride = 0) {
    try {
      const api = window.electronNative;
      if (api && api.customWindowControls !== true && typeof api.setTitleBarOverlay === 'function') {
        const rawH = rawHeightOverride > 0 ? rawHeightOverride : resolveTopRightTitleBarInfo().height;
        const height = rawH >= 29 && rawH <= 64 ? rawH - 1 : rawH >= 24 && rawH <= 64 ? rawH : undefined;
        void api.setTitleBarOverlay(height ? { ...options, height } : { ...options });
      }
    } catch {}
  }

  async function applyBackdropMode(mode) {
    try {
      const ipc = window.__agyKuromiSuiteIPC || window.__agyCodexThemeIPC;
      if (ipc && typeof ipc.setBackdropMode === 'function') {
        await ipc.setBackdropMode(mode);
      }
    } catch {}
  }

  function syncTitleBarOverlay(force = false) {
    const light = isLightTheme();
    const barInfo = resolveTopRightTitleBarInfo();
    const isContentHeader = barInfo.kind === 'content-header';
    const mode = `${THEME_PRESET}:${light ? 'light' : 'dark'}:${barInfo.kind}:${barInfo.height}`;
    if (!force && lastAppliedMode === mode) {
      return;
    }
    lastAppliedMode = mode;
    const backdropKey = `${THEME_PRESET}:${light ? 'light' : 'dark'}`;
    const needBackdropSync = force || lastAppliedBackdropKey !== backdropKey;
    lastAppliedBackdropKey = backdropKey;

    if (THEME_PRESET === 'claude') {
      const overlayOpts = light
        ? isContentHeader
          ? CLAUDE_LIGHT_HEADER_OVERLAY
          : CLAUDE_LIGHT_OVERLAY
        : isContentHeader
          ? CLAUDE_DARK_HEADER_OVERLAY
          : CLAUDE_DARK_OVERLAY;
      if (needBackdropSync) {
        void (async () => {
          await applyBackdropMode(light ? 'restore-light' : 'dark-opaque');
          if (isLightTheme() === light) {
            applyTitleBarOverlay(overlayOpts, barInfo.height);
          }
        })();
      } else {
        applyTitleBarOverlay(overlayOpts, barInfo.height);
      }
      return;
    }

    const overlayOpts = light
      ? isContentHeader
        ? LIGHT_HEADER_OVERLAY
        : LIGHT_OVERLAY
      : isContentHeader
        ? DARK_HEADER_OVERLAY
        : DARK_OVERLAY;
    if (needBackdropSync) {
      void (async () => {
        await applyBackdropMode(light ? 'light-translucent' : 'dark-translucent');
        if (isLightTheme() === light) {
          applyTitleBarOverlay(overlayOpts, barInfo.height);
        }
      })();
    } else {
      applyTitleBarOverlay(overlayOpts, barInfo.height);
    }
  }

  function resolveHostPluginThemeProviders() {
    const cached = window.__KUROMI_HOST_THEME_PROVIDERS__;
    if (
      cached &&
      typeof cached.pluginThemeProvider?.getState === 'function' &&
      typeof cached.pluginThemeProvider?.pushUpdate === 'function'
    ) {
      return cached;
    }
    const found = {
      pluginThemeProvider: null,
      customThemeSeedsProvider: null,
    };
    try {
      const rootEl = document.getElementById('root') || document.body?.firstElementChild;
      const fiberKey = rootEl
        ? Object.keys(rootEl).find(
            (k) => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$')
          )
        : null;
      if (!fiberKey || !rootEl[fiberKey]) return found;
      const visited = new Set();
      const queue = [rootEl[fiberKey]];
      let steps = 0;
      while (queue.length && steps < 15000) {
        steps++;
        const node = queue.shift();
        if (!node || visited.has(node)) continue;
        visited.add(node);
        const val = node.memoizedProps?.value;
        if (val && typeof val === 'object') {
          if (
            !found.pluginThemeProvider &&
            val.pluginThemeProvider &&
            typeof val.pluginThemeProvider.getState === 'function' &&
            typeof val.pluginThemeProvider.pushUpdate === 'function'
          ) {
            found.pluginThemeProvider = val.pluginThemeProvider;
          }
          if (
            !found.customThemeSeedsProvider &&
            val.customThemeSeedsProvider &&
            typeof val.customThemeSeedsProvider.getState === 'function' &&
            typeof val.customThemeSeedsProvider.pushUpdate === 'function'
          ) {
            found.customThemeSeedsProvider = val.customThemeSeedsProvider;
          }
          if (found.pluginThemeProvider && found.customThemeSeedsProvider) {
            break;
          }
        }
        if (node.child) queue.push(node.child);
        if (node.sibling) queue.push(node.sibling);
      }
      if (found.pluginThemeProvider) {
        window.__KUROMI_HOST_THEME_PROVIDERS__ = found;
      }
    } catch {}
    return found;
  }

  function cloneSeedRecord(base, overrides) {
    const out = { $typeName: NATIVE_PLUGIN_THEME_TYPE };
    if (base && typeof base === 'object') {
      Object.assign(out, base);
    }
    if (overrides && typeof overrides === 'object') {
      Object.assign(out, overrides);
    }
    return out;
  }

  function buildEmptySeedRecord() {
    return {
      $typeName: NATIVE_PLUGIN_THEME_TYPE,
      background: '',
      primary: '',
      foregroundOverride: '',
      primaryForegroundOverride: '',
      codeForegroundOverride: '',
      preset: '',
    };
  }

  function clearLegacyKuroGravityNativeTheme() {
    try {
      const { pluginThemeProvider, customThemeSeedsProvider } = resolveHostPluginThemeProviders();
      if (!pluginThemeProvider) return;
      const curState = pluginThemeProvider.getState?.() || {};
      const curLightPreset = String(curState.light?.preset || '');
      const curDarkPreset = String(curState.dark?.preset || '');
      const patch = {};
      if (curLightPreset.startsWith(NATIVE_PLUGIN_THEME_PREFIX)) {
        patch.light = buildEmptySeedRecord();
      }
      if (curDarkPreset.startsWith(NATIVE_PLUGIN_THEME_PREFIX)) {
        patch.dark = buildEmptySeedRecord();
      }
      if (patch.light || patch.dark) {
        pluginThemeProvider.pushUpdate(patch);
        customThemeSeedsProvider?.pushUpdate?.(patch);
      }
      delete window.__KUROMI_PREV_NATIVE_THEME_SNAPSHOT__;
    } catch {}
  }

  function resetBackdropGlHandles() {
    backdropGl = null;
    backdropProgram = null;
    backdropUniforms = null;
  }

  function stopBackdropLoop() {
    if (backdropRaf) {
      try {
        cancelAnimationFrame(backdropRaf);
      } catch {}
      backdropRaf = 0;
    }
  }

  function destroyBackdropCanvas() {
    stopBackdropLoop();
    try {
      backdropResizeObserver?.disconnect?.();
    } catch {}
    backdropResizeObserver = null;
    try {
      backdropGl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
    } catch {}
    resetBackdropGlHandles();
    backdrop2dCtx = null;
    try {
      backdropCanvas?.remove?.();
    } catch {}
    backdropCanvas = null;
    backdropHostEl = null;
    document.getElementById(BACKDROP_CANVAS_ID)?.remove?.();
  }

  function initBackdropWebGL(canvas) {
    resetBackdropGlHandles();
    backdrop2dCtx = null;
    let gl = null;
    try {
      gl = canvas.getContext('webgl', {
        alpha: false,
        antialias: true,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'low-power',
      });
    } catch {
      gl = null;
    }
    if (!gl) {
      backdrop2dCtx = canvas.getContext?.('2d') || null;
      return;
    }
    const isTopo = CANVAS_BACKDROP === 'topo';
    const hasDeriv = isTopo ? Boolean(gl.getExtension('OES_standard_derivatives')) : false;

    const vsSrc = `
      attribute vec2 a_pos;
      varying vec2 v_uv;
      void main() {
        v_uv = a_pos * 0.5 + 0.5;
        v_uv.y = 1.0 - v_uv.y;
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;

    const commonFs = `
      ${isTopo && hasDeriv ? '#extension GL_OES_standard_derivatives : enable' : ''}
      precision highp float;
      varying vec2 v_uv;
      uniform float u_time;
      uniform float u_isChat;
      uniform float u_isDark;
      uniform vec2 u_res;
      uniform vec3 u_c0;
      uniform vec3 u_c1;
      uniform vec3 u_c2;
      uniform vec3 u_c3;

      vec3 srgbToLin(vec3 c) {
        return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
      }
      vec3 linToSrgb(vec3 c) {
        c = clamp(c, 0.0, 1.0);
        return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
      }
      vec3 rgbToOklab(vec3 rgb) {
        vec3 c = srgbToLin(rgb);
        float l = 0.41222147 * c.r + 0.53633254 * c.g + 0.05144599 * c.b;
        float m = 0.21190350 * c.r + 0.68069955 * c.g + 0.10739696 * c.b;
        float s = 0.08830246 * c.r + 0.28171884 * c.g + 0.62997870 * c.b;
        float l_ = pow(max(l, 0.0), 1.0 / 3.0);
        float m_ = pow(max(m, 0.0), 1.0 / 3.0);
        float s_ = pow(max(s, 0.0), 1.0 / 3.0);
        return vec3(
          0.21045426 * l_ + 0.79361779 * m_ - 0.00407205 * s_,
          1.97799850 * l_ - 2.42859220 * m_ + 0.45059371 * s_,
          0.02590404 * l_ + 0.78277177 * m_ - 0.80867577 * s_
        );
      }
      vec3 oklabToRgb(vec3 lab) {
        float l_ = lab.x + 0.39633778 * lab.y + 0.21580376 * lab.z;
        float m_ = lab.x - 0.10556135 * lab.y - 0.06385417 * lab.z;
        float s_ = lab.x - 0.08948418 * lab.y - 1.29148555 * lab.z;
        float l = l_ * l_ * l_;
        float m = m_ * m_ * m_;
        float s = s_ * s_ * s_;
        vec3 lin = vec3(
          +4.07674166 * l - 3.30771159 * m + 0.23096993 * s,
          -1.26843800 * l + 2.60975740 * m - 0.34131940 * s,
          -0.00419609 * l - 0.70341861 * m + 1.70761470 * s
        );
        return linToSrgb(lin);
      }
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.54;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = rot * p * 1.92 + vec2(1.7, 9.2);
          a *= 0.48;
        }
        return v;
      }
      vec3 finishColor(vec3 lab, vec3 bgLab) {
        float homeFade = 1.0 - smoothstep(0.32, 0.88, v_uv.y);
        vec3 homeLab = mix(bgLab, lab, homeFade);

        float kl = smoothstep(0.05, 0.34, v_uv.x);
        float kr = 1.0 - smoothstep(0.66, 0.95, v_uv.x);
        float kc = min(kl, kr);
        float topOpen = 0.20 * (1.0 - smoothstep(0.0, 0.28, v_uv.y));
        float veil = clamp(0.12 + 0.56 * kc - topOpen + 0.14 * smoothstep(0.82, 1.0, v_uv.y), 0.08, 0.70);
        vec3 chatLab = mix(lab, bgLab, veil);

        vec3 finalLab = mix(homeLab, chatLab, clamp(u_isChat, 0.0, 1.0));
        vec3 rgb = oklabToRgb(finalLab);
        float dither = (hash21(gl_FragCoord.xy + fract(u_time)) - 0.5) / 255.0;
        return clamp(rgb + dither, 0.0, 1.0);
      }
    `;

    let bodyFs = '';
    if (CANVAS_BACKDROP === 'aurora') {
      bodyFs = `
        void main() {
          float t = u_time * 0.30;
          vec2 uv = v_uv;
          float sway = 0.14 * sin(uv.x * 4.2 + t * 0.9) + 0.07 * sin(uv.x * 8.5 - t * 1.3);
          float curtain1 = fbm(vec2(uv.x * 3.6 + sway + t * 0.12, uv.y * 0.72 - t * 0.08));
          float curtain2 = fbm(vec2(uv.x * 5.8 - sway * 1.2 - t * 0.15, uv.y * 0.55 + 3.1));
          float rays = pow(smoothstep(0.28, 0.86, curtain1), 1.35);
          float shimmer = pow(smoothstep(0.32, 0.88, curtain2), 1.6);
          float arch = exp(-pow((uv.y - 0.32 - sway * 0.45) / 0.48, 2.0));
          vec3 bgL = rgbToOklab(u_c0);
          vec3 l1 = rgbToOklab(u_c1);
          vec3 l2 = rgbToOklab(u_c2);
          vec3 l3 = rgbToOklab(u_c3);
          vec3 lab = mix(bgL, l1, rays * arch * 0.95);
          lab = mix(lab, l2, rays * shimmer * arch * 0.85);
          lab = mix(lab, l3, smoothstep(0.45, 0.92, curtain2) * arch * 0.55);
          gl_FragColor = vec4(finishColor(lab, bgL), 1.0);
        }
      `;
    } else if (CANVAS_BACKDROP === 'prism') {
      bodyFs = `
        void main() {
          float t = u_time * 0.22;
          vec2 uv = v_uv;
          float flute = sin(uv.x * 26.0 + sin(uv.y * 2.8 + t * 0.7) * 1.4) * 0.5 + 0.5;
          float glassShift = (flute - 0.5) * 0.032;
          vec2 p = vec2(uv.x + glassShift, uv.y);
          float wave1 = 0.5 + 0.5 * sin(p.x * 2.6 + p.y * 1.8 - t * 0.85 + 0.8 * sin(p.y * 2.2 + t * 0.5));
          float wave2 = 0.5 + 0.5 * cos(p.x * 2.1 - p.y * 2.4 + t * 0.65);
          float band = smoothstep(0.18, 0.88, wave1 * 0.65 + wave2 * 0.35);
          vec3 bgL = rgbToOklab(u_c0);
          vec3 l1 = rgbToOklab(u_c1);
          vec3 l2 = rgbToOklab(u_c2);
          vec3 l3 = rgbToOklab(u_c3);
          vec3 lab = mix(bgL, l1, band * 0.78);
          lab = mix(lab, l2, smoothstep(0.32, 0.90, wave2) * 0.68);
          lab = mix(lab, l3, pow(wave1, 2.2) * 0.45);
          lab.x += (flute - 0.5) * (u_isDark > 0.5 ? 0.014 : 0.010);
          gl_FragColor = vec4(finishColor(lab, bgL), 1.0);
        }
      `;
    } else if (CANVAS_BACKDROP === 'topo') {
      bodyFs = `
        void main() {
          float t = u_time * 0.14;
          vec2 asp = vec2(u_res.x / max(u_res.y, 1.0), 1.0);
          vec2 p = v_uv * asp * 1.85;
          float q = fbm(p * 0.85 + vec2(t * 0.25, -t * 0.18));
          float h = fbm(p + vec2(q * 1.25 - t * 0.14, q * 0.95 + t * 0.16));
          float levels = 11.0;
          float v = h * levels;
          float dist = abs(fract(v + 0.5) - 0.5);
          ${hasDeriv ? 'float fw = max(0.015, length(vec2(dFdx(v), dFdy(v))));' : 'float fw = 0.032;'}
          float line = 1.0 - smoothstep(0.03, 0.03 + fw * 1.45, dist);
          float vMaj = h * (levels / 3.0);
          float dMaj = abs(fract(vMaj + 0.5) - 0.5);
          float lineMaj = 1.0 - smoothstep(0.025, 0.025 + fw * 0.65, dMaj);
          vec3 bgL = rgbToOklab(u_c0);
          vec3 l1 = rgbToOklab(u_c1);
          vec3 l2 = rgbToOklab(u_c2);
          vec3 l3 = rgbToOklab(u_c3);
          vec3 lab = mix(bgL, l1, smoothstep(0.25, 0.88, h) * (u_isDark > 0.5 ? 0.36 : 0.42));
          vec3 lineCol = mix(l2, l3, smoothstep(0.35, 0.78, q));
          float lineAlpha = (line * 0.28 + lineMaj * 0.26) * (u_isDark > 0.5 ? 0.95 : 0.78);
          lab = mix(lab, lineCol, clamp(lineAlpha, 0.0, 0.62));
          gl_FragColor = vec4(finishColor(lab, bgL), 1.0);
        }
      `;
    } else {
      bodyFs = `
        void main() {
          float t = u_time * 0.24;
          vec2 p = vec2(v_uv.x * 2.15 + v_uv.y * 0.42, v_uv.y * 1.48 - v_uv.x * 0.24);
          float qx = fbm(p + vec2(0.18 * t, -0.11 * t));
          float qy = fbm(p + vec2(5.2 - 0.12 * t, 1.3 + 0.15 * t));
          float f = fbm(p + 1.75 * vec2(qx, qy) + vec2(-0.10 * t, 0.08 * t));
          f = smoothstep(0.20, 0.90, f);
          float qm = smoothstep(0.24, 0.84, qx);
          float rm = smoothstep(0.28, 0.86, qy);
          vec3 bgL = rgbToOklab(u_c0);
          vec3 l1 = rgbToOklab(u_c1);
          vec3 l2 = rgbToOklab(u_c2);
          vec3 l3 = rgbToOklab(u_c3);
          vec3 lab = mix(bgL, l1, f);
          lab = mix(lab, l2, f * qm * 0.86);
          lab = mix(lab, l3, f * rm * rm * 0.68);
          gl_FragColor = vec4(finishColor(lab, bgL), 1.0);
        }
      `;
    }

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, commonFs + bodyFs);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      resetBackdropGlHandles();
      return;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      resetBackdropGlHandles();
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    backdropGl = gl;
    backdropProgram = prog;
    backdropUniforms = {
      time: gl.getUniformLocation(prog, 'u_time'),
      isChat: gl.getUniformLocation(prog, 'u_isChat'),
      isDark: gl.getUniformLocation(prog, 'u_isDark'),
      res: gl.getUniformLocation(prog, 'u_res'),
      c0: gl.getUniformLocation(prog, 'u_c0'),
      c1: gl.getUniformLocation(prog, 'u_c1'),
      c2: gl.getUniformLocation(prog, 'u_c2'),
      c3: gl.getUniformLocation(prog, 'u_c3'),
    };
  }

  function resizeBackdropCanvas() {
    if (!backdropCanvas || !backdropHostEl) return;
    const rect = backdropHostEl.getBoundingClientRect?.();
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const scale = CANVAS_BACKDROP === 'topo' ? dpr : Math.max(0.65, dpr * 0.65);
    const w = Math.max(160, Math.floor(rect.width * scale));
    const h = Math.max(100, Math.floor(rect.height * scale));
    if (backdropCanvas.width !== w || backdropCanvas.height !== h) {
      backdropCanvas.width = w;
      backdropCanvas.height = h;
      if (backdropGl) backdropGl.viewport(0, 0, w, h);
    }
  }

  function isChatRouteActive() {
    try {
      const p = String(window.location?.pathname || '');
      if (/^\/c\/[0-9a-f-]{8,}/i.test(p)) return true;
      return Boolean(document.querySelector('[data-main-content-body] [data-testid="agent-response"]'));
    } catch {
      return true;
    }
  }

  function renderBackdropFrame(sec, dt) {
    if (!backdropCanvas || !backdropHostEl) return;
    const targetChat = isChatRouteActive() ? 1.0 : 0.0;
    backdropChatMix += (targetChat - backdropChatMix) * Math.min(1.0, (dt || 0.016) * 5.0);
    if (Math.abs(targetChat - backdropChatMix) < 0.003) backdropChatMix = targetChat;

    const palKey = `${THEME_PRESET}-${isLightTheme() ? 'light' : 'dark'}`;
    const pal = BACKDROP_PALETTES[palKey] || BACKDROP_PALETTES['kuromi-dark'];

    if (backdropGl && backdropProgram && backdropUniforms) {
      const gl = backdropGl;
      gl.useProgram(backdropProgram);
      gl.uniform1f(backdropUniforms.time, sec);
      gl.uniform1f(backdropUniforms.isChat, backdropChatMix);
      gl.uniform1f(backdropUniforms.isDark, pal.isDark);
      gl.uniform2f(backdropUniforms.res, backdropCanvas.width, backdropCanvas.height);
      gl.uniform3fv(backdropUniforms.c0, pal.c0);
      gl.uniform3fv(backdropUniforms.c1, pal.c1);
      gl.uniform3fv(backdropUniforms.c2, pal.c2);
      gl.uniform3fv(backdropUniforms.c3, pal.c3);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }
    if (backdrop2dCtx) {
      const ctx = backdrop2dCtx;
      const w = backdropCanvas.width;
      const h = backdropCanvas.height;
      const toCss = (v) =>
        `rgb(${Math.round(v[0] * 255)},${Math.round(v[1] * 255)},${Math.round(v[2] * 255)})`;
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, toCss(pal.c1));
      grad.addColorStop(0.5, toCss(pal.c0));
      grad.addColorStop(1, toCss(pal.c2));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function tickBackdrop(now) {
    backdropRaf = 0;
    if (CANVAS_BACKDROP === 'off') return;
    const tier = resolveSleepTier();
    if (tier === 'sleep') return;
    const ts = typeof now === 'number' ? now : performance.now();
    const minMs = tier === 'throttle' ? 50 : 16;
    if (backdropLastDrawTs && ts - backdropLastDrawTs < minMs) {
      backdropRaf = requestAnimationFrame(tickBackdrop);
      return;
    }
    const dt = backdropLastDrawTs ? Math.min(0.1, (ts - backdropLastDrawTs) * 0.001) : 0.016;
    backdropLastDrawTs = ts;
    if (!backdropStartTs) backdropStartTs = ts;
    resizeBackdropCanvas();
    const reduced = isReducedMotionPreferred();
    const sec = reduced ? 1.5 : ((ts - backdropStartTs) * 0.001) % 3600;
    renderBackdropFrame(sec, dt);
    if (!reduced) {
      backdropRaf = requestAnimationFrame(tickBackdrop);
    }
  }

  function ensureBackdropLoop() {
    if (CANVAS_BACKDROP === 'off') {
      destroyBackdropCanvas();
      return;
    }
    const host = document.querySelector('[data-main-content-body]');
    if (!host) return;
    if (!backdropCanvas || backdropHostEl !== host || !host.contains(backdropCanvas)) {
      if (backdropCanvas && backdropCanvas.parentElement && backdropCanvas.parentElement !== host) {
        try {
          backdropCanvas.remove();
        } catch {}
      }
      if (!backdropCanvas) {
        backdropCanvas = document.createElement('canvas');
        backdropCanvas.id = BACKDROP_CANVAS_ID;
        backdropCanvas.setAttribute('aria-hidden', 'true');
        backdropCanvas.addEventListener?.('webglcontextlost', (e) => {
          try {
            e?.preventDefault?.();
          } catch {}
          resetBackdropGlHandles();
          stopBackdropLoop();
        });
        backdropCanvas.addEventListener?.('webglcontextrestored', () => {
          if (backdropCanvas) {
            initBackdropWebGL(backdropCanvas);
            ensureBackdropLoop();
          }
        });
      }
      backdropHostEl = host;
      host.insertBefore(backdropCanvas, host.firstChild);
      if (!backdropGl && !backdrop2dCtx) {
        initBackdropWebGL(backdropCanvas);
      }
      try {
        backdropResizeObserver?.disconnect?.();
        if (typeof ResizeObserver !== 'undefined') {
          backdropResizeObserver = new ResizeObserver(() => {
            resizeBackdropCanvas();
            if (isReducedMotionPreferred() || resolveSleepTier() === 'sleep') {
              renderBackdropFrame(1.5, 0.016);
            }
          });
          backdropResizeObserver.observe(host);
        }
      } catch {}
      resizeBackdropCanvas();
    }
    if (resolveSleepTier() === 'sleep') {
      stopBackdropLoop();
      return;
    }
    if (isReducedMotionPreferred()) {
      stopBackdropLoop();
      renderBackdropFrame(1.5, 0.016);
      return;
    }
    if (!backdropRaf && typeof requestAnimationFrame === 'function') {
      backdropRaf = requestAnimationFrame(tickBackdrop);
    }
  }

  function resetOuterFlameGlHandles() {
    outerFlameGl = null;
    outerFlameProgram = null;
    outerFlameUniforms = null;
  }

  function initOuterFlameWebGL(canvas) {
    let gl = null;
    try {
      const opts = {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        powerPreference: 'low-power',
      };
      gl = canvas.getContext?.('webgl2', opts)
        || canvas.getContext?.('webgl', opts)
        || canvas.getContext?.('experimental-webgl', {
          alpha: true,
          premultipliedAlpha: true,
          antialias: false,
        })
        || null;
    } catch {
      gl = null;
    }
    if (!gl) {
      resetOuterFlameGlHandles();
      try {
        outerFlame2dCtx = canvas.getContext?.('2d') || null;
      } catch {
        outerFlame2dCtx = null;
      }
      return;
    }

    const vsSrc = `
      attribute vec2 a_pos;
      varying vec2 v_uv;
      void main() {
        v_uv = a_pos * 0.5 + 0.5;
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;

    const fsSrc = `
      precision highp float;
      varying vec2 v_uv;
      uniform vec2 u_res;
      uniform vec2 u_cssSize;
      uniform float u_time;
      uniform float u_intensity;
      uniform float u_rangePx;
      uniform float u_isLight;
      uniform float u_isClaude;
      uniform float u_fade;
      uniform vec2 u_cardCenter;
      uniform vec2 u_cardHalf;
      uniform float u_cardRadius;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.04 + vec2(11.3, 7.1);
          a *= 0.5;
        }
        return v;
      }

      float sdRoundedBox(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + vec2(r);
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }

      void main() {
        float bandH = clamp((u_rangePx * 1.35) / max(1.0, u_cssSize.y), 0.48, 0.92);
        float yRatio = v_uv.y / bandH;
        if (yRatio >= 1.25 || u_fade <= 0.001) {
          gl_FragColor = vec4(0.0);
          return;
        }

        float aspect = u_cssSize.x / max(1.0, u_cssSize.y);
        vec2 st = vec2((v_uv.x - 0.5) * aspect * 1.65, yRatio * 1.55);

        float t = u_time * 0.48;
        vec2 q;
        q.x = fbm(st * 1.35 + vec2(0.0, -t * 0.85));
        q.y = fbm(st * 1.35 + vec2(3.4, 1.2 - t * 1.10));

        vec2 r;
        r.x = fbm(st * 1.9 + 1.15 * q + vec2(1.7, 9.2 - t * 1.35));
        r.y = fbm(st * 1.9 + 1.15 * q + vec2(8.3, 2.8 - t * 1.55));

        float flameField = fbm(st * 2.15 + 1.25 * r - vec2(0.0, t * 1.25));

        float centerX = abs(v_uv.x - 0.5) * 2.0;
        float sideEdge = 1.0 - smoothstep(0.42, 0.98, centerX);
        float crestBias = 0.84 + 0.18 * sin(v_uv.x * 6.283 + u_time * 0.5);
        float heightMask = 1.0 - smoothstep(0.02, crestBias, yRatio + (0.48 - flameField) * 0.52);
        float topSafety = 1.0 - smoothstep(0.78, 0.98, v_uv.y);

        float density = clamp(heightMask * sideEdge * topSafety * (0.58 + 0.82 * flameField), 0.0, 1.0);
        float dither = (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) * (1.0 / 110.0);
        density = clamp(density + dither * smoothstep(0.001, 0.035, density), 0.0, 1.0);

        // 暗色模式：暗紫曜石 -> 电光紫 -> 霓虹紫晶 -> 玫粉火芯
        vec3 darkBase = vec3(0.24, 0.09, 0.45);
        vec3 darkMid = vec3(0.58, 0.20, 0.92);
        vec3 darkPink = vec3(0.94, 0.45, 0.76);
        vec3 darkCore = vec3(0.98, 0.84, 1.00);

        float hot = smoothstep(0.32, 0.88, density + 0.28 * length(r));
        vec3 darkCol = mix(darkBase, darkMid, smoothstep(0.10, 0.55, density));
        darkCol = mix(darkCol, darkPink, smoothstep(0.45, 0.85, hot + 0.18 * q.x));
        darkCol = mix(darkCol, darkCore, smoothstep(0.76, 1.05, hot * (1.0 - yRatio * 0.65)));

        // 浅色模式：外缘清透丁香粉紫雾 -> 中层高亮兰花紫/樱花粉 -> 底部宝石紫罗兰/莓粉火芯
        vec3 lightMist = vec3(0.85, 0.72, 1.00);
        vec3 lightOrchid = vec3(0.74, 0.38, 0.99);
        vec3 lightSakura = vec3(0.98, 0.44, 0.74);
        vec3 lightAmethyst = vec3(0.55, 0.23, 0.93);
        vec3 lightBerry = vec3(0.91, 0.25, 0.60);

        vec3 lightCol = mix(lightMist, lightOrchid, smoothstep(0.10, 0.56, density));
        lightCol = mix(lightCol, lightSakura, smoothstep(0.38, 0.82, hot + 0.20 * q.x));
        float coreMix = smoothstep(0.68, 1.02, hot * (1.0 - yRatio * 0.55));
        vec3 lightCoreCol = mix(lightAmethyst, lightBerry, clamp(0.45 + 0.55 * q.y, 0.0, 1.0));
        lightCol = mix(lightCol, lightCoreCol, coreMix * 0.88);

        vec3 kuromiCol = mix(darkCol, lightCol, u_isLight);

        // Claude 暖暮陶釉与杏桃金焰色板（暗色：焦糖炭底 -> 陶土橙 -> 杏桃高光 -> 暖象牙芯；浅色：柔砂雾 -> 杏桃橙 -> 陶红 -> 琥珀锈红芯）
        vec3 claudeDarkBase = vec3(0.16, 0.08, 0.05);
        vec3 claudeDarkMid = vec3(0.76, 0.35, 0.20);
        vec3 claudeDarkPeach = vec3(0.90, 0.58, 0.47);
        vec3 claudeDarkCore = vec3(0.99, 0.91, 0.85);
        vec3 claudeDarkCol = mix(claudeDarkBase, claudeDarkMid, smoothstep(0.10, 0.55, density));
        claudeDarkCol = mix(claudeDarkCol, claudeDarkPeach, smoothstep(0.44, 0.84, hot + 0.18 * q.x));
        claudeDarkCol = mix(claudeDarkCol, claudeDarkCore, smoothstep(0.76, 1.05, hot * (1.0 - yRatio * 0.65)));

        vec3 claudeLightMist = vec3(0.96, 0.88, 0.80);
        vec3 claudeLightApricot = vec3(0.90, 0.58, 0.45);
        vec3 claudeLightTerracotta = vec3(0.78, 0.36, 0.22);
        vec3 claudeLightCoreA = vec3(0.66, 0.24, 0.11);
        vec3 claudeLightCoreB = vec3(0.84, 0.44, 0.18);
        vec3 claudeLightCol = mix(claudeLightMist, claudeLightApricot, smoothstep(0.10, 0.56, density));
        claudeLightCol = mix(claudeLightCol, claudeLightTerracotta, smoothstep(0.38, 0.82, hot + 0.20 * q.x));
        float claudeCoreMix = smoothstep(0.68, 1.02, hot * (1.0 - yRatio * 0.55));
        claudeLightCol = mix(claudeLightCol, mix(claudeLightCoreA, claudeLightCoreB, clamp(0.45 + 0.55 * q.y, 0.0, 1.0)), claudeCoreMix * 0.86);

        vec3 claudeCol = mix(claudeDarkCol, claudeLightCol, u_isLight);
        vec3 col = mix(kuromiCol, claudeCol, u_isClaude);

        float cutout = 1.0;
        if (u_cardHalf.x > 1.0 && u_cardHalf.y > 1.0) {
          vec2 pxPos = v_uv * u_cssSize;
          float sdf = sdRoundedBox(pxPos - u_cardCenter, u_cardHalf, u_cardRadius);
          cutout = smoothstep(-1.0, 2.5, sdf);
        }

        float modeAlpha = mix(0.72, 0.62, u_isLight);
        float alpha = pow(density, mix(1.15, 1.04, u_isLight)) * modeAlpha * u_intensity * u_fade * cutout;
        alpha = clamp(alpha, 0.0, 0.90);

        gl_FragColor = vec4(col * alpha, alpha);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const replaceCanvasFor2dFallback = (oldCanvas) => {
      try {
        gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      } catch {}
      const fresh = document.createElement('canvas');
      fresh.id = oldCanvas.id;
      fresh.setAttribute('aria-hidden', 'true');
      if (oldCanvas.parentElement) oldCanvas.parentElement.replaceChild(fresh, oldCanvas);
      outerFlameCanvas = fresh;
      return fresh.getContext?.('2d') || null;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      resetOuterFlameGlHandles();
      outerFlame2dCtx = replaceCanvasFor2dFallback(canvas);
      return;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      resetOuterFlameGlHandles();
      outerFlame2dCtx = replaceCanvasFor2dFallback(canvas);
      return;
    }

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    outerFlameGl = gl;
    outerFlameProgram = prog;
    outerFlame2dCtx = null;
    outerFlameUniforms = {
      res: gl.getUniformLocation(prog, 'u_res'),
      cssSize: gl.getUniformLocation(prog, 'u_cssSize'),
      time: gl.getUniformLocation(prog, 'u_time'),
      intensity: gl.getUniformLocation(prog, 'u_intensity'),
      rangePx: gl.getUniformLocation(prog, 'u_rangePx'),
      isLight: gl.getUniformLocation(prog, 'u_isLight'),
      isClaude: gl.getUniformLocation(prog, 'u_isClaude'),
      fade: gl.getUniformLocation(prog, 'u_fade'),
      cardCenter: gl.getUniformLocation(prog, 'u_cardCenter'),
      cardHalf: gl.getUniformLocation(prog, 'u_cardHalf'),
      cardRadius: gl.getUniformLocation(prog, 'u_cardRadius'),
    };
  }

  function ensureOuterFlameCanvas() {
    const body = document.body;
    if (!body) return null;
    let canvas = outerFlameCanvas || document.getElementById(OUTER_FLAME_CANVAS_ID);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = OUTER_FLAME_CANVAS_ID;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.addEventListener?.('webglcontextlost', (e) => {
        try {
          e?.preventDefault?.();
        } catch {}
        resetOuterFlameGlHandles();
        stopOuterFlameLoop();
      });
      canvas.addEventListener?.('webglcontextrestored', () => {
        if (outerFlameCanvas === canvas && outerFlameDesired) {
          initOuterFlameWebGL(canvas);
          ensureOuterFlameLoop();
        }
      });
    }
    if (!canvas.parentElement) {
      body.appendChild(canvas);
    }
    outerFlameCanvas = canvas;
    if (!outerFlameGl && !outerFlame2dCtx) {
      initOuterFlameWebGL(canvas);
    }
    return canvas;
  }

  function resizeOuterFlameCanvas() {
    if (!outerFlameCanvas) return;
    const w = Math.max(180, Math.round(outerFlameGeom.width * 0.55));
    const h = Math.max(120, Math.round(outerFlameGeom.height * 0.55));
    if (outerFlameCanvas.width !== w || outerFlameCanvas.height !== h) {
      outerFlameCanvas.width = w;
      outerFlameCanvas.height = h;
      if (outerFlameGl) {
        outerFlameGl.viewport(0, 0, w, h);
      }
    }
  }

  function renderOuterFlameFrame(timeSec) {
    if (!outerFlameCanvas) return;
    const isLight = isLightTheme();
    if (outerFlameGl && outerFlameProgram && outerFlameUniforms) {
      const gl = outerFlameGl;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (outerFlameFade <= 0.004) return;
      gl.useProgram(outerFlameProgram);
      gl.uniform2f(outerFlameUniforms.res, outerFlameCanvas.width, outerFlameCanvas.height);
      gl.uniform2f(outerFlameUniforms.cssSize, outerFlameGeom.width, outerFlameGeom.height);
      gl.uniform1f(outerFlameUniforms.time, timeSec);
      gl.uniform1f(outerFlameUniforms.intensity, RUNNING_EFFECT_INTENSITY);
      gl.uniform1f(outerFlameUniforms.rangePx, RUNNING_EFFECT_RANGE);
      gl.uniform1f(outerFlameUniforms.isLight, isLight ? 1.0 : 0.0);
      if (outerFlameUniforms.isClaude) {
        gl.uniform1f(outerFlameUniforms.isClaude, THEME_PRESET === 'claude' ? 1.0 : 0.0);
      }
      gl.uniform1f(outerFlameUniforms.fade, outerFlameFade);
      gl.uniform2f(outerFlameUniforms.cardCenter, outerFlameGeom.cardCx, outerFlameGeom.cardCy);
      gl.uniform2f(outerFlameUniforms.cardHalf, outerFlameGeom.cardHx, outerFlameGeom.cardHy);
      gl.uniform1f(outerFlameUniforms.cardRadius, outerFlameGeom.cardRadius);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    } else if (outerFlame2dCtx) {
      const ctx = outerFlame2dCtx;
      const w = outerFlameCanvas.width;
      const h = outerFlameCanvas.height;
      ctx.clearRect(0, 0, w, h);
      if (outerFlameFade <= 0.004) return;
      const isClaude = THEME_PRESET === 'claude';
      const baseAlpha = Math.min(0.88, (isLight ? 0.42 : 0.56) * RUNNING_EFFECT_INTENSITY * outerFlameFade);
      const lobes = isClaude
        ? [
            { cx: 0.16 + Math.sin(timeSec * 0.9) * 0.04, rx: 0.34, ry: 0.72 + Math.cos(timeSec * 1.1) * 0.12, light: `rgba(194, 89, 52, ${baseAlpha})`, dark: `rgba(217, 119, 87, ${baseAlpha})` },
            { cx: 0.50 + Math.cos(timeSec * 0.75) * 0.04, rx: 0.42, ry: 0.92 + Math.sin(timeSec * 1.3) * 0.14, light: `rgba(229, 147, 119, ${baseAlpha * 0.92})`, dark: `rgba(240, 163, 126, ${baseAlpha * 0.88})` },
            { cx: 0.84 + Math.sin(timeSec * 1.05 + 1.4) * 0.04, rx: 0.34, ry: 0.74 + Math.sin(timeSec * 0.95) * 0.12, light: `rgba(217, 119, 87, ${baseAlpha * 0.9})`, dark: `rgba(245, 198, 158, ${baseAlpha * 0.85})` },
          ]
        : [
            { cx: 0.16 + Math.sin(timeSec * 0.9) * 0.04, rx: 0.34, ry: 0.72 + Math.cos(timeSec * 1.1) * 0.12, light: `rgba(168, 85, 247, ${baseAlpha})`, dark: `rgba(147, 51, 234, ${baseAlpha})` },
            { cx: 0.50 + Math.cos(timeSec * 0.75) * 0.04, rx: 0.42, ry: 0.92 + Math.sin(timeSec * 1.3) * 0.14, light: `rgba(244, 114, 182, ${baseAlpha * 0.92})`, dark: `rgba(232, 121, 249, ${baseAlpha * 0.88})` },
            { cx: 0.84 + Math.sin(timeSec * 1.05 + 1.4) * 0.04, rx: 0.34, ry: 0.74 + Math.sin(timeSec * 0.95) * 0.12, light: `rgba(192, 132, 252, ${baseAlpha * 0.9})`, dark: `rgba(244, 114, 182, ${baseAlpha * 0.85})` },
          ];
      ctx.save();
      for (const l of lobes) {
        const lx = w * l.cx;
        const r = Math.max(w * l.rx, h * l.ry);
        const grad = ctx.createRadialGradient(lx, h, 0, lx, h, r);
        grad.addColorStop(0, isLight ? l.light : l.dark);
        grad.addColorStop(
          0.55,
          isClaude
            ? isLight
              ? `rgba(229, 147, 119, ${baseAlpha * 0.28})`
              : `rgba(217, 119, 87, ${baseAlpha * 0.3})`
            : isLight
              ? `rgba(244, 114, 182, ${baseAlpha * 0.28})`
              : `rgba(168, 85, 247, ${baseAlpha * 0.3})`
        );
        grad.addColorStop(1, isClaude ? 'rgba(217, 119, 87, 0)' : 'rgba(168, 85, 247, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
      if (outerFlameGeom.cardHx > 1 && outerFlameGeom.cardHy > 1 && typeof ctx.roundRect === 'function') {
        const sx = w / Math.max(1, outerFlameGeom.width);
        const sy = h / Math.max(1, outerFlameGeom.height);
        const rx = (outerFlameGeom.cardCx - outerFlameGeom.cardHx) * sx;
        const ry = (outerFlameGeom.height - (outerFlameGeom.cardCy + outerFlameGeom.cardHy)) * sy;
        const rw = outerFlameGeom.cardHx * 2 * sx;
        const rh = outerFlameGeom.cardHy * 2 * sy;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, outerFlameGeom.cardRadius * Math.min(sx, sy));
        ctx.fill();
      }
      ctx.restore();
    }
  }

  const EMBER_COLORS_DARK = [
    'rgba(192, 132, 252,',
    'rgba(232, 121, 249,',
    'rgba(244, 114, 182,',
    'rgba(245, 208, 254,',
  ];
  const EMBER_COLORS_LIGHT = [
    'rgba(147, 51, 234,',
    'rgba(192, 132, 252,',
    'rgba(236, 72, 153,',
    'rgba(244, 114, 182,',
  ];
  const EMBER_COLORS_CLAUDE_DARK = [
    'rgba(217, 119, 87,',
    'rgba(240, 163, 126,',
    'rgba(245, 198, 158,',
    'rgba(253, 232, 216,',
  ];
  const EMBER_COLORS_CLAUDE_LIGHT = [
    'rgba(194, 89, 52,',
    'rgba(217, 119, 87,',
    'rgba(234, 148, 102,',
    'rgba(180, 74, 38,',
  ];

  function spawnOuterEmber(w, h, rangePx, randomProgress, isLight) {
    const colors =
      THEME_PRESET === 'claude'
        ? isLight
          ? EMBER_COLORS_CLAUDE_LIGHT
          : EMBER_COLORS_CLAUDE_DARK
        : isLight
          ? EMBER_COLORS_LIGHT
          : EMBER_COLORS_DARK;
    const spreadCenter = 0.5 + (Math.random() - 0.5) * 0.86;
    const baseX = spreadCenter * w;
    const travel = Math.max(140, rangePx);
    const startY = h - Math.random() * 22;
    const lifeSpan = 2.4 + Math.random() * 2.8;
    const age = randomProgress ? Math.random() * lifeSpan : 0;
    return {
      baseX,
      y: startY - (age / lifeSpan) * travel,
      vy: travel / lifeSpan,
      radius: 1.1 + Math.random() * 2.3,
      swayAmp: 6 + Math.random() * 18,
      swayFreq: 1.2 + Math.random() * 2.0,
      phase: Math.random() * Math.PI * 2,
      flickerFreq: 3.5 + Math.random() * 4.5,
      colorPrefix: colors[Math.floor(Math.random() * colors.length)],
      age,
      lifeSpan,
    };
  }

  function seedOuterEmbers(isLight) {
    outerEmbers.length = 0;
    outerEmbersTheme = isLight;
    const w = outerParticleCanvas?.width || outerFlameGeom.width || 940;
    const h = outerParticleCanvas?.height || outerFlameGeom.height || 300;
    const rangePx = Math.min(h * 0.96, Math.max(120, RUNNING_EFFECT_RANGE * 1.15));
    const count = 38;
    for (let i = 0; i < count; i += 1) {
      outerEmbers.push(spawnOuterEmber(w, h, rangePx, true, isLight));
    }
  }

  function ensureOuterParticleCanvas() {
    const body = document.body;
    if (!body) return null;
    let canvas = outerParticleCanvas || document.getElementById(OUTER_PARTICLE_CANVAS_ID);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = OUTER_PARTICLE_CANVAS_ID;
      canvas.setAttribute('aria-hidden', 'true');
    }
    if (!canvas.parentElement) {
      body.appendChild(canvas);
    }
    outerParticleCanvas = canvas;
    if (!outerParticleCtx) {
      try {
        outerParticleCtx = canvas.getContext?.('2d') || null;
      } catch {
        outerParticleCtx = null;
      }
    }
    return canvas;
  }

  function resizeOuterParticleCanvas() {
    if (!outerParticleCanvas) return;
    const w = Math.max(240, Math.round(outerFlameGeom.width));
    const h = Math.max(140, Math.round(outerFlameGeom.height));
    if (outerParticleCanvas.width !== w || outerParticleCanvas.height !== h) {
      outerParticleCanvas.width = w;
      outerParticleCanvas.height = h;
      seedOuterEmbers(isLightTheme());
    }
  }

  function renderOuterEmbers(dt, timeSec) {
    if (!outerParticleCanvas || !outerParticleCtx) return;
    const ctx = outerParticleCtx;
    const w = outerParticleCanvas.width;
    const h = outerParticleCanvas.height;
    ctx.clearRect(0, 0, w, h);
    if (outerFlameFade <= 0.004) return;

    const isLight = isLightTheme();
    if (outerEmbersTheme !== isLight || outerEmbers.length === 0) {
      seedOuterEmbers(isLight);
    }
    const targetCount = 38;
    const rangePx = Math.min(h * 0.96, Math.max(120, RUNNING_EFFECT_RANGE * 1.15));
    while (outerEmbers.length < targetCount) {
      outerEmbers.push(spawnOuterEmber(w, h, rangePx, false, isLight));
    }
    if (outerEmbers.length > targetCount) {
      outerEmbers.length = targetCount;
    }

    ctx.save();
    ctx.globalCompositeOperation = isLight ? 'source-over' : 'lighter';
    for (let i = 0; i < outerEmbers.length; i += 1) {
      const p = outerEmbers[i];
      p.age += dt;
      p.y -= p.vy * dt;
      if (p.age >= p.lifeSpan || p.y < h - rangePx * 1.05) {
        outerEmbers[i] = spawnOuterEmber(w, h, rangePx, false, isLight);
        continue;
      }
      const progress = p.age / p.lifeSpan;
      const fadeIn = Math.min(1, progress / 0.16);
      const fadeOut = 1 - Math.max(0, (progress - 0.35) / 0.65);
      const flicker = 0.72 + 0.28 * Math.sin(timeSec * p.flickerFreq + p.phase);
      const alpha = Math.min(
        0.96,
        fadeIn * fadeOut * flicker * 0.78 * RUNNING_EFFECT_INTENSITY * outerFlameFade
      );
      if (alpha <= 0.01) continue;

      const x = p.baseX + Math.sin(timeSec * p.swayFreq + p.phase) * p.swayAmp;
      if (isLight) {
        const haloR = p.radius * 4.8;
        const grad = ctx.createRadialGradient(x, p.y, 0, x, p.y, haloR);
        grad.addColorStop(0, `${p.colorPrefix} ${Math.min(0.65, alpha * 0.72)})`);
        grad.addColorStop(0.45, `${p.colorPrefix} ${alpha * 0.28})`);
        grad.addColorStop(1, `${p.colorPrefix} 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, p.y, haloR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `${p.colorPrefix} ${Math.min(0.95, alpha * 1.15)})`;
        ctx.beginPath();
        ctx.arc(x, p.y, Math.max(1.0, p.radius * 1.05), 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.96, alpha * 1.2)})`;
        ctx.beginPath();
        ctx.arc(x, p.y, Math.max(0.55, p.radius * 0.48), 0, Math.PI * 2);
        ctx.fill();

        if (p.radius > 2.0) {
          const arm = p.radius * 2.6;
          ctx.strokeStyle = `${p.colorPrefix} ${Math.min(0.7, alpha * 0.75)})`;
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          ctx.moveTo(x - arm, p.y);
          ctx.lineTo(x + arm, p.y);
          ctx.moveTo(x, p.y - arm);
          ctx.lineTo(x, p.y + arm);
          ctx.stroke();
        }
      } else {
        const haloR = p.radius * 4.4;
        const grad = ctx.createRadialGradient(x, p.y, 0, x, p.y, haloR);
        grad.addColorStop(0, `${p.colorPrefix} ${Math.min(1, alpha * 1.15)})`);
        grad.addColorStop(0.35, `${p.colorPrefix} ${alpha * 0.45})`);
        grad.addColorStop(1, `${p.colorPrefix} 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, p.y, haloR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle =
          THEME_PRESET === 'claude'
            ? `rgba(255, 247, 237, ${Math.min(0.95, alpha * 1.1)})`
            : `rgba(253, 244, 255, ${Math.min(0.95, alpha * 1.1)})`;
        ctx.beginPath();
        ctx.arc(x, p.y, Math.max(0.7, p.radius * 0.52), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (outerFlameGeom.cardHx > 1 && outerFlameGeom.cardHy > 1 && typeof ctx.roundRect === 'function') {
      const rx = outerFlameGeom.cardCx - outerFlameGeom.cardHx;
      const ry = outerFlameGeom.height - (outerFlameGeom.cardCy + outerFlameGeom.cardHy);
      const rw = outerFlameGeom.cardHx * 2;
      const rh = outerFlameGeom.cardHy * 2;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, outerFlameGeom.cardRadius);
      ctx.fill();
    }
    ctx.restore();
  }

  function ensureAppleRimOverlay() {
    const body = document.body;
    if (!body) return null;
    let rim = appleRimEl || document.getElementById(APPLE_RIM_ID);
    if (!rim) {
      rim = document.createElement('div');
      rim.id = APPLE_RIM_ID;
      rim.setAttribute('aria-hidden', 'true');
      const bloom = document.createElement('span');
      bloom.className = 'kuromi-apple-rim-bloom';
      const beam = document.createElement('span');
      beam.className = 'kuromi-apple-rim-beam';
      rim.appendChild(bloom);
      rim.appendChild(beam);
    }
    if (!rim.parentElement) {
      body.appendChild(rim);
    }
    appleRimEl = rim;
    return rim;
  }

  function isReducedMotionPreferred() {
    try {
      return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    } catch {
      return false;
    }
  }

  function getSnowEndTaper(u) {
    const endMargin = 0.048;
    if (u < endMargin) {
      return Math.pow(Math.max(0, Math.sin((u / endMargin) * Math.PI * 0.5)), 0.78);
    }
    if (u > 1 - endMargin) {
      return Math.pow(Math.max(0, Math.sin(((1 - u) / endMargin) * Math.PI * 0.5)), 0.78);
    }
    return 1;
  }

  function sampleSnowDriftHeight(u, phaseOffset) {
    // Wind-sculpted asymmetric snow drifts: lower left under quota bar, taller wind-blown crest on open right
    const t = u + phaseOffset;
    const wave =
      0.54 +
      0.16 * Math.sin(t * Math.PI * 3.1 + 0.4) +
      0.14 * Math.sin(t * Math.PI * 6.7 + 1.9) +
      0.11 * Math.cos(t * Math.PI * 11.4 + 0.7) +
      0.07 * Math.sin(t * Math.PI * 18.8 + 2.6) +
      0.04 * Math.cos(t * Math.PI * 29.3 + 1.1);
    const x = Math.max(0, Math.min(1, (u - 0.38) / 0.52));
    const slope = 0.76 + 0.44 * (x * x * (3 - 2 * x));
    return Math.max(0.28, Math.min(1.08, wave * slope)) * getSnowEndTaper(u);
  }

  function renderComposerSnowcap(level, widthCss, isLight, melting) {
    if (!composerSnowcapCanvas || !composerSnowcapCtx) return;
    const w = Math.max(80, Math.round(widthCss || composerSnowGeom.capWidth || 720));
    const h = COMPOSER_SNOWCAP_HEIGHT;
    const dpr = Math.min(2, typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (composerSnowcapCanvas.width !== targetW || composerSnowcapCanvas.height !== targetH) {
      composerSnowcapCanvas.width = targetW;
      composerSnowcapCanvas.height = targetH;
    }

    const ctx = composerSnowcapCtx;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const clamped = Math.max(0, Math.min(1, level));
    if (composerSnowcapEl) {
      composerSnowcapEl.dataset.snowLevel = clamped.toFixed(2);
    }
    if (clamped <= 0.004) {
      ctx.restore();
      return;
    }

    const baseY = h - 0.8;
    const qStart = typeof composerSnowGeom.quotaStartU === 'number' ? composerSnowGeom.quotaStartU : -1;
    const qEnd = typeof composerSnowGeom.quotaEndU === 'number' ? composerSnowGeom.quotaEndU : -1;
    const smoothstep01 = (v) => {
      const t = Math.max(0, Math.min(1, v));
      return t * t * (3 - 2 * t);
    };

    const steps = Math.max(110, Math.min(240, Math.round(w / 4)));
    const frontPts = [];
    const backPts = [];
    const maxH = 13.8;
    const backMaxH = 15.2;

    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const x = u * w;
      const edgeFactor = Math.abs(u * 2 - 1);
      // Thermal melt: center melts earlier under composer activity; edges linger slightly longer
      const localLevel = Math.max(
        0,
        Math.min(1, clamped * 1.28 - (1 - edgeFactor) * 0.28 * (1 - clamped))
      );
      const localScale = Math.pow(localLevel, 0.86);

      let upFactor = 1;
      if (qStart >= 0 && qEnd > qStart) {
        const fadeW = 0.05;
        const inLeft = u >= qStart ? 1 : smoothstep01((u - (qStart - fadeW)) / fadeW);
        const inRight = u <= qEnd ? 1 : smoothstep01((qEnd + fadeW - u) / fadeW);
        const blend = Math.min(inLeft, inRight);
        // Keep upward crest tucked below top quota bar text, while open areas rise richly
        upFactor = 1 - 0.62 * blend;
      }

      const frontAmp = sampleSnowDriftHeight(u, 0) * maxH * upFactor * localScale;
      const backAmp = sampleSnowDriftHeight(u, 0.085) * backMaxH * upFactor * localScale;

      frontPts.push({ x, y: baseY - frontAmp });
      backPts.push({ x, y: baseY - backAmp });
    }

    const traceTopToFlatBase = (pts) => {
      ctx.beginPath();
      ctx.moveTo(0, baseY);
      ctx.lineTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) {
        const prev = pts[i - 1];
        const curr = pts[i];
        ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.lineTo(w, baseY);
      ctx.closePath();
    };

    // 1. Subtle atmospheric snow mist halo along wind-sculpted crest
    ctx.save();
    ctx.filter = 'blur(2.6px)';
    traceTopToFlatBase(backPts);
    ctx.fillStyle = isLight
      ? `rgba(180, 206, 236, ${(0.22 * Math.min(1, clamped * 1.3)).toFixed(3)})`
      : `rgba(218, 236, 255, ${(0.24 * Math.min(1, clamped * 1.3)).toFixed(3)})`;
    ctx.fill();
    ctx.restore();

    // 2. Soft cool-blue powder bank behind main ridge for volumetric depth
    ctx.save();
    ctx.filter = 'blur(0.75px)';
    const backGrad = ctx.createLinearGradient(0, baseY - backMaxH, 0, baseY);
    if (isLight) {
      backGrad.addColorStop(0, `rgba(235, 244, 254, ${(0.82 * Math.min(1, clamped * 1.3)).toFixed(3)})`);
      backGrad.addColorStop(0.7, `rgba(186, 208, 232, ${(0.60 * Math.min(1, clamped * 1.3)).toFixed(3)})`);
      backGrad.addColorStop(1, `rgba(142, 170, 204, ${(0.44 * Math.min(1, clamped * 1.3)).toFixed(3)})`);
    } else {
      backGrad.addColorStop(0, `rgba(232, 242, 252, ${(0.76 * Math.min(1, clamped * 1.3)).toFixed(3)})`);
      backGrad.addColorStop(0.7, `rgba(192, 212, 234, ${(0.56 * Math.min(1, clamped * 1.3)).toFixed(3)})`);
      backGrad.addColorStop(1, `rgba(152, 178, 208, ${(0.38 * Math.min(1, clamped * 1.3)).toFixed(3)})`);
    }
    traceTopToFlatBase(backPts);
    ctx.fillStyle = backGrad;
    ctx.fill();
    ctx.restore();

    // 3. Main official-style snow ridge sitting cleanly flush along outer border
    ctx.save();
    ctx.filter = 'blur(0.45px)';
    ctx.shadowColor = isLight ? 'rgba(71, 108, 158, 0.34)' : 'rgba(10, 18, 36, 0.42)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;

    const frontGrad = ctx.createLinearGradient(0, baseY - maxH, 0, baseY);
    if (isLight) {
      frontGrad.addColorStop(0, 'rgba(255, 255, 255, 0.99)');
      frontGrad.addColorStop(0.44, 'rgba(235, 242, 251, 0.95)');
      frontGrad.addColorStop(0.80, 'rgba(188, 208, 230, 0.88)');
      frontGrad.addColorStop(1, 'rgba(138, 166, 198, 0.78)');
    } else {
      frontGrad.addColorStop(0, 'rgba(255, 255, 255, 0.97)');
      frontGrad.addColorStop(0.44, 'rgba(235, 242, 251, 0.92)');
      frontGrad.addColorStop(0.80, 'rgba(196, 212, 230, 0.84)');
      frontGrad.addColorStop(1, 'rgba(152, 174, 200, 0.66)');
    }
    traceTopToFlatBase(frontPts);
    ctx.fillStyle = frontGrad;
    ctx.fill();
    ctx.restore();

    // 4. Crisp top snow ridge highlight (fades smoothly during melt)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.95;
    ctx.strokeStyle = isLight
      ? `rgba(255, 255, 255, ${(0.95 * Math.min(1, clamped * 1.35)).toFixed(3)})`
      : `rgba(255, 255, 255, ${(0.88 * Math.min(1, clamped * 1.35)).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(frontPts[0].x, frontPts[0].y);
    for (let i = 1; i < frontPts.length; i += 1) {
      const prev = frontPts[i - 1];
      const curr = frontPts[i];
      ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
    }
    ctx.stroke();

    // 5. Subtle icy meltwater sheen along outer border seam while melting mid-way
    if (melting && clamped > 0.08 && clamped < 0.92) {
      const meltAlpha = 0.24 * Math.sin(((clamped - 0.08) / 0.84) * Math.PI);
      const sheenGrad = ctx.createLinearGradient(0, 0, w, 0);
      sheenGrad.addColorStop(0, 'rgba(205, 236, 255, 0)');
      sheenGrad.addColorStop(0.5, `rgba(225, 245, 255, ${meltAlpha.toFixed(3)})`);
      sheenGrad.addColorStop(1, 'rgba(205, 236, 255, 0)');
      ctx.strokeStyle = sheenGrad;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(10, baseY - 0.2);
      ctx.lineTo(w - 10, baseY - 0.2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function ensureComposerSnowcap() {
    const body = document.body;
    if (!body) return null;
    let cap = composerSnowcapEl || document.getElementById(COMPOSER_SNOWCAP_ID);
    if (!cap) {
      cap = document.createElement('div');
      cap.id = COMPOSER_SNOWCAP_ID;
      cap.setAttribute('aria-hidden', 'true');
    }
    let canvas = cap.querySelector?.('canvas.kuromi-snowcap-canvas');
    if (!canvas) {
      cap.innerHTML = '';
      canvas = document.createElement('canvas');
      canvas.className = 'kuromi-snowcap-canvas';
      cap.appendChild(canvas);
    }
    if (!cap.parentElement) {
      body.appendChild(cap);
    }
    composerSnowcapEl = cap;
    composerSnowcapCanvas = canvas;
    if (!composerSnowcapCtx) {
      try {
        composerSnowcapCtx = canvas.getContext?.('2d') || null;
      } catch {
        composerSnowcapCtx = null;
      }
    }
    return cap;
  }

  function ensureComposerSnowCanvas() {
    const body = document.body;
    if (!body) return null;
    let canvas = composerSnowCanvas || document.getElementById(COMPOSER_SNOW_CANVAS_ID);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = COMPOSER_SNOW_CANVAS_ID;
      canvas.setAttribute('aria-hidden', 'true');
    }
    if (!canvas.parentElement) {
      body.appendChild(canvas);
    }
    composerSnowCanvas = canvas;
    if (!composerSnowCtx) {
      try {
        composerSnowCtx = canvas.getContext?.('2d') || null;
      } catch {
        composerSnowCtx = null;
      }
    }
    return canvas;
  }

  function spawnComposerSnowFlake(w, h, randomY) {
    const isCrystal = Math.random() < 0.16;
    const radius = isCrystal ? 1.4 + Math.random() * 0.8 : 0.65 + Math.random() * 0.8;
    const speedY = isCrystal ? 15 + Math.random() * 12 : 12 + Math.random() * 14;
    return {
      x: Math.random() * w,
      y: randomY ? Math.random() * h : -8 - Math.random() * 24,
      vy: speedY,
      vx: (Math.random() - 0.5) * 3.5,
      radius,
      isCrystal,
      swayAmp: 4 + Math.random() * 8,
      swayFreq: 0.6 + Math.random() * 1.0,
      phase: Math.random() * Math.PI * 2,
      spin: Math.random() * Math.PI * 2,
      spinSpeed: (Math.random() - 0.5) * 0.7,
      opacity: 0.24 + Math.random() * 0.28,
    };
  }

  function seedComposerSnowFlakes() {
    composerSnowFlakes.length = 0;
    const w = composerSnowCanvas?.width || composerSnowGeom.width || 720;
    const h = composerSnowCanvas?.height || composerSnowGeom.height || 210;
    const count = 16;
    for (let i = 0; i < count; i += 1) {
      composerSnowFlakes.push(spawnComposerSnowFlake(w, h, true));
    }
  }

  function resizeComposerSnowCanvas() {
    if (!composerSnowCanvas) return;
    const w = Math.max(220, Math.round(composerSnowGeom.width));
    const h = Math.max(80, Math.round(composerSnowGeom.height));
    if (composerSnowCanvas.width !== w || composerSnowCanvas.height !== h) {
      composerSnowCanvas.width = w;
      composerSnowCanvas.height = h;
      seedComposerSnowFlakes();
    }
  }

  function drawCrystallineSnowflake(ctx, x, y, r, angle, alpha, isLight) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    if (isLight) {
      ctx.strokeStyle = `rgba(96, 134, 184, ${Math.min(0.55, alpha * 0.55)})`;
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k += 1) {
        const a = (k * Math.PI) / 3;
        const dx = Math.cos(a) * r;
        const dy = Math.sin(a) * r;
        ctx.beginPath();
        ctx.moveTo(-dx, -dy);
        ctx.lineTo(dx, dy);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(0.98, alpha)})`;
    ctx.lineWidth = Math.max(0.85, r * 0.24);
    ctx.lineCap = 'round';
    for (let k = 0; k < 6; k += 1) {
      const a = (k * Math.PI) / 3;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(cos * r, sin * r);
      const bx = cos * r * 0.58;
      const by = sin * r * 0.58;
      const branchLen = r * 0.36;
      const a1 = a + 0.55;
      const a2 = a - 0.55;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a1) * branchLen, by + Math.sin(a1) * branchLen);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a2) * branchLen, by + Math.sin(a2) * branchLen);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, alpha * 1.05)})`;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(0.7, r * 0.22), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function renderComposerSnow(dt, timeSec) {
    if (!composerSnowCanvas || !composerSnowCtx) return;
    const ctx = composerSnowCtx;
    const w = composerSnowCanvas.width;
    const h = composerSnowCanvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!composerSnowDesired) return;

    if (composerSnowFlakes.length === 0) {
      seedComposerSnowFlakes();
    }
    const isLight = isLightTheme();
    if (dt > 0) {
      if (composerSnowMelting) {
        composerSnowLevel = Math.max(0, composerSnowLevel - dt / 5.5);
      } else {
        composerSnowLevel = Math.min(1, composerSnowLevel + dt / 18);
      }
    }

    const capW = Math.max(80, Math.round(composerSnowGeom.capWidth || 720));
    const qS = typeof composerSnowGeom.quotaStartU === 'number' ? composerSnowGeom.quotaStartU.toFixed(2) : '-1';
    const qE = typeof composerSnowGeom.quotaEndU === 'number' ? composerSnowGeom.quotaEndU.toFixed(2) : '-1';
    const snowCapKey = `${Math.round(composerSnowLevel * 200)}|${capW}|${isLight ? 1 : 0}|${composerSnowMelting ? 1 : 0}|${qS}|${qE}`;
    if (snowCapKey !== lastDrawnSnowCapKey) {
      lastDrawnSnowCapKey = snowCapKey;
      renderComposerSnowcap(composerSnowLevel, capW, isLight, composerSnowMelting);
    }

    const fadeStartY = Math.max(20, h - 24);
    const flakeScale = composerSnowMelting ? 0.55 : 1;

    for (let i = 0; i < composerSnowFlakes.length; i += 1) {
      const f = composerSnowFlakes[i];
      if (dt > 0) {
        f.y += f.vy * dt;
        f.x += f.vx * dt;
        f.spin += f.spinSpeed * dt;
      }
      if (f.y > h + 6) {
        composerSnowFlakes[i] = spawnComposerSnowFlake(w, h, false);
        continue;
      }
      if (f.x < -16) f.x = w + 12;
      else if (f.x > w + 16) f.x = -12;

      const drawX = f.x + Math.sin(timeSec * f.swayFreq + f.phase) * f.swayAmp;
      const edgeFade =
        Math.min(1, Math.max(0, (f.y + 8) / 22)) *
        (f.y > fadeStartY ? Math.max(0, 1 - (f.y - fadeStartY) / 30) : 1);
      const alpha = f.opacity * edgeFade * flakeScale;
      if (alpha <= 0.02) continue;

      if (f.isCrystal) {
        drawCrystallineSnowflake(ctx, drawX, f.y, f.radius, f.spin, alpha, isLight);
      } else {
        const haloR = f.radius * (isLight ? 2.6 : 2.3);
        const grad = ctx.createRadialGradient(drawX, f.y, 0, drawX, f.y, haloR);
        if (isLight) {
          grad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.96, alpha)})`);
          grad.addColorStop(0.5, `rgba(130, 168, 214, ${alpha * 0.42})`);
          grad.addColorStop(1, 'rgba(130, 168, 214, 0)');
        } else {
          grad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.98, alpha)})`);
          grad.addColorStop(0.55, `rgba(205, 232, 255, ${alpha * 0.36})`);
          grad.addColorStop(1, 'rgba(205, 232, 255, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(drawX, f.y, haloR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function stopComposerSnowLoop() {
    if (composerSnowRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(composerSnowRaf);
    }
    composerSnowRaf = 0;
  }

  function tickComposerSnow(now) {
    composerSnowRaf = 0;
    if (!composerSnowDesired || resolveSleepTier() === 'sleep') return;
    const ts = typeof now === 'number' ? now : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const tier = resolveSleepTier();
    const minFrameMs = tier === 'throttle' ? 83 : 33;
    if (composerSnowLastDrawTs && ts - composerSnowLastDrawTs < minFrameMs) {
      if (typeof requestAnimationFrame === 'function') {
        composerSnowRaf = requestAnimationFrame(tickComposerSnow);
      }
      return;
    }
    const prevTs = composerSnowLastTs;
    const dt = prevTs ? Math.min(0.1, Math.max(0.001, (ts - prevTs) / 1000)) : 0.033;
    composerSnowLastDrawTs = ts;
    composerSnowLastTs = ts;
    renderComposerSnow(dt, (ts * 0.001) % 3600);
    if (composerSnowDesired && typeof requestAnimationFrame === 'function') {
      composerSnowRaf = requestAnimationFrame(tickComposerSnow);
    }
  }

  function ensureComposerSnowLoop() {
    if (!composerSnowDesired) {
      stopComposerSnowLoop();
      if (composerSnowCtx && composerSnowCanvas) {
        composerSnowCtx.clearRect(0, 0, composerSnowCanvas.width, composerSnowCanvas.height);
      }
      return;
    }
    if (resolveSleepTier() === 'sleep') {
      stopComposerSnowLoop();
      return;
    }
    if (composerSnowRaf) return;
    if (typeof requestAnimationFrame === 'function') {
      composerSnowLastTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      composerSnowRaf = requestAnimationFrame(tickComposerSnow);
    } else {
      renderComposerSnow(0.016, 0);
    }
  }

  function resetOuterVoiceGlHandles() {
    outerVoiceGl = null;
    outerVoiceProgram = null;
    outerVoiceUniforms = null;
  }

  function initOuterVoiceWebGL(canvas) {
    let gl = null;
    try {
      const opts = {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        powerPreference: 'low-power',
      };
      gl = canvas.getContext?.('webgl', opts)
        || canvas.getContext?.('webgl2', opts)
        || canvas.getContext?.('experimental-webgl', opts)
        || null;
    } catch {
      gl = null;
    }
    if (!gl) {
      resetOuterVoiceGlHandles();
      try {
        outerVoice2dCtx = canvas.getContext?.('2d') || null;
      } catch {
        outerVoice2dCtx = null;
      }
      canvas.dataset.renderer = 'fallback';
      return;
    }

    const vsSrc = `
      attribute vec2 a_pos;
      varying vec2 v_uv;
      void main() {
        v_uv = a_pos * 0.5 + 0.5;
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;

    const fsSrc = `
      precision highp float;
      varying vec2 v_uv;
      uniform vec2 u_res;
      uniform vec2 u_cssSize;
      uniform float u_dpr;
      uniform float u_time;
      uniform float u_intensity;
      uniform float u_rangePx;
      uniform float u_isDark;
      uniform float u_fade;
      uniform vec2 u_cardCenter;
      uniform vec2 u_cardHalf;
      uniform float u_cardRadius;

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.03 + vec2(17.1, 17.1);
          a *= 0.5;
        }
        return v;
      }

      vec3 ramp(float t, float m) {
        vec3 d0 = vec3(0.020, 0.035, 0.110);
        vec3 d1y = vec3(0.040, 0.230, 0.480);
        vec3 d1a = vec3(0.075, 0.255, 0.440);
        vec3 d2y = vec3(0.260, 0.640, 1.000);
        vec3 d2a = vec3(0.360, 0.700, 0.960);
        vec3 d3 = mix(vec3(0.780, 0.860, 1.000), vec3(0.840, 0.940, 1.000), m);

        vec3 l0 = vec3(0.960, 0.980, 1.000);
        vec3 l1y = vec3(0.700, 0.890, 1.000);
        vec3 l1a = vec3(0.740, 0.910, 0.990);
        vec3 l2y = vec3(0.330, 0.760, 0.980);
        vec3 l2a = vec3(0.400, 0.750, 0.950);
        vec3 l3 = vec3(0.990, 1.000, 1.000);

        vec3 c0 = mix(l0, d0, u_isDark);
        vec3 c1 = mix(mix(l1y, l1a, m), mix(d1y, d1a, m), u_isDark);
        vec3 c2 = mix(mix(l2y, l2a, m), mix(d2y, d2a, m), u_isDark);
        vec3 c3 = mix(l3, d3, u_isDark);

        return t < 0.45
          ? mix(c0, c1, t / 0.45)
          : (t < 0.80 ? mix(c1, c2, (t - 0.45) / 0.35) : mix(c2, c3, (t - 0.80) / 0.20));
      }

      float lobe(vec2 p, vec2 c, vec2 r, float ang) {
        vec2 d = p - c;
        d = vec2(cos(ang) * d.x - sin(ang) * d.y, sin(ang) * d.x + cos(ang) * d.y);
        return smoothstep(1.55, 0.45, length(d / r));
      }

      float sdRoundedBox(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + vec2(r);
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }

      void main() {
        if (u_fade <= 0.001) {
          gl_FragColor = vec4(0.0);
          return;
        }
        vec2 pxPos = v_uv * u_cssSize;
        float cardTopY = u_cardCenter.y + u_cardHalf.y;
        float spreadW = max(u_cardHalf.x * 2.35, 760.0);
        float spreadH = clamp(u_rangePx * 1.48, 220.0, 480.0);
        vec2 vuv = vec2(
          (pxPos.x - u_cardCenter.x) / spreadW + 0.5,
          (pxPos.y - (cardTopY - 12.0)) / spreadH + 0.42
        );
        if (vuv.y < -0.15 || vuv.y > 1.05 || vuv.x < -0.05 || vuv.x > 1.05) {
          gl_FragColor = vec4(0.0);
          return;
        }

        float t = u_time;
        float aspect = spreadW / max(1.0, spreadH);
        vec2 p = vec2((vuv.x - 0.5) * aspect, vuv.y);

        float level = clamp(
          0.44 + 0.18 * sin(t * 1.05) + 0.11 * sin(t * 2.15 + 1.2) + 0.06 * cos(t * 3.35 + 0.5),
          0.18,
          0.88
        );
        float activity = 0.78 + 0.22 * sin(t * 0.72);
        float uMix = 0.50 + 0.34 * sin(t * 0.26) + 0.12 * cos(t * 0.49);

        vec2 q = p + 0.22 * vec2(
          fbm(p * 0.55 + vec2(t * 0.04, 0.0)),
          fbm(p * 0.55 + vec2(3.1, -t * 0.03))
        ) - 0.11;
        vec2 src = vec2(mix(-0.28, 0.28, uMix) + 0.10 * sin(t * 0.16), 0.42);
        vec2 dv = (q - src) * vec2(0.42, 1.05);
        float glow = exp(-dot(dv, dv) * mix(2.6, 1.3, level));
        float n = fbm(q * 0.8 + t * 0.05);

        float sp = 1.0 + 0.35 * level;
        float lobes =
          lobe(q, src + sp * vec2(-0.42 + 0.10 * sin(t * 0.50), -0.06 + 0.04 * cos(t * 0.45)), vec2(0.62, 0.26) * sp, 0.20 * sin(t * 0.20)) +
          lobe(q, src + sp * vec2(0.40 + 0.10 * sin(t * 0.63 + 1.0), -0.10 + 0.04 * cos(t * 0.56 + 2.0)), vec2(0.58, 0.28) * sp, -0.20 * sin(t * 0.20 + 1.0)) +
          lobe(q, src + sp * vec2(-0.12 + 0.10 * sin(t * 0.76 + 2.0), 0.12 + 0.04 * cos(t * 0.67 + 4.0)), vec2(0.66, 0.24) * sp, 0.15 * sin(t * 0.20 + 2.0)) +
          lobe(q, src + sp * vec2(0.26 + 0.10 * sin(t * 0.89 + 3.0), 0.10 + 0.04 * cos(t * 0.78 + 6.0)), vec2(0.50, 0.22) * sp, -0.15 * sin(t * 0.20 + 3.0)) +
          lobe(q, src + sp * vec2(0.04 * sin(t * 1.02 + 4.0), -0.02 + 0.04 * cos(t * 0.89 + 8.0)), vec2(0.44, 0.22) * sp, 0.10 * sin(t * 0.20 + 4.0));
        float soft = 1.0 - exp(-lobes * 0.9);
        float core = exp(-dot(dv, dv) * mix(4.6, 2.8, level));
        float field = clamp((glow * 0.6 + core * 0.4) * (0.4 + 0.7 * soft) * (0.85 + 0.3 * n) + 0.05 * soft, 0.0, 1.0) * 0.78;
        vec3 col = ramp(field, uMix);

        float vy = clamp(vuv.y, 0.0, 1.2);
        float persp = 1.0 / (0.55 + vy);
        vec2 g = vec2((pxPos.x - u_cardCenter.x) * persp, spreadH * log(0.55 + vy));
        g.y += 10.0 * sin(g.x * 0.007 + t * 0.22) + 3.0 * sin(g.x * 0.019 - t * 0.15);
        vec2 c = fract(g / 8.0) - 0.5;
        float band = smoothstep(0.35, 0.60, field) * smoothstep(0.95, 0.65, field);
        float mask = band * smoothstep(0.44, 0.62, vuv.y) * smoothstep(0.95, 0.70, vuv.y) * mix(0.35, 1.0, activity);
        float r = 0.08 + 0.16 * mask;
        float dotA = smoothstep(r, r - 0.06, length(c)) * mask;
        vec3 dotTint = mix(vec3(0.80, 0.88, 1.00), vec3(0.88, 0.95, 1.00), uMix);
        col = mix(col, mix(vec3(1.0), dotTint, u_isDark), dotA * mix(0.32, 0.24, u_isDark));

        col += (hash(pxPos * u_dpr + fract(t * 7.0) * 91.0) - 0.5) * mix(0.05, 0.07, u_isDark);

        float ex = smoothstep(0.0, 0.28, vuv.x) * smoothstep(1.0, 0.72, vuv.x);
        float ey = (1.0 - smoothstep(0.58, 1.0, vuv.y)) * smoothstep(-0.08, 0.16, vuv.y);
        float canvasSafe = smoothstep(0.0, 0.05, v_uv.x) * smoothstep(1.0, 0.95, v_uv.x) * (1.0 - smoothstep(0.86, 1.0, v_uv.y));
        float cutout = 1.0;
        if (u_cardHalf.x > 1.0 && u_cardHalf.y > 1.0) {
          float sdf = sdRoundedBox(pxPos - u_cardCenter, u_cardHalf, u_cardRadius);
          cutout = smoothstep(-1.0, 2.5, sdf);
        }
        float intensityGain = pow(clamp(u_intensity, 0.3, 1.6), 0.72);
        float a = ex * ey * canvasSafe * u_fade * intensityGain * mix(0.72, 1.0, activity) *
          clamp(0.32 + 0.70 * glow + 0.15 * level, 0.0, 1.0) * (0.55 + 0.45 * soft) *
          (1.0 - 0.22 * smoothstep(0.45, 0.72, field)) * cutout;
        a = clamp(a, 0.0, 0.94);

        gl_FragColor = vec4(col * a, a);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const replaceVoiceCanvasFor2dFallback = (oldCanvas) => {
      try {
        gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      } catch {}
      const fresh = document.createElement('canvas');
      fresh.id = oldCanvas.id;
      fresh.setAttribute('aria-hidden', 'true');
      fresh.dataset.renderer = 'fallback';
      if (oldCanvas.parentElement) oldCanvas.parentElement.replaceChild(fresh, oldCanvas);
      outerVoiceCanvas = fresh;
      return fresh.getContext?.('2d') || null;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      resetOuterVoiceGlHandles();
      outerVoice2dCtx = replaceVoiceCanvasFor2dFallback(canvas);
      return;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      resetOuterVoiceGlHandles();
      outerVoice2dCtx = replaceVoiceCanvasFor2dFallback(canvas);
      return;
    }

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    outerVoiceGl = gl;
    outerVoiceProgram = prog;
    outerVoice2dCtx = null;
    outerVoiceUniforms = {
      res: gl.getUniformLocation(prog, 'u_res'),
      cssSize: gl.getUniformLocation(prog, 'u_cssSize'),
      dpr: gl.getUniformLocation(prog, 'u_dpr'),
      time: gl.getUniformLocation(prog, 'u_time'),
      intensity: gl.getUniformLocation(prog, 'u_intensity'),
      rangePx: gl.getUniformLocation(prog, 'u_rangePx'),
      isDark: gl.getUniformLocation(prog, 'u_isDark'),
      fade: gl.getUniformLocation(prog, 'u_fade'),
      cardCenter: gl.getUniformLocation(prog, 'u_cardCenter'),
      cardHalf: gl.getUniformLocation(prog, 'u_cardHalf'),
      cardRadius: gl.getUniformLocation(prog, 'u_cardRadius'),
    };
    canvas.dataset.renderer = 'webgl';
  }

  function ensureOuterVoiceCanvas() {
    const body = document.body;
    if (!body) return null;
    let canvas = outerVoiceCanvas || document.getElementById(OUTER_VOICE_CANVAS_ID);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = OUTER_VOICE_CANVAS_ID;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.addEventListener?.('webglcontextlost', (e) => {
        try {
          e?.preventDefault?.();
        } catch {}
        resetOuterVoiceGlHandles();
        stopOuterFlameLoop();
      });
      canvas.addEventListener?.('webglcontextrestored', () => {
        if (outerVoiceCanvas === canvas && outerFlameDesired) {
          initOuterVoiceWebGL(canvas);
          ensureOuterFlameLoop();
        }
      });
    }
    if (!canvas.parentElement) {
      body.appendChild(canvas);
    }
    outerVoiceCanvas = canvas;
    if (!outerVoiceGl && !outerVoice2dCtx) {
      initOuterVoiceWebGL(canvas);
    }
    return canvas;
  }

  function resizeOuterVoiceCanvas() {
    if (!outerVoiceCanvas) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.max(240, Math.round(outerFlameGeom.width * dpr));
    const h = Math.max(160, Math.round(outerFlameGeom.height * dpr));
    if (outerVoiceCanvas.width !== w || outerVoiceCanvas.height !== h) {
      outerVoiceCanvas.width = w;
      outerVoiceCanvas.height = h;
      if (outerVoiceGl) {
        outerVoiceGl.viewport(0, 0, w, h);
      }
    }
  }

  function renderOuterVoiceFrame(timeSec) {
    if (!outerVoiceCanvas) return;
    const isLight = isLightTheme();
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    if (outerVoiceGl && outerVoiceProgram && outerVoiceUniforms) {
      const gl = outerVoiceGl;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (outerFlameFade <= 0.004) return;
      gl.useProgram(outerVoiceProgram);
      gl.uniform2f(outerVoiceUniforms.res, outerVoiceCanvas.width, outerVoiceCanvas.height);
      gl.uniform2f(outerVoiceUniforms.cssSize, outerFlameGeom.width, outerFlameGeom.height);
      gl.uniform1f(outerVoiceUniforms.dpr, dpr);
      gl.uniform1f(outerVoiceUniforms.time, timeSec);
      gl.uniform1f(outerVoiceUniforms.intensity, RUNNING_EFFECT_INTENSITY);
      gl.uniform1f(outerVoiceUniforms.rangePx, RUNNING_EFFECT_RANGE);
      gl.uniform1f(outerVoiceUniforms.isDark, isLight ? 0.0 : 1.0);
      gl.uniform1f(outerVoiceUniforms.fade, outerFlameFade);
      gl.uniform2f(outerVoiceUniforms.cardCenter, outerFlameGeom.cardCx, outerFlameGeom.cardCy);
      gl.uniform2f(outerVoiceUniforms.cardHalf, outerFlameGeom.cardHx, outerFlameGeom.cardHy);
      gl.uniform1f(outerVoiceUniforms.cardRadius, outerFlameGeom.cardRadius);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    } else if (outerVoice2dCtx) {
      const ctx = outerVoice2dCtx;
      const w = outerVoiceCanvas.width;
      const h = outerVoiceCanvas.height;
      ctx.clearRect(0, 0, w, h);
      if (outerFlameFade <= 0.004) return;
      const sx = w / Math.max(1, outerFlameGeom.width);
      const sy = h / Math.max(1, outerFlameGeom.height);
      const cx = (outerFlameGeom.cardCx || outerFlameGeom.width * 0.5) * sx;
      const topY = (outerFlameGeom.height - (outerFlameGeom.cardCy + outerFlameGeom.cardHy)) * sy;
      const r = Math.max(w * 0.42, RUNNING_EFFECT_RANGE * sy);
      const alpha = Math.min(0.84, (isLight ? 0.42 : 0.62) * RUNNING_EFFECT_INTENSITY * outerFlameFade);
      ctx.save();
      const grad = ctx.createRadialGradient(cx, topY + 12 * sy, 0, cx, topY, r);
      grad.addColorStop(0, isLight ? `rgba(84, 174, 255, ${alpha})` : `rgba(120, 196, 255, ${alpha})`);
      grad.addColorStop(0.42, isLight ? `rgba(56, 170, 245, ${alpha * 0.45})` : `rgba(40, 120, 230, ${alpha * 0.48})`);
      grad.addColorStop(1, 'rgba(40, 120, 230, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      if (outerFlameGeom.cardHx > 1 && outerFlameGeom.cardHy > 1 && typeof ctx.roundRect === 'function') {
        const rx = (outerFlameGeom.cardCx - outerFlameGeom.cardHx) * sx;
        const ry = (outerFlameGeom.height - (outerFlameGeom.cardCy + outerFlameGeom.cardHy)) * sy;
        const rw = outerFlameGeom.cardHx * 2 * sx;
        const rh = outerFlameGeom.cardHy * 2 * sy;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, outerFlameGeom.cardRadius * Math.min(sx, sy));
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function ensureVoiceRingOverlay() {
    const body = document.body;
    if (!body) return null;
    let ring = voiceRingEl || document.getElementById(VOICE_RING_ID);
    if (!ring) {
      ring = document.createElement('div');
      ring.id = VOICE_RING_ID;
      ring.setAttribute('aria-hidden', 'true');
    }
    if (!ring.parentElement) {
      body.appendChild(ring);
    }
    voiceRingEl = ring;
    return ring;
  }

  function resetOuterFrostedGlHandles() {
    outerFrostedGl = null;
    outerFrostedProgram = null;
    outerFrostedUniforms = null;
  }

  function initOuterFrostedWebGL(canvas) {
    if (!canvas) return;
    let gl = null;
    try {
      gl =
        canvas.getContext?.('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' })
        || canvas.getContext?.('experimental-webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false })
        || null;
    } catch {
      gl = null;
    }
    if (!gl) {
      resetOuterFrostedGlHandles();
      try {
        outerFrosted2dCtx = canvas.getContext?.('2d') || null;
      } catch {
        outerFrosted2dCtx = null;
      }
      canvas.dataset.renderer = 'fallback';
      return;
    }

    const vsSrc = `
      attribute vec2 a_pos;
      varying vec2 v_uv;
      void main() {
        v_uv = a_pos * 0.5 + 0.5;
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;

    const fsSrc = `
      precision highp float;
      varying vec2 v_uv;
      uniform vec2 u_res;
      uniform vec2 u_cssSize;
      uniform float u_dpr;
      uniform float u_time;
      uniform float u_intensity;
      uniform float u_rangePx;
      uniform float u_isDark;
      uniform float u_fade;
      uniform vec2 u_cardCenter;
      uniform vec2 u_cardHalf;
      uniform float u_cardRadius;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.31, 311.73));
        p += dot(p, p + 34.57);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.02 + vec2(19.3, 11.7);
          a *= 0.5;
        }
        return v;
      }

      float sdRoundedBox(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + vec2(r);
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }

      void main() {
        if (u_fade <= 0.001) {
          gl_FragColor = vec4(0.0);
          return;
        }
        vec2 pxPos = v_uv * u_cssSize;
        float H = max(140.0, u_cssSize.y);
        float W = max(260.0, u_cssSize.x);
        float cardTopY = u_cardCenter.y + u_cardHalf.y;
        float cardBotY = max(0.0, u_cardCenter.y - u_cardHalf.y);
        float cardW = max(240.0, u_cardHalf.x * 2.0);
        float t = u_time;

        float spanW = max(cardW * 0.72, min(W * 0.46, cardW * 0.92));
        float x = (pxPos.x - u_cardCenter.x) / max(220.0, spanW);
        float yNorm = pxPos.y / max(120.0, cardTopY + 56.0);

        float aboveCardPx = pxPos.y - cardTopY;
        float ceilingPx = mix(16.0, 62.0, clamp((u_rangePx - 140.0) / 220.0, 0.0, 1.0));
        float aboveMask = (1.0 - smoothstep(-8.0, ceilingPx, aboveCardPx)) *
          exp(-max(0.0, aboveCardPx) / max(8.0, ceilingPx * 0.40));
        float topSafe = 1.0 - smoothstep(0.84, 1.0, v_uv.y);

        float horizVignette = exp(-pow(abs(x) / 1.18, 2.45));
        float vpEdgeSafe = smoothstep(0.0, 0.14, v_uv.x) * smoothstep(1.0, 0.86, v_uv.x);
        float horizMask = horizVignette * mix(0.35, 1.0, vpEdgeSafe);

        vec2 warp = vec2(
          fbm(vec2(x * 1.5 + t * 0.05, yNorm * 1.8 - t * 0.03)) - 0.5,
          fbm(vec2(x * 1.5 - t * 0.04, yNorm * 1.8 + t * 0.04) + vec2(4.2, 1.9)) - 0.5
        ) * 0.055;
        vec2 pw = vec2(x, yNorm) + warp;

        float belowHug = exp(-max(0.0, pxPos.y - (cardBotY + 18.0)) / max(42.0, u_cardHalf.y * 1.32));
        float horizonLine = exp(-pow(pxPos.y / 22.0, 1.55));
        float cardRimDist = u_cardHalf.x > 1.0
          ? max(0.0, sdRoundedBox(pxPos - u_cardCenter, u_cardHalf, u_cardRadius))
          : 999.0;
        float tightRimHalo = exp(-cardRimDist / 16.0) * (1.0 - smoothstep(0.0, ceilingPx * 0.75, aboveCardPx));

        vec3 col;
        float aBase;

        // Serene Centered Frosted Sapphire Pool
        float sway = 0.12 * sin(t * 0.22);
        float pulse = 0.90 + 0.10 * sin(t * 0.42);

        vec2 dPool = (pw - vec2(sway, 0.18)) * vec2(0.92, 1.65);
        float pool = exp(-dot(dPool, dPool) * 1.45) * pulse;

        vec2 dCore = (pw - vec2(sway * 0.6, 0.06)) * vec2(1.22, 2.40);
        float core = exp(-dot(dCore, dCore) * 1.85) * (0.88 + 0.12 * cos(t * 0.36 + 0.8));

        float mistTex = 0.90 + 0.14 * fbm(vec2(pw.x * 2.2 - t * 0.05, pw.y * 2.4 + t * 0.03));
        float energy = clamp((pool * 0.68 + core * 0.62 + tightRimHalo * 0.28 + horizonLine * 0.32 * horizVignette) * mistTex * belowHug, 0.0, 1.25);

        if (u_isDark > 0.5) {
          vec3 midnightIndigo = vec3(0.045, 0.095, 0.265);
          vec3 velvetSapphire = vec3(0.115, 0.345, 0.885);
          vec3 glacierIce = vec3(0.560, 0.835, 0.995);

          col = mix(midnightIndigo, velvetSapphire, smoothstep(0.06, 0.62, energy));
          col = mix(col, glacierIce, smoothstep(0.58, 1.15, energy) * 0.48 + tightRimHalo * 0.18);
          aBase = clamp(
            (pow(smoothstep(0.02, 0.82, energy), 1.28) * 0.46 + tightRimHalo * 0.16 + horizonLine * core * 0.14) * aboveMask * horizMask,
            0.0,
            0.56
          );
        } else {
          vec3 paleSky = vec3(0.360, 0.625, 0.985);
          vec3 sapphireCore = vec3(0.195, 0.475, 0.945);
          col = mix(paleSky, sapphireCore, smoothstep(0.20, 0.90, core + horizonLine * 0.35));
          aBase = clamp(
            (pow(smoothstep(0.03, 0.80, energy), 1.18) * 0.22 + tightRimHalo * 0.08) * aboveMask * horizMask,
            0.0,
            0.28
          );
        }

        vec2 grainPx = floor(gl_FragCoord.xy);
        float triGrain = hash21(grainPx) + hash21(grainPx + vec2(37.17, 19.43)) - 1.0;
        float grainMask = smoothstep(0.03, 0.26, aBase) * aboveMask;
        if (u_isDark > 0.5) {
          col = max(vec3(0.0), col + vec3(triGrain * 0.028 * grainMask));
        } else {
          col = clamp(col + vec3(triGrain * 0.015 * grainMask), vec3(0.0), vec3(1.0));
          aBase = clamp(aBase + triGrain * 0.005 * grainMask, 0.0, 0.38);
        }

        float cutout = 1.0;
        if (u_cardHalf.x > 1.0 && u_cardHalf.y > 1.0) {
          float sdf = sdRoundedBox(pxPos - u_cardCenter, u_cardHalf, u_cardRadius);
          cutout = smoothstep(-0.5, 2.0, sdf);
        }

        float intensityGain = pow(clamp(u_intensity, 0.3, 1.6), 0.78);
        float a = clamp(aBase * topSafe * cutout * u_fade * intensityGain, 0.0, mix(0.40, 0.66, u_isDark));

        gl_FragColor = vec4(col * a, a);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const replaceFrostedCanvasFor2dFallback = (oldCanvas) => {
      try {
        gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      } catch {}
      const fresh = document.createElement('canvas');
      fresh.id = oldCanvas.id;
      fresh.setAttribute('aria-hidden', 'true');
      fresh.dataset.renderer = 'fallback';
      if (oldCanvas.parentElement) oldCanvas.parentElement.replaceChild(fresh, oldCanvas);
      outerFrostedCanvas = fresh;
      return fresh.getContext?.('2d') || null;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      resetOuterFrostedGlHandles();
      outerFrosted2dCtx = replaceFrostedCanvasFor2dFallback(canvas);
      return;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      resetOuterFrostedGlHandles();
      outerFrosted2dCtx = replaceFrostedCanvasFor2dFallback(canvas);
      return;
    }

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    outerFrostedGl = gl;
    outerFrostedProgram = prog;
    outerFrosted2dCtx = null;
    outerFrostedUniforms = {
      res: gl.getUniformLocation(prog, 'u_res'),
      cssSize: gl.getUniformLocation(prog, 'u_cssSize'),
      dpr: gl.getUniformLocation(prog, 'u_dpr'),
      time: gl.getUniformLocation(prog, 'u_time'),
      intensity: gl.getUniformLocation(prog, 'u_intensity'),
      rangePx: gl.getUniformLocation(prog, 'u_rangePx'),
      isDark: gl.getUniformLocation(prog, 'u_isDark'),
      fade: gl.getUniformLocation(prog, 'u_fade'),
      cardCenter: gl.getUniformLocation(prog, 'u_cardCenter'),
      cardHalf: gl.getUniformLocation(prog, 'u_cardHalf'),
      cardRadius: gl.getUniformLocation(prog, 'u_cardRadius'),
    };
    canvas.dataset.renderer = 'webgl';
  }

  function ensureOuterFrostedCanvas() {
    const body = document.body;
    if (!body) return null;
    let canvas = outerFrostedCanvas || document.getElementById(OUTER_FROSTED_CANVAS_ID);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = OUTER_FROSTED_CANVAS_ID;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.addEventListener?.('webglcontextlost', (e) => {
        try {
          e?.preventDefault?.();
        } catch {}
        resetOuterFrostedGlHandles();
        stopOuterFlameLoop();
      });
      canvas.addEventListener?.('webglcontextrestored', () => {
        if (outerFrostedCanvas === canvas && outerFlameDesired) {
          initOuterFrostedWebGL(canvas);
          ensureOuterFlameLoop();
        }
      });
    }
    if (!canvas.parentElement) {
      body.appendChild(canvas);
    }
    outerFrostedCanvas = canvas;
    if (!outerFrostedGl && !outerFrosted2dCtx) {
      initOuterFrostedWebGL(canvas);
    }
    return canvas;
  }

  function resizeOuterFrostedCanvas() {
    if (!outerFrostedCanvas) return;
    const dpr = Math.min(2.0, window.devicePixelRatio || 1);
    const w = Math.max(280, Math.min(2048, Math.round(outerFlameGeom.width * dpr)));
    const h = Math.max(200, Math.min(1440, Math.round(outerFlameGeom.height * dpr)));
    if (outerFrostedCanvas.width !== w || outerFrostedCanvas.height !== h) {
      outerFrostedCanvas.width = w;
      outerFrostedCanvas.height = h;
      if (outerFrostedGl) {
        outerFrostedGl.viewport(0, 0, w, h);
      }
    }
  }

  function renderOuterFrostedFrame(timeSec) {
    if (!outerFrostedCanvas) return;
    const isLight = isLightTheme();
    const dpr = Math.min(1.6, window.devicePixelRatio || 1);
    if (outerFrostedGl && outerFrostedProgram && outerFrostedUniforms) {
      const gl = outerFrostedGl;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (outerFlameFade <= 0.004) return;
      gl.useProgram(outerFrostedProgram);
      gl.uniform2f(outerFrostedUniforms.res, outerFrostedCanvas.width, outerFrostedCanvas.height);
      gl.uniform2f(outerFrostedUniforms.cssSize, outerFlameGeom.width, outerFlameGeom.height);
      gl.uniform1f(outerFrostedUniforms.dpr, dpr);
      gl.uniform1f(outerFrostedUniforms.time, timeSec);
      gl.uniform1f(outerFrostedUniforms.intensity, RUNNING_EFFECT_INTENSITY);
      gl.uniform1f(outerFrostedUniforms.rangePx, RUNNING_EFFECT_RANGE);
      gl.uniform1f(outerFrostedUniforms.isDark, isLight ? 0.0 : 1.0);
      gl.uniform1f(outerFrostedUniforms.fade, outerFlameFade);
      gl.uniform2f(outerFrostedUniforms.cardCenter, outerFlameGeom.cardCx, outerFlameGeom.cardCy);
      gl.uniform2f(outerFrostedUniforms.cardHalf, outerFlameGeom.cardHx, outerFlameGeom.cardHy);
      gl.uniform1f(outerFrostedUniforms.cardRadius, outerFlameGeom.cardRadius);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    } else if (outerFrosted2dCtx) {
      const ctx = outerFrosted2dCtx;
      const w = outerFrostedCanvas.width;
      const h = outerFrostedCanvas.height;
      ctx.clearRect(0, 0, w, h);
      if (outerFlameFade <= 0.004) return;
      const sx = w / Math.max(1, outerFlameGeom.width);
      const sy = h / Math.max(1, outerFlameGeom.height);
      const cx = (outerFlameGeom.cardCx || outerFlameGeom.width * 0.5) * sx;
      const alpha = Math.min(0.82, (isLight ? 0.38 : 0.64) * RUNNING_EFFECT_INTENSITY * outerFlameFade);
      ctx.save();
      const beams = [
        { ox: cx + Math.sin(timeSec * 0.3) * 14 * sx, ang: -0.22 + Math.sin(timeSec * 0.31) * 0.05, spread: 0.36, reach: h * 0.94, warm: true },
        { ox: cx - w * 0.24, ang: -0.52 + Math.cos(timeSec * 0.27) * 0.05, spread: 0.30, reach: h * 0.68, warm: false },
        { ox: cx + w * 0.24, ang: 0.50 + Math.sin(timeSec * 0.29) * 0.05, spread: 0.32, reach: h * 0.72, warm: false },
      ];
      for (const b of beams) {
        ctx.save();
        ctx.translate(b.ox, h + 16 * sy);
        ctx.rotate(b.ang);
        const grad = ctx.createLinearGradient(0, 0, 0, -b.reach);
        grad.addColorStop(0, `rgba(60, 140, 255, ${alpha * 0.85})`);
        grad.addColorStop(0.45, b.warm ? `rgba(170, 178, 200, ${alpha * 0.55})` : `rgba(48, 122, 245, ${alpha * 0.5})`);
        grad.addColorStop(0.78, b.warm ? `rgba(220, 212, 200, ${alpha * 0.34})` : `rgba(36, 94, 210, ${alpha * 0.16})`);
        grad.addColorStop(1, 'rgba(36, 94, 210, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-w * 0.06, 0);
        ctx.lineTo(-w * b.spread, -b.reach);
        ctx.lineTo(w * b.spread, -b.reach);
        ctx.lineTo(w * 0.06, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      if (outerFlameGeom.cardHx > 1 && outerFlameGeom.cardHy > 1 && typeof ctx.roundRect === 'function') {
        const rx = (outerFlameGeom.cardCx - outerFlameGeom.cardHx) * sx;
        const ry = (outerFlameGeom.height - (outerFlameGeom.cardCy + outerFlameGeom.cardHy)) * sy;
        const rw = outerFlameGeom.cardHx * 2 * sx;
        const rh = outerFlameGeom.cardHy * 2 * sy;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, outerFlameGeom.cardRadius * Math.min(sx, sy));
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // === Standalone Idle Dither Border Beam Engine (flows while idle -> shatters into 0-deg pixel embers on chat start) ===
  function resetIdleDitherGlHandles() {
    idleDitherGl = null;
    idleDitherProgram = null;
    idleDitherUniforms = null;
  }

  function initIdleDitherWebGL(canvas) {
    if (!canvas) return;
    let gl = null;
    try {
      gl =
        canvas.getContext?.('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' })
        || canvas.getContext?.('experimental-webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false })
        || null;
    } catch {
      gl = null;
    }
    if (!gl) {
      resetIdleDitherGlHandles();
      try {
        idleDither2dCtx = canvas.getContext?.('2d') || null;
      } catch {
        idleDither2dCtx = null;
      }
      canvas.dataset.renderer = 'fallback';
      return;
    }

    const vsSrc = `
      attribute vec2 a_pos;
      varying vec2 v_uv;
      void main() {
        v_uv = a_pos * 0.5 + 0.5;
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;

    const fsSrc = `
      precision highp float;
      varying vec2 v_uv;
      uniform vec2 u_res;
      uniform vec2 u_cssSize;
      uniform float u_dpr;
      uniform float u_time;
      uniform float u_intensity;
      uniform float u_rangePx;
      uniform float u_isDark;
      uniform float u_fade;
      uniform float u_exitProg;
      uniform float u_moodCalm;
      uniform vec2 u_cardCenter;
      uniform vec2 u_cardHalf;
      uniform float u_cardRadius;

      const float PI = 3.14159265359;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.31, 311.73));
        p += dot(p, p + 34.57);
        return fract(p.x * p.y);
      }

      float sdRoundedBox(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + vec2(r);
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }

      // 4x4 Ordered Bayer matrix in [1/17, 16/17], strictly > 0 so zero-energy interior never leaks ghost dots
      float bayer4(vec2 cell) {
        vec2 m = mod(floor(cell), 4.0);
        float x0 = mod(m.x, 2.0);
        float y0 = mod(m.y, 2.0);
        float x1 = floor(m.x * 0.5);
        float y1 = floor(m.y * 0.5);
        float v0 = abs(x0 - y0);
        float v1 = abs(x1 - y1);
        float idx = (v0 * 2.0 + y0) * 4.0 + (v1 * 2.0 + y1);
        return (idx + 1.0) / 17.0;
      }

      // True physical arc-length parameterization u in [0, 1) clockwise around rounded rectangle
      // Exact C1 nearest-point projection outside + smooth quadrant blending inside (zero 45-deg seam)
      float roundedBoxPerimT(vec2 p, vec2 b, float r) {
        float cr = clamp(r, 1.0, min(b.x, b.y) - 0.5);
        float hx = max(0.0, b.x - cr);
        float hy = max(0.0, b.y - cr);
        float cArc = 0.5 * PI * cr;
        float P = max(1.0, 4.0 * hx + 4.0 * hy + 2.0 * PI * cr);
        float s = 0.0;

        if (abs(p.x) > hx && abs(p.y) > hy) {
          if (p.x >= 0.0 && p.y >= 0.0) {
            s = hx + cr * atan(p.x - hx, p.y - hy);
          } else if (p.x >= 0.0 && p.y < 0.0) {
            s = hx + cArc + 2.0 * hy + cr * atan(-hy - p.y, p.x - hx);
          } else if (p.x < 0.0 && p.y < 0.0) {
            s = 3.0 * hx + 2.0 * cArc + 2.0 * hy + cr * atan(-hx - p.x, -hy - p.y);
          } else {
            s = 3.0 * hx + 3.0 * cArc + 4.0 * hy + cr * atan(p.y - hy, -hx - p.x);
          }
        } else if (abs(p.y) > hy) {
          if (p.y >= 0.0) {
            s = p.x >= 0.0 ? p.x : (P + p.x);
          } else {
            s = hx + 2.0 * cArc + 2.0 * hy + (hx - p.x);
          }
        } else if (abs(p.x) > hx) {
          if (p.x >= 0.0) {
            s = hx + cArc + (hy - p.y);
          } else {
            s = 3.0 * hx + 3.0 * cArc + 2.0 * hy + (p.y + hy);
          }
        } else {
          float dx = b.x - abs(p.x);
          float dy = b.y - abs(p.y);
          float blendW = max(10.0, min(dx, dy) * 0.90);
          float wHoriz = smoothstep(-blendW, blendW, dx - dy);
          if (p.x >= 0.0 && p.y >= 0.0) {
            float sH = clamp(p.x, 0.0, hx);
            float sV = hx + cArc + (hy - clamp(p.y, 0.0, hy));
            s = mix(sV, sH, wHoriz);
          } else if (p.x >= 0.0 && p.y < 0.0) {
            float sV = hx + cArc + hy + clamp(-p.y, 0.0, hy);
            float sH = hx + 2.0 * cArc + 2.0 * hy + (hx - clamp(p.x, 0.0, hx));
            s = mix(sV, sH, wHoriz);
          } else if (p.x < 0.0 && p.y < 0.0) {
            float sH = 2.0 * hx + 2.0 * cArc + 2.0 * hy + clamp(-p.x, 0.0, hx);
            float sV = 3.0 * hx + 3.0 * cArc + 2.0 * hy + (hy - clamp(-p.y, 0.0, hy));
            s = mix(sV, sH, wHoriz);
          } else {
            float sV = 3.0 * hx + 3.0 * cArc + 3.0 * hy + clamp(p.y, 0.0, hy);
            float sH = P - clamp(-p.x, 0.0, hx);
            s = mix(sV, sH, wHoriz);
          }
        }
        return fract(s / P);
      }

      float circSigned(float u, float head) {
        return fract(u - head + 0.5) - 0.5;
      }

      vec3 ditherBeamPalette(float h, float isDark) {
        float phase = fract(h) * 5.0;
        vec3 c0 = isDark > 0.5 ? vec3(0.16, 0.96, 0.46) : vec3(0.02, 0.56, 0.38);
        vec3 c1 = isDark > 0.5 ? vec3(0.02, 0.62, 1.00) : vec3(0.01, 0.45, 0.86);
        vec3 c2 = isDark > 0.5 ? vec3(0.85, 0.24, 1.00) : vec3(0.62, 0.16, 0.90);
        vec3 c3 = isDark > 0.5 ? vec3(1.00, 0.40, 0.20) : vec3(0.90, 0.26, 0.16);
        vec3 c4 = isDark > 0.5 ? vec3(1.00, 0.82, 0.18) : vec3(0.86, 0.52, 0.04);
        if (phase < 1.0) return mix(c0, c1, smoothstep(0.0, 1.0, phase));
        if (phase < 2.0) return mix(c1, c2, smoothstep(0.0, 1.0, phase - 1.0));
        if (phase < 3.0) return mix(c2, c3, smoothstep(0.0, 1.0, phase - 2.0));
        if (phase < 4.0) return mix(c3, c4, smoothstep(0.0, 1.0, phase - 3.0));
        return mix(c4, c0, smoothstep(0.0, 1.0, phase - 4.0));
      }

      void evalBorderBeamArcs(float perimU, float t, float calm, float isDark, out float energy, out vec3 hueCol) {
        float speedScale = mix(1.0, 0.40, calm);
        float te = t * speedScale;

        // Dominant blazing hero arc with fast leading edge + long silky sparkle tail
        float head1 = fract(te * 0.138 + 0.08);
        float d1 = circSigned(perimU, head1);
        float leadW1 = mix(0.044, 0.035, calm);
        float tailW1 = mix(0.175, 0.112, calm);
        float arc1 = (d1 >= 0.0
          ? exp(-pow(max(0.00001, d1 / leadW1), 2.05))
          : exp(-pow(max(0.00001, -d1 / tailW1), 1.35))) * 1.12;
        arc1 *= (0.93 + 0.07 * sin(te * 1.15));

        // Subordinate complementary secondary arc (~60% peak for cinematic asymmetry)
        float head2 = fract(te * 0.094 + 0.56);
        float d2 = circSigned(perimU, head2);
        float leadW2 = mix(0.038, 0.030, calm);
        float tailW2 = mix(0.128, 0.090, calm);
        float arc2 = (d2 >= 0.0
          ? exp(-pow(max(0.00001, d2 / leadW2), 2.05))
          : exp(-pow(max(0.00001, -d2 / tailW2), 1.40))) * mix(0.66, 0.72, calm);
        arc2 *= (0.91 + 0.09 * cos(te * 0.88 + 1.4));

        float raw = max(arc1, arc2) + min(arc1, arc2) * 0.30;
        float gated = smoothstep(0.018, 0.095, raw) * raw;
        energy = clamp(gated * mix(1.0, 0.54, calm), 0.0, 1.32);

        float h1 = fract(te * 0.048 - d1 * 0.92);
        float h2 = fract(te * 0.048 + 0.46 - d2 * 0.82);
        vec3 col1 = ditherBeamPalette(h1, isDark);
        vec3 col2 = ditherBeamPalette(h2, isDark);
        float w1 = arc1 * arc1 + 0.0001;
        float w2 = arc2 * arc2 + 0.0001;
        hueCol = (col1 * w1 + col2 * w2) / (w1 + w2);
      }

      void main() {
        if (u_fade <= 0.001 && (u_exitProg <= 0.001 || u_exitProg >= 0.999)) {
          gl_FragColor = vec4(0.0);
          return;
        }
        if (u_cardHalf.x <= 2.0 || u_cardHalf.y <= 2.0) {
          gl_FragColor = vec4(0.0);
          return;
        }
        vec2 pxPos = v_uv * u_cssSize;
        float t = u_time;
        vec2 b = u_cardHalf;
        float r = clamp(u_cardRadius, 4.0, min(b.x, b.y) - 1.0);
        float calm = clamp(u_moodCalm, 0.0, 1.0);
        float exitP = clamp(u_exitProg, 0.0, 1.0);
        float invExit = 1.0 - exitP;
        float exitEase = 1.0 - invExit * invExit * invExit;
        float intensityGain = pow(clamp(u_intensity, 0.35, 1.6), 0.78);

        // Tighter crystalline square grid (~2.15px lit square + ~0.6px glowing seam)
        float pitch = 2.75;
        vec2 gridOrigin = u_cardCenter - b;
        vec2 relGrid = pxPos - gridOrigin;
        vec2 cellIdx = floor(relGrid / pitch);
        vec2 cellUv = fract(relGrid / pitch);
        vec2 cellCenterPx = gridOrigin + (cellIdx + 0.5) * pitch;

        float pxUnit = 1.0 / max(1.0, pitch * max(1.0, u_dpr));
        float fillRatio = 0.78;
        vec2 cellBox = smoothstep(0.0, pxUnit * 0.50, cellUv) *
                       (1.0 - smoothstep(fillRatio - pxUnit * 0.50, fillRatio + pxUnit * 0.22, cellUv));
        float dotMask = cellBox.x * cellBox.y;

        float rangeNorm = clamp((u_rangePx - 140.0) / 220.0, 0.0, 1.0);
        float maxDitherDepth = min(b.y * 0.29, mix(11.0, 14.5, rangeNorm) * mix(1.0, 0.56, calm));
        float bloomDepthPx = min(
          b.y * 0.52,
          (u_isDark > 0.5 ? mix(24.0, 32.0, rangeNorm) : mix(13.0, 18.0, rangeNorm)) * mix(1.0, 0.60, calm)
        );

        vec2 pFrag = pxPos - u_cardCenter;
        float sdfFrag = sdRoundedBox(pFrag, b, r);
        float insideFrag = 1.0 - smoothstep(-0.35, 0.65, sdfFrag);
        float depthInFrag = max(0.0, -sdfFrag);

        // Two-stage creamy inner plasma bloom + blazing 1.5px inner rim spine + 2px peak optical lip
        float bloomAlpha = 0.0;
        vec3 bloomCol = vec3(0.0);
        if (exitP < 0.38 && ((insideFrag > 0.001 && depthInFrag < bloomDepthPx) || (u_isDark > 0.5 && sdfFrag >= -0.5 && sdfFrag < 5.0))) {
          float perimFrag = roundedBoxPerimT(pFrag, b, r);
          float fragEnergy;
          vec3 fragHue;
          evalBorderBeamArcs(perimFrag, t, calm, u_isDark, fragEnergy, fragHue);

          float bloomExitLin = clamp(1.0 - exitP * 2.8, 0.0, 1.0);
          float bloomExitMask = bloomExitLin * bloomExitLin;
          float deepNorm = clamp(1.0 - depthInFrag / max(6.0, bloomDepthPx), 0.0, 1.0);

          if (u_isDark > 0.5) {
            float rimLine = exp(-depthInFrag / 1.55) * smoothstep(0.24, 0.94, fragEnergy) * insideFrag;
            float tightBed = exp(-depthInFrag / 4.8) * smoothstep(14.5, 0.0, depthInFrag) * insideFrag;
            float deepWash = exp(-depthInFrag / max(5.0, bloomDepthPx * 0.46)) * (deepNorm * deepNorm) * insideFrag;
            float outerLip = sdfFrag > 0.0
              ? exp(-sdfFrag / 1.55) * pow(smoothstep(0.54, 1.05, fragEnergy), 1.55) * 0.18
              : 0.0;

            bloomAlpha = (tightBed * 0.46 + deepWash * 0.32 + rimLine * 0.28 + outerLip) *
                         fragEnergy * mix(1.0, 0.50, calm) * bloomExitMask;

            vec3 deepBloomHue = pow(max(fragHue, vec3(0.001)), vec3(1.26));
            vec3 midBloomCol = mix(deepBloomHue, fragHue, exp(-depthInFrag / 9.0));
            float rimWhite = clamp(
              rimLine * 0.52 + tightBed * smoothstep(0.58, 1.04, fragEnergy) * 0.36 + outerLip * 0.45,
              0.0,
              0.86
            );
            bloomCol = mix(midBloomCol, vec3(1.0, 0.985, 1.0), rimWhite);
          } else {
            float rimLine = exp(-depthInFrag / 1.35) * smoothstep(0.28, 0.96, fragEnergy) * insideFrag;
            float tightBed = exp(-depthInFrag / 3.8) * smoothstep(10.0, 0.0, depthInFrag) * insideFrag;
            float deepWash = exp(-depthInFrag / max(4.0, bloomDepthPx * 0.42)) * (deepNorm * deepNorm) * insideFrag;

            bloomAlpha = (tightBed * 0.16 + deepWash * 0.09 + rimLine * 0.24) *
                         fragEnergy * mix(1.0, 0.55, calm) * bloomExitMask;
            bloomCol = mix(fragHue, pow(max(fragHue, vec3(0.001)), vec3(0.88)), rimLine * 0.35);
          }
        }

        // Packed stochastic crystalline pixel cloud (zero rigid Bayer plaid; 1-row sparkle crust along tails)
        float ditherAlpha = 0.0;
        vec3 ditherCol = vec3(0.0);
        if (insideFrag > 0.001 && depthInFrag < maxDitherDepth + 3.5 && exitP < 0.44) {
          vec2 pCell = cellCenterPx - u_cardCenter;
          float sdfCell = sdRoundedBox(pCell, b, r);
          float depthInCell = max(0.0, -sdfCell);
          if (sdfCell <= 0.6 && depthInCell < maxDitherDepth) {
            float perimCell = roundedBoxPerimT(pCell, b, r);
            float cellEnergy;
            vec3 cellHue;
            evalBorderBeamArcs(perimCell, t, calm, u_isDark, cellEnergy, cellHue);

            float localDepth = mix(3.2, maxDitherDepth, pow(clamp(cellEnergy, 0.0, 1.0), 0.75));
            if (depthInCell < localDepth) {
              float rLin = clamp(1.0 - depthInCell / max(2.5, localDepth), 0.0, 1.0);
              float radialDither = pow(max(0.0001, rLin), mix(1.45, 1.25, calm));
              float rimPackBoost = exp(-depthInCell / 3.8) * smoothstep(0.32, 0.94, cellEnergy) * 0.74;
              float density = cellEnergy * radialDither * 1.28 + rimPackBoost;

              if (density > 0.045) {
                float hCell = hash21(cellIdx + vec2(17.13, 53.71));
                float hTwinkle = hash21(cellIdx + vec2(91.7, 23.4));
                float twinkle = 0.5 + 0.5 * sin(t * mix(4.0, 1.8, calm) + hTwinkle * 6.28318);
                float thr = mix(hCell, bayer4(cellIdx), 0.15) + (twinkle - 0.5) * 0.14;
                float exitBoost = exitP * 1.55;
                float lit = smoothstep(thr + exitBoost - 0.055, thr + exitBoost + 0.048, density);
                lit *= smoothstep(0.045, 0.09, density);

                float rimCore = exp(-depthInCell / 5.2);
                float cellSpark = mix(0.52, 1.18, pow(hTwinkle, 0.65)) * mix(0.86, 1.12, twinkle);
                float cellLuma = lit * clamp(mix(0.40, 1.0, pow(clamp(density, 0.0, 1.0), 0.45)) * cellSpark, 0.0, 1.0);
                float earlyExitFade = 1.0 - smoothstep(0.10, 0.42, exitP);
                ditherAlpha = dotMask * cellLuma * insideFrag * earlyExitFade * (u_isDark > 0.5 ? 0.98 : 0.92);

                if (u_isDark > 0.5) {
                  float hotCore = pow(smoothstep(0.34, 0.94, cellEnergy), 1.05) * rimCore * mix(1.0, 0.52, calm);
                  float whitePop = clamp(hotCore * 1.06 + smoothstep(0.76, 0.98, hTwinkle) * hotCore * 0.42, 0.0, 0.96);
                  vec3 deepTint = pow(max(cellHue, vec3(0.001)), vec3(1.18));
                  vec3 baseCellCol = mix(deepTint, cellHue, rimCore);
                  ditherCol = mix(baseCellCol, vec3(1.0, 0.99, 1.0), whitePop);
                } else {
                  ditherCol = mix(cellHue, cellHue * 0.76, rimCore * 0.36);
                }
              }
            }
          }
        }

        // Bold glowing jewel-tile shatter dissolve (white-hot tile core + soft colored halo, additive bloom)
        float emberAlpha = 0.0;
        vec3 emberPremul = vec3(0.0);
        if (exitP > 0.001 && exitP < 0.999 && sdfFrag > -16.0 && sdfFrag < 68.0) {
          float botHeadroom = max(8.0, (u_cardCenter.y - b.y) - 6.0);
          float downScale = clamp(botHeadroom / 44.0, 0.30, 1.0);
          vec2 outNormApprox = normalize(vec2(
            sign(pFrag.x) * max(0.12, abs(pFrag.x) - (b.x - r) + 3.0),
            sign(pFrag.y) * max(0.12, abs(pFrag.y) - (b.y - r) + 3.0)
          ) + vec2(0.0001));
          vec2 meanDrift = vec2(
            (outNormApprox.x * 21.0 + 5.5) * exitEase,
            (outNormApprox.y * 21.0 * (outNormApprox.y < 0.0 ? downScale : 1.0) - 8.5 * downScale) * exitEase
          );
          vec2 approxSrcPx = pxPos - meanDrift;
          vec2 pApprox = approxSrcPx - u_cardCenter;
          float sdfApprox = sdRoundedBox(pApprox, b, r);

          if (sdfApprox <= 22.0 && sdfApprox >= -28.0) {
            float ePitch = 7.2;
            vec2 baseCell = floor((approxSrcPx - gridOrigin) / ePitch);
            float aa = 0.45 / max(1.0, u_dpr);
            float birth = smoothstep(0.01, 0.09, exitP);

            for (int oy = -2; oy <= 2; oy++) {
              for (int ox = -2; ox <= 2; ox++) {
                vec2 ec = baseCell + vec2(float(ox), float(oy));
                float h3 = hash21(ec + vec2(91.7, 73.3));
                if (h3 >= 0.64) continue;
                float h1 = hash21(ec + vec2(11.3, 47.9));
                float h2 = hash21(ec + vec2(63.1, 21.7));
                float h4 = hash21(ec + vec2(27.9, 53.1));

                vec2 srcPx = gridOrigin + (ec + vec2(h1, h2)) * ePitch;
                vec2 pSrc = srcPx - u_cardCenter;
                float sdfSrc = sdRoundedBox(pSrc, b, r);
                if (sdfSrc <= 1.8 && sdfSrc >= -14.0) {
                  float perimSrc = roundedBoxPerimT(pSrc, b, r);
                  float pEnergy;
                  vec3 pHue;
                  evalBorderBeamArcs(perimSrc, t, calm, u_isDark, pEnergy, pHue);
                  float spawnStrength = smoothstep(0.06, 0.44, pEnergy);

                  if (spawnStrength > 0.04 && h3 < spawnStrength * 0.62) {
                    vec2 nSrc = normalize(vec2(
                      sign(pSrc.x) * max(0.12, abs(pSrc.x) - (b.x - r) + 3.0),
                      sign(pSrc.y) * max(0.12, abs(pSrc.y) - (b.y - r) + 3.0)
                    ) + vec2(0.0001));
                    vec2 tSrc = vec2(-nSrc.y, nSrc.x);
                    bool isHero = h4 > 0.66;
                    float outDist = mix(6.0, isHero ? 38.0 : 28.0, pow(h1, 1.35));
                    float tangDist = (h2 - 0.5) * 26.0 + sin(exitP * 4.2 + h4 * 6.28318) * 4.0;
                    vec2 rawShift = (nSrc * outDist + tSrc * tangDist) * exitEase +
                                    vec2(5.5 * exitEase, -(8.5 * exitEase + 4.5 * exitP * exitP));
                    if (rawShift.y < 0.0) {
                      rawShift.y *= downScale;
                    }
                    vec2 curPos = srcPx + rawShift;
                    float edgeFade = smoothstep(0.0, 10.0, curPos.y) *
                                     smoothstep(0.0, 10.0, u_cssSize.y - curPos.y) *
                                     smoothstep(0.0, 10.0, curPos.x) *
                                     smoothstep(0.0, 10.0, u_cssSize.x - curPos.x);

                    float halfSz = isHero ? mix(1.45, 2.02, h2) : mix(0.98, 1.44, h1);
                    vec2 dPx = abs(pxPos - curPos);
                    if (dPx.x < halfSz * 3.8 && dPx.y < halfSz * 3.8 && edgeFade > 0.01) {
                      float sq = (1.0 - smoothstep(halfSz - aa, halfSz + aa, dPx.x)) *
                                 (1.0 - smoothstep(halfSz - aa, halfSz + aa, dPx.y));
                      float halo = exp(-dot(dPx, dPx) / max(1.0, halfSz * halfSz * 4.2)) * (isHero ? 0.58 : 0.34);
                      float shape = max(sq, halo);
                      if (shape > 0.01) {
                        float lifeEnd = isHero ? mix(0.84, 1.0, h3) : mix(0.60, 0.90, h3);
                        float fadeLife = 1.0 - smoothstep(lifeEnd * 0.42, lifeEnd, exitP);
                        float lum = isHero ? mix(0.92, 1.0, h1) : mix(0.52, 0.84, h2);
                        float a = shape * birth * fadeLife * lum * edgeFade * mix(0.76, 1.0, spawnStrength);
                        vec3 tileCol;
                        if (u_isDark > 0.5) {
                          vec3 coreCol = isHero ? mix(pHue, vec3(1.0, 0.98, 1.0), 0.78) : mix(pHue, vec3(1.0), 0.36);
                          tileCol = mix(pHue, coreCol, sq);
                        } else {
                          vec3 coreCol = isHero ? mix(pHue, pHue * 0.68, 0.30) : pHue;
                          tileCol = mix(pHue, coreCol, sq);
                        }
                        emberPremul += tileCol * a;
                        emberAlpha = clamp(emberAlpha + a * (1.0 - emberAlpha * 0.55), 0.0, 1.0);
                      }
                    }
                  }
                }
              }
            }
          }
        }

        float runFade = exitP > 0.001 ? 1.0 : u_fade;
        float aBloom = clamp(bloomAlpha * runFade * intensityGain, 0.0, u_isDark > 0.5 ? 0.86 : 0.24);
        float aDither = clamp(ditherAlpha * runFade * intensityGain, 0.0, u_isDark > 0.5 ? 0.99 : 0.94);
        float aEmber = clamp(emberAlpha * intensityGain, 0.0, u_isDark > 0.5 ? 0.99 : 0.94);

        vec3 premul = bloomCol * aBloom;
        float outA = aBloom;
        float ditherOcclude = u_isDark > 0.5 ? 0.42 : 0.82;
        premul = clamp(premul * (1.0 - aDither * ditherOcclude) + ditherCol * aDither, vec3(0.0), vec3(1.0));
        outA = clamp(aDither + outA * (1.0 - aDither * ditherOcclude), 0.0, 1.0);

        vec3 emberNorm = emberAlpha > 0.001 ? clamp(emberPremul / emberAlpha, vec3(0.0), vec3(1.0)) : vec3(0.0);
        float emberOcclude = u_isDark > 0.5 ? 0.48 : 0.85;
        premul = clamp(premul * (1.0 - aEmber * emberOcclude) + emberNorm * aEmber, vec3(0.0), vec3(1.0));
        outA = clamp(aEmber + outA * (1.0 - aEmber * emberOcclude), 0.0, u_isDark > 0.5 ? 0.99 : 0.95);
        gl_FragColor = vec4(premul, outA);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const replaceIdleDitherCanvasFor2dFallback = (oldCanvas) => {
      try {
        gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      } catch {}
      const fresh = document.createElement('canvas');
      fresh.id = oldCanvas.id;
      fresh.setAttribute('aria-hidden', 'true');
      fresh.dataset.renderer = 'fallback';
      if (oldCanvas.parentElement) oldCanvas.parentElement.replaceChild(fresh, oldCanvas);
      idleDitherCanvas = fresh;
      return fresh.getContext?.('2d') || null;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      resetIdleDitherGlHandles();
      idleDither2dCtx = replaceIdleDitherCanvasFor2dFallback(canvas);
      return;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      resetIdleDitherGlHandles();
      idleDither2dCtx = replaceIdleDitherCanvasFor2dFallback(canvas);
      return;
    }

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    idleDitherGl = gl;
    idleDitherProgram = prog;
    idleDither2dCtx = null;
    idleDitherUniforms = {
      res: gl.getUniformLocation(prog, 'u_res'),
      cssSize: gl.getUniformLocation(prog, 'u_cssSize'),
      dpr: gl.getUniformLocation(prog, 'u_dpr'),
      time: gl.getUniformLocation(prog, 'u_time'),
      intensity: gl.getUniformLocation(prog, 'u_intensity'),
      rangePx: gl.getUniformLocation(prog, 'u_rangePx'),
      isDark: gl.getUniformLocation(prog, 'u_isDark'),
      fade: gl.getUniformLocation(prog, 'u_fade'),
      exitProg: gl.getUniformLocation(prog, 'u_exitProg'),
      moodCalm: gl.getUniformLocation(prog, 'u_moodCalm'),
      cardCenter: gl.getUniformLocation(prog, 'u_cardCenter'),
      cardHalf: gl.getUniformLocation(prog, 'u_cardHalf'),
      cardRadius: gl.getUniformLocation(prog, 'u_cardRadius'),
    };
    canvas.dataset.renderer = 'webgl';
  }

  function ensureIdleDitherCanvas() {
    const body = document.body;
    if (!body) return null;
    let canvas = idleDitherCanvas || document.getElementById(IDLE_DITHER_CANVAS_ID);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = IDLE_DITHER_CANVAS_ID;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.addEventListener?.('webglcontextlost', (e) => {
        try {
          e?.preventDefault?.();
        } catch {}
        resetIdleDitherGlHandles();
        stopIdleDitherLoop();
      });
      canvas.addEventListener?.('webglcontextrestored', () => {
        if (idleDitherCanvas === canvas && idleDitherDesired) {
          initIdleDitherWebGL(canvas);
          ensureIdleDitherLoop();
        }
      });
    }
    if (!canvas.parentElement) {
      body.appendChild(canvas);
    }
    idleDitherCanvas = canvas;
    if (!idleDitherGl && !idleDither2dCtx) {
      initIdleDitherWebGL(canvas);
    }
    return canvas;
  }

  function resizeIdleDitherCanvas() {
    if (!idleDitherCanvas) return;
    const dpr = Math.min(2.0, window.devicePixelRatio || 1);
    const w = Math.max(160, Math.min(2048, Math.round(idleDitherGeom.width * dpr)));
    const h = Math.max(120, Math.min(1200, Math.round(idleDitherGeom.height * dpr)));
    if (idleDitherCanvas.width !== w || idleDitherCanvas.height !== h) {
      idleDitherCanvas.width = w;
      idleDitherCanvas.height = h;
      if (idleDitherGl) {
        idleDitherGl.viewport(0, 0, w, h);
      }
    }
  }

  function renderIdleDitherFrame(timeSec) {
    if (!idleDitherCanvas) return;
    const isLight = isLightTheme();
    const dpr = Math.min(2.0, window.devicePixelRatio || 1);
    const testOverride =
      typeof window !== 'undefined' && (window.__KUROMI_TEST_IDLE_DITHER_STATE__ || window.__KUROMI_TEST_FROSTED_V2_STATE__)
        ? (window.__KUROMI_TEST_IDLE_DITHER_STATE__ || window.__KUROMI_TEST_FROSTED_V2_STATE__)
        : null;
    const effectiveTime =
      testOverride && Number.isFinite(testOverride.timeSec)
        ? Number(testOverride.timeSec)
        : idleDitherExitProg > 0.001
          ? idleDitherFrozenTime
          : timeSec;
    const effectiveExit =
      testOverride && Number.isFinite(testOverride.exitProg)
        ? Math.max(0, Math.min(1, Number(testOverride.exitProg)))
        : idleDitherExitProg;
    const effectiveCalm =
      testOverride && Number.isFinite(testOverride.moodCalm)
        ? Math.max(0, Math.min(1, Number(testOverride.moodCalm)))
        : idleDitherCalm;
    const isExitingVisible = effectiveExit > 0.001 && effectiveExit < 0.999;

    if (idleDitherCanvas.dataset) {
      if (isExitingVisible) {
        if (idleDitherCanvas.dataset.exiting !== '1') {
          idleDitherCanvas.dataset.exiting = '1';
        }
        if (idleDitherCanvas.dataset.cleared) {
          delete idleDitherCanvas.dataset.cleared;
        }
      } else {
        if (idleDitherCanvas.dataset.exiting) {
          delete idleDitherCanvas.dataset.exiting;
        }
        if (!idleDitherDesired && idleDitherFade <= 0.004) {
          if (idleDitherCanvas.dataset.cleared !== '1') {
            idleDitherCanvas.dataset.cleared = '1';
          }
        } else if (idleDitherCanvas.dataset.cleared) {
          delete idleDitherCanvas.dataset.cleared;
        }
      }
    }

    if (idleDitherGl && idleDitherProgram && idleDitherUniforms) {
      const gl = idleDitherGl;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (idleDitherFade <= 0.004 && !isExitingVisible) return;
      gl.useProgram(idleDitherProgram);
      gl.uniform2f(idleDitherUniforms.res, idleDitherCanvas.width, idleDitherCanvas.height);
      gl.uniform2f(idleDitherUniforms.cssSize, idleDitherGeom.width, idleDitherGeom.height);
      gl.uniform1f(idleDitherUniforms.dpr, dpr);
      gl.uniform1f(idleDitherUniforms.time, effectiveTime);
      gl.uniform1f(idleDitherUniforms.intensity, RUNNING_EFFECT_INTENSITY);
      gl.uniform1f(idleDitherUniforms.rangePx, RUNNING_EFFECT_RANGE);
      gl.uniform1f(idleDitherUniforms.isDark, isLight ? 0.0 : 1.0);
      gl.uniform1f(idleDitherUniforms.fade, idleDitherFade);
      gl.uniform1f(idleDitherUniforms.exitProg, effectiveExit);
      gl.uniform1f(idleDitherUniforms.moodCalm, effectiveCalm);
      gl.uniform2f(idleDitherUniforms.cardCenter, idleDitherGeom.cardCx, idleDitherGeom.cardCy);
      gl.uniform2f(idleDitherUniforms.cardHalf, idleDitherGeom.cardHx, idleDitherGeom.cardHy);
      gl.uniform1f(idleDitherUniforms.cardRadius, idleDitherGeom.cardRadius);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    } else if (idleDither2dCtx) {
      const ctx = idleDither2dCtx;
      const w = idleDitherCanvas.width;
      const h = idleDitherCanvas.height;
      ctx.clearRect(0, 0, w, h);
      if (idleDitherFade <= 0.004 && !isExitingVisible) return;
      const sx = w / Math.max(1, idleDitherGeom.width);
      const sy = h / Math.max(1, idleDitherGeom.height);
      if (idleDitherGeom.cardHx > 1 && idleDitherGeom.cardHy > 1 && typeof ctx.roundRect === 'function') {
        ctx.save();
        const rx = (idleDitherGeom.cardCx - idleDitherGeom.cardHx) * sx;
        const ry = (idleDitherGeom.height - (idleDitherGeom.cardCy + idleDitherGeom.cardHy)) * sy;
        const rw = idleDitherGeom.cardHx * 2 * sx;
        const rh = idleDitherGeom.cardHy * 2 * sy;
        const rr = idleDitherGeom.cardRadius * Math.min(sx, sy);
        const fadeOut = isExitingVisible ? Math.max(0, 1 - effectiveExit) : idleDitherFade;
        const a = Math.min(0.92, (isLight ? 0.68 : 0.88) * RUNNING_EFFECT_INTENSITY * fadeOut * (1 - effectiveCalm * 0.42));
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, rr);
        ctx.clip();
        const pitchX = 2.75 * sx;
        const pitchY = 2.75 * sy;
        const dotW = 2.15 * sx;
        const dotH = 2.15 * sy;
        const bands = [
          { x: rx + rw * ((effectiveTime * 0.138) % 1), y: ry, col: isLight ? [3, 115, 220] : [6, 158, 255] },
          { x: rx + rw * (1 - ((effectiveTime * 0.094 + 0.48) % 1)), y: ry + rh, col: isLight ? [158, 40, 230] : [216, 62, 255] },
        ];
        const insetPx = 14 * Math.min(sx, sy);
        for (let gy = ry; gy < ry + rh; gy += pitchY) {
          for (let gx = rx; gx < rx + rw; gx += pitchX) {
            const distEdge = Math.min(gx - rx, rx + rw - gx, gy - ry, ry + rh - gy);
            if (distEdge > insetPx) continue;
            const dNorm = Math.pow(1 - distEdge / insetPx, 1.45);
            const cxCell = Math.floor((gx - rx) / pitchX);
            const cyCell = Math.floor((gy - ry) / pitchY);
            const hCell = Math.abs(Math.sin(cxCell * 127.31 + cyCell * 311.73) * 43758.5453) % 1;
            const near0 = Math.exp(-Math.hypot((gx - bands[0].x) / (rw * 0.20), (gy - bands[0].y) / (rh * 0.65))) * 1.12;
            const near1 = Math.exp(-Math.hypot((gx - bands[1].x) / (rw * 0.16), (gy - bands[1].y) / (rh * 0.65))) * 0.68;
            const en = Math.max(near0, near1) * dNorm * 1.25;
            if (en > 0.045 && en > hCell) {
              const c = near0 >= near1 ? bands[0].col : bands[1].col;
              ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${Math.min(0.96, a * en * 1.45)})`;
              ctx.fillRect(gx, gy, dotW, dotH);
            }
          }
        }
        ctx.restore();
      }
    }
  }

  function isIdleDitherExiting() {
    return (
      IDLE_DITHER_BEAM_ENABLED &&
      ((!idleDitherDesired && idleDitherWasActive) ||
        (idleDitherExitProg > 0.001 && idleDitherExitProg < 1.0))
    );
  }

  function stopIdleDitherLoop() {
    if (idleDitherRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(idleDitherRaf);
    }
    idleDitherRaf = 0;
  }

  function tickIdleDither(now) {
    idleDitherRaf = 0;
    const tier = resolveSleepTier();
    if (tier === 'sleep') return;
    const ts = typeof now === 'number' ? now : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const minFrameMs = tier === 'throttle' ? 83 : (isIdleDitherExiting() ? 20 : 33);
    if (idleDitherLastDrawTs && ts - idleDitherLastDrawTs < minFrameMs) {
      if ((idleDitherDesired || idleDitherFade > 0.005 || isIdleDitherExiting()) && typeof requestAnimationFrame === 'function') {
        idleDitherRaf = requestAnimationFrame(tickIdleDither);
      }
      return;
    }
    idleDitherLastDrawTs = ts;
    if (!idleDitherStartTs) idleDitherStartTs = ts;
    const dt = idleDitherLastTs ? Math.min(0.12, Math.max(0.001, (ts - idleDitherLastTs) / 1000)) : 0.016;
    idleDitherLastTs = ts;

    const target = idleDitherDesired ? 1.0 : 0.0;
    idleDitherFade += (target - idleDitherFade) * Math.min(1, dt * 6.5);
    if (Math.abs(target - idleDitherFade) < 0.004) {
      idleDitherFade = target;
    }

    const elapsedSec = ((ts - idleDitherStartTs) * 0.001) % 3600;
    if (idleDitherDesired) {
      idleDitherWasActive = true;
      idleDitherExitProg = 0;
      idleDitherExitStartTs = 0;
      idleDitherFrozenTime = elapsedSec;
    } else if (idleDitherWasActive) {
      if (idleDitherExitProg <= 0.0001 || !idleDitherExitStartTs) {
        idleDitherFrozenTime = elapsedSec;
        idleDitherExitStartTs = ts;
        idleDitherExitProg = 0.002;
      } else {
        const wallElapsed = ts - idleDitherExitStartTs;
        idleDitherExitProg =
          wallElapsed >= 1350
            ? 1.0
            : Math.min(1.0, idleDitherExitProg + Math.max(0.012, dt / 0.78));
      }
      if (idleDitherExitProg >= 1.0) {
        idleDitherExitProg = 0;
        idleDitherExitStartTs = 0;
        idleDitherWasActive = false;
        idleDitherFade = 0;
      }
    }

    if (ts > idleDitherCalmHoldUntil) {
      idleDitherCalmTarget = Math.max(0, idleDitherCalmTarget - dt * 0.34);
    }
    const calmRate = idleDitherCalmTarget > idleDitherCalm ? 4.2 : 1.8;
    idleDitherCalm += (idleDitherCalmTarget - idleDitherCalm) * Math.min(1, dt * calmRate);
    if (Math.abs(idleDitherCalmTarget - idleDitherCalm) < 0.003) {
      idleDitherCalm = idleDitherCalmTarget;
    }

    renderIdleDitherFrame(elapsedSec);

    if (idleDitherDesired || idleDitherFade > 0.005 || isIdleDitherExiting()) {
      if (typeof requestAnimationFrame === 'function') {
        idleDitherRaf = requestAnimationFrame(tickIdleDither);
      }
    }
  }

  function ensureIdleDitherLoop() {
    if (!IDLE_DITHER_BEAM_ENABLED) {
      stopIdleDitherLoop();
      return;
    }
    if (resolveSleepTier() === 'sleep') {
      stopIdleDitherLoop();
      return;
    }
    if (!idleDitherDesired && idleDitherFade <= 0.005 && !isIdleDitherExiting()) {
      idleDitherFade = 0;
      renderIdleDitherFrame(0);
      stopIdleDitherLoop();
      return;
    }
    if (idleDitherRaf) return;
    if (typeof requestAnimationFrame === 'function') {
      const nowTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (!idleDitherStartTs) idleDitherStartTs = nowTs;
      idleDitherLastTs = nowTs;
      idleDitherRaf = requestAnimationFrame(tickIdleDither);
    } else {
      idleDitherFade = idleDitherDesired ? 1.0 : 0.0;
      renderIdleDitherFrame(0);
    }
  }

  function applyIdleDitherGeometry(body, chatStage, composerCard) {
    if (!body || !composerCard) return false;
    const vh = window.innerHeight || document.documentElement?.clientHeight || 800;
    const vw = window.innerWidth || document.documentElement?.clientWidth || 1200;
    const cardRect = composerCard.getBoundingClientRect?.();
    if (!cardRect || cardRect.width <= 4 || cardRect.height <= 4) return false;
    const cardCss = getComputedStyle(composerCard);
    const padX = 72;
    const padTop = 72;
    const padBot = 64;
    const leftPx = Math.max(0, Math.round(cardRect.left - padX));
    const rightPx = Math.min(vw, Math.round(cardRect.right + padX));
    const topPx = Math.max(0, Math.round(cardRect.top - padTop));
    const bottomEdgePx = Math.min(vh, Math.round(cardRect.bottom + padBot));
    const widthPx = Math.max(160, rightPx - leftPx);
    const heightPx = Math.max(120, bottomEdgePx - topPx);
    const bottomPx = Math.max(0, Math.round(vh - bottomEdgePx));
    const cardHx = cardRect.width * 0.5;
    const cardHy = cardRect.height * 0.5;
    const cardCx = (cardRect.left + cardHx) - leftPx;
    const cardCy = bottomEdgePx - (cardRect.top + cardHy);
    const cardRadius = Math.max(8, Math.min(28, parseFloat(cardCss?.borderTopLeftRadius || cardCss?.borderRadius || '18') || 18));
    idleDitherGeom = { left: leftPx, width: widthPx, bottom: bottomPx, height: heightPx, cardCx, cardCy, cardHx, cardHy, cardRadius };

    const geomKey = `${leftPx}|${widthPx}|${bottomPx}|${heightPx}|${Math.round(cardCx)}|${Math.round(cardCy)}|${Math.round(cardHx)}|${Math.round(cardHy)}`;
    if (geomKey !== lastIdleDitherGeom) {
      lastIdleDitherGeom = geomKey;
      body.style?.setProperty?.('--kuromi-dither-left', `${leftPx}px`);
      body.style?.setProperty?.('--kuromi-dither-width', `${widthPx}px`);
      body.style?.setProperty?.('--kuromi-dither-bottom', `${bottomPx}px`);
      body.style?.setProperty?.('--kuromi-dither-height', `${heightPx}px`);
      try {
        themeObserver?.takeRecords?.();
      } catch {}
    }
    return true;
  }

  function syncIdleDitherGeometryOnly() {
    try {
      const body = document.body;
      if (!body || (!idleDitherDesired && !isIdleDitherExiting()) || !cachedComposerCard || cachedComposerCard.isConnected === false) return false;
      applyIdleDitherGeometry(body, cachedChatStage, cachedComposerCard);
      resizeIdleDitherCanvas();
      return true;
    } catch {
      return false;
    }
  }

  function renderAllOuterCanvasEffects(dt, timeSec) {
    if (RUNNING_EFFECT === 'webgl-flame') {
      renderOuterFlameFrame(timeSec);
    } else if (RUNNING_EFFECT === 'embers') {
      renderOuterEmbers(dt, timeSec);
    } else if (RUNNING_EFFECT === 'voice-glow') {
      renderOuterVoiceFrame(timeSec);
    } else if (IS_FROSTED_RAYS) {
      renderOuterFrostedFrame(timeSec);
    }
  }

  function stopOuterFlameLoop() {
    if (outerFlameRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(outerFlameRaf);
    }
    outerFlameRaf = 0;
  }

  function resolveSleepTier() {
    if (PERFORMANCE_MODE === 'off') return 'active';
    if (typeof document !== 'undefined' && document.hidden) return 'sleep';
    if (isBlurSettled) return PERFORMANCE_MODE === 'eco' ? 'sleep' : 'throttle';
    return 'active';
  }

  function syncInactivePauseStyle(sleeping) {
    try {
      const existing = document.getElementById(INACTIVE_PAUSE_STYLE_ID);
      if (sleeping) {
        if (!existing) {
          const st = document.createElement('style');
          st.id = INACTIVE_PAUSE_STYLE_ID;
          st.textContent = INACTIVE_PAUSE_CSS;
          (document.head || document.documentElement)?.appendChild?.(st);
        }
      } else if (existing) {
        existing.remove?.();
      }
    } catch {}
  }

  function onIdleDitherMoodMouseMove(e) {
    if (!idleDitherDesired || !IDLE_DITHER_BEAM_ENABLED) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const x = typeof e?.clientX === 'number' ? e.clientX : 0;
    const y = typeof e?.clientY === 'number' ? e.clientY : 0;
    if (!moodLastTs) {
      moodLastX = x;
      moodLastY = y;
      moodLastDx = 0;
      moodLastTs = now;
      return;
    }
    const dtMs = now - moodLastTs;
    if (dtMs < 18) return;
    if (dtMs > 420) {
      moodReversalScore *= 0.35;
      moodLastDx = 0;
    }
    const dx = x - moodLastX;
    const dy = y - moodLastY;
    const dist = Math.hypot(dx, dy);
    const speed = dist / Math.max(1, dtMs);
    if (Math.abs(dx) >= 16 && speed > 0.52) {
      if (moodLastDx !== 0 && Math.sign(dx) !== Math.sign(moodLastDx)) {
        moodReversalScore = Math.min(9.5, moodReversalScore + 1.15);
      } else {
        moodReversalScore = Math.max(0, moodReversalScore - 0.18);
      }
      moodLastDx = dx;
    } else {
      moodReversalScore = Math.max(0, moodReversalScore - dtMs * 0.0022);
    }
    if (moodReversalScore >= 4.0) {
      idleDitherCalmTarget = Math.min(0.68, Math.max(idleDitherCalmTarget, 0.24 + (moodReversalScore - 4.0) * 0.14));
      idleDitherCalmHoldUntil = now + 2400;
    }
    moodLastX = x;
    moodLastY = y;
    moodLastTs = now;
  }

  function syncWindowActivityState() {
    const tier = resolveSleepTier();
    const body = document.body;
    if (tier === 'sleep') {
      syncInactivePauseStyle(true);
      body?.setAttribute?.('data-kuromi-window-inactive', '1');
      stopOuterFlameLoop();
      stopIdleDitherLoop();
      stopComposerSnowLoop();
      stopBackdropLoop();
      if (outerFlameCanvas) outerFlameCanvas.style.visibility = 'hidden';
      if (outerParticleCanvas) outerParticleCanvas.style.visibility = 'hidden';
      if (outerVoiceCanvas) outerVoiceCanvas.style.visibility = 'hidden';
      if (outerFrostedCanvas) outerFrostedCanvas.style.visibility = 'hidden';
      if (idleDitherCanvas) idleDitherCanvas.style.visibility = 'hidden';
      if (composerSnowCanvas) composerSnowCanvas.style.visibility = 'hidden';
    } else {
      syncInactivePauseStyle(false);
      body?.removeAttribute?.('data-kuromi-window-inactive');
      if (outerFlameCanvas) outerFlameCanvas.style.visibility = '';
      if (outerParticleCanvas) outerParticleCanvas.style.visibility = '';
      if (outerVoiceCanvas) outerVoiceCanvas.style.visibility = '';
      if (outerFrostedCanvas) outerFrostedCanvas.style.visibility = '';
      if (idleDitherCanvas) idleDitherCanvas.style.visibility = '';
      if (composerSnowCanvas) composerSnowCanvas.style.visibility = '';
      if (pendingDomSyncOnWake) {
        pendingDomSyncOnWake = false;
        scheduleKuromiDomEnhance();
      }
      if (outerFlameDesired || outerFlameFade > 0.005) {
        ensureOuterFlameLoop();
      }
      if (idleDitherDesired || idleDitherFade > 0.005 || isIdleDitherExiting()) {
        ensureIdleDitherLoop();
      }
      if (composerSnowDesired) {
        ensureComposerSnowLoop();
      }
      if (CANVAS_BACKDROP !== 'off') {
        ensureBackdropLoop();
      }
    }
  }

  function tickOuterFlame(now) {
    outerFlameRaf = 0;
    const tier = resolveSleepTier();
    if (tier === 'sleep') return;
    const ts = typeof now === 'number' ? now : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const minFrameMs = tier === 'throttle' ? 83 : 33;
    const needsCanvasLoop =
      RUNNING_EFFECT === 'webgl-flame' ||
      RUNNING_EFFECT === 'embers' ||
      RUNNING_EFFECT === 'voice-glow' ||
      IS_FROSTED_RAYS;
    if (outerFlameLastDrawTs && ts - outerFlameLastDrawTs < minFrameMs) {
      if (needsCanvasLoop && (outerFlameDesired || outerFlameFade > 0.005) && typeof requestAnimationFrame === 'function') {
        outerFlameRaf = requestAnimationFrame(tickOuterFlame);
      }
      return;
    }
    outerFlameLastDrawTs = ts;
    if (!outerFlameStartTs) outerFlameStartTs = ts;
    const dt = outerFlameLastTs ? Math.min(0.12, Math.max(0.001, (ts - outerFlameLastTs) / 1000)) : 0.016;
    outerFlameLastTs = ts;

    const target = outerFlameDesired ? 1.0 : 0.0;
    outerFlameFade += (target - outerFlameFade) * Math.min(1, dt * 6.5);
    if (Math.abs(target - outerFlameFade) < 0.004) {
      outerFlameFade = target;
    }

    const elapsedSec = ((ts - outerFlameStartTs) * 0.001) % 3600;
    renderAllOuterCanvasEffects(dt, elapsedSec);

    if (needsCanvasLoop && (outerFlameDesired || outerFlameFade > 0.005)) {
      if (typeof requestAnimationFrame === 'function') {
        outerFlameRaf = requestAnimationFrame(tickOuterFlame);
      }
    }
  }

  function ensureOuterFlameLoop() {
    const needsCanvasLoop =
      RUNNING_EFFECT === 'webgl-flame' ||
      RUNNING_EFFECT === 'embers' ||
      RUNNING_EFFECT === 'voice-glow' ||
      IS_FROSTED_RAYS;
    if (!needsCanvasLoop) {
      stopOuterFlameLoop();
      return;
    }
    if (resolveSleepTier() === 'sleep') {
      stopOuterFlameLoop();
      return;
    }
    if (!outerFlameDesired && outerFlameFade <= 0.005) {
      outerFlameFade = 0;
      renderAllOuterCanvasEffects(0.016, 0);
      stopOuterFlameLoop();
      return;
    }
    if (outerFlameRaf) return;
    if (typeof requestAnimationFrame === 'function') {
      const nowTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (!outerFlameStartTs) outerFlameStartTs = nowTs;
      outerFlameLastTs = nowTs;
      outerFlameRaf = requestAnimationFrame(tickOuterFlame);
    } else {
      outerFlameFade = outerFlameDesired ? 1.0 : 0.0;
      renderAllOuterCanvasEffects(0.016, 0);
    }
  }

  function onWindowBlur() {
    isWindowBlurred = true;
    if (PERFORMANCE_MODE === 'off') return;
    if (blurSleepTimer) clearTimeout(blurSleepTimer);
    const delay = PERFORMANCE_MODE === 'eco' ? 1200 : 1500;
    blurSleepTimer = setTimeout(() => {
      blurSleepTimer = 0;
      if (isWindowBlurred) {
        isBlurSettled = true;
        syncWindowActivityState();
      }
    }, delay);
  }

  function onWindowFocus() {
    if (blurSleepTimer) {
      clearTimeout(blurSleepTimer);
      blurSleepTimer = 0;
    }
    isWindowBlurred = false;
    isBlurSettled = false;
    syncWindowActivityState();
  }

  function onOuterFlameVisibilityChange() {
    syncWindowActivityState();
  }

  function onPerformanceModeChange(ev) {
    const nextMode = ev?.detail?.performanceMode ?? window.__KUROMI_PERFORMANCE_MODE__;
    if (!VALID_PERF_MODES.has(nextMode)) return;
    PERFORMANCE_MODE = nextMode;
    if (PERFORMANCE_MODE === 'off') {
      if (blurSleepTimer) {
        clearTimeout(blurSleepTimer);
        blurSleepTimer = 0;
      }
      isBlurSettled = false;
    } else if (isWindowBlurred) {
      isBlurSettled = true;
    }
    syncWindowActivityState();
  }

  function applyOuterFlameGeometry(body, chatStage, composerCard) {
    if (!body || !composerCard) return false;
    const vh = window.innerHeight || document.documentElement?.clientHeight || 800;
    const vw = window.innerWidth || document.documentElement?.clientWidth || 1200;
    const stageRect = chatStage && chatStage.isConnected !== false ? chatStage.getBoundingClientRect?.() : null;
    const cardRect = composerCard.getBoundingClientRect?.();
    const cardCss = getComputedStyle(composerCard);
    const useStageX = Boolean(stageRect && stageRect.width >= (cardRect?.width || 0));
    const leftPx = Math.max(0, Math.round(useStageX ? stageRect.left : 0));
    const rawWidth = useStageX ? stageRect.width : vw;
    const widthPx = Math.max(240, Math.round(Math.min(vw - leftPx, rawWidth)));
    let visibleBottom = vh;
    if (stageRect && stageRect.bottom >= (cardRect?.bottom || 0) - 24 && stageRect.bottom <= vh + 2) {
      visibleBottom = stageRect.bottom;
    } else if (cardRect && cardRect.bottom > 0) {
      visibleBottom = Math.min(vh, cardRect.bottom + 16);
    }
    const bottomPx = Math.max(0, Math.round(vh - visibleBottom));
    const isFrostedRays = IS_FROSTED_RAYS;
    const cardTopFromBottom = cardRect && cardRect.top >= 0 ? Math.max(110, Math.round(visibleBottom - cardRect.top)) : 120;
    const desiredHeight = isFrostedRays
      ? Math.round(cardTopFromBottom + Math.max(54, Math.min(110, Math.round(RUNNING_EFFECT_RANGE * 0.36))))
      : Math.round(RUNNING_EFFECT_RANGE * 1.48);
    const maxStageHeight = isFrostedRays
      ? Math.max(200, Math.round(vh * 0.36))
      : Math.max(340, Math.round(vh * 0.62));
    const heightPx = Math.round(Math.min(maxStageHeight, Math.max(isFrostedRays ? 176 : 220, desiredHeight)));
    const cardHx = Math.max(0, (cardRect?.width || 0) * 0.5);
    const cardHy = Math.max(0, (cardRect?.height || 0) * 0.5);
    const cardCx = cardHx > 0 ? (cardRect.left + cardHx) - leftPx : widthPx * 0.5;
    const cardCy = cardHy > 0 ? visibleBottom - (cardRect.top + cardHy) : 70;
    const cardRadius = Math.max(8, Math.min(28, parseFloat(cardCss?.borderTopLeftRadius || cardCss?.borderRadius || '18') || 18));
    const cardLeftPx = Math.round(cardRect?.left ?? (leftPx + widthPx * 0.1));
    const cardTopPx = Math.round(cardRect?.top ?? (vh - 140));
    const cardWidthPx = Math.round(cardRect?.width || 720);
    const cardHeightPx = Math.round(cardRect?.height || 100);
    outerFlameGeom = { left: leftPx, width: widthPx, bottom: bottomPx, height: heightPx, cardCx, cardCy, cardHx, cardHy, cardRadius };

    const geomKey = `${leftPx}|${widthPx}|${bottomPx}|${heightPx}|${Math.round(cardCx)}|${Math.round(cardCy)}|${Math.round(cardHx)}|${Math.round(cardHy)}|${RUNNING_EFFECT_INTENSITY}|${RUNNING_EFFECT_RANGE}`;
    if (geomKey !== lastOuterFlameGeom) {
      lastOuterFlameGeom = geomKey;
      body.style?.setProperty?.('--kuromi-flame-left', `${leftPx}px`);
      body.style?.setProperty?.('--kuromi-flame-width', `${widthPx}px`);
      body.style?.setProperty?.('--kuromi-flame-bottom', `${bottomPx}px`);
      body.style?.setProperty?.('--kuromi-flame-height', `${heightPx}px`);
      body.style?.setProperty?.('--kuromi-effect-intensity', String(RUNNING_EFFECT_INTENSITY));
      body.style?.setProperty?.('--kuromi-effect-range', `${RUNNING_EFFECT_RANGE}px`);
      body.style?.setProperty?.('--kuromi-card-left', `${cardLeftPx}px`);
      body.style?.setProperty?.('--kuromi-card-top', `${cardTopPx}px`);
      body.style?.setProperty?.('--kuromi-card-width', `${cardWidthPx}px`);
      body.style?.setProperty?.('--kuromi-card-height', `${cardHeightPx}px`);
      body.style?.setProperty?.('--kuromi-card-radius', `${cardRadius}px`);
      // 排空本次仅写入特效坐标变量产生的 DOM 属性突变，防止自激唤醒 themeObserver
      try {
        themeObserver?.takeRecords?.();
      } catch {}
    }
    return true;
  }

  function syncOuterFlameGeometryOnly() {
    try {
      const body = document.body;
      if (!body || !outerFlameDesired || !cachedComposerCard || cachedComposerCard.isConnected === false) return false;
      applyOuterFlameGeometry(body, cachedChatStage, cachedComposerCard);
      if (RUNNING_EFFECT === 'webgl-flame') {
        resizeOuterFlameCanvas();
      } else if (RUNNING_EFFECT === 'embers') {
        resizeOuterParticleCanvas();
      } else if (RUNNING_EFFECT === 'voice-glow') {
        resizeOuterVoiceCanvas();
      } else if (IS_FROSTED_RAYS) {
        resizeOuterFrostedCanvas();
      }
      return true;
    } catch {
      return false;
    }
  }

  function parseOuterRingSpread(boxShadow) {
    if (!boxShadow || boxShadow === 'none') return 0;
    let maxSpread = 0;
    const layers = String(boxShadow).split(/,(?![^(]*\))/);
    for (const layer of layers) {
      if (/\binset\b/i.test(layer)) continue;
      const pxMatches = layer.match(/-?\d+(?:\.\d+)?px|-?\d+(?:\.\d+)?(?=\s|$)/g);
      if (!pxMatches || pxMatches.length < 4) continue;
      const offsetX = parseFloat(pxMatches[0]);
      const offsetY = parseFloat(pxMatches[1]);
      const blur = parseFloat(pxMatches[2]);
      const spread = parseFloat(pxMatches[3]);
      if (
        Number.isFinite(offsetX) &&
        Number.isFinite(offsetY) &&
        Number.isFinite(blur) &&
        Number.isFinite(spread) &&
        Math.abs(offsetX) <= 1 &&
        Math.abs(offsetY) <= 1 &&
        blur <= 0.5 &&
        spread > 0
      ) {
        if (spread > maxSpread) maxSpread = spread;
      }
    }
    return Math.max(0, Math.min(10, maxSpread));
  }

  function applyComposerSnowGeometry(body, chatStage, composerCard) {
    if (!body || !composerCard) return false;
    const vh = window.innerHeight || document.documentElement?.clientHeight || 800;
    const vw = window.innerWidth || document.documentElement?.clientWidth || 1200;
    const stageRect = chatStage && chatStage.isConnected !== false ? chatStage.getBoundingClientRect?.() : null;
    const cardRect = composerCard.getBoundingClientRect?.();
    if (!cardRect || cardRect.width < 120 || cardRect.height < 24) return false;

    const cardCss = getComputedStyle(composerCard);
    const cardRadius = Math.max(8, Math.min(28, parseFloat(cardCss?.borderTopLeftRadius || cardCss?.borderRadius || '14') || 14));

    const outerBox = composerCard.closest?.('.surface-composer') || composerCard;
    const outerRect = (outerBox !== composerCard ? outerBox.getBoundingClientRect?.() : null) || cardRect;
    const outerCss = outerBox !== composerCard ? getComputedStyle(outerBox) : cardCss;
    const outerSpread = parseOuterRingSpread(outerCss?.boxShadow);
    const outerLeft = outerRect.left - outerSpread;
    const outerTop = outerRect.top - outerSpread;
    const outerRight = outerRect.right + outerSpread;
    const outerWidth = outerRect.width + outerSpread * 2;
    const outerBaseRadius = parseFloat(outerCss?.borderTopLeftRadius || outerCss?.borderRadius || String(cardRadius)) || cardRadius;
    const outerRadius = Math.max(8, Math.min(28, outerBaseRadius + outerSpread));

    const capInset = Math.max(4, Math.round(outerRadius * 0.42));
    const capLeft = Math.round(outerLeft + capInset);
    const capTop = Math.round(outerTop - 19);
    const capWidth = Math.max(80, Math.round(outerWidth - capInset * 2));

    let quotaStartU = -1;
    let quotaEndU = -1;
    const quotaHost = document.querySelector('#ag-composer-quota-bar, .wm-composer-quota-host');
    if (quotaHost) {
      const barEl = quotaHost.shadowRoot?.querySelector?.('.wm-cqb-bar') || quotaHost;
      const barRect = barEl.getBoundingClientRect?.();
      if (
        barRect &&
        barRect.width > 40 &&
        barRect.height > 8 &&
        barRect.bottom >= outerTop - 10 &&
        barRect.bottom <= outerTop + 8
      ) {
        quotaStartU = Math.max(0, Math.min(1, (barRect.left - capLeft - 8) / capWidth));
        quotaEndU = Math.max(0, Math.min(1, (barRect.right - capLeft + 10) / capWidth));
      }
    }

    const minLeft = stageRect && stageRect.width >= outerWidth ? Math.max(0, Math.round(stageRect.left)) : 0;
    const maxRight = stageRect && stageRect.width >= outerWidth ? Math.min(vw, Math.round(stageRect.right)) : vw;
    const canvasLeft = Math.max(minLeft, Math.round(outerLeft - 36));
    const canvasRight = Math.min(maxRight, Math.round(outerRight + 36));
    const canvasWidth = Math.max(220, canvasRight - canvasLeft);
    const canvasTop = Math.max(0, Math.round(outerTop - 190));
    const canvasHeight = Math.max(80, Math.min(vh - canvasTop, Math.round(outerTop - canvasTop + 2)));

    composerSnowGeom = {
      left: canvasLeft,
      top: canvasTop,
      width: canvasWidth,
      height: canvasHeight,
      capLeft,
      capTop,
      capWidth,
      capRadius: outerRadius,
      quotaStartU,
      quotaEndU,
    };

    const geomKey = `${capLeft}|${capTop}|${capWidth}|${outerRadius}|${quotaStartU.toFixed(2)}|${quotaEndU.toFixed(2)}|${canvasLeft}|${canvasTop}|${canvasWidth}|${canvasHeight}`;
    if (geomKey !== lastComposerSnowGeom) {
      lastComposerSnowGeom = geomKey;
      lastDrawnSnowCapKey = '';
      body.style?.setProperty?.('--kuromi-snow-cap-left', `${capLeft}px`);
      body.style?.setProperty?.('--kuromi-snow-cap-top', `${capTop}px`);
      body.style?.setProperty?.('--kuromi-snow-cap-width', `${capWidth}px`);
      body.style?.setProperty?.('--kuromi-snow-cap-radius', `${outerRadius}px`);
      body.style?.setProperty?.('--kuromi-snow-canvas-left', `${canvasLeft}px`);
      body.style?.setProperty?.('--kuromi-snow-canvas-top', `${canvasTop}px`);
      body.style?.setProperty?.('--kuromi-snow-canvas-width', `${canvasWidth}px`);
      body.style?.setProperty?.('--kuromi-snow-canvas-height', `${canvasHeight}px`);
      try {
        themeObserver?.takeRecords?.();
      } catch {}
    }
    return true;
  }

  function syncComposerSnowGeometryOnly() {
    try {
      const body = document.body;
      if (!body || !composerSnowDesired || !cachedComposerCard || cachedComposerCard.isConnected === false) return false;
      applyComposerSnowGeometry(body, cachedChatStage, cachedComposerCard);
      resizeComposerSnowCanvas();
      lastDrawnSnowCapKey = '';
      renderComposerSnowcap(composerSnowLevel, composerSnowGeom.capWidth, isLightTheme(), composerSnowMelting);
      return true;
    } catch {
      return false;
    }
  }

  function syncKuromiSpecialNodes() {
    try {
      const body = document.body;
      if (!body) return;
      if (CANVAS_BACKDROP !== 'off') {
        ensureBackdropLoop();
      }

      // --- A. 精准识别设置弹窗 / 全屏设置界面（左侧设置栏 + 右侧内容区，与主页 .agy-inset-shell 互不干扰） ---
      let settingsRoot = null;
      let settingsNav = null;
      let settingsMain = null;
      const modalRoot = document.querySelector('.settings-modal-container');
      if (modalRoot) {
        const splitRoot = modalRoot.querySelector('[data-split-root="true"]');
        if (splitRoot && splitRoot.children.length >= 2) {
          settingsRoot = modalRoot;
          settingsNav = splitRoot.children[0];
          settingsMain = splitRoot.children[1];
        }
      }
      if (!settingsRoot) {
        // 仅在 2.39.0 原生设置侧栏存在时绑定设置容器，避免在普通聊天页全量扫描所有 div 引发强制回流
        const explicitSidebar = document.querySelector('[data-testid="settings-sidebar"]');
        if (explicitSidebar && !explicitSidebar.closest?.('.agy-inset-shell [role="navigation"]')) {
          const parent = explicitSidebar.parentElement;
          if (parent && parent !== body && parent !== document.documentElement) {
            for (const sib of parent.children) {
              if (sib === explicitSidebar) continue;
              const sr = sib.getBoundingClientRect?.();
              if (sr && sr.width >= 320 && sr.height >= 320) {
                settingsRoot = parent;
                settingsNav = explicitSidebar;
                settingsMain = sib;
                break;
              }
            }
          }
        }
      }

      for (const old of document.querySelectorAll('[data-kuromi-settings-root="1"]')) {
        if (old !== settingsRoot) old.removeAttribute('data-kuromi-settings-root');
      }
      for (const old of document.querySelectorAll('[data-kuromi-settings-nav="1"]')) {
        if (old !== settingsNav) old.removeAttribute('data-kuromi-settings-nav');
      }
      for (const old of document.querySelectorAll('[data-kuromi-settings-main="1"]')) {
        if (old !== settingsMain) old.removeAttribute('data-kuromi-settings-main');
      }
      for (const old of document.querySelectorAll('[data-kuromi-settings-ancestor="1"]')) {
        old.removeAttribute('data-kuromi-settings-ancestor');
      }
      for (const old of document.querySelectorAll('[data-kuromi-settings-nav-active]')) {
        old.removeAttribute('data-kuromi-settings-nav-active');
      }
      for (const old of document.querySelectorAll('[data-kuromi-selected-card]')) {
        old.removeAttribute('data-kuromi-selected-card');
      }
      if (settingsRoot && settingsNav && settingsMain) {
        if (!settingsRoot.classList.contains('settings-modal-container')) {
          let anc = settingsRoot.parentElement;
          while (anc && anc !== body && anc !== document.documentElement) {
            anc.setAttribute('data-kuromi-settings-ancestor', '1');
            anc = anc.parentElement;
          }
        }
        if (settingsRoot.getAttribute('data-kuromi-settings-root') !== '1') {
          settingsRoot.setAttribute('data-kuromi-settings-root', '1');
        }
        if (settingsNav.getAttribute('data-kuromi-settings-nav') !== '1') {
          settingsNav.setAttribute('data-kuromi-settings-nav', '1');
        }
        if (settingsMain.getAttribute('data-kuromi-settings-main') !== '1') {
          settingsMain.setAttribute('data-kuromi-settings-main', '1');
        }
      }

      const nextHiddenAppearance = new Set();
      const appearanceNavScope = settingsNav || document;
      let appearNavBtn = appearanceNavScope.querySelector('[data-testid="settings-nav-item-Appearance"]');
      if (!appearNavBtn && settingsNav) {
        for (const item of settingsNav.querySelectorAll('button, a, [role="tab"]')) {
          if (item.closest?.('#agy-kuromi-suite-stage')) continue;
          const navText = String(item.textContent || '').replace(/\s+/g, ' ').trim();
          if (/^(?:外观|Appearance)$/i.test(navText)) {
            appearNavBtn = item;
            break;
          }
        }
      }
      if (appearNavBtn && !appearNavBtn.closest?.('#agy-kuromi-suite-stage')) {
        const isAppearActive =
          appearNavBtn.classList?.contains('bg-sidebar-secondary') ||
          appearNavBtn.getAttribute('aria-selected') === 'true' ||
          appearNavBtn.getAttribute('aria-current') === 'page' ||
          appearNavBtn.getAttribute('data-active') === 'true' ||
          appearNavBtn.getAttribute('data-selected') === 'true';
        if (isAppearActive) {
          let generalNavBtn = appearanceNavScope.querySelector('[data-testid="settings-nav-item-General"]');
          if (!generalNavBtn && settingsNav) {
            for (const item of settingsNav.querySelectorAll('button, a, [role="tab"]')) {
              if (item === appearNavBtn || item.closest?.('#agy-kuromi-suite-stage')) continue;
              const navText = String(item.textContent || '').replace(/\s+/g, ' ').trim();
              if (/^(?:通用|General)$/i.test(navText)) {
                generalNavBtn = item;
                break;
              }
            }
          }
          if (generalNavBtn && typeof generalNavBtn.click === 'function') {
            generalNavBtn.click();
          }
        }
        nextHiddenAppearance.add(appearNavBtn);
        const navParent = appearNavBtn.parentElement;
        if (navParent && navParent !== settingsNav && navParent !== body && navParent.children?.length === 1) {
          nextHiddenAppearance.add(navParent);
        }
      }

      const appearanceScope = settingsMain || document;
      for (const h2 of appearanceScope.querySelectorAll('h2')) {
        if (h2.closest?.('#agy-kuromi-suite-stage')) continue;
        const h2Text = String(h2.textContent || '').replace(/\s+/g, ' ').trim();
        if (h2Text !== '外观' && !/^Appearance$/i.test(h2Text)) continue;
        let sec = h2;
        while (
          sec.parentElement &&
          sec.parentElement !== appearanceScope &&
          sec.parentElement !== body &&
          sec.parentElement.querySelectorAll('h2').length === 1
        ) {
          sec = sec.parentElement;
        }
        const secText = String(sec.textContent || '');
        if (
          /(对话步骤细节|深色主题|浅色主题|对比度|对话区宽度|屏幕阅读器|\bDark Theme\b|\bLight Theme\b|\bContrast\b|\bConversation Layout\b|\bScreen reader\b)/i.test(
            secText
          )
        ) {
          nextHiddenAppearance.add(sec);
        }
      }

      for (const h3 of appearanceScope.querySelectorAll('h3')) {
        const headingText = String(h3.textContent || '').trim();
        if (h3.closest('#agy-kuromi-suite-stage')) continue;
        const card = h3.closest('div.space-y-2');
        if (!card || card === settingsMain) continue;
        const cardText = String(card.textContent || '');
        const isAppearanceThemeCard =
          (headingText === '外观' || /^Appearance$/i.test(headingText)) &&
          /(主题|\bTheme\b)/i.test(cardText) &&
          /(对比度|\bContrast\b|字体|\bFont\b|字号|\bFont Size\b)/i.test(cardText);
        const isPresetColorCard =
          (headingText === '深色主题' || headingText === '浅色主题' || /^(?:Dark|Light)\s+Theme$/i.test(headingText)) &&
          /(预设|\bPreset\b|背景色|\bBackground\b|强调色|\bAccent\b)/i.test(cardText);
        const isConversationDetailCard =
          (headingText === '对话' || /^(?:Conversation|Thread)$/i.test(headingText)) &&
          /(对话步骤细节|step\s+detail|Verbose)/i.test(cardText);
        const isConversationLayoutCard =
          (headingText === '对话布局' || /^Conversation\s+Layout$/i.test(headingText)) &&
          /(对话区宽度|\bwidth\b)/i.test(cardText);
        const isAccessibilityCard =
          (headingText === '辅助功能' || /^Accessibility$/i.test(headingText)) &&
          /(屏幕阅读器|Screen\s+reader)/i.test(cardText);
        if (
          isAppearanceThemeCard ||
          isPresetColorCard ||
          isConversationDetailCard ||
          isConversationLayoutCard ||
          isAccessibilityCard
        ) {
          nextHiddenAppearance.add(card);
        }
      }

      for (const el of nextHiddenAppearance) {
        if (el.getAttribute('data-kuromi-hidden-appearance') !== '1') {
          el.setAttribute('data-kuromi-hidden-appearance', '1');
        }
      }
      for (const old of document.querySelectorAll('[data-kuromi-hidden-appearance="1"]')) {
        if (!nextHiddenAppearance.has(old)) {
          old.removeAttribute('data-kuromi-hidden-appearance');
        }
      }

      const isUsageMenuItem = (el) => {
        if (!el || el.closest?.('[data-kes-root="1"]')) return false;
        if (el.querySelector?.('[data-testid="model-selector-effort-group"], [data-testid="model-selector-orchestrator"]')) {
          return false;
        }
        const tid = el.getAttribute?.('data-testid') || '';
        if (tid === 'model-selector-plan-footer' || tid === 'model-selector-view-usage') return true;
        if (el.closest?.('[data-testid="model-selector-plan-footer"], [data-testid="model-selector-view-usage"]')) {
          return true;
        }
        if (el.querySelector?.('[data-testid="model-selector-plan-name"]')) return true;
        const txt = String(el.textContent || '').replace(/\s+/g, ' ').trim();
        return /^(?:view\s+usage|查看用量|view\s+plans|查看方案|查看套餐)$/i.test(txt);
      };
      const isSeparatorNode = (el) =>
        Boolean(
          el &&
            el.nodeType === 1 &&
            (el.tagName === 'HR' ||
              el.getAttribute?.('role') === 'separator' ||
              (el.classList?.contains('h-px') && el.classList?.contains('bg-border')))
        );
      const isPureUsageWrapper = (container, hiddenSet) => {
        if (!container || container.nodeType !== 1) return false;
        if (
          container.querySelector?.(
            '[data-kes-root="1"], [data-testid="model-selector-effort-group"], [data-testid="model-selector-orchestrator"], [data-testid="model-selector-api-key-note"], [data-testid="model-selector-manage-api-key"]'
          )
        ) {
          return false;
        }
        const kids = container.childNodes;
        if (!kids || kids.length === 0) return true;
        for (let i = 0; i < kids.length; i += 1) {
          const ch = kids[i];
          if (ch.nodeType === 3) {
            if (String(ch.nodeValue || '').trim()) return false;
            continue;
          }
          if (ch.nodeType !== 1) continue;
          if (hiddenSet.has(ch) || isUsageMenuItem(ch) || isSeparatorNode(ch)) continue;
          if (!isPureUsageWrapper(ch, hiddenSet)) return false;
        }
        return true;
      };
      const getSiblingNeighbors = (el) => {
        if (!el) return { prev: null, next: null };
        if ('previousElementSibling' in el || 'nextElementSibling' in el) {
          return { prev: el.previousElementSibling || null, next: el.nextElementSibling || null };
        }
        const kids = el.parentElement?.children;
        if (!Array.isArray(kids)) return { prev: null, next: null };
        const idx = kids.indexOf(el);
        return {
          prev: idx > 0 ? kids[idx - 1] : null,
          next: idx >= 0 && idx + 1 < kids.length ? kids[idx + 1] : null,
        };
      };
      const hasNoVisibleNativeAfter = (el, hiddenSet) => {
        let cur = getSiblingNeighbors(el).next;
        while (cur) {
          const isExtra =
            Boolean(hiddenSet?.has(cur)) ||
            cur.getAttribute?.('data-kes-root') === '1' ||
            cur.getAttribute?.('data-kes-hidden-usage') === '1' ||
            cur.getAttribute?.('data-kuromi-hidden-usage') === '1';
          if (!isExtra) return false;
          cur = getSiblingNeighbors(cur).next;
        }
        return true;
      };
      const nextHiddenUsage = new Set();
      for (const panel of document.querySelectorAll('[data-testid="model-selector-panel"]')) {
        const directCandidates = [];
        for (const item of panel.querySelectorAll('[role="menuitem"], button, a, [data-testid="model-selector-plan-footer"], [data-testid="model-selector-view-usage"]')) {
          if (!isUsageMenuItem(item)) continue;
          nextHiddenUsage.add(item);
          let cur = item;
          let parent = cur.parentElement;
          while (parent && parent !== panel) {
            if (isPureUsageWrapper(parent, nextHiddenUsage)) {
              nextHiddenUsage.add(parent);
              cur = parent;
              parent = cur.parentElement;
            } else {
              break;
            }
          }
          if (cur.parentElement === panel) {
            directCandidates.push(cur);
          } else {
            const { prev } = getSiblingNeighbors(cur);
            if (isSeparatorNode(prev) && hasNoVisibleNativeAfter(cur, nextHiddenUsage)) {
              nextHiddenUsage.add(prev);
            }
          }
        }
        for (const directChild of directCandidates) {
          const { prev } = getSiblingNeighbors(directChild);
          if (hasNoVisibleNativeAfter(directChild, nextHiddenUsage) && isSeparatorNode(prev)) {
            nextHiddenUsage.add(prev);
          }
        }
      }
      for (const el of nextHiddenUsage) {
        if (el.getAttribute('data-kuromi-hidden-usage') !== '1') {
          el.setAttribute('data-kuromi-hidden-usage', '1');
        }
      }
      for (const old of document.querySelectorAll('[data-kuromi-hidden-usage="1"]')) {
        if (!nextHiddenUsage.has(old)) {
          old.removeAttribute('data-kuromi-hidden-usage');
        }
      }

      const href = String(window.location?.href || '').toLowerCase();
      const headerText = String(
        document.querySelector('[data-main-content-header]')?.textContent || ''
      );
      const isSettings =
        Boolean(settingsRoot) ||
        href.includes('/settings') ||
        /\bsettings\b|设置|自定义配置/i.test(headerText) ||
        Boolean(document.querySelector('[data-main-content-body] [data-testid*="settings" i]'));
      if (isSettings) {
        if (body.getAttribute('data-kuromi-settings-view') !== '1') {
          body.setAttribute('data-kuromi-settings-view', '1');
        }
      } else if (body.hasAttribute('data-kuromi-settings-view')) {
        body.removeAttribute('data-kuromi-settings-view');
      }

      const mainBody = document.querySelector('[data-main-content-body]') || body;
      const buttons = mainBody.querySelectorAll('button');
      for (const btn of buttons) {
        const tid = String(btn.getAttribute('data-testid') || '').toLowerCase();
        const aria = String(btn.getAttribute('aria-label') || btn.getAttribute('title') || '').toLowerCase();
        const isStopOrCancel =
          tid.includes('stop') ||
          tid.includes('cancel') ||
          tid.includes('voice') ||
          tid.includes('mic') ||
          aria.includes('stop') ||
          aria.includes('cancel') ||
          aria.includes('停止') ||
          aria.includes('取消') ||
          aria.includes('voice') ||
          aria.includes('语音');

        let isSend = false;
        if (!isStopOrCancel) {
          if (
            tid.includes('send') ||
            tid.includes('submit') ||
            aria.includes('send') ||
            aria.includes('submit') ||
            aria.includes('发送') ||
            aria.includes('提交')
          ) {
            isSend = true;
          } else if (btn.getAttribute('data-kuromi-send-btn') === '1') {
            // 已经标记过的圆形按钮，只要没变成停止键且仍带 SVG 就保持标记
            const rect = btn.getBoundingClientRect?.();
            if (rect && rect.width >= 24 && rect.width <= 46 && Math.abs(rect.width - rect.height) <= 4 && btn.querySelector('svg')) {
              isSend = true;
            }
          } else {
            const cls = String(btn.className || '');
            if (cls.includes('rounded-full') && btn.querySelector('svg') && !(btn.textContent && btn.textContent.trim())) {
              const rect = btn.getBoundingClientRect?.();
              if (rect && rect.width >= 24 && rect.width <= 46 && Math.abs(rect.width - rect.height) <= 4) {
                const bg = getComputedStyle(btn).backgroundColor || '';
                const m = bg.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
                if (m) {
                  const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
                  if (b > r + 35 && b > g + 15) {
                    isSend = true;
                  }
                }
              }
            }
          }
        }
        if (isSend) {
          if (btn.getAttribute('data-kuromi-send-btn') !== '1') {
            btn.setAttribute('data-kuromi-send-btn', '1');
          }
        } else if (btn.hasAttribute('data-kuromi-send-btn')) {
          btn.removeAttribute('data-kuromi-send-btn');
        }
      }

      // --- B. 识别底部对话输入卡片 (Composer) 及「对话中」火焰动效状态 ---
      let composerCard = null;
      let composerDock = null;
      const editorSelectors = [
        '[data-lexical-editor="true"]',
        '.ProseMirror[contenteditable="true"]',
        '[contenteditable="true"][role="textbox"]',
        '[contenteditable="true"]',
        'textarea',
      ];
      const seenEditors = new Set();
      const candidateEditors = [];
      for (const sel of editorSelectors) {
        let list = [];
        try {
          list = mainBody.querySelectorAll(sel) || [];
        } catch {
          list = [];
        }
        for (const ed of list) {
          if (!ed || seenEditors.has(ed)) continue;
          seenEditors.add(ed);
          if (
            ed.closest?.(
              '#ag-usage-monitor-capsule, #ag-usage-monitor-portal, #agy-kuromi-suite-stage, [data-kuromi-settings-root="1"], .settings-modal-container, .quick-input-widget, .suggest-widget, .find-widget, .monaco-dialog-box'
            )
          ) {
            continue;
          }
          const cs = getComputedStyle(ed);
          if (!cs || cs.display === 'none' || cs.visibility === 'hidden') continue;
          const rect = ed.getBoundingClientRect?.();
          if (!rect || rect.width < 100 || rect.height < 12 || rect.height > 520) continue;
          let score = Math.min(1200, rect.width) + Math.max(0, rect.bottom) * 0.25;
          if (ed.closest?.('[data-testid="conversation-view"][data-cascade-id]:not([hidden])')) {
            score += 2000;
          }
          if (document.activeElement && (ed === document.activeElement || ed.contains?.(document.activeElement))) {
            score += 1000;
          }
          candidateEditors.push({ ed, score });
        }
      }
      candidateEditors.sort((a, b) => b.score - a.score);
      const activeEditor = candidateEditors[0]?.ed || null;

      if (activeEditor) {
        let cur = activeEditor.parentElement;
        for (let depth = 0; depth < 10 && cur && cur !== mainBody && cur !== body && cur !== document.documentElement; depth += 1) {
          const cr = cur.getBoundingClientRect?.();
          if (cr && cr.height > 460) break;
          if (cr && cr.width >= 220 && cr.height >= 48) {
            const btnCount = cur.querySelectorAll?.('button, [role="button"]')?.length || 0;
            if (btnCount >= 2) {
              const cs = getComputedStyle(cur);
              const radius = parseFloat(cs?.borderTopLeftRadius || cs?.borderRadius || '0') || 0;
              const borderW = parseFloat(cs?.borderTopWidth || '0') || 0;
              const cls = String(cur.className || '').toLowerCase();
              if (
                radius >= 8 ||
                borderW > 0 ||
                String(cur.tagName || '').toLowerCase() === 'form' ||
                cls.includes('composer')
              ) {
                composerCard = cur;
                break;
              }
            }
          }
          cur = cur.parentElement;
        }
        if (composerCard) {
          const cardRect = composerCard.getBoundingClientRect?.();
          const cardHeight = cardRect?.height || 0;
          const cardWidth = cardRect?.width || 0;
          const maxDockHeight = Math.max(cardHeight + 180, 320);
          let bestDockWidth = cardWidth - 1;
          let dockAnc = composerCard.parentElement;
          for (let d = 0; d < 5 && dockAnc && dockAnc !== mainBody && dockAnc !== body && dockAnc !== document.documentElement; d += 1) {
            const dr = dockAnc.getBoundingClientRect?.();
            if (
              dr &&
              dr.width >= cardWidth &&
              dr.height > 0 &&
              dr.height <= maxDockHeight
            ) {
              if (dr.width >= bestDockWidth) {
                bestDockWidth = dr.width;
                composerDock = dockAnc;
              }
            } else {
              break;
            }
            dockAnc = dockAnc.parentElement;
          }
        }
      }

      let isCurrentChatRunning = body.getAttribute('data-kuromi-chat-live') === 'running';
      if (!isCurrentChatRunning) {
        const selectedRow = document.querySelector(
          '.agy-sidebar-row[data-selected="true"], [data-testid^="conversation-row-"][data-selected="true"]'
        );
        if (
          selectedRow &&
          (selectedRow.getAttribute('data-kuromi-live') === 'running' ||
            Boolean(selectedRow.querySelector?.('[data-testid="status-loading-spinner"]')))
        ) {
          isCurrentChatRunning = true;
        }
      }
      if (!isCurrentChatRunning && composerCard) {
        const cardRect = composerCard.getBoundingClientRect?.();
        const isRedColor = (rgbStr) => {
          const m = String(rgbStr || '').match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/i);
          if (!m) return false;
          const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
          return r > 170 && r > g + 60 && r > b + 60 && g <= b + 20;
        };
        const cardBtns = composerCard.querySelectorAll('button, [role="button"]');
        for (const btn of cardBtns) {
          if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
          const bcs = getComputedStyle(btn);
          if (!bcs || bcs.display === 'none' || bcs.visibility === 'hidden') continue;
          const br = btn.getBoundingClientRect?.();
          if (!br || br.width <= 0 || br.height <= 0) continue;
          const tid = String(btn.getAttribute('data-testid') || '').trim();
          const aria = String(btn.getAttribute('aria-label') || btn.getAttribute('title') || '').trim();
          const txt = String(btn.textContent || '').trim();
          const meta = `${tid} ${aria} ${txt}`.trim();
          if (meta && /voice|mic|microphone|dictat|语音|麦克风|close|dismiss|关闭/i.test(meta)) continue;
          if (
            /stop|cancel|abort|停止|取消/i.test(`${tid} ${aria}`) ||
            /^(?:stop|cancel|abort|停止|取消)$/i.test(txt)
          ) {
            isCurrentChatRunning = true;
            break;
          }
          if (
            btn.getAttribute('data-kuromi-send-btn') === '1' ||
            (meta && /send|submit|发送|提交/i.test(meta))
          ) {
            continue;
          }
          if (
            cardRect &&
            br.left >= cardRect.left + cardRect.width * 0.45 &&
            br.width >= 20 &&
            br.width <= 46 &&
            Math.abs(br.width - br.height) <= 6
          ) {
            let redDetected = isRedColor(bcs.backgroundColor) || isRedColor(bcs.color);
            if (!redDetected) {
              const shape = btn.querySelector?.('svg rect, svg path, svg circle');
              if (shape) {
                const scs = getComputedStyle(shape);
                redDetected = isRedColor(scs?.fill) || isRedColor(scs?.stroke) || isRedColor(scs?.color);
              }
            }
            if (redDetected) {
              isCurrentChatRunning = true;
              break;
            }
          }
        }
      }

      const syncBoolAttr = (el, attr, active) => {
        if (!el) return;
        if (active) {
          if (el.getAttribute(attr) !== '1') el.setAttribute(attr, '1');
        } else if (el.hasAttribute(attr)) {
          el.removeAttribute(attr);
        }
      };

      for (const old of document.querySelectorAll('[data-kuromi-composer="1"]')) {
        if (old !== composerCard) {
          old.removeAttribute('data-kuromi-composer');
          old.removeAttribute('data-kuromi-composer-running');
        }
      }
      for (const old of document.querySelectorAll('[data-kuromi-composer-dock="1"]')) {
        if (old !== composerDock) {
          old.removeAttribute('data-kuromi-composer-dock');
          old.removeAttribute('data-kuromi-composer-dock-running');
        }
      }
      syncBoolAttr(composerCard, 'data-kuromi-composer', Boolean(composerCard));
      syncBoolAttr(composerCard, 'data-kuromi-composer-running', Boolean(composerCard && isCurrentChatRunning && INNER_FLAME_ENABLED));
      syncBoolAttr(composerDock, 'data-kuromi-composer-dock', Boolean(composerDock));
      syncBoolAttr(composerDock, 'data-kuromi-composer-dock-running', Boolean(composerDock && isCurrentChatRunning && INNER_FLAME_ENABLED));
      const chatStage = composerCard
        ? (mainBody && mainBody !== body && mainBody.getAttribute?.('data-has-browser-hole') !== 'true'
            ? mainBody
            : composerCard.closest?.('[data-testid="conversation-view"][data-cascade-id]:not([hidden])') || composerDock)
        : null;
      cachedChatStage = chatStage || null;
      cachedComposerCard = composerCard || null;
      const inChatCanvasContext = Boolean(
        composerCard &&
          !settingsRoot &&
          body.getAttribute('data-agy-kuromi-suite-active') !== 'true'
      );
      const outerFlameActive = Boolean(
        inChatCanvasContext && isCurrentChatRunning && RUNNING_EFFECT !== 'off'
      );
      if (outerFlameActive) {
        applyOuterFlameGeometry(body, chatStage, composerCard);
      }
      outerFlameDesired = outerFlameActive;
      syncBoolAttr(body, 'data-kuromi-outer-flame', outerFlameActive);
      if (outerFlameActive) {
        body.setAttribute('data-kuromi-outer-effect', RUNNING_EFFECT);
        if (RUNNING_EFFECT === 'webgl-flame') {
          ensureOuterFlameCanvas();
          resizeOuterFlameCanvas();
        } else if (RUNNING_EFFECT === 'embers') {
          ensureOuterParticleCanvas();
          resizeOuterParticleCanvas();
        } else if (RUNNING_EFFECT === 'apple-glow') {
          ensureAppleRimOverlay();
        } else if (RUNNING_EFFECT === 'voice-glow') {
          ensureOuterVoiceCanvas();
          resizeOuterVoiceCanvas();
          ensureVoiceRingOverlay();
        } else if (IS_FROSTED_RAYS) {
          ensureOuterFrostedCanvas();
          resizeOuterFrostedCanvas();
        }
        ensureOuterFlameLoop();
      } else {
        body.removeAttribute('data-kuromi-outer-effect');
        if (outerFlameCanvas || outerParticleCanvas || outerVoiceCanvas || outerFrostedCanvas) {
          ensureOuterFlameLoop();
        }
      }
      // Standalone Idle Dither Border Beam: active while idle -> shatters into embers when chat starts
      const idleDitherActive = Boolean(
        IDLE_DITHER_BEAM_ENABLED && inChatCanvasContext && !isCurrentChatRunning
      );
      if (!IDLE_DITHER_BEAM_ENABLED || !inChatCanvasContext) {
        idleDitherWasActive = false;
        idleDitherExitProg = 0;
        idleDitherExitStartTs = 0;
        idleDitherFade = 0;
        if (idleDitherCanvas?.dataset) {
          delete idleDitherCanvas.dataset.exiting;
          idleDitherCanvas.dataset.cleared = '1';
        }
      }
      idleDitherDesired = idleDitherActive;
      const shouldStartIdleDitherShatter = Boolean(
        IDLE_DITHER_BEAM_ENABLED && !idleDitherActive && inChatCanvasContext && isCurrentChatRunning && isIdleDitherExiting()
      );
      if (shouldStartIdleDitherShatter && idleDitherCanvas?.dataset) {
        delete idleDitherCanvas.dataset.cleared;
        idleDitherCanvas.dataset.exiting = '1';
      }
      if (idleDitherActive || shouldStartIdleDitherShatter) {
        applyIdleDitherGeometry(body, chatStage, composerCard);
      }
      syncBoolAttr(body, 'data-kuromi-idle-dither', idleDitherActive);
      if (idleDitherActive) {
        ensureIdleDitherCanvas();
        resizeIdleDitherCanvas();
        if (idleDitherCanvas?.dataset?.cleared) {
          delete idleDitherCanvas.dataset.cleared;
        }
        ensureIdleDitherLoop();
      } else if (idleDitherCanvas) {
        ensureIdleDitherLoop();
      }
      const composerSnowActive = Boolean(
        COMPOSER_SNOW_ENABLED &&
          composerCard &&
          !settingsRoot &&
          body.getAttribute('data-agy-kuromi-suite-active') !== 'true'
      );
      composerSnowMelting = Boolean(isCurrentChatRunning);
      composerSnowDesired = composerSnowActive;
      syncBoolAttr(body, 'data-kuromi-composer-snow', composerSnowActive);
      document.getElementById(COMPOSER_FROST_ID)?.remove?.();
      if (composerSnowActive) {
        applyComposerSnowGeometry(body, chatStage, composerCard);
        ensureComposerSnowcap();
        const snowLight = isLightTheme();
        const capKey = `${Math.round(composerSnowLevel * 100)}:${Math.round(composerSnowGeom.capWidth)}:${snowLight ? 1 : 0}:${composerSnowMelting ? 1 : 0}`;
        if (capKey !== lastDrawnSnowCapKey) {
          lastDrawnSnowCapKey = capKey;
          renderComposerSnowcap(
            composerSnowLevel,
            composerSnowGeom.capWidth,
            snowLight,
            composerSnowMelting
          );
        }
        ensureComposerSnowCanvas();
        resizeComposerSnowCanvas();
        ensureComposerSnowLoop();
      } else {
        stopComposerSnowLoop();
      }
      if (typeof ResizeObserver !== 'undefined') {
        if (chatStage && chatStage !== stageResizeTarget) {
          try {
            stageResizeObserver?.disconnect();
          } catch {}
          stageResizeObserver = new ResizeObserver(() => {
            scheduleKuromiResizeSync();
          });
          stageResizeObserver.observe(chatStage);
          stageResizeTarget = chatStage;
        } else if (!chatStage && stageResizeTarget) {
          try {
            stageResizeObserver?.disconnect();
          } catch {}
          stageResizeObserver = null;
          stageResizeTarget = null;
        }
        if (composerCard && composerCard !== composerResizeTarget) {
          try {
            composerResizeObserver?.disconnect();
          } catch {}
          composerResizeObserver = new ResizeObserver(() => {
            scheduleKuromiResizeSync();
          });
          composerResizeObserver.observe(composerCard);
          composerResizeTarget = composerCard;
        } else if (!composerCard && composerResizeTarget) {
          try {
            composerResizeObserver?.disconnect();
          } catch {}
          composerResizeObserver = null;
          composerResizeTarget = null;
        }
      }
      syncTopRightHeaderChrome();
      syncTitleBarOverlay(false);
      syncClaudeGlidePill();
    } catch {}
  }

  function isOpaqueBackgroundColor(bgStr) {
    const s = String(bgStr || '').trim().toLowerCase();
    if (!s || s === 'transparent') return false;
    const m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/);
    if (!m) return false;
    const alpha = m[4] === undefined ? 1 : Number(m[4]);
    return Number.isFinite(alpha) && alpha > 0.02;
  }

  function hasVisibleBorderEdge(widthStr, colorStr) {
    const w = parseFloat(widthStr || '0');
    if (!Number.isFinite(w) || w <= 0) return false;
    return isOpaqueBackgroundColor(colorStr);
  }

  function hasVisibleLabelText(rootEl) {
    if (!rootEl) return false;
    try {
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (!String(node.nodeValue || '').trim()) continue;
        const parent = node.parentElement;
        if (!parent) return true;
        if (parent.closest?.('svg, title, desc, .sr-only, [aria-hidden="true"]')) continue;
        const pcs = getComputedStyle(parent);
        if (pcs.display === 'none' || pcs.visibility === 'hidden' || Number(pcs.opacity) === 0) continue;
        if (pcs.clip === 'rect(0px, 0px, 0px, 0px)' || pcs.clipPath === 'inset(50%)') continue;
        return true;
      }
      return false;
    } catch {
      return String(rootEl.textContent || '').trim().length > 0;
    }
  }

  function syncTopRightHeaderChrome() {
    try {
      const barInfo = resolveTopRightTitleBarInfo();
      const headerEl = barInfo.el;
      const nextChromeWrappers = new Set();
      const nextChromeButtons = new Set();

      if (headerEl && barInfo.kind === 'content-header') {
        const vw = window.innerWidth || document.documentElement?.clientWidth || 1200;
        const hr = headerEl.getBoundingClientRect?.();
        const headerBg = getComputedStyle(headerEl).backgroundColor || '';
        if (hr && hr.height >= 24 && hr.height <= 64) {
          // 显式兼容 Antigravity 2.39+ 自绘窗口按钮占位块、legacy 菜单栏占位及右侧渐变遮罩
          const reserves = document.querySelectorAll(
            '[data-testid="window-controls-reserve"], [data-testid="legacy-window-controls-reserve"], [data-testid="right-cluster-fade"]'
          );
          for (const reserve of reserves) {
            nextChromeWrappers.add(reserve);
            const cluster = reserve.parentElement;
            if (cluster && cluster !== document.body && cluster !== document.documentElement) {
              const cr = cluster.getBoundingClientRect?.();
              if (cr && cr.top <= hr.bottom + 2 && cr.height <= hr.height + 8 && cr.width <= 360) {
                nextChromeWrappers.add(cluster);
                for (const sib of cluster.children || []) {
                  if (!sib || sib === reserve) continue;
                  if (sib.tagName === 'BUTTON' || sib.getAttribute?.('role') === 'button') continue;
                  if (hasVisibleLabelText(sib)) continue;
                  const sr = sib.getBoundingClientRect?.();
                  if (sr && sr.height <= hr.height + 4 && sr.width <= 320) {
                    nextChromeWrappers.add(sib);
                  }
                }
              }
            }
          }

          const btns = document.querySelectorAll('button, [role="button"]');
          for (const btn of btns) {
            if (
              !btn ||
              btn.closest?.(
                '#ag-usage-monitor-capsule, #ag-usage-monitor-topbar-actions, #ag-usage-monitor-topbar-armor, #ag-usage-monitor-portal, #agy-kuromi-suite-stage, [data-window-controls], [data-testid="custom-window-controls"]'
              )
            ) {
              continue;
            }
            if (btn.getAttribute?.('data-testid') === 'new-conversation-button') continue;
            if (hasVisibleLabelText(btn)) continue;
            const br = btn.getBoundingClientRect?.();
            if (
              !br ||
              br.width < 16 ||
              br.width > 48 ||
              br.height < 16 ||
              br.height > 44 ||
              br.top < hr.top - 2 ||
              br.bottom > hr.bottom + 2 ||
              br.right < vw - 320
            ) {
              continue;
            }
            const btnAlreadyTagged = btn.getAttribute?.('data-kuromi-header-chrome-btn') === '1';
            const btnCs = btnAlreadyTagged ? null : getComputedStyle(btn);
            if (
              btnAlreadyTagged ||
              (btnCs &&
                !hasVisibleBorderEdge(btnCs.borderTopWidth, btnCs.borderTopColor) &&
                !hasVisibleBorderEdge(btnCs.borderLeftWidth, btnCs.borderLeftColor) &&
                isOpaqueBackgroundColor(btnCs.backgroundColor) &&
                btnCs.backgroundColor !== headerBg)
            ) {
              nextChromeButtons.add(btn);
            }
            let anc = btn.parentElement;
            for (let depth = 0; depth < 4 && anc && anc !== headerEl && anc !== document.body; depth++) {
              if (
                anc.matches?.(
                  '[data-main-content-header], [data-side-panel-strip], .agy-sheet, .agy-inset-shell, .agy-shell, [role="navigation"]'
                )
              ) {
                break;
              }
              const ar = anc.getBoundingClientRect?.();
              if (!ar || ar.height > hr.height + 2 || ar.width > 340) break;
              if (hasVisibleLabelText(anc)) break;
              const alreadyTagged = anc.getAttribute?.('data-kuromi-header-chrome') === '1';
              const acs = alreadyTagged ? null : getComputedStyle(anc);
              if (
                alreadyTagged ||
                (acs &&
                  !hasVisibleBorderEdge(acs.borderTopWidth, acs.borderTopColor) &&
                  !hasVisibleBorderEdge(acs.borderLeftWidth, acs.borderLeftColor) &&
                  isOpaqueBackgroundColor(acs.backgroundColor) &&
                  acs.backgroundColor !== headerBg)
              ) {
                nextChromeWrappers.add(anc);
              }
              anc = anc.parentElement;
            }
          }
        }
      }

      for (const el of nextChromeWrappers) {
        if (el.getAttribute('data-kuromi-header-chrome') !== '1') {
          el.setAttribute('data-kuromi-header-chrome', '1');
        }
      }
      for (const old of document.querySelectorAll('[data-kuromi-header-chrome="1"]')) {
        if (!nextChromeWrappers.has(old)) {
          old.removeAttribute('data-kuromi-header-chrome');
        }
      }
      for (const btn of nextChromeButtons) {
        if (btn.getAttribute('data-kuromi-header-chrome-btn') !== '1') {
          btn.setAttribute('data-kuromi-header-chrome-btn', '1');
        }
      }
      for (const old of document.querySelectorAll('[data-kuromi-header-chrome-btn="1"]')) {
        if (!nextChromeButtons.has(old)) {
          old.removeAttribute('data-kuromi-header-chrome-btn');
        }
      }
    } catch {}
  }

  function clearClaudeGlidePill(resetRow = false) {
    if (claudeGlideTimer) {
      clearTimeout(claudeGlideTimer);
      claudeGlideTimer = 0;
    }
    try {
      claudeGlideAnim?.cancel?.();
    } catch {}
    claudeGlideAnim = null;
    if (claudeGlidePillEl) {
      claudeGlidePillEl.style.opacity = '0';
      claudeGlidePillEl.style.display = 'none';
    }
    if (resetRow) {
      lastClaudeSelectedRow = null;
      lastClaudeSelectedRect = null;
    }
  }

  function syncClaudeGlidePill() {
    if (THEME_PRESET !== 'claude') {
      clearClaudeGlidePill(true);
      return;
    }
    const body = document.body;
    if (!body || body.getAttribute('data-agy-kuromi-suite-active') === 'true') {
      clearClaudeGlidePill(true);
      return;
    }
    const row = document.querySelector('[role="navigation"] .agy-sidebar-row[data-selected="true"]');
    if (!row || !row.isConnected) {
      clearClaudeGlidePill(false);
      return;
    }
    const rect = row.getBoundingClientRect?.();
    if (!rect || rect.width <= 20 || rect.height <= 12) return;
    const prevRow = lastClaudeSelectedRow;
    const prevRect = lastClaudeSelectedRect;
    lastClaudeSelectedRow = row;
    lastClaudeSelectedRect = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
    if (!prevRow || prevRow === row || !prevRect) return;
    const dy = rect.top - prevRect.top;
    if (!Number.isFinite(dy) || Math.abs(dy) <= 4 || Math.abs(dy) >= 900) return;

    let pill = claudeGlidePillEl || document.getElementById(CLAUDE_GLIDE_PILL_ID);
    if (!pill) {
      pill = document.createElement('div');
      pill.id = CLAUDE_GLIDE_PILL_ID;
      pill.setAttribute('aria-hidden', 'true');
      const bar = document.createElement('span');
      bar.className = 'claude-glide-accent-bar';
      pill.appendChild(bar);
    }
    if (!pill.parentElement) {
      body.appendChild(pill);
    }
    claudeGlidePillEl = pill;
    clearClaudeGlidePill(false);

    const light = isLightTheme();
    pill.style.display = 'block';
    pill.style.left = `${Math.round(prevRect.left)}px`;
    pill.style.top = `${Math.round(prevRect.top)}px`;
    pill.style.width = `${Math.round(prevRect.width)}px`;
    pill.style.height = `${Math.round(prevRect.height)}px`;
    pill.style.background = light ? 'rgba(194, 89, 52, 0.08)' : 'rgba(217, 119, 87, 0.11)';
    pill.style.border = light
      ? '1px solid rgba(194, 89, 52, 0.22)'
      : '1px solid rgba(217, 119, 87, 0.24)';
    pill.style.opacity = '0.92';

    const dx = Math.round(rect.left - prevRect.left);
    const dTop = Math.round(rect.top - prevRect.top);
    if (typeof pill.animate === 'function') {
      claudeGlideAnim = pill.animate(
        [
          { transform: 'translate3d(0px, 0px, 0px)', opacity: 0.92 },
          { transform: `translate3d(${dx}px, ${dTop}px, 0px)`, opacity: 0.85, offset: 0.78 },
          { transform: `translate3d(${dx}px, ${dTop}px, 0px)`, opacity: 0 },
        ],
        {
          duration: 240,
          easing: 'cubic-bezier(0.22, 1.08, 0.36, 1)',
          fill: 'forwards',
        }
      );
      claudeGlideAnim.onfinish = () => {
        if (claudeGlidePillEl) {
          claudeGlidePillEl.style.display = 'none';
          claudeGlidePillEl.style.opacity = '0';
        }
        claudeGlideAnim = null;
      };
    } else {
      claudeGlideTimer = setTimeout(() => {
        claudeGlideTimer = 0;
        clearClaudeGlidePill(false);
      }, 240);
    }
  }

  function scheduleKuromiDomEnhance() {
    const tier = resolveSleepTier();
    if (tier === 'sleep') {
      pendingDomSyncOnWake = true;
      return;
    }
    if (domEnhanceRaf) return;
    const delay = tier === 'throttle' ? 300 : 60;
    domEnhanceRaf = setTimeout(() => {
      domEnhanceRaf = 0;
      syncKuromiSpecialNodes();
    }, delay);
  }

  function scheduleKuromiResizeSync() {
    const tier = resolveSleepTier();
    if (tier === 'sleep') {
      pendingDomSyncOnWake = true;
      return;
    }
    if (resizeSyncRaf) return;
    const flush = () => {
      resizeSyncRaf = 0;
      resizeSyncIsRaf = false;
      syncTitleBarOverlay(false);
      if (composerSnowDesired) {
        syncComposerSnowGeometryOnly();
      }
      if (idleDitherDesired || isIdleDitherExiting()) {
        syncIdleDitherGeometryOnly();
      }
      if (outerFlameDesired) {
        if (!syncOuterFlameGeometryOnly()) {
          scheduleKuromiDomEnhance();
        }
        return;
      }
      // 空闲拖拽窗口时，只要缓存输入框仍在 DOM 中就无需重扫全页节点
      if (!cachedComposerCard || cachedComposerCard.isConnected === false) {
        scheduleKuromiDomEnhance();
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      resizeSyncIsRaf = true;
      resizeSyncRaf = requestAnimationFrame(flush);
    } else {
      resizeSyncIsRaf = false;
      resizeSyncRaf = setTimeout(flush, 16);
    }
  }

  function buildIdleDitherStyles() {
    return `
      #agy-kuromi-idle-dither-canvas {
        position: fixed !important;
        left: var(--kuromi-dither-left, 0px) !important;
        width: var(--kuromi-dither-width, 0px) !important;
        bottom: var(--kuromi-dither-bottom, 0px) !important;
        height: var(--kuromi-dither-height, 0px) !important;
        border-radius: 0 !important;
        pointer-events: none !important;
        z-index: 16 !important;
        opacity: 0 !important;
        display: block !important;
        transition: opacity 320ms ease !important;
      }
      body[data-kuromi-idle-dither="1"] #agy-kuromi-idle-dither-canvas {
        opacity: 1 !important;
      }
      body #agy-kuromi-idle-dither-canvas[data-exiting="1"] {
        opacity: 1 !important;
        transition: none !important;
      }
      body #agy-kuromi-idle-dither-canvas[data-cleared="1"] {
        opacity: 0 !important;
        visibility: hidden !important;
        transition: none !important;
      }
      body.theme-dark #agy-kuromi-idle-dither-canvas,
      body.dark #agy-kuromi-idle-dither-canvas {
        mix-blend-mode: screen !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-idle-dither-canvas {
        mix-blend-mode: normal !important;
      }
      body.theme-dark[data-kuromi-idle-dither="1"] [data-kuromi-composer="1"],
      body.dark[data-kuromi-idle-dither="1"] [data-kuromi-composer="1"],
      body.theme-dark[data-kuromi-idle-dither="1"] [data-main-content-body] [data-kuromi-composer="1"],
      body.dark[data-kuromi-idle-dither="1"] [data-main-content-body] [data-kuromi-composer="1"] {
        border-color: rgba(255, 255, 255, 0.055) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-idle-dither="1"] [data-kuromi-composer="1"],
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-idle-dither="1"] [data-main-content-body] [data-kuromi-composer="1"] {
        border-color: rgba(15, 23, 42, 0.065) !important;
      }
    `;
  }

  function buildComposerSnowStyles() {
    return `
      #agy-kuromi-composer-snowcap {
        position: fixed !important;
        left: var(--kuromi-snow-cap-left, 0px) !important;
        top: var(--kuromi-snow-cap-top, 0px) !important;
        width: var(--kuromi-snow-cap-width, 0px) !important;
        height: ${COMPOSER_SNOWCAP_HEIGHT}px !important;
        pointer-events: none !important;
        z-index: 17 !important;
        opacity: 0;
        overflow: visible !important;
        transition: opacity 360ms ease !important;
      }
      #agy-kuromi-composer-snowcap .kuromi-snowcap-canvas {
        display: block !important;
        width: 100% !important;
        height: 100% !important;
        pointer-events: none !important;
        filter: drop-shadow(0 1px 2px rgba(10, 18, 36, 0.38)) drop-shadow(0 0 3px rgba(219, 234, 254, 0.24));
      }
      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-composer-snowcap .kuromi-snowcap-canvas {
        filter: drop-shadow(0 1px 3px rgba(71, 108, 158, 0.34)) drop-shadow(0 0 1px rgba(100, 138, 184, 0.46));
      }
      body[data-kuromi-composer-snow="1"] #agy-kuromi-composer-snowcap {
        opacity: 1 !important;
      }
      #agy-kuromi-composer-snow-canvas {
        position: fixed !important;
        left: var(--kuromi-snow-canvas-left, 0px) !important;
        top: var(--kuromi-snow-canvas-top, 0px) !important;
        width: var(--kuromi-snow-canvas-width, 0px) !important;
        height: var(--kuromi-snow-canvas-height, 0px) !important;
        border-radius: 0 !important;
        pointer-events: none !important;
        z-index: 18 !important;
        opacity: 0;
        display: block !important;
        transition: opacity 360ms ease !important;
      }
      body[data-kuromi-composer-snow="1"] #agy-kuromi-composer-snow-canvas {
        opacity: 1 !important;
      }
    `;
  }

  function buildKuromiStyles() {
    return `
      /* === Kuromi + Frosted Glass Theme === */
      [data-kuromi-hidden-appearance="1"],
      [data-kuromi-hidden-usage="1"],
      [data-testid="model-selector-plan-footer"],
      [data-testid="model-selector-view-usage"] {
        display: none !important;
      }
      /* 1. 浅色非打洞模式下打通外层透明通道，供底层 Windows Acrylic 亚克力毛玻璃透出 */
      html:has(body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"])),
      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]),
      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]) #root,
      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]) .agy-shell:not([data-has-browser-hole="true"]),
      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) {
        background-color: transparent !important;
        background-image: none !important;
      }

      /* 2. 浅色模式：保留库洛米柔雾薰衣草亚克力壳层，统一低刺眼高对比交互语义令牌 */
      body.theme-light:not(.dark):not(.theme-dark) {
        --kuromi-topbar:
          radial-gradient(ellipse 42% 88px at 20% 0%, rgba(244, 114, 182, 0.22) 0%, rgba(234, 217, 250, 0) 100%),
          radial-gradient(ellipse 34% 88px at 48% 0%, rgba(168, 85, 247, 0.14) 0%, rgba(234, 217, 250, 0) 100%),
          linear-gradient(90deg, #ead9fa 0%, #ead9fa 100%);
        --kuromi-sidebar-glass:
          linear-gradient(180deg, rgba(243, 232, 255, 0.55) 0%, rgba(252, 245, 255, 0.42) 60%, rgba(253, 242, 248, 0.48) 100%);
        --shell: rgba(245, 239, 252, 0.72) !important;
        --shell-canvas: rgba(245, 239, 252, 0.72) !important;
        --onyx-frame: rgba(245, 239, 252, 0.72) !important;
        --sidebar: #f3effa !important;
        --color-sidebar: #f3effa !important;
        --sidebar-muted: rgba(98, 70, 168, 0.08) !important;
        --color-sidebar-muted: rgba(98, 70, 168, 0.08) !important;
        --sidebar-secondary: #ece5f9 !important;
        --color-sidebar-secondary: #ece5f9 !important;
        --onyx-selected: #ece5f9 !important;
        --primary: #6246a8 !important;
        --color-primary: #6246a8 !important;
        --primary-foreground: #ffffff !important;
        --color-primary-foreground: #ffffff !important;
        --secondary: #efebf7 !important;
        --color-secondary: #efebf7 !important;
        --secondary-foreground: #261f36 !important;
        --color-secondary-foreground: #261f36 !important;
        --ring: rgba(98, 70, 168, 0.34) !important;
      }

      /* 3. 顶部菜单栏：库洛米粉紫渐变（右侧与最小化/最大化/关闭按钮完全同色无缝融合） */
      body.theme-light:not(.dark):not(.theme-dark) [data-testid="title-menu-bar"]:not([data-has-browser-hole="true"]) {
        background-color: #ead9fa !important;
        background-image: var(--kuromi-topbar) !important;
        border-bottom: 1px solid rgba(168, 85, 247, 0.14) !important;
      }

      /* 4. 左侧任务栏：通透库洛米毛玻璃（叠 Windows Acrylic 亚克力真实透底） */
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"]:not([data-has-browser-hole="true"]) {
        --sidebar: transparent !important;
        background-color: rgba(249, 244, 255, 0.68) !important;
        background-image: var(--kuromi-sidebar-glass) !important;
        backdrop-filter: blur(20px) saturate(1.3) !important;
        -webkit-backdrop-filter: blur(20px) saturate(1.3) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"] .bg-sidebar,
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id],
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"] [data-testid="pinned-section-header"],
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"] [data-testid="project-header"] {
        background-color: transparent !important;
        background-image: none !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id="main-section-header"] {
        background-color: rgba(250, 245, 255, 0.24) !important;
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
      }

      /* 5. 分割线与右侧工作区外框：淡紫磨砂玻璃层 */
      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) [data-split-sash="true"] {
        background-color: rgba(168, 85, 247, 0.10) !important;
        background-image: none !important;
      }

      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) .agy-sheet[data-sheet-inset]:not([data-has-browser-hole="true"]) {
        background-color: rgba(246, 240, 253, 0.72) !important;
        background-image: none !important;
        backdrop-filter: blur(16px) !important;
        -webkit-backdrop-filter: blur(16px) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell .agy-sheet[data-sheet-inset] [data-main-content-header]:not([data-has-browser-hole="true"]),
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell .agy-sheet[data-sheet-inset] [data-side-panel-strip]:not([data-has-browser-hole="true"]) {
        --shell: transparent !important;
        --shell-canvas: transparent !important;
        --onyx-frame: transparent !important;
        --sidebar: transparent !important;
        --color-sidebar: transparent !important;
        background-color: rgba(246, 240, 253, 0.78) !important;
        background-image: none !important;
        backdrop-filter: blur(14px) !important;
        -webkit-backdrop-filter: blur(14px) !important;
      }
      [data-testid="window-controls-reserve"],
      [data-testid="legacy-window-controls-reserve"],
      [data-testid="right-cluster-fade"],
      .agy-inset-shell > .absolute.right-0:has([data-testid="window-controls-reserve"]),
      .agy-inset-shell > .absolute.right-0:has([data-testid="window-controls-reserve"]) > :not(button):not([role="button"]),
      .agy-inset-shell > .absolute.right-0:has([data-testid="toggle-aux-sidebar"]) > :not(button):not([role="button"]),
      [data-kuromi-header-chrome="1"],
      [data-kuromi-header-chrome-btn="1"]:not(:hover):not(:active):not([aria-pressed="true"]):not([aria-expanded="true"]),
      [data-main-content-header] :is(.bg-shell, .bg-sidebar, [class*="bg-[var(--shell"], [class*="bg-[var(--onyx-frame"], [class*="bg-[var(--sidebar"]),
      [data-side-panel-strip] :is(.bg-shell, .bg-sidebar, [class*="bg-[var(--shell"], [class*="bg-[var(--onyx-frame"], [class*="bg-[var(--sidebar"]) {
        background-color: transparent !important;
        background-image: none !important;
        box-shadow: none !important;
      }

      /* 6. 右侧主对话卡片与辅助面板：磨砂玻璃白 + 柔和圆角 + 库洛米紫粉描边与柔光阴影 */
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell {
        --card-edge: rgba(147, 51, 234, 0.14);
        --card-radius: 18px;
        --sash-line: rgba(147, 51, 234, 0.12);
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sheet[data-sheet-inset] [data-main-content-body]:not([data-has-browser-hole="true"]),
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [data-side-panel-body]:not([data-has-browser-hole="true"]) {
        background-color: rgba(255, 255, 255, 0.84) !important;
        backdrop-filter: blur(18px) saturate(1.15) !important;
        -webkit-backdrop-filter: blur(18px) saturate(1.15) !important;
        border: 1px solid rgba(168, 85, 247, 0.14) !important;
        border-radius: 18px !important;
        box-shadow: 0 4px 20px -4px rgba(126, 34, 206, 0.08), 0 1px 4px rgba(236, 72, 153, 0.05) !important;
        box-sizing: border-box !important;
      }

      /* 消除浅色毛玻璃主卡片底部原生纯白 #FFFFFF 48px 渐隐遮罩导致的水平色差线，改由透明遮罩羽化文字 */
      body.theme-light:not(.dark):not(.theme-dark) [data-main-content-body] .absolute.bottom-0.pointer-events-none[style*="var(--background)"] {
        background: none !important;
        background-image: none !important;
        opacity: 0 !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) [data-main-content-body] .relative:has(> .absolute.bottom-0.pointer-events-none[style*="var(--background)"]) {
        -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 28px), transparent 100%);
        mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 28px), transparent 100%);
      }

      /* 卡片四周呼吸间距：顶部/底部/左侧栏/右侧边栏 各自留出干净间隔 */
      .agy-sheet[data-sheet-inset] [data-main-content-body]:not([data-has-browser-hole="true"]) {
        margin: 6px 6px 8px 8px !important;
        width: calc(100% - 14px) !important;
        max-height: calc(100% - 14px) !important;
        box-sizing: border-box !important;
      }

      .agy-inset-shell [data-side-panel-body]:not([data-has-browser-hole="true"]) {
        margin: 6px 8px 8px 6px !important;
        width: calc(100% - 14px) !important;
        max-height: calc(100% - 14px) !important;
        box-sizing: border-box !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) [data-testid="sidecar-iframe-slot"] {
        background-color: rgba(255, 255, 255, 0.86) !important;
        border-radius: 16px !important;
        overflow: hidden !important;
      }

      /* 7. 左侧「+ 新建对话」按钮：库洛米鸢尾紫浅斜向微渐变（克制温润，无刺眼荧光） */
      body.theme-light:not(.dark):not(.theme-dark) [data-testid="new-conversation-button"] {
        background-color: #6b4eb6 !important;
        background-image: linear-gradient(135deg, #674ab0 0%, #7858c6 58%, #8763ce 100%) !important;
        background-origin: border-box !important;
        background-clip: border-box !important;
        background-repeat: no-repeat !important;
        background-size: 100% 100% !important;
        color: #ffffff !important;
        border: 1px solid rgba(74, 49, 138, 0.26) !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.24),
          0 2px 7px -1px rgba(74, 49, 138, 0.24) !important;
        overflow: hidden !important;
        transition: background-color 150ms ease, box-shadow 150ms ease, transform 150ms cubic-bezier(0.22, 1, 0.36, 1) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) [data-testid="new-conversation-button"]:hover {
        background-color: #5d40a8 !important;
        background-image: linear-gradient(135deg, #5b3fa3 0%, #6c4db8 58%, #7b57c4 100%) !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.28),
          0 4px 12px -2px rgba(74, 49, 138, 0.30) !important;
        transform: translateY(-0.5px);
      }

      body.theme-light:not(.dark):not(.theme-dark) [data-testid="new-conversation-button"]:active {
        transform: translateY(0) scale(0.99);
        background-color: #513596 !important;
        background-image: none !important;
        box-shadow: inset 0 1px 2px rgba(34, 20, 68, 0.24) !important;
      }

      /* 8. 左侧导航项、项目目录头与会话列表：恢复原版利落样式（且去掉悬停右侧三按钮的灰底块） */
      [role="navigation"] .pl-5:has(.agy-sidebar-row),
      [role="navigation"] .pl-5:has(.agy-sidebar-row) ~ .pl-5:has(> button) {
        padding-left: 0 !important;
      }
      [role="navigation"] .pl-5:has(.agy-sidebar-row) .agy-sidebar-row:not([data-pill-rail="true"]),
      [role="navigation"] .pl-5:has(.agy-sidebar-row) ~ .pl-5 > button {
        padding-left: 28px !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row,
      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row:hover,
      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-selected="true"],
      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-selected="true"]:hover,
      body.theme-dark .agy-sidebar-row,
      body.dark .agy-sidebar-row {
        --row-bg: transparent !important;
      }

      .agy-sidebar-row .agy-row-actions,
      .agy-sidebar-row .agy-row-actions::before,
      .agy-sidebar-row .agy-row-actions::after,
      .agy-sidebar-row div:has(> button),
      .agy-sidebar-row span:has(> button),
      .agy-sidebar-row > div:has(button),
      .agy-sidebar-row > div:has(button) > div,
      .agy-sidebar-row button:not(:hover) {
        background-color: transparent !important;
        background-image: none !important;
        box-shadow: none !important;
      }

      .agy-sidebar-row .agy-row-actions::before,
      .agy-sidebar-row .agy-row-actions::after {
        content: none !important;
        display: none !important;
      }

      .agy-sidebar-row:has(.agy-row-actions):hover > div.grow,
      .agy-sidebar-row:has(.agy-row-actions):focus-within > div.grow {
        -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 58px), transparent calc(100% - 4px));
        mask-image: linear-gradient(to right, #000 calc(100% - 58px), transparent calc(100% - 4px));
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row button:hover {
        background-color: rgba(98, 70, 168, 0.12) !important;
        border-radius: 6px !important;
      }

      body.theme-dark .agy-sidebar-row button:hover,
      body.dark .agy-sidebar-row button:hover {
        background-color: rgba(156, 128, 224, 0.18) !important;
        border-radius: 6px !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):not([data-kuromi-live="done"]):hover {
        background-color: rgba(98, 70, 168, 0.08) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):not(.bg-sidebar-secondary):hover,
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"] [data-testid="project-header"]:hover {
        background-color: rgba(98, 70, 168, 0.08) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav).bg-sidebar-secondary,
      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav)[aria-current="page"],
      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav)[data-active="true"] {
        background-color: rgba(124, 77, 219, 0.08) !important;
        background-image: linear-gradient(
          90deg,
          rgba(124, 77, 219, 0.14) 0%,
          rgba(154, 114, 232, 0.06) 62%,
          rgba(124, 77, 219, 0.02) 100%
        ) !important;
        color: #4b3488 !important;
        box-shadow:
          inset 3.5px 0 0 0 #7c4ddb,
          inset 0 0 0 1px rgba(124, 77, 219, 0.22) !important;
        font-weight: 500;
      }

      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"] {
        color: #4b3488 !important;
        font-weight: 500;
      }

      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"]:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]) {
        background-color: rgba(124, 77, 219, 0.06) !important;
        background-image: linear-gradient(
          90deg,
          rgba(124, 77, 219, 0.14) 0%,
          rgba(154, 114, 232, 0.07) 58%,
          rgba(124, 77, 219, 0.02) 100%
        ) !important;
        box-shadow:
          inset 3.5px 0 0 0 #7c4ddb,
          inset 0 0 0 1px rgba(124, 77, 219, 0.22) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"]:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):hover {
        background-color: rgba(124, 77, 219, 0.09) !important;
        background-image: linear-gradient(
          90deg,
          rgba(124, 77, 219, 0.18) 0%,
          rgba(154, 114, 232, 0.09) 58%,
          rgba(124, 77, 219, 0.04) 100%
        ) !important;
      }

      /* 8.5 克制版对话状态指示灯（整行统一描边呼吸 + 柔光，去除刺眼左侧竖条）： */
      [data-kuromi-hidden-dot="1"] {
        display: none !important;
      }

      @keyframes kuromi-shimmer-sweep {
        0% {
          transform: translateX(-140%) skewX(-18deg);
        }
        100% {
          transform: translateX(240%) skewX(-18deg);
        }
      }

      @keyframes kuromi-done-dot-pulse-light {
        0%, 100% {
          transform: translateY(-50%) scale(0.9);
          opacity: 0.65;
        }
        50% {
          transform: translateY(-50%) scale(1.12);
          opacity: 1;
        }
      }

      @keyframes kuromi-live-dots-pulse {
        0%, 100% {
          transform: scale(0.92);
          opacity: 0.62;
        }
        50% {
          transform: scale(1.14);
          opacity: 1;
        }
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="running"],
      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="waiting"] {
        position: relative !important;
        overflow: hidden !important;
        padding-left: 28px !important;
        background-image: none !important;
        --row-bg: transparent !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="running"]::before,
      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="waiting"]::before {
        content: "";
        position: absolute;
        left: 11px;
        top: calc(50% - 4.5px);
        width: 3.5px;
        height: 3.5px;
        border-radius: 999px;
        pointer-events: none;
        z-index: 2;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="running"]::before {
        background-color: #6d28d9;
        box-shadow:
          5.5px 0 0 0.1px rgba(124, 77, 219, 0.72),
          5.5px 5.5px 0 0px rgba(124, 77, 219, 0.45),
          0 5.5px 0 0.1px rgba(124, 77, 219, 0.72);
        animation: kuromi-live-dots-pulse 1.3s ease-in-out infinite;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="waiting"]::before {
        background-color: #d97706;
        box-shadow:
          5.5px 0 0 0.1px rgba(217, 119, 6, 0.68),
          5.5px 5.5px 0 0px rgba(217, 119, 6, 0.42),
          0 5.5px 0 0.1px rgba(217, 119, 6, 0.68);
        animation: kuromi-live-dots-pulse 1.3s ease-in-out infinite;
      }

      .agy-sidebar-row[data-kuromi-live="running"] [data-testid="status-loading-spinner"],
      .agy-sidebar-row[data-kuromi-live="waiting"] [data-testid="status-loading-spinner"] {
        display: none !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="running"] {
        background-color: rgba(139, 92, 246, 0.13) !important;
        box-shadow:
          inset 0 0 0 1px rgba(124, 77, 219, 0.34),
          0 0 10px rgba(139, 92, 246, 0.14) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"][data-kuromi-live="running"] {
        background-color: rgba(139, 92, 246, 0.21) !important;
        box-shadow:
          inset 3.5px 0 0 0 #6d28d9,
          inset 0 0 0 1.25px rgba(124, 77, 219, 0.48),
          0 0 12px rgba(139, 92, 246, 0.20) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="waiting"] {
        background-color: rgba(217, 119, 6, 0.09) !important;
        box-shadow: inset 0 0 0 1px rgba(217, 119, 6, 0.36) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"][data-kuromi-live="waiting"] {
        background-color: rgba(217, 119, 6, 0.14) !important;
        box-shadow:
          inset 3.5px 0 0 0 #d97706,
          inset 0 0 0 1.25px rgba(217, 119, 6, 0.44) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="running"]::after,
      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="waiting"]::after {
        content: "";
        position: absolute;
        inset: 0;
        z-index: 1;
        pointer-events: none;
        border-radius: inherit;
        background: linear-gradient(
          90deg,
          transparent 0%,
          rgba(139, 92, 246, 0.28) 48%,
          transparent 100%
        );
        animation: kuromi-shimmer-sweep 2.1s cubic-bezier(0.4, 0, 0.2, 1) infinite;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="waiting"]::after {
        background: linear-gradient(
          90deg,
          transparent 0%,
          rgba(217, 119, 6, 0.24) 48%,
          transparent 100%
        );
        animation-duration: 1.5s;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="done"]:not([data-selected="true"]),
      body.theme-light:not(.dark):not(.theme-dark)[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-kuromi-live="done"] {
        position: relative !important;
        overflow: hidden !important;
        padding-left: 28px !important;
        background-color: rgba(201, 84, 146, 0.10) !important;
        background-image: linear-gradient(
          90deg,
          rgba(201, 84, 146, 0.13) 0%,
          rgba(154, 114, 232, 0.05) 64%,
          transparent 100%
        ) !important;
        box-shadow:
          inset 2.5px 0 0 0 #c95492,
          inset 0 0 0 1px rgba(201, 84, 146, 0.36) !important;
        --row-bg: transparent !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="done"]:not([data-selected="true"])::before,
      body.theme-light:not(.dark):not(.theme-dark)[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-kuromi-live="done"]::before {
        content: "";
        position: absolute;
        left: 11px;
        top: 50%;
        width: 6px;
        height: 6px;
        border-radius: 999px;
        background: #c95492;
        pointer-events: none;
        z-index: 2;
        animation: kuromi-done-dot-pulse-light 2.2s ease-out infinite;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="done"]:not([data-selected="true"])::after,
      body.theme-light:not(.dark):not(.theme-dark)[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-kuromi-live="done"]::after {
        content: "";
        position: absolute;
        inset: 0;
        z-index: 1;
        pointer-events: none;
        border-radius: inherit;
        background: linear-gradient(
          90deg,
          transparent 0%,
          rgba(190, 75, 138, 0.18) 48%,
          transparent 100%
        );
        animation: kuromi-shimmer-sweep 3.2s cubic-bezier(0.4, 0, 0.2, 1) infinite;
      }

      /* 9. 顶栏菜单项与工具图标悬停态 */
      body.theme-light:not(.dark):not(.theme-dark) [data-testid="title-menu-bar-item"]:hover,
      body.theme-light:not(.dark):not(.theme-dark) [data-main-content-header] button:hover,
      body.theme-light:not(.dark):not(.theme-dark) [data-main-content-header] [data-testid="breadcrumb-segment"]:hover,
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"] > div:first-child button:hover {
        background-color: rgba(98, 70, 168, 0.09) !important;
      }

      /* 9.5 浮层弹窗、菜单与代码块柔圆角与克制边框 */
      body.theme-light:not(.dark):not(.theme-dark) [role="menu"],
      body.theme-light:not(.dark):not(.theme-dark) [role="listbox"],
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"]:not([data-has-browser-hole="true"]),
      body.theme-light:not(.dark):not(.theme-dark) [data-base-ui-portal] .agy-overlay,
      body.theme-light:not(.dark):not(.theme-dark) [data-select-popup],
      body.theme-light:not(.dark):not(.theme-dark) [data-radix-popper-content-wrapper] > div {
        border-radius: 14px !important;
        border-color: rgba(42, 30, 72, 0.12) !important;
        backdrop-filter: blur(18px) saturate(1.15) !important;
        -webkit-backdrop-filter: blur(18px) saturate(1.15) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [role="menuitem"],
      body.theme-light:not(.dark):not(.theme-dark) [role="option"] {
        border-radius: 8px !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) pre {
        border-radius: 12px !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) ::-webkit-scrollbar-thumb {
        border-radius: 9999px !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) ::selection {
        background-color: rgba(98, 70, 168, 0.20) !important;
        color: inherit !important;
      }

      /* 9.6 发送消息按钮（浅色：凝练纯色深鸢尾紫圆按钮，高对比、无三色霓虹溢出） */
      body.theme-light:not(.dark):not(.theme-dark) button[data-kuromi-send-btn="1"],
      body.theme-light:not(.dark):not(.theme-dark) button[data-testid*="send" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]),
      body.theme-light:not(.dark):not(.theme-dark) button[data-testid*="submit" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]) {
        background-color: #6246a8 !important;
        background-image: none !important;
        color: #ffffff !important;
        border: 1px solid rgba(74, 49, 138, 0.25) !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.20),
          0 2px 6px rgba(60, 40, 110, 0.22) !important;
        transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease, box-shadow 150ms ease !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) button[data-kuromi-send-btn="1"]:hover:not(:disabled),
      body.theme-light:not(.dark):not(.theme-dark) button[data-testid*="send" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]):hover:not(:disabled),
      body.theme-light:not(.dark):not(.theme-dark) button[data-testid*="submit" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]):hover:not(:disabled) {
        transform: scale(1.05);
        background-color: #523794 !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.22),
          0 4px 10px -2px rgba(60, 40, 110, 0.28) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) button[data-kuromi-send-btn="1"]:disabled,
      body.theme-light:not(.dark):not(.theme-dark) button[data-testid*="send" i]:disabled,
      body.theme-light:not(.dark):not(.theme-dark) button[data-testid*="submit" i]:disabled {
        opacity: 0.42 !important;
        box-shadow: none !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) button[data-kuromi-send-btn="1"] svg {
        color: #ffffff !important;
        stroke: #ffffff !important;
      }

      /* 9.7 浅色模式设置页 / 设置弹窗：柔和暖紫白画布 + 高对比主次按钮（彻底修复 <a class="bg-primary"> 紫底紫字灾难） */
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-ancestor="1"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-root="1"]:not(.settings-modal-container) {
        --primary: #6246a8 !important;
        --primary-foreground: #ffffff !important;
        --secondary: #efebf7 !important;
        --secondary-foreground: #261f36 !important;
        --ring: rgba(98, 70, 168, 0.34) !important;
        background-color: transparent !important;
        background-image: none !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .settings-modal-container {
        --background: #faf8fd !important;
        --color-background: #faf8fd !important;
        --content: #faf8fd !important;
        --sidebar: #f3effa !important;
        --color-sidebar: #f3effa !important;
        --card: #ffffff !important;
        --color-card: #ffffff !important;
        --foreground: #1c1726 !important;
        --color-foreground: #1c1726 !important;
        --muted-foreground: #605773 !important;
        --primary: #6246a8 !important;
        --color-primary: #6246a8 !important;
        --primary-foreground: #ffffff !important;
        --color-primary-foreground: #ffffff !important;
        --secondary: #efebf7 !important;
        --color-secondary: #efebf7 !important;
        --secondary-foreground: #261f36 !important;
        --color-secondary-foreground: #261f36 !important;
        --border: rgba(42, 30, 72, 0.10) !important;
        --color-border: rgba(42, 30, 72, 0.10) !important;
        --ring: rgba(98, 70, 168, 0.34) !important;
        background-color: #faf8fd !important;
        background-image: none !important;
        border: 1px solid rgba(42, 30, 72, 0.14) !important;
        box-shadow: 0 20px 48px -12px rgba(28, 20, 48, 0.20), 0 2px 8px rgba(28, 20, 48, 0.06) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .settings-modal-container .bg-background,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] .bg-sidebar {
        background-color: transparent !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] {
        background-color: #f3effa !important;
        background-image: var(--kuromi-sidebar-glass) !important;
        backdrop-filter: blur(20px) saturate(1.2) !important;
        -webkit-backdrop-filter: blur(20px) saturate(1.2) !important;
        border-right: 1px solid rgba(42, 30, 72, 0.09) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] button:not(.bg-sidebar-secondary):hover,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] a:not(.bg-sidebar-secondary):hover {
        background-color: rgba(98, 70, 168, 0.08) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] .bg-sidebar-secondary,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] [aria-selected="true"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] [aria-current="page"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] [data-active="true"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] [data-selected="true"] {
        background: #ece5f9 !important;
        color: #4b3488 !important;
        box-shadow: inset 0 0 0 1px rgba(98, 70, 168, 0.16) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] {
        --primary: #6246a8 !important;
        --color-primary: #6246a8 !important;
        --primary-foreground: #ffffff !important;
        --color-primary-foreground: #ffffff !important;
        --secondary: #efebf7 !important;
        --color-secondary: #efebf7 !important;
        --secondary-foreground: #261f36 !important;
        --color-secondary-foreground: #261f36 !important;
        --foreground: #1c1726 !important;
        --muted-foreground: #605773 !important;
        --ring: rgba(98, 70, 168, 0.34) !important;
        background-color: #faf8fd !important;
        background-image: none !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] > div {
        background-color: transparent !important;
      }
      /* 设置页右侧内部卡片：纯净白卡配纤细紫调中性描边 */
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] [class*="border"][class*="rounded"]:not(button):not(input):not(a):not(.inline-flex):not([role="radio"]) {
        background-color: rgba(255, 255, 255, 0.92) !important;
        border-color: rgba(42, 30, 72, 0.09) !important;
        box-shadow: 0 1px 2px rgba(28, 20, 48, 0.04) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] [role="radio"][aria-checked="false"] {
        background: rgba(255, 255, 255, 0.78) !important;
        border-color: rgba(42, 30, 72, 0.10) !important;
        box-shadow: none !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] [role="radio"][aria-checked="false"]:hover {
        background: #f5f1fc !important;
        border-color: rgba(98, 70, 168, 0.24) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] [role="radio"][aria-checked="true"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] [role="radio"][data-checked],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] [class*="border-blue"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] [class*="bg-blue"] {
        background: #f1ecfa !important;
        border-color: rgba(98, 70, 168, 0.45) !important;
        box-shadow: 0 2px 8px -2px rgba(98, 70, 168, 0.16) !important;
      }
      /* 仅着重普通文本链接，绝不污染 <a class="bg-primary"> / <a class="bg-secondary"> / <a class="agy-button"> 按钮 */
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] a:not(.agy-button):not([class*="bg-"]):not([class*="btn"]) {
        color: #5b3fa3 !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] a:not(.agy-button):not([class*="bg-"]):not([class*="btn"]):hover {
        color: #462d85 !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] a.bg-primary,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] .bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"] a.bg-primary,
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]) {
        background-color: #6246a8 !important;
        background-image: none !important;
        color: #ffffff !important;
        border-color: transparent !important;
        box-shadow: 0 1px 2px rgba(28, 20, 48, 0.12) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] a.bg-primary:hover,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] .bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"] a.bg-primary:hover,
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover {
        background-color: #523794 !important;
        color: #ffffff !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] a.bg-secondary,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] .bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"] a.bg-secondary,
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]) {
        background-color: #efebf7 !important;
        background-image: none !important;
        color: #261f36 !important;
        border: 1px solid rgba(42, 30, 72, 0.10) !important;
        box-shadow: none !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] a.bg-secondary:hover,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] .bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"] a.bg-secondary:hover,
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover {
        background-color: #e4ddf3 !important;
        color: #1c1726 !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] input[type="range"] {
        accent-color: #6246a8 !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-slider-thumb="1"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] [role="slider"] {
        background: #6246a8 !important;
        border: 2px solid #ffffff !important;
        box-shadow: 0 1px 4px rgba(28, 20, 48, 0.28) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"]:not([data-has-browser-hole="true"]):not([data-kuromi-settings-root="1"]),
      body.theme-light:not(.dark):not(.theme-dark) [aria-modal="true"]:not([data-has-browser-hole="true"]):not([data-kuromi-settings-root="1"]) {
        --primary: #6246a8 !important;
        --primary-foreground: #ffffff !important;
        --secondary: #efebf7 !important;
        --secondary-foreground: #261f36 !important;
        --ring: rgba(98, 70, 168, 0.34) !important;
        background: #faf8fd !important;
        border: 1px solid rgba(42, 30, 72, 0.14) !important;
        box-shadow: 0 20px 48px -12px rgba(28, 20, 48, 0.22), 0 2px 8px rgba(28, 20, 48, 0.06) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-settings-view="1"] [data-main-content-body]:not([data-has-browser-hole="true"]) {
        --primary: #6246a8 !important;
        --primary-foreground: #ffffff !important;
        --secondary: #efebf7 !important;
        --secondary-foreground: #261f36 !important;
        --ring: rgba(98, 70, 168, 0.34) !important;
        background: #faf8fd !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [role="switch"][aria-checked="true"],
      body.theme-light:not(.dark):not(.theme-dark) [role="switch"][data-state="checked"],
      body.theme-light:not(.dark):not(.theme-dark) [role="checkbox"][aria-checked="true"],
      body.theme-light:not(.dark):not(.theme-dark) [role="checkbox"][data-state="checked"] {
        background-color: #6246a8 !important;
        background-image: none !important;
        border-color: #6246a8 !important;
        box-shadow: none !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] [role="switch"][aria-checked="false"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] [role="switch"][data-state="unchecked"],
      body.theme-light:not(.dark):not(.theme-dark) [role="switch"][aria-checked="false"],
      body.theme-light:not(.dark):not(.theme-dark) [role="switch"][data-state="unchecked"] {
        background-color: rgba(42, 30, 72, 0.16) !important;
        border-color: rgba(42, 30, 72, 0.12) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"] [role="tab"][aria-selected="true"],
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"] [role="tab"][data-state="active"],
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-settings-view="1"] [role="tab"][aria-selected="true"],
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-settings-view="1"] [role="tab"][data-state="active"],
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-settings-view="1"] [aria-current="page"] {
        background: #ece5f9 !important;
        color: #4b3488 !important;
        box-shadow: inset 0 0 0 1px rgba(98, 70, 168, 0.18) !important;
        border-radius: 10px !important;
      }

      /* ============================================================================
       * 10. 深色模式重构：Kuromi Atelier 暗夜曜石紫（低饱和冷紫中性层 + 耐看紫色交互）
       * ============================================================================ */
      /* 10.1 打通深色非打洞模式透明通道，透出底层 Windows 11 深色 Acrylic 亚克力 */
      html:has(body.theme-dark:not([data-has-browser-hole="true"])),
      html:has(body.dark:not([data-has-browser-hole="true"])),
      body.theme-dark:not([data-has-browser-hole="true"]),
      body.dark:not([data-has-browser-hole="true"]),
      body.theme-dark:not([data-has-browser-hole="true"]) #root,
      body.dark:not([data-has-browser-hole="true"]) #root,
      body.theme-dark:not([data-has-browser-hole="true"]) .agy-shell:not([data-has-browser-hole="true"]),
      body.dark:not([data-has-browser-hole="true"]) .agy-shell:not([data-has-browser-hole="true"]),
      body.theme-dark:not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]),
      body.dark:not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) {
        background-color: transparent !important;
        background-image: none !important;
      }

      /* 10.2 深色语义变量体系（OKLCH 协调：曜石黑紫底阶梯 + 高对比 #7356ba 按钮 + 柔紫文本链接） */
      body.theme-dark,
      body.dark {
        --kuromi-dark-topbar:
          radial-gradient(ellipse 40% 80px at 20% 0%, rgba(115, 86, 186, 0.14) 0%, rgba(19, 17, 26, 0) 100%),
          linear-gradient(90deg, #13111a 0%, #13111a 100%);
        --kuromi-dark-sidebar-glass:
          linear-gradient(180deg, rgba(25, 21, 36, 0.56) 0%, rgba(20, 17, 29, 0.84) 65%, rgba(28, 22, 39, 0.72) 100%);
        --background: #181521 !important;
        --card: #201c2b !important;
        --popover: #1c1826 !important;
        --secondary: #292438 !important;
        --secondary-foreground: #ede9f7 !important;
        --color-secondary: #292438 !important;
        --color-secondary-foreground: #ede9f7 !important;
        --muted: #221d2e !important;
        --border: rgba(235, 226, 255, 0.10) !important;
        --foreground: #ede9f7 !important;
        --muted-foreground: #a79ebd !important;
        --shell: rgba(19, 17, 26, 0.88) !important;
        --shell-canvas: rgba(19, 17, 26, 0.88) !important;
        --onyx-frame: rgba(19, 17, 26, 0.88) !important;
        --onyx-well: #14111c !important;
        --onyx-key: #292438 !important;
        --sidebar: #15121d !important;
        --color-sidebar: #15121d !important;
        --sidebar-foreground: #e3dcf2 !important;
        --sidebar-muted: rgba(148, 118, 224, 0.10) !important;
        --color-sidebar-muted: rgba(148, 118, 224, 0.10) !important;
        --sidebar-secondary: #262038 !important;
        --color-sidebar-secondary: #262038 !important;
        --onyx-selected: #29223d !important;
        --primary: #7356ba !important;
        --color-primary: #7356ba !important;
        --primary-foreground: #ffffff !important;
        --color-primary-foreground: #ffffff !important;
        --ring: rgba(156, 128, 224, 0.42) !important;
      }

      /* 10.3 深色顶栏：曜石黑紫 #13111a（匹配原生右上角控制钮） */
      body.theme-dark [data-testid="title-menu-bar"]:not([data-has-browser-hole="true"]),
      body.dark [data-testid="title-menu-bar"]:not([data-has-browser-hole="true"]) {
        background-color: #13111a !important;
        background-image: var(--kuromi-dark-topbar) !important;
        border-bottom: 1px solid rgba(235, 226, 255, 0.08) !important;
      }

      /* 10.4 深色左侧任务栏：深邃曜石紫毛玻璃 */
      body.theme-dark .agy-inset-shell [role="navigation"]:not([data-has-browser-hole="true"]),
      body.dark .agy-inset-shell [role="navigation"]:not([data-has-browser-hole="true"]) {
        --sidebar: transparent !important;
        background-color: rgba(21, 18, 29, 0.84) !important;
        background-image: var(--kuromi-dark-sidebar-glass) !important;
        backdrop-filter: blur(22px) saturate(1.2) !important;
        -webkit-backdrop-filter: blur(22px) saturate(1.2) !important;
        color: #e3dcf2 !important;
      }
      body.theme-dark .agy-inset-shell [role="navigation"] a:not([data-testid="new-conversation-button"]),
      body.dark .agy-inset-shell [role="navigation"] a:not([data-testid="new-conversation-button"]),
      body.theme-dark .agy-inset-shell [role="navigation"] button:not([data-testid="new-conversation-button"]),
      body.dark .agy-inset-shell [role="navigation"] button:not([data-testid="new-conversation-button"]),
      body.theme-dark .agy-inset-shell [role="navigation"] .agy-sidebar-row,
      body.dark .agy-inset-shell [role="navigation"] .agy-sidebar-row {
        color: #e3dcf2 !important;
      }
      body.theme-dark .agy-inset-shell [role="navigation"] [data-testid="project-header"],
      body.dark .agy-inset-shell [role="navigation"] [data-testid="project-header"],
      body.theme-dark .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id],
      body.dark .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id] {
        color: #b2a8c9 !important;
      }
      body.theme-dark .agy-inset-shell [role="navigation"] .bg-sidebar,
      body.dark .agy-inset-shell [role="navigation"] .bg-sidebar,
      body.theme-dark .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id],
      body.dark .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id],
      body.theme-dark .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id="main-section-header"],
      body.dark .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id="main-section-header"],
      body.theme-dark .agy-inset-shell [role="navigation"] [data-testid="pinned-section-header"],
      body.dark .agy-inset-shell [role="navigation"] [data-testid="pinned-section-header"],
      body.theme-dark .agy-inset-shell [role="navigation"] [data-testid="project-header"],
      body.dark .agy-inset-shell [role="navigation"] [data-testid="project-header"] {
        background-color: transparent !important;
        background-image: none !important;
        box-shadow: none !important;
      }

      /* 10.5 深色分割线、工作区外框与顶栏条 */
      body.theme-dark:not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) [data-split-sash="true"],
      body.dark:not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) [data-split-sash="true"] {
        background-color: rgba(235, 226, 255, 0.08) !important;
        background-image: none !important;
      }
      body.theme-dark:not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) .agy-sheet[data-sheet-inset]:not([data-has-browser-hole="true"]),
      body.dark:not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) .agy-sheet[data-sheet-inset]:not([data-has-browser-hole="true"]) {
        background-color: rgba(20, 17, 29, 0.90) !important;
        background-image:
          radial-gradient(ellipse 65% 32% at 85% 0%, rgba(115, 86, 186, 0.06) 0%, transparent 70%) !important;
        backdrop-filter: blur(18px) saturate(1.15) !important;
        -webkit-backdrop-filter: blur(18px) saturate(1.15) !important;
      }
      body.theme-dark .agy-inset-shell .agy-sheet[data-sheet-inset] [data-main-content-header]:not([data-has-browser-hole="true"]),
      body.dark .agy-inset-shell .agy-sheet[data-sheet-inset] [data-main-content-header]:not([data-has-browser-hole="true"]),
      body.theme-dark .agy-inset-shell .agy-sheet[data-sheet-inset] [data-side-panel-strip]:not([data-has-browser-hole="true"]),
      body.dark .agy-inset-shell .agy-sheet[data-sheet-inset] [data-side-panel-strip]:not([data-has-browser-hole="true"]) {
        --shell: transparent !important;
        --shell-canvas: transparent !important;
        --onyx-frame: transparent !important;
        --sidebar: transparent !important;
        --color-sidebar: transparent !important;
        background-color: rgba(21, 18, 29, 0.78) !important;
        background-image: none !important;
        backdrop-filter: blur(14px) !important;
        -webkit-backdrop-filter: blur(14px) !important;
      }

      /* 10.6 深色主对话卡片与右侧辅助面板：统一冷静深渊紫灰 #181521 */
      body.theme-dark .agy-inset-shell,
      body.dark .agy-inset-shell {
        --card-edge: rgba(235, 226, 255, 0.10);
        --card-radius: 18px;
        --sash-line: rgba(235, 226, 255, 0.08);
      }
      body.theme-dark .agy-sheet[data-sheet-inset] [data-main-content-body]:not([data-has-browser-hole="true"]),
      body.dark .agy-sheet[data-sheet-inset] [data-main-content-body]:not([data-has-browser-hole="true"]),
      body.theme-dark .agy-inset-shell [data-side-panel-body]:not([data-has-browser-hole="true"]),
      body.dark .agy-inset-shell [data-side-panel-body]:not([data-has-browser-hole="true"]) {
        background-color: #181521 !important;
        background-image: none !important;
        border: 1px solid rgba(235, 226, 255, 0.10) !important;
        border-radius: 18px !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.04),
          0 8px 24px -8px rgba(0, 0, 0, 0.45) !important;
      }
      body.theme-dark [data-main-content-body] [class*="bg-gradient-to-t"],
      body.dark [data-main-content-body] [class*="bg-gradient-to-t"],
      body.theme-dark [data-main-content-body] [class*="from-background"],
      body.dark [data-main-content-body] [class*="from-background"] {
        --tw-gradient-from: #181521 !important;
        --tw-gradient-to: rgba(24, 21, 33, 0) !important;
        background-image: linear-gradient(to top, #181521 18%, rgba(24, 21, 33, 0) 100%) !important;
      }
      body.theme-dark [data-main-content-body] form,
      body.dark [data-main-content-body] form,
      body.theme-dark [data-main-content-body] [class*="composer"],
      body.dark [data-main-content-body] [class*="composer"] {
        border-color: rgba(235, 226, 255, 0.12) !important;
      }
      body.theme-dark [data-testid="sidecar-iframe-slot"],
      body.dark [data-testid="sidecar-iframe-slot"] {
        background-color: #181521 !important;
        border-radius: 16px !important;
        overflow: hidden !important;
      }

      /* 10.7 深色「+ 新建对话」与发送消息按钮：库洛米雾面紫晶浅斜向微渐变 */
      body.theme-dark [data-testid="new-conversation-button"],
      body.dark [data-testid="new-conversation-button"] {
        background-color: #7657c4 !important;
        background-image: linear-gradient(135deg, #6d4fbf 0%, #7e5ed1 58%, #8f6dd9 100%) !important;
        background-origin: border-box !important;
        background-clip: border-box !important;
        background-repeat: no-repeat !important;
        background-size: 100% 100% !important;
        color: #ffffff !important;
        border: 1px solid rgba(235, 226, 255, 0.16) !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.18),
          0 2px 8px rgba(0, 0, 0, 0.30) !important;
        transition: background-color 150ms ease, box-shadow 150ms ease, transform 150ms cubic-bezier(0.22, 1, 0.36, 1) !important;
      }
      body.theme-dark [data-testid="new-conversation-button"]:hover,
      body.dark [data-testid="new-conversation-button"]:hover {
        background-color: #8262d1 !important;
        background-image: linear-gradient(135deg, #7758c9 0%, #8968db 58%, #9a77e3 100%) !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.22),
          0 4px 12px -2px rgba(0, 0, 0, 0.38) !important;
        transform: translateY(-0.5px);
      }

      body.theme-dark button[data-kuromi-send-btn="1"],
      body.dark button[data-kuromi-send-btn="1"],
      body.theme-dark button[data-testid*="send" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]),
      body.dark button[data-testid*="send" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]),
      body.theme-dark button[data-testid*="submit" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]),
      body.dark button[data-testid*="submit" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]) {
        background-color: #7356ba !important;
        background-image: none !important;
        color: #ffffff !important;
        border: 1px solid rgba(235, 226, 255, 0.14) !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.16),
          0 2px 6px rgba(0, 0, 0, 0.28) !important;
        transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease, box-shadow 150ms ease !important;
      }
      body.theme-dark button[data-kuromi-send-btn="1"]:hover:not(:disabled),
      body.dark button[data-kuromi-send-btn="1"]:hover:not(:disabled) {
        transform: scale(1.05);
        background-color: #7f62c7 !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.22),
          0 3px 8px rgba(0, 0, 0, 0.35) !important;
      }
      body.theme-dark button[data-kuromi-send-btn="1"]:disabled,
      body.dark button[data-kuromi-send-btn="1"]:disabled {
        opacity: 0.42 !important;
        box-shadow: none !important;
      }
      body.theme-dark button[data-kuromi-send-btn="1"] svg,
      body.dark button[data-kuromi-send-btn="1"] svg {
        color: #ffffff !important;
        stroke: #ffffff !important;
      }

      /* 10.8 深色导航项、悬停态、选中态、状态灯、菜单、设置页与开关 */
      body.theme-dark .agy-sidebar-row:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):not([data-kuromi-live="done"]):hover,
      body.dark .agy-sidebar-row:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):not([data-kuromi-live="done"]):hover,
      body.theme-dark [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):not(.bg-sidebar-secondary):hover,
      body.dark [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):not(.bg-sidebar-secondary):hover,
      body.theme-dark .agy-inset-shell [role="navigation"] [data-testid="project-header"]:hover,
      body.dark .agy-inset-shell [role="navigation"] [data-testid="project-header"]:hover {
        background-color: rgba(148, 118, 224, 0.10) !important;
      }
      body.theme-dark:not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav).bg-sidebar-secondary,
      body.dark:not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav).bg-sidebar-secondary,
      body.theme-dark:not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav)[aria-current="page"],
      body.dark:not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav)[aria-current="page"],
      body.theme-dark:not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav)[data-active="true"],
      body.dark:not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav)[data-active="true"] {
        background-color: #262038 !important;
        background-image: linear-gradient(
          90deg,
          rgba(156, 128, 224, 0.22) 0%,
          rgba(115, 86, 186, 0.10) 62%,
          rgba(38, 32, 56, 0.25) 100%
        ) !important;
        color: #f2eefb !important;
        box-shadow:
          inset 3.5px 0 0 0 #b388ff,
          inset 0 0 0 1px rgba(179, 136, 255, 0.24) !important;
        font-weight: 500;
      }
      body.theme-dark [data-testid="title-menu-bar-item"]:hover,
      body.dark [data-testid="title-menu-bar-item"]:hover,
      body.theme-dark [data-main-content-header] button:hover,
      body.dark [data-main-content-header] button:hover,
      body.theme-dark [data-main-content-header] [data-testid="breadcrumb-segment"]:hover,
      body.dark [data-main-content-header] [data-testid="breadcrumb-segment"]:hover,
      body.theme-dark .agy-inset-shell [role="navigation"] > div:first-child button:hover,
      body.dark .agy-inset-shell [role="navigation"] > div:first-child button:hover {
        background-color: rgba(235, 226, 255, 0.09) !important;
      }
      body.theme-dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"],
      body.dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"] {
        color: #f2eefb !important;
      }
      body.theme-dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"]:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]),
      body.dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"]:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]) {
        background-color: #262038 !important;
        background-image: linear-gradient(
          90deg,
          rgba(156, 128, 224, 0.22) 0%,
          rgba(115, 86, 186, 0.10) 60%,
          rgba(38, 32, 56, 0.25) 100%
        ) !important;
        box-shadow:
          inset 3.5px 0 0 0 #b388ff,
          inset 0 0 0 1px rgba(179, 136, 255, 0.24) !important;
      }
      body.theme-dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"]:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):hover,
      body.dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"]:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):hover {
        background-color: #2d2542 !important;
        background-image: linear-gradient(
          90deg,
          rgba(156, 128, 224, 0.28) 0%,
          rgba(115, 86, 186, 0.14) 60%,
          rgba(45, 37, 66, 0.35) 100%
        ) !important;
      }

      /* 深色浮层菜单、弹窗、设置页、开关与代码块 */
      body.theme-dark [role="menu"],
      body.dark [role="menu"],
      body.theme-dark [role="listbox"],
      body.dark [role="listbox"],
      body.theme-dark [data-base-ui-portal] .agy-overlay,
      body.dark [data-base-ui-portal] .agy-overlay,
      body.theme-dark [data-select-popup],
      body.dark [data-select-popup],
      body.theme-dark [data-radix-popper-content-wrapper] > div,
      body.dark [data-radix-popper-content-wrapper] > div {
        background-color: #1c1826 !important;
        border-radius: 14px !important;
        border-color: rgba(235, 226, 255, 0.12) !important;
        backdrop-filter: blur(20px) saturate(1.15) !important;
        -webkit-backdrop-filter: blur(20px) saturate(1.15) !important;
        box-shadow: 0 14px 36px -6px rgba(0, 0, 0, 0.56), 0 0 0 1px rgba(235, 226, 255, 0.08) !important;
      }
      /* 深色设置页 / 设置弹窗：左侧 #15121d + 右侧 #181521（与外面主画布完全对齐） */
      body.theme-dark [data-kuromi-settings-ancestor="1"],
      body.dark [data-kuromi-settings-ancestor="1"],
      body.theme-dark [data-kuromi-settings-root="1"]:not(.settings-modal-container),
      body.dark [data-kuromi-settings-root="1"]:not(.settings-modal-container) {
        --primary: #7356ba !important;
        --primary-foreground: #ffffff !important;
        --secondary: #292438 !important;
        --secondary-foreground: #ede9f7 !important;
        --ring: rgba(156, 128, 224, 0.42) !important;
        background-color: transparent !important;
        background-image: none !important;
      }
      body.theme-dark .settings-modal-container,
      body.dark .settings-modal-container {
        --background: #181521 !important;
        --color-background: #181521 !important;
        --content: #181521 !important;
        --sidebar: #15121d !important;
        --color-sidebar: #15121d !important;
        --card: #201c2b !important;
        --color-card: #201c2b !important;
        --foreground: #ede9f7 !important;
        --color-foreground: #ede9f7 !important;
        --muted-foreground: #a79ebd !important;
        --secondary: #292438 !important;
        --color-secondary: #292438 !important;
        --secondary-foreground: #ede9f7 !important;
        --color-secondary-foreground: #ede9f7 !important;
        --muted: #221d2e !important;
        --color-muted: #221d2e !important;
        --border: rgba(235, 226, 255, 0.10) !important;
        --color-border: rgba(235, 226, 255, 0.10) !important;
        --onyx-well: #14111c !important;
        --onyx-key: #292438 !important;
        --primary: #7356ba !important;
        --color-primary: #7356ba !important;
        --primary-foreground: #ffffff !important;
        --color-primary-foreground: #ffffff !important;
        --ring: rgba(156, 128, 224, 0.42) !important;
        background-color: #181521 !important;
        background-image: none !important;
        border: 1px solid rgba(235, 226, 255, 0.12) !important;
        box-shadow: 0 22px 54px -10px rgba(0, 0, 0, 0.68) !important;
      }
      body.theme-dark .settings-modal-container .bg-background,
      body.dark .settings-modal-container .bg-background,
      body.theme-dark [data-kuromi-settings-nav="1"] .bg-sidebar,
      body.dark [data-kuromi-settings-nav="1"] .bg-sidebar {
        background-color: transparent !important;
      }
      body.theme-dark [data-kuromi-settings-nav="1"],
      body.dark [data-kuromi-settings-nav="1"] {
        background-color: #15121d !important;
        background-image: none !important;
        border-right: 1px solid rgba(235, 226, 255, 0.09) !important;
        color: #e3dcf2 !important;
      }
      body.theme-dark [data-kuromi-settings-nav="1"] button:not(.bg-sidebar-secondary):hover,
      body.dark [data-kuromi-settings-nav="1"] button:not(.bg-sidebar-secondary):hover,
      body.theme-dark [data-kuromi-settings-nav="1"] a:not(.bg-sidebar-secondary):hover,
      body.dark [data-kuromi-settings-nav="1"] a:not(.bg-sidebar-secondary):hover {
        background-color: rgba(148, 118, 224, 0.11) !important;
      }
      body.theme-dark [data-kuromi-settings-nav="1"] .bg-sidebar-secondary,
      body.dark [data-kuromi-settings-nav="1"] .bg-sidebar-secondary,
      body.theme-dark [data-kuromi-settings-nav="1"] [aria-selected="true"],
      body.dark [data-kuromi-settings-nav="1"] [aria-selected="true"],
      body.theme-dark [data-kuromi-settings-nav="1"] [aria-current="page"],
      body.dark [data-kuromi-settings-nav="1"] [aria-current="page"],
      body.theme-dark [data-kuromi-settings-nav="1"] [data-active="true"],
      body.dark [data-kuromi-settings-nav="1"] [data-active="true"],
      body.theme-dark [data-kuromi-settings-nav="1"] [data-selected="true"],
      body.dark [data-kuromi-settings-nav="1"] [data-selected="true"] {
        background: #29223d !important;
        color: #f2eefb !important;
        box-shadow: inset 0 0 0 1px rgba(167, 139, 250, 0.22) !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"],
      body.dark [data-kuromi-settings-main="1"] {
        --primary: #7356ba !important;
        --color-primary: #7356ba !important;
        --primary-foreground: #ffffff !important;
        --color-primary-foreground: #ffffff !important;
        --secondary: #292438 !important;
        --color-secondary: #292438 !important;
        --secondary-foreground: #ede9f7 !important;
        --color-secondary-foreground: #ede9f7 !important;
        --foreground: #ede9f7 !important;
        --muted-foreground: #a79ebd !important;
        --ring: rgba(156, 128, 224, 0.42) !important;
        background-color: #181521 !important;
        background-image: none !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] > div,
      body.dark [data-kuromi-settings-main="1"] > div {
        background-color: transparent !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] [class*="border"][class*="rounded"]:not(button):not(input):not(a):not(.inline-flex):not([role="radio"]),
      body.dark [data-kuromi-settings-main="1"] [class*="border"][class*="rounded"]:not(button):not(input):not(a):not(.inline-flex):not([role="radio"]) {
        background-color: #201c2b !important;
        border-color: rgba(235, 226, 255, 0.10) !important;
        box-shadow: none !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] [role="radio"][aria-checked="false"],
      body.dark [data-kuromi-settings-main="1"] [role="radio"][aria-checked="false"] {
        background: rgba(32, 28, 43, 0.65) !important;
        border-color: rgba(235, 226, 255, 0.09) !important;
        box-shadow: none !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] [role="radio"][aria-checked="false"]:hover,
      body.dark [data-kuromi-settings-main="1"] [role="radio"][aria-checked="false"]:hover {
        background: #262134 !important;
        border-color: rgba(235, 226, 255, 0.18) !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] [role="radio"][aria-checked="true"],
      body.dark [data-kuromi-settings-main="1"] [role="radio"][aria-checked="true"],
      body.theme-dark [data-kuromi-settings-main="1"] [role="radio"][data-checked],
      body.dark [data-kuromi-settings-main="1"] [role="radio"][data-checked],
      body.theme-dark [data-kuromi-settings-main="1"] [class*="border-blue"],
      body.dark [data-kuromi-settings-main="1"] [class*="border-blue"],
      body.theme-dark [data-kuromi-settings-main="1"] [class*="bg-blue"],
      body.dark [data-kuromi-settings-main="1"] [class*="bg-blue"] {
        background: #28213b !important;
        border-color: rgba(156, 128, 224, 0.56) !important;
        box-shadow: 0 2px 10px -2px rgba(0, 0, 0, 0.28) !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] a:not(.agy-button):not([class*="bg-"]):not([class*="btn"]),
      body.dark [data-kuromi-settings-main="1"] a:not(.agy-button):not([class*="bg-"]):not([class*="btn"]) {
        color: #b8a0f0 !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] a:not(.agy-button):not([class*="bg-"]):not([class*="btn"]):hover,
      body.dark [data-kuromi-settings-main="1"] a:not(.agy-button):not([class*="bg-"]):not([class*="btn"]):hover {
        color: #cbb8f6 !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] a.bg-primary,
      body.dark [data-kuromi-settings-main="1"] a.bg-primary,
      body.theme-dark [data-kuromi-settings-main="1"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.dark [data-kuromi-settings-main="1"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.theme-dark [data-kuromi-settings-main="1"] .bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.dark [data-kuromi-settings-main="1"] .bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.theme-dark [role="dialog"] a.bg-primary,
      body.dark [role="dialog"] a.bg-primary,
      body.theme-dark [role="dialog"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.dark [role="dialog"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]) {
        background-color: #7356ba !important;
        background-image: none !important;
        color: #ffffff !important;
        border-color: transparent !important;
        box-shadow: none !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] a.bg-primary:hover,
      body.dark [data-kuromi-settings-main="1"] a.bg-primary:hover,
      body.theme-dark [data-kuromi-settings-main="1"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.dark [data-kuromi-settings-main="1"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.theme-dark [data-kuromi-settings-main="1"] .bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.dark [data-kuromi-settings-main="1"] .bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.theme-dark [role="dialog"] a.bg-primary:hover,
      body.dark [role="dialog"] a.bg-primary:hover,
      body.theme-dark [role="dialog"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.dark [role="dialog"] button.bg-primary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover {
        background-color: #7f62c7 !important;
        color: #ffffff !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] a.bg-secondary,
      body.dark [data-kuromi-settings-main="1"] a.bg-secondary,
      body.theme-dark [data-kuromi-settings-main="1"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.dark [data-kuromi-settings-main="1"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.theme-dark [data-kuromi-settings-main="1"] .bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.dark [data-kuromi-settings-main="1"] .bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.theme-dark [role="dialog"] a.bg-secondary,
      body.dark [role="dialog"] a.bg-secondary,
      body.theme-dark [role="dialog"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]),
      body.dark [role="dialog"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]) {
        background-color: #292438 !important;
        background-image: none !important;
        color: #ede9f7 !important;
        border: 1px solid rgba(235, 226, 255, 0.12) !important;
        box-shadow: none !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] a.bg-secondary:hover,
      body.dark [data-kuromi-settings-main="1"] a.bg-secondary:hover,
      body.theme-dark [data-kuromi-settings-main="1"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.dark [data-kuromi-settings-main="1"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.theme-dark [data-kuromi-settings-main="1"] .bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.dark [data-kuromi-settings-main="1"] .bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.theme-dark [role="dialog"] a.bg-secondary:hover,
      body.dark [role="dialog"] a.bg-secondary:hover,
      body.theme-dark [role="dialog"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover,
      body.dark [role="dialog"] button.bg-secondary:not([role="switch"]):not([role="checkbox"]):not([role="radio"]):not([role="tab"]):hover {
        background-color: #322c44 !important;
        color: #ffffff !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] input[type="range"],
      body.dark [data-kuromi-settings-main="1"] input[type="range"] {
        accent-color: #9c80e0 !important;
      }
      body.theme-dark [data-kuromi-slider-thumb="1"],
      body.dark [data-kuromi-slider-thumb="1"],
      body.theme-dark [data-kuromi-settings-main="1"] [role="slider"],
      body.dark [data-kuromi-settings-main="1"] [role="slider"] {
        background: #9c80e0 !important;
        border: 2px solid #ede9f7 !important;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.40) !important;
      }
      body.theme-dark [role="dialog"]:not([data-has-browser-hole="true"]):not([data-kuromi-settings-root="1"]),
      body.dark [role="dialog"]:not([data-has-browser-hole="true"]):not([data-kuromi-settings-root="1"]),
      body.theme-dark [aria-modal="true"]:not([data-has-browser-hole="true"]):not([data-kuromi-settings-root="1"]),
      body.dark [aria-modal="true"]:not([data-has-browser-hole="true"]):not([data-kuromi-settings-root="1"]) {
        --primary: #7356ba !important;
        --primary-foreground: #ffffff !important;
        --secondary: #292438 !important;
        --secondary-foreground: #ede9f7 !important;
        --ring: rgba(156, 128, 224, 0.42) !important;
        background: #1c1826 !important;
        border-radius: 16px !important;
        border: 1px solid rgba(235, 226, 255, 0.12) !important;
        backdrop-filter: blur(22px) saturate(1.15) !important;
        -webkit-backdrop-filter: blur(22px) saturate(1.15) !important;
        box-shadow: 0 22px 54px -10px rgba(0, 0, 0, 0.68) !important;
      }
      body.theme-dark [role="menuitem"],
      body.dark [role="menuitem"],
      body.theme-dark [role="option"],
      body.dark [role="option"] {
        border-radius: 8px !important;
      }
      body.theme-dark [role="switch"][aria-checked="true"],
      body.dark [role="switch"][aria-checked="true"],
      body.theme-dark [role="switch"][data-state="checked"],
      body.dark [role="switch"][data-state="checked"],
      body.theme-dark [role="checkbox"][aria-checked="true"],
      body.dark [role="checkbox"][aria-checked="true"],
      body.theme-dark [role="checkbox"][data-state="checked"],
      body.dark [role="checkbox"][data-state="checked"] {
        background-color: #7356ba !important;
        background-image: none !important;
        border-color: rgba(184, 160, 240, 0.45) !important;
        box-shadow: none !important;
      }
      body.theme-dark [data-kuromi-settings-main="1"] [role="switch"][aria-checked="false"],
      body.dark [data-kuromi-settings-main="1"] [role="switch"][aria-checked="false"],
      body.theme-dark [data-kuromi-settings-main="1"] [role="switch"][data-state="unchecked"],
      body.dark [data-kuromi-settings-main="1"] [role="switch"][data-state="unchecked"],
      body.theme-dark [role="switch"][aria-checked="false"],
      body.dark [role="switch"][aria-checked="false"],
      body.theme-dark [role="switch"][data-state="unchecked"],
      body.dark [role="switch"][data-state="unchecked"] {
        background-color: rgba(235, 226, 255, 0.18) !important;
        border-color: rgba(235, 226, 255, 0.12) !important;
      }
      body.theme-dark [role="dialog"] [role="tab"][aria-selected="true"],
      body.dark [role="dialog"] [role="tab"][aria-selected="true"],
      body.theme-dark [role="dialog"] [role="tab"][data-state="active"],
      body.dark [role="dialog"] [role="tab"][data-state="active"],
      body.theme-dark[data-kuromi-settings-view="1"] [role="tab"][aria-selected="true"],
      body.dark[data-kuromi-settings-view="1"] [role="tab"][aria-selected="true"],
      body.theme-dark[data-kuromi-settings-view="1"] [role="tab"][data-state="active"],
      body.dark[data-kuromi-settings-view="1"] [role="tab"][data-state="active"],
      body.theme-dark[data-kuromi-settings-view="1"] [aria-current="page"],
      body.dark[data-kuromi-settings-view="1"] [aria-current="page"] {
        background: #29223d !important;
        color: #f2eefb !important;
        box-shadow: inset 0 0 0 1px rgba(167, 139, 250, 0.22) !important;
        border-radius: 10px !important;
      }
      pre:has(> div),
      pre:has(.code-block) {
        background-color: transparent !important;
        border: none !important;
        box-shadow: none !important;
      }
      body.theme-dark pre:not(:has(> div)):not(:has(.code-block)),
      body.dark pre:not(:has(> div)):not(:has(.code-block)) {
        background-color: #14111c !important;
        border: 1px solid rgba(235, 226, 255, 0.10) !important;
        border-radius: 12px !important;
      }
      body.theme-dark ::-webkit-scrollbar-thumb,
      body.dark ::-webkit-scrollbar-thumb {
        background-color: rgba(235, 226, 255, 0.18) !important;
        border-radius: 9999px !important;
      }
      body.theme-dark ::selection,
      body.dark ::selection {
        background-color: rgba(156, 128, 224, 0.28) !important;
        color: inherit !important;
      }
      @keyframes kuromi-row-breathe-dark {
        0%, 100% {
          background-color: rgba(138, 102, 214, 0.14);
          box-shadow: inset 0 0 0 1px rgba(186, 152, 245, 0.24);
        }
        50% {
          background-color: rgba(154, 114, 232, 0.28);
          box-shadow:
            inset 0 0 0 1.5px rgba(212, 184, 255, 0.50),
            0 0 14px rgba(168, 130, 245, 0.24);
        }
      }
      @keyframes kuromi-row-breathe-selected-dark {
        0%, 100% {
          background-color: rgba(146, 108, 224, 0.22);
          box-shadow:
            inset 3.5px 0 0 0 #b388ff,
            inset 0 0 0 1px rgba(196, 166, 250, 0.36);
        }
        50% {
          background-color: rgba(164, 124, 242, 0.36);
          box-shadow:
            inset 3.5px 0 0 0 #d1b3ff,
            inset 0 0 0 1.5px rgba(220, 196, 255, 0.60),
            0 0 16px rgba(176, 138, 252, 0.30);
        }
      }
      @keyframes kuromi-row-wait-dark {
        0%, 100% {
          background-color: rgba(217, 119, 6, 0.08);
          box-shadow: inset 0 0 0 1px rgba(245, 158, 11, 0.20);
        }
        50% {
          background-color: rgba(217, 119, 6, 0.20);
          box-shadow: inset 0 0 0 1.5px rgba(245, 158, 11, 0.56);
        }
      }
      @keyframes kuromi-row-wait-selected-dark {
        0%, 100% {
          background-color: rgba(217, 119, 6, 0.14);
          box-shadow:
            inset 3.5px 0 0 0 #f59e0b,
            inset 0 0 0 1px rgba(245, 158, 11, 0.28);
        }
        50% {
          background-color: rgba(217, 119, 6, 0.26);
          box-shadow:
            inset 3.5px 0 0 0 #fbbf24,
            inset 0 0 0 1.5px rgba(245, 158, 11, 0.62);
        }
      }
      @keyframes kuromi-row-done-dark {
        0%, 100% {
          background-color: rgba(212, 118, 174, 0.08);
          box-shadow:
            inset 2.5px 0 0 0 rgba(224, 142, 192, 0.68),
            inset 0 0 0 1px rgba(212, 118, 174, 0.24);
        }
        50% {
          background-color: rgba(212, 118, 174, 0.19);
          box-shadow:
            inset 2.5px 0 0 0 #e08ec0,
            inset 0 0 0 1px rgba(224, 142, 192, 0.54);
        }
      }
      @keyframes kuromi-done-dot-pulse-dark {
        0% {
          transform: translateY(-50%) scale(0.92);
          box-shadow: 0 0 0 0 rgba(224, 142, 192, 0.56);
        }
        65% {
          transform: translateY(-50%) scale(1.08);
          box-shadow: 0 0 0 5px rgba(224, 142, 192, 0);
        }
        100% {
          transform: translateY(-50%) scale(0.92);
          box-shadow: 0 0 0 0 rgba(224, 142, 192, 0);
        }
      }
      @keyframes kuromi-live-dots-dark {
        0%, 100% {
          background-color: #e9ddff;
          box-shadow:
            5.5px 0 0 -0.15px rgba(179, 136, 255, 0.28),
            5.5px 5.5px 0 -0.15px rgba(179, 136, 255, 0.28),
            0 5.5px 0 0.1px rgba(196, 166, 255, 0.65);
        }
        25% {
          background-color: rgba(196, 166, 255, 0.65);
          box-shadow:
            5.5px 0 0 0.45px #e9ddff,
            5.5px 5.5px 0 -0.15px rgba(179, 136, 255, 0.28),
            0 5.5px 0 -0.15px rgba(179, 136, 255, 0.28);
        }
        50% {
          background-color: rgba(179, 136, 255, 0.28);
          box-shadow:
            5.5px 0 0 0.1px rgba(196, 166, 255, 0.65),
            5.5px 5.5px 0 0.45px #e9ddff,
            0 5.5px 0 -0.15px rgba(179, 136, 255, 0.28);
        }
        75% {
          background-color: rgba(179, 136, 255, 0.28);
          box-shadow:
            5.5px 0 0 -0.15px rgba(179, 136, 255, 0.28),
            5.5px 5.5px 0 0.1px rgba(196, 166, 255, 0.65),
            0 5.5px 0 0.45px #e9ddff;
        }
      }
      @keyframes kuromi-live-dots-wait-dark {
        0%, 100% {
          background-color: #fde68a;
          box-shadow:
            5.5px 0 0 -0.15px rgba(245, 158, 11, 0.28),
            5.5px 5.5px 0 -0.15px rgba(245, 158, 11, 0.28),
            0 5.5px 0 0.1px rgba(251, 191, 36, 0.62);
        }
        25% {
          background-color: rgba(251, 191, 36, 0.62);
          box-shadow:
            5.5px 0 0 0.45px #fde68a,
            5.5px 5.5px 0 -0.15px rgba(245, 158, 11, 0.28),
            0 5.5px 0 -0.15px rgba(245, 158, 11, 0.28);
        }
        50% {
          background-color: rgba(245, 158, 11, 0.28);
          box-shadow:
            5.5px 0 0 0.1px rgba(251, 191, 36, 0.62),
            5.5px 5.5px 0 0.45px #fde68a,
            0 5.5px 0 -0.15px rgba(245, 158, 11, 0.28);
        }
        75% {
          background-color: rgba(245, 158, 11, 0.28);
          box-shadow:
            5.5px 0 0 -0.15px rgba(245, 158, 11, 0.28),
            5.5px 5.5px 0 0.1px rgba(251, 191, 36, 0.62),
            0 5.5px 0 0.45px #fde68a;
        }
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="running"],
      body.dark .agy-sidebar-row[data-kuromi-live="running"],
      body.theme-dark .agy-sidebar-row[data-kuromi-live="waiting"],
      body.dark .agy-sidebar-row[data-kuromi-live="waiting"] {
        position: relative !important;
        overflow: hidden !important;
        padding-left: 28px !important;
        background-image: none !important;
        --row-bg: transparent !important;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="running"]::before,
      body.dark .agy-sidebar-row[data-kuromi-live="running"]::before,
      body.theme-dark .agy-sidebar-row[data-kuromi-live="waiting"]::before,
      body.dark .agy-sidebar-row[data-kuromi-live="waiting"]::before {
        content: "";
        position: absolute;
        left: 11px;
        top: calc(50% - 4.5px);
        width: 3.5px;
        height: 3.5px;
        border-radius: 999px;
        pointer-events: none;
        z-index: 2;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="running"]::before,
      body.dark .agy-sidebar-row[data-kuromi-live="running"]::before {
        animation: kuromi-live-dots-dark 1.2s ease-in-out infinite;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="waiting"]::before,
      body.dark .agy-sidebar-row[data-kuromi-live="waiting"]::before {
        animation: kuromi-live-dots-wait-dark 1.2s ease-in-out infinite;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="running"],
      body.dark .agy-sidebar-row[data-kuromi-live="running"] {
        animation: kuromi-row-breathe-dark 1.8s ease-in-out infinite !important;
      }
      body.theme-dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"][data-kuromi-live="running"],
      body.dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"][data-kuromi-live="running"] {
        animation: kuromi-row-breathe-selected-dark 1.8s ease-in-out infinite !important;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="running"]::after,
      body.dark .agy-sidebar-row[data-kuromi-live="running"]::after,
      body.theme-dark .agy-sidebar-row[data-kuromi-live="waiting"]::after,
      body.dark .agy-sidebar-row[data-kuromi-live="waiting"]::after {
        content: "";
        position: absolute;
        inset: 0;
        z-index: 1;
        pointer-events: none;
        border-radius: inherit;
        background: linear-gradient(90deg, transparent 0%, rgba(196, 166, 255, 0.26) 48%, transparent 100%);
        animation: kuromi-shimmer-sweep 2.1s cubic-bezier(0.4, 0, 0.2, 1) infinite;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="waiting"],
      body.dark .agy-sidebar-row[data-kuromi-live="waiting"] {
        animation: kuromi-row-wait-dark 1.5s ease-in-out infinite !important;
      }
      body.theme-dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"][data-kuromi-live="waiting"],
      body.dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"][data-kuromi-live="waiting"] {
        animation: kuromi-row-wait-selected-dark 1.5s ease-in-out infinite !important;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="waiting"]::after,
      body.dark .agy-sidebar-row[data-kuromi-live="waiting"]::after {
        background: linear-gradient(90deg, transparent 0%, rgba(245, 158, 11, 0.24) 48%, transparent 100%);
        animation-duration: 1.5s;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="done"]:not([data-selected="true"]),
      body.dark .agy-sidebar-row[data-kuromi-live="done"]:not([data-selected="true"]),
      body.theme-dark[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-kuromi-live="done"],
      body.dark[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-kuromi-live="done"] {
        position: relative !important;
        overflow: hidden !important;
        padding-left: 28px !important;
        background-image: linear-gradient(
          90deg,
          rgba(212, 118, 174, 0.16) 0%,
          rgba(156, 128, 224, 0.06) 64%,
          transparent 100%
        ) !important;
        animation: kuromi-row-done-dark 2.4s ease-in-out infinite !important;
        --row-bg: transparent !important;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="done"]:not([data-selected="true"])::before,
      body.dark .agy-sidebar-row[data-kuromi-live="done"]:not([data-selected="true"])::before,
      body.theme-dark[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-kuromi-live="done"]::before,
      body.dark[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-kuromi-live="done"]::before {
        content: "";
        position: absolute;
        left: 11px;
        top: 50%;
        width: 6px;
        height: 6px;
        border-radius: 999px;
        background: #e08ec0;
        pointer-events: none;
        z-index: 2;
        animation: kuromi-done-dot-pulse-dark 2.2s ease-out infinite;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="done"]:not([data-selected="true"])::after,
      body.dark .agy-sidebar-row[data-kuromi-live="done"]:not([data-selected="true"])::after,
      body.theme-dark[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-kuromi-live="done"]::after,
      body.dark[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-kuromi-live="done"]::after {
        content: "";
        position: absolute;
        inset: 0;
        z-index: 1;
        pointer-events: none;
        border-radius: inherit;
        background: linear-gradient(
          90deg,
          transparent 0%,
          rgba(224, 142, 192, 0.22) 48%,
          transparent 100%
        );
        animation: kuromi-shimmer-sweep 3.2s cubic-bezier(0.4, 0, 0.2, 1) infinite;
      }

      /* 10.8 用户已发送消息气泡（浅/深色统一库洛米柔紫圆角卡片，消除原生黑灰胶囊割裂感） */
      .agy-user-bubble-frame {
        border-radius: 13px !important;
        background-color: transparent !important;
        background-image: none !important;
      }
      .agy-user-bubble {
        border-radius: 12px !important;
        border: none !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .agy-user-bubble {
        background-color: #f1eafb !important;
        background-image: linear-gradient(180deg, rgba(244, 236, 255, 0.96) 0%, rgba(236, 227, 250, 0.92) 100%) !important;
        color: #261f36 !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.72),
          0 0 0 1px rgba(124, 92, 198, 0.16),
          0 2px 8px -4px rgba(74, 49, 138, 0.10) !important;
      }
      body.theme-dark .agy-user-bubble,
      body.dark .agy-user-bubble {
        background-color: #262036 !important;
        background-image: linear-gradient(180deg, rgba(156, 128, 224, 0.10) 0%, rgba(115, 86, 186, 0.04) 100%) !important;
        color: #f1ecf9 !important;
        box-shadow:
          inset 0 1px 0 rgba(235, 226, 255, 0.08),
          0 0 0 1px rgba(176, 148, 240, 0.18),
          0 2px 10px -4px rgba(10, 8, 18, 0.34) !important;
      }

      /* 11. 「对话中」底部输入框库洛米主题火焰动效背景（纯 GPU 合成层，不增删 DOM，不裁切浮层） */
      @keyframes kuromi-flame-tongues {
        0%, 100% {
          transform: translate3d(-1%, 0, 0) scale3d(0.99, 0.96, 1);
          opacity: 0.88;
        }
        35% {
          transform: translate3d(1.2%, -0.8%, 0) scale3d(1.01, 1.04, 1);
          opacity: 1;
        }
        70% {
          transform: translate3d(-0.6%, 0.4%, 0) scale3d(1, 0.98, 1);
          opacity: 0.92;
        }
      }

      @keyframes kuromi-flame-wisps {
        0%, 100% {
          transform: translate3d(0.8%, 0, 0) scale3d(0.99, 0.94, 1);
          opacity: 0.78;
        }
        45% {
          transform: translate3d(-1%, -1%, 0) scale3d(1.015, 1.04, 1);
          opacity: 0.98;
        }
      }

      [data-kuromi-composer="1"] {
        position: relative !important;
        isolation: isolate !important;
        transition: border-color 320ms ease, box-shadow 360ms ease !important;
      }

      [data-kuromi-composer="1"]::before {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        pointer-events: none;
        z-index: -1;
        opacity: 0;
        transition: opacity 420ms ease;
      }

      [data-kuromi-composer="1"]::after {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        pointer-events: none;
        z-index: 2;
        opacity: 0;
        transition: opacity 420ms ease;
      }

      @property --kuromi-angle {
        syntax: "<angle>";
        initial-value: 0deg;
        inherits: false;
      }

      @keyframes kuromi-beam-spin {
        to { --kuromi-angle: 360deg; }
      }

      @keyframes kuromi-veil-breathe {
        0%, 100% { transform: scaleX(0.96) translateY(6px); }
        50% { transform: scaleX(1.03) translateY(-4px); }
      }

      @keyframes kuromi-voice-ring-breathe {
        0%, 100% { opacity: 0.78; }
        50% { opacity: 1; }
      }

      #agy-kuromi-outer-flame-canvas,
      #agy-kuromi-outer-particle-canvas,
      #agy-kuromi-voice-glow-canvas,
      #agy-kuromi-frosted-rays-canvas {
        position: fixed !important;
        left: var(--kuromi-flame-left, 0px) !important;
        width: var(--kuromi-flame-width, 100vw) !important;
        bottom: var(--kuromi-flame-bottom, 8px) !important;
        height: var(--kuromi-flame-height, 300px) !important;
        border-radius: 0 0 18px 18px !important;
        pointer-events: none !important;
        z-index: 15 !important;
        opacity: 0;
        display: block !important;
        transition: opacity 420ms ease !important;
      }

      body[data-kuromi-outer-flame="1"] #agy-kuromi-outer-flame-canvas,
      body[data-kuromi-outer-flame="1"] #agy-kuromi-outer-particle-canvas,
      body[data-kuromi-outer-flame="1"] #agy-kuromi-voice-glow-canvas,
      body[data-kuromi-outer-flame="1"] #agy-kuromi-frosted-rays-canvas {
        opacity: 1 !important;
      }

      body.theme-dark #agy-kuromi-outer-flame-canvas,
      body.dark #agy-kuromi-outer-flame-canvas,
      body.theme-dark #agy-kuromi-voice-glow-canvas,
      body.dark #agy-kuromi-voice-glow-canvas,
      body.theme-dark #agy-kuromi-frosted-rays-canvas,
      body.dark #agy-kuromi-frosted-rays-canvas {
        mix-blend-mode: screen !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-outer-flame-canvas,
      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-voice-glow-canvas,
      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-frosted-rays-canvas {
        mix-blend-mode: normal !important;
      }

      #agy-kuromi-voice-ring {
        position: fixed !important;
        left: var(--kuromi-card-left, 0px) !important;
        top: var(--kuromi-card-top, 0px) !important;
        width: var(--kuromi-card-width, 0px) !important;
        height: var(--kuromi-card-height, 0px) !important;
        border-radius: calc(var(--kuromi-card-radius, 18px) + 1px) !important;
        pointer-events: none !important;
        z-index: 16 !important;
        opacity: 0;
        box-shadow:
          0 0 0 1px rgba(84, 174, 255, 0.28),
          0 0 24px -4px rgba(66, 163, 255, 0.22);
        transition: opacity 420ms ease !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-voice-ring {
        box-shadow:
          0 0 0 1px rgba(56, 170, 245, 0.26),
          0 12px 32px -16px rgba(18, 21, 28, 0.12);
      }
      body[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="voice-glow"] #agy-kuromi-voice-ring {
        opacity: 1 !important;
        animation: kuromi-voice-ring-breathe 3.6s ease-in-out infinite;
      }

      /* Embers / Apple Glow 底部氛围底光（body::after，纯展示不占交互） */
      body[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="embers"]::after {
        content: "";
        position: fixed !important;
        left: var(--kuromi-flame-left, 0px) !important;
        width: var(--kuromi-flame-width, 100vw) !important;
        bottom: var(--kuromi-flame-bottom, 8px) !important;
        height: calc(var(--kuromi-effect-range, 220px) * 0.74) !important;
        border-radius: 0 0 18px 18px !important;
        pointer-events: none !important;
        z-index: 14 !important;
        filter: blur(28px);
        opacity: min(1, calc(0.72 * var(--kuromi-effect-intensity, 1)));
        background:
          radial-gradient(ellipse 46% 82% at 50% 100%, rgba(168, 85, 247, 0.44) 0%, transparent 74%),
          radial-gradient(ellipse 68% 76% at 50% 100%, rgba(236, 72, 153, 0.24) 0%, transparent 78%);
        transition: opacity 420ms ease !important;
      }

      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="embers"]::after {
        opacity: min(1, calc(0.76 * var(--kuromi-effect-intensity, 1)));
        background:
          radial-gradient(ellipse 46% 82% at 50% 100%, rgba(192, 132, 252, 0.34) 0%, transparent 74%),
          radial-gradient(ellipse 68% 76% at 50% 100%, rgba(244, 114, 182, 0.28) 0%, transparent 78%),
          radial-gradient(ellipse 80% 68% at 50% 100%, rgba(216, 180, 254, 0.32) 0%, transparent 80%);
      }

      body[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="apple-glow"]::after {
        content: "";
        position: fixed !important;
        left: var(--kuromi-flame-left, 0px) !important;
        width: var(--kuromi-flame-width, 100vw) !important;
        bottom: var(--kuromi-flame-bottom, 8px) !important;
        height: var(--kuromi-effect-range, 220px) !important;
        border-radius: 0 0 18px 18px !important;
        pointer-events: none !important;
        z-index: 14 !important;
        filter: blur(36px);
        opacity: min(1, calc(0.68 * var(--kuromi-effect-intensity, 1)));
        background:
          radial-gradient(ellipse 36% 78% at 30% 100%, rgba(168, 85, 247, 0.42) 0%, transparent 74%),
          radial-gradient(ellipse 38% 84% at 52% 100%, rgba(232, 121, 249, 0.36) 0%, transparent 76%),
          radial-gradient(ellipse 36% 78% at 72% 100%, rgba(244, 114, 182, 0.38) 0%, transparent 74%);
        animation: kuromi-veil-breathe 4.4s ease-in-out infinite;
        transition: opacity 420ms ease !important;
      }

      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="apple-glow"]::after {
        opacity: min(1, calc(0.64 * var(--kuromi-effect-intensity, 1)));
        background:
          radial-gradient(ellipse 36% 78% at 30% 100%, rgba(168, 85, 247, 0.30) 0%, transparent 74%),
          radial-gradient(ellipse 38% 84% at 52% 100%, rgba(232, 121, 249, 0.26) 0%, transparent 76%),
          radial-gradient(ellipse 36% 78% at 72% 100%, rgba(244, 114, 182, 0.28) 0%, transparent 74%);
      }

      /* Apple Intelligence 三层流光环（固定贴合输入卡片外框） */
      #agy-kuromi-apple-rim {
        position: fixed !important;
        left: var(--kuromi-card-left, 0px) !important;
        top: var(--kuromi-card-top, 0px) !important;
        width: var(--kuromi-card-width, 0px) !important;
        height: var(--kuromi-card-height, 0px) !important;
        border-radius: var(--kuromi-card-radius, 18px) !important;
        pointer-events: none !important;
        z-index: 16 !important;
        opacity: 0;
        transition: opacity 420ms ease !important;
      }

      body[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="apple-glow"] #agy-kuromi-apple-rim {
        opacity: 1 !important;
      }

      #agy-kuromi-apple-rim .kuromi-apple-rim-beam,
      #agy-kuromi-apple-rim .kuromi-apple-rim-bloom {
        position: absolute;
        inset: -1.5px;
        border-radius: calc(var(--kuromi-card-radius, 18px) + 1.5px);
        pointer-events: none;
        background: conic-gradient(
          from var(--kuromi-angle),
          #7c3aed 0deg,
          #c084fc 68deg,
          #f5d0fe 120deg,
          #f472b6 185deg,
          #9333ea 255deg,
          #e879f9 315deg,
          #7c3aed 360deg
        );
        animation: kuromi-beam-spin 4.2s linear infinite;
      }

      #agy-kuromi-apple-rim .kuromi-apple-rim-beam {
        padding: 1.5px;
        opacity: min(1, calc(0.95 * var(--kuromi-effect-intensity, 1)));
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        -webkit-mask-composite: xor;
        mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        mask-composite: exclude;
      }

      #agy-kuromi-apple-rim .kuromi-apple-rim-bloom {
        inset: -6px;
        border-radius: calc(var(--kuromi-card-radius, 18px) + 6px);
        filter: blur(15px);
        opacity: min(1, calc(0.55 * var(--kuromi-effect-intensity, 1)));
      }

      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-apple-rim .kuromi-apple-rim-beam,
      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-apple-rim .kuromi-apple-rim-bloom {
        background: conic-gradient(
          from var(--kuromi-angle),
          #8b5cf6 0deg,
          #d946ef 70deg,
          #fb7185 130deg,
          #a855f7 195deg,
          #f472b6 260deg,
          #7c3aed 315deg,
          #8b5cf6 360deg
        );
      }

      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-apple-rim .kuromi-apple-rim-bloom {
        opacity: min(1, calc(0.46 * var(--kuromi-effect-intensity, 1)));
      }

      /* 11.1 库洛米运行态输入框边界光晕（补齐浅色主题 + 深色主题） */
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.theme-light:not(.dark):not(.theme-dark) [data-main-content-body] [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        z-index: 13 !important;
        border-color: rgba(147, 51, 234, 0.56) !important;
        box-shadow:
          inset 0 -16px 26px -10px rgba(168, 85, 247, 0.24),
          0 8px 24px -8px rgba(147, 51, 234, 0.28),
          0 0 0 1px rgba(236, 72, 153, 0.22) !important;
      }

      body.theme-dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.theme-dark [data-main-content-body] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.dark [data-main-content-body] [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        z-index: 13 !important;
        border-color: rgba(232, 121, 249, 0.68) !important;
        box-shadow:
          inset 0 -20px 32px -10px rgba(217, 70, 239, 0.46),
          0 10px 30px -8px rgba(168, 85, 247, 0.54),
          0 0 0 1px rgba(244, 114, 182, 0.30) !important;
      }

      body.theme-dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before,
      body.dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before {
        opacity: 0.96;
        background-repeat: no-repeat;
        background-position: 6% 100%, 28% 100%, 50% 100%, 72% 100%, 94% 100%;
        background-size: 30% 90%, 34% 104%, 38% 114%, 34% 100%, 28% 82%;
        transform-origin: 50% 100%;
        will-change: transform, opacity;
        background-image:
          radial-gradient(ellipse 68% 92% at 50% 100%, rgba(168, 85, 247, 0.72) 0%, rgba(109, 40, 217, 0.34) 48%, transparent 80%),
          radial-gradient(ellipse 56% 96% at 50% 100%, rgba(232, 121, 249, 0.60) 0%, rgba(147, 51, 234, 0.28) 48%, transparent 80%),
          radial-gradient(ellipse 62% 100% at 50% 100%, rgba(244, 114, 182, 0.64) 0%, rgba(168, 85, 247, 0.30) 48%, transparent 82%),
          radial-gradient(ellipse 54% 94% at 50% 100%, rgba(192, 132, 252, 0.62) 0%, rgba(126, 34, 206, 0.28) 46%, transparent 80%),
          radial-gradient(ellipse 64% 90% at 50% 100%, rgba(139, 92, 246, 0.64) 0%, rgba(91, 33, 182, 0.28) 46%, transparent 80%);
        animation: kuromi-flame-tongues 2.1s ease-in-out infinite;
      }

      body.theme-dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after,
      body.dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after {
        mix-blend-mode: screen;
        background-repeat: no-repeat;
        background-position: 16% 100%, 40% 100%, 62% 100%, 84% 100%;
        background-size: 32% 76%, 40% 96%, 36% 90%, 30% 72%;
        transform-origin: 50% 100%;
        will-change: transform, opacity;
        background-image:
          radial-gradient(ellipse 62% 76% at 50% 100%, rgba(232, 121, 249, 0.42) 0%, rgba(168, 85, 247, 0.16) 46%, transparent 74%),
          radial-gradient(ellipse 56% 84% at 50% 100%, rgba(245, 208, 254, 0.36) 0%, rgba(244, 114, 182, 0.24) 34%, transparent 72%),
          radial-gradient(ellipse 58% 78% at 50% 100%, rgba(192, 132, 252, 0.40) 0%, rgba(147, 51, 234, 0.16) 46%, transparent 74%),
          radial-gradient(ellipse 64% 72% at 50% 100%, rgba(244, 114, 182, 0.38) 0%, rgba(109, 40, 217, 0.14) 46%, transparent 74%);
        animation: kuromi-flame-wisps 3.1s ease-in-out infinite;
      }

      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before {
        opacity: 0.88;
        background-repeat: no-repeat;
        background-position: 6% 100%, 28% 100%, 50% 100%, 72% 100%, 94% 100%;
        background-size: 30% 90%, 34% 104%, 38% 114%, 34% 100%, 28% 82%;
        transform-origin: 50% 100%;
        will-change: transform, opacity;
        background-image:
          radial-gradient(ellipse 68% 92% at 50% 100%, rgba(168, 85, 247, 0.32) 0%, rgba(216, 180, 254, 0.14) 52%, transparent 80%),
          radial-gradient(ellipse 56% 96% at 50% 100%, rgba(244, 114, 182, 0.30) 0%, rgba(232, 121, 249, 0.14) 52%, transparent 80%),
          radial-gradient(ellipse 62% 100% at 50% 100%, rgba(232, 121, 249, 0.28) 0%, rgba(192, 132, 252, 0.12) 52%, transparent 82%),
          radial-gradient(ellipse 54% 94% at 50% 100%, rgba(147, 51, 234, 0.28) 0%, transparent 78%),
          radial-gradient(ellipse 64% 90% at 50% 100%, rgba(217, 70, 239, 0.26) 0%, transparent 78%);
        animation: kuromi-flame-tongues 2.1s ease-in-out infinite;
      }

      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after {
        mix-blend-mode: normal;
        opacity: 0.78;
        background-repeat: no-repeat;
        background-position: 16% 100%, 40% 100%, 62% 100%, 84% 100%;
        background-size: 32% 76%, 40% 96%, 36% 90%, 30% 72%;
        transform-origin: 50% 100%;
        will-change: transform, opacity;
        background-image:
          radial-gradient(ellipse 62% 76% at 50% 100%, rgba(232, 121, 249, 0.24) 0%, transparent 74%),
          radial-gradient(ellipse 56% 84% at 50% 100%, rgba(244, 114, 182, 0.26) 0%, rgba(216, 180, 254, 0.12) 40%, transparent 72%),
          radial-gradient(ellipse 58% 78% at 50% 100%, rgba(192, 132, 252, 0.22) 0%, transparent 74%),
          radial-gradient(ellipse 64% 72% at 50% 100%, rgba(244, 114, 182, 0.20) 0%, transparent 74%);
        animation: kuromi-flame-wisps 3.1s ease-in-out infinite;
      }

      /* 语音模式氛围光启用时，输入框内部转为克制的冰蓝呼吸辉光以与外部氛围场统一 */
      body.theme-dark[data-kuromi-outer-effect="voice-glow"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.dark[data-kuromi-outer-effect="voice-glow"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        border-color: rgba(120, 196, 255, 0.42) !important;
        box-shadow:
          inset 0 1px 0 rgba(190, 226, 255, 0.14),
          0 0 0 1px rgba(66, 163, 255, 0.16),
          0 12px 30px -10px rgba(32, 118, 224, 0.34) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-effect="voice-glow"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        border-color: rgba(56, 170, 245, 0.40) !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.72),
          0 0 0 1px rgba(56, 170, 245, 0.16),
          0 10px 26px -10px rgba(40, 140, 230, 0.18) !important;
      }
      body[data-kuromi-outer-effect="voice-glow"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before {
        opacity: 0.72;
        background-position: 50% 0%;
        background-size: 100% 100%;
        background-image:
          radial-gradient(ellipse 74% 58% at 50% 0%, rgba(92, 182, 255, 0.22) 0%, rgba(40, 120, 230, 0.08) 52%, transparent 82%);
        animation: kuromi-voice-ring-breathe 3.6s ease-in-out infinite;
      }
      body[data-kuromi-outer-effect="voice-glow"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after {
        opacity: 0 !important;
        animation: none !important;
      }

      /* 磨砂光束动效启用时，输入框转为深空磨砂琉璃微光描边，与扇形钴蓝暖银光束统一 */
      body.theme-dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.theme-dark[data-kuromi-outer-effect="frosted-rays"] [data-main-content-body] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.dark[data-kuromi-outer-effect="frosted-rays"] [data-main-content-body] [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        border-color: rgba(140, 196, 255, 0.22) !important;
        backdrop-filter: blur(20px) saturate(1.25) !important;
        -webkit-backdrop-filter: blur(20px) saturate(1.25) !important;
        box-shadow:
          inset 0 1px 0 rgba(196, 226, 255, 0.14),
          inset 0 -1px 0 rgba(59, 130, 246, 0.22),
          0 12px 32px -8px rgba(2, 6, 18, 0.78),
          0 2px 18px -4px rgba(37, 99, 235, 0.24) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-effect="frosted-rays"] [data-main-content-body] [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        border-color: rgba(59, 130, 246, 0.22) !important;
        backdrop-filter: blur(16px) saturate(1.18) !important;
        -webkit-backdrop-filter: blur(16px) saturate(1.18) !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.90),
          0 10px 26px -10px rgba(37, 99, 235, 0.16) !important;
      }
      body[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before,
      body.theme-dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before,
      body.dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before,
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before,
      body[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after,
      body.theme-dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after,
      body.dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after,
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after {
        opacity: 0 !important;
        background-image: none !important;
        animation: none !important;
      }
      /* 消除深/浅色主卡片底部原生 var(--background) 48px 渐隐遮罩在动态背景上导致的水平色差线，改由透明 mask 羽化滚动文字 */
      [data-main-content-body]:has(> #${BACKDROP_CANVAS_ID}) .absolute.bottom-0.pointer-events-none[style*="var(--background)"] {
        background: none !important;
        background-image: none !important;
        opacity: 0 !important;
      }
      [data-main-content-body]:has(> #${BACKDROP_CANVAS_ID}) .relative:has(> .absolute.bottom-0.pointer-events-none[style*="var(--background)"]) {
        -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 28px), transparent 100%);
        mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 28px), transparent 100%);
      }
      #${BACKDROP_CANVAS_ID} {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        pointer-events: none !important;
        z-index: 0 !important;
        border-radius: inherit !important;
        display: block !important;
      }
      body[data-kuromi-settings-view="1"] #${BACKDROP_CANVAS_ID},
      body[data-agy-kuromi-suite-active="true"] #${BACKDROP_CANVAS_ID},
      [data-main-content-body][data-has-browser-hole="true"] #${BACKDROP_CANVAS_ID} {
        display: none !important;
      }
      [data-main-content-body]:has(> #${BACKDROP_CANVAS_ID}) > :not(#${BACKDROP_CANVAS_ID}) {
        position: relative;
        z-index: 1;
      }
      ${buildIdleDitherStyles()}
      ${buildComposerSnowStyles()}
    `;
  }

  function buildClaudeStyles() {
    return `
      /* === KuroGravity · Claude Architectural Theme (Warm Alabaster Light & Warm Charcoal Dark) === */
      [data-kuromi-hidden-appearance="1"],
      [data-kuromi-hidden-usage="1"],
      [data-testid="model-selector-plan-footer"],
      [data-testid="model-selector-view-usage"] {
        display: none !important;
      }

      /* 1. 浅色模式 (Warm Parchment & Ivory Vellum) */
      body.theme-light:not(.dark):not(.theme-dark) {
        --background: #eee7da !important;
        --color-background: #eee7da !important;
        --content: #eee7da !important;
        --shell: #e4dbca !important;
        --shell-canvas: #e4dbca !important;
        --onyx-frame: #e4dbca !important;
        --sidebar: #e4dbca !important;
        --color-sidebar: #e4dbca !important;
        --sidebar-foreground: #2a231c !important;
        --sidebar-muted: rgba(54, 38, 22, 0.065) !important;
        --color-sidebar-muted: rgba(54, 38, 22, 0.065) !important;
        --sidebar-secondary: #f6efe3 !important;
        --color-sidebar-secondary: #f6efe3 !important;
        --onyx-selected: #f6efe3 !important;
        --onyx-raised: #f6efe3 !important;
        --onyx-well: #e6dece !important;
        --onyx-key: #ddd3c0 !important;
        --card: #f6efe3 !important;
        --color-card: #f6efe3 !important;
        --card-border: rgba(54, 38, 22, 0.13) !important;
        --color-card-border: rgba(54, 38, 22, 0.13) !important;
        --popover: #f6efe3 !important;
        --color-popover: #f6efe3 !important;
        --glass: #f6efe3 !important;
        --glass-border: rgba(54, 38, 22, 0.12) !important;
        --glass-highlight: rgba(255, 250, 240, 0.65) !important;
        --secondary: #e2d8c5 !important;
        --color-secondary: #e2d8c5 !important;
        --secondary-foreground: #201a14 !important;
        --color-secondary-foreground: #201a14 !important;
        --muted: #e6dece !important;
        --color-muted: #e6dece !important;
        --foreground: #201a14 !important;
        --color-foreground: #201a14 !important;
        --muted-foreground: #5b5044 !important;
        --color-muted-foreground: #5b5044 !important;
        --placeholder: #8a7d6c !important;
        --border: rgba(54, 38, 22, 0.12) !important;
        --color-border: rgba(54, 38, 22, 0.12) !important;
        --primary: #b8502b !important;
        --color-primary: #b8502b !important;
        --cta: #b8502b !important;
        --primary-foreground: #fdf9f2 !important;
        --color-primary-foreground: #fdf9f2 !important;
        --cta-foreground: #fdf9f2 !important;
        --ring: rgba(184, 80, 43, 0.36) !important;
      }

      /* 2. 深色模式 (Warm Charcoal) */
      body.theme-dark,
      body.dark {
        --background: #141413 !important;
        --color-background: #141413 !important;
        --content: #141413 !important;
        --shell: #10100f !important;
        --shell-canvas: #10100f !important;
        --onyx-frame: #10100f !important;
        --sidebar: #10100f !important;
        --color-sidebar: #10100f !important;
        --sidebar-foreground: #e8e3da !important;
        --sidebar-muted: rgba(255, 255, 255, 0.05) !important;
        --color-sidebar-muted: rgba(255, 255, 255, 0.05) !important;
        --sidebar-secondary: rgba(255, 255, 255, 0.065) !important;
        --color-sidebar-secondary: rgba(255, 255, 255, 0.065) !important;
        --onyx-selected: #1e1d1b !important;
        --onyx-raised: #1b1a18 !important;
        --onyx-well: #100f0e !important;
        --onyx-key: #22201d !important;
        --card: #1b1a18 !important;
        --color-card: #1b1a18 !important;
        --card-border: rgba(245, 240, 230, 0.10) !important;
        --color-card-border: rgba(245, 240, 230, 0.10) !important;
        --popover: #1b1a18 !important;
        --color-popover: #1b1a18 !important;
        --glass: #1b1a18 !important;
        --glass-border: rgba(245, 240, 230, 0.10) !important;
        --glass-highlight: rgba(255, 248, 235, 0.04) !important;
        --secondary: #22201d !important;
        --color-secondary: #22201d !important;
        --secondary-foreground: #f2efe9 !important;
        --color-secondary-foreground: #f2efe9 !important;
        --muted: #22201d !important;
        --color-muted: #22201d !important;
        --foreground: #f2efe9 !important;
        --color-foreground: #f2efe9 !important;
        --muted-foreground: #a39e93 !important;
        --color-muted-foreground: #a39e93 !important;
        --placeholder: #787268 !important;
        --border: rgba(245, 240, 230, 0.09) !important;
        --color-border: rgba(245, 240, 230, 0.09) !important;
        --primary: #c25934 !important;
        --color-primary: #c25934 !important;
        --cta: #c25934 !important;
        --primary-foreground: #fdf9f2 !important;
        --color-primary-foreground: #fdf9f2 !important;
        --cta-foreground: #fdf9f2 !important;
        --ring: rgba(217, 119, 87, 0.42) !important;
      }

      /* 3. 平铺建筑感工作台布局（零毛玻璃模糊，贴边直角主画布，纤细 1px 暖色调分割线） */
      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]),
      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]) #root,
      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]) .agy-shell:not([data-has-browser-hole="true"]),
      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) {
        background-color: #e4dbca !important;
        background-image: none !important;
      }
      body.theme-dark:not([data-has-browser-hole="true"]),
      body.dark:not([data-has-browser-hole="true"]),
      body.theme-dark:not([data-has-browser-hole="true"]) #root,
      body.dark:not([data-has-browser-hole="true"]) #root,
      body.theme-dark:not([data-has-browser-hole="true"]) .agy-shell:not([data-has-browser-hole="true"]),
      body.dark:not([data-has-browser-hole="true"]) .agy-shell:not([data-has-browser-hole="true"]),
      body.theme-dark:not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]),
      body.dark:not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) {
        background-color: #10100f !important;
        background-image: none !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) [data-testid="title-menu-bar"]:not([data-has-browser-hole="true"]) {
        background-color: #e4dbca !important;
        background-image: none !important;
        border-bottom: 1px solid rgba(54, 38, 22, 0.11) !important;
      }
      body.theme-dark [data-testid="title-menu-bar"]:not([data-has-browser-hole="true"]),
      body.dark [data-testid="title-menu-bar"]:not([data-has-browser-hole="true"]) {
        background-color: #10100f !important;
        background-image: none !important;
        border-bottom: 1px solid rgba(245, 240, 230, 0.08) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"]:not([data-has-browser-hole="true"]) {
        background-color: #e4dbca !important;
        background-image: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        border-right: 1px solid rgba(54, 38, 22, 0.11) !important;
        color: #201a14 !important;
      }
      body.theme-dark .agy-inset-shell [role="navigation"]:not([data-has-browser-hole="true"]),
      body.dark .agy-inset-shell [role="navigation"]:not([data-has-browser-hole="true"]) {
        background-color: #10100f !important;
        background-image: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        border-right: 1px solid rgba(245, 240, 230, 0.08) !important;
        color: #e8e3da !important;
      }

      body .agy-inset-shell [role="navigation"] .bg-sidebar,
      body .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id],
      body .agy-inset-shell [role="navigation"] [data-testid="pinned-section-header"],
      body .agy-inset-shell [role="navigation"] [data-testid="project-header"] {
        background-color: transparent !important;
        background-image: none !important;
        box-shadow: none !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"] [data-testid="project-header"],
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id] {
        color: #5b5044 !important;
      }
      body.theme-dark .agy-inset-shell [role="navigation"] [data-testid="project-header"],
      body.dark .agy-inset-shell [role="navigation"] [data-testid="project-header"],
      body.theme-dark .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id],
      body.dark .agy-inset-shell [role="navigation"] [data-sidebar-section-drop-id] {
        color: #969084 !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell:not([data-has-browser-hole="true"]) [data-split-sash="true"] {
        background-color: rgba(54, 38, 22, 0.12) !important;
        background-image: none !important;
      }
      body.theme-dark .agy-inset-shell:not([data-has-browser-hole="true"]) [data-split-sash="true"],
      body.dark .agy-inset-shell:not([data-has-browser-hole="true"]) [data-split-sash="true"] {
        background-color: rgba(245, 240, 230, 0.08) !important;
        background-image: none !important;
      }

      body.theme-light:not(.dark):not(.theme-dark):not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) .agy-sheet[data-sheet-inset]:not([data-has-browser-hole="true"]) {
        --shell: #eee7da !important;
        --shell-canvas: #eee7da !important;
        --onyx-frame: #eee7da !important;
        --sidebar: #eee7da !important;
        --color-sidebar: #eee7da !important;
        background-color: #eee7da !important;
        background-image: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      body.theme-dark:not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) .agy-sheet[data-sheet-inset]:not([data-has-browser-hole="true"]),
      body.dark:not([data-has-browser-hole="true"]) .agy-inset-shell:not([data-has-browser-hole="true"]) .agy-sheet[data-sheet-inset]:not([data-has-browser-hole="true"]) {
        --shell: #141413 !important;
        --shell-canvas: #141413 !important;
        --onyx-frame: #141413 !important;
        --sidebar: #141413 !important;
        --color-sidebar: #141413 !important;
        background-color: #141413 !important;
        background-image: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }

      .agy-sheet[data-sheet-inset] [data-main-content-body]:not([data-has-browser-hole="true"]),
      .agy-inset-shell [data-side-panel-body]:not([data-has-browser-hole="true"]) {
        margin: 0 !important;
        width: 100% !important;
        max-height: 100% !important;
        border-radius: 0 !important;
        border: 0 !important;
        box-shadow: none !important;
        box-sizing: border-box !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .agy-sheet[data-sheet-inset] [data-main-content-body]:not([data-has-browser-hole="true"]),
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [data-side-panel-body]:not([data-has-browser-hole="true"]) {
        background-color: #eee7da !important;
        background-image: none !important;
      }
      body.theme-dark .agy-sheet[data-sheet-inset] [data-main-content-body]:not([data-has-browser-hole="true"]),
      body.dark .agy-sheet[data-sheet-inset] [data-main-content-body]:not([data-has-browser-hole="true"]),
      body.theme-dark .agy-inset-shell [data-side-panel-body]:not([data-has-browser-hole="true"]),
      body.dark .agy-inset-shell [data-side-panel-body]:not([data-has-browser-hole="true"]) {
        background-color: #141413 !important;
        background-image: none !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell .agy-sheet[data-sheet-inset] [data-main-content-header]:not([data-has-browser-hole="true"]),
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell .agy-sheet[data-sheet-inset] [data-side-panel-strip]:not([data-has-browser-hole="true"]) {
        --shell: #eee7da !important;
        --shell-canvas: #eee7da !important;
        --onyx-frame: #eee7da !important;
        --sidebar: #eee7da !important;
        --color-sidebar: #eee7da !important;
        background-color: #eee7da !important;
        background-image: none !important;
        backdrop-filter: none !important;
        border-bottom: 1px solid rgba(54, 38, 22, 0.09) !important;
      }
      body.theme-dark .agy-inset-shell .agy-sheet[data-sheet-inset] [data-main-content-header]:not([data-has-browser-hole="true"]),
      body.dark .agy-inset-shell .agy-sheet[data-sheet-inset] [data-main-content-header]:not([data-has-browser-hole="true"]),
      body.theme-dark .agy-inset-shell .agy-sheet[data-sheet-inset] [data-side-panel-strip]:not([data-has-browser-hole="true"]),
      body.dark .agy-inset-shell .agy-sheet[data-sheet-inset] [data-side-panel-strip]:not([data-has-browser-hole="true"]) {
        --shell: #141413 !important;
        --shell-canvas: #141413 !important;
        --onyx-frame: #141413 !important;
        --sidebar: #141413 !important;
        --color-sidebar: #141413 !important;
        background-color: #141413 !important;
        background-image: none !important;
        backdrop-filter: none !important;
        border-bottom: 1px solid rgba(245, 240, 230, 0.07) !important;
      }
      [data-testid="window-controls-reserve"],
      [data-testid="legacy-window-controls-reserve"],
      [data-testid="right-cluster-fade"],
      .agy-inset-shell > .absolute.right-0:has([data-testid="window-controls-reserve"]),
      .agy-inset-shell > .absolute.right-0:has([data-testid="window-controls-reserve"]) > :not(button):not([role="button"]),
      .agy-inset-shell > .absolute.right-0:has([data-testid="toggle-aux-sidebar"]) > :not(button):not([role="button"]),
      [data-kuromi-header-chrome="1"],
      [data-kuromi-header-chrome-btn="1"]:not(:hover):not(:active):not([aria-pressed="true"]):not([aria-expanded="true"]),
      [data-main-content-header] :is(.bg-shell, .bg-sidebar, [class*="bg-[var(--shell"], [class*="bg-[var(--onyx-frame"], [class*="bg-[var(--sidebar"]),
      [data-side-panel-strip] :is(.bg-shell, .bg-sidebar, [class*="bg-[var(--shell"], [class*="bg-[var(--onyx-frame"], [class*="bg-[var(--sidebar"]) {
        background-color: transparent !important;
        background-image: none !important;
        box-shadow: none !important;
      }

      /* 消除主区域底部原生实色遮罩条导致的水平割裂线，改为纯透遮罩 */
      [data-main-content-body] .absolute.bottom-0.pointer-events-none[style*="var(--background)"] {
        background: none !important;
        background-image: none !important;
        opacity: 0 !important;
      }
      [data-main-content-body] .relative:has(> .absolute.bottom-0.pointer-events-none[style*="var(--background)"]) {
        -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 26px), transparent 100%);
        mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 26px), transparent 100%);
      }

      body.theme-light:not(.dark):not(.theme-dark) [data-testid="sidecar-iframe-slot"] {
        background-color: #eee7da !important;
        border-radius: 6px !important;
      }
      body.theme-dark [data-testid="sidecar-iframe-slot"],
      body.dark [data-testid="sidecar-iframe-slot"] {
        background-color: #141413 !important;
        border-radius: 6px !important;
      }

      /* 4. 极简透明「+ 新建对话」按钮（对齐 Claude Desktop 克制美学） */
      body.theme-light:not(.dark):not(.theme-dark) [data-testid="new-conversation-button"] {
        background-color: transparent !important;
        background-image: none !important;
        color: #201a14 !important;
        border: 1px solid rgba(54, 38, 22, 0.13) !important;
        border-radius: 6px !important;
        box-shadow: none !important;
        transition: background-color 140ms ease, border-color 140ms ease !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-testid="new-conversation-button"]:hover {
        background-color: rgba(54, 38, 22, 0.065) !important;
        border-color: rgba(184, 80, 43, 0.36) !important;
      }
      body.theme-dark [data-testid="new-conversation-button"],
      body.dark [data-testid="new-conversation-button"] {
        background-color: transparent !important;
        background-image: none !important;
        color: #f2efe9 !important;
        border: 1px solid rgba(245, 240, 230, 0.10) !important;
        border-radius: 6px !important;
        box-shadow: none !important;
        transition: background-color 140ms ease, border-color 140ms ease !important;
      }
      body.theme-dark [data-testid="new-conversation-button"]:hover,
      body.dark [data-testid="new-conversation-button"]:hover {
        background-color: #22201d !important;
        border-color: rgba(217, 119, 87, 0.38) !important;
      }

      /* 5. 侧边栏会话列表：直角微圆 6px、2px 竖条指示灯、Glide Pill 滑移、运行中暖色流光与轨道加载环 */
      .agy-sidebar-row {
        position: relative !important;
        border-radius: 6px !important;
        --row-bg: transparent !important;
        transition: background-color 140ms ease, color 140ms ease !important;
      }
      .agy-sidebar-row .agy-row-actions,
      .agy-sidebar-row .agy-row-actions::before,
      .agy-sidebar-row .agy-row-actions::after,
      .agy-sidebar-row div:has(> button),
      .agy-sidebar-row span:has(> button),
      .agy-sidebar-row > div:has(button),
      .agy-sidebar-row > div:has(button) > div,
      .agy-sidebar-row button:not(:hover) {
        background-color: transparent !important;
        background-image: none !important;
        box-shadow: none !important;
      }
      .agy-sidebar-row .agy-row-actions::before,
      .agy-sidebar-row .agy-row-actions::after {
        content: none !important;
        display: none !important;
      }
      .agy-sidebar-row:has(.agy-row-actions):hover > div.grow,
      .agy-sidebar-row:has(.agy-row-actions):focus-within > div.grow {
        -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 58px), transparent calc(100% - 4px));
        mask-image: linear-gradient(to right, #000 calc(100% - 58px), transparent calc(100% - 4px));
      }

      [data-testid="sidebar-navigation-items"] :is(a, button) {
        position: relative !important;
        border-radius: 6px !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):not([data-kuromi-live="done"]):hover,
      body.theme-light:not(.dark):not(.theme-dark) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):not(.bg-sidebar-secondary):hover,
      body.theme-light:not(.dark):not(.theme-dark) .agy-inset-shell [role="navigation"] [data-testid="project-header"]:hover {
        background-color: rgba(54, 38, 22, 0.065) !important;
        border-radius: 6px !important;
      }
      body.theme-dark .agy-sidebar-row:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):not([data-kuromi-live="done"]):hover,
      body.dark .agy-sidebar-row:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"]):not([data-kuromi-live="done"]):hover,
      body.theme-dark [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):not(.bg-sidebar-secondary):hover,
      body.dark [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):not(.bg-sidebar-secondary):hover,
      body.theme-dark .agy-inset-shell [role="navigation"] [data-testid="project-header"]:hover,
      body.dark .agy-inset-shell [role="navigation"] [data-testid="project-header"]:hover {
        background-color: rgba(255, 255, 255, 0.05) !important;
        border-radius: 6px !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row button:hover,
      body.theme-light:not(.dark):not(.theme-dark) [data-testid="title-menu-bar-item"]:hover,
      body.theme-light:not(.dark):not(.theme-dark) [data-main-content-header] button:hover {
        background-color: rgba(54, 38, 22, 0.08) !important;
        border-radius: 6px !important;
      }
      body.theme-dark .agy-sidebar-row button:hover,
      body.dark .agy-sidebar-row button:hover,
      body.theme-dark [data-testid="title-menu-bar-item"]:hover,
      body.dark [data-testid="title-menu-bar-item"]:hover,
      body.theme-dark [data-main-content-header] button:hover,
      body.dark [data-main-content-header] button:hover {
        background-color: rgba(255, 255, 255, 0.075) !important;
        border-radius: 6px !important;
      }

      /* 恢复工作区会话行与 Show More 按钮全宽（抵消新版外层 pl-5 造成的左侧短一截） */
      [role="navigation"] .pl-5:has(.agy-sidebar-row),
      [role="navigation"] .pl-5:has(.agy-sidebar-row) ~ .pl-5:has(> button) {
        padding-left: 0 !important;
      }
      [role="navigation"] .pl-5:has(.agy-sidebar-row) .agy-sidebar-row:not([data-pill-rail="true"]),
      [role="navigation"] .pl-5:has(.agy-sidebar-row) ~ .pl-5 > button {
        padding-left: 28px !important;
      }

      /* 选中会话行 & 侧栏导航激活项：暖象牙抬升面 + 左侧 2px 陶釉暖光竖条 */
      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"],
      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):is(.bg-sidebar-secondary, [aria-current="page"], [data-active="true"]) {
        background-color: #f6efe3 !important;
        color: #201a14 !important;
        font-weight: 500;
        box-shadow: 0 1px 2px rgba(54, 38, 22, 0.07), inset 0 0 0 1px rgba(54, 38, 22, 0.10) !important;
      }
      body.theme-dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"],
      body.dark:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"],
      body.theme-dark:not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):is(.bg-sidebar-secondary, [aria-current="page"], [data-active="true"]),
      body.dark:not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):is(.bg-sidebar-secondary, [aria-current="page"], [data-active="true"]) {
        background-color: rgba(255, 255, 255, 0.065) !important;
        color: #f2efe9 !important;
        font-weight: 500;
        box-shadow: inset 0 0 0 1px rgba(245, 240, 230, 0.08) !important;
      }
      body:not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"]:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"])::before,
      body:not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):is(.bg-sidebar-secondary, [aria-current="page"], [data-active="true"])::before {
        content: "";
        position: absolute;
        left: 4px;
        top: 7px;
        bottom: 7px;
        width: 2px;
        border-radius: 999px;
        background: linear-gradient(180deg, #f0a37e 0%, #d97757 100%);
        box-shadow: 0 0 8px rgba(217, 119, 87, 0.48);
        pointer-events: none;
        z-index: 2;
      }
      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) .agy-sidebar-row[data-selected="true"]:not([data-kuromi-live="running"]):not([data-kuromi-live="waiting"])::before,
      body.theme-light:not(.dark):not(.theme-dark):not([data-agy-kuromi-suite-active="true"]) [data-testid="sidebar-navigation-items"] :is(a, button):not([data-testid="new-conversation-button"]):not(#agy-kuromi-suite-nav):is(.bg-sidebar-secondary, [aria-current="page"], [data-active="true"])::before {
        background: linear-gradient(180deg, #d97757 0%, #b54d28 100%);
        box-shadow: 0 0 6px rgba(194, 89, 52, 0.34);
      }

      /* Glide Pill 滑移残影覆盖层 */
      #${CLAUDE_GLIDE_PILL_ID} {
        position: fixed;
        pointer-events: none;
        z-index: 6;
        border-radius: 6px;
        box-sizing: border-box;
      }
      #${CLAUDE_GLIDE_PILL_ID} .claude-glide-accent-bar {
        position: absolute;
        left: 4px;
        top: 7px;
        bottom: 7px;
        width: 2px;
        border-radius: 999px;
        background: linear-gradient(180deg, #f0a37e 0%, #d97757 100%);
        box-shadow: 0 0 8px rgba(217, 119, 87, 0.55);
      }

      [data-kuromi-hidden-dot="1"] {
        display: none !important;
      }

      /* 运行 / 等待 / 完成 行态：水平暖橙水洗渐变 + 2px 渐亮竖条 + 轨道加载旋转环 */
      @keyframes claude-orbit-spin {
        to { transform: rotate(360deg); }
      }
      @keyframes claude-running-bar-pulse {
        0%, 100% {
          opacity: 0.58;
          transform: scaleY(0.92);
        }
        50% {
          opacity: 1;
          transform: scaleY(1);
        }
      }
      @keyframes claude-shimmer-sweep {
        0% { transform: translateX(-140%) skewX(-18deg); }
        100% { transform: translateX(240%) skewX(-18deg); }
      }

      .agy-sidebar-row[data-kuromi-live="running"],
      .agy-sidebar-row[data-kuromi-live="waiting"] {
        position: relative !important;
        overflow: hidden !important;
      }
      body.theme-dark .agy-sidebar-row[data-kuromi-live="running"],
      body.dark .agy-sidebar-row[data-kuromi-live="running"] {
        background-image: linear-gradient(90deg, rgba(217, 119, 87, 0.14) 0%, rgba(240, 163, 126, 0.04) 55%, transparent 100%) !important;
        box-shadow: inset 0 0 0 1px rgba(217, 119, 87, 0.24) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="running"] {
        background-image: linear-gradient(90deg, rgba(194, 89, 52, 0.12) 0%, rgba(217, 119, 87, 0.04) 55%, transparent 100%) !important;
        box-shadow: inset 0 0 0 1px rgba(194, 89, 52, 0.24) !important;
      }
      .agy-sidebar-row[data-kuromi-live="running"]::before {
        content: "";
        position: absolute;
        left: 4px;
        top: 6px;
        bottom: 6px;
        width: 2px;
        border-radius: 999px;
        background: linear-gradient(180deg, #f5c69e 0%, #d97757 100%);
        box-shadow: 0 0 8px rgba(217, 119, 87, 0.52);
        animation: claude-running-bar-pulse 1.6s ease-in-out infinite;
        pointer-events: none;
        z-index: 2;
      }
      .agy-sidebar-row[data-kuromi-live="running"]::after {
        content: "";
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 1;
        border-radius: inherit;
        background: linear-gradient(90deg, transparent 0%, rgba(240, 163, 126, 0.18) 48%, transparent 100%);
        animation: claude-shimmer-sweep 2.2s cubic-bezier(0.4, 0, 0.2, 1) infinite;
      }

      body.theme-dark .agy-sidebar-row[data-kuromi-live="waiting"],
      body.dark .agy-sidebar-row[data-kuromi-live="waiting"] {
        background-image: linear-gradient(90deg, rgba(245, 158, 11, 0.12) 0%, rgba(251, 191, 36, 0.03) 55%, transparent 100%) !important;
        box-shadow: inset 0 0 0 1px rgba(245, 158, 11, 0.26) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .agy-sidebar-row[data-kuromi-live="waiting"] {
        background-image: linear-gradient(90deg, rgba(217, 119, 6, 0.11) 0%, rgba(245, 158, 11, 0.03) 55%, transparent 100%) !important;
        box-shadow: inset 0 0 0 1px rgba(217, 119, 6, 0.28) !important;
      }
      .agy-sidebar-row[data-kuromi-live="waiting"]::before {
        content: "";
        position: absolute;
        left: 4px;
        top: 6px;
        bottom: 6px;
        width: 2px;
        border-radius: 999px;
        background: linear-gradient(180deg, #fcd34d 0%, #d97706 100%);
        pointer-events: none;
        z-index: 2;
      }

      .agy-sidebar-row[data-kuromi-live="done"]:not([data-selected="true"]),
      body[data-agy-kuromi-suite-active="true"] .agy-sidebar-row[data-kuromi-live="done"] {
        background-image: linear-gradient(90deg, rgba(217, 119, 87, 0.10) 0%, transparent 65%) !important;
        box-shadow: inset 2px 0 0 0 #d97757, inset 0 0 0 1px rgba(217, 119, 87, 0.22) !important;
      }

      /* 轨道圆环加载器（替代默认旋转器视觉） */
      .agy-sidebar-row [data-testid="status-loading-spinner"] {
        position: relative !important;
        width: 14px !important;
        height: 14px !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        border-radius: 999px !important;
        background: transparent !important;
      }
      .agy-sidebar-row [data-testid="status-loading-spinner"] > * {
        opacity: 0 !important;
      }
      .agy-sidebar-row [data-testid="status-loading-spinner"]::before {
        content: "";
        position: absolute;
        inset: 1px;
        border-radius: 999px;
        border: 1.5px solid rgba(217, 119, 87, 0.22);
        border-top-color: #d97757;
        animation: claude-orbit-spin 0.9s linear infinite;
      }
      .agy-sidebar-row [data-testid="status-loading-spinner"]::after {
        content: "";
        position: absolute;
        width: 4px;
        height: 4px;
        border-radius: 999px;
        background: #f0a37e;
        box-shadow: 0 0 6px rgba(217, 119, 87, 0.75);
      }

      /* 6. 对话输入卡片、发送按钮、气泡、代码块与浮层弹窗（利落建筑棱角） */
      .surface-composer,
      [data-kuromi-composer-dock="1"] .surface-composer {
        border-radius: 11px !important;
        background-color: transparent !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .surface-composer,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-composer-dock="1"] .surface-composer {
        box-shadow: 0 0 0 3px #e6dece, 0 0 0 4px rgba(54, 38, 22, 0.09), 0 10px 24px -10px rgba(54, 38, 22, 0.10) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .surface-composer:focus-within,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-composer-dock="1"] .surface-composer:focus-within {
        box-shadow: 0 0 0 3px #e6dece, 0 0 0 4px rgba(184, 80, 43, 0.34), 0 10px 24px -10px rgba(54, 38, 22, 0.12) !important;
      }
      body.theme-dark .surface-composer,
      body.dark .surface-composer,
      body.theme-dark [data-kuromi-composer-dock="1"] .surface-composer,
      body.dark [data-kuromi-composer-dock="1"] .surface-composer {
        box-shadow: 0 0 0 3px #191816, 0 0 0 4px rgba(245, 240, 230, 0.07), 0 10px 24px -10px rgba(0, 0, 0, 0.45) !important;
      }
      body.theme-dark .surface-composer:focus-within,
      body.dark .surface-composer:focus-within,
      body.theme-dark [data-kuromi-composer-dock="1"] .surface-composer:focus-within,
      body.dark [data-kuromi-composer-dock="1"] .surface-composer:focus-within {
        box-shadow: 0 0 0 3px #191816, 0 0 0 4px rgba(217, 119, 87, 0.34), 0 10px 24px -10px rgba(0, 0, 0, 0.50) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-composer="1"],
      body.theme-light:not(.dark):not(.theme-dark) .surface-composer-card {
        background-color: #f6efe3 !important;
        border-radius: 10px !important;
        border: 1px solid rgba(54, 38, 22, 0.14) !important;
        box-shadow: inset 0 1px 0 rgba(255, 250, 240, 0.72), 0 4px 16px -6px rgba(54, 38, 22, 0.11) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-composer="1"]:focus-within,
      body.theme-light:not(.dark):not(.theme-dark) .surface-composer-card:focus-within {
        border-color: rgba(184, 80, 43, 0.54) !important;
        box-shadow: inset 0 1px 0 rgba(255, 250, 240, 0.80) !important;
      }
      body.theme-dark [data-kuromi-composer="1"],
      body.dark [data-kuromi-composer="1"],
      body.theme-dark .surface-composer-card,
      body.dark .surface-composer-card {
        background-color: #1b1a18 !important;
        border-radius: 10px !important;
        border: 1px solid rgba(245, 240, 230, 0.12) !important;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 6px 20px -8px rgba(0, 0, 0, 0.50) !important;
      }
      body.theme-dark [data-kuromi-composer="1"]:focus-within,
      body.dark [data-kuromi-composer="1"]:focus-within,
      body.theme-dark .surface-composer-card:focus-within,
      body.dark .surface-composer-card:focus-within {
        border-color: rgba(217, 119, 87, 0.56) !important;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06) !important;
      }

      .agy-user-bubble-frame {
        border-radius: 11px !important;
        background-color: transparent !important;
      }
      .agy-user-bubble {
        border-radius: 10px !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .agy-user-bubble {
        background-color: #e5dccb !important;
        box-shadow: inset 0 1px 0 rgba(255, 250, 240, 0.45), 0 0 0 1px rgba(54, 38, 22, 0.11) !important;
      }
      body.theme-dark .agy-user-bubble,
      body.dark .agy-user-bubble {
        background-color: #1e1d1b !important;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 0 0 1px rgba(245, 240, 230, 0.09) !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) button[data-kuromi-send-btn="1"],
      body.theme-light:not(.dark):not(.theme-dark) button[data-testid*="send" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]),
      body.theme-light:not(.dark):not(.theme-dark) button[data-testid*="submit" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]) {
        background-color: #b8502b !important;
        background-image: none !important;
        color: #fdf9f2 !important;
        border: 1px solid rgba(154, 52, 18, 0.28) !important;
        box-shadow: 0 1px 3px rgba(54, 38, 22, 0.18) !important;
        transition: transform 140ms ease, background-color 140ms ease !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) button[data-kuromi-send-btn="1"]:hover:not(:disabled) {
        background-color: #a14220 !important;
        transform: scale(1.04);
      }
      body.theme-dark button[data-kuromi-send-btn="1"],
      body.dark button[data-kuromi-send-btn="1"],
      body.theme-dark button[data-testid*="send" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]),
      body.dark button[data-testid*="send" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]),
      body.theme-dark button[data-testid*="submit" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]),
      body.dark button[data-testid*="submit" i]:not([data-testid*="cancel" i]):not([data-testid*="stop" i]) {
        background-color: #d97757 !important;
        background-image: none !important;
        color: #fdf9f2 !important;
        border: 1px solid rgba(255, 255, 255, 0.12) !important;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32) !important;
        transition: transform 140ms ease, background-color 140ms ease !important;
      }
      body.theme-dark button[data-kuromi-send-btn="1"]:hover:not(:disabled),
      body.dark button[data-kuromi-send-btn="1"]:hover:not(:disabled) {
        background-color: #c25934 !important;
        transform: scale(1.04);
      }
      button[data-kuromi-send-btn="1"]:disabled {
        opacity: 0.40 !important;
        box-shadow: none !important;
      }
      button[data-kuromi-send-btn="1"] svg {
        color: #fdf9f2 !important;
        stroke: #fdf9f2 !important;
      }

      pre:has(> div),
      pre:has(.code-block) {
        background-color: transparent !important;
        border: none !important;
        box-shadow: none !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) pre:not(:has(> div)):not(:has(.code-block)),
      body.theme-light:not(.dark):not(.theme-dark) div[class*="border"][class*="rounded"]:has(.code-block):not(:has(div[class*="border"][class*="rounded"] .code-block)) {
        background-color: #e6dece !important;
        border: 1px solid rgba(54, 38, 22, 0.12) !important;
        border-radius: 6px !important;
      }
      body.theme-dark pre:not(:has(> div)):not(:has(.code-block)),
      body.dark pre:not(:has(> div)):not(:has(.code-block)),
      body.theme-dark div[class*="border"][class*="rounded"]:has(.code-block):not(:has(div[class*="border"][class*="rounded"] .code-block)),
      body.dark div[class*="border"][class*="rounded"]:has(.code-block):not(:has(div[class*="border"][class*="rounded"] .code-block)) {
        background-color: #100f0e !important;
        border: 1px solid rgba(245, 240, 230, 0.09) !important;
        border-radius: 6px !important;
      }

      body.theme-light:not(.dark):not(.theme-dark) [role="menu"],
      body.theme-light:not(.dark):not(.theme-dark) [role="listbox"],
      body.theme-light:not(.dark):not(.theme-dark) [role="dialog"]:not([data-has-browser-hole="true"]),
      body.theme-light:not(.dark):not(.theme-dark) [data-base-ui-portal] .agy-overlay,
      body.theme-light:not(.dark):not(.theme-dark) [data-select-popup],
      body.theme-light:not(.dark):not(.theme-dark) [data-radix-popper-content-wrapper] > div {
        background-color: #f6efe3 !important;
        border-radius: 8px !important;
        border-color: rgba(54, 38, 22, 0.14) !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        box-shadow: 0 12px 32px -6px rgba(32, 26, 20, 0.15), 0 0 0 1px rgba(54, 38, 22, 0.08) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) .bg-white,
      body.theme-light:not(.dark):not(.theme-dark) .surface-glass,
      body.theme-light:not(.dark):not(.theme-dark) .surface-opaque,
      body.theme-light:not(.dark):not(.theme-dark) .agy-takeover-card,
      body.theme-light:not(.dark):not(.theme-dark) .agy-scroll-bottom,
      body.theme-light:not(.dark):not(.theme-dark) .compact-tooltip,
      body.theme-light:not(.dark):not(.theme-dark) .agy-selection-pill {
        background-color: #f6efe3 !important;
        border-color: rgba(54, 38, 22, 0.13) !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      body.theme-dark [role="menu"],
      body.dark [role="menu"],
      body.theme-dark [role="listbox"],
      body.dark [role="listbox"],
      body.theme-dark [role="dialog"]:not([data-has-browser-hole="true"]),
      body.dark [role="dialog"]:not([data-has-browser-hole="true"]),
      body.theme-dark [data-base-ui-portal] .agy-overlay,
      body.dark [data-base-ui-portal] .agy-overlay,
      body.theme-dark [data-select-popup],
      body.dark [data-select-popup],
      body.theme-dark [data-radix-popper-content-wrapper] > div,
      body.dark [data-radix-popper-content-wrapper] > div {
        background-color: #1b1a18 !important;
        border-radius: 8px !important;
        border-color: rgba(245, 240, 230, 0.11) !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        box-shadow: 0 16px 40px -8px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(245, 240, 230, 0.08) !important;
      }
      [role="menuitem"],
      [role="option"] {
        border-radius: 5px !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) ::selection {
        background-color: rgba(194, 89, 52, 0.18) !important;
      }
      body.theme-dark ::selection,
      body.dark ::selection {
        background-color: rgba(217, 119, 87, 0.28) !important;
      }

      /* 7. 设置模态框与原生设置页面（温暖羊皮纸 / 碳灰底） */
      body.theme-light:not(.dark):not(.theme-dark) .settings-modal-container,
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-main="1"] {
        background-color: #eee7da !important;
        border-color: rgba(54, 38, 22, 0.13) !important;
        border-radius: 8px !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] {
        background-color: #e4dbca !important;
        background-image: none !important;
        backdrop-filter: none !important;
        border-right: 1px solid rgba(54, 38, 22, 0.11) !important;
      }
      body.theme-dark .settings-modal-container,
      body.dark .settings-modal-container,
      body.theme-dark [data-kuromi-settings-main="1"],
      body.dark [data-kuromi-settings-main="1"] {
        background-color: #141413 !important;
        border-color: rgba(245, 240, 230, 0.10) !important;
        border-radius: 8px !important;
      }
      body.theme-dark [data-kuromi-settings-nav="1"],
      body.dark [data-kuromi-settings-nav="1"] {
        background-color: #10100f !important;
        background-image: none !important;
        border-right: 1px solid rgba(245, 240, 230, 0.08) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] [aria-selected="true"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] [data-active="true"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] [aria-current="page"],
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-settings-nav="1"] .bg-sidebar-secondary {
        background: #f6efe3 !important;
        color: #201a14 !important;
        box-shadow: inset 2px 0 0 0 #b8502b, inset 0 0 0 1px rgba(54, 38, 22, 0.10) !important;
      }
      body.theme-dark [data-kuromi-settings-nav="1"] [aria-selected="true"],
      body.dark [data-kuromi-settings-nav="1"] [aria-selected="true"],
      body.theme-dark [data-kuromi-settings-nav="1"] [data-active="true"],
      body.dark [data-kuromi-settings-nav="1"] [data-active="true"],
      body.theme-dark [data-kuromi-settings-nav="1"] [aria-current="page"],
      body.dark [data-kuromi-settings-nav="1"] [aria-current="page"],
      body.theme-dark [data-kuromi-settings-nav="1"] .bg-sidebar-secondary,
      body.dark [data-kuromi-settings-nav="1"] .bg-sidebar-secondary {
        background: #1e1d1b !important;
        color: #f2efe9 !important;
        box-shadow: inset 2px 0 0 0 #d97757, inset 0 0 0 1px rgba(245, 240, 230, 0.08) !important;
      }
      [role="switch"][aria-checked="true"],
      [role="switch"][data-state="checked"],
      [role="checkbox"][aria-checked="true"],
      [role="checkbox"][data-state="checked"] {
        background-color: #b8502b !important;
        border-color: #b8502b !important;
        box-shadow: none !important;
      }
      body.theme-dark [role="switch"][aria-checked="true"],
      body.dark [role="switch"][aria-checked="true"],
      body.theme-dark [role="switch"][data-state="checked"],
      body.dark [role="switch"][data-state="checked"],
      body.theme-dark [role="checkbox"][aria-checked="true"],
      body.dark [role="checkbox"][aria-checked="true"],
      body.theme-dark [role="checkbox"][data-state="checked"],
      body.dark [role="checkbox"][data-state="checked"] {
        background-color: #c25934 !important;
        border-color: #c25934 !important;
      }

      /* 8. Claude 运行态动效（纯 GPU 合成层）：暖陶釉橙 + 杏桃金焰色系 */
      @keyframes kuromi-flame-tongues {
        0%, 100% {
          transform: translate3d(-1%, 0, 0) scale3d(0.99, 0.96, 1);
          opacity: 0.88;
        }
        35% {
          transform: translate3d(1.2%, -0.8%, 0) scale3d(1.01, 1.04, 1);
          opacity: 1;
        }
        70% {
          transform: translate3d(-0.6%, 0.4%, 0) scale3d(1, 0.98, 1);
          opacity: 0.92;
        }
      }
      @keyframes kuromi-flame-wisps {
        0%, 100% {
          transform: translate3d(0.8%, 0, 0) scale3d(0.99, 0.94, 1);
          opacity: 0.78;
        }
        45% {
          transform: translate3d(-1%, -1%, 0) scale3d(1.015, 1.04, 1);
          opacity: 0.98;
        }
      }

      [data-kuromi-composer="1"] {
        position: relative !important;
        isolation: isolate !important;
        transition: border-color 280ms ease, box-shadow 320ms ease !important;
      }
      [data-kuromi-composer="1"]::before {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        pointer-events: none;
        z-index: -1;
        opacity: 0;
        transition: opacity 420ms ease;
      }
      [data-kuromi-composer="1"]::after {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        pointer-events: none;
        z-index: 2;
        opacity: 0;
        transition: opacity 420ms ease;
      }
      @property --kuromi-angle {
        syntax: "<angle>";
        initial-value: 0deg;
        inherits: false;
      }
      @keyframes kuromi-beam-spin {
        to { --kuromi-angle: 360deg; }
      }
      @keyframes kuromi-veil-breathe {
        0%, 100% { transform: scaleX(0.96) translateY(6px); }
        50% { transform: scaleX(1.03) translateY(-4px); }
      }

      @keyframes kuromi-voice-ring-breathe {
        0%, 100% { opacity: 0.78; }
        50% { opacity: 1; }
      }

      #agy-kuromi-outer-flame-canvas,
      #agy-kuromi-outer-particle-canvas,
      #agy-kuromi-voice-glow-canvas,
      #agy-kuromi-frosted-rays-canvas {
        position: fixed !important;
        left: var(--kuromi-flame-left, 0px) !important;
        width: var(--kuromi-flame-width, 100vw) !important;
        bottom: var(--kuromi-flame-bottom, 0px) !important;
        height: var(--kuromi-flame-height, 300px) !important;
        border-radius: 0 !important;
        pointer-events: none !important;
        z-index: 15 !important;
        opacity: 0;
        display: block !important;
        transition: opacity 420ms ease !important;
      }
      body[data-kuromi-outer-flame="1"] #agy-kuromi-outer-flame-canvas,
      body[data-kuromi-outer-flame="1"] #agy-kuromi-outer-particle-canvas,
      body[data-kuromi-outer-flame="1"] #agy-kuromi-voice-glow-canvas,
      body[data-kuromi-outer-flame="1"] #agy-kuromi-frosted-rays-canvas {
        opacity: 1 !important;
      }
      body.theme-dark #agy-kuromi-outer-flame-canvas,
      body.dark #agy-kuromi-outer-flame-canvas,
      body.theme-dark #agy-kuromi-voice-glow-canvas,
      body.dark #agy-kuromi-voice-glow-canvas,
      body.theme-dark #agy-kuromi-frosted-rays-canvas,
      body.dark #agy-kuromi-frosted-rays-canvas {
        mix-blend-mode: screen !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-outer-flame-canvas,
      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-voice-glow-canvas,
      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-frosted-rays-canvas {
        mix-blend-mode: normal !important;
      }

      #agy-kuromi-voice-ring {
        position: fixed !important;
        left: var(--kuromi-card-left, 0px) !important;
        top: var(--kuromi-card-top, 0px) !important;
        width: var(--kuromi-card-width, 0px) !important;
        height: var(--kuromi-card-height, 0px) !important;
        border-radius: 11px !important;
        pointer-events: none !important;
        z-index: 16 !important;
        opacity: 0;
        box-shadow:
          0 0 0 1px rgba(84, 174, 255, 0.28),
          0 0 24px -4px rgba(66, 163, 255, 0.22);
        transition: opacity 420ms ease !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) #agy-kuromi-voice-ring {
        box-shadow:
          0 0 0 1px rgba(56, 170, 245, 0.26),
          0 12px 32px -16px rgba(18, 21, 28, 0.12);
      }
      body[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="voice-glow"] #agy-kuromi-voice-ring {
        opacity: 1 !important;
        animation: kuromi-voice-ring-breathe 3.6s ease-in-out infinite;
      }

      body[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="embers"]::after {
        content: "";
        position: fixed !important;
        left: var(--kuromi-flame-left, 0px) !important;
        width: var(--kuromi-flame-width, 100vw) !important;
        bottom: var(--kuromi-flame-bottom, 0px) !important;
        height: calc(var(--kuromi-effect-range, 220px) * 0.74) !important;
        border-radius: 0 !important;
        pointer-events: none !important;
        z-index: 14 !important;
        filter: blur(28px);
        opacity: min(1, calc(0.70 * var(--kuromi-effect-intensity, 1)));
        background:
          radial-gradient(ellipse 46% 82% at 50% 100%, rgba(217, 119, 87, 0.42) 0%, transparent 74%),
          radial-gradient(ellipse 68% 76% at 50% 100%, rgba(240, 163, 126, 0.24) 0%, transparent 78%);
        transition: opacity 420ms ease !important;
      }
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="embers"]::after {
        opacity: min(1, calc(0.72 * var(--kuromi-effect-intensity, 1)));
        background:
          radial-gradient(ellipse 46% 82% at 50% 100%, rgba(194, 89, 52, 0.30) 0%, transparent 74%),
          radial-gradient(ellipse 68% 76% at 50% 100%, rgba(229, 147, 119, 0.28) 0%, transparent 78%);
      }

      body[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="apple-glow"]::after {
        content: "";
        position: fixed !important;
        left: var(--kuromi-flame-left, 0px) !important;
        width: var(--kuromi-flame-width, 100vw) !important;
        bottom: var(--kuromi-flame-bottom, 0px) !important;
        height: var(--kuromi-effect-range, 220px) !important;
        border-radius: 0 !important;
        pointer-events: none !important;
        z-index: 14 !important;
        filter: blur(36px);
        opacity: min(1, calc(0.66 * var(--kuromi-effect-intensity, 1)));
        background:
          radial-gradient(ellipse 36% 78% at 30% 100%, rgba(194, 89, 52, 0.40) 0%, transparent 74%),
          radial-gradient(ellipse 38% 84% at 52% 100%, rgba(217, 119, 87, 0.36) 0%, transparent 76%),
          radial-gradient(ellipse 36% 78% at 72% 100%, rgba(245, 198, 158, 0.34) 0%, transparent 74%);
        animation: kuromi-veil-breathe 4.4s ease-in-out infinite;
        transition: opacity 420ms ease !important;
      }

      #agy-kuromi-apple-rim {
        position: fixed !important;
        left: var(--kuromi-card-left, 0px) !important;
        top: var(--kuromi-card-top, 0px) !important;
        width: var(--kuromi-card-width, 0px) !important;
        height: var(--kuromi-card-height, 0px) !important;
        border-radius: 10px !important;
        pointer-events: none !important;
        z-index: 16 !important;
        opacity: 0;
        transition: opacity 420ms ease !important;
      }
      body[data-kuromi-outer-flame="1"][data-kuromi-outer-effect="apple-glow"] #agy-kuromi-apple-rim {
        opacity: 1 !important;
      }
      #agy-kuromi-apple-rim .kuromi-apple-rim-beam,
      #agy-kuromi-apple-rim .kuromi-apple-rim-bloom {
        position: absolute;
        inset: -1.5px;
        border-radius: 11.5px;
        pointer-events: none;
        background: conic-gradient(
          from var(--kuromi-angle),
          #c25934 0deg,
          #d97757 72deg,
          #fde8d8 135deg,
          #f0a37e 205deg,
          #9a3412 270deg,
          #e59377 325deg,
          #c25934 360deg
        );
        animation: kuromi-beam-spin 4.2s linear infinite;
      }
      #agy-kuromi-apple-rim .kuromi-apple-rim-beam {
        padding: 1.5px;
        opacity: min(1, calc(0.95 * var(--kuromi-effect-intensity, 1)));
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        -webkit-mask-composite: xor;
        mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        mask-composite: exclude;
      }
      #agy-kuromi-apple-rim .kuromi-apple-rim-bloom {
        inset: -6px;
        border-radius: 16px;
        filter: blur(15px);
        opacity: min(1, calc(0.52 * var(--kuromi-effect-intensity, 1)));
      }

      body.theme-dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        z-index: 13 !important;
        border-color: rgba(240, 163, 126, 0.68) !important;
        box-shadow:
          inset 0 -19px 30px -9px rgba(217, 119, 87, 0.42),
          0 9px 28px -7px rgba(217, 119, 87, 0.48),
          0 0 0 1px rgba(245, 198, 158, 0.28) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        z-index: 13 !important;
        border-color: rgba(217, 119, 87, 0.58) !important;
        box-shadow:
          inset 0 -18px 28px -10px rgba(229, 147, 119, 0.30),
          0 9px 24px -7px rgba(194, 89, 52, 0.25),
          0 0 0 1px rgba(217, 119, 87, 0.22) !important;
      }
      body.theme-dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before,
      body.dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before {
        opacity: 0.94;
        background-repeat: no-repeat;
        background-position: 6% 100%, 28% 100%, 50% 100%, 72% 100%, 94% 100%;
        background-size: 30% 90%, 34% 104%, 38% 114%, 34% 100%, 28% 82%;
        transform-origin: 50% 100%;
        will-change: transform, opacity;
        background-image:
          radial-gradient(ellipse 68% 92% at 50% 100%, rgba(217, 119, 87, 0.64) 0%, rgba(154, 52, 18, 0.28) 48%, transparent 80%),
          radial-gradient(ellipse 56% 96% at 50% 100%, rgba(240, 163, 126, 0.54) 0%, rgba(194, 89, 52, 0.24) 48%, transparent 80%),
          radial-gradient(ellipse 62% 100% at 50% 100%, rgba(245, 198, 158, 0.56) 0%, rgba(217, 119, 87, 0.26) 48%, transparent 82%),
          radial-gradient(ellipse 54% 94% at 50% 100%, rgba(229, 147, 119, 0.54) 0%, transparent 80%),
          radial-gradient(ellipse 64% 90% at 50% 100%, rgba(194, 89, 52, 0.56) 0%, transparent 80%);
        animation: kuromi-flame-tongues 2.1s ease-in-out infinite;
      }
      body.theme-dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after,
      body.dark [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after {
        mix-blend-mode: screen;
        background-repeat: no-repeat;
        background-position: 16% 100%, 40% 100%, 62% 100%, 84% 100%;
        background-size: 32% 76%, 40% 96%, 36% 90%, 30% 72%;
        transform-origin: 50% 100%;
        will-change: transform, opacity;
        background-image:
          radial-gradient(ellipse 62% 76% at 50% 100%, rgba(240, 163, 126, 0.36) 0%, transparent 74%),
          radial-gradient(ellipse 56% 84% at 50% 100%, rgba(253, 232, 216, 0.32) 0%, rgba(217, 119, 87, 0.20) 36%, transparent 72%),
          radial-gradient(ellipse 58% 78% at 50% 100%, rgba(229, 147, 119, 0.34) 0%, transparent 74%);
        animation: kuromi-flame-wisps 3.1s ease-in-out infinite;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before {
        opacity: 0.84;
        background-repeat: no-repeat;
        background-position: 6% 100%, 28% 100%, 50% 100%, 72% 100%, 94% 100%;
        background-size: 30% 90%, 34% 104%, 38% 114%, 34% 100%, 28% 82%;
        transform-origin: 50% 100%;
        will-change: transform, opacity;
        background-image:
          radial-gradient(ellipse 68% 92% at 50% 100%, rgba(194, 89, 52, 0.28) 0%, transparent 80%),
          radial-gradient(ellipse 56% 96% at 50% 100%, rgba(229, 147, 119, 0.26) 0%, transparent 80%),
          radial-gradient(ellipse 62% 100% at 50% 100%, rgba(217, 119, 87, 0.24) 0%, transparent 82%),
          radial-gradient(ellipse 54% 94% at 50% 100%, rgba(180, 74, 38, 0.22) 0%, transparent 78%);
        animation: kuromi-flame-tongues 2.1s ease-in-out infinite;
      }
      body.theme-light:not(.dark):not(.theme-dark) [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after {
        mix-blend-mode: normal;
        opacity: 0.72;
        background-repeat: no-repeat;
        background-position: 16% 100%, 40% 100%, 62% 100%, 84% 100%;
        background-size: 32% 76%, 40% 96%, 36% 90%, 30% 72%;
        transform-origin: 50% 100%;
        will-change: transform, opacity;
        background-image:
          radial-gradient(ellipse 62% 76% at 50% 100%, rgba(229, 147, 119, 0.22) 0%, transparent 74%),
          radial-gradient(ellipse 56% 84% at 50% 100%, rgba(217, 119, 87, 0.22) 0%, transparent 72%);
        animation: kuromi-flame-wisps 3.1s ease-in-out infinite;
      }

      body.theme-dark[data-kuromi-outer-effect="voice-glow"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.dark[data-kuromi-outer-effect="voice-glow"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        border-color: rgba(120, 196, 255, 0.42) !important;
        box-shadow:
          inset 0 1px 0 rgba(190, 226, 255, 0.14),
          0 0 0 1px rgba(66, 163, 255, 0.16),
          0 12px 30px -10px rgba(32, 118, 224, 0.34) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-effect="voice-glow"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        border-color: rgba(56, 170, 245, 0.40) !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.72),
          0 0 0 1px rgba(56, 170, 245, 0.16),
          0 10px 26px -10px rgba(40, 140, 230, 0.18) !important;
      }
      body[data-kuromi-outer-effect="voice-glow"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before {
        opacity: 0.72;
        background-position: 50% 0%;
        background-size: 100% 100%;
        background-image:
          radial-gradient(ellipse 74% 58% at 50% 0%, rgba(92, 182, 255, 0.22) 0%, rgba(40, 120, 230, 0.08) 52%, transparent 82%);
        animation: kuromi-voice-ring-breathe 3.6s ease-in-out infinite;
      }
      body[data-kuromi-outer-effect="voice-glow"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after {
        opacity: 0 !important;
        animation: none !important;
      }
      body.theme-dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.theme-dark[data-kuromi-outer-effect="frosted-rays"] [data-main-content-body] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.dark[data-kuromi-outer-effect="frosted-rays"] [data-main-content-body] [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        border-color: rgba(140, 196, 255, 0.22) !important;
        backdrop-filter: blur(20px) saturate(1.25) !important;
        -webkit-backdrop-filter: blur(20px) saturate(1.25) !important;
        box-shadow:
          inset 0 1px 0 rgba(196, 226, 255, 0.14),
          inset 0 -1px 0 rgba(59, 130, 246, 0.22),
          0 12px 32px -8px rgba(2, 6, 18, 0.78),
          0 2px 18px -4px rgba(37, 99, 235, 0.24) !important;
      }
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"],
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-effect="frosted-rays"] [data-main-content-body] [data-kuromi-composer="1"][data-kuromi-composer-running="1"] {
        border-color: rgba(59, 130, 246, 0.22) !important;
        backdrop-filter: blur(16px) saturate(1.18) !important;
        -webkit-backdrop-filter: blur(16px) saturate(1.18) !important;
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.90),
          0 10px 26px -10px rgba(37, 99, 235, 0.16) !important;
      }
      body[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before,
      body.theme-dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before,
      body.dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before,
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::before,
      body[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after,
      body.theme-dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after,
      body.dark[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after,
      body.theme-light:not(.dark):not(.theme-dark)[data-kuromi-outer-effect="frosted-rays"] [data-kuromi-composer="1"][data-kuromi-composer-running="1"]::after {
        opacity: 0 !important;
        background-image: none !important;
        animation: none !important;
      }
      /* 消除深/浅色主卡片底部原生 var(--background) 48px 渐隐遮罩在动态背景上导致的水平色差线，改由透明 mask 羽化滚动文字 */
      [data-main-content-body]:has(> #${BACKDROP_CANVAS_ID}) .absolute.bottom-0.pointer-events-none[style*="var(--background)"] {
        background: none !important;
        background-image: none !important;
        opacity: 0 !important;
      }
      [data-main-content-body]:has(> #${BACKDROP_CANVAS_ID}) .relative:has(> .absolute.bottom-0.pointer-events-none[style*="var(--background)"]) {
        -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 28px), transparent 100%);
        mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 28px), transparent 100%);
      }
      #${BACKDROP_CANVAS_ID} {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        pointer-events: none !important;
        z-index: 0 !important;
        border-radius: inherit !important;
        display: block !important;
      }
      body[data-kuromi-settings-view="1"] #${BACKDROP_CANVAS_ID},
      body[data-agy-kuromi-suite-active="true"] #${BACKDROP_CANVAS_ID},
      [data-main-content-body][data-has-browser-hole="true"] #${BACKDROP_CANVAS_ID} {
        display: none !important;
      }
      [data-main-content-body]:has(> #${BACKDROP_CANVAS_ID}) > :not(#${BACKDROP_CANVAS_ID}) {
        position: relative;
        z-index: 1;
      }
      ${buildIdleDitherStyles()}
      ${buildComposerSnowStyles()}
    `;
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = THEME_PRESET === 'claude' ? buildClaudeStyles() : buildKuromiStyles();
    (document.head || document.documentElement).appendChild(style);
  }

  function start() {
    document.documentElement?.setAttribute?.('data-kuromi-theme-preset', THEME_PRESET);
    document.body?.setAttribute?.('data-kuromi-theme-preset', THEME_PRESET);
    injectStyles();
    syncTitleBarOverlay(true);
    clearLegacyKuroGravityNativeTheme();
    syncKuromiSpecialNodes();
    ensureBackdropLoop();

    // 防止启动初期宿主前端晚一步覆盖 titleBarOverlay 或背板色，做两次轻量延迟复核
    syncTimers.push(setTimeout(() => { syncTitleBarOverlay(true); clearLegacyKuroGravityNativeTheme(); syncKuromiSpecialNodes(); ensureBackdropLoop(); }, 300));
    syncTimers.push(setTimeout(() => { syncTitleBarOverlay(true); clearLegacyKuroGravityNativeTheme(); syncKuromiSpecialNodes(); ensureBackdropLoop(); }, 1200));

    if (typeof MutationObserver !== 'undefined') {
      themeObserver = new MutationObserver((records) => {
        injectStyles();
        syncTitleBarOverlay(false);
        const onlyBodyStyle =
          Array.isArray(records) &&
          records.length > 0 &&
          records.every(
            (r) => r?.type === 'attributes' && r?.target === document.body && r?.attributeName === 'style'
          );
        if (!onlyBodyStyle) {
          scheduleKuromiDomEnhance();
        }
      });
      if (document.documentElement) {
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class', 'style'],
        });
      }
      if (document.body) {
        themeObserver.observe(document.body, {
          attributes: true,
          attributeFilter: [
            'class',
            'style',
            'data-newux-theme',
            'data-agy-theme',
            'data-kuromi-chat-live',
            'data-agy-kuromi-suite-active',
          ],
        });
        domEnhanceObserver = new MutationObserver((mutations) => {
          if (Array.isArray(mutations) && mutations.length > 0) {
            let hasRelevant = false;
            for (let i = 0; i < mutations.length; i++) {
              const t = mutations[i]?.target;
              const el = t && (t.nodeType === 1 ? t : t.parentElement);
              if (el && el.closest?.('[data-testid="agent-response"]')) continue;
              hasRelevant = true;
              break;
            }
            if (!hasRelevant) return;
          }
          scheduleKuromiDomEnhance();
        });
        domEnhanceObserver.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-kuromi-live', 'data-selected', 'data-kuromi-chat-live'],
        });
      }
    }
    syncWindowActivityState();
    window.addEventListener?.('resize', scheduleKuromiResizeSync, { passive: true });
    window.addEventListener?.('blur', onWindowBlur);
    window.addEventListener?.('focus', onWindowFocus);
    window.addEventListener?.('kurogravity:performance-mode-change', onPerformanceModeChange);
    if (IDLE_DITHER_BEAM_ENABLED) {
      window.addEventListener?.('mousemove', onIdleDitherMoodMouseMove, { passive: true });
    }
    document.addEventListener?.('visibilitychange', onOuterFlameVisibilityChange);
  }

  window.__AGY_CODEX_THEME_CLEANUP__ = (isReload = false) => {
    document.removeEventListener?.('DOMContentLoaded', start);
    window.removeEventListener?.('resize', scheduleKuromiResizeSync);
    window.removeEventListener?.('blur', onWindowBlur);
    window.removeEventListener?.('focus', onWindowFocus);
    window.removeEventListener?.('kurogravity:performance-mode-change', onPerformanceModeChange);
    window.removeEventListener?.('mousemove', onIdleDitherMoodMouseMove);
    document.removeEventListener?.('visibilitychange', onOuterFlameVisibilityChange);
    if (blurSleepTimer) {
      clearTimeout(blurSleepTimer);
      blurSleepTimer = 0;
    }
    pendingDomSyncOnWake = false;
    stopOuterFlameLoop();
    stopIdleDitherLoop();
    stopComposerSnowLoop();
    destroyBackdropCanvas();
    clearClaudeGlidePill(true);
    try {
      claudeGlidePillEl?.remove?.();
    } catch {}
    claudeGlidePillEl = null;
    document.getElementById(CLAUDE_GLIDE_PILL_ID)?.remove?.();
    try {
      themeObserver?.disconnect();
    } catch {}
    themeObserver = null;
    try {
      domEnhanceObserver?.disconnect();
    } catch {}
    domEnhanceObserver = null;
    try {
      stageResizeObserver?.disconnect();
    } catch {}
    stageResizeObserver = null;
    stageResizeTarget = null;
    try {
      composerResizeObserver?.disconnect();
    } catch {}
    composerResizeObserver = null;
    composerResizeTarget = null;
    lastOuterFlameGeom = '';
    outerFlameDesired = false;
    outerFlameFade = 0;
    outerFlameStartTs = 0;
    outerFlameLastTs = 0;
    outerFlameLastDrawTs = 0;
    lastIdleDitherGeom = '';
    idleDitherDesired = false;
    idleDitherFade = 0;
    idleDitherStartTs = 0;
    idleDitherLastTs = 0;
    idleDitherLastDrawTs = 0;
    idleDitherExitProg = 0;
    idleDitherExitStartTs = 0;
    idleDitherWasActive = false;
    idleDitherFrozenTime = 0;
    idleDitherCalm = 0;
    idleDitherCalmTarget = 0;
    idleDitherCalmHoldUntil = 0;
    moodLastX = 0;
    moodLastY = 0;
    moodLastDx = 0;
    moodLastTs = 0;
    moodReversalScore = 0;
    lastComposerSnowGeom = '';
    composerSnowDesired = false;
    composerSnowLastTs = 0;
    composerSnowLastDrawTs = 0;
    composerSnowFlakes = [];
    composerSnowCtx = null;
    outerFlame2dCtx = null;
    outerParticleCtx = null;
    outerEmbers = [];
    outerEmbersTheme = null;
    outerVoice2dCtx = null;
    outerFrosted2dCtx = null;
    idleDither2dCtx = null;
    try {
      outerFlameGl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
    } catch {}
    try {
      outerVoiceGl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
    } catch {}
    try {
      outerFrostedGl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
    } catch {}
    try {
      idleDitherGl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
    } catch {}
    resetOuterFlameGlHandles();
    resetOuterVoiceGlHandles();
    resetOuterFrostedGlHandles();
    resetIdleDitherGlHandles();
    try {
      outerFlameCanvas?.remove?.();
    } catch {}
    outerFlameCanvas = null;
    document.getElementById(OUTER_FLAME_CANVAS_ID)?.remove?.();
    try {
      outerParticleCanvas?.remove?.();
    } catch {}
    outerParticleCanvas = null;
    document.getElementById(OUTER_PARTICLE_CANVAS_ID)?.remove?.();
    try {
      outerVoiceCanvas?.remove?.();
    } catch {}
    outerVoiceCanvas = null;
    document.getElementById(OUTER_VOICE_CANVAS_ID)?.remove?.();
    try {
      outerFrostedCanvas?.remove?.();
    } catch {}
    outerFrostedCanvas = null;
    document.getElementById(OUTER_FROSTED_CANVAS_ID)?.remove?.();
    try {
      idleDitherCanvas?.remove?.();
    } catch {}
    idleDitherCanvas = null;
    document.getElementById(IDLE_DITHER_CANVAS_ID)?.remove?.();
    try {
      composerSnowCanvas?.remove?.();
    } catch {}
    composerSnowCanvas = null;
    document.getElementById(COMPOSER_SNOW_CANVAS_ID)?.remove?.();
    try {
      composerSnowcapEl?.remove?.();
    } catch {}
    composerSnowcapEl = null;
    composerSnowcapCanvas = null;
    composerSnowcapCtx = null;
    lastDrawnSnowCapKey = '';
    document.getElementById(COMPOSER_SNOWCAP_ID)?.remove?.();
    document.getElementById(COMPOSER_FROST_ID)?.remove?.();
    try {
      appleRimEl?.remove?.();
    } catch {}
    appleRimEl = null;
    document.getElementById(APPLE_RIM_ID)?.remove?.();
    try {
      voiceRingEl?.remove?.();
    } catch {}
    voiceRingEl = null;
    document.getElementById(VOICE_RING_ID)?.remove?.();
    cachedChatStage = null;
    cachedComposerCard = null;
    if (resizeSyncRaf) {
      if (resizeSyncIsRaf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(resizeSyncRaf);
      } else {
        clearTimeout(resizeSyncRaf);
      }
      resizeSyncRaf = 0;
      resizeSyncIsRaf = false;
    }
    if (domEnhanceRaf) {
      clearTimeout(domEnhanceRaf);
      domEnhanceRaf = 0;
    }
    for (const t of syncTimers) {
      clearTimeout(t);
    }
    syncTimers = [];
    document.documentElement?.removeAttribute?.('data-kuromi-theme-preset');
    document.body?.removeAttribute('data-kuromi-theme-preset');
    syncInactivePauseStyle(false);
    document.body?.removeAttribute('data-kuromi-window-inactive');
    if (!isReload) {
      document.body?.removeAttribute('data-kuromi-chat-live');
    }
    document.body?.removeAttribute('data-kuromi-outer-flame');
    document.body?.removeAttribute('data-kuromi-outer-effect');
    document.body?.removeAttribute('data-kuromi-idle-dither');
    document.body?.removeAttribute('data-kuromi-composer-snow');
    document.body?.style?.removeProperty?.('--kuromi-flame-left');
    document.body?.style?.removeProperty?.('--kuromi-flame-width');
    document.body?.style?.removeProperty?.('--kuromi-flame-bottom');
    document.body?.style?.removeProperty?.('--kuromi-flame-height');
    document.body?.style?.removeProperty?.('--kuromi-dither-left');
    document.body?.style?.removeProperty?.('--kuromi-dither-width');
    document.body?.style?.removeProperty?.('--kuromi-dither-bottom');
    document.body?.style?.removeProperty?.('--kuromi-dither-height');
    document.body?.style?.removeProperty?.('--kuromi-effect-intensity');
    document.body?.style?.removeProperty?.('--kuromi-effect-range');
    document.body?.style?.removeProperty?.('--kuromi-card-left');
    document.body?.style?.removeProperty?.('--kuromi-card-top');
    document.body?.style?.removeProperty?.('--kuromi-card-width');
    document.body?.style?.removeProperty?.('--kuromi-card-height');
    document.body?.style?.removeProperty?.('--kuromi-card-radius');
    document.body?.style?.removeProperty?.('--kuromi-snow-cap-left');
    document.body?.style?.removeProperty?.('--kuromi-snow-cap-top');
    document.body?.style?.removeProperty?.('--kuromi-snow-cap-width');
    document.body?.style?.removeProperty?.('--kuromi-snow-cap-radius');
    document.body?.style?.removeProperty?.('--kuromi-snow-frost-left');
    document.body?.style?.removeProperty?.('--kuromi-snow-frost-top');
    document.body?.style?.removeProperty?.('--kuromi-snow-frost-width');
    document.body?.style?.removeProperty?.('--kuromi-snow-frost-height');
    document.body?.style?.removeProperty?.('--kuromi-snow-canvas-left');
    document.body?.style?.removeProperty?.('--kuromi-snow-canvas-top');
    document.body?.style?.removeProperty?.('--kuromi-snow-canvas-width');
    document.body?.style?.removeProperty?.('--kuromi-snow-canvas-height');
    for (const attr of [
      'data-kuromi-hidden-appearance',
      'data-kuromi-hidden-usage',
      'data-kuromi-settings-root',
      'data-kuromi-settings-nav',
      'data-kuromi-settings-main',
      'data-kuromi-settings-ancestor',
      'data-kuromi-settings-nav-active',
      'data-kuromi-selected-card',
      'data-kuromi-slider-thumb',
      'data-kuromi-send-btn',
      'data-kuromi-composer',
      'data-kuromi-composer-running',
      'data-kuromi-composer-dock',
      'data-kuromi-composer-dock-running',
      'data-kuromi-chat-stage',
      'data-kuromi-chat-stage-running',
      'data-kuromi-chat-stage-static',
      'data-kuromi-outer-flame',
      'data-kuromi-outer-effect',
      'data-kuromi-header-chrome',
      'data-kuromi-header-chrome-btn',
    ]) {
      document.querySelectorAll(`[${attr}]`).forEach((el) => el.removeAttribute(attr));
    }
    document.getElementById(STYLE_ID)?.remove();
    if (!isReload) {
      if (isLightTheme()) {
        applyTitleBarOverlay(DEFAULT_LIGHT_OVERLAY);
        applyBackdropMode('restore-light');
      } else {
        applyTitleBarOverlay(DEFAULT_DARK_OVERLAY);
        applyBackdropMode('dark-opaque');
      }
    }
    lastAppliedMode = null;
    lastAppliedBackdropKey = null;
  };

  if (window.__KUROMI_THEME_ENABLED__ === false) {
    window.__AGY_CODEX_THEME_CLEANUP__(false);
    window.__AGY_CODEX_THEME_LOCKED__ = false;
    window.__AGY_CODEX_THEME_INSTALLED__ = false;
    return;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
