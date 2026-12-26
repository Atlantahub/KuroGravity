/**
 * @fileoverview KuroGravity 控制台内置主题与 60fps WebGL OKLAB 动态背景实时预览组件。
 */

import { h, patchAttr, patchClasses, patchText } from '../core/domPatch.js';
import { t } from '../i18n/index.js';

const PREVIEW_PALETTES = {
  'kuromi-dark': {
    isDark: 1.0,
    bg: '#181521',
    sidebar: '#15121d',
    fg: '#ede9f7',
    card: 'rgba(32, 28, 43, 0.80)',
    border: 'rgba(235, 226, 255, 0.14)',
    primary: '#7356ba',
    c0: [0.094, 0.082, 0.129],
    c1: [0.305, 0.205, 0.560],
    c2: [0.510, 0.365, 0.855],
    c3: [0.865, 0.480, 0.705],
  },
  'kuromi-light': {
    isDark: 0.0,
    bg: '#faf8fd',
    sidebar: '#f3effa',
    fg: '#1c1726',
    card: 'rgba(255, 255, 255, 0.86)',
    border: 'rgba(98, 70, 168, 0.16)',
    primary: '#6246a8',
    c0: [0.980, 0.973, 0.992],
    c1: [0.835, 0.755, 0.980],
    c2: [0.765, 0.828, 0.992],
    c3: [0.972, 0.780, 0.878],
  },
  'claude-dark': {
    isDark: 1.0,
    bg: '#141413',
    sidebar: '#10100f',
    fg: '#f2efe9',
    card: 'rgba(27, 26, 24, 0.84)',
    border: 'rgba(242, 239, 233, 0.12)',
    primary: '#b8502b',
    c0: [0.078, 0.078, 0.075],
    c1: [0.320, 0.155, 0.105],
    c2: [0.680, 0.310, 0.180],
    c3: [0.860, 0.560, 0.360],
  },
  'claude-light': {
    isDark: 0.0,
    bg: '#eee7da',
    sidebar: '#e4dbca',
    fg: '#201a14',
    card: 'rgba(246, 239, 227, 0.86)',
    border: 'rgba(54, 38, 22, 0.14)',
    primary: '#a84623',
    c0: [0.933, 0.906, 0.855],
    c1: [0.898, 0.745, 0.635],
    c2: [0.865, 0.655, 0.525],
    c3: [0.955, 0.865, 0.755],
  },
};

const VERT_SRC = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    v_uv.y = 1.0 - v_uv.y;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

function buildFragmentSource(style, hasDeriv) {
  const isTopo = style === 'topo';
  const common = `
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

  if (style === 'aurora') {
    return `${common}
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
  }
  if (style === 'prism') {
    return `${common}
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
  }
  if (style === 'topo') {
    return `${common}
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
  }
  return `${common}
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

function resolveStyleLabelKey(style) {
  if (style === 'aurora') return 'settings.suite.backdropAurora';
  if (style === 'prism') return 'settings.suite.backdropPrism';
  if (style === 'topo') return 'settings.suite.backdropTopo';
  if (style === 'off') return 'settings.suite.backdropOff';
  return 'settings.suite.backdropSilk';
}

export function createBackdropPreviewCard({
  preset = 'kuromi',
  isDark = true,
  backdropStyle = 'silk',
} = {}) {
  let state = {
    preset: preset === 'claude' ? 'claude' : 'kuromi',
    isDark: Boolean(isDark),
    backdropStyle: backdropStyle || 'silk',
    viewMode: 'chat',
  };

  let gl = null;
  let programs = new Map();
  let rafId = 0;
  let startTs = performance.now();
  let destroyed = false;

  const titleEl = h('span', {
    className: 'ks-preview-title',
    text: t('settings.suite.backdropPreviewTitle'),
  });
  const metaBadgeEl = h('span', { className: 'ks-preview-badge', text: '' });

  const btnChat = h('button', {
    type: 'button',
    className: 'ks-seg-btn is-active',
    'aria-pressed': 'true',
    text: t('settings.suite.backdropPreviewChat'),
    onClick: () => setViewMode('chat'),
  });
  const btnHome = h('button', {
    type: 'button',
    className: 'ks-seg-btn',
    'aria-pressed': 'false',
    text: t('settings.suite.backdropPreviewHome'),
    onClick: () => setViewMode('home'),
  });
  const viewSegEl = h('div', { className: 'ks-seg ks-preview-seg', role: 'group' }, [btnChat, btnHome]);

  const headerEl = h('div', { className: 'ks-preview-head' }, [
    h('div', { className: 'ks-preview-head-left' }, [titleEl, metaBadgeEl]),
    viewSegEl,
  ]);

  const canvasEl = h('canvas', { className: 'ks-preview-canvas', 'aria-hidden': 'true' });
  const sidebarDotEl = h('div', { className: 'ks-preview-side-btn' });
  const sidebarEl = h('div', { className: 'ks-preview-sidebar' }, [
    sidebarDotEl,
    h('div', { className: 'ks-preview-side-line is-active' }),
    h('div', { className: 'ks-preview-side-line' }),
    h('div', { className: 'ks-preview-side-line short' }),
  ]);

  const mockUserBubble = h('div', {
    className: 'ks-preview-bubble',
    text: t('settings.suite.backdropPreviewUserMsg'),
  });
  const mockReplyText = h('div', {
    className: 'ks-preview-reply',
    text: t('settings.suite.backdropPreviewReply'),
  });
  const mockChatGroup = h('div', { className: 'ks-preview-chat-col' }, [
    h('div', { className: 'ks-preview-user-row' }, [mockUserBubble]),
    mockReplyText,
  ]);

  const mockHomeGreeting = h('div', {
    className: 'ks-preview-greeting',
    text: t('settings.suite.backdropPreviewGreeting'),
  });
  const mockHomeGroup = h('div', { className: 'ks-preview-home-col', hidden: true }, [
    mockHomeGreeting,
  ]);

  const mockComposerSend = h('span', { className: 'ks-preview-send' });
  const mockComposer = h('div', { className: 'ks-preview-composer' }, [
    h('span', { className: 'ks-preview-composer-line' }),
    mockComposerSend,
  ]);

  const offHintEl = h('div', {
    className: 'ks-preview-off-pill',
    hidden: true,
    text: t('settings.suite.backdropPreviewOffHint'),
  });

  const mainPaneEl = h('div', { className: 'ks-preview-main' }, [
    canvasEl,
    h('div', { className: 'ks-preview-overlay' }, [
      offHintEl,
      mockChatGroup,
      mockHomeGroup,
      mockComposer,
    ]),
  ]);

  const stageEl = h('div', { className: 'ks-preview-stage' }, [sidebarEl, mainPaneEl]);
  const rootEl = h('div', { className: 'ks-backdrop-preview' }, [headerEl, stageEl]);

  function getPalette() {
    const key = `${state.preset}-${state.isDark ? 'dark' : 'light'}`;
    return PREVIEW_PALETTES[key] || PREVIEW_PALETTES['kuromi-dark'];
  }

  function initWebGL() {
    if (gl || destroyed) return Boolean(gl);
    try {
      gl = canvasEl.getContext('webgl', {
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
    if (!gl) return false;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    return true;
  }

  function getProgramForStyle(style) {
    if (!gl) return null;
    if (programs.has(style)) return programs.get(style);
    const hasDeriv = style === 'topo' ? Boolean(gl.getExtension('OES_standard_derivatives')) : false;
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
    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, buildFragmentSource(style, hasDeriv));
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    const loc = gl.getAttribLocation(prog, 'a_pos');
    const entry = {
      prog,
      loc,
      u: {
        time: gl.getUniformLocation(prog, 'u_time'),
        isChat: gl.getUniformLocation(prog, 'u_isChat'),
        isDark: gl.getUniformLocation(prog, 'u_isDark'),
        res: gl.getUniformLocation(prog, 'u_res'),
        c0: gl.getUniformLocation(prog, 'u_c0'),
        c1: gl.getUniformLocation(prog, 'u_c1'),
        c2: gl.getUniformLocation(prog, 'u_c2'),
        c3: gl.getUniformLocation(prog, 'u_c3'),
      },
    };
    programs.set(style, entry);
    return entry;
  }

  function syncVisualChrome() {
    const pal = getPalette();
    const isOff = state.backdropStyle === 'off';
    const isChat = state.viewMode === 'chat';

    const presetText =
      state.preset === 'claude' ? t('settings.suite.presetClaude') : t('settings.suite.presetKuromi');
    const modeText = state.isDark
      ? t('settings.suite.themeDark')
      : t('settings.suite.themeLight');
    const styleText = t(resolveStyleLabelKey(state.backdropStyle));
    patchText(metaBadgeEl, `${presetText} · ${modeText} · ${styleText}`);

    stageEl.style.background = pal.sidebar;
    stageEl.style.borderColor = pal.border;
    sidebarEl.style.background = pal.sidebar;
    sidebarEl.style.borderRightColor = pal.border;
    sidebarDotEl.style.background = pal.primary;
    mainPaneEl.style.background = pal.bg;
    mainPaneEl.style.borderColor = pal.border;
    mainPaneEl.style.borderRadius = state.preset === 'claude' ? '0px' : '10px';
    stageEl.style.padding = state.preset === 'claude' ? '0px' : '4px';

    mockUserBubble.style.background = pal.card;
    mockUserBubble.style.borderColor = pal.border;
    mockUserBubble.style.color = pal.fg;
    mockReplyText.style.color = pal.fg;
    mockHomeGreeting.style.background = pal.card;
    mockHomeGreeting.style.borderColor = pal.border;
    mockHomeGreeting.style.color = pal.fg;
    mockComposer.style.background = pal.card;
    mockComposer.style.borderColor = pal.border;
    mockComposerSend.style.background = pal.primary;
    offHintEl.style.background = pal.card;
    offHintEl.style.borderColor = pal.border;
    offHintEl.style.color = pal.fg;

    patchAttr(mockChatGroup, 'hidden', !isChat);
    patchAttr(mockHomeGroup, 'hidden', isChat);
    patchAttr(offHintEl, 'hidden', !isOff);
    canvasEl.style.opacity = isOff ? '0' : '1';

    patchClasses(btnChat, { 'is-active': isChat });
    patchAttr(btnChat, 'aria-pressed', isChat ? 'true' : 'false');
    patchClasses(btnHome, { 'is-active': !isChat });
    patchAttr(btnHome, 'aria-pressed', !isChat ? 'true' : 'false');
  }

  function drawFrame(now) {
    rafId = 0;
    if (destroyed || state.backdropStyle === 'off') return;
    if (document.hidden || rootEl.offsetParent === null) {
      rafId = requestAnimationFrame(drawFrame);
      return;
    }
    if (!initWebGL()) return;
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) {
      rafId = requestAnimationFrame(drawFrame);
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(120, Math.floor(rect.width * dpr));
    const h = Math.max(80, Math.floor(rect.height * dpr));
    if (canvasEl.width !== w || canvasEl.height !== h) {
      canvasEl.width = w;
      canvasEl.height = h;
      gl.viewport(0, 0, w, h);
    }
    const entry = getProgramForStyle(state.backdropStyle);
    if (!entry) return;
    const pal = getPalette();
    const sec = ((now - startTs) * 0.001) % 3600;
    gl.useProgram(entry.prog);
    gl.enableVertexAttribArray(entry.loc);
    gl.vertexAttribPointer(entry.loc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(entry.u.time, sec);
    gl.uniform1f(entry.u.isChat, state.viewMode === 'chat' ? 1.0 : 0.0);
    gl.uniform1f(entry.u.isDark, pal.isDark);
    gl.uniform2f(entry.u.res, w, h);
    gl.uniform3fv(entry.u.c0, pal.c0);
    gl.uniform3fv(entry.u.c1, pal.c1);
    gl.uniform3fv(entry.u.c2, pal.c2);
    gl.uniform3fv(entry.u.c3, pal.c3);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    rafId = requestAnimationFrame(drawFrame);
  }

  function syncLoop() {
    if (destroyed) return;
    if (state.backdropStyle === 'off') {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }
    if (!rafId && typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(drawFrame);
    }
  }

  function setViewMode(mode) {
    state.viewMode = mode === 'home' ? 'home' : 'chat';
    syncVisualChrome();
  }

  function update(next = {}) {
    if (typeof next.preset === 'string') {
      state.preset = next.preset === 'claude' ? 'claude' : 'kuromi';
    }
    if (typeof next.isDark === 'boolean') {
      state.isDark = next.isDark;
    }
    if (typeof next.backdropStyle === 'string') {
      state.backdropStyle = next.backdropStyle;
    }
    syncVisualChrome();
    syncLoop();
  }

  function refreshLabels() {
    patchText(titleEl, t('settings.suite.backdropPreviewTitle'));
    patchText(btnChat, t('settings.suite.backdropPreviewChat'));
    patchText(btnHome, t('settings.suite.backdropPreviewHome'));
    patchText(offHintEl, t('settings.suite.backdropPreviewOffHint'));
    patchText(mockHomeGreeting, t('settings.suite.backdropPreviewGreeting'));
    patchText(mockUserBubble, t('settings.suite.backdropPreviewUserMsg'));
    patchText(mockReplyText, t('settings.suite.backdropPreviewReply'));
    syncVisualChrome();
  }

  function destroy() {
    destroyed = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    try {
      gl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
    } catch {}
    gl = null;
    programs.clear();
  }

  syncVisualChrome();
  syncLoop();

  return {
    el: rootEl,
    update,
    refreshLabels,
    destroy,
  };
}
