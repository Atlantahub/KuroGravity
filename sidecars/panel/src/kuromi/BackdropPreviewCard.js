/**
 * @fileoverview KuroGravity 控制台全量实时效果预览台。
 * 1:1 复刻 kuromi-theme.js 与 effort-slider.js 的真实 WebGL/WebGL2 着色器与 CSS 动效层：
 * - WebGL1 OKLAB 动态背景（柔雾丝绸 / 极光光幕 / 光学棱镜 / 极简等高线）
 * - WebGL1 外围运行动效（原版 FBM 柔雾魔焰 / 反重力氛围 / 磨砂光束）
 * - 原版 CSS 输入框内火舌 + Apple Intelligence 旋转流光环 + 语音冰蓝环
 * - WebGL1 原版待机点阵光束（SDF 内辉光 + 像素晶格 + 启聊碎晶消散）
 * - 原版 Canvas2D 余烬火星粒子 + 六角冰晶飘雪 + 风塑多层积雪
 * - WebGL2 原版 MetalForge 交互推理滑条（Slosh / Smoke / Bands / Grain / Liquid）+ Claude 点阵 + Codex 星空
 */

import { h, patchAttr, patchClasses, patchText } from '../core/domPatch.js';
import { t } from '../i18n/index.js';

const PREVIEW_PALETTES = {
  'kuromi-dark': {
    isDark: 1.0,
    isClaude: 0.0,
    bg: '#181521',
    sidebar: '#13101b',
    topbar: '#15121e',
    fg: '#efeaf8',
    muted: '#a79ebd',
    card: 'rgba(30, 26, 42, 0.84)',
    composerBg: 'rgba(26, 22, 37, 0.90)',
    popoverBg: 'rgba(24, 20, 35, 0.96)',
    border: 'rgba(235, 226, 255, 0.14)',
    borderStrong: 'rgba(235, 226, 255, 0.34)',
    primary: '#7c5cc4',
    accent: '#b794f6',
    accentRgb: '168, 85, 247',
    c0: [0.094, 0.082, 0.129],
    c1: [0.305, 0.205, 0.560],
    c2: [0.510, 0.365, 0.855],
    c3: [0.865, 0.480, 0.705],
    emberPrefixes: ['rgba(192, 132, 252,', 'rgba(232, 121, 249,', 'rgba(244, 114, 182,', 'rgba(168, 85, 247,'],
  },
  'kuromi-light': {
    isDark: 0.0,
    isClaude: 0.0,
    bg: '#faf8fd',
    sidebar: '#f2edf9',
    topbar: '#f6f2fb',
    fg: '#1c1726',
    muted: '#5f5575',
    card: 'rgba(255, 255, 255, 0.88)',
    composerBg: 'rgba(255, 255, 255, 0.94)',
    popoverBg: 'rgba(255, 255, 255, 0.98)',
    border: 'rgba(98, 70, 168, 0.16)',
    borderStrong: 'rgba(78, 52, 146, 0.38)',
    primary: '#684bb2',
    accent: '#7c3aed',
    accentRgb: '124, 58, 237',
    c0: [0.980, 0.973, 0.992],
    c1: [0.835, 0.755, 0.980],
    c2: [0.765, 0.828, 0.992],
    c3: [0.972, 0.780, 0.878],
    emberPrefixes: ['rgba(124, 58, 237,', 'rgba(192, 38, 211,', 'rgba(219, 39, 119,', 'rgba(147, 51, 234,'],
  },
  'claude-dark': {
    isDark: 1.0,
    isClaude: 1.0,
    bg: '#141413',
    sidebar: '#10100f',
    topbar: '#121211',
    fg: '#f2efe9',
    muted: '#a69e92',
    card: 'rgba(28, 27, 25, 0.88)',
    composerBg: 'rgba(25, 24, 22, 0.93)',
    popoverBg: 'rgba(24, 23, 21, 0.97)',
    border: 'rgba(242, 239, 233, 0.13)',
    borderStrong: 'rgba(242, 239, 233, 0.32)',
    primary: '#c25934',
    accent: '#e0825b',
    accentRgb: '217, 119, 87',
    c0: [0.078, 0.078, 0.075],
    c1: [0.320, 0.155, 0.105],
    c2: [0.680, 0.310, 0.180],
    c3: [0.860, 0.560, 0.360],
    emberPrefixes: ['rgba(217, 119, 87,', 'rgba(245, 158, 11,', 'rgba(251, 146, 60,', 'rgba(240, 163, 126,'],
  },
  'claude-light': {
    isDark: 0.0,
    isClaude: 1.0,
    bg: '#eee7da',
    sidebar: '#e4dbca',
    topbar: '#e9e1d2',
    fg: '#201a14',
    muted: '#6b5f52',
    card: 'rgba(248, 242, 232, 0.90)',
    composerBg: 'rgba(251, 246, 238, 0.95)',
    popoverBg: 'rgba(252, 248, 242, 0.98)',
    border: 'rgba(54, 38, 22, 0.15)',
    borderStrong: 'rgba(54, 38, 22, 0.38)',
    primary: '#ad4925',
    accent: '#b8502b',
    accentRgb: '184, 80, 43',
    c0: [0.933, 0.906, 0.855],
    c1: [0.898, 0.745, 0.635],
    c2: [0.865, 0.655, 0.525],
    c3: [0.955, 0.865, 0.755],
    emberPrefixes: ['rgba(184, 80, 43,', 'rgba(217, 119, 6,', 'rgba(194, 65, 12,', 'rgba(217, 119, 87,'],
  },
  'native-dark': {
    isDark: 1.0,
    isClaude: 0.0,
    bg: '#16171a',
    sidebar: '#121316',
    topbar: '#141518',
    fg: '#eceef2',
    muted: '#949aa6',
    card: 'rgba(30, 32, 37, 0.90)',
    composerBg: 'rgba(27, 29, 34, 0.94)',
    popoverBg: 'rgba(25, 27, 32, 0.98)',
    border: 'rgba(255, 255, 255, 0.11)',
    borderStrong: 'rgba(255, 255, 255, 0.30)',
    primary: '#4f7df3',
    accent: '#7aa2ff',
    accentRgb: '122, 162, 255',
    c0: [0.086, 0.090, 0.102],
    c1: [0.086, 0.090, 0.102],
    c2: [0.086, 0.090, 0.102],
    c3: [0.086, 0.090, 0.102],
    emberPrefixes: ['rgba(96, 165, 250,', 'rgba(147, 197, 253,', 'rgba(129, 140, 248,', 'rgba(56, 189, 248,'],
  },
  'native-light': {
    isDark: 0.0,
    isClaude: 0.0,
    bg: '#ffffff',
    sidebar: '#f5f6f8',
    topbar: '#f8f9fb',
    fg: '#181a1f',
    muted: '#5f6674',
    card: 'rgba(255, 255, 255, 0.96)',
    composerBg: 'rgba(255, 255, 255, 0.98)',
    popoverBg: 'rgba(255, 255, 255, 0.99)',
    border: 'rgba(24, 26, 31, 0.12)',
    borderStrong: 'rgba(24, 26, 31, 0.34)',
    primary: '#3b6be0',
    accent: '#3b6be0',
    accentRgb: '59, 107, 224',
    c0: [1.0, 1.0, 1.0],
    c1: [1.0, 1.0, 1.0],
    c2: [1.0, 1.0, 1.0],
    c3: [1.0, 1.0, 1.0],
    emberPrefixes: ['rgba(59, 107, 224,', 'rgba(99, 102, 241,', 'rgba(14, 165, 233,', 'rgba(96, 165, 250,'],
  },
};

const EFFORT_PALETTES = {
  kuromi: {
    dark: {
      tierCol: ['#8f84b8', '#a78bfa', '#e879f9', '#f472b6'],
      matrixWashRgb: '168,85,247',
      matrixCell: 'rgb(208,192,246)',
      matrixCellTier3: 'rgb(228,178,246)',
      matrixPulse: 'rgb(247,243,255)',
      matrixPulseTier3: 'rgb(255,240,252)',
      codexStops: [
        ['#437be8', '#638ff9'],
        ['#3b82f6', '#6366f1'],
        ['#3b1178', '#6d28d9', '#9333ea', '#c084fc'],
        ['#3b1178', '#7c3aed', '#c026d3', '#f472b6'],
      ],
      codexStarTint: '#fbcfe8',
      mf: {
        slosh: { bg: '#10111c', c1: '#070b22', c2: '#13246b', c3: '#2c54d4', c4: '#7aa8ff', c5: '#e4e9ff' },
        smoke: { bg: '#130f1c', c1: '#1d1233', c2: '#55249e', c3: '#a855f7', c4: '#e89eff', c5: '#fff0fc' },
        bands: { bg: '#161720', c1: '#0d101b', c2: '#232c47', c3: '#6074ab', c4: '#c4d8ff', c5: '#f8fbff' },
        grain: { bg: '#130f1c', c1: '#2a1259', c2: '#6d28d9', c3: '#b978ff', c4: '#e6c8ff', c5: '#ffffff' },
        liquid: { bg: '#12131f', c1: '#08102a', c2: '#102d7a', c3: '#1e69e0', c4: '#5cc8ff', c5: '#dbf4ff' },
      },
    },
    light: {
      tierCol: ['#6b608a', '#6d28d9', '#9333ea', '#db2777'],
      matrixWashRgb: '124,58,237',
      matrixCell: 'rgb(138,110,208)',
      matrixCellTier3: 'rgb(184,78,162)',
      matrixPulse: 'rgb(255,245,255)',
      matrixPulseTier3: 'rgb(255,240,250)',
      codexStops: [
        ['#437be8', '#638ff9'],
        ['#3b82f6', '#6366f1'],
        ['#4c1d95', '#6d28d9', '#9333ea', '#c084fc'],
        ['#581c87', '#7c3aed', '#c026d3', '#ec4899'],
      ],
      codexStarTint: '#fde68a',
      mf: {
        slosh: { bg: '#ece7f6', c1: '#1e2c6b', c2: '#2b4ec2', c3: '#4f86f7', c4: '#9ac5ff', c5: '#f4f8ff' },
        smoke: { bg: '#eee8f7', c1: '#3b1775', c2: '#6d28d9', c3: '#a855f7', c4: '#e879f9', c5: '#fff5fd' },
        bands: { bg: '#eae6f3', c1: '#2a334d', c2: '#46567d', c3: '#7588b8', c4: '#c7d6f5', c5: '#ffffff' },
        grain: { bg: '#ede7f7', c1: '#431a8a', c2: '#7c3aed', c3: '#b96eff', c4: '#e6b8ff', c5: '#ffffff' },
        liquid: { bg: '#e8eaf6', c1: '#18337a', c2: '#1d5cd1', c3: '#2ea4f5', c4: '#80dcff', c5: '#f2fbff' },
      },
    },
  },
  claude: {
    dark: {
      tierCol: ['#9c9386', '#c25934', '#e0825b', '#f5c69e'],
      matrixWashRgb: '217,119,87',
      matrixCell: 'rgb(236,166,136)',
      matrixCellTier3: 'rgb(248,200,166)',
      matrixPulse: 'rgb(255,243,230)',
      matrixPulseTier3: 'rgb(255,248,238)',
      codexStops: [
        ['#4b4640', '#787066'],
        ['#7d361c', '#b54d28'],
        ['#6e2b14', '#b54d28', '#d97757', '#ec936c'],
        ['#7d3116', '#c25934', '#e5835c', '#f5c69e'],
      ],
      codexStarTint: '#fde6c4',
      mf: {
        slosh: { bg: '#191614', c1: '#240f08', c2: '#6b2812', c3: '#c2552d', c4: '#f09c72', c5: '#fff3e6' },
        smoke: { bg: '#1a1614', c1: '#24140e', c2: '#7a331a', c3: '#d16d47', c4: '#f5b895', c5: '#fff5eb' },
        bands: { bg: '#1b1917', c1: '#151311', c2: '#3a322c', c3: '#8a7665', c4: '#dfd0c0', c5: '#fff9f2' },
        grain: { bg: '#1a1614', c1: '#3b180c', c2: '#9c4020', c3: '#df7d57', c4: '#f7c5a1', c5: '#fffaf2' },
        liquid: { bg: '#1a1715', c1: '#261108', c2: '#782e14', c3: '#cc5e33', c4: '#f5a578', c5: '#fff2e4' },
      },
    },
    light: {
      tierCol: ['#786c5e', '#a94724', '#b8502b', '#c2410c'],
      matrixWashRgb: '184,80,43',
      matrixCell: 'rgb(184,88,52)',
      matrixCellTier3: 'rgb(194,65,12)',
      matrixPulse: 'rgb(255,245,235)',
      matrixPulseTier3: 'rgb(255,240,224)',
      codexStops: [
        ['#9e9182', '#b8ab9c'],
        ['#9a4020', '#b8502b'],
        ['#8a361a', '#b8502b', '#d97757', '#ec936c'],
        ['#7c2d12', '#b8502b', '#d97757', '#f0a37e'],
      ],
      codexStarTint: '#fef3c7',
      mf: {
        slosh: { bg: '#eae1d3', c1: '#59200d', c2: '#993a1a', c3: '#d1663d', c4: '#f2a985', c5: '#fff6ee' },
        smoke: { bg: '#eae1d3', c1: '#5c2411', c2: '#9e3e1c', c3: '#d46c44', c4: '#f2b18d', c5: '#fff7f0' },
        bands: { bg: '#e8e0d3', c1: '#3d342d', c2: '#6b5c4f', c3: '#9e8b7a', c4: '#dfd2c4', c5: '#fffaf5' },
        grain: { bg: '#eae1d3', c1: '#69250e', c2: '#ab431e', c3: '#de7850', c4: '#f5be9a', c5: '#fffaf2' },
        liquid: { bg: '#eae1d3', c1: '#5c210c', c2: '#9c3c18', c3: '#cf643a', c4: '#f2aa82', c5: '#fff6ee' },
      },
    },
  },
};

const MF_STYLE_INDEX = { slosh: 0, smoke: 1, bands: 2, grain: 3, liquid: 4 };
const EFFORT_TIER_LABELS = ['Low', 'Medium', 'High', 'Extra'];
const EFFORT_TIER_FRONTS = [0.22, 0.48, 0.74, 0.96];

/* ==================== 1. WebGL1 Backdrop Shaders (OKLAB) ==================== */
const BACKDROP_VERT_SRC = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    v_uv.y = 1.0 - v_uv.y;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

function buildBackdropFragSrc(style, hasDeriv) {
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
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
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

/* ==================== 2. Verbatim kuromi-theme.js Outer FX & Idle Dither Shaders ==================== */
const FX_VERT_SRC = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const OUTER_FLAME_FRAG_SRC = `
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
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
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
    float bandH = clamp((u_rangePx * 1.18) / max(1.0, u_cssSize.y), 0.22, 0.86);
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

    vec3 darkBase = vec3(0.24, 0.09, 0.45);
    vec3 darkMid = vec3(0.58, 0.20, 0.92);
    vec3 darkPink = vec3(0.94, 0.45, 0.76);
    vec3 darkCore = vec3(0.98, 0.84, 1.00);
    float hot = smoothstep(0.32, 0.88, density + 0.28 * length(r));
    vec3 darkCol = mix(darkBase, darkMid, smoothstep(0.10, 0.55, density));
    darkCol = mix(darkCol, darkPink, smoothstep(0.45, 0.85, hot + 0.18 * q.x));
    darkCol = mix(darkCol, darkCore, smoothstep(0.76, 1.05, hot * (1.0 - yRatio * 0.65)));

    vec3 lightMist = vec3(0.85, 0.72, 1.00);
    vec3 lightOrchid = vec3(0.74, 0.38, 0.99);
    vec3 lightSakura = vec3(0.98, 0.44, 0.74);
    vec3 lightAmethyst = vec3(0.55, 0.23, 0.93);
    vec3 lightBerry = vec3(0.91, 0.25, 0.60);
    vec3 lightCol = mix(lightMist, lightOrchid, smoothstep(0.10, 0.56, density));
    lightCol = mix(lightCol, lightSakura, smoothstep(0.38, 0.82, hot + 0.20 * q.x));
    float coreMix = smoothstep(0.68, 1.02, hot * (1.0 - yRatio * 0.55));
    lightCol = mix(lightCol, mix(lightAmethyst, lightBerry, clamp(0.45 + 0.55 * q.y, 0.0, 1.0)), coreMix * 0.88);
    vec3 kuromiCol = mix(darkCol, lightCol, u_isLight);

    vec3 claudeDarkCol = mix(vec3(0.16, 0.08, 0.05), vec3(0.76, 0.35, 0.20), smoothstep(0.10, 0.55, density));
    claudeDarkCol = mix(claudeDarkCol, vec3(0.90, 0.58, 0.47), smoothstep(0.44, 0.84, hot + 0.18 * q.x));
    claudeDarkCol = mix(claudeDarkCol, vec3(0.99, 0.91, 0.85), smoothstep(0.76, 1.05, hot * (1.0 - yRatio * 0.65)));

    vec3 claudeLightCol = mix(vec3(0.96, 0.88, 0.80), vec3(0.90, 0.58, 0.45), smoothstep(0.10, 0.56, density));
    claudeLightCol = mix(claudeLightCol, vec3(0.78, 0.36, 0.22), smoothstep(0.38, 0.82, hot + 0.20 * q.x));
    float claudeCoreMix = smoothstep(0.68, 1.02, hot * (1.0 - yRatio * 0.55));
    claudeLightCol = mix(claudeLightCol, mix(vec3(0.66, 0.24, 0.11), vec3(0.84, 0.44, 0.18), clamp(0.45 + 0.55 * q.y, 0.0, 1.0)), claudeCoreMix * 0.86);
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

const OUTER_VOICE_FRAG_SRC = `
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
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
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
    vec3 c0 = mix(vec3(0.960, 0.980, 1.000), vec3(0.020, 0.035, 0.110), u_isDark);
    vec3 c1 = mix(mix(vec3(0.700, 0.890, 1.000), vec3(0.740, 0.910, 0.990), m), mix(vec3(0.040, 0.230, 0.480), vec3(0.075, 0.255, 0.440), m), u_isDark);
    vec3 c2 = mix(mix(vec3(0.330, 0.760, 0.980), vec3(0.400, 0.750, 0.950), m), mix(vec3(0.260, 0.640, 1.000), vec3(0.360, 0.700, 0.960), m), u_isDark);
    vec3 c3 = mix(vec3(0.990, 1.000, 1.000), mix(vec3(0.780, 0.860, 1.000), vec3(0.840, 0.940, 1.000), m), u_isDark);
    return t < 0.45 ? mix(c0, c1, t / 0.45) : (t < 0.80 ? mix(c1, c2, (t - 0.45) / 0.35) : mix(c2, c3, (t - 0.80) / 0.20));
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
    if (u_fade <= 0.001) { gl_FragColor = vec4(0.0); return; }
    vec2 pxPos = v_uv * u_cssSize;
    float cardTopY = u_cardCenter.y + u_cardHalf.y;
    float spreadW = max(u_cardHalf.x * 2.35, 520.0);
    float spreadH = clamp(u_rangePx * 1.35, 180.0, 440.0);
    vec2 vuv = vec2((pxPos.x - u_cardCenter.x) / spreadW + 0.5, (pxPos.y - (cardTopY - 12.0)) / spreadH + 0.42);
    if (vuv.y < -0.15 || vuv.y > 1.05 || vuv.x < -0.05 || vuv.x > 1.05) { gl_FragColor = vec4(0.0); return; }

    float t = u_time;
    float aspect = spreadW / max(1.0, spreadH);
    vec2 p = vec2((vuv.x - 0.5) * aspect, vuv.y);
    float level = clamp(0.44 + 0.18 * sin(t * 1.05) + 0.11 * sin(t * 2.15 + 1.2) + 0.06 * cos(t * 3.35 + 0.5), 0.18, 0.88);
    float activity = 0.78 + 0.22 * sin(t * 0.72);
    float uMix = 0.50 + 0.34 * sin(t * 0.26) + 0.12 * cos(t * 0.49);

    vec2 q = p + 0.22 * vec2(fbm(p * 0.55 + vec2(t * 0.04, 0.0)), fbm(p * 0.55 + vec2(3.1, -t * 0.03))) - 0.11;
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

const OUTER_FROSTED_FRAG_SRC = `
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
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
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
    if (u_fade <= 0.001) { gl_FragColor = vec4(0.0); return; }
    vec2 pxPos = v_uv * u_cssSize;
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
    float aboveMask = (1.0 - smoothstep(-8.0, ceilingPx, aboveCardPx)) * exp(-max(0.0, aboveCardPx) / max(8.0, ceilingPx * 0.40));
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
    float cardRimDist = u_cardHalf.x > 1.0 ? max(0.0, sdRoundedBox(pxPos - u_cardCenter, u_cardHalf, u_cardRadius)) : 999.0;
    float tightRimHalo = exp(-cardRimDist / 16.0) * (1.0 - smoothstep(0.0, ceilingPx * 0.75, aboveCardPx));

    float sway = 0.12 * sin(t * 0.22);
    float pulse = 0.90 + 0.10 * sin(t * 0.42);
    vec2 dPool = (pw - vec2(sway, 0.18)) * vec2(0.92, 1.65);
    float pool = exp(-dot(dPool, dPool) * 1.45) * pulse;
    vec2 dCore = (pw - vec2(sway * 0.6, 0.06)) * vec2(1.22, 2.40);
    float core = exp(-dot(dCore, dCore) * 1.85) * (0.88 + 0.12 * cos(t * 0.36 + 0.8));
    float mistTex = 0.90 + 0.14 * fbm(vec2(pw.x * 2.2 - t * 0.05, pw.y * 2.4 + t * 0.03));
    float energy = clamp((pool * 0.68 + core * 0.62 + tightRimHalo * 0.28 + horizonLine * 0.32 * horizVignette) * mistTex * belowHug, 0.0, 1.25);

    vec3 col;
    float aBase;
    if (u_isDark > 0.5) {
      col = mix(vec3(0.045, 0.095, 0.265), vec3(0.115, 0.345, 0.885), smoothstep(0.06, 0.62, energy));
      col = mix(col, vec3(0.560, 0.835, 0.995), smoothstep(0.58, 1.15, energy) * 0.48 + tightRimHalo * 0.18);
      aBase = clamp((pow(smoothstep(0.02, 0.82, energy), 1.28) * 0.46 + tightRimHalo * 0.16 + horizonLine * core * 0.14) * aboveMask * horizMask, 0.0, 0.56);
    } else {
      col = mix(vec3(0.360, 0.625, 0.985), vec3(0.195, 0.475, 0.945), smoothstep(0.20, 0.90, core + horizonLine * 0.35));
      aBase = clamp((pow(smoothstep(0.03, 0.80, energy), 1.18) * 0.22 + tightRimHalo * 0.08) * aboveMask * horizMask, 0.0, 0.28);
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

const IDLE_DITHER_FRAG_SRC = `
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
  float bayer4(vec2 cell) {
    vec2 m = mod(floor(cell), 4.0);
    float x0 = mod(m.x, 2.0), y0 = mod(m.y, 2.0);
    float x1 = floor(m.x * 0.5), y1 = floor(m.y * 0.5);
    float idx = (abs(x0 - y0) * 2.0 + y0) * 4.0 + (abs(x1 - y1) * 2.0 + y1);
    return (idx + 1.0) / 17.0;
  }
  float roundedBoxPerimT(vec2 p, vec2 b, float r) {
    float cr = clamp(r, 1.0, min(b.x, b.y) - 0.5);
    float hx = max(0.0, b.x - cr);
    float hy = max(0.0, b.y - cr);
    float cArc = 0.5 * PI * cr;
    float P = max(1.0, 4.0 * hx + 4.0 * hy + 2.0 * PI * cr);
    float s = 0.0;
    if (abs(p.x) > hx && abs(p.y) > hy) {
      if (p.x >= 0.0 && p.y >= 0.0) s = hx + cr * atan(p.x - hx, p.y - hy);
      else if (p.x >= 0.0 && p.y < 0.0) s = hx + cArc + 2.0 * hy + cr * atan(-hy - p.y, p.x - hx);
      else if (p.x < 0.0 && p.y < 0.0) s = 3.0 * hx + 2.0 * cArc + 2.0 * hy + cr * atan(-hx - p.x, -hy - p.y);
      else s = 3.0 * hx + 3.0 * cArc + 4.0 * hy + cr * atan(p.y - hy, -hx - p.x);
    } else if (abs(p.y) > hy) {
      s = p.y >= 0.0 ? (p.x >= 0.0 ? p.x : P + p.x) : (hx + 2.0 * cArc + 2.0 * hy + (hx - p.x));
    } else if (abs(p.x) > hx) {
      s = p.x >= 0.0 ? (hx + cArc + (hy - p.y)) : (3.0 * hx + 3.0 * cArc + 2.0 * hy + (p.y + hy));
    } else {
      float dx = b.x - abs(p.x), dy = b.y - abs(p.y);
      float blendW = max(10.0, min(dx, dy) * 0.90);
      float wHoriz = smoothstep(-blendW, blendW, dx - dy);
      if (p.x >= 0.0 && p.y >= 0.0) s = mix(hx + cArc + (hy - clamp(p.y, 0.0, hy)), clamp(p.x, 0.0, hx), wHoriz);
      else if (p.x >= 0.0 && p.y < 0.0) s = mix(hx + cArc + hy + clamp(-p.y, 0.0, hy), hx + 2.0 * cArc + 2.0 * hy + (hx - clamp(p.x, 0.0, hx)), wHoriz);
      else if (p.x < 0.0 && p.y < 0.0) s = mix(3.0 * hx + 3.0 * cArc + 2.0 * hy + (hy - clamp(-p.y, 0.0, hy)), 2.0 * hx + 2.0 * cArc + 2.0 * hy + clamp(-p.x, 0.0, hx), wHoriz);
      else s = mix(3.0 * hx + 3.0 * cArc + 3.0 * hy + clamp(p.y, 0.0, hy), P - clamp(-p.x, 0.0, hx), wHoriz);
    }
    return fract(s / P);
  }
  float circSigned(float u, float head) { return fract(u - head + 0.5) - 0.5; }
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
    float te = t * mix(1.0, 0.40, calm);
    float d1 = circSigned(perimU, fract(te * 0.138 + 0.08));
    float arc1 = (d1 >= 0.0 ? exp(-pow(max(0.00001, d1 / mix(0.044, 0.035, calm)), 2.05)) : exp(-pow(max(0.00001, -d1 / mix(0.175, 0.112, calm)), 1.35))) * 1.12 * (0.93 + 0.07 * sin(te * 1.15));
    float d2 = circSigned(perimU, fract(te * 0.094 + 0.56));
    float arc2 = (d2 >= 0.0 ? exp(-pow(max(0.00001, d2 / mix(0.038, 0.030, calm)), 2.05)) : exp(-pow(max(0.00001, -d2 / mix(0.128, 0.090, calm)), 1.40))) * mix(0.66, 0.72, calm) * (0.91 + 0.09 * cos(te * 0.88 + 1.4));
    float raw = max(arc1, arc2) + min(arc1, arc2) * 0.30;
    energy = clamp(smoothstep(0.018, 0.095, raw) * raw * mix(1.0, 0.54, calm), 0.0, 1.32);
    vec3 col1 = ditherBeamPalette(fract(te * 0.048 - d1 * 0.92), isDark);
    vec3 col2 = ditherBeamPalette(fract(te * 0.048 + 0.46 - d2 * 0.82), isDark);
    float w1 = arc1 * arc1 + 0.0001, w2 = arc2 * arc2 + 0.0001;
    hueCol = (col1 * w1 + col2 * w2) / (w1 + w2);
  }

  void main() {
    if (u_fade <= 0.001 && (u_exitProg <= 0.001 || u_exitProg >= 0.999)) { gl_FragColor = vec4(0.0); return; }
    if (u_cardHalf.x <= 2.0 || u_cardHalf.y <= 2.0) { gl_FragColor = vec4(0.0); return; }
    vec2 pxPos = v_uv * u_cssSize;
    float t = u_time;
    vec2 b = u_cardHalf;
    float r = clamp(u_cardRadius, 4.0, min(b.x, b.y) - 1.0);
    float calm = clamp(u_moodCalm, 0.0, 1.0);
    float exitP = clamp(u_exitProg, 0.0, 1.0);
    float invExit = 1.0 - exitP;
    float exitEase = 1.0 - invExit * invExit * invExit;
    float intensityGain = pow(clamp(u_intensity, 0.35, 1.6), 0.78);

    float pitch = 2.75;
    vec2 gridOrigin = u_cardCenter - b;
    vec2 relGrid = pxPos - gridOrigin;
    vec2 cellIdx = floor(relGrid / pitch);
    vec2 cellUv = fract(relGrid / pitch);
    vec2 cellCenterPx = gridOrigin + (cellIdx + 0.5) * pitch;
    float pxUnit = 1.0 / max(1.0, pitch * max(1.0, u_dpr));
    vec2 cellBox = smoothstep(0.0, pxUnit * 0.50, cellUv) * (1.0 - smoothstep(0.78 - pxUnit * 0.50, 0.78 + pxUnit * 0.22, cellUv));
    float dotMask = cellBox.x * cellBox.y;

    float rangeNorm = clamp((u_rangePx - 140.0) / 220.0, 0.0, 1.0);
    float maxDitherDepth = min(b.y * 0.29, mix(11.0, 14.5, rangeNorm) * mix(1.0, 0.56, calm));
    float bloomDepthPx = min(b.y * 0.52, (u_isDark > 0.5 ? mix(24.0, 32.0, rangeNorm) : mix(13.0, 18.0, rangeNorm)) * mix(1.0, 0.60, calm));

    vec2 pFrag = pxPos - u_cardCenter;
    float sdfFrag = sdRoundedBox(pFrag, b, r);
    float insideFrag = 1.0 - smoothstep(-0.35, 0.65, sdfFrag);
    float depthInFrag = max(0.0, -sdfFrag);

    float bloomAlpha = 0.0;
    vec3 bloomCol = vec3(0.0);
    if (exitP < 0.38 && ((insideFrag > 0.001 && depthInFrag < bloomDepthPx) || (u_isDark > 0.5 && sdfFrag >= -0.5 && sdfFrag < 5.0))) {
      float fragEnergy; vec3 fragHue;
      evalBorderBeamArcs(roundedBoxPerimT(pFrag, b, r), t, calm, u_isDark, fragEnergy, fragHue);
      float bloomExitLin = clamp(1.0 - exitP * 2.8, 0.0, 1.0);
      float bloomExitMask = bloomExitLin * bloomExitLin;
      float deepNorm = clamp(1.0 - depthInFrag / max(6.0, bloomDepthPx), 0.0, 1.0);
      if (u_isDark > 0.5) {
        float rimLine = exp(-depthInFrag / 1.55) * smoothstep(0.24, 0.94, fragEnergy) * insideFrag;
        float tightBed = exp(-depthInFrag / 4.8) * smoothstep(14.5, 0.0, depthInFrag) * insideFrag;
        float deepWash = exp(-depthInFrag / max(5.0, bloomDepthPx * 0.46)) * (deepNorm * deepNorm) * insideFrag;
        float outerLip = sdfFrag > 0.0 ? exp(-sdfFrag / 1.55) * pow(smoothstep(0.54, 1.05, fragEnergy), 1.55) * 0.18 : 0.0;
        bloomAlpha = (tightBed * 0.46 + deepWash * 0.32 + rimLine * 0.28 + outerLip) * fragEnergy * mix(1.0, 0.50, calm) * bloomExitMask;
        vec3 midBloomCol = mix(pow(max(fragHue, vec3(0.001)), vec3(1.26)), fragHue, exp(-depthInFrag / 9.0));
        bloomCol = mix(midBloomCol, vec3(1.0, 0.985, 1.0), clamp(rimLine * 0.52 + tightBed * smoothstep(0.58, 1.04, fragEnergy) * 0.36 + outerLip * 0.45, 0.0, 0.86));
      } else {
        float rimLine = exp(-depthInFrag / 1.35) * smoothstep(0.28, 0.96, fragEnergy) * insideFrag;
        float tightBed = exp(-depthInFrag / 3.8) * smoothstep(10.0, 0.0, depthInFrag) * insideFrag;
        float deepWash = exp(-depthInFrag / max(4.0, bloomDepthPx * 0.42)) * (deepNorm * deepNorm) * insideFrag;
        bloomAlpha = (tightBed * 0.16 + deepWash * 0.09 + rimLine * 0.24) * fragEnergy * mix(1.0, 0.55, calm) * bloomExitMask;
        bloomCol = mix(fragHue, pow(max(fragHue, vec3(0.001)), vec3(0.88)), rimLine * 0.35);
      }
    }

    float ditherAlpha = 0.0;
    vec3 ditherCol = vec3(0.0);
    if (insideFrag > 0.001 && depthInFrag < maxDitherDepth + 3.5 && exitP < 0.44) {
      vec2 pCell = cellCenterPx - u_cardCenter;
      float sdfCell = sdRoundedBox(pCell, b, r);
      float depthInCell = max(0.0, -sdfCell);
      if (sdfCell <= 0.6 && depthInCell < maxDitherDepth) {
        float cellEnergy; vec3 cellHue;
        evalBorderBeamArcs(roundedBoxPerimT(pCell, b, r), t, calm, u_isDark, cellEnergy, cellHue);
        float localDepth = mix(3.2, maxDitherDepth, pow(clamp(cellEnergy, 0.0, 1.0), 0.75));
        if (depthInCell < localDepth) {
          float rLin = clamp(1.0 - depthInCell / max(2.5, localDepth), 0.0, 1.0);
          float density = cellEnergy * pow(max(0.0001, rLin), mix(1.45, 1.25, calm)) * 1.28 + exp(-depthInCell / 3.8) * smoothstep(0.32, 0.94, cellEnergy) * 0.74;
          if (density > 0.045) {
            float hCell = hash21(cellIdx + vec2(17.13, 53.71));
            float hTwinkle = hash21(cellIdx + vec2(91.7, 23.4));
            float twinkle = 0.5 + 0.5 * sin(t * mix(4.0, 1.8, calm) + hTwinkle * 6.28318);
            float thr = mix(hCell, bayer4(cellIdx), 0.15) + (twinkle - 0.5) * 0.14;
            float lit = smoothstep(thr + exitP * 1.55 - 0.055, thr + exitP * 1.55 + 0.048, density) * smoothstep(0.045, 0.09, density);
            float rimCore = exp(-depthInCell / 5.2);
            float cellLuma = lit * clamp(mix(0.40, 1.0, pow(clamp(density, 0.0, 1.0), 0.45)) * mix(0.52, 1.18, pow(hTwinkle, 0.65)) * mix(0.86, 1.12, twinkle), 0.0, 1.0);
            ditherAlpha = dotMask * cellLuma * insideFrag * (1.0 - smoothstep(0.10, 0.42, exitP)) * (u_isDark > 0.5 ? 0.98 : 0.92);
            if (u_isDark > 0.5) {
              float hotCore = pow(smoothstep(0.34, 0.94, cellEnergy), 1.05) * rimCore * mix(1.0, 0.52, calm);
              vec3 baseCellCol = mix(pow(max(cellHue, vec3(0.001)), vec3(1.18)), cellHue, rimCore);
              ditherCol = mix(baseCellCol, vec3(1.0, 0.99, 1.0), clamp(hotCore * 1.06 + smoothstep(0.76, 0.98, hTwinkle) * hotCore * 0.42, 0.0, 0.96));
            } else {
              ditherCol = mix(cellHue, cellHue * 0.76, rimCore * 0.36);
            }
          }
        }
      }
    }

    float emberAlpha = 0.0;
    vec3 emberPremul = vec3(0.0);
    if (exitP > 0.001 && exitP < 0.999 && sdfFrag > -16.0 && sdfFrag < 68.0) {
      float botHeadroom = max(8.0, (u_cardCenter.y - b.y) - 6.0);
      float downScale = clamp(botHeadroom / 44.0, 0.30, 1.0);
      vec2 outNormApprox = normalize(vec2(sign(pFrag.x) * max(0.12, abs(pFrag.x) - (b.x - r) + 3.0), sign(pFrag.y) * max(0.12, abs(pFrag.y) - (b.y - r) + 3.0)) + vec2(0.0001));
      vec2 approxSrcPx = pxPos - vec2((outNormApprox.x * 21.0 + 5.5) * exitEase, (outNormApprox.y * 21.0 * (outNormApprox.y < 0.0 ? downScale : 1.0) - 8.5 * downScale) * exitEase);
      float sdfApprox = sdRoundedBox(approxSrcPx - u_cardCenter, b, r);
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
            float h1 = hash21(ec + vec2(11.3, 47.9)), h2 = hash21(ec + vec2(63.1, 21.7)), h4 = hash21(ec + vec2(27.9, 53.1));
            vec2 srcPx = gridOrigin + (ec + vec2(h1, h2)) * ePitch;
            vec2 pSrc = srcPx - u_cardCenter;
            float sdfSrc = sdRoundedBox(pSrc, b, r);
            if (sdfSrc <= 1.8 && sdfSrc >= -14.0) {
              float pEnergy; vec3 pHue;
              evalBorderBeamArcs(roundedBoxPerimT(pSrc, b, r), t, calm, u_isDark, pEnergy, pHue);
              float spawnStrength = smoothstep(0.06, 0.44, pEnergy);
              if (spawnStrength > 0.04 && h3 < spawnStrength * 0.62) {
                vec2 nSrc = normalize(vec2(sign(pSrc.x) * max(0.12, abs(pSrc.x) - (b.x - r) + 3.0), sign(pSrc.y) * max(0.12, abs(pSrc.y) - (b.y - r) + 3.0)) + vec2(0.0001));
                vec2 tSrc = vec2(-nSrc.y, nSrc.x);
                bool isHero = h4 > 0.66;
                vec2 rawShift = (nSrc * mix(6.0, isHero ? 38.0 : 28.0, pow(h1, 1.35)) + tSrc * ((h2 - 0.5) * 26.0 + sin(exitP * 4.2 + h4 * 6.28318) * 4.0)) * exitEase + vec2(5.5 * exitEase, -(8.5 * exitEase + 4.5 * exitP * exitP));
                if (rawShift.y < 0.0) rawShift.y *= downScale;
                vec2 curPos = srcPx + rawShift;
                float edgeFade = smoothstep(0.0, 10.0, curPos.y) * smoothstep(0.0, 10.0, u_cssSize.y - curPos.y) * smoothstep(0.0, 10.0, curPos.x) * smoothstep(0.0, 10.0, u_cssSize.x - curPos.x);
                float halfSz = isHero ? mix(1.45, 2.02, h2) : mix(0.98, 1.44, h1);
                vec2 dPx = abs(pxPos - curPos);
                if (dPx.x < halfSz * 3.8 && dPx.y < halfSz * 3.8 && edgeFade > 0.01) {
                  float sq = (1.0 - smoothstep(halfSz - aa, halfSz + aa, dPx.x)) * (1.0 - smoothstep(halfSz - aa, halfSz + aa, dPx.y));
                  float shape = max(sq, exp(-dot(dPx, dPx) / max(1.0, halfSz * halfSz * 4.2)) * (isHero ? 0.58 : 0.34));
                  if (shape > 0.01) {
                    float lifeEnd = isHero ? mix(0.84, 1.0, h3) : mix(0.60, 0.90, h3);
                    float a = shape * birth * (1.0 - smoothstep(lifeEnd * 0.42, lifeEnd, exitP)) * (isHero ? mix(0.92, 1.0, h1) : mix(0.52, 0.84, h2)) * edgeFade * mix(0.76, 1.0, spawnStrength);
                    vec3 tileCol = u_isDark > 0.5 ? mix(pHue, isHero ? mix(pHue, vec3(1.0, 0.98, 1.0), 0.78) : mix(pHue, vec3(1.0), 0.36), sq) : mix(pHue, isHero ? mix(pHue, pHue * 0.68, 0.30) : pHue, sq);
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

/* ==================== 3. WebGL2 MetalForge Effort Slider Shader ==================== */
const MF_VERT_SRC = [
  '#version 300 es',
  'in vec2 aPos;',
  'out vec2 vUv;',
  'void main() {',
  '  vUv = aPos * 0.5 + 0.5;',
  '  gl_Position = vec4(aPos, 0.0, 1.0);',
  '}',
].join('\n');

const MF_FRAG_SRC = [
  '#version 300 es',
  'precision highp float;',
  'in vec2 vUv;',
  'out vec4 fragColor;',
  'uniform vec2 uRes;',
  'uniform float uDpr;',
  'uniform float uTime;',
  'uniform float uFront;',
  'uniform float uTier;',
  'uniform float uVel;',
  'uniform float uStyle;',
  'uniform float uLight;',
  'uniform vec3 uBg;',
  'uniform vec3 uC1;',
  'uniform vec3 uC2;',
  'uniform vec3 uC3;',
  'uniform vec3 uC4;',
  'uniform vec3 uC5;',
  'float hash11(float p){p=fract(p*0.1031);p*=p+33.33;p*=p+p;return fract(p);}',
  'float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
  'float vnoise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);return mix(mix(hash21(i),hash21(i+vec2(1.0,0.0)),u.x),mix(hash21(i+vec2(0.0,1.0)),hash21(i+vec2(1.0,1.0)),u.x),u.y);}',
  'float fbm(vec2 p){float v=0.0,a=0.5;mat2 rot=mat2(0.8,0.6,-0.6,0.8);for(int i=0;i<4;i++){v+=a*vnoise(p);p=rot*p*2.03+vec2(17.1,31.7);a*=0.5;}return v;}',
  'vec3 ramp5(float t){t=clamp(t,0.0,1.0);if(t<0.25)return mix(uC1,uC2,t*4.0);if(t<0.55)return mix(uC2,uC3,(t-0.25)/0.30);if(t<0.82)return mix(uC3,uC4,(t-0.55)/0.27);return mix(uC4,uC5,(t-0.82)/0.18);}',
  'vec3 tierTone(vec3 c){float luma=dot(c,vec3(0.299,0.587,0.114));float sat=mix(0.68,1.08,uTier);float gain=mix(0.84,1.04,uTier);return clamp(mix(vec3(luma),c,sat)*gain,0.0,1.15);}',
  'float forwardGlow(float d,float decay){float ahead=smoothstep(-0.18,0.04,d)*exp(-max(0.0,d)*decay);float edge=exp(-abs(d)*(decay*2.4))*0.45;return ahead+edge;}',
  'vec3 composeTrack(vec3 bg,vec3 fillCol,float mask,vec3 glowCol,float glowAmt){mask=clamp(mask,0.0,1.0);if(uLight<0.5){vec3 col=mix(bg,fillCol,mask);col+=glowCol*glowAmt;return col/(1.0+0.16*max(vec3(0.0),col-0.85));}else{vec3 hazeBg=mix(bg,glowCol,clamp(glowAmt*0.48,0.0,0.52));vec3 col=mix(hazeBg,fillCol,mask);return mix(col,min(vec3(1.0),glowCol*1.12),clamp(glowAmt*0.16*mask,0.0,0.30));}}',
  'void main(){',
  '  float aspect=uRes.x/max(1.0,uRes.y);float px=(vUv.x-uFront)*aspect;float py=vUv.y;float yNorm=2.0*py-1.0;float aa=1.6/max(1.0,uRes.y);float vAbs=min(1.0,abs(uVel));vec3 col=uBg;',
  '  if(uStyle<0.5){',
  '    float sPx=px+0.20;float yBow=1.0-yNorm*yNorm;float storm=0.22+0.78*uTier+0.35*vAbs;',
  '    vec2 wUv1=vec2(sPx*0.68-uTime*1.18,py*2.25+sin(uTime*0.65+sPx*0.32)*0.30);float f1=fbm(wUv1);',
  '    vec2 wUv2=vec2(sPx*1.48-uTime*2.10+f1*1.45,py*3.85-uTime*0.55+yNorm*0.50);float f2=fbm(wUv2);',
  '    float bow=(0.48+0.20*uTier)*yBow;float surge=sin(uTime*2.15)*(0.06+0.14*uTier)+sin(uTime*3.85+1.2)*(0.03+0.08*uTier);',
  '    float tilt=sin(uTime*1.75)*(0.14+0.22*uTier)*yNorm;float chop=(f1-0.5)*(0.14+0.38*uTier)+(f2-0.5)*(0.07+0.24*uTier);',
  '    float inertia=clamp(uVel*0.62,-0.70,0.70)*(0.72-0.50*yNorm*yNorm);float fx=bow+surge+tilt+chop+inertia;',
  '    float d=sPx-fx;float bodyMask=smoothstep(aa*1.6,-aa*1.6,d);float behind=max(0.0,-d);',
  '    float ph1=(sPx-yBow*0.62)*1.85-uTime*2.55+(f1-0.5)*3.10+yNorm*(0.85+0.55*sin(uTime*1.15+sPx*0.38));float swell1=pow(0.5+0.5*sin(ph1+0.48*sin(ph1)),2.0);',
  '    float ph2=(sPx-yBow*0.38)*3.15-uTime*3.95-(f2-0.5)*3.20-yNorm*(0.95+0.60*cos(uTime*1.55-sPx*0.58));float swell2=pow(0.5+0.5*sin(ph2+0.45*sin(ph2)),2.35);',
  '    float frontBoost=exp(-behind*(0.44-0.08*uTier));float bodyFade=smoothstep(13.0,0.2,behind);float underCurrent=smoothstep(0.22,0.86,f1*0.58+f2*0.42);',
  '    float waveHeight=clamp((swell1*0.52+swell2*0.36+underCurrent*0.30)*(0.36+0.64*storm),0.0,1.0);',
  '    float depthT=clamp(0.14+frontBoost*0.54+waveHeight*(0.32+0.28*bodyFade)*(0.45+0.55*uTier),0.0,1.0);',
  '    vec3 liq=tierTone(ramp5(pow(depthT,0.90)));liq*=1.0-(1.0-waveHeight)*(0.22+0.14*uTier)*(1.0-frontBoost*0.65);',
  '    for(int k=1;k<=3;k++){float fk=float(k);float lagK=fk*(0.40+0.14*vAbs)+0.09*sin(uTime*2.6+fk*1.7);float fxK=bow*(1.0-0.07*fk)+tilt*(0.85-0.15*fk)+(f1-0.5)*(0.32+0.22*uTier)+inertia*(1.0-0.28*fk);float dK=sPx-(fxK-lagK);float sheetK=exp(-pow(dK/(0.12+0.03*fk),2.0))*bodyMask*(0.60/fk);float foamMod=0.52+0.78*smoothstep(0.30,0.80,f2);liq=mix(liq,mix(uC3,uC5,0.45+0.35*uTier),clamp(sheetK*foamMod*(0.45+0.55*uTier),0.0,0.88));}',
  '    float whitecap=smoothstep(0.45,0.92,swell1*0.55+swell2*0.55)*smoothstep(0.36,0.80,f2)*(0.16+0.84*uTier);',
  '    liq=mix(liq,mix(uC4,uC5,0.65),clamp(whitecap*(0.32+0.68*frontBoost)*bodyMask*0.85,0.0,0.88));',
  '    float rim=exp(-pow((d+0.045)/(0.11+0.035*uTier),2.0))*bodyMask;float core=exp(-pow((d+0.012)/(0.038+0.014*f2),2.0))*bodyMask*(0.62+0.46*uTier);',
  '    liq=mix(liq,uC4,clamp(rim*(0.55+0.25*f2),0.0,0.90));liq=mix(liq,uC5,clamp(core*(0.78+0.28*f2),0.0,0.96));',
  '    vec2 spUv=vec2(sPx*8.5-uTime*6.8,py*8.5+sin(sPx*2.5+uTime*2.2)*0.6);vec2 spId=floor(spUv);vec2 spF=fract(spUv)-0.5;float spH=hash21(spId+vec2(17.0,43.0));vec2 spOff=(vec2(hash21(spId+vec2(3.1,7.4)),hash21(spId+vec2(9.7,2.3)))-0.5)*0.55;float spray=smoothstep(0.24,0.04,length(spF-spOff))*step(0.72-0.24*uTier-0.16*vAbs,spH)*smoothstep(-0.04,0.10,d)*exp(-max(0.0,d)*2.65)*(0.12+0.88*uTier+0.35*vAbs);',
  '    col=composeTrack(uBg,liq,bodyMask,mix(uC3,uC5,clamp(0.35+spray*0.65,0.0,1.0)),(0.16+0.30*uTier+0.16*vAbs)*forwardGlow(d,2.3)+spray*0.85);',
  '  }else if(uStyle<1.5){',
  '    vec2 q=vec2(px*0.95-uTime*0.48,py*2.55+0.24*sin(uTime*0.55+px*0.45));vec2 w1=vec2(fbm(q),fbm(q+vec2(4.7,1.9)));',
  '    float n=fbm(q+(1.08+0.38*uTier)*w1-vec2(uTime*0.30,0.0));float nFine=fbm(q*2.25-w1*0.92+vec2(-uTime*0.62,uTime*0.18));',
  '    float d=px-((n-0.5)*(1.35+0.55*uTier+0.42*vAbs)+(nFine-0.5)*0.48+clamp(uVel*0.38,-0.5,0.5));float behind=max(0.0,-d);',
  '    float body=smoothstep(0.45,-0.65,d);float swirl=smoothstep(0.20,0.88,n*0.68+nFine*0.32);float depthFade=exp(-behind*0.34);',
  '    float fillMask=clamp(body*(0.58+0.42*swirl),0.0,1.0);float ridge=pow(max(0.0,1.0-abs(2.0*n-1.0)),2.2);float fil=pow(max(0.0,1.0-abs(2.0*nFine-1.0)),2.9);',
  '    float wisps=exp(-pow((d+0.08)/(0.34+0.12*uTier),2.0))*(0.32+0.78*ridge+0.52*fil)*(0.52+0.48*uTier);',
  '    vec3 smokeBase=mix(mix(uC1,uC2,swirl*(0.38+0.52*depthFade)),uC3,swirl*depthFade*(0.30+0.38*uTier));vec3 smokeCol=tierTone(smokeBase);',
  '    smokeCol=mix(smokeCol,uC4,clamp(wisps*0.76,0.0,0.92));smokeCol=mix(smokeCol,uC5,clamp(pow(wisps,1.55)*(0.62+0.38*uTier),0.0,0.92));',
  '    float halo=forwardGlow(d,2.1)*(0.14+0.22*uTier+0.12*vAbs)*(0.45+0.55*n);',
  '    col=composeTrack(uBg,smokeCol,clamp(max(fillMask,wisps*0.88),0.0,1.0),mix(uC3,uC4,0.60),halo+wisps*0.16*(0.5+0.5*uTier));',
  '  }else if(uStyle<2.5){',
  '    float numBands=6.0;float bf=py*numBands;float bid=floor(bf);float by=fract(bf);float h1=hash11(bid*17.3+2.1);float h2=hash11(bid*31.7+5.9);',
  '    float bNorm=(bid+0.5)/numBands*2.0-1.0;float bow=(0.24+0.08*uTier)*(1.0-bNorm*bNorm);',
  '    float kinetic=sin(uTime*(1.35+0.75*h1)+bid*1.55)*(0.26+0.22*uTier)+sin(uTime*2.5-bid*0.92+h2*6.283)*(0.09+0.10*uTier);',
  '    float d=px-(bow+kinetic-clamp(uVel*0.62,-0.80,0.80)*(0.16+0.84*h2));float inStrip=smoothstep(aa*1.15,-aa*1.15,d);',
  '    float seam=smoothstep(0.0,0.18,by)*smoothstep(1.0,0.82,by);float cyl=0.68+0.36*sin(by*3.14159)+0.10*(1.0-by);',
  '    float behind=max(0.0,-d);float metalT=exp(-behind*(0.45-0.06*uTier))*0.68+exp(-behind*1.55)*0.32;',
  '    vec3 stripCol=tierTone(ramp5(pow(clamp(metalT,0.0,1.0),0.88)))*cyl*(0.80+0.30*h1);',
  '    float g1=exp(-pow((behind-(0.55+0.24*h2))/0.16,2.0))*(0.24+0.26*uTier);float g2=exp(-pow((behind-(1.35+0.30*h1))/0.26,2.0))*(0.14+0.14*uTier);',
  '    stripCol=mix(stripCol,uC4,clamp(g1+g2,0.0,0.58))*(0.95+0.05*sin(vUv.x*190.0+bid*7.3));',
  '    stripCol=mix(stripCol,uC5,clamp(exp(-pow(behind/(0.12+0.03*uTier),2.0))*(0.68+0.26*uTier),0.0,0.92))*mix(0.32,1.0,seam);',
  '    col=composeTrack(uBg,stripCol,inStrip,mix(uC3,uC4,0.60),forwardGlow(d,3.2)*(0.14+0.22*uTier+0.12*vAbs)*(0.65+0.35*seam));',
  '  }else if(uStyle<3.5){',
  '    float cellPx=max(1.0,floor(1.05*uDpr+0.5));vec2 cid=floor(gl_FragCoord.xy/cellPx);vec2 cellUv=(cid+0.5)*cellPx/uRes;',
  '    float cpx=(cellUv.x-uFront)*aspect;float cpy=cellUv.y;float wave=0.18*sin(cpy*8.5+uTime*1.55)+0.10*cos(cpy*15.0-uTime*2.25);',
  '    float d=cpx-(wave+clamp(uVel*0.28,-0.45,0.45));float behind=max(0.0,-d);float prob=smoothstep(0.85+0.42*uTier+0.42*vAbs,-0.72,d);',
  '    float hBase=hash21(cid+vec2(11.0,29.0));float hDrift=hash21(cid-vec2(floor(uTime*8.0),0.0)+vec2(73.0,19.0));float hTw=hash21(cid+vec2(5.0,91.0));',
  '    float activeDot=max(step(hBase,pow(prob,0.90)*0.88),step(hDrift,pow(prob,1.45)*(0.36+0.42*uTier)));',
  '    float tw=pow(0.5+0.5*sin(uTime*(3.4+4.2*uTier)+hTw*52.0),5.0);float frontBand=exp(-pow((d+0.05)/0.95,2.0));float depthLum=exp(-behind*0.36)*0.68+0.32;',
  '    float spark=frontBand*tw*(0.45+0.75*uTier+0.22*vAbs);float baseWash=smoothstep(0.18,-1.15,d);',
  '    vec3 grainBed=tierTone(mix(uBg,uC1,0.78)*(0.75+0.45*depthLum));vec3 dotCol=tierTone(mix(mix(uC2,uC3,clamp(hTw*0.65+depthLum*0.45,0.0,1.0)),uC4,clamp(frontBand*0.62+hBase*0.28,0.0,1.0)));',
  '    dotCol=mix(dotCol,uC5,clamp(spark+step(0.88,hTw)*(0.35+0.65*frontBand),0.0,0.96));',
  '    col=composeTrack(uBg,mix(grainBed,dotCol,activeDot),clamp(max(baseWash*0.92,activeDot),0.0,1.0),mix(uC3,uC4,0.55),forwardGlow(d,2.3)*(0.12+0.20*uTier+0.12*vAbs)+spark*activeDot*0.22);',
  '  }else{',
  '    float amp=0.24+0.15*uTier+clamp(vAbs*0.28,0.0,0.30);',
  '    float fWave=(sin(py*6.8-uTime*2.15)*0.54+sin(py*13.0+uTime*2.95+1.3)*0.28+cos(py*19.5-uTime*3.85+0.6)*0.18)*amp+clamp(uVel*0.32,-0.45,0.45);',
  '    float d=px-fWave;float bodyMask=smoothstep(aa*1.5,-aa*1.5,d);float behind=max(0.0,-d);',
  '    float depthT=exp(-behind*(0.40-0.06*uTier))*0.70+exp(-behind*1.45)*0.30;vec3 liq=tierTone(ramp5(pow(clamp(depthT,0.0,1.0),0.88)));',
  '    for(int k=1;k<=3;k++){float fk=float(k);float wK=(sin(py*6.8-uTime*2.15+fk*0.90)*0.54+sin(py*13.0+uTime*2.95-fk*0.75+1.3)*0.28)*amp;float dK=px-(wK-fk*(0.32+0.09*vAbs));liq=mix(liq,mix(uC3,uC4,0.62),clamp(exp(-pow(dK/(0.13+0.03*fk),2.0))*bodyMask*(0.46/fk)*(0.55+0.45*uTier),0.0,0.78));}',
  '    float caust=0.5+0.5*sin(px*4.8+py*8.5-uTime*2.4)*cos(px*3.2-py*6.4+uTime*1.8);',
  '    liq+=uC4*caust*depthT*(0.06+0.12*uTier)*bodyMask*(uLight<0.5?1.0:0.45);',
  '    liq=mix(liq,uC4,clamp(exp(-pow((d+0.045)/(0.11+0.03*uTier),2.0))*bodyMask*0.48,0.0,0.85));',
  '    liq=mix(liq,uC5,clamp(exp(-pow((d+0.014)/0.038,2.0))*bodyMask*(0.56+0.42*uTier)*0.82,0.0,0.92));',
  '    col=composeTrack(uBg,liq,bodyMask,mix(uC3,uC4,0.55),forwardGlow(d,2.3)*(0.15+0.25*uTier+0.14*vAbs));',
  '  }',
  '  if(uLight<0.5){col*=1.0-0.15*pow(yNorm,4.0);}',
  '  col=clamp(col+(hash21(gl_FragCoord.xy+fract(uTime)*19.3)-0.5)*0.012,0.0,1.0);',
  '  fragColor=vec4(col,1.0);',
  '}',
].join('\n');

function hexToRgb01(hex) {
  const s = String(hex || '').replace('#', '').trim();
  const n = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s, 16);
  if (Number.isNaN(n)) return [0.1, 0.1, 0.14];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function hash01(a, b, seed) {
  let n = Math.imul(a + 1, 374761393) + Math.imul(b + 1, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function resolveStyleLabelKey(style) {
  if (style === 'aurora') return 'settings.suite.backdropAurora';
  if (style === 'prism') return 'settings.suite.backdropPrism';
  if (style === 'topo') return 'settings.suite.backdropTopo';
  if (style === 'off') return 'settings.suite.backdropOff';
  return 'settings.suite.backdropSilk';
}

function resolvePerfLabelKey(mode) {
  if (mode === 'off') return 'settings.suite.perfOff';
  if (mode === 'balanced') return 'settings.suite.perfBalanced';
  return 'settings.suite.perfEco';
}

function resolveFontStack(typeface) {
  if (typeface === 'inter') return '"Inter", system-ui, -apple-system, sans-serif';
  if (typeface === 'system') return 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  return '"Google Sans Flex", "Google Sans", system-ui, -apple-system, sans-serif';
}

function resolveWidthPct(widthCode) {
  if (widthCode === 2) return '64%';
  if (widthCode === 3) return '88%';
  if (widthCode === 4) return '96%';
  return '76%';
}

function createMicroSvg(kind, size = 12) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const add = (tag, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    svg.appendChild(node);
  };
  if (kind === 'chat') add('path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' });
  else if (kind === 'grid') {
    add('rect', { x: '3', y: '3', width: '7', height: '7', rx: '1.5' });
    add('rect', { x: '14', y: '3', width: '7', height: '7', rx: '1.5' });
    add('rect', { x: '3', y: '14', width: '7', height: '7', rx: '1.5' });
    add('rect', { x: '14', y: '14', width: '7', height: '7', rx: '1.5' });
  } else if (kind === 'bolt') add('path', { d: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z' });
  else if (kind === 'plus') add('path', { d: 'M12 5v14M5 12h14' });
  else if (kind === 'sparkle') add('path', { d: 'm12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z' });
  else if (kind === 'chevron') add('path', { d: 'm6 9 6 6 6-6' });
  else if (kind === 'send') add('path', { d: 'M12 19V5M5 12l7-7 7 7' });
  else if (kind === 'stop') add('rect', { x: '6', y: '6', width: '12', height: '12', rx: '2', fill: 'currentColor', stroke: 'none' });
  else if (kind === 'sidebar') {
    add('rect', { x: '3', y: '4', width: '18', height: '16', rx: '2' });
    add('path', { d: 'M9 4v16' });
  }
  return svg;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function getSnowEndTaper(u) {
  const endMargin = 0.048;
  if (u < endMargin) return Math.pow(Math.max(0, Math.sin((u / endMargin) * Math.PI * 0.5)), 0.78);
  if (u > 1 - endMargin) return Math.pow(Math.max(0, Math.sin(((1 - u) / endMargin) * Math.PI * 0.5)), 0.78);
  return 1;
}

function sampleSnowDriftHeight(u, phaseOffset) {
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

function drawCrystallineSnowflake(ctx, x, y, r, angle, alpha, isLight) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (isLight) {
    ctx.strokeStyle = `rgba(96, 134, 184, ${Math.min(0.55, alpha * 0.55)})`;
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    for (let k = 0; k < 3; k += 1) {
      const a = (k * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(-Math.cos(a) * r, -Math.sin(a) * r);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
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
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a + 0.55) * branchLen, by + Math.sin(a + 0.55) * branchLen);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a - 0.55) * branchLen, by + Math.sin(a - 0.55) * branchLen);
    ctx.stroke();
  }
  ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, alpha * 1.05)})`;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.7, r * 0.22), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function createBackdropPreviewCard(initial = {}) {
  const state = {
    themeEnabled: initial.themeEnabled !== false,
    preset: initial.preset === 'claude' ? 'claude' : 'kuromi',
    isDark: initial.isDark !== false,
    backdropStyle: initial.backdropStyle || 'silk',
    runningEffect: initial.runningEffect || 'webgl-flame',
    runningEffectIntensity: Number(initial.runningEffectIntensity) || 1.0,
    runningEffectRange: Number(initial.runningEffectRange) || 220,
    innerFlameEnabled: initial.innerFlameEnabled !== false,
    idleDitherBeamEnabled: initial.idleDitherBeamEnabled === true,
    composerSnowEnabled: initial.composerSnowEnabled === true,
    performanceMode: initial.performanceMode || 'eco',
    contrast: Number(initial.contrast) === 2 ? 2 : 1,
    typeface: initial.typeface || 'google-sans',
    fontSize: Number(initial.fontSize) || 14,
    workbenchEnabled: initial.workbenchEnabled !== false,
    forceTurboEnabled: initial.forceTurboEnabled === true,
    verboseConversationSteps: initial.verboseConversationSteps === true,
    conversationWidth: Number(initial.conversationWidth) || 1,
    screenReaderMode: initial.screenReaderMode === true,
    effortSliderEnabled: initial.effortSliderEnabled !== false,
    modelSelectorPosition: initial.modelSelectorPosition === 'left' ? 'left' : 'right',
    effortSliderStyle: initial.effortSliderStyle || 'slosh',
    effortSliderInkFade: initial.effortSliderInkFade || 'ink',
    effortSliderShake: initial.effortSliderShake !== false,
    effortSliderTintTrigger: initial.effortSliderTintTrigger !== false,
    composerQuotaBarStyle: initial.composerQuotaBarStyle || 'transparent',
    viewMode: 'chat',
    simRunning: true,
    showEffortPopover: true,
    effortTier: 3,
  };

  let backdropGl = null;
  const backdropPrograms = new Map();
  let outerGl = null;
  const outerPrograms = new Map();
  let ditherGl = null;
  let ditherProg = null;
  let ditherUniforms = null;
  let mfGl = null;
  let mfProg = null;
  let mfUniforms = null;
  let mfLost = false;
  let rafId = 0;
  let startTs = performance.now();
  let lastFrameTs = startTs;
  let destroyed = false;

  // Smooth animation state
  let chatBlend = 1.0;
  let runningBlend = 1.0;
  let ditherExitProg = 0.0;
  let ditherExitActive = false;
  let ditherFrozenSec = 0.0;
  let snowLevel = 0.90;
  let curFront = EFFORT_TIER_FRONTS[state.effortTier];
  let frontVel = 0;
  let shakeTimer = 0;
  let inkPhase = 0;
  let lastInkRenderTs = 0;

  // Real embers & crystalline snow particle pools
  const embers = Array.from({ length: 34 }, (_, i) => ({
    u: hash01(i, 1, 7),
    age: hash01(i, 2, 13) * 3.0,
    lifeSpan: 2.0 + hash01(i, 3, 19) * 2.2,
    vy: 26 + hash01(i, 4, 29) * 42,
    radius: 1.0 + hash01(i, 5, 37) * 1.8,
    phase: hash01(i, 6, 43) * Math.PI * 2,
    swayAmp: 6 + hash01(i, 7, 53) * 14,
    swayFreq: 1.1 + hash01(i, 8, 61) * 1.6,
    flickerFreq: 3.5 + hash01(i, 9, 71) * 4.5,
    colIdx: i % 4,
  }));
  const snowFlakes = Array.from({ length: 18 }, (_, i) => {
    const isCrystal = hash01(i, 10, 3) < 0.28;
    return {
      u: hash01(i, 11, 5),
      yFrac: hash01(i, 12, 9),
      vy: isCrystal ? 16 + hash01(i, 13, 17) * 12 : 13 + hash01(i, 14, 19) * 14,
      radius: isCrystal ? 2.6 + hash01(i, 15, 23) * 1.4 : 0.9 + hash01(i, 16, 29) * 1.0,
      isCrystal,
      swayAmp: 5 + hash01(i, 17, 31) * 9,
      swayFreq: 0.65 + hash01(i, 18, 37) * 1.0,
      phase: hash01(i, 19, 41) * Math.PI * 2,
      spin: hash01(i, 20, 47) * Math.PI * 2,
      spinSpeed: (hash01(i, 21, 53) - 0.5) * 0.85,
      opacity: 0.34 + hash01(i, 22, 59) * 0.38,
    };
  });
  const codexStars = Array.from({ length: 24 }, (_, i) => ({
    x: hash01(i, 21, 3),
    y: hash01(i, 22, 11),
    r: 0.8 + hash01(i, 23, 19) * 1.4,
    sp: 1.6 + hash01(i, 24, 27) * 3.4,
    ph: hash01(i, 25, 33) * Math.PI * 2,
  }));

  // --- Studio Top Controls ---
  const titleEl = h('span', { className: 'ks-studio-title', text: t('settings.suite.backdropPreviewTitle') });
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

  const btnRun = h('button', {
    type: 'button',
    className: 'ks-seg-btn is-active',
    'aria-pressed': 'true',
    text: t('settings.suite.backdropPreviewRunning'),
    onClick: () => setSimRunning(true),
  });
  const btnIdle = h('button', {
    type: 'button',
    className: 'ks-seg-btn',
    'aria-pressed': 'false',
    text: t('settings.suite.backdropPreviewIdle'),
    onClick: () => setSimRunning(false),
  });
  const simSegEl = h('div', { className: 'ks-seg ks-preview-seg', role: 'group' }, [btnRun, btnIdle]);

  const effortToggleBtn = h('button', {
    type: 'button',
    className: 'ks-studio-pill-btn is-active',
    'aria-pressed': 'true',
    text: t('settings.suite.backdropPreviewEffortToggle'),
    onClick: () => {
      state.showEffortPopover = !state.showEffortPopover;
      syncVisualChrome();
    },
  });

  const headerEl = h('div', { className: 'ks-studio-head' }, [
    h('div', { className: 'ks-studio-head-left' }, [titleEl, metaBadgeEl]),
    h('div', { className: 'ks-studio-head-ctrls' }, [viewSegEl, simSegEl, effortToggleBtn]),
  ]);

  // --- Mock Antigravity Titlebar ---
  const wbChatText = h('span', { text: t('settings.suite.backdropPreviewWbChat') });
  const wbBoardText = h('span', { text: t('settings.suite.backdropPreviewWbBoard') });
  const wbSwitchEl = h('div', { className: 'ks-pv-wb-switch' }, [
    h('span', { className: 'ks-pv-wb-item is-active' }, [createMicroSvg('chat', 10), wbChatText]),
    h('span', { className: 'ks-pv-wb-item' }, [createMicroSvg('grid', 10), wbBoardText]),
  ]);
  const turboPillText = h('span', { text: t('settings.suite.backdropPreviewTurboBadge') });
  const turboPillEl = h('span', { className: 'ks-pv-turbo-pill', hidden: true }, [
    createMicroSvg('bolt', 10),
    turboPillText,
  ]);
  const mockTopbarEl = h('div', { className: 'ks-pv-topbar' }, [
    h('div', { className: 'ks-pv-topbar-left' }, [
      h('span', { className: 'ks-pv-brand-dot' }),
      createMicroSvg('sidebar', 11),
      wbSwitchEl,
    ]),
    h('span', { className: 'ks-pv-topbar-title', text: 'KuroGravity' }),
    h('div', { className: 'ks-pv-topbar-right' }, [
      turboPillEl,
      h('span', { className: 'ks-pv-win-dots' }, [h('i'), h('i'), h('i')]),
    ]),
  ]);

  // --- Mock Sidebar ---
  const newChatLabel = h('span', { text: t('settings.suite.backdropPreviewNewChat') });
  const sideNewBtn = h('div', { className: 'ks-pv-side-cta' }, [createMicroSvg('plus', 10), newChatLabel]);
  const sidebarEl = h('aside', { className: 'ks-pv-sidebar' }, [
    sideNewBtn,
    h('div', { className: 'ks-pv-side-item is-active' }, [
      h('span', { className: 'ks-pv-side-dot' }),
      h('span', { className: 'ks-pv-side-name', text: 'KuroGravity' }),
    ]),
    h('div', { className: 'ks-pv-side-item' }, [h('span', { className: 'ks-pv-side-name', text: 'Theme Studio' })]),
    h('div', { className: 'ks-pv-side-item' }, [h('span', { className: 'ks-pv-side-name', text: 'Effort Shader' })]),
    h('div', { className: 'ks-pv-side-item short' }, [h('span', { className: 'ks-pv-side-name', text: 'Workbench' })]),
  ]);

  // --- Mock Main Canvas & Authentic Shader Layers ---
  const backdropCanvasEl = h('canvas', { className: 'ks-pv-backdrop-canvas', 'aria-hidden': 'true' });
  const outerVeilEl = h('div', { className: 'ks-pv-outer-veil', 'aria-hidden': 'true' });
  const outerFxCanvasEl = h('canvas', { className: 'ks-pv-fx-canvas', 'aria-hidden': 'true' });
  const ditherFxCanvasEl = h('canvas', { className: 'ks-pv-dither-canvas', 'aria-hidden': 'true' });
  const particleCanvasEl = h('canvas', { className: 'ks-pv-fg-fx-canvas', 'aria-hidden': 'true' });

  const offHintEl = h('div', {
    className: 'ks-preview-off-pill',
    hidden: true,
    text: t('settings.suite.backdropPreviewOffHint'),
  });

  // Mock chat conversation
  const mockUserBubble = h('div', { className: 'ks-pv-bubble', text: t('settings.suite.backdropPreviewUserMsg') });
  const stepCompactText = h('span', { text: t('settings.suite.backdropPreviewStepCompact') });
  const stepCompactEl = h('div', { className: 'ks-pv-step-compact' }, [h('span', { className: 'ks-pv-step-dot' }), stepCompactText]);
  const stepVerboseLine1 = h('div', { className: 'ks-pv-step-line', text: t('settings.suite.backdropPreviewStepVerbose1') });
  const stepVerboseLine2 = h('div', { className: 'ks-pv-step-line', text: t('settings.suite.backdropPreviewStepVerbose2') });
  const stepVerboseLine3 = h('div', { className: 'ks-pv-step-line is-ok', text: t('settings.suite.backdropPreviewStepVerbose3') });
  const stepVerboseEl = h('div', { className: 'ks-pv-step-verbose', hidden: true }, [stepVerboseLine1, stepVerboseLine2, stepVerboseLine3]);
  const mockReplyText = h('div', { className: 'ks-pv-reply' });

  const mockChatGroup = h('div', { className: 'ks-pv-chat-col' }, [
    h('div', { className: 'ks-pv-user-row' }, [mockUserBubble]),
    stepCompactEl,
    stepVerboseEl,
    mockReplyText,
  ]);

  // Mock Home View
  const mockHomeGreeting = h('div', { className: 'ks-pv-greeting', text: t('settings.suite.backdropPreviewGreeting') });
  const mockHomeGroup = h('div', { className: 'ks-pv-home-col', hidden: true }, [mockHomeGreeting]);

  // --- Interactive Effort Slider Popover ---
  const effortHeadingEl = h('span', { className: 'ks-pv-ef-heading', text: t('settings.suite.backdropPreviewEffortHeading') });
  const effortModelEl = h('span', { className: 'ks-pv-ef-model', text: 'Gemini Neon' });
  const effortTierBadgeEl = h('span', { className: 'ks-pv-ef-tier', text: EFFORT_TIER_LABELS[state.effortTier] });

  const effortCanvasEl = h('canvas', { className: 'ks-pv-ef-canvas', 'aria-hidden': 'true' });
  const effort2dCanvasEl = h('canvas', { className: 'ks-pv-ef-canvas', 'aria-hidden': 'true' });
  const effortTickEls = EFFORT_TIER_LABELS.map((lbl, idx) =>
    h('span', { className: `ks-pv-ef-dot${idx === state.effortTier ? ' is-active' : ''}`, 'data-idx': String(idx), title: lbl })
  );
  const effortTrackEl = h(
    'div',
    {
      className: 'ks-pv-ef-track',
      role: 'slider',
      tabindex: '0',
      'aria-valuemin': '0',
      'aria-valuemax': '3',
      'aria-valuenow': String(state.effortTier),
    },
    [effortCanvasEl, effort2dCanvasEl, h('div', { className: 'ks-pv-ef-dots' }, effortTickEls)]
  );

  const effortPermTurboEl = h('span', { className: 'ks-pv-ef-perm-btn', text: t('settings.suite.backdropPreviewPermTurbo') });
  const effortPermReviewEl = h('span', { className: 'ks-pv-ef-perm-btn', text: t('settings.suite.backdropPreviewPermReview') });
  const effortPermRowEl = h('div', { className: 'ks-pv-ef-perm-row' }, [effortPermTurboEl, effortPermReviewEl]);
  const effortHintEl = h('div', { className: 'ks-pv-ef-hint', text: t('settings.suite.backdropPreviewEffortHint') });

  const effortPopoverEl = h('div', { className: 'ks-pv-ef-popover' }, [
    h('div', { className: 'ks-pv-ef-head' }, [
      h('span', { className: 'ks-pv-ef-head-left' }, [effortHeadingEl, effortModelEl]),
      effortTierBadgeEl,
    ]),
    effortTrackEl,
    effortPermRowEl,
    effortHintEl,
  ]);

  // --- Mock Composer Quota Bar ---
  const quotaResetEl = h('span', { className: 'ks-pv-q-muted', text: `(${t('settings.suite.backdropPreviewQuotaReset')})` });
  const quotaWeeklyLabel = h('span', { className: 'ks-pv-q-muted', text: t('settings.suite.backdropPreviewQuotaWeekly') });
  const quotaBarEl = h('div', { className: 'ks-pv-quota-bar', 'data-style': state.composerQuotaBarStyle }, [
    h('div', { className: 'ks-pv-q-left' }, [
      h('span', { className: 'ks-pv-q-dot' }),
      h('span', { className: 'ks-pv-q-name', text: 'Gemini' }),
      h('span', { className: 'ks-pv-q-muted', text: '5h' }),
      h('span', { className: 'ks-pv-q-track' }, [h('span', { className: 'ks-pv-q-fill', style: 'width:74%' })]),
      h('span', { className: 'ks-pv-q-pct', text: '74%' }),
      quotaResetEl,
    ]),
    h('div', { className: 'ks-pv-q-right' }, [
      quotaWeeklyLabel,
      h('span', { className: 'ks-pv-q-track short' }, [h('span', { className: 'ks-pv-q-fill', style: 'width:90%' })]),
      h('span', { className: 'ks-pv-q-pct', text: '90%' }),
    ]),
  ]);

  // --- Mock Composer Box (with verbatim CSS Apple Rim + Voice Ring + Inner Flame ::before/::after) ---
  const appleRimEl = h('div', { className: 'ks-pv-apple-rim', 'aria-hidden': 'true' }, [
    h('span', { className: 'ks-pv-apple-rim-bloom' }),
    h('span', { className: 'ks-pv-apple-rim-beam' }),
  ]);
  const voiceRingEl = h('div', { className: 'ks-pv-voice-ring', 'aria-hidden': 'true' });

  const composerPlaceholderEl = h('div', {
    className: 'ks-pv-composer-placeholder',
    text: t('settings.suite.backdropPreviewComposerPlaceholder'),
  });
  const modelTriggerTextEl = h('span', {
    className: 'ks-pv-model-label',
    text: `Gemini Neon · ${EFFORT_TIER_LABELS[state.effortTier]}`,
  });
  const modelTriggerBtn = h(
    'button',
    {
      type: 'button',
      className: 'ks-pv-model-trigger',
      onClick: () => {
        if (!state.effortSliderEnabled) return;
        state.showEffortPopover = !state.showEffortPopover;
        syncVisualChrome();
      },
    },
    [createMicroSvg('sparkle', 11), modelTriggerTextEl, createMicroSvg('chevron', 11)]
  );
  const composerLeftTools = h('div', { className: 'ks-pv-comp-tools' }, [
    h('span', { className: 'ks-pv-comp-icon' }, [createMicroSvg('plus', 12)]),
  ]);
  const actionIconSend = createMicroSvg('send', 11);
  const actionIconStop = createMicroSvg('stop', 10);
  const composerActionBtn = h(
    'button',
    {
      type: 'button',
      className: 'ks-pv-send-btn',
      onClick: () => setSimRunning(!state.simRunning),
    },
    [actionIconSend, actionIconStop]
  );
  const composerRightTools = h('div', { className: 'ks-pv-comp-tools' }, [composerActionBtn]);

  const composerEl = h('div', { className: 'ks-pv-composer' }, [
    composerPlaceholderEl,
    h('div', { className: 'ks-pv-composer-foot' }, [composerLeftTools, composerRightTools]),
  ]);

  const composerShellEl = h('div', { className: 'ks-pv-composer-shell' }, [
    appleRimEl,
    voiceRingEl,
    composerEl,
  ]);

  const composerWrapEl = h('div', { className: 'ks-pv-composer-wrap' }, [
    effortPopoverEl,
    quotaBarEl,
    composerShellEl,
  ]);

  const mainPaneEl = h('div', { className: 'ks-pv-main' }, [
    backdropCanvasEl,
    outerVeilEl,
    outerFxCanvasEl,
    h('div', { className: 'ks-pv-content-layer' }, [
      offHintEl,
      mockChatGroup,
      mockHomeGroup,
      composerWrapEl,
    ]),
    ditherFxCanvasEl,
    particleCanvasEl,
  ]);

  const bodyEl = h('div', { className: 'ks-pv-body' }, [sidebarEl, mainPaneEl]);
  const windowFrameEl = h('div', { className: 'ks-studio-window' }, [mockTopbarEl, bodyEl]);

  // --- Footer Telemetry / Aux Readout Strip ---
  const footChipPerf = h('span', { className: 'ks-studio-chip' });
  const footChipFont = h('span', { className: 'ks-studio-chip' });
  const footChipEffect = h('span', { className: 'ks-studio-chip' });
  const footChipEffort = h('span', { className: 'ks-studio-chip' });
  const footChipSr = h('span', { className: 'ks-studio-chip', hidden: true });
  const footerEl = h('div', { className: 'ks-studio-footer' }, [
    footChipEffect,
    footChipEffort,
    footChipFont,
    footChipPerf,
    footChipSr,
  ]);

  const rootEl = h('div', { className: 'ks-studio-card' }, [headerEl, windowFrameEl, footerEl]);

  // --- Interactive Effort Drag ---
  let isDraggingEffort = false;
  function setEffortTierFromClientX(clientX, triggerFeedback) {
    const rect = effortTrackEl.getBoundingClientRect();
    if (rect.width <= 4) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const idx = Math.max(0, Math.min(3, Math.round(ratio * 3)));
    if (idx !== state.effortTier) {
      const prev = state.effortTier;
      state.effortTier = idx;
      frontVel += (EFFORT_TIER_FRONTS[idx] - EFFORT_TIER_FRONTS[prev]) * 3.8;
      if (triggerFeedback && idx === 3 && state.effortSliderShake) triggerPopoverShake();
      syncVisualChrome();
    }
  }

  function triggerPopoverShake() {
    if (!state.effortSliderShake) return;
    if (shakeTimer) clearTimeout(shakeTimer);
    effortPopoverEl.classList.remove('is-shaking');
    void effortPopoverEl.offsetWidth;
    effortPopoverEl.classList.add('is-shaking');
    shakeTimer = setTimeout(() => {
      effortPopoverEl.classList.remove('is-shaking');
      shakeTimer = 0;
    }, 280);
  }

  effortTrackEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    isDraggingEffort = true;
    try { effortTrackEl.setPointerCapture(e.pointerId); } catch {}
    setEffortTierFromClientX(e.clientX, true);
  });
  effortTrackEl.addEventListener('pointermove', (e) => {
    if (!isDraggingEffort) return;
    setEffortTierFromClientX(e.clientX, true);
  });
  const endDrag = () => { isDraggingEffort = false; };
  effortTrackEl.addEventListener('pointerup', endDrag);
  effortTrackEl.addEventListener('pointercancel', endDrag);
  effortTrackEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (state.effortTier < 3) {
        state.effortTier += 1;
        frontVel += 1.4;
        if (state.effortTier === 3) triggerPopoverShake();
        syncVisualChrome();
      }
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (state.effortTier > 0) {
        state.effortTier -= 1;
        frontVel -= 1.4;
        syncVisualChrome();
      }
    }
  });

  function getPalette() {
    const mode = state.isDark ? 'dark' : 'light';
    if (!state.themeEnabled) return PREVIEW_PALETTES[`native-${mode}`];
    return PREVIEW_PALETTES[`${state.preset}-${mode}`] || PREVIEW_PALETTES['kuromi-dark'];
  }

  function getEffortPalette() {
    const mode = state.isDark ? 'dark' : 'light';
    return EFFORT_PALETTES[state.preset === 'claude' ? 'claude' : 'kuromi'][mode];
  }

  function isMfStyle(style) {
    return Object.prototype.hasOwnProperty.call(MF_STYLE_INDEX, style);
  }

  function compileProgram(gl, vertSrc, fragSrc) {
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
    const vs = compile(gl.VERTEX_SHADER, vertSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  // --- WebGL1 Backdrop Setup ---
  function initBackdropGL() {
    if (backdropGl || destroyed) return Boolean(backdropGl);
    try {
      backdropGl = backdropCanvasEl.getContext('webgl', {
        alpha: false,
        antialias: true,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'low-power',
      });
    } catch {
      backdropGl = null;
    }
    if (!backdropGl) return false;
    const buf = backdropGl.createBuffer();
    backdropGl.bindBuffer(backdropGl.ARRAY_BUFFER, buf);
    backdropGl.bufferData(backdropGl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), backdropGl.STATIC_DRAW);
    return true;
  }

  function getBackdropProgram(style) {
    if (!backdropGl) return null;
    if (backdropPrograms.has(style)) return backdropPrograms.get(style);
    const hasDeriv = style === 'topo' ? Boolean(backdropGl.getExtension('OES_standard_derivatives')) : false;
    const prog = compileProgram(backdropGl, BACKDROP_VERT_SRC, buildBackdropFragSrc(style, hasDeriv));
    if (!prog) return null;
    const entry = {
      prog,
      loc: backdropGl.getAttribLocation(prog, 'a_pos'),
      u: {
        time: backdropGl.getUniformLocation(prog, 'u_time'),
        isChat: backdropGl.getUniformLocation(prog, 'u_isChat'),
        isDark: backdropGl.getUniformLocation(prog, 'u_isDark'),
        res: backdropGl.getUniformLocation(prog, 'u_res'),
        c0: backdropGl.getUniformLocation(prog, 'u_c0'),
        c1: backdropGl.getUniformLocation(prog, 'u_c1'),
        c2: backdropGl.getUniformLocation(prog, 'u_c2'),
        c3: backdropGl.getUniformLocation(prog, 'u_c3'),
      },
    };
    backdropPrograms.set(style, entry);
    return entry;
  }

  // --- WebGL1 Verbatim Outer FX Setup (webgl-flame / voice-glow / frosted-rays) ---
  function initOuterGL() {
    if (outerGl || destroyed) return Boolean(outerGl);
    try {
      const opts = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' };
      outerGl = outerFxCanvasEl.getContext('webgl', opts) || outerFxCanvasEl.getContext('experimental-webgl', opts);
    } catch {
      outerGl = null;
    }
    if (!outerGl) return false;
    const buf = outerGl.createBuffer();
    outerGl.bindBuffer(outerGl.ARRAY_BUFFER, buf);
    outerGl.bufferData(outerGl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), outerGl.STATIC_DRAW);
    return true;
  }

  function getOuterProgram(effect) {
    if (!outerGl) return null;
    if (outerPrograms.has(effect)) return outerPrograms.get(effect);
    const frag =
      effect === 'voice-glow'
        ? OUTER_VOICE_FRAG_SRC
        : effect === 'frosted-rays'
          ? OUTER_FROSTED_FRAG_SRC
          : OUTER_FLAME_FRAG_SRC;
    const prog = compileProgram(outerGl, FX_VERT_SRC, frag);
    if (!prog) return null;
    const entry = {
      prog,
      loc: outerGl.getAttribLocation(prog, 'a_pos'),
      u: {
        res: outerGl.getUniformLocation(prog, 'u_res'),
        cssSize: outerGl.getUniformLocation(prog, 'u_cssSize'),
        dpr: outerGl.getUniformLocation(prog, 'u_dpr'),
        time: outerGl.getUniformLocation(prog, 'u_time'),
        intensity: outerGl.getUniformLocation(prog, 'u_intensity'),
        rangePx: outerGl.getUniformLocation(prog, 'u_rangePx'),
        isLight: outerGl.getUniformLocation(prog, 'u_isLight'),
        isDark: outerGl.getUniformLocation(prog, 'u_isDark'),
        isClaude: outerGl.getUniformLocation(prog, 'u_isClaude'),
        fade: outerGl.getUniformLocation(prog, 'u_fade'),
        cardCenter: outerGl.getUniformLocation(prog, 'u_cardCenter'),
        cardHalf: outerGl.getUniformLocation(prog, 'u_cardHalf'),
        cardRadius: outerGl.getUniformLocation(prog, 'u_cardRadius'),
      },
    };
    outerPrograms.set(effect, entry);
    return entry;
  }

  // --- WebGL1 Verbatim Idle Dither Border Beam Setup ---
  function initDitherGL() {
    if (ditherGl || destroyed) return Boolean(ditherGl);
    try {
      const opts = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' };
      ditherGl = ditherFxCanvasEl.getContext('webgl', opts) || ditherFxCanvasEl.getContext('experimental-webgl', opts);
    } catch {
      ditherGl = null;
    }
    if (!ditherGl) return false;
    ditherProg = compileProgram(ditherGl, FX_VERT_SRC, IDLE_DITHER_FRAG_SRC);
    if (!ditherProg) {
      ditherGl = null;
      return false;
    }
    const buf = ditherGl.createBuffer();
    ditherGl.bindBuffer(ditherGl.ARRAY_BUFFER, buf);
    ditherGl.bufferData(ditherGl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), ditherGl.STATIC_DRAW);
    const loc = ditherGl.getAttribLocation(ditherProg, 'a_pos');
    ditherGl.enableVertexAttribArray(loc);
    ditherGl.vertexAttribPointer(loc, 2, ditherGl.FLOAT, false, 0, 0);
    ditherUniforms = {
      res: ditherGl.getUniformLocation(ditherProg, 'u_res'),
      cssSize: ditherGl.getUniformLocation(ditherProg, 'u_cssSize'),
      dpr: ditherGl.getUniformLocation(ditherProg, 'u_dpr'),
      time: ditherGl.getUniformLocation(ditherProg, 'u_time'),
      intensity: ditherGl.getUniformLocation(ditherProg, 'u_intensity'),
      rangePx: ditherGl.getUniformLocation(ditherProg, 'u_rangePx'),
      isDark: ditherGl.getUniformLocation(ditherProg, 'u_isDark'),
      fade: ditherGl.getUniformLocation(ditherProg, 'u_fade'),
      exitProg: ditherGl.getUniformLocation(ditherProg, 'u_exitProg'),
      moodCalm: ditherGl.getUniformLocation(ditherProg, 'u_moodCalm'),
      cardCenter: ditherGl.getUniformLocation(ditherProg, 'u_cardCenter'),
      cardHalf: ditherGl.getUniformLocation(ditherProg, 'u_cardHalf'),
      cardRadius: ditherGl.getUniformLocation(ditherProg, 'u_cardRadius'),
    };
    return true;
  }

  // --- WebGL2 MetalForge Effort Setup ---
  function initMfGL() {
    if (mfGl && !mfLost) return true;
    if (destroyed) return false;
    try {
      mfGl = effortCanvasEl.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'low-power',
      });
    } catch {
      mfGl = null;
    }
    if (!mfGl) return false;
    mfLost = false;
    effortCanvasEl.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      mfLost = true;
    });
    mfProg = compileProgram(mfGl, MF_VERT_SRC, MF_FRAG_SRC);
    if (!mfProg) {
      mfGl = null;
      return false;
    }
    const buf = mfGl.createBuffer();
    mfGl.bindBuffer(mfGl.ARRAY_BUFFER, buf);
    mfGl.bufferData(mfGl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), mfGl.STATIC_DRAW);
    const loc = mfGl.getAttribLocation(mfProg, 'aPos');
    mfGl.enableVertexAttribArray(loc);
    mfGl.vertexAttribPointer(loc, 2, mfGl.FLOAT, false, 0, 0);
    mfUniforms = {
      uRes: mfGl.getUniformLocation(mfProg, 'uRes'),
      uDpr: mfGl.getUniformLocation(mfProg, 'uDpr'),
      uTime: mfGl.getUniformLocation(mfProg, 'uTime'),
      uFront: mfGl.getUniformLocation(mfProg, 'uFront'),
      uTier: mfGl.getUniformLocation(mfProg, 'uTier'),
      uVel: mfGl.getUniformLocation(mfProg, 'uVel'),
      uStyle: mfGl.getUniformLocation(mfProg, 'uStyle'),
      uLight: mfGl.getUniformLocation(mfProg, 'uLight'),
      uBg: mfGl.getUniformLocation(mfProg, 'uBg'),
      uC1: mfGl.getUniformLocation(mfProg, 'uC1'),
      uC2: mfGl.getUniformLocation(mfProg, 'uC2'),
      uC3: mfGl.getUniformLocation(mfProg, 'uC3'),
      uC4: mfGl.getUniformLocation(mfProg, 'uC4'),
      uC5: mfGl.getUniformLocation(mfProg, 'uC5'),
    };
    return true;
  }

  function renderReplyWithInkFade(forcePlain) {
    const fullText = t('settings.suite.backdropPreviewReply');
    const inkMode = state.effortSliderInkFade;
    const active = !forcePlain && state.simRunning && state.viewMode === 'chat' && inkMode !== 'off';
    if (!active) {
      mockReplyText.textContent = fullText;
      return;
    }
    const pal = getPalette();
    const chars = Array.from(fullText);
    const len = chars.length;
    const head = Math.floor((inkPhase * 14) % (len + 10));
    const tailLen = 8;
    const frag = document.createDocumentFragment();
    const solidEnd = Math.max(0, Math.min(len, head - tailLen));
    if (solidEnd > 0) frag.appendChild(document.createTextNode(chars.slice(0, solidEnd).join('')));
    const visEnd = Math.min(len, head);
    for (let i = solidEnd; i < visEnd; i += 1) {
      const dist = visEnd - 1 - i;
      const ratio = (dist + 1) / (tailLen + 1);
      const sp = document.createElement('span');
      sp.textContent = chars[i];
      sp.style.opacity = (0.18 + ratio * 0.82).toFixed(2);
      if (inkMode === 'theme') sp.style.color = ratio < 0.65 ? pal.accent : pal.fg;
      frag.appendChild(sp);
    }
    if (visEnd < len) {
      const ghost = document.createElement('span');
      ghost.textContent = chars.slice(visEnd).join('');
      ghost.style.opacity = '0.16';
      frag.appendChild(ghost);
    }
    mockReplyText.textContent = '';
    mockReplyText.appendChild(frag);
  }

  function resolveRunningEffectLabel(effect) {
    const map = {
      'webgl-flame': 'settings.suite.effectWebglFlame',
      embers: 'settings.suite.effectEmbers',
      'apple-glow': 'settings.suite.effectAppleGlow',
      'voice-glow': 'settings.suite.effectVoiceGlow',
      'frosted-rays': 'settings.suite.effectFrostedRays',
      off: 'settings.suite.effectOff',
    };
    return t(map[effect] || 'settings.suite.effectWebglFlame');
  }

  function resolveEffortStyleLabel(style) {
    const map = {
      claude: 'settings.suite.effortStyleClaude',
      codex: 'settings.suite.effortStyleCodex',
      slosh: 'settings.suite.effortStyleSlosh',
      smoke: 'settings.suite.effortStyleSmoke',
      bands: 'settings.suite.effortStyleBands',
      grain: 'settings.suite.effortStyleGrain',
      liquid: 'settings.suite.effortStyleLiquid',
    };
    return t(map[style] || 'settings.suite.effortStyleSlosh');
  }

  function syncVisualChrome() {
    const pal = getPalette();
    const efPal = getEffortPalette();
    const isStrongContrast = state.contrast === 2;
    const borderCol = isStrongContrast ? pal.borderStrong : pal.border;
    const isBackdropOff = !state.themeEnabled || state.backdropStyle === 'off';
    const isChat = state.viewMode === 'chat';
    const tierLabel = EFFORT_TIER_LABELS[state.effortTier] || 'Extra';
    const tierCol = efPal.tierCol[state.effortTier] || pal.accent;

    const modeText = state.isDark ? t('settings.suite.themeDark') : t('settings.suite.themeLight');
    if (!state.themeEnabled) {
      patchText(metaBadgeEl, `${t('settings.suite.backdropPreviewNativeTheme')} · ${modeText}`);
    } else {
      const presetText = state.preset === 'claude' ? t('settings.suite.presetClaude') : t('settings.suite.presetKuromi');
      patchText(metaBadgeEl, `${presetText} · ${modeText} · ${t(resolveStyleLabelKey(state.backdropStyle))}`);
    }

    patchClasses(btnChat, { 'is-active': isChat });
    patchAttr(btnChat, 'aria-pressed', isChat ? 'true' : 'false');
    patchClasses(btnHome, { 'is-active': !isChat });
    patchAttr(btnHome, 'aria-pressed', !isChat ? 'true' : 'false');
    patchClasses(btnRun, { 'is-active': state.simRunning });
    patchAttr(btnRun, 'aria-pressed', state.simRunning ? 'true' : 'false');
    patchClasses(btnIdle, { 'is-active': !state.simRunning });
    patchAttr(btnIdle, 'aria-pressed', !state.simRunning ? 'true' : 'false');

    const effortCanShow = state.effortSliderEnabled;
    patchAttr(effortToggleBtn, 'hidden', !effortCanShow);
    patchClasses(effortToggleBtn, { 'is-active': effortCanShow && state.showEffortPopover });
    patchAttr(effortToggleBtn, 'aria-pressed', effortCanShow && state.showEffortPopover ? 'true' : 'false');

    const fontScale = state.fontSize === 12 ? 0.90 : state.fontSize === 16 ? 1.10 : 1.0;
    const intensity = Math.max(0.3, Math.min(1.6, state.runningEffectIntensity));
    const rangePx = Math.max(140, Math.min(360, state.runningEffectRange));
    windowFrameEl.style.fontFamily = resolveFontStack(state.typeface);
    windowFrameEl.style.setProperty('--pv-scale', String(fontScale));
    windowFrameEl.style.setProperty('--pv-bg', pal.bg);
    windowFrameEl.style.setProperty('--pv-sidebar', pal.sidebar);
    windowFrameEl.style.setProperty('--pv-topbar', pal.topbar);
    windowFrameEl.style.setProperty('--pv-fg', pal.fg);
    windowFrameEl.style.setProperty('--pv-muted', pal.muted);
    windowFrameEl.style.setProperty('--pv-card', pal.card);
    windowFrameEl.style.setProperty('--pv-composer', pal.composerBg);
    windowFrameEl.style.setProperty('--pv-popover', pal.popoverBg);
    windowFrameEl.style.setProperty('--pv-border', borderCol);
    windowFrameEl.style.setProperty('--pv-primary', pal.primary);
    windowFrameEl.style.setProperty('--pv-accent', pal.accent);
    windowFrameEl.style.setProperty('--pv-accent-rgb', pal.accentRgb);
    windowFrameEl.style.setProperty('--pv-fx-intensity', intensity.toFixed(2));
    windowFrameEl.style.setProperty('--pv-fx-range', `${Math.round(rangePx)}px`);
    windowFrameEl.dataset.contrast = isStrongContrast ? 'strong' : 'default';
    windowFrameEl.dataset.preset = state.themeEnabled ? state.preset : 'native';
    windowFrameEl.dataset.scheme = state.isDark ? 'dark' : 'light';
    windowFrameEl.dataset.running = state.themeEnabled && state.simRunning ? '1' : '0';
    windowFrameEl.dataset.outerEffect = state.themeEnabled ? state.runningEffect : 'off';

    // Exact CSS inner flame & rim states on composer
    composerEl.dataset.innerFlame = state.themeEnabled && state.simRunning && state.innerFlameEnabled ? '1' : '0';

    patchAttr(wbSwitchEl, 'hidden', !state.workbenchEnabled);
    patchAttr(turboPillEl, 'hidden', !state.forceTurboEnabled);

    const widthPct = resolveWidthPct(state.conversationWidth);
    mockChatGroup.style.width = widthPct;
    composerWrapEl.style.width = widthPct;

    patchAttr(mockChatGroup, 'hidden', !isChat);
    patchAttr(mockHomeGroup, 'hidden', isChat);
    patchAttr(offHintEl, 'hidden', !isBackdropOff);
    backdropCanvasEl.style.opacity = isBackdropOff ? '0' : '1';

    patchAttr(stepCompactEl, 'hidden', state.verboseConversationSteps);
    patchAttr(stepVerboseEl, 'hidden', !state.verboseConversationSteps);

    if (state.modelSelectorPosition === 'left') {
      if (modelTriggerBtn.parentNode !== composerLeftTools) composerLeftTools.appendChild(modelTriggerBtn);
    } else {
      if (modelTriggerBtn.parentNode !== composerRightTools) composerRightTools.insertBefore(modelTriggerBtn, composerActionBtn);
    }
    patchText(modelTriggerTextEl, `Gemini Neon · ${tierLabel}`);
    modelTriggerBtn.style.color = state.effortSliderEnabled && state.effortSliderTintTrigger ? tierCol : pal.muted;
    modelTriggerBtn.style.cursor = state.effortSliderEnabled ? 'pointer' : 'default';

    patchAttr(actionIconSend, 'hidden', state.simRunning);
    patchAttr(actionIconStop, 'hidden', !state.simRunning);
    patchClasses(composerActionBtn, { 'is-running': state.simRunning });

    const showQuota = state.composerQuotaBarStyle !== 'off';
    patchAttr(quotaBarEl, 'hidden', !showQuota);
    quotaBarEl.dataset.style = state.composerQuotaBarStyle;

    const showEffort = state.effortSliderEnabled && state.showEffortPopover;
    patchAttr(effortPopoverEl, 'hidden', !showEffort);
    effortPopoverEl.dataset.align = state.modelSelectorPosition;
    patchAttr(effortPermRowEl, 'hidden', state.modelSelectorPosition !== 'right');
    patchClasses(effortPermTurboEl, { 'is-active': state.forceTurboEnabled });
    patchClasses(effortPermReviewEl, { 'is-active': !state.forceTurboEnabled });
    patchText(effortTierBadgeEl, tierLabel);
    effortTierBadgeEl.style.color = tierCol;
    patchAttr(effortTrackEl, 'aria-valuenow', String(state.effortTier));
    effortTickEls.forEach((dot, i) => patchClasses(dot, { 'is-active': i <= state.effortTier }));

    const useMf = isMfStyle(state.effortSliderStyle);
    patchAttr(effortCanvasEl, 'hidden', !useMf);
    patchAttr(effort2dCanvasEl, 'hidden', useMf);

    patchText(
      footChipEffect,
      state.themeEnabled
        ? `${resolveRunningEffectLabel(state.runningEffect)} · ${intensity.toFixed(2)}× · ${Math.round(rangePx)}px`
        : t('settings.suite.backdropPreviewNativeTheme')
    );
    patchText(
      footChipEffort,
      state.effortSliderEnabled
        ? resolveEffortStyleLabel(state.effortSliderStyle)
        : `${t('settings.suite.effortEnabledLabel')}: ${t('settings.suite.off')}`
    );
    patchText(footChipFont, `${state.fontSize}px · ${isStrongContrast ? t('settings.suite.contrastStrong') : t('settings.suite.contrastDefault')}`);
    patchText(footChipPerf, `${t('settings.suite.performanceModeLabel')}: ${t(resolvePerfLabelKey(state.performanceMode))}`);
    patchAttr(footChipSr, 'hidden', !state.screenReaderMode);
    patchText(footChipSr, t('settings.suite.backdropPreviewScreenReader'));

    renderReplyWithInkFade(false);
  }

  // --- Compute exact bottom-up composer geometry for verbatim kuromi-theme.js WebGL shaders ---
  function readComposerGeom() {
    const rect = mainPaneEl.getBoundingClientRect();
    const compRect = composerEl.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20 || compRect.width < 20 || compRect.height < 10) return null;
    const cx = compRect.left - rect.left;
    const cyTop = compRect.top - rect.top;
    const cw = compRect.width;
    const ch = compRect.height;
    return {
      rect,
      cx,
      cyTop,
      cw,
      ch,
      cardCenterX: cx + cw * 0.5,
      cardCenterYFromBottom: rect.height - (cyTop + ch * 0.5),
      cardHalfX: cw * 0.5,
      cardHalfY: ch * 0.5,
      cardRadius: 12.0,
    };
  }

  // --- 1) Draw Verbatim Outer WebGL Shader (webgl-flame / voice-glow / frosted-rays) ---
  function drawOuterFxWebGL(sec, geom) {
    const isShaderEffect =
      state.themeEnabled &&
      (state.runningEffect === 'webgl-flame' || state.runningEffect === 'voice-glow' || state.runningEffect === 'frosted-rays');
    const shouldRender = isShaderEffect && runningBlend > 0.004;
    if (!shouldRender) {
      if (outerGl) {
        outerGl.clearColor(0, 0, 0, 0);
        outerGl.clear(outerGl.COLOR_BUFFER_BIT);
      }
      return;
    }
    if (!initOuterGL() || !outerGl) return;
    const entry = getOuterProgram(state.runningEffect);
    if (!entry) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(120, Math.floor(geom.rect.width * dpr));
    const h = Math.max(80, Math.floor(geom.rect.height * dpr));
    if (outerFxCanvasEl.width !== w || outerFxCanvasEl.height !== h) {
      outerFxCanvasEl.width = w;
      outerFxCanvasEl.height = h;
    }

    const pal = getPalette();
    outerGl.viewport(0, 0, w, h);
    outerGl.clearColor(0, 0, 0, 0);
    outerGl.clear(outerGl.COLOR_BUFFER_BIT);
    outerGl.useProgram(entry.prog);
    outerGl.enableVertexAttribArray(entry.loc);
    outerGl.vertexAttribPointer(entry.loc, 2, outerGl.FLOAT, false, 0, 0);
    if (entry.u.res) outerGl.uniform2f(entry.u.res, w, h);
    if (entry.u.cssSize) outerGl.uniform2f(entry.u.cssSize, geom.rect.width, geom.rect.height);
    if (entry.u.dpr) outerGl.uniform1f(entry.u.dpr, dpr);
    if (entry.u.time) outerGl.uniform1f(entry.u.time, sec);
    if (entry.u.intensity) outerGl.uniform1f(entry.u.intensity, Math.max(0.3, Math.min(1.6, state.runningEffectIntensity)));
    if (entry.u.rangePx) outerGl.uniform1f(entry.u.rangePx, Math.max(140, Math.min(360, state.runningEffectRange)));
    if (entry.u.isLight) outerGl.uniform1f(entry.u.isLight, pal.isDark > 0.5 ? 0.0 : 1.0);
    if (entry.u.isDark) outerGl.uniform1f(entry.u.isDark, pal.isDark);
    if (entry.u.isClaude) outerGl.uniform1f(entry.u.isClaude, pal.isClaude);
    if (entry.u.fade) outerGl.uniform1f(entry.u.fade, runningBlend);
    if (entry.u.cardCenter) outerGl.uniform2f(entry.u.cardCenter, geom.cardCenterX, geom.cardCenterYFromBottom);
    if (entry.u.cardHalf) outerGl.uniform2f(entry.u.cardHalf, geom.cardHalfX, geom.cardHalfY);
    if (entry.u.cardRadius) outerGl.uniform1f(entry.u.cardRadius, geom.cardRadius);
    outerGl.drawArrays(outerGl.TRIANGLE_STRIP, 0, 4);
  }

  // --- 2) Draw Verbatim Idle Dither Border Beam WebGL Shader ---
  function drawIdleDitherWebGL(sec, dt, geom) {
    const idleFade = 1.0 - runningBlend;
    if (ditherExitActive) {
      ditherExitProg = Math.min(1.0, ditherExitProg + dt * 1.45);
      if (ditherExitProg >= 1.0) {
        ditherExitActive = false;
        ditherExitProg = 0.0;
      }
    }
    const active = state.themeEnabled && state.idleDitherBeamEnabled && (idleFade > 0.004 || ditherExitActive);
    if (!active) {
      if (ditherGl) {
        ditherGl.clearColor(0, 0, 0, 0);
        ditherGl.clear(ditherGl.COLOR_BUFFER_BIT);
      }
      return;
    }
    if (!initDitherGL() || !ditherGl || !ditherProg) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(120, Math.floor(geom.rect.width * dpr));
    const h = Math.max(80, Math.floor(geom.rect.height * dpr));
    if (ditherFxCanvasEl.width !== w || ditherFxCanvasEl.height !== h) {
      ditherFxCanvasEl.width = w;
      ditherFxCanvasEl.height = h;
    }
    const pal = getPalette();
    ditherGl.viewport(0, 0, w, h);
    ditherGl.clearColor(0, 0, 0, 0);
    ditherGl.clear(ditherGl.COLOR_BUFFER_BIT);
    ditherGl.useProgram(ditherProg);
    ditherGl.uniform2f(ditherUniforms.res, w, h);
    ditherGl.uniform2f(ditherUniforms.cssSize, geom.rect.width, geom.rect.height);
    ditherGl.uniform1f(ditherUniforms.dpr, dpr);
    ditherGl.uniform1f(ditherUniforms.time, ditherExitActive ? ditherFrozenSec : sec);
    ditherGl.uniform1f(ditherUniforms.intensity, Math.max(0.35, Math.min(1.6, state.runningEffectIntensity)));
    ditherGl.uniform1f(ditherUniforms.rangePx, Math.max(140, Math.min(360, state.runningEffectRange)));
    ditherGl.uniform1f(ditherUniforms.isDark, pal.isDark);
    ditherGl.uniform1f(ditherUniforms.fade, ditherExitActive ? 1.0 : idleFade);
    ditherGl.uniform1f(ditherUniforms.exitProg, ditherExitActive ? ditherExitProg : 0.0);
    ditherGl.uniform1f(ditherUniforms.moodCalm, 0.0);
    ditherGl.uniform2f(ditherUniforms.cardCenter, geom.cardCenterX, geom.cardCenterYFromBottom);
    ditherGl.uniform2f(ditherUniforms.cardHalf, geom.cardHalfX, geom.cardHalfY);
    ditherGl.uniform1f(ditherUniforms.cardRadius, geom.cardRadius);
    ditherGl.drawArrays(ditherGl.TRIANGLE_STRIP, 0, 4);
  }

  // --- 3) Draw Verbatim Canvas2D Particles (Embers + Crystalline Snow & Wind-Sculpted Snowcap) ---
  function drawParticles2D(sec, dt, geom) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(geom.rect.width * dpr);
    const h = Math.floor(geom.rect.height * dpr);
    if (particleCanvasEl.width !== w || particleCanvasEl.height !== h) {
      particleCanvasEl.width = w;
      particleCanvasEl.height = h;
    }
    const ctx = particleCanvasEl.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, geom.rect.width, geom.rect.height);
    if (!state.themeEnabled) return;

    const pal = getPalette();
    const isLight = pal.isDark < 0.5;
    const intensity = Math.max(0.3, Math.min(1.6, state.runningEffectIntensity));
    const rangePx = Math.min(geom.rect.height * 0.85, Math.max(120, state.runningEffectRange * 0.95));

    // A) Embers (verbatim kuromi-theme.js renderOuterEmbers with composer cutout)
    if (state.runningEffect === 'embers' && runningBlend > 0.008) {
      ctx.save();
      ctx.globalCompositeOperation = isLight ? 'source-over' : 'lighter';
      const baseBottom = geom.cyTop + geom.ch + 8;
      for (let i = 0; i < embers.length; i += 1) {
        const p = embers[i];
        p.age += dt;
        const riseDist = p.age * p.vy;
        if (p.age >= p.lifeSpan || riseDist > rangePx) {
          p.age = 0;
          p.u = hash01(i, Math.floor(sec * 15), 73);
          continue;
        }
        const progress = p.age / p.lifeSpan;
        const fadeIn = Math.min(1, progress / 0.16);
        const fadeOut = 1 - Math.max(0, (progress - 0.35) / 0.65);
        const flicker = 0.72 + 0.28 * Math.sin(sec * p.flickerFreq + p.phase);
        const alpha = Math.min(0.96, fadeIn * fadeOut * flicker * 0.82 * intensity * runningBlend);
        if (alpha <= 0.01) continue;
        const x = geom.cx - 32 + p.u * (geom.cw + 64) + Math.sin(sec * p.swayFreq + p.phase) * p.swayAmp;
        const y = baseBottom - riseDist;
        const prefix = pal.emberPrefixes[p.colIdx];
        const haloR = p.radius * (isLight ? 4.8 : 4.4);
        const grad = ctx.createRadialGradient(x, y, 0, x, y, haloR);
        grad.addColorStop(0, `${prefix} ${Math.min(1, alpha * (isLight ? 0.72 : 1.15))})`);
        grad.addColorStop(0.4, `${prefix} ${(alpha * (isLight ? 0.28 : 0.45)).toFixed(3)})`);
        grad.addColorStop(1, `${prefix} 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, haloR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.isClaude > 0.5
          ? `rgba(255, 247, 237, ${Math.min(0.96, alpha * 1.1)})`
          : `rgba(253, 244, 255, ${Math.min(0.96, alpha * 1.1)})`;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.65, p.radius * 0.52), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'destination-out';
      drawRoundedRectPath(ctx, geom.cx, geom.cyTop, geom.cw, geom.ch, 12);
      ctx.fill();
      ctx.restore();
    }

    // B) Composer Snow & Wind-Sculpted Snowcap (verbatim kuromi-theme.js)
    if (state.composerSnowEnabled) {
      const targetLevel = state.simRunning ? 0.56 : 0.94;
      snowLevel += (targetLevel - snowLevel) * Math.min(1, dt * 1.4);

      // Falling crystalline snowflakes + soft powder dots above composer
      ctx.save();
      const snowTop = Math.max(10, geom.cyTop - 210);
      const snowSpan = Math.max(90, geom.cyTop - snowTop + 8);
      for (let i = 0; i < snowFlakes.length; i += 1) {
        const f = snowFlakes[i];
        f.yFrac += (f.vy * dt) / snowSpan;
        f.spin += f.spinSpeed * dt;
        if (f.yFrac > 1.0) {
          f.yFrac = 0;
          f.u = hash01(i, Math.floor(sec * 11), 97);
        }
        const fx = geom.cx - 28 + f.u * (geom.cw + 56) + Math.sin(sec * f.swayFreq + f.phase) * f.swayAmp;
        const fy = snowTop + f.yFrac * snowSpan;
        const edgeAlpha = Math.sin(Math.min(1, f.yFrac) * Math.PI);
        const alpha = edgeAlpha * f.opacity * (isLight ? 0.92 : 0.96);
        if (alpha < 0.02) continue;
        if (f.isCrystal) {
          drawCrystallineSnowflake(ctx, fx, fy, f.radius, f.spin, alpha, isLight);
        } else {
          ctx.fillStyle = isLight ? `rgba(110, 146, 194, ${alpha.toFixed(3)})` : `rgba(244, 248, 255, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(fx, fy, f.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Sculpted multi-layer snow ridge flush along composer top border (with quota-bar tucking!)
      const capW = Math.max(40, geom.cw - 20);
      const capX = geom.cx + 10;
      const baseY = geom.cyTop + 1;
      const steps = 96;
      const maxH = 11.2;
      const backMaxH = 12.6;
      const hasQuotaTab = state.composerQuotaBarStyle === 'tab';
      const hasQuotaSplit = state.composerQuotaBarStyle === 'transparent';
      const frontPts = [];
      const backPts = [];
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const x = capX + u * capW;
        const edgeFactor = Math.abs(u * 2 - 1);
        const localScale = Math.pow(Math.max(0, Math.min(1, snowLevel * 1.24 - (1 - edgeFactor) * 0.24 * (1 - snowLevel))), 0.86);
        let upFactor = 1.0;
        if (hasQuotaTab && u < 0.56) upFactor = 0.28;
        else if (hasQuotaSplit) upFactor = 0.62;
        frontPts.push({ x, y: baseY - sampleSnowDriftHeight(u, 0) * maxH * upFactor * localScale });
        backPts.push({ x, y: baseY - sampleSnowDriftHeight(u, 0.085) * backMaxH * upFactor * localScale });
      }
      const traceDrift = (pts) => {
        ctx.beginPath();
        ctx.moveTo(capX, baseY);
        ctx.lineTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i += 1) {
          const prev = pts[i - 1];
          const curr = pts[i];
          ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
        }
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
        ctx.lineTo(capX + capW, baseY);
        ctx.closePath();
      };
      ctx.save();
      const backGrad = ctx.createLinearGradient(0, baseY - backMaxH, 0, baseY);
      backGrad.addColorStop(0, isLight ? 'rgba(235, 244, 254, 0.78)' : 'rgba(232, 242, 252, 0.72)');
      backGrad.addColorStop(1, isLight ? 'rgba(142, 170, 204, 0.42)' : 'rgba(152, 178, 208, 0.34)');
      traceDrift(backPts);
      ctx.fillStyle = backGrad;
      ctx.fill();

      const frontGrad = ctx.createLinearGradient(0, baseY - maxH, 0, baseY);
      frontGrad.addColorStop(0, 'rgba(255, 255, 255, 0.97)');
      frontGrad.addColorStop(0.5, 'rgba(235, 242, 251, 0.92)');
      frontGrad.addColorStop(1, isLight ? 'rgba(148, 174, 204, 0.76)' : 'rgba(156, 178, 204, 0.64)');
      traceDrift(frontPts);
      ctx.fillStyle = frontGrad;
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(frontPts[0].x, frontPts[0].y);
      for (let i = 1; i < frontPts.length; i += 1) {
        const prev = frontPts[i - 1];
        const curr = frontPts[i];
        ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // --- 4) Draw Effort Slider Track (WebGL2 MetalForge OR Canvas2D Claude/Codex) ---
  function drawEffortTrack(sec) {
    if (!state.effortSliderEnabled || !state.showEffortPopover) return;
    const rect = effortTrackEl.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 8) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(80, Math.floor(rect.width * dpr));
    const h = Math.max(20, Math.floor(rect.height * dpr));
    const efPal = getEffortPalette();
    const tierNorm = state.effortTier / 3;

    if (isMfStyle(state.effortSliderStyle) && initMfGL() && mfGl && mfProg) {
      if (effortCanvasEl.width !== w || effortCanvasEl.height !== h) {
        effortCanvasEl.width = w;
        effortCanvasEl.height = h;
      }
      const mfPal = efPal.mf[state.effortSliderStyle] || efPal.mf.slosh;
      mfGl.viewport(0, 0, w, h);
      mfGl.useProgram(mfProg);
      mfGl.uniform2f(mfUniforms.uRes, w, h);
      mfGl.uniform1f(mfUniforms.uDpr, dpr);
      mfGl.uniform1f(mfUniforms.uTime, sec);
      mfGl.uniform1f(mfUniforms.uFront, curFront);
      mfGl.uniform1f(mfUniforms.uTier, tierNorm);
      mfGl.uniform1f(mfUniforms.uVel, frontVel);
      mfGl.uniform1f(mfUniforms.uStyle, MF_STYLE_INDEX[state.effortSliderStyle]);
      mfGl.uniform1f(mfUniforms.uLight, state.isDark ? 0.0 : 1.0);
      mfGl.uniform3fv(mfUniforms.uBg, hexToRgb01(mfPal.bg));
      mfGl.uniform3fv(mfUniforms.uC1, hexToRgb01(mfPal.c1));
      mfGl.uniform3fv(mfUniforms.uC2, hexToRgb01(mfPal.c2));
      mfGl.uniform3fv(mfUniforms.uC3, hexToRgb01(mfPal.c3));
      mfGl.uniform3fv(mfUniforms.uC4, hexToRgb01(mfPal.c4));
      mfGl.uniform3fv(mfUniforms.uC5, hexToRgb01(mfPal.c5));
      mfGl.drawArrays(mfGl.TRIANGLE_STRIP, 0, 4);
      return;
    }

    const canvas2d = isMfStyle(state.effortSliderStyle) ? effortCanvasEl : effort2dCanvasEl;
    if (canvas2d.width !== w || canvas2d.height !== h) {
      canvas2d.width = w;
      canvas2d.height = h;
    }
    const ctx = canvas2d.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cssW = rect.width;
    const cssH = rect.height;
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = state.isDark ? 'rgba(18, 15, 28, 0.92)' : 'rgba(236, 232, 245, 0.92)';
    ctx.fillRect(0, 0, cssW, cssH);

    const fillW = Math.max(8, curFront * cssW);
    if (state.effortSliderStyle === 'codex') {
      const stops = efPal.codexStops[state.effortTier] || efPal.codexStops[3];
      const grad = ctx.createLinearGradient(0, 0, fillW, 0);
      stops.forEach((col, i) => grad.addColorStop(stops.length > 1 ? i / (stops.length - 1) : 1, col));
      ctx.fillStyle = grad;
      drawRoundedRectPath(ctx, 0, 0, fillW, cssH, 8);
      ctx.fill();
      ctx.fillStyle = efPal.codexStarTint;
      for (let i = 0; i < codexStars.length; i += 1) {
        const st = codexStars[i];
        const sx = ((st.x + sec * (0.04 + 0.04 * tierNorm)) % 1) * (fillW - 4);
        const sy = 4 + st.y * (cssH - 8);
        const tw = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(sec * st.sp + st.ph), 2);
        ctx.globalAlpha = tw * 0.9;
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return;
    }

    const wash = ctx.createLinearGradient(0, 0, fillW, 0);
    wash.addColorStop(0, `rgba(${efPal.matrixWashRgb}, 0.06)`);
    wash.addColorStop(1, `rgba(${efPal.matrixWashRgb}, ${state.isDark ? 0.34 : 0.24})`);
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, fillW, cssH);

    const rows = 5;
    const cell = 3.2;
    const gap = 2.0;
    const step = cell + gap;
    const cols = Math.floor(fillW / step);
    const yOff = (cssH - (rows * step - gap)) * 0.5;
    const pulseX = ((sec * (1.2 + tierNorm * 1.4)) % 1.35) * cols;
    const baseCellCol = state.effortTier >= 3 ? efPal.matrixCellTier3 : efPal.matrixCell;
    const pulseCol = state.effortTier >= 3 ? efPal.matrixPulseTier3 : efPal.matrixPulse;
    for (let c = 0; c < cols; c += 1) {
      const colFrac = cols > 1 ? c / cols : 1;
      const pulse = Math.exp(-Math.pow(c - pulseX, 2) / 14);
      for (let r = 0; r < rows; r += 1) {
        const hVal = hash01(c, r, 101);
        if (hVal > 0.38 + colFrac * 0.62 + pulse * 0.25) continue;
        ctx.fillStyle = pulse > 0.45 ? pulseCol : baseCellCol;
        ctx.globalAlpha = Math.min(1, (0.24 + colFrac * 0.62) * (0.65 + 0.35 * Math.sin(sec * 3.0 + hVal * 18)) + pulse * 0.45);
        ctx.fillRect(3 + c * step, yOff + r * step, cell, cell);
      }
    }
    ctx.globalAlpha = 1;
  }

  // --- Unified 60fps Loop ---
  function drawFrame(now) {
    rafId = 0;
    if (destroyed) return;
    if (document.hidden || rootEl.offsetParent === null) {
      rafId = requestAnimationFrame(drawFrame);
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTs) * 0.001));
    lastFrameTs = now;
    const sec = ((now - startTs) * 0.001) % 3600;

    const targetChat = state.viewMode === 'chat' ? 1.0 : 0.0;
    chatBlend += (targetChat - chatBlend) * Math.min(1, dt * 8);
    const targetRun = state.simRunning ? 1.0 : 0.0;
    runningBlend += (targetRun - runningBlend) * Math.min(1, dt * 6.5);

    const targetFront = EFFORT_TIER_FRONTS[state.effortTier] ?? 0.96;
    frontVel += ((targetFront - curFront) * 120 - frontVel * 14) * dt;
    curFront = Math.max(0.08, Math.min(1.0, curFront + frontVel * dt));

    // 1) Backdrop WebGL
    if (state.themeEnabled && state.backdropStyle !== 'off' && initBackdropGL()) {
      const rect = backdropCanvasEl.getBoundingClientRect();
      if (rect.width >= 10 && rect.height >= 10) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(120, Math.floor(rect.width * dpr));
        const h = Math.max(80, Math.floor(rect.height * dpr));
        if (backdropCanvasEl.width !== w || backdropCanvasEl.height !== h) {
          backdropCanvasEl.width = w;
          backdropCanvasEl.height = h;
          backdropGl.viewport(0, 0, w, h);
        }
        const entry = getBackdropProgram(state.backdropStyle);
        if (entry) {
          const pal = getPalette();
          backdropGl.useProgram(entry.prog);
          backdropGl.enableVertexAttribArray(entry.loc);
          backdropGl.vertexAttribPointer(entry.loc, 2, backdropGl.FLOAT, false, 0, 0);
          backdropGl.uniform1f(entry.u.time, sec);
          backdropGl.uniform1f(entry.u.isChat, chatBlend);
          backdropGl.uniform1f(entry.u.isDark, pal.isDark);
          backdropGl.uniform2f(entry.u.res, w, h);
          backdropGl.uniform3fv(entry.u.c0, pal.c0);
          backdropGl.uniform3fv(entry.u.c1, pal.c1);
          backdropGl.uniform3fv(entry.u.c2, pal.c2);
          backdropGl.uniform3fv(entry.u.c3, pal.c3);
          backdropGl.drawArrays(backdropGl.TRIANGLE_STRIP, 0, 4);
        }
      }
    }

    // 2) Authentic WebGL Outer FX + Idle Dither + 2D Embers/Snow
    const geom = readComposerGeom();
    if (geom) {
      drawOuterFxWebGL(sec, geom);
      drawIdleDitherWebGL(sec, dt, geom);
      drawParticles2D(sec, dt, geom);
    }

    // 3) Effort Slider Track
    drawEffortTrack(sec);

    // 4) Streaming Ink Fade
    if (state.simRunning && state.viewMode === 'chat' && state.effortSliderInkFade !== 'off') {
      inkPhase += dt;
      if (now - lastInkRenderTs > 55) {
        lastInkRenderTs = now;
        renderReplyWithInkFade(false);
      }
    }

    rafId = requestAnimationFrame(drawFrame);
  }

  function ensureLoop() {
    if (destroyed || rafId || typeof requestAnimationFrame !== 'function') return;
    lastFrameTs = performance.now();
    rafId = requestAnimationFrame(drawFrame);
  }

  function setViewMode(mode) {
    state.viewMode = mode === 'home' ? 'home' : 'chat';
    syncVisualChrome();
  }

  function triggerDitherExit() {
    ditherFrozenSec = ((performance.now() - startTs) * 0.001) % 3600;
    ditherExitActive = true;
    ditherExitProg = 0.01;
  }

  function setSimRunning(running) {
    const next = Boolean(running);
    if (next && !state.simRunning && state.idleDitherBeamEnabled && state.themeEnabled) {
      triggerDitherExit();
    } else if (!next) {
      ditherExitActive = false;
      ditherExitProg = 0.0;
    }
    state.simRunning = next;
    syncVisualChrome();
  }

  function update(next = {}, opts = {}) {
    if (typeof next.themeEnabled === 'boolean') state.themeEnabled = next.themeEnabled;
    if (typeof next.preset === 'string') state.preset = next.preset === 'claude' ? 'claude' : 'kuromi';
    if (typeof next.isDark === 'boolean') state.isDark = next.isDark;
    if (typeof next.backdropStyle === 'string') state.backdropStyle = next.backdropStyle;
    if (typeof next.runningEffect === 'string') state.runningEffect = next.runningEffect;
    if (typeof next.runningEffectIntensity === 'number' && Number.isFinite(next.runningEffectIntensity)) state.runningEffectIntensity = next.runningEffectIntensity;
    if (typeof next.runningEffectRange === 'number' && Number.isFinite(next.runningEffectRange)) state.runningEffectRange = next.runningEffectRange;
    if (typeof next.innerFlameEnabled === 'boolean') state.innerFlameEnabled = next.innerFlameEnabled;
    if (typeof next.idleDitherBeamEnabled === 'boolean') state.idleDitherBeamEnabled = next.idleDitherBeamEnabled;
    if (typeof next.composerSnowEnabled === 'boolean') state.composerSnowEnabled = next.composerSnowEnabled;
    if (typeof next.performanceMode === 'string') state.performanceMode = next.performanceMode;
    if (typeof next.contrast === 'number') state.contrast = next.contrast === 2 ? 2 : 1;
    if (typeof next.typeface === 'string' && next.typeface) state.typeface = next.typeface;
    if (typeof next.fontSize === 'number' && Number.isFinite(next.fontSize)) state.fontSize = next.fontSize;
    if (typeof next.workbenchEnabled === 'boolean') state.workbenchEnabled = next.workbenchEnabled;
    if (typeof next.forceTurboEnabled === 'boolean') state.forceTurboEnabled = next.forceTurboEnabled;
    if (typeof next.verboseConversationSteps === 'boolean') state.verboseConversationSteps = next.verboseConversationSteps;
    if (typeof next.conversationWidth === 'number') state.conversationWidth = next.conversationWidth;
    if (typeof next.screenReaderMode === 'boolean') state.screenReaderMode = next.screenReaderMode;
    if (typeof next.effortSliderEnabled === 'boolean') state.effortSliderEnabled = next.effortSliderEnabled;
    if (typeof next.modelSelectorPosition === 'string') state.modelSelectorPosition = next.modelSelectorPosition === 'left' ? 'left' : 'right';
    if (typeof next.effortSliderStyle === 'string') state.effortSliderStyle = next.effortSliderStyle;
    if (typeof next.effortSliderInkFade === 'string') state.effortSliderInkFade = next.effortSliderInkFade;
    if (typeof next.effortSliderShake === 'boolean') state.effortSliderShake = next.effortSliderShake;
    if (typeof next.effortSliderTintTrigger === 'boolean') state.effortSliderTintTrigger = next.effortSliderTintTrigger;
    if (typeof next.composerQuotaBarStyle === 'string') state.composerQuotaBarStyle = next.composerQuotaBarStyle;

    if (opts.focus === 'running') {
      state.viewMode = 'chat';
      if (!state.simRunning && state.idleDitherBeamEnabled && state.themeEnabled) triggerDitherExit();
      state.simRunning = true;
    } else if (opts.focus === 'idle') {
      state.viewMode = 'chat';
      ditherExitActive = false;
      ditherExitProg = 0.0;
      state.simRunning = false;
    } else if (opts.focus === 'effort') {
      state.showEffortPopover = true;
      frontVel += 1.25;
      if (opts.shakeDemo && state.effortSliderShake) {
        state.effortTier = 3;
        triggerPopoverShake();
      }
    } else if (opts.focus === 'chat') {
      state.viewMode = 'chat';
    }

    syncVisualChrome();
    ensureLoop();
  }

  function refreshLabels() {
    patchText(titleEl, t('settings.suite.backdropPreviewTitle'));
    patchText(btnChat, t('settings.suite.backdropPreviewChat'));
    patchText(btnHome, t('settings.suite.backdropPreviewHome'));
    patchText(btnRun, t('settings.suite.backdropPreviewRunning'));
    patchText(btnIdle, t('settings.suite.backdropPreviewIdle'));
    patchText(effortToggleBtn, t('settings.suite.backdropPreviewEffortToggle'));
    patchText(wbChatText, t('settings.suite.backdropPreviewWbChat'));
    patchText(wbBoardText, t('settings.suite.backdropPreviewWbBoard'));
    patchText(turboPillText, t('settings.suite.backdropPreviewTurboBadge'));
    patchText(newChatLabel, t('settings.suite.backdropPreviewNewChat'));
    patchText(offHintEl, t('settings.suite.backdropPreviewOffHint'));
    patchText(mockHomeGreeting, t('settings.suite.backdropPreviewGreeting'));
    patchText(mockUserBubble, t('settings.suite.backdropPreviewUserMsg'));
    patchText(stepCompactText, t('settings.suite.backdropPreviewStepCompact'));
    patchText(stepVerboseLine1, t('settings.suite.backdropPreviewStepVerbose1'));
    patchText(stepVerboseLine2, t('settings.suite.backdropPreviewStepVerbose2'));
    patchText(stepVerboseLine3, t('settings.suite.backdropPreviewStepVerbose3'));
    patchText(composerPlaceholderEl, t('settings.suite.backdropPreviewComposerPlaceholder'));
    patchText(effortHeadingEl, t('settings.suite.backdropPreviewEffortHeading'));
    patchText(effortHintEl, t('settings.suite.backdropPreviewEffortHint'));
    patchText(effortPermTurboEl, t('settings.suite.backdropPreviewPermTurbo'));
    patchText(effortPermReviewEl, t('settings.suite.backdropPreviewPermReview'));
    patchText(quotaWeeklyLabel, t('settings.suite.backdropPreviewQuotaWeekly'));
    patchText(quotaResetEl, `(${t('settings.suite.backdropPreviewQuotaReset')})`);
    syncVisualChrome();
  }

  function destroy() {
    destroyed = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (shakeTimer) {
      clearTimeout(shakeTimer);
      shakeTimer = 0;
    }
    for (const ctxGl of [backdropGl, outerGl, ditherGl, mfGl]) {
      try { ctxGl?.getExtension?.('WEBGL_lose_context')?.loseContext?.(); } catch {}
    }
    backdropGl = null;
    outerGl = null;
    ditherGl = null;
    mfGl = null;
    backdropPrograms.clear();
    outerPrograms.clear();
  }

  syncVisualChrome();
  ensureLoop();

  return {
    el: rootEl,
    update,
    refreshLabels,
    destroy,
  };
}
