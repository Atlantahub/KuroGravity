(function () {
  'use strict';

  var VERSION =
    typeof window.__KUROMI_PLUGIN_VERSION__ === 'string' && window.__KUROMI_PLUGIN_VERSION__.trim()
      ? window.__KUROMI_PLUGIN_VERSION__.trim()
      : '2.4.1';
  var STYLE_ID = 'kurogravity-effort-slider-styles';
  var MENU_STYLE_ID = 'kurogravity-effort-slider-menu-styles';
  var INK_STYLE_ID = 'kurogravity-effort-slider-ink-styles';
  var SETTINGS_KEY = 'kuromi.effortSlider.settings.v1';
  var GLOBAL_KEY = '__KUROMI_SUITE_EFFORT__';
  var LEGACY_KEY = '__KUROMI_EFFORT_SLIDER__';
  var ONBOARDING_GUARD_KEY = '__KUROMI_ONBOARDING_GLITCH_GUARD__';
  var ONBOARDING_GUARD_MW_ID = 'kurogravity:onboarding-glitch-guard';
  var VALID_PERF_MODES = { off: true, balanced: true, eco: true };
  var perfMode =
    typeof window.__KUROMI_PERFORMANCE_MODE__ === 'string' && VALID_PERF_MODES[window.__KUROMI_PERFORMANCE_MODE__]
      ? window.__KUROMI_PERFORMANCE_MODE__
      : 'eco';
  var isBlurSettled =
    typeof document !== 'undefined' && typeof document.hasFocus === 'function'
      ? !document.hasFocus()
      : false;
  var blurTimerId = 0;
  function isPerfSleeping() {
    if (perfMode === 'off') return false;
    if (typeof document !== 'undefined' && document.hidden) return true;
    return perfMode === 'eco' && isBlurSettled;
  }

  function reclaimLegacyStandalone() {
    try {
      var legacy = window[LEGACY_KEY];
      if (!legacy || legacy.__kurogravityShield) return;
      var oldVer = legacy.version || '0.3.2';
      var oldHash = legacy.sourceHash || '';
      if (typeof legacy.destroy === 'function') {
        try { legacy.destroy(); } catch (_) {}
      }
      window[LEGACY_KEY] = {
        __kurogravityShield: true,
        version: oldVer,
        sourceHash: oldHash,
        getSettings: function () {
          return window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].getSettings === 'function'
            ? window[GLOBAL_KEY].getSettings()
            : {};
        },
        openSettings: function () {
          if (window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].openSettings === 'function') {
            window[GLOBAL_KEY].openSettings();
          }
        },
        destroy: function () {},
      };
    } catch (_) {}
  }

  reclaimLegacyStandalone();

  if (window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].destroy === 'function') {
    try { window[GLOBAL_KEY].destroy(); } catch (_) {}
  }

  if (window.__KUROMI_EFFORT_ENABLED__ === false) {
    try {
      if (document.documentElement) {
        document.documentElement.removeAttribute('data-kes-ink');
        document.documentElement.removeAttribute('data-kes-theme');
        document.documentElement.removeAttribute('data-kes-scheme');
      }
      var disabledStyleEl = document.getElementById(STYLE_ID);
      if (disabledStyleEl) disabledStyleEl.remove();
      var disabledMenuStyleEl = document.getElementById(MENU_STYLE_ID);
      if (disabledMenuStyleEl) disabledMenuStyleEl.remove();
      var disabledInkStyleEl = document.getElementById(INK_STYLE_ID);
      if (disabledInkStyleEl) disabledInkStyleEl.remove();
      document.querySelectorAll('.kes-section, .kes-perm-section, .kes-settings-panel').forEach(function (el) { el.remove(); });
      document.querySelectorAll('.kes-panel-enhanced').forEach(function (el) {
        el.classList.remove('kes-panel-enhanced');
        delete el.dataset.kesBound;
      });
      document.querySelectorAll('[data-kes-tinted], [data-kes-tint-val]').forEach(function (el) {
        el.style.color = '';
        delete el.dataset.kesTinted;
        delete el.dataset.kesTintVal;
      });
      document.querySelectorAll('[data-kes-hidden-usage]').forEach(function (el) { el.removeAttribute('data-kes-hidden-usage'); });
      document.querySelectorAll('[data-kes-part="orch-picker-effort"]').forEach(function (el) { el.removeAttribute('data-kes-part'); });
      document.querySelectorAll('[data-kes-footer-swap],[data-kes-footer-left],[data-kes-footer-right],[data-kes-footer-attach],[data-kes-footer-model],[data-kes-footer-actions],[data-kes-footer-perm-hidden]').forEach(function (el) {
        el.removeAttribute('data-kes-footer-swap');
        el.removeAttribute('data-kes-footer-left');
        el.removeAttribute('data-kes-footer-right');
        el.removeAttribute('data-kes-footer-attach');
        el.removeAttribute('data-kes-footer-model');
        el.removeAttribute('data-kes-footer-actions');
        el.removeAttribute('data-kes-footer-perm-hidden');
      });
    } catch (_) {}
    return;
  }

  var isDestroyed = false;
  var boundPanelHandlers = [];
  var EFFORT_ORDER = ['off', 'low', 'medium', 'high', 'xhigh', 'max'];
  var EFFORT_LABELS = {
    off: 'Off',
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    xhigh: 'Extra',
    max: 'Max',
  };
  var PAREN_EFFORT_RE = /^(.*?)\s*\((off|low|medium|high|xhigh|extra\s+high|extra|max)(?:\s+thinking)?\)\s*$/i;
  var DISPLAY_EFFORT_RE = /^(.*?)\s+(off|low|medium|high|xhigh|extra\s+high|extra|max|关|低|中|高|超高|极高)$/i;

  var STYLES_META = [
    {
      id: 'claude',
      name: 'Claude 点阵像素矩阵',
      nameEn: 'Claude Pixel Matrix',
      short: 'Claude 矩阵',
      shortEn: 'Claude Matrix',
      desc: '点阵像素矩阵自左向右渐亮脉冲',
      descEn: 'Left-to-right glowing pixel matrix pulse',
    },
    {
      id: 'codex',
      name: 'Codex 星空流光条',
      nameEn: 'Codex Starfield Bar',
      short: 'Codex 星空',
      shortEn: 'Codex Starfield',
      desc: '28px 胶囊斜向扫光与穿梭星尘',
      descEn: '28px capsule diagonal sweep with drifting stardust',
    },
    {
      id: 'slosh',
      name: 'Slosh 波涛涌浪',
      nameEn: 'Slosh Storm Surge',
      short: '波涛涌浪',
      shortEn: 'Slosh Surge',
      desc: '全段滚浪翻涌、白沫浪脊与飞溅水花',
      descEn: 'Rolling storm swells with whitecap crests & spray',
    },
    {
      id: 'smoke',
      name: 'Smoke 烟羽雾霭',
      nameEn: 'Smoke Plume',
      short: '烟羽雾霭',
      shortEn: 'Smoke Plume',
      desc: '卷动湍流烟雾与发光羽化前沿',
      descEn: 'Turbulent swirling smoke with a luminous feathered front',
    },
    {
      id: 'bands',
      name: 'Bands 金属分条',
      nameEn: 'Bands Brushed Strips',
      short: '金属分条',
      shortEn: 'Metal Bands',
      desc: '多层拉丝金属条错位滞后推进',
      descEn: 'Staggered brushed metallic strips with elastic lag',
    },
    {
      id: 'grain',
      name: 'Grain 晶粒喷散',
      nameEn: 'Grain Particle Spray',
      short: '晶粒喷散',
      shortEn: 'Grain Spray',
      desc: '高密像素晶粒前沿消融与闪烁',
      descEn: 'High-density sparkling pixel grains dissolving at the front',
    },
    {
      id: 'liquid',
      name: 'Liquid 流体波纹',
      nameEn: 'Liquid Wavefront',
      short: '流体波纹',
      shortEn: 'Liquid Wave',
      desc: '有机波浪液面与多层折射光晕',
      descEn: 'Organic fluid meniscus with layered specular refraction',
    },
  ];

  var MF_STYLE_INDEX = { slosh: 0, smoke: 1, bands: 2, grain: 3, liquid: 4 };
  var STYLE_PAD = { claude: 14, codex: 14, slosh: 28, smoke: 28, bands: 28, grain: 28, liquid: 28 };

  var PALETTES = {
    kuromi: {
      dark: {
        tierCol: ['#7d70a6', '#8b5cf6', '#e879f9', '#f472b6'],
        triggerCol: { off: '#8b80a8', low: '#9c92ba', medium: '#a78bfa', high: '#e879f9', xhigh: '#f472b6', max: '#f472b6' },
        swatches: {
          claude: 'linear-gradient(90deg, #4c1d95 0%, #8b5cf6 50%, #e9d5ff 100%)',
          codex: 'linear-gradient(90deg, #3b82f6, #9333ea, #f472b6)',
          slosh: 'linear-gradient(90deg, #061645, #2563eb, #93c5fd, #e9d5ff)',
          smoke: 'linear-gradient(90deg, #1a1229, #7c3aed, #e879f9, #fce7f3)',
          bands: 'linear-gradient(90deg, #0d111d, #4c5f94, #c4d7ff, #ffffff)',
          grain: 'linear-gradient(90deg, #2e1065, #9333ea, #d8b4fe, #ffffff)',
          liquid: 'linear-gradient(90deg, #0b194a, #1d4ed8, #38bdf8, #e0f2fe)',
        },
        matrixWashRgb: '168,85,247',
        matrixWashStart: 'rgba(168,85,247,0.04)',
        matrixCell: 'rgb(208,192,246)',
        matrixCellTier3: 'rgb(228,178,246)',
        matrixPulse: 'rgb(247,243,255)',
        matrixPulseTier3: 'rgb(255,240,252)',
        codexGrad: [
          'linear-gradient(90deg, #437be8 0%, #638ff9 100%)',
          'linear-gradient(90deg, #3b82f6 0%, #6366f1 100%)',
          'linear-gradient(90deg, #3b1178 0%, #6d28d9 35%, #9333ea 70%, #c084fc 100%)',
          'linear-gradient(90deg, #3b1178 0%, #7c3aed 32%, #c026d3 68%, #f472b6 100%)',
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
        tierCol: ['#6b608a', '#6d28d9', '#7e22ce', '#db2777'],
        triggerCol: { off: '#6b608a', low: '#6b608a', medium: '#6d28d9', high: '#a21caf', xhigh: '#db2777', max: '#db2777' },
        swatches: {
          claude: 'linear-gradient(90deg, #6d28d9 0%, #8b5cf6 55%, #c4b5fd 100%)',
          codex: 'linear-gradient(90deg, #2563eb, #7c3aed, #db2777)',
          slosh: 'linear-gradient(90deg, #1e3a8a, #3b82f6, #93c5fd)',
          smoke: 'linear-gradient(90deg, #4c1d95, #9333ea, #f472b6)',
          bands: 'linear-gradient(90deg, #334155, #64748b, #cbd5e1)',
          grain: 'linear-gradient(90deg, #5b21b6, #9333ea, #e879f9)',
          liquid: 'linear-gradient(90deg, #1d4ed8, #0ea5e9, #7dd3fc)',
        },
        matrixWashRgb: '124,58,237',
        matrixWashStart: 'rgba(139,92,246,0.03)',
        matrixCell: 'rgb(138,110,208)',
        matrixCellTier3: 'rgb(184,78,162)',
        matrixPulse: 'rgb(255,245,255)',
        matrixPulseTier3: 'rgb(255,240,250)',
        codexGrad: [
          'linear-gradient(90deg, #437be8 0%, #638ff9 100%)',
          'linear-gradient(90deg, #3b82f6 0%, #6366f1 100%)',
          'linear-gradient(90deg, #4c1d95 0%, #6d28d9 35%, #9333ea 70%, #c084fc 100%)',
          'linear-gradient(90deg, #581c87 0%, #7c3aed 32%, #c026d3 68%, #ec4899 100%)',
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
        tierCol: ['#8f8578', '#c25934', '#d97757', '#f0a37e'],
        triggerCol: { off: '#8f8578', low: '#a39e93', medium: '#d97757', high: '#ec936c', xhigh: '#f5c69e', max: '#f5c69e' },
        swatches: {
          claude: 'linear-gradient(90deg, #6e2d16 0%, #d97757 55%, #fde6c4 100%)',
          codex: 'linear-gradient(90deg, #5c5349, #c25934, #f5c69e)',
          slosh: 'linear-gradient(90deg, #1b0b06 0%, #7c2d12 52%, #e07b52 86%, #fff1e0 100%)',
          smoke: 'linear-gradient(90deg, #1a1412 0%, #5c2818 45%, #c8643c 78%, #1a1412 100%)',
          bands: 'linear-gradient(180deg, #362f29 0%, #b8a391 25%, #2b2520 50%, #dfd0c0 75%, #362f29 100%)',
          grain: 'repeating-linear-gradient(90deg, #7d3318 0 2px, #f0a37e 2px 3px, #29140c 3px 5px)',
          liquid: 'linear-gradient(90deg, #1c0f08 0%, #9a3a18 48%, #f09562 82%, #ffe9cf 100%)',
        },
        matrixWashRgb: '217,119,87',
        matrixWashStart: 'rgba(217,119,87,0.04)',
        matrixCell: 'rgb(236,166,136)',
        matrixCellTier3: 'rgb(248,200,166)',
        matrixPulse: 'rgb(255,243,230)',
        matrixPulseTier3: 'rgb(255,248,238)',
        codexGrad: [
          'linear-gradient(90deg, #4b4640 0%, #787066 100%)',
          'linear-gradient(90deg, #7d361c 0%, #b54d28 100%)',
          'linear-gradient(90deg, #6e2b14 0%, #b54d28 38%, #d97757 74%, #ec936c 100%)',
          'linear-gradient(90deg, #7d3116 0%, #c25934 34%, #e5835c 70%, #f5c69e 100%)',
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
        triggerCol: { off: '#786c5e', low: '#786c5e', medium: '#a94724', high: '#b8502b', xhigh: '#c2410c', max: '#c2410c' },
        swatches: {
          claude: 'linear-gradient(90deg, #9a3412 0%, #b8502b 55%, #e5835c 100%)',
          codex: 'linear-gradient(90deg, #8a7d6c, #b8502b, #e5835c)',
          slosh: 'linear-gradient(90deg, #7c2d12, #c25934, #f5b994)',
          smoke: 'linear-gradient(90deg, #7c2d12, #b8502b, #f0a37e)',
          bands: 'linear-gradient(90deg, #443c35, #8a7a6b, #dfd3c6)',
          grain: 'linear-gradient(90deg, #8a3416, #c25934, #f5b994)',
          liquid: 'linear-gradient(90deg, #7c2d12, #c25934, #f5b994)',
        },
        matrixWashRgb: '184,80,43',
        matrixWashStart: 'rgba(184,80,43,0.04)',
        matrixCell: 'rgb(184,88,52)',
        matrixCellTier3: 'rgb(194,65,12)',
        matrixPulse: 'rgb(255,245,235)',
        matrixPulseTier3: 'rgb(255,240,224)',
        codexGrad: [
          'linear-gradient(90deg, #9e9182 0%, #b8ab9c 100%)',
          'linear-gradient(90deg, #9a4020 0%, #b8502b 100%)',
          'linear-gradient(90deg, #8a3518 0%, #b8502b 40%, #d97757 76%, #e58a65 100%)',
          'linear-gradient(90deg, #9a3412 0%, #c25934 36%, #d97757 72%, #f0a37e 100%)',
        ],
        codexStarTint: '#fde6c4',
        mf: {
          slosh: { bg: '#ede4d5', c1: '#6e2810', c2: '#a8421e', c3: '#d66b43', c4: '#f3ad86', c5: '#fff6ec' },
          smoke: { bg: '#ede4d5', c1: '#662814', c2: '#9e4020', c3: '#cf6842', c4: '#f2ae88', c5: '#fff7ee' },
          bands: { bg: '#ebe2d4', c1: '#3b332c', c2: '#66584b', c3: '#9c8977', c4: '#dbd0c3', c5: '#fffcf7' },
          grain: { bg: '#ede4d5', c1: '#752b12', c2: '#b54924', c3: '#df7850', c4: '#f6bc96', c5: '#fff8ef' },
          liquid: { bg: '#ede4d5', c1: '#6e2910', c2: '#ad4620', c3: '#da7046', c4: '#f4b188', c5: '#fff6eb' },
        },
      },
    },
    native: {
      dark: {
        tierCol: ['#71717a', '#60a5fa', '#38bdf8', '#818cf8'],
        triggerCol: { off: '#71717a', low: '#a1a1aa', medium: '#60a5fa', high: '#38bdf8', xhigh: '#93c5fd', max: '#93c5fd' },
        swatches: {
          claude: 'linear-gradient(90deg, #1e40af 0%, #3b82f6 55%, #bae6fd 100%)',
          codex: 'linear-gradient(90deg, #3f3f46, #3b82f6, #38bdf8)',
          slosh: 'linear-gradient(90deg, #061645, #0f3db2, #4794ff, #c7e6ff)',
          smoke: 'linear-gradient(90deg, #1a1229, #6b38b8, #e0c7ff)',
          bands: 'linear-gradient(90deg, #0b0e16, #526b9e, #b8d9ff, #f5fcff)',
          grain: 'linear-gradient(90deg, #4c248c, #b280ff, #ebd9ff)',
          liquid: 'linear-gradient(90deg, #0b194a, #0e4fc7, #42b8fa, #a3edff)',
        },
        matrixWashRgb: '56,189,248',
        matrixWashStart: 'rgba(56,189,248,0.04)',
        matrixCell: 'rgb(147,197,253)',
        matrixCellTier3: 'rgb(165,243,252)',
        matrixPulse: 'rgb(240,249,255)',
        matrixPulseTier3: 'rgb(248,250,252)',
        codexGrad: [
          'linear-gradient(90deg, #3f3f46 0%, #71717a 100%)',
          'linear-gradient(90deg, #1d4ed8 0%, #3b82f6 100%)',
          'linear-gradient(90deg, #1e3a8a 0%, #2563eb 38%, #38bdf8 74%, #7dd3fc 100%)',
          'linear-gradient(90deg, #1e3a8a 0%, #3b82f6 34%, #38bdf8 68%, #a5b4fc 100%)',
        ],
        codexStarTint: '#bae6fd',
        mf: {
          slosh: { bg: '#10131b', c1: '#040819', c2: '#061645', c3: '#0f3db2', c4: '#4794ff', c5: '#c7e6ff' },
          smoke: { bg: '#131019', c1: '#1a1229', c2: '#462180', c3: '#6b38b8', c4: '#b98eff', c5: '#ece0ff' },
          bands: { bg: '#1b1c1e', c1: '#0b0e16', c2: '#1c263d', c3: '#526b9e', c4: '#b8d9ff', c5: '#f5fcff' },
          grain: { bg: '#141118', c1: '#28134f', c2: '#4c248c', c3: '#b280ff', c4: '#dcc2ff', c5: '#f7f0ff' },
          liquid: { bg: '#18191d', c1: '#090b16', c2: '#0b194a', c3: '#0e4fc7', c4: '#42b8fa', c5: '#a3edff' },
        },
      },
      light: {
        tierCol: ['#71717a', '#2563eb', '#0284c7', '#4f46e5'],
        triggerCol: { off: '#71717a', low: '#71717a', medium: '#2563eb', high: '#0284c7', xhigh: '#4f46e5', max: '#4f46e5' },
        swatches: {
          claude: 'linear-gradient(90deg, #1d4ed8 0%, #3b82f6 55%, #93c5fd 100%)',
          codex: 'linear-gradient(90deg, #71717a, #2563eb, #0ea5e9)',
          slosh: 'linear-gradient(90deg, #1e3a8a, #2563eb, #93c5fd)',
          smoke: 'linear-gradient(90deg, #4c1d95, #7c3aed, #d8b4fe)',
          bands: 'linear-gradient(90deg, #334155, #64748b, #cbd5e1)',
          grain: 'linear-gradient(90deg, #5b21b6, #8b5cf6, #ddd6fe)',
          liquid: 'linear-gradient(90deg, #1d4ed8, #0ea5e9, #7dd3fc)',
        },
        matrixWashRgb: '37,99,235',
        matrixWashStart: 'rgba(37,99,235,0.03)',
        matrixCell: 'rgb(59,130,246)',
        matrixCellTier3: 'rgb(79,70,229)',
        matrixPulse: 'rgb(240,249,255)',
        matrixPulseTier3: 'rgb(238,242,255)',
        codexGrad: [
          'linear-gradient(90deg, #9ca3af 0%, #cbd5e1 100%)',
          'linear-gradient(90deg, #2563eb 0%, #3b82f6 100%)',
          'linear-gradient(90deg, #1e40af 0%, #2563eb 38%, #0ea5e9 76%, #38bdf8 100%)',
          'linear-gradient(90deg, #1d4ed8 0%, #0284c7 34%, #4f46e5 70%, #818cf8 100%)',
        ],
        codexStarTint: '#e0f2fe',
        mf: {
          slosh: { bg: '#e8ecf4', c1: '#152a6b', c2: '#1d4ed8', c3: '#3b82f6', c4: '#93c5fd', c5: '#f0f7ff' },
          smoke: { bg: '#eceaf5', c1: '#3b1875', c2: '#6d28d9', c3: '#9333ea', c4: '#d8b4fe', c5: '#faf5ff' },
          bands: { bg: '#e9ecf2', c1: '#263147', c2: '#46587a', c3: '#748bb8', c4: '#c7d9f7', c5: '#ffffff' },
          grain: { bg: '#ece9f5', c1: '#431a8a', c2: '#7c3aed', c3: '#a855f7', c4: '#ddd6fe', c5: '#ffffff' },
          liquid: { bg: '#e7edf5', c1: '#123175', c2: '#1357c9', c3: '#26a6f5', c4: '#7dd3fc', c5: '#f0f9ff' },
        },
      },
    },
  };

  function resolveThemePreset() {
    if (window.__KUROMI_THEME_ENABLED__ === false) return 'native';
    try {
      var docPreset = document.documentElement && document.documentElement.getAttribute('data-kuromi-theme-preset');
      if (docPreset === 'claude' || docPreset === 'kuromi') return docPreset;
      var bodyPreset = document.body && document.body.getAttribute('data-kuromi-theme-preset');
      if (bodyPreset === 'claude' || bodyPreset === 'kuromi') return bodyPreset;
    } catch (_) {}
    if (window.__KUROMI_THEME_PRESET__ === 'claude') return 'claude';
    return 'kuromi';
  }

  function isLightMode() {
    try {
      var body = document.body;
      var root = document.documentElement;
      if (
        (body && (body.classList.contains('theme-dark') || body.classList.contains('dark'))) ||
        (root && root.classList.contains('dark'))
      ) {
        return false;
      }
      if (body && body.classList.contains('theme-light')) return true;
      return typeof getComputedStyle === 'function' && getComputedStyle(root).colorScheme === 'light';
    } catch (_) {
      return false;
    }
  }

  function getPalette() {
    var preset = resolveThemePreset();
    var scheme = isLightMode() ? 'light' : 'dark';
    var group = PALETTES[preset] || PALETTES.kuromi;
    return group[scheme] || group.dark;
  }

  function effortToTier(effort, r) {
    if (effort === 'off' || effort === 'low') return 0;
    if (effort === 'medium') return 1;
    if (effort === 'high') return 2;
    if (effort === 'xhigh' || effort === 'max') return 3;
    return Math.min(3, Math.round(r * 3));
  }

  function syncCanvasDpr(cv, ctx2d, cssW, cssH) {
    var dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    var w = Math.max(1, Math.round(cssW));
    var h = Math.max(1, Math.round(cssH));
    var bw = Math.round(w * dpr);
    var bh = Math.round(h * dpr);
    if (cv.width !== bw || cv.height !== bh) {
      cv.width = bw;
      cv.height = bh;
    }
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: w, h: h };
  }

  function normalizeStyleVal(val) {
    var s = typeof val === 'string' ? val.trim().toLowerCase() : '';
    return STYLES_META.some(function (m) { return m.id === s; }) ? s : 'claude';
  }

  function normalizeInkFadeVal(val) {
    var s = typeof val === 'string' ? val.trim().toLowerCase() : '';
    if (s === 'kuromi') return 'theme';
    return s === 'ink' || s === 'theme' || s === 'off' ? s : 'ink';
  }

  function normalizeModelSelectorPosVal(val) {
    var s = typeof val === 'string' ? val.trim().toLowerCase() : '';
    return s === 'left' ? 'left' : 'right';
  }

  function readLocalStorageSettings() {
    var out = {};
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return out;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.style === 'string' && STYLES_META.some(function (m) { return m.id === parsed.style; })) {
          out.style = parsed.style;
        }
        if (typeof parsed.shake === 'boolean') out.shake = parsed.shake;
        if (typeof parsed.tintTrigger === 'boolean') out.tintTrigger = parsed.tintTrigger;
        if (typeof parsed.inkFade === 'string') out.inkFade = normalizeInkFadeVal(parsed.inkFade);
        if (typeof parsed.modelSelectorPosition === 'string') {
          out.modelSelectorPosition = normalizeModelSelectorPosVal(parsed.modelSelectorPosition);
        }
      }
    } catch (_) {}
    return out;
  }

  function saveSettings(s) {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (_) {}
  }

  function emitEffortConfigChange(s) {
    try {
      window.dispatchEvent(new CustomEvent('kurogravity:effort-config-change', {
        detail: {
          effortSliderStyle: s.style,
          effortSliderShake: Boolean(s.shake),
          effortSliderTintTrigger: Boolean(s.tintTrigger),
          effortSliderInkFade: s.inkFade,
          modelSelectorPosition: normalizeModelSelectorPosVal(s.modelSelectorPosition),
        },
      }));
    } catch (_) {}
  }

  var needsMigrationEmit = false;
  function resolveInitialSettings() {
    var def = { style: 'claude', shake: true, tintTrigger: true, inkFade: 'ink', modelSelectorPosition: 'right' };
    var explicit = window.__KUROMI_EFFORT_CONFIG_EXPLICIT__ === true;
    var cfg = window.__KUROMI_EFFORT_CONFIG__;
    if (explicit && cfg && typeof cfg === 'object') {
      var next = {
        style: normalizeStyleVal(cfg.style),
        shake: cfg.shake !== false,
        tintTrigger: cfg.tintTrigger !== false,
        inkFade: normalizeInkFadeVal(cfg.inkFade),
        modelSelectorPosition: normalizeModelSelectorPosVal(cfg.modelSelectorPosition),
      };
      saveSettings(next);
      return next;
    }
    var stored = readLocalStorageSettings();
    var merged = {
      style: stored.style || def.style,
      shake: typeof stored.shake === 'boolean' ? stored.shake : def.shake,
      tintTrigger: typeof stored.tintTrigger === 'boolean' ? stored.tintTrigger : def.tintTrigger,
      inkFade: stored.inkFade || def.inkFade,
      modelSelectorPosition: stored.modelSelectorPosition || def.modelSelectorPosition,
    };
    if (
      merged.style !== def.style ||
      merged.shake !== def.shake ||
      merged.tintTrigger !== def.tintTrigger ||
      merged.inkFade !== def.inkFade ||
      merged.modelSelectorPosition !== def.modelSelectorPosition
    ) {
      needsMigrationEmit = true;
    }
    return merged;
  }

  var settings = resolveInitialSettings();

  function syncInkAttribute() {
    if (document.documentElement) {
      document.documentElement.setAttribute('data-kes-ink', settings.inkFade);
    }
  }

  var THEME_VARS = {
    kuromi: {
      dark: {
        divider: 'rgba(168,85,247,0.14)',
        rowRadius: '10px',
        rowHover: 'rgba(128,120,165,0.08)',
        rowT2Border: 'rgba(168,85,247,0.28)',
        rowT3Border: 'rgba(244,114,182,0.42)',
        rowT3Shadow: '0 0 16px -4px rgba(244,114,182,0.32)',
        rowT3Bg: 'rgba(244,114,182,0.04)',
        val0: '#9c92ba',
        val1: '#a78bfa',
        val2: '#e879f9',
        val3: '#f472b6',
        val2Shadow: '0 0 10px rgba(232,121,249,0.45)',
        val3Shadow: '0 0 12px rgba(244,114,182,0.75), 0 0 4px rgba(255,255,255,0.45)',
        focusRing: 'rgba(168,85,247,0.55)',
        tubeBg: 'rgba(15,12,24,0.45)',
        tubeBorder: 'rgba(192,132,252,0.30)',
        pistonBg: 'linear-gradient(180deg, #3b2d59, #1b142a)',
        trackBg: 'rgba(128,128,145,0.18)',
        trackShadow: 'inset 0 1px 2px rgba(0,0,0,0.3), inset 0 0 0 1px rgba(255,255,255,0.07)',
        dotBg: 'rgba(255,255,255,0.42)',
        knobShadow: '0 2px 8px rgba(0,0,0,0.45), 0 0 0 0.5px rgba(0,0,0,0.14)',
        ringBg: '#181424',
        railBg: 'rgba(139,128,168,0.22)',
        jelBorder: 'rgba(168,85,247,0.18)',
        panelBg: 'rgba(21,17,32,0.92)',
        panelBlur: 'blur(14px)',
        panelText: '#f3effc',
        panelBorder: 'rgba(244,114,182,0.36)',
        panelRadius: '14px',
        panelShadow: '0 16px 42px rgba(0,0,0,0.6), 0 0 24px rgba(168,85,247,0.18)',
        panelHdBorder: 'rgba(168,85,247,0.18)',
        optHover: 'rgba(168,85,247,0.13)',
        optActiveBg: 'rgba(168,85,247,0.20)',
        optActiveBorder: 'rgba(244,114,182,0.45)',
        accent: '#f472b6',
        tglBg: 'rgba(168,85,247,0.08)',
        tglBorder: 'rgba(168,85,247,0.24)',
        tglOnBg: 'rgba(244,114,182,0.16)',
        tglOnBorder: '#f472b6',
        tglOnText: '#f472b6',
        swatchShadow: '0 0 6px rgba(168,85,247,0.35)',
      },
      light: {
        divider: 'rgba(109,40,217,0.14)',
        rowRadius: '10px',
        rowHover: 'rgba(109,40,217,0.06)',
        rowT2Border: 'rgba(124,58,237,0.26)',
        rowT3Border: 'rgba(219,39,119,0.36)',
        rowT3Shadow: '0 0 14px -4px rgba(219,39,119,0.22)',
        rowT3Bg: 'rgba(219,39,119,0.04)',
        val0: '#6b608a',
        val1: '#6d28d9',
        val2: '#7e22ce',
        val3: '#db2777',
        val2Shadow: 'none',
        val3Shadow: '0 0 8px rgba(219,39,119,0.28)',
        focusRing: 'rgba(109,40,217,0.48)',
        tubeBg: 'rgba(109,40,217,0.10)',
        tubeBorder: 'rgba(124,58,237,0.28)',
        pistonBg: 'linear-gradient(180deg, #ffffff, #e8dcfb)',
        trackBg: 'rgba(109,40,217,0.10)',
        trackShadow: 'inset 0 1px 2px rgba(60,30,110,0.12), inset 0 0 0 1px rgba(109,40,217,0.16)',
        dotBg: 'rgba(98,70,168,0.45)',
        knobShadow: '0 2px 6px rgba(60,30,110,0.28), 0 0 0 1px rgba(109,40,217,0.18)',
        ringBg: '#ffffff',
        railBg: 'rgba(109,40,217,0.18)',
        jelBorder: 'rgba(109,40,217,0.18)',
        panelBg: 'rgba(255,255,255,0.94)',
        panelBlur: 'blur(14px)',
        panelText: '#1f1730',
        panelBorder: 'rgba(109,40,217,0.26)',
        panelRadius: '14px',
        panelShadow: '0 14px 36px rgba(98,70,168,0.22)',
        panelHdBorder: 'rgba(109,40,217,0.16)',
        optHover: 'rgba(124,58,237,0.08)',
        optActiveBg: 'rgba(124,58,237,0.14)',
        optActiveBorder: 'rgba(219,39,119,0.42)',
        accent: '#db2777',
        tglBg: 'rgba(124,58,237,0.07)',
        tglBorder: 'rgba(124,58,237,0.22)',
        tglOnBg: 'rgba(219,39,119,0.12)',
        tglOnBorder: '#db2777',
        tglOnText: '#db2777',
        swatchShadow: '0 1px 4px rgba(98,70,168,0.25)',
      },
    },
    claude: {
      dark: {
        divider: 'rgba(245,240,230,0.09)',
        rowRadius: '8px',
        rowHover: 'rgba(245,240,230,0.06)',
        rowT2Border: 'rgba(217,119,87,0.28)',
        rowT3Border: 'rgba(240,163,126,0.40)',
        rowT3Shadow: '0 0 14px -4px rgba(217,119,87,0.24)',
        rowT3Bg: 'rgba(217,119,87,0.05)',
        val0: '#a39e93',
        val1: '#d97757',
        val2: '#ec936c',
        val3: '#f5c69e',
        val2Shadow: '0 0 8px rgba(217,119,87,0.32)',
        val3Shadow: '0 0 10px rgba(240,163,126,0.45)',
        focusRing: 'rgba(217,119,87,0.55)',
        tubeBg: 'rgba(16,15,14,0.68)',
        tubeBorder: 'rgba(217,119,87,0.32)',
        pistonBg: 'linear-gradient(180deg, #332e29, #1b1a18)',
        trackBg: 'rgba(245,240,230,0.12)',
        trackShadow: 'inset 0 1px 2px rgba(0,0,0,0.35), inset 0 0 0 1px rgba(245,240,230,0.08)',
        dotBg: 'rgba(245,240,230,0.36)',
        knobShadow: '0 2px 7px rgba(0,0,0,0.48), 0 0 0 0.5px rgba(0,0,0,0.16)',
        ringBg: '#1b1a18',
        railBg: 'rgba(245,240,230,0.16)',
        jelBorder: 'rgba(217,119,87,0.22)',
        panelBg: '#1b1a18',
        panelBlur: 'none',
        panelText: '#f2efe9',
        panelBorder: 'rgba(245,240,230,0.14)',
        panelRadius: '10px',
        panelShadow: '0 18px 42px rgba(0,0,0,0.65)',
        panelHdBorder: 'rgba(245,240,230,0.10)',
        optHover: 'rgba(245,240,230,0.06)',
        optActiveBg: 'rgba(217,119,87,0.16)',
        optActiveBorder: 'rgba(217,119,87,0.46)',
        accent: '#f0a37e',
        tglBg: 'rgba(245,240,230,0.05)',
        tglBorder: 'rgba(245,240,230,0.13)',
        tglOnBg: 'rgba(217,119,87,0.18)',
        tglOnBorder: '#d97757',
        tglOnText: '#f5c69e',
        swatchShadow: '0 1px 4px rgba(0,0,0,0.4)',
      },
      light: {
        divider: 'rgba(54,38,22,0.12)',
        rowRadius: '8px',
        rowHover: 'rgba(54,38,22,0.055)',
        rowT2Border: 'rgba(184,80,43,0.26)',
        rowT3Border: 'rgba(194,65,12,0.36)',
        rowT3Shadow: '0 0 12px -4px rgba(184,80,43,0.18)',
        rowT3Bg: 'rgba(184,80,43,0.045)',
        val0: '#786c5e',
        val1: '#a94724',
        val2: '#b8502b',
        val3: '#c2410c',
        val2Shadow: 'none',
        val3Shadow: '0 0 6px rgba(194,65,12,0.20)',
        focusRing: 'rgba(184,80,43,0.45)',
        tubeBg: 'rgba(54,38,22,0.09)',
        tubeBorder: 'rgba(184,80,43,0.28)',
        pistonBg: 'linear-gradient(180deg, #fdf9f2, #e6dece)',
        trackBg: 'rgba(54,38,22,0.10)',
        trackShadow: 'inset 0 1px 2px rgba(54,38,22,0.12), inset 0 0 0 1px rgba(54,38,22,0.14)',
        dotBg: 'rgba(91,80,68,0.42)',
        knobShadow: '0 2px 6px rgba(54,38,22,0.24), 0 0 0 1px rgba(54,38,22,0.14)',
        ringBg: '#f6efe3',
        railBg: 'rgba(54,38,22,0.15)',
        jelBorder: 'rgba(184,80,43,0.20)',
        panelBg: '#f6efe3',
        panelBlur: 'none',
        panelText: '#201a14',
        panelBorder: 'rgba(54,38,22,0.16)',
        panelRadius: '10px',
        panelShadow: '0 14px 34px rgba(32,26,20,0.18)',
        panelHdBorder: 'rgba(54,38,22,0.10)',
        optHover: 'rgba(54,38,22,0.055)',
        optActiveBg: 'rgba(184,80,43,0.13)',
        optActiveBorder: 'rgba(184,80,43,0.42)',
        accent: '#b8502b',
        tglBg: 'rgba(54,38,22,0.05)',
        tglBorder: 'rgba(54,38,22,0.15)',
        tglOnBg: 'rgba(184,80,43,0.13)',
        tglOnBorder: '#b8502b',
        tglOnText: '#a94724',
        swatchShadow: '0 1px 3px rgba(54,38,22,0.20)',
      },
    },
    native: {
      dark: {
        divider: 'rgba(255,255,255,0.10)',
        rowRadius: '10px',
        rowHover: 'rgba(255,255,255,0.06)',
        rowT2Border: 'rgba(56,189,248,0.26)',
        rowT3Border: 'rgba(129,140,248,0.38)',
        rowT3Shadow: '0 0 14px -4px rgba(56,189,248,0.25)',
        rowT3Bg: 'rgba(56,189,248,0.05)',
        val0: '#a1a1aa',
        val1: '#60a5fa',
        val2: '#38bdf8',
        val3: '#93c5fd',
        val2Shadow: '0 0 8px rgba(56,189,248,0.32)',
        val3Shadow: '0 0 10px rgba(129,140,248,0.45)',
        focusRing: 'rgba(56,189,248,0.52)',
        tubeBg: 'rgba(24,24,28,0.65)',
        tubeBorder: 'rgba(96,165,250,0.30)',
        pistonBg: 'linear-gradient(180deg, #3f3f46, #18181b)',
        trackBg: 'rgba(255,255,255,0.12)',
        trackShadow: 'inset 0 1px 2px rgba(0,0,0,0.3), inset 0 0 0 1px rgba(255,255,255,0.08)',
        dotBg: 'rgba(255,255,255,0.38)',
        knobShadow: '0 2px 7px rgba(0,0,0,0.44), 0 0 0 0.5px rgba(0,0,0,0.14)',
        ringBg: '#18181b',
        railBg: 'rgba(255,255,255,0.16)',
        jelBorder: 'rgba(96,165,250,0.22)',
        panelBg: 'rgba(24,24,28,0.95)',
        panelBlur: 'blur(12px)',
        panelText: '#f4f4f5',
        panelBorder: 'rgba(255,255,255,0.13)',
        panelRadius: '12px',
        panelShadow: '0 16px 40px rgba(0,0,0,0.58)',
        panelHdBorder: 'rgba(255,255,255,0.10)',
        optHover: 'rgba(255,255,255,0.06)',
        optActiveBg: 'rgba(59,130,246,0.18)',
        optActiveBorder: 'rgba(96,165,250,0.45)',
        accent: '#60a5fa',
        tglBg: 'rgba(255,255,255,0.06)',
        tglBorder: 'rgba(255,255,255,0.14)',
        tglOnBg: 'rgba(56,189,248,0.16)',
        tglOnBorder: '#38bdf8',
        tglOnText: '#93c5fd',
        swatchShadow: '0 1px 4px rgba(0,0,0,0.36)',
      },
      light: {
        divider: 'rgba(24,24,27,0.10)',
        rowRadius: '10px',
        rowHover: 'rgba(24,24,27,0.05)',
        rowT2Border: 'rgba(2,132,199,0.24)',
        rowT3Border: 'rgba(79,70,229,0.32)',
        rowT3Shadow: '0 0 12px -4px rgba(37,99,235,0.18)',
        rowT3Bg: 'rgba(37,99,235,0.04)',
        val0: '#71717a',
        val1: '#2563eb',
        val2: '#0284c7',
        val3: '#4f46e5',
        val2Shadow: 'none',
        val3Shadow: '0 0 6px rgba(79,70,229,0.22)',
        focusRing: 'rgba(37,99,235,0.45)',
        tubeBg: 'rgba(37,99,235,0.08)',
        tubeBorder: 'rgba(37,99,235,0.24)',
        pistonBg: 'linear-gradient(180deg, #ffffff, #e4e4e7)',
        trackBg: 'rgba(24,24,27,0.09)',
        trackShadow: 'inset 0 1px 2px rgba(24,24,27,0.10), inset 0 0 0 1px rgba(24,24,27,0.12)',
        dotBg: 'rgba(82,82,91,0.40)',
        knobShadow: '0 2px 6px rgba(24,24,27,0.22), 0 0 0 1px rgba(24,24,27,0.12)',
        ringBg: '#ffffff',
        railBg: 'rgba(24,24,27,0.14)',
        jelBorder: 'rgba(37,99,235,0.18)',
        panelBg: 'rgba(255,255,255,0.96)',
        panelBlur: 'blur(12px)',
        panelText: '#18181b',
        panelBorder: 'rgba(24,24,27,0.14)',
        panelRadius: '12px',
        panelShadow: '0 14px 32px rgba(24,24,27,0.14)',
        panelHdBorder: 'rgba(24,24,27,0.09)',
        optHover: 'rgba(24,24,27,0.05)',
        optActiveBg: 'rgba(37,99,235,0.10)',
        optActiveBorder: 'rgba(37,99,235,0.38)',
        accent: '#2563eb',
        tglBg: 'rgba(24,24,27,0.05)',
        tglBorder: 'rgba(24,24,27,0.14)',
        tglOnBg: 'rgba(37,99,235,0.12)',
        tglOnBorder: '#2563eb',
        tglOnText: '#1d4ed8',
        swatchShadow: '0 1px 3px rgba(24,24,27,0.18)',
      },
    },
  };

  var INK_RAMPS = {
    kuromi: {
      dark: {
        ink: ['rgba(237,233,247,0.14)', 'rgba(237,233,247,0.30)', 'rgba(237,233,247,0.50)', 'rgba(237,233,247,0.72)', 'rgba(237,233,247,0.88)'],
        theme: ['rgba(244,114,182,0.22)', 'rgba(232,121,249,0.40)', 'rgba(216,180,254,0.62)', 'rgba(233,213,255,0.82)', 'rgba(243,239,252,0.92)'],
      },
      light: {
        ink: ['rgba(38,31,54,0.14)', 'rgba(38,31,54,0.30)', 'rgba(38,31,54,0.50)', 'rgba(38,31,54,0.72)', 'rgba(38,31,54,0.88)'],
        theme: ['rgba(219,39,119,0.24)', 'rgba(168,85,247,0.44)', 'rgba(124,58,237,0.65)', 'rgba(98,70,168,0.82)', 'rgba(54,38,88,0.92)'],
      },
    },
    claude: {
      dark: {
        ink: ['rgba(242,239,233,0.14)', 'rgba(242,239,233,0.30)', 'rgba(242,239,233,0.50)', 'rgba(242,239,233,0.72)', 'rgba(242,239,233,0.88)'],
        theme: ['rgba(194,89,52,0.24)', 'rgba(217,119,87,0.42)', 'rgba(240,163,126,0.64)', 'rgba(245,198,158,0.82)', 'rgba(242,239,233,0.92)'],
      },
      light: {
        ink: ['rgba(32,26,20,0.14)', 'rgba(32,26,20,0.30)', 'rgba(32,26,20,0.50)', 'rgba(32,26,20,0.72)', 'rgba(32,26,20,0.88)'],
        theme: ['rgba(194,65,12,0.22)', 'rgba(184,80,43,0.42)', 'rgba(169,71,36,0.62)', 'rgba(110,45,22,0.82)', 'rgba(32,26,20,0.92)'],
      },
    },
    native: {
      dark: {
        ink: ['rgba(244,244,245,0.14)', 'rgba(244,244,245,0.30)', 'rgba(244,244,245,0.50)', 'rgba(244,244,245,0.72)', 'rgba(244,244,245,0.88)'],
        theme: ['rgba(56,189,248,0.22)', 'rgba(96,165,250,0.42)', 'rgba(129,140,248,0.62)', 'rgba(191,219,254,0.82)', 'rgba(244,244,245,0.92)'],
      },
      light: {
        ink: ['rgba(24,24,27,0.14)', 'rgba(24,24,27,0.30)', 'rgba(24,24,27,0.50)', 'rgba(24,24,27,0.72)', 'rgba(24,24,27,0.88)'],
        theme: ['rgba(37,99,235,0.22)', 'rgba(2,132,199,0.42)', 'rgba(79,70,229,0.62)', 'rgba(30,64,175,0.82)', 'rgba(24,24,27,0.92)'],
      },
    },
  };

  function buildThemeCssBlocks() {
    var out = [];
    var themes = ['kuromi', 'claude', 'native'];
    var schemes = ['dark', 'light'];
    for (var i = 0; i < themes.length; i++) {
      var th = themes[i];
      for (var j = 0; j < schemes.length; j++) {
        var sc = schemes[j];
        var v = THEME_VARS[th][sc];
        out.push(
          'html[data-kes-theme="' + th + '"][data-kes-scheme="' + sc + '"] {' +
          '--kes-divider:' + v.divider + ';' +
          '--kes-row-radius:' + v.rowRadius + ';' +
          '--kes-row-hover:' + v.rowHover + ';' +
          '--kes-row-t2-border:' + v.rowT2Border + ';' +
          '--kes-row-t3-border:' + v.rowT3Border + ';' +
          '--kes-row-t3-shadow:' + v.rowT3Shadow + ';' +
          '--kes-row-t3-bg:' + v.rowT3Bg + ';' +
          '--kes-val-0:' + v.val0 + ';' +
          '--kes-val-1:' + v.val1 + ';' +
          '--kes-val-2:' + v.val2 + ';' +
          '--kes-val-3:' + v.val3 + ';' +
          '--kes-val-2-shadow:' + v.val2Shadow + ';' +
          '--kes-val-3-shadow:' + v.val3Shadow + ';' +
          '--kes-focus-ring:' + v.focusRing + ';' +
          '--kes-tube-bg:' + v.tubeBg + ';' +
          '--kes-tube-border:' + v.tubeBorder + ';' +
          '--kes-piston-bg:' + v.pistonBg + ';' +
          '--kes-track-bg:' + v.trackBg + ';' +
          '--kes-track-shadow:' + v.trackShadow + ';' +
          '--kes-dot-bg:' + v.dotBg + ';' +
          '--kes-knob-shadow:' + v.knobShadow + ';' +
          '--kes-ring-bg:' + v.ringBg + ';' +
          '--kes-rail-bg:' + v.railBg + ';' +
          '--kes-jel-border:' + v.jelBorder + ';' +
          '--kes-panel-bg:' + v.panelBg + ';' +
          '--kes-panel-blur:' + v.panelBlur + ';' +
          '--kes-panel-text:' + v.panelText + ';' +
          '--kes-panel-border:' + v.panelBorder + ';' +
          '--kes-panel-radius:' + v.panelRadius + ';' +
          '--kes-panel-shadow:' + v.panelShadow + ';' +
          '--kes-panel-hd-border:' + v.panelHdBorder + ';' +
          '--kes-opt-hover:' + v.optHover + ';' +
          '--kes-opt-active-bg:' + v.optActiveBg + ';' +
          '--kes-opt-active-border:' + v.optActiveBorder + ';' +
          '--kes-accent:' + v.accent + ';' +
          '--kes-tgl-bg:' + v.tglBg + ';' +
          '--kes-tgl-border:' + v.tglBorder + ';' +
          '--kes-tgl-on-bg:' + v.tglOnBg + ';' +
          '--kes-tgl-on-border:' + v.tglOnBorder + ';' +
          '--kes-tgl-on-text:' + v.tglOnText + ';' +
          '--kes-swatch-shadow:' + v.swatchShadow + ';' +
          '}'
        );
      }
    }
    return out.join('\n');
  }

  var CSS = [
    '@keyframes kes-rise { 0%{transform:translateY(32%) scale(0.95);opacity:0} 70%{transform:translateY(-5%) scale(1.02);opacity:1} 100%{transform:translateY(0) scale(1);opacity:1} }',
    '@keyframes kes-shake { 0%{translate:0 0} 20%{translate:2.5px 0} 40%{translate:-2px 0} 60%{translate:1.5px 0} 80%{translate:-0.8px 0} 100%{translate:0 0} }',
    '@keyframes kes-sweep { 0%{transform:translateX(-120%)} 100%{transform:translateX(180%)} }',
    buildThemeCssBlocks(),
    '[data-testid="model-selector-panel"].kes-panel-enhanced { width: 358px !important; min-width: 358px !important; max-width: min(378px, calc(100vw - 24px)) !important; max-height: min(36rem, calc(100vh - 88px)) !important; box-sizing: border-box !important; }',
    '[data-kes-hidden-usage="1"], [data-testid="model-selector-plan-footer"], [data-testid="model-selector-view-usage"] { display:none !important; }',
    '.agy-composer-footer[data-kes-footer-swap="1"] { gap: 4px !important; }',
    '.agy-composer-footer[data-kes-footer-swap="1"] > [data-kes-footer-left="1"],',
    '.agy-composer-footer[data-kes-footer-swap="1"] > [data-kes-footer-right="1"] { display: contents !important; }',
    '.agy-composer-footer[data-kes-footer-swap="1"] [data-kes-footer-attach="1"] { order: 1 !important; flex-shrink: 0 !important; }',
    '.agy-composer-footer[data-kes-footer-swap="1"] #ag-usage-monitor-capsule { order: 2 !important; margin-left: 2px !important; margin-right: auto !important; flex-shrink: 1 !important; min-width: 0 !important; }',
    '.agy-composer-footer[data-kes-footer-swap="1"] [data-kes-footer-model="1"] { order: 3 !important; margin-left: auto !important; margin-right: 2px !important; flex-shrink: 1 !important; min-width: 0 !important; }',
    '.agy-composer-footer[data-kes-footer-swap="1"] [data-kes-footer-perm-hidden="1"] { display: none !important; }',
    '.agy-composer-footer[data-kes-footer-swap="1"] [data-kes-footer-actions="1"] { order: 4 !important; flex-shrink: 0 !important; }',
    '.kes-section, .kes-section *, .kes-perm-section, .kes-perm-section *, .kes-settings-panel, .kes-settings-panel * { box-sizing:border-box; user-select:none !important; -webkit-user-select:none !important; outline:none !important; }',
    '.kes-section { position:relative; display:flex; flex-direction:column; flex-shrink:0; width:100%; padding:3px 2px 3px; }',
    '.kes-section.kes-has-divider { border-top:1px solid var(--kes-divider, rgba(168,85,247,0.14)); margin-top:2px; padding-top:5px; }',
    '.kes-row { position:relative; display:flex; flex-direction:column; width:100%; padding:7px 10px 9px; border-radius:var(--kes-row-radius, 10px); border:1px solid transparent; background:transparent; transition:border-color .22s, box-shadow .22s, background-color .2s; }',
    '.kes-row:hover { background:var(--kes-row-hover, rgba(128,120,165,0.08)); }',
    '.kes-row.kes-shake { animation: kes-shake 0.22s ease-out; }',
    '.kes-row[data-tier="2"] { border-color: var(--kes-row-t2-border, rgba(168,85,247,0.28)); }',
    '.kes-row[data-tier="3"] { border-color: var(--kes-row-t3-border, rgba(244,114,182,0.42)); box-shadow: var(--kes-row-t3-shadow, 0 0 16px -4px rgba(244,114,182,0.32)); background:var(--kes-row-t3-bg, rgba(244,114,182,0.04)); }',
    '.kes-row.is-locked { opacity: 0.55; }',
    '.kes-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px; font-size:12px; line-height:16px; }',
    '.kes-title-grp { display:inline-flex; align-items:center; gap:5px; min-width:0; flex:1; }',
    '.kes-title { font-weight:600; opacity:0.92; flex-shrink:0; }',
    '.kes-model { font-size:11px; opacity:0.62; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
    '.kes-val { font-size:12.5px; font-weight:700; flex-shrink:0; background:transparent; padding:0 2px; min-width:4.2em; text-align:right; white-space:nowrap; letter-spacing:0.01em; transition:color .25s, text-shadow .25s; }',
    '.kes-val.is-rising { animation: kes-rise 0.28s cubic-bezier(0.2,0.85,0.25,1); }',
    '.kes-row[data-tier="0"] .kes-val { color:var(--kes-val-0, #9c92ba); }',
    '.kes-row[data-tier="1"] .kes-val { color:var(--kes-val-1, #a78bfa); }',
    '.kes-row[data-tier="2"] .kes-val { color:var(--kes-val-2, #e879f9); text-shadow:var(--kes-val-2-shadow, none); }',
    '.kes-row[data-tier="3"] .kes-val { color:var(--kes-val-3, #f472b6); text-shadow:var(--kes-val-3-shadow, none); }',
    '.kes-drag { position:relative; width:100%; height:30px; display:flex; align-items:center; cursor:grab; touch-action:none; }',
    '.kes-drag:focus-visible { box-shadow:0 0 0 2px var(--kes-focus-ring, rgba(168,85,247,0.55)); border-radius:999px; }',
    '.kes-drag:active { cursor:grabbing; }',
    '.kes-row.is-locked .kes-drag { cursor:not-allowed; }',
    '.kes-drag canvas { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }',
    /* Style: claude */
    '.kes-s-cld-track { position:relative; width:100%; height:28px; border-radius:999px; background:var(--kes-track-bg, rgba(128,128,145,0.18)); box-shadow:var(--kes-track-shadow, none); overflow:hidden; }',
    '.kes-s-cld-dots { position:absolute; left:12px; right:12px; top:50%; transform:translateY(-50%); display:flex; justify-content:space-between; align-items:center; pointer-events:none; z-index:1; }',
    '.kes-s-cld-dots i { width:4px; height:4px; border-radius:50%; background:var(--kes-dot-bg, rgba(255,255,255,0.45)); display:block; }',
    '.kes-s-cld-knob { position:absolute; top:50%; width:22px; height:24px; border-radius:8px; background:#ffffff; box-shadow:var(--kes-knob-shadow, 0 2px 8px rgba(0,0,0,0.45)); display:grid; place-items:center; pointer-events:none; z-index:3; }',
    '.kes-s-cld-knob::after { content:""; width:2px; height:12px; border-radius:99px; background:rgba(0,0,0,0.32); }',
    /* Style: codex */
    '.kes-s-ces-track { position:relative; width:100%; height:28px; border-radius:999px; background:var(--kes-track-bg, rgba(128,128,145,0.18)); box-shadow:var(--kes-track-shadow, none); overflow:hidden; }',
    '.kes-s-ces-dots { position:absolute; left:12px; right:12px; top:50%; transform:translateY(-50%); display:flex; justify-content:space-between; align-items:center; pointer-events:none; z-index:1; }',
    '.kes-s-ces-dots i { width:4px; height:4px; border-radius:50%; background:var(--kes-dot-bg, rgba(255,255,255,0.36)); display:block; }',
    '.kes-s-ces-fill { position:absolute; left:0; top:0; bottom:0; border-radius:999px; overflow:hidden; transition:background .25s; z-index:2; }',
    '.kes-s-ces-sweep { position:absolute; inset:0; pointer-events:none; background:linear-gradient(100deg, transparent 15%, rgba(255,255,255,0.32) 50%, transparent 85%); animation:kes-sweep 2.2s linear infinite; }',
    '.kes-s-ces-knob { position:absolute; top:50%; width:24px; height:24px; border-radius:50%; background:#ffffff; box-shadow:var(--kes-knob-shadow, 0 2px 7px rgba(0,0,0,0.42)); pointer-events:none; z-index:3; }',
    /* Styles: MetalForge WebGL2 (slosh / smoke / bands / grain / liquid) */
    '.kes-s-mf-track { position:relative; width:100%; height:28px; border-radius:calc(var(--kes-row-radius, 10px) - 1px); background:var(--kes-track-bg, rgba(20,20,26,0.65)); box-shadow:var(--kes-track-shadow, inset 0 1px 2px rgba(0,0,0,0.35), inset 0 0 0 1px rgba(255,255,255,0.08)); overflow:hidden; }',
    '.kes-s-mf-track::after { content:""; position:absolute; inset:0; border-radius:inherit; box-shadow:inset 0 0 0 1px rgba(255,255,255,0.09), inset 0 1px 0 rgba(255,255,255,0.06); pointer-events:none; z-index:3; transition:box-shadow .16s ease; }',
    '.kes-drag:hover .kes-s-mf-track::after, .kes-drag:active .kes-s-mf-track::after { box-shadow:inset 0 0 0 1px rgba(255,255,255,0.22), inset 0 1px 0 rgba(255,255,255,0.12); }',
    'html[data-kes-scheme="light"] .kes-s-mf-track::after { box-shadow:inset 0 0 0 1px rgba(0,0,0,0.10), inset 0 1px 2px rgba(0,0,0,0.08); }',
    'html[data-kes-scheme="light"] .kes-drag:hover .kes-s-mf-track::after, html[data-kes-scheme="light"] .kes-drag:active .kes-s-mf-track::after { box-shadow:inset 0 0 0 1px rgba(0,0,0,0.22), inset 0 1px 2px rgba(0,0,0,0.10); }',
    '.kes-s-mf-track canvas { position:absolute; inset:0; width:100%; height:100%; display:block; pointer-events:none; z-index:1; }',
    '.kes-s-mf-dots { position:absolute; left:28px; right:28px; top:50%; transform:translateY(-50%); display:flex; justify-content:space-between; align-items:center; pointer-events:none; z-index:2; }',
    '.kes-s-mf-dots i { width:3px; height:3px; border-radius:50%; background:var(--kes-dot-bg, rgba(255,255,255,0.34)); opacity:0.32; display:block; }',
    /* Standalone Floating Right-Click Settings Panel */
    '.kes-settings-panel { position:fixed; z-index:2147483646; width:286px; background:var(--kes-panel-bg, rgba(21,17,32,0.92)); backdrop-filter:var(--kes-panel-blur, blur(14px)); -webkit-backdrop-filter:var(--kes-panel-blur, blur(14px)); color:var(--kes-panel-text, #f3effc); border:1px solid var(--kes-panel-border, rgba(244,114,182,0.36)); border-radius:var(--kes-panel-radius, 14px); padding:10px; box-shadow:var(--kes-panel-shadow, 0 16px 42px rgba(0,0,0,0.6)); display:flex; flex-direction:column; gap:5px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif; }',
    '.kes-set-hd { display:flex; align-items:center; justify-content:space-between; padding:2px 4px 7px; border-bottom:1px solid var(--kes-panel-hd-border, rgba(168,85,247,0.18)); font-size:12px; font-weight:700; }',
    '.kes-set-close { border:0; background:transparent; color:inherit; opacity:0.65; cursor:pointer; font-size:15px; line-height:1; padding:2px 5px; border-radius:6px; }',
    '.kes-set-close:hover { opacity:1; background:var(--kes-opt-hover, rgba(168,85,247,0.16)); }',
    '.kes-set-list { display:flex; flex-direction:column; gap:3px; }',
    '.kes-set-opt { display:flex; align-items:center; gap:9px; width:100%; border:1px solid transparent; background:transparent; color:inherit; padding:6px 8px; border-radius:9px; cursor:pointer; text-align:left; transition:background .15s, border-color .15s; }',
    '.kes-set-opt:hover { background:var(--kes-opt-hover, rgba(168,85,247,0.13)); }',
    '.kes-set-opt.active { background:var(--kes-opt-active-bg, rgba(168,85,247,0.20)); border-color:var(--kes-opt-active-border, rgba(244,114,182,0.45)); }',
    '.kes-set-swatch { width:28px; height:8px; border-radius:999px; flex-shrink:0; box-shadow:var(--kes-swatch-shadow, 0 0 6px rgba(168,85,247,0.35)); }',
    '.kes-set-info { display:flex; flex-direction:column; min-width:0; flex:1; }',
    '.kes-set-name { font-size:11.5px; font-weight:600; display:flex; align-items:center; justify-content:space-between; }',
    '.kes-set-opt.active .kes-set-name { color:var(--kes-accent, #f472b6); font-weight:700; }',
    '.kes-set-desc { font-size:10px; opacity:0.62; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:1px; }',
    '.kes-set-toggles { display:flex; flex-wrap:wrap; gap:6px; padding-top:6px; border-top:1px solid var(--kes-panel-hd-border, rgba(168,85,247,0.16)); }',
    '.kes-set-tgl { flex:1 1 calc(50% - 3px); border:1px solid var(--kes-tgl-border, rgba(168,85,247,0.24)); background:var(--kes-tgl-bg, rgba(168,85,247,0.08)); color:inherit; border-radius:8px; padding:5px 6px; font-size:11px; cursor:pointer; text-align:center; white-space:nowrap; }',
    '.kes-set-tgl.full { flex:1 1 100%; }',
    '.kes-set-tgl.on { border-color:var(--kes-tgl-on-border, #f472b6); background:var(--kes-tgl-on-bg, rgba(244,114,182,0.16)); color:var(--kes-tgl-on-text, #f472b6); font-weight:600; }',
    '.kes-set-tip { font-size:10px; opacity:0.55; text-align:center; padding-top:2px; }',
  ].join('\n');

  var MENU_CSS = [
    '[role="menu"]:has([data-testid="model-selector-panel"].kes-panel-enhanced),',
    '[data-base-ui-portal] .agy-overlay:has([data-testid="model-selector-panel"].kes-panel-enhanced),',
    '[data-radix-popper-content-wrapper]:has([data-testid="model-selector-panel"].kes-panel-enhanced) > div { width: auto !important; min-width: 358px !important; max-width: min(388px, calc(100vw - 16px)) !important; }',
    '[role="menu"]:has([data-testid="model-selector-effort-option"]):not(:has([data-testid="model-selector-panel"])),',
    'div[role="presentation"]:has(> [role="menu"] [data-testid="model-selector-effort-option"]):not(:has([data-testid="model-selector-panel"])),',
    '[role="menu"]:has([data-testid="orchestrator-picker-effort"]):not(:has([data-testid="model-selector-panel"])):not(:has([data-testid="orchestrator-picker-row"])),',
    'div[role="presentation"]:has(> [role="menu"] [data-testid="orchestrator-picker-effort"]):not(:has([data-testid="model-selector-panel"])):not(:has([data-testid="orchestrator-picker-row"])) { display:none !important; pointer-events:none !important; }',
    '.kes-panel-enhanced [role="menuitem"]:has([data-testid="model-selector-effort-group"]) > .can-hover\\:group-hover\\:hidden,',
    '.kes-panel-enhanced [role="menuitem"]:has([data-testid="model-selector-effort-group"]) > .can-hover\\:group-focus\\:hidden,',
    '.kes-panel-enhanced [role="menuitem"]:has([data-testid="model-selector-effort-group"]) > .group-hover\\:hidden,',
    '.kes-panel-enhanced [role="menuitem"]:has([data-testid="model-selector-effort-group"]) > .group-focus\\:hidden,',
    '.kes-panel-enhanced [role="menuitem"]:has([data-testid="model-selector-effort-group"]) > .group-focus-visible\\:hidden,',
    '.kes-panel-enhanced [role="menuitem"]:has([data-testid="model-selector-effort-group"]) > [class*="highlighted]:hidden"],',
    '.kes-panel-enhanced [role="menuitem"]:has([data-testid="model-selector-effort-group"]) > span:not(:first-child):not(:last-child) { display:flex !important; visibility:visible !important; opacity:1 !important; }',
    '.kes-panel-enhanced [role="menuitem"]:has([data-testid="model-selector-effort-group"]) > span:not(:first-child) + span.shrink-0:last-child:not(.group-hover\\:hidden):not(.group-focus\\:hidden):not(.ml-auto) { display:none !important; }',
    '.kes-panel-enhanced [role="menuitem"]:has([data-testid="model-selector-effort-group"]) > span:first-child + span.shrink-0:last-child:not(.group-hover\\:hidden):not(.group-focus\\:hidden):not(.ml-auto) { display:flex !important; visibility:hidden !important; pointer-events:none !important; }',
    '.kes-perm-section { position:relative; display:flex; flex-direction:column; gap:5px; flex-shrink:0; width:100%; margin-top:3px; padding:7px 10px 6px; border-top:1px solid var(--kes-divider, rgba(168,85,247,0.14)); }',
    '.kes-perm-head { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:11.5px; line-height:15px; }',
    '.kes-perm-title-grp { display:inline-flex; align-items:center; gap:5px; min-width:0; opacity:0.88; font-weight:600; }',
    '.kes-perm-ico { display:inline-flex; align-items:center; justify-content:center; width:14px; height:14px; flex-shrink:0; opacity:0.9; }',
    '.kes-perm-status { font-size:10.5px; opacity:0.62; white-space:nowrap; }',
    '.kes-perm-status.is-locked { opacity:0.75; }',
    '.kes-perm-pills { display:flex; align-items:stretch; gap:6px; width:100%; }',
    '.kes-perm-btn { flex:1 1 0; min-width:0; display:inline-flex; align-items:center; justify-content:center; gap:5px; padding:5px 8px; border-radius:var(--kes-row-radius, 9px); border:1px solid var(--kes-tgl-border, rgba(168,85,247,0.22)); background:var(--kes-tgl-bg, rgba(168,85,247,0.06)); color:inherit; font-size:11.5px; font-weight:500; line-height:16px; cursor:pointer; transition:border-color .16s, background-color .16s, color .16s, opacity .16s; }',
    '.kes-perm-btn:hover:not(.is-disabled) { border-color:var(--kes-tgl-on-border, #f472b6); background:var(--kes-opt-hover, rgba(168,85,247,0.12)); }',
    '.kes-perm-btn.is-active { border-color:var(--kes-tgl-on-border, #f472b6); background:var(--kes-tgl-on-bg, rgba(244,114,182,0.16)); color:var(--kes-tgl-on-text, #f472b6); font-weight:600; }',
    '.kes-perm-btn.is-disabled { opacity:0.52; cursor:not-allowed; }',
    '.kes-perm-btn-label { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
  ].join('\n');

  function ensureStyleTag() {
    var el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = CSS;
  }

  function syncMenuStyleActive(active) {
    try {
      var el = document.getElementById(MENU_STYLE_ID);
      if (active) {
        if (!el) {
          el = document.createElement('style');
          el.id = MENU_STYLE_ID;
          el.textContent = MENU_CSS;
          (document.head || document.documentElement).appendChild(el);
        }
        el.disabled = false;
      } else if (el) {
        el.disabled = true;
      }
    } catch (_) {}
  }

  function buildActiveInkCss() {
    if (settings.inkFade === 'off') return '';
    var th = resolveThemePreset();
    var sc = isLightMode() ? 'light' : 'dark';
    var mode = settings.inkFade === 'theme' ? 'theme' : 'ink';
    var cols =
      (INK_RAMPS[th] && INK_RAMPS[th][sc] && INK_RAMPS[th][sc][mode]) ||
      INK_RAMPS.kuromi.dark.ink;
    var lines = [];
    for (var t = 0; t < 5; t++) {
      lines.push('[data-testid="agent-response"] ::highlight(kes-ink-' + t + ') { color: ' + cols[t] + '; }');
    }
    return lines.join('\n');
  }

  function syncInkStyleActive(active) {
    try {
      var existing = document.getElementById(INK_STYLE_ID);
      if (active && settings.inkFade !== 'off') {
        var css = buildActiveInkCss();
        if (!css) {
          if (existing) existing.remove();
          return;
        }
        if (!existing) {
          existing = document.createElement('style');
          existing.id = INK_STYLE_ID;
          existing.textContent = css;
          (document.head || document.documentElement).appendChild(existing);
        } else if (existing.textContent !== css) {
          existing.textContent = css;
        }
        existing.disabled = false;
      } else if (existing) {
        existing.remove();
      }
    } catch (_) {}
  }

  function normalizeEffortKey(raw) {
    var k = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (k === 'extra' || k === 'extra high' || k === 'extra-high' || k === 'extra_high' || k === '超高') return 'xhigh';
    if (k === '关') return 'off';
    if (k === '低') return 'low';
    if (k === '中') return 'medium';
    if (k === '高') return 'high';
    if (k === '极高') return 'max';
    return k;
  }

  function parseModelLabel(label) {
    if (typeof label !== 'string') return null;
    var trimmed = label.trim().replace(/\s*[\u00b7\u2022]\s*[A-Za-z0-9.]+$/, '').trim();
    var m = trimmed.match(PAREN_EFFORT_RE) || trimmed.match(DISPLAY_EFFORT_RE);
    if (!m) return null;
    var effort = normalizeEffortKey(m[2]);
    return { base: m[1].trim(), effort: effort, label: EFFORT_LABELS[effort] || m[2] };
  }

  function getReactFiber(el) {
    if (!el || typeof el !== 'object') return null;
    var keys = Object.keys(el);
    var raw = null;
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf('__reactFiber$') === 0 || keys[i].indexOf('__reactInternalInstance$') === 0) {
        raw = el[keys[i]];
        break;
      }
    }
    if (!raw) return null;
    if (raw.alternate) {
      var root = raw;
      for (var g = 0; g < 80 && root.return; g++) root = root.return;
      if (root && root.stateNode && root.stateNode.current && root.stateNode.current !== root) return raw.alternate;
    }
    return raw;
  }

  function buildEffortIndexFromOptions(modelOptions) {
    var map = new Map();
    var list = Array.isArray(modelOptions) ? modelOptions : [];
    for (var i = 0; i < list.length; i++) {
      var opt = list[i];
      if (!opt || opt.isCustom || typeof opt.label !== 'string') continue;
      var parsed = parseModelLabel(opt.label);
      if (!parsed) continue;
      if (!map.has(parsed.base)) map.set(parsed.base, new Map());
      var sub = map.get(parsed.base);
      if (!sub.has(parsed.effort)) sub.set(parsed.effort, opt);
    }
    return map;
  }

  function normalizeEffortIndex(rawIndex, modelOptions, groups) {
    if (!(rawIndex instanceof Map) || rawIndex.size === 0) return buildEffortIndexFromOptions(modelOptions);
    var merged = new Map();
    rawIndex.forEach(function (rawByEffort, rawKey) {
      if (!(rawByEffort instanceof Map) || rawByEffort.size === 0) return;
      var byEffort = new Map();
      rawByEffort.forEach(function (opt, ek) {
        var nk = normalizeEffortKey(ek);
        if (nk && !byEffort.has(nk)) byEffort.set(nk, opt);
      });
      if (byEffort.size === 0) return;
      if (rawKey && !merged.has(rawKey)) merged.set(rawKey, byEffort);
      byEffort.forEach(function (opt) {
        var parsed = opt && typeof opt.label === 'string' ? parseModelLabel(opt.label) : null;
        if (parsed && parsed.base && !merged.has(parsed.base)) merged.set(parsed.base, byEffort);
      });
    });
    if (Array.isArray(groups)) {
      for (var g = 0; g < groups.length; g++) {
        var grp = groups[g];
        if (!grp) continue;
        var k = grp.id || grp.key || grp.modelId || grp.slug;
        var dn = grp.displayName || grp.name || grp.label || grp.title;
        if (k && dn && merged.has(k) && !merged.has(dn)) merged.set(dn, merged.get(k));
      }
    }
    var fallback = buildEffortIndexFromOptions(modelOptions);
    fallback.forEach(function (v, k) { if (!merged.has(k)) merged.set(k, v); });
    return merged;
  }

  function isClosingModelSetter(fn) {
    if (typeof fn !== 'function') return false;
    try {
      var src = Function.prototype.toString.call(fn);
      if (src.length < 120 && /\(\s*(?:false|!1)\s*\)/.test(src)) return true;
    } catch (_) {}
    return false;
  }

  function extractAntigravityContext(panelEl) {
    var start = getReactFiber(panelEl) || getReactFiber(document.querySelector('[data-testid="model-selector-trigger"]'));
    if (!start) return null;

    var selectorCtx = null, innerPopover = null, outerPopover = null, globalCtx = null;
    var nonClosingSetter = null;
    var hasConv = false, conversationId = undefined;

    for (var cur = start, step = 0; cur && step < 500; step++, cur = cur.return) {
      var p = cur.memoizedProps;
      if (!p || typeof p !== 'object') continue;
      if (!selectorCtx && p.value && typeof p.value === 'object' && p.value.effortIndex instanceof Map && Array.isArray(p.value.modelOptions)) {
        selectorCtx = p.value;
      }
      if (typeof p.setIsOpen === 'function' && typeof p.setSelectedModel === 'function' && Array.isArray(p.modelOptions)) {
        if (!innerPopover) innerPopover = p;
        outerPopover = p;
        if (!isClosingModelSetter(p.setSelectedModel)) {
          nonClosingSetter = p.setSelectedModel;
        }
      }
      if (!hasConv && ('conversationId' in p) && ('placement' in p)) {
        hasConv = true;
        conversationId = p.conversationId;
      }
      if (!globalCtx && p.value && typeof p.value === 'object' && typeof p.value.setModelConfigByLabelForConversation === 'function') {
        globalCtx = p.value;
      }
    }
    if (!selectorCtx && !outerPopover && !innerPopover && !globalCtx) return null;

    var modelOptions = (outerPopover && outerPopover.modelOptions) || (innerPopover && innerPopover.modelOptions) ||
      (selectorCtx && selectorCtx.modelOptions) || (globalCtx && globalCtx.visibleModelConfigs) || [];
    var selectedModel = (outerPopover && outerPopover.selectedModel) || (innerPopover && innerPopover.selectedModel) ||
      (selectorCtx && selectorCtx.selectedModel) ||
      (globalCtx && (hasConv && typeof globalCtx.getModelConfigForConversation === 'function'
        ? globalCtx.getModelConfigForConversation(conversationId) : globalCtx.currentModelConfig)) || null;

    var effortIndex = normalizeEffortIndex(
      selectorCtx && selectorCtx.effortIndex,
      modelOptions,
      selectorCtx && selectorCtx.groups
    );

    var orchestratorPlanners =
      (selectorCtx && Array.isArray(selectorCtx.orchestratorPlanners) ? selectorCtx.orchestratorPlanners : null) ||
      (outerPopover && Array.isArray(outerPopover.orchestratorPlanners) ? outerPopover.orchestratorPlanners : null) ||
      (innerPopover && Array.isArray(innerPopover.orchestratorPlanners) ? innerPopover.orchestratorPlanners : null) || [];
    var rawOrchIdx =
      (selectorCtx && selectorCtx.orchestratorPlannerIndex instanceof Map ? selectorCtx.orchestratorPlannerIndex : null) ||
      (outerPopover && outerPopover.orchestratorPlannerIndex instanceof Map ? outerPopover.orchestratorPlannerIndex : null) || null;
    var orchestratorPlannerIndex = orchestratorPlanners.length > 0
      ? normalizeEffortIndex(rawOrchIdx, orchestratorPlanners, null)
      : new Map();
    var orchestratorDefaultPlanner =
      (selectorCtx && selectorCtx.orchestratorDefaultPlanner) ||
      (outerPopover && outerPopover.orchestratorDefaultPlanner) || null;
    var orchestratorPick =
      (selectorCtx && selectorCtx.orchestratorPick) ||
      (outerPopover && outerPopover.orchestratorPick) || null;

    var fallbackSetter =
      (outerPopover && outerPopover.setSelectedModel) ||
      (innerPopover && innerPopover.setSelectedModel) ||
      (selectorCtx && selectorCtx.setSelectedModel) || null;
    var unwrappedSetSelectedModel = nonClosingSetter || fallbackSetter;

    return {
      panelEl: panelEl || null,
      effortIndex: effortIndex,
      modelOptions: modelOptions,
      selectedModel: selectedModel,
      conversationId: conversationId,
      orchestratorPlanners: orchestratorPlanners,
      orchestratorPlannerIndex: orchestratorPlannerIndex,
      orchestratorDefaultPlanner: orchestratorDefaultPlanner,
      orchestratorPick: orchestratorPick,
      setModelConfigByLabelForConversation: globalCtx && globalCtx.setModelConfigByLabelForConversation,
      setCurrentModelConfigByLabel: globalCtx && globalCtx.setCurrentModelConfigByLabel,
      unwrappedSetSelectedModel: unwrappedSetSelectedModel,
      setIsOpen: (outerPopover && outerPopover.setIsOpen) || (innerPopover && innerPopover.setIsOpen) || (selectorCtx && selectorCtx.setIsOpen) || null,
    };
  }

  function lookupByModel(indexMap, baseName, modelId) {
    if (!(indexMap instanceof Map) || indexMap.size === 0) return null;
    if (baseName && indexMap.has(baseName)) return indexMap.get(baseName);
    if (modelId && indexMap.has(modelId)) return indexMap.get(modelId);
    var stripped = modelId ? String(modelId).replace(/-(off|low|medium|high|xhigh|extra-high|extra|max)$/i, '') : '';
    if (stripped && indexMap.has(stripped)) return indexMap.get(stripped);
    var found = null;
    var lowBase = (baseName || '').toLowerCase();
    indexMap.forEach(function (v, k) {
      if (!found && lowBase && k.toLowerCase() === lowBase) found = v;
    });
    return found;
  }

  function isModelIconNode(el) {
    if (!el || typeof el !== 'object') return false;
    var tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
    if (tag === 'IMG' || tag === 'SVG') return true;
    if (typeof el.hasAttribute === 'function' && el.hasAttribute('data-icon')) return true;
    if (typeof el.getAttribute === 'function') {
      var dataIcon = el.getAttribute('data-icon');
      if (dataIcon !== null && dataIcon !== undefined) return true;
      if (el.getAttribute('data-testid') === 'model-selector-icon') return true;
      if (el.getAttribute('aria-hidden') === 'true' && !(el.textContent || '').trim()) return true;
    }
    return false;
  }

  function hasClassToken(el, token) {
    if (!el || !token) return false;
    if (el.classList && typeof el.classList.contains === 'function') {
      return el.classList.contains(token);
    }
    var cls = typeof el.className === 'string' ? el.className : '';
    if (!cls) return false;
    return (' ' + cls + ' ').indexOf(' ' + token + ' ') !== -1;
  }

  function findOrchestratorPickerEffortSpan(row, modelBase) {
    if (!row) return null;
    var base = (typeof modelBase === 'string' && modelBase)
      ? modelBase.trim()
      : (row.getAttribute ? (row.getAttribute('data-model-base') || '').trim() : '');

    var leftWrap = row.firstElementChild;
    var scope = (
      leftWrap &&
      leftWrap.tagName === 'SPAN' &&
      !isModelIconNode(leftWrap) &&
      leftWrap.children &&
      leftWrap.children.length > 0
    )
      ? leftWrap
      : row;

    function markAndReturn(el) {
      if (
        el &&
        typeof el.setAttribute === 'function' &&
        (!el.getAttribute || el.getAttribute('data-kes-part') !== 'orch-picker-effort')
      ) {
        el.setAttribute('data-kes-part', 'orch-picker-effort');
      }
      return el;
    }

    if (typeof scope.querySelector === 'function') {
      var tagged = scope.querySelector('[data-kes-part="orch-picker-effort"]');
      if (tagged && tagged.tagName === 'SPAN' && !isModelIconNode(tagged)) {
        return tagged;
      }
    }

    var textSpans = [];
    var children = scope.children || [];
    for (var i = 0; i < children.length; i += 1) {
      var child = children[i];
      if (!child || child.tagName !== 'SPAN') continue;
      if (isModelIconNode(child)) continue;
      textSpans.push(child);
    }

    for (var j = 0; j < textSpans.length; j += 1) {
      var sp = textSpans[j];
      if (!hasClassToken(sp, 'opacity-70')) continue;
      var spText = (sp.textContent || '').trim();
      if (base && spText === base) continue;
      return markAndReturn(sp);
    }

    if (typeof scope.querySelector === 'function') {
      var opSpan = scope.querySelector('.opacity-70');
      if (opSpan && opSpan.tagName === 'SPAN' && !isModelIconNode(opSpan)) {
        var opText = (opSpan.textContent || '').trim();
        if (!base || opText !== base) {
          return markAndReturn(opSpan);
        }
      }
    }

    if (textSpans.length >= 2) {
      var nameIdx = -1;
      if (base) {
        for (var k = 0; k < textSpans.length; k += 1) {
          if ((textSpans[k].textContent || '').trim() === base) {
            nameIdx = k;
            break;
          }
        }
      }
      if (nameIdx === -1) nameIdx = 0;
      var nextCandidate = textSpans[nameIdx + 1];
      if (nextCandidate) {
        var nextText = (nextCandidate.textContent || '').trim();
        if (!base || nextText !== base) {
          return markAndReturn(nextCandidate);
        }
      }
    }
    return null;
  }

  function resolvePlannerObj(ctx) {
    var list = ctx.orchestratorPlanners || [];
    var pickModel = ctx.orchestratorPick && ctx.orchestratorPick.model;
    var isServerDefault = pickModel === 'default' || pickModel === 0;
    if (!isServerDefault && pickModel !== undefined && pickModel !== null) {
      if (typeof pickModel === 'object') return pickModel;
      for (var i = 0; i < list.length; i++) {
        var o = list[i];
        if (!o) continue;
        if (o.value === pickModel || o.modelId === pickModel || o.label === pickModel) return o;
      }
    }
    return ctx.orchestratorDefaultPlanner || list[0] || null;
  }

  function resolveProfile(ctx) {
    if (!ctx || !ctx.selectedModel) return null;
    var modelObj = ctx.selectedModel;
    var label = typeof modelObj.label === 'string' ? modelObj.label : '';
    var isOrch = /orchestrator/i.test((modelObj.modelId || '') + ' ' + label) &&
      ctx.orchestratorPlanners && ctx.orchestratorPlanners.length > 0 &&
      ctx.orchestratorPick && typeof ctx.orchestratorPick.select === 'function';

    var targetObj = isOrch ? (resolvePlannerObj(ctx) || modelObj) : modelObj;
    var targetLabel = typeof targetObj.label === 'string' ? targetObj.label : '';
    var parsed = parseModelLabel(targetLabel);
    var baseName = parsed ? parsed.base : targetLabel;
    var activeEffort = parsed ? parsed.effort : '';

    var indexToUse = isOrch ? ctx.orchestratorPlannerIndex : ctx.effortIndex;
    var byEffort = lookupByModel(indexToUse, baseName, targetObj.modelId);

    if (byEffort && byEffort.size >= 2) {
      var keys = [];
      for (var i = 0; i < EFFORT_ORDER.length; i++) {
        if (byEffort.has(EFFORT_ORDER[i])) keys.push(EFFORT_ORDER[i]);
      }
      byEffort.forEach(function (_opt, k) {
        if (keys.indexOf(k) < 0) keys.push(k);
      });
      if (!activeEffort || keys.indexOf(activeEffort) < 0) {
        byEffort.forEach(function (opt, k) {
          if (activeEffort && keys.indexOf(activeEffort) >= 0) return;
          if (opt === targetObj || (opt && targetObj && ((opt.modelId && opt.modelId === targetObj.modelId) || (opt.value !== undefined && opt.value === targetObj.value) || (opt.label && opt.label === targetObj.label)))) {
            activeEffort = k;
          }
        });
      }
      if (!activeEffort || keys.indexOf(activeEffort) < 0) activeEffort = keys.indexOf('medium') >= 0 ? 'medium' : keys[0];
      var levels = keys.map(function (k) {
        return { effort: k, label: EFFORT_LABELS[k] || k, modelOption: byEffort.get(k) };
      });
      var shortOrch = baseName.replace(/^Gemini\s+\d+(?:\.\d+)?\s+/i, '');
      return {
        baseName: isOrch ? ('Orchestrator / ' + shortOrch) : baseName,
        isOrchestrator: isOrch,
        locked: false,
        levels: levels,
        currentIndex: Math.max(0, keys.indexOf(activeEffort)),
      };
    }

    return {
      baseName: baseName || 'Model',
      isOrchestrator: isOrch,
      locked: true,
      levels: [{ effort: activeEffort || 'medium', label: (parsed && parsed.label) || (isHostUiChinese() ? '固定' : 'Fixed'), modelOption: targetObj }],
      currentIndex: 0,
    };
  }

  var activeFocusShieldCleanup = null;
  function cleanupActiveFocusShield() {
    if (typeof activeFocusShieldCleanup === 'function') {
      var fn = activeFocusShieldCleanup;
      activeFocusShieldCleanup = null;
      try { fn(); } catch (_) {}
    }
  }

  function runWithoutFocusSteal(ctx, fn, keepOpen) {
    cleanupActiveFocusShield();
    var panelEl = (ctx && ctx.panelEl && ctx.panelEl.isConnected)
      ? ctx.panelEl
      : document.querySelector('[data-testid="model-selector-panel"]');
    var menuEl = (panelEl && panelEl.closest && panelEl.closest('[role="menu"]')) || panelEl || null;
    var editable =
      document.querySelector('[data-testid="conversation-view"]:not([hidden]) [contenteditable="true"]') ||
      document.querySelector('[data-main-content-body] [contenteditable="true"]') ||
      document.querySelector('[contenteditable="true"]');
    var edInst = editable && editable.__lexicalEditor;
    var edProto = edInst && Object.getPrototypeOf(edInst);
    var oEdProto = edProto && typeof edProto.focus === 'function' ? edProto.focus : null;
    var oEdInst = edInst && Object.prototype.hasOwnProperty.call(edInst, 'focus') ? edInst.focus : null;
    var oHtml = HTMLElement.prototype.focus;
    var oElem = Element.prototype.focus;
    var syncPhase = true;
    var shieldTimer = 0;

    function shouldBlockFocusTarget(target) {
      if (!menuEl || !menuEl.isConnected) return false;
      if (target && menuEl.contains && menuEl.contains(target)) return false;
      if (syncPhase) return true;
      if (!target) return false;
      if (target === editable) return true;
      if (target.getAttribute && target.getAttribute('contenteditable') === 'true') return true;
      if (target.closest && target.closest('[contenteditable="true"], [data-lexical-editor="true"]')) return true;
      return false;
    }

    function guardedLexicalFocus() {
      if (menuEl && menuEl.isConnected) return;
      return oEdProto.apply(this, arguments);
    }
    function guardedLexicalInstFocus() {
      if (menuEl && menuEl.isConnected) return;
      return oEdInst.apply(this, arguments);
    }
    function guardedHtmlFocus() {
      if (shouldBlockFocusTarget(this)) return;
      return oHtml.apply(this, arguments);
    }
    function guardedElemFocus() {
      if (shouldBlockFocusTarget(this)) return;
      return oElem.apply(this, arguments);
    }

    function restoreFocusPrototypes() {
      if (shieldTimer) {
        clearTimeout(shieldTimer);
        shieldTimer = 0;
      }
      if (oEdProto && edProto.focus === guardedLexicalFocus) edProto.focus = oEdProto;
      if (oEdInst && edInst.focus === guardedLexicalInstFocus) edInst.focus = oEdInst;
      if (HTMLElement.prototype.focus === guardedHtmlFocus) HTMLElement.prototype.focus = oHtml;
      if (Element.prototype.focus === guardedElemFocus) Element.prototype.focus = oElem;
      if (activeFocusShieldCleanup === restoreFocusPrototypes) {
        activeFocusShieldCleanup = null;
      }
    }

    if (oEdProto) edProto.focus = guardedLexicalFocus;
    if (oEdInst) edInst.focus = guardedLexicalInstFocus;
    HTMLElement.prototype.focus = guardedHtmlFocus;
    Element.prototype.focus = guardedElemFocus;
    activeFocusShieldCleanup = restoreFocusPrototypes;

    try {
      fn();
    } finally {
      syncPhase = false;
      if (keepOpen === false || !menuEl || !menuEl.isConnected) {
        restoreFocusPrototypes();
      } else {
        shieldTimer = setTimeout(restoreFocusPrototypes, 180);
      }
    }

    if (keepOpen !== false && ctx && typeof ctx.setIsOpen === 'function') {
      var stillOpen = Boolean(
        (panelEl && panelEl.isConnected) ||
        document.querySelector('[data-testid="model-selector-panel"]')
      );
      if (!stillOpen) {
        try { ctx.setIsOpen(true); } catch (_) {}
      }
    }
  }

  function findHostReduxStore() {
    try {
      var root = document.getElementById('root') || (document.body && document.body.firstElementChild);
      if (root) {
        var rKeys = Object.keys(root);
        for (var rk = 0; rk < rKeys.length; rk++) {
          if (rKeys[rk].indexOf('__reactContainer$') === 0 && root[rKeys[rk]]) {
            var q = [root[rKeys[rk]]];
            var seen = 0;
            while (q.length > 0 && seen < 200) {
              var node = q.shift();
              seen++;
              var props = node && node.memoizedProps;
              if (
                props &&
                props.store &&
                typeof props.store.injectMiddleware === 'function' &&
                typeof props.store.getState === 'function'
              ) {
                return props.store;
              }
              if (node && node.child) q.push(node.child);
              if (node && node.sibling) q.push(node.sibling);
            }
            break;
          }
        }
      }
      var fallbackEl =
        document.querySelector('[data-testid="model-selector-trigger"]') ||
        (document.body && document.body.firstElementChild);
      var cur = getReactFiber(fallbackEl);
      for (var step = 0; cur && step < 400; step++, cur = cur.return) {
        var fp = cur.memoizedProps;
        if (fp && fp.store && typeof fp.store.injectMiddleware === 'function' && typeof fp.store.getState === 'function') {
          return fp.store;
        }
        if (
          fp &&
          fp.value &&
          fp.value.store &&
          typeof fp.value.store.injectMiddleware === 'function' &&
          typeof fp.value.store.getState === 'function'
        ) {
          return fp.value.store;
        }
      }
    } catch (_) {}
    return null;
  }

  function createOnboardingGlitchGuardHandler(guardState, clock) {
    var nowFn = clock && typeof clock.now === 'function' ? clock.now : Date.now;
    var setTimerFn = clock && typeof clock.setTimeout === 'function' ? clock.setTimeout : setTimeout;
    var clearTimerFn = clock && typeof clock.clearTimeout === 'function' ? clock.clearTimeout : clearTimeout;

    return function handleOnboardingAction(api, next, action) {
      if (!guardState || !guardState.enabled || !action || typeof action !== 'object') {
        return next(action);
      }
      var type = action.type;
      if (type === 'modelSelection/modelPicked') {
        guardState.lastModelPickAt = nowFn();
        return next(action);
      }
      if (
        type === 'onboarding/updated' &&
        action.payload &&
        action.payload.type === 'setAgentOnboardingState' &&
        action.payload.state !== 2
      ) {
        guardState.explicitResetAt = nowFn();
        if (guardState.pendingTimer) {
          clearTimerFn(guardState.pendingTimer);
          guardState.pendingTimer = 0;
        }
        guardState.pendingAction = null;
        guardState.pendingStartedAt = 0;
        return next(action);
      }
      if (type === 'onboarding/onboardingHydrated') {
        var payload = action.payload;
        if (payload && payload.agentOnboardingState === 2) {
          if (guardState.pendingTimer) {
            clearTimerFn(guardState.pendingTimer);
            guardState.pendingTimer = 0;
            guardState.pendingAction = null;
            guardState.pendingStartedAt = 0;
            guardState.suppressedCount = (guardState.suppressedCount || 0) + 1;
          }
          return next(action);
        }
        if (payload && payload.agentOnboardingState !== 2 && payload.initialized === true) {
          var st = api && typeof api.getState === 'function' ? api.getState() : null;
          var curOnboarding = st && st.onboarding;
          var now = nowFn();
          var isOnboarded = Boolean(
            curOnboarding &&
              curOnboarding.agentOnboardingState === 2 &&
              curOnboarding.initialized === true
          );
          var isExplicitReset = now - (guardState.explicitResetAt || 0) <= 3000;
          if (isOnboarded && !isExplicitReset) {
            // Antigravity 2.40.0 on Windows transiently emits agentOnboardingCompleted=0 (~50ms)
            // over jetboxSubscribeToState while antigravity_state.pbtxt is rewritten by jetboxWriteState
            // (e.g. setLastSelectedAgentModel). Debounce 2->1 so transient glitches never bounce
            // /c/<id> -> /onboarding -> /?project=..., while genuine sustained resets still apply.
            var delayMs = now - (guardState.lastModelPickAt || 0) < 2500 ? 900 : 600;
            if (!guardState.pendingStartedAt) guardState.pendingStartedAt = now;
            if (guardState.pendingTimer) {
              clearTimerFn(guardState.pendingTimer);
              guardState.pendingTimer = 0;
            }
            guardState.pendingAction = action;
            var elapsed = now - guardState.pendingStartedAt;
            var waitMs = Math.max(50, Math.min(delayMs, 2400 - elapsed));
            guardState.pendingTimer = setTimerFn(function () {
              guardState.pendingTimer = 0;
              guardState.pendingStartedAt = 0;
              var pending = guardState.pendingAction;
              guardState.pendingAction = null;
              if (!guardState.enabled || !pending) return;
              var latest = api && typeof api.getState === 'function' ? api.getState() : null;
              if (latest && latest.onboarding && latest.onboarding.agentOnboardingState === 2) {
                next(pending);
              }
            }, waitMs);
            return action;
          }
        }
      }
      return next(action);
    };
  }

  function getOrCreateOnboardingGuardState() {
    var guard = window[ONBOARDING_GUARD_KEY];
    if (!guard || typeof guard !== 'object') {
      guard = {
        enabled: true,
        installedStores: typeof WeakSet === 'function' ? new WeakSet() : null,
        installedCount: 0,
        lastModelPickAt: 0,
        explicitResetAt: 0,
        pendingTimer: 0,
        pendingAction: null,
        pendingStartedAt: 0,
        suppressedCount: 0,
        handler: null,
        middleware: null,
      };
      guard.middleware = function (api) {
        return function (next) {
          return function (action) {
            if (typeof guard.handler === 'function') {
              return guard.handler(api, next, action);
            }
            return next(action);
          };
        };
      };
      window[ONBOARDING_GUARD_KEY] = guard;
    }
    guard.handler = createOnboardingGlitchGuardHandler(guard);
    guard.enabled = true;
    return guard;
  }

  function ensureOnboardingGlitchGuard() {
    try {
      var guard = getOrCreateOnboardingGuardState();
      var store = findHostReduxStore();
      if (!store) return false;
      if (guard.installedStores && guard.installedStores.has(store)) return true;
      store.injectMiddleware(ONBOARDING_GUARD_MW_ID, guard.middleware);
      if (guard.installedStores) guard.installedStores.add(store);
      guard.installedCount = (guard.installedCount || 0) + 1;
      return true;
    } catch (_) {
      return false;
    }
  }

  function markEffortModelCommit() {
    try {
      var guard = getOrCreateOnboardingGuardState();
      guard.lastModelPickAt = Date.now();
      ensureOnboardingGlitchGuard();
    } catch (_) {}
  }

  function disableOnboardingGlitchGuard() {
    try {
      var guard = window[ONBOARDING_GUARD_KEY];
      if (!guard || typeof guard !== 'object') return;
      guard.enabled = false;
      if (guard.pendingTimer) {
        clearTimeout(guard.pendingTimer);
        guard.pendingTimer = 0;
      }
      guard.pendingAction = null;
      guard.pendingStartedAt = 0;
    } catch (_) {}
  }

  function commitOption(ctx, targetOption, isOrchestrator, keepOpen) {
    if (!ctx || !targetOption) return false;
    markEffortModelCommit();
    try {
      if (isOrchestrator && ctx.orchestratorPick && typeof ctx.orchestratorPick.select === 'function') {
        runWithoutFocusSteal(ctx, function () {
          ctx.orchestratorPick.select(targetOption.value !== undefined ? targetOption.value : targetOption);
        }, keepOpen);
        return true;
      }
      if (!targetOption.label) return false;
      if (typeof ctx.setModelConfigByLabelForConversation === 'function') {
        ctx.setModelConfigByLabelForConversation(targetOption.label, ctx.conversationId, true);
        return true;
      }
      if (typeof ctx.unwrappedSetSelectedModel === 'function') {
        runWithoutFocusSteal(ctx, function () { ctx.unwrappedSetSelectedModel(targetOption); }, keepOpen);
        return true;
      }
      if (typeof ctx.setCurrentModelConfigByLabel === 'function') {
        ctx.setCurrentModelConfigByLabel(targetOption.label);
        return true;
      }
    } catch (_) {}
    return false;
  }

  function parseHexRgb01(hex) {
    if (typeof hex !== 'string') return [0.1, 0.1, 0.14];
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n)) return [0.1, 0.1, 0.14];
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  var MF_VERT_SRC = [
    '#version 300 es',
    'in vec2 aPos;',
    'out vec2 vUv;',
    'void main() {',
    '  vUv = aPos * 0.5 + 0.5;',
    '  gl_Position = vec4(aPos, 0.0, 1.0);',
    '}',
  ].join('\n');

  var MF_FRAG_SRC = [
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
    '',
    'float hash11(float p) {',
    '  p = fract(p * 0.1031);',
    '  p *= p + 33.33;',
    '  p *= p + p;',
    '  return fract(p);',
    '}',
    'float hash21(vec2 p) {',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',
    'float vnoise(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  float a = hash21(i);',
    '  float b = hash21(i + vec2(1.0, 0.0));',
    '  float c = hash21(i + vec2(0.0, 1.0));',
    '  float d = hash21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
    '}',
    'float fbm(vec2 p) {',
    '  float v = 0.0;',
    '  float a = 0.5;',
    '  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);',
    '  for (int i = 0; i < 4; i++) {',
    '    v += a * vnoise(p);',
    '    p = rot * p * 2.03 + vec2(17.1, 31.7);',
    '    a *= 0.5;',
    '  }',
    '  return v;',
    '}',
    'vec3 ramp5(float t) {',
    '  t = clamp(t, 0.0, 1.0);',
    '  if (t < 0.25) return mix(uC1, uC2, t * 4.0);',
    '  if (t < 0.55) return mix(uC2, uC3, (t - 0.25) / 0.30);',
    '  if (t < 0.82) return mix(uC3, uC4, (t - 0.55) / 0.27);',
    '  return mix(uC4, uC5, (t - 0.82) / 0.18);',
    '}',
    'vec3 tierTone(vec3 c) {',
    '  float luma = dot(c, vec3(0.299, 0.587, 0.114));',
    '  float sat = mix(0.68, 1.08, uTier);',
    '  float gain = mix(0.84, 1.04, uTier);',
    '  return clamp(mix(vec3(luma), c, sat) * gain, 0.0, 1.15);',
    '}',
    'float forwardGlow(float d, float decay) {',
    '  // Strictly decays on BOTH sides of d = 0, peaking just ahead of the frontier (never washes left body!)',
    '  float ahead = smoothstep(-0.18, 0.04, d) * exp(-max(0.0, d) * decay);',
    '  float edge = exp(-abs(d) * (decay * 2.4)) * 0.45;',
    '  return ahead + edge;',
    '}',
    'vec3 composeTrack(vec3 bg, vec3 fillCol, float mask, vec3 glowCol, float glowAmt) {',
    '  mask = clamp(mask, 0.0, 1.0);',
    '  if (uLight < 0.5) {',
    '    vec3 col = mix(bg, fillCol, mask);',
    '    col += glowCol * glowAmt;',
    '    // Soft shoulder roll-off keeps bright crests chromatic and silky instead of flat white clipping',
    '    return col / (1.0 + 0.16 * max(vec3(0.0), col - 0.85));',
    '  } else {',
    '    vec3 hazeBg = mix(bg, glowCol, clamp(glowAmt * 0.48, 0.0, 0.52));',
    '    vec3 col = mix(hazeBg, fillCol, mask);',
    '    col = mix(col, min(vec3(1.0), glowCol * 1.12), clamp(glowAmt * 0.16 * mask, 0.0, 0.30));',
    '    return col;',
    '  }',
    '}',
    'void main() {',
    '  float aspect = uRes.x / max(1.0, uRes.y);',
    '  float px = (vUv.x - uFront) * aspect;',
    '  float py = vUv.y;',
    '  float yNorm = 2.0 * py - 1.0;',
    '  float aa = 1.6 / max(1.0, uRes.y);',
    '  float vAbs = min(1.0, abs(uVel));',
    '  vec3 col = uBg;',
    '',
    '  if (uStyle < 0.5) {',
    '    // Style 0: Slosh — surging trochoidal storm waves, continuous turbulent swells & crashing spray',
    '    float sPx = px + 0.20;',
    '    float yBow = 1.0 - yNorm * yNorm;',
    '    float storm = 0.22 + 0.78 * uTier + 0.35 * vAbs;',
    '    vec2 wUv1 = vec2(sPx * 0.68 - uTime * 1.18, py * 2.25 + sin(uTime * 0.65 + sPx * 0.32) * 0.30);',
    '    float f1 = fbm(wUv1);',
    '    vec2 wUv2 = vec2(sPx * 1.48 - uTime * 2.10 + f1 * 1.45, py * 3.85 - uTime * 0.55 + yNorm * 0.50);',
    '    float f2 = fbm(wUv2);',
    '    float bow = (0.48 + 0.20 * uTier) * yBow;',
    '    float surge = sin(uTime * 2.15) * (0.06 + 0.14 * uTier) + sin(uTime * 3.85 + 1.2) * (0.03 + 0.08 * uTier);',
    '    float tilt = sin(uTime * 1.75) * (0.14 + 0.22 * uTier) * yNorm;',
    '    float chop = (f1 - 0.5) * (0.14 + 0.38 * uTier) + (f2 - 0.5) * (0.07 + 0.24 * uTier);',
    '    float inertia = clamp(uVel * 0.62, -0.70, 0.70) * (0.72 - 0.50 * yNorm * yNorm);',
    '    float fx = bow + surge + tilt + chop + inertia;',
    '    float d = sPx - fx;',
    '    float bodyMask = smoothstep(aa * 1.6, -aa * 1.6, d);',
    '    float behind = max(0.0, -d);',
    '    // Asymmetric trochoidal breaking waves (steep forward face, sweeping turbulent backslope)',
    '    float ph1 = (sPx - yBow * 0.62) * 1.85 - uTime * 2.55 + (f1 - 0.5) * 3.10 + yNorm * (0.85 + 0.55 * sin(uTime * 1.15 + sPx * 0.38));',
    '    float tr1 = sin(ph1 + 0.48 * sin(ph1));',
    '    float swell1 = pow(0.5 + 0.5 * tr1, 2.0);',
    '    float ph2 = (sPx - yBow * 0.38) * 3.15 - uTime * 3.95 - (f2 - 0.5) * 3.20 - yNorm * (0.95 + 0.60 * cos(uTime * 1.55 - sPx * 0.58));',
    '    float tr2 = sin(ph2 + 0.45 * sin(ph2));',
    '    float swell2 = pow(0.5 + 0.5 * tr2, 2.35);',
    '    float frontBoost = exp(-behind * (0.44 - 0.08 * uTier));',
    '    float bodyFade = smoothstep(13.0, 0.2, behind);',
    '    float underCurrent = smoothstep(0.22, 0.86, f1 * 0.58 + f2 * 0.42);',
    '    float waveHeight = clamp((swell1 * 0.52 + swell2 * 0.36 + underCurrent * 0.30) * (0.36 + 0.64 * storm), 0.0, 1.0);',
    '    float depthT = clamp(0.14 + frontBoost * 0.54 + waveHeight * (0.32 + 0.28 * bodyFade) * (0.45 + 0.55 * uTier), 0.0, 1.0);',
    '    vec3 liq = tierTone(ramp5(pow(depthT, 0.90)));',
    '    float troughShadow = 1.0 - (1.0 - waveHeight) * (0.22 + 0.14 * uTier) * (1.0 - frontBoost * 0.65);',
    '    liq *= troughShadow;',
    '    for (int k = 1; k <= 3; k++) {',
    '      float fk = float(k);',
    '      float lagK = fk * (0.40 + 0.14 * vAbs) + 0.09 * sin(uTime * 2.6 + fk * 1.7);',
    '      float fxK = bow * (1.0 - 0.07 * fk) + tilt * (0.85 - 0.15 * fk) + (f1 - 0.5) * (0.32 + 0.22 * uTier) + inertia * (1.0 - 0.28 * fk);',
    '      float dK = sPx - (fxK - lagK);',
    '      float sheetK = exp(-pow(dK / (0.12 + 0.03 * fk), 2.0)) * bodyMask * (0.60 / fk);',
    '      float foamMod = 0.52 + 0.78 * smoothstep(0.30, 0.80, f2);',
    '      liq = mix(liq, mix(uC3, uC5, 0.45 + 0.35 * uTier), clamp(sheetK * foamMod * (0.45 + 0.55 * uTier), 0.0, 0.88));',
    '    }',
    '    float whitecap = smoothstep(0.45, 0.92, swell1 * 0.55 + swell2 * 0.55) * smoothstep(0.36, 0.80, f2) * (0.16 + 0.84 * uTier);',
    '    float crestFoam = whitecap * (0.32 + 0.68 * frontBoost) * bodyMask;',
    '    liq = mix(liq, mix(uC4, uC5, 0.65), clamp(crestFoam * 0.85, 0.0, 0.88));',
    '    float rim = exp(-pow((d + 0.045) / (0.11 + 0.035 * uTier), 2.0)) * bodyMask;',
    '    float core = exp(-pow((d + 0.012) / (0.038 + 0.014 * f2), 2.0)) * bodyMask * (0.62 + 0.46 * uTier);',
    '    liq = mix(liq, uC4, clamp(rim * (0.55 + 0.25 * f2), 0.0, 0.90));',
    '    liq = mix(liq, uC5, clamp(core * (0.78 + 0.28 * f2), 0.0, 0.96));',
    '    vec2 spUv = vec2(sPx * 8.5 - uTime * 6.8, py * 8.5 + sin(sPx * 2.5 + uTime * 2.2) * 0.6);',
    '    vec2 spId = floor(spUv);',
    '    vec2 spF = fract(spUv) - 0.5;',
    '    float spH = hash21(spId + vec2(17.0, 43.0));',
    '    vec2 spOff = (vec2(hash21(spId + vec2(3.1, 7.4)), hash21(spId + vec2(9.7, 2.3))) - 0.5) * 0.55;',
    '    float spDot = smoothstep(0.24, 0.04, length(spF - spOff)) * step(0.72 - 0.24 * uTier - 0.16 * vAbs, spH);',
    '    float spEnv = smoothstep(-0.04, 0.10, d) * exp(-max(0.0, d) * 2.65) * (0.12 + 0.88 * uTier + 0.35 * vAbs);',
    '    float spray = spDot * spEnv;',
    '    float bloomAmt = (0.16 + 0.30 * uTier + 0.16 * vAbs) * forwardGlow(d, 2.3) + spray * 0.85;',
    '    col = composeTrack(uBg, liq, bodyMask, mix(uC3, uC5, clamp(0.35 + spray * 0.65, 0.0, 1.0)), bloomAmt);',
    '  } else if (uStyle < 1.5) {',
    '    // Style 1: Smoke — moody dark interior with dramatic curled glowing smoke plume along frontier',
    '    vec2 q = vec2(px * 0.95 - uTime * 0.48, py * 2.55 + 0.24 * sin(uTime * 0.55 + px * 0.45));',
    '    vec2 w1 = vec2(fbm(q), fbm(q + vec2(4.7, 1.9)));',
    '    float n = fbm(q + (1.08 + 0.38 * uTier) * w1 - vec2(uTime * 0.30, 0.0));',
    '    float nFine = fbm(q * 2.25 - w1 * 0.92 + vec2(-uTime * 0.62, uTime * 0.18));',
    '    float plumeEdge = (n - 0.5) * (1.35 + 0.55 * uTier + 0.42 * vAbs) + (nFine - 0.5) * 0.48 + clamp(uVel * 0.38, -0.5, 0.5);',
    '    float d = px - plumeEdge;',
    '    float behind = max(0.0, -d);',
    '    float body = smoothstep(0.45, -0.65, d);',
    '    float swirl = smoothstep(0.20, 0.88, n * 0.68 + nFine * 0.32);',
    '    float depthFade = exp(-behind * 0.34);',
    '    float fillMask = clamp(body * (0.58 + 0.42 * swirl), 0.0, 1.0);',
    '    float ridge = pow(max(0.0, 1.0 - abs(2.0 * n - 1.0)), 2.2);',
    '    float fil = pow(max(0.0, 1.0 - abs(2.0 * nFine - 1.0)), 2.9);',
    '    float edgeBand = exp(-pow((d + 0.08) / (0.34 + 0.12 * uTier), 2.0));',
    '    float wisps = edgeBand * (0.32 + 0.78 * ridge + 0.52 * fil) * (0.52 + 0.48 * uTier);',
    '    vec3 smokeBase = mix(uC1, uC2, swirl * (0.38 + 0.52 * depthFade));',
    '    smokeBase = mix(smokeBase, uC3, swirl * depthFade * (0.30 + 0.38 * uTier));',
    '    vec3 smokeCol = tierTone(smokeBase);',
    '    smokeCol = mix(smokeCol, uC4, clamp(wisps * 0.76, 0.0, 0.92));',
    '    smokeCol = mix(smokeCol, uC5, clamp(pow(wisps, 1.55) * (0.62 + 0.38 * uTier), 0.0, 0.92));',
    '    float halo = forwardGlow(d, 2.1) * (0.14 + 0.22 * uTier + 0.12 * vAbs) * (0.45 + 0.55 * n);',
    '    float totalMask = clamp(max(fillMask, wisps * 0.88), 0.0, 1.0);',
    '    col = composeTrack(uBg, smokeCol, totalMask, mix(uC3, uC4, 0.60), halo + wisps * 0.16 * (0.5 + 0.5 * uTier));',
    '  } else if (uStyle < 2.5) {',
    '    // Style 2: Bands — 6 crisp machined metallic strips with deep gunmetal depth, beveled seams & staggered chrome tips',
    '    float numBands = 6.0;',
    '    float bf = py * numBands;',
    '    float bid = floor(bf);',
    '    float by = fract(bf);',
    '    float h1 = hash11(bid * 17.3 + 2.1);',
    '    float h2 = hash11(bid * 31.7 + 5.9);',
    '    float bNorm = (bid + 0.5) / numBands * 2.0 - 1.0;',
    '    float bow = (0.24 + 0.08 * uTier) * (1.0 - bNorm * bNorm);',
    '    float kinetic = sin(uTime * (1.35 + 0.75 * h1) + bid * 1.55) * (0.26 + 0.22 * uTier)',
    '                  + sin(uTime * 2.5 - bid * 0.92 + h2 * 6.283) * (0.09 + 0.10 * uTier);',
    '    float lag = -clamp(uVel * 0.62, -0.80, 0.80) * (0.16 + 0.84 * h2);',
    '    float tipX = bow + kinetic + lag;',
    '    float d = px - tipX;',
    '    float inStrip = smoothstep(aa * 1.15, -aa * 1.15, d);',
    '    float seam = smoothstep(0.0, 0.18, by) * smoothstep(1.0, 0.82, by);',
    '    float cyl = 0.68 + 0.36 * sin(by * 3.14159) + 0.10 * (1.0 - by);',
    '    float plateTone = 0.80 + 0.30 * h1;',
    '    float behind = max(0.0, -d);',
    '    float metalT = exp(-behind * (0.45 - 0.06 * uTier)) * 0.68 + exp(-behind * 1.55) * 0.32;',
    '    vec3 stripCol = tierTone(ramp5(pow(clamp(metalT, 0.0, 1.0), 0.88))) * cyl * plateTone;',
    '    float glint1 = exp(-pow((behind - (0.55 + 0.24 * h2)) / 0.16, 2.0)) * (0.24 + 0.26 * uTier);',
    '    float glint2 = exp(-pow((behind - (1.35 + 0.30 * h1)) / 0.26, 2.0)) * (0.14 + 0.14 * uTier);',
    '    stripCol = mix(stripCol, uC4, clamp(glint1 + glint2, 0.0, 0.58));',
    '    float brush = 0.95 + 0.05 * sin(vUv.x * 190.0 + bid * 7.3);',
    '    stripCol *= brush;',
    '    float tipHot = exp(-pow(behind / (0.12 + 0.03 * uTier), 2.0));',
    '    stripCol = mix(stripCol, uC5, clamp(tipHot * (0.68 + 0.26 * uTier), 0.0, 0.92));',
    '    stripCol *= mix(0.32, 1.0, seam);',
    '    float tipBloom = forwardGlow(d, 3.2) * (0.14 + 0.22 * uTier + 0.12 * vAbs) * (0.65 + 0.35 * seam);',
    '    col = composeTrack(uBg, stripCol, inStrip, mix(uC3, uC4, 0.60), tipBloom);',
    '  } else if (uStyle < 3.5) {',
    '    // Style 3: Grain — ultra-fine 1px crystalline stardust grain dissolving smoothly across frontier',
    '    float cellPx = max(1.0, floor(1.05 * uDpr + 0.5));',
    '    vec2 cid = floor(gl_FragCoord.xy / cellPx);',
    '    vec2 cellUv = (cid + 0.5) * cellPx / uRes;',
    '    float cpx = (cellUv.x - uFront) * aspect;',
    '    float cpy = cellUv.y;',
    '    float wave = 0.18 * sin(cpy * 8.5 + uTime * 1.55) + 0.10 * cos(cpy * 15.0 - uTime * 2.25);',
    '    float d = cpx - (wave + clamp(uVel * 0.28, -0.45, 0.45));',
    '    float behind = max(0.0, -d);',
    '    float spread = 0.85 + 0.42 * uTier + 0.42 * vAbs;',
    '    float prob = smoothstep(spread, -0.72, d);',
    '    float hBase = hash21(cid + vec2(11.0, 29.0));',
    '    float driftCols = floor(uTime * 8.0);',
    '    float hDrift = hash21(cid - vec2(driftCols, 0.0) + vec2(73.0, 19.0));',
    '    float hTw = hash21(cid + vec2(5.0, 91.0));',
    '    float dotA = step(hBase, pow(prob, 0.90) * 0.88);',
    '    float dotB = step(hDrift, pow(prob, 1.45) * (0.36 + 0.42 * uTier));',
    '    float activeDot = max(dotA, dotB);',
    '    float tw = pow(0.5 + 0.5 * sin(uTime * (3.4 + 4.2 * uTier) + hTw * 52.0), 5.0);',
    '    float frontBand = exp(-pow((d + 0.05) / 0.95, 2.0));',
    '    float depthLum = exp(-behind * 0.36) * 0.68 + 0.32;',
    '    float spark = frontBand * tw * (0.45 + 0.75 * uTier + 0.22 * vAbs);',
    '    float baseWash = smoothstep(0.18, -1.15, d);',
    '    vec3 grainBed = tierTone(mix(uBg, uC1, 0.78) * (0.75 + 0.45 * depthLum));',
    '    vec3 dotMid = mix(uC2, uC3, clamp(hTw * 0.65 + depthLum * 0.45, 0.0, 1.0));',
    '    vec3 dotCol = tierTone(mix(dotMid, uC4, clamp(frontBand * 0.62 + hBase * 0.28, 0.0, 1.0)));',
    '    dotCol = mix(dotCol, uC5, clamp(spark + step(0.88, hTw) * (0.35 + 0.65 * frontBand), 0.0, 0.96));',
    '    vec3 fillCol = mix(grainBed, dotCol, activeDot);',
    '    float mask = clamp(max(baseWash * 0.92, activeDot), 0.0, 1.0);',
    '    float mist = forwardGlow(d, 2.3) * (0.12 + 0.20 * uTier + 0.12 * vAbs);',
    '    col = composeTrack(uBg, fillCol, mask, mix(uC3, uC4, 0.55), mist + spark * activeDot * 0.22);',
    '  } else {',
    '    // Style 4: Liquid — deep sapphire/theme undulating fluid lobes with translucent ripples & meniscus rim',
    '    float amp = 0.24 + 0.15 * uTier + clamp(vAbs * 0.28, 0.0, 0.30);',
    '    float w1 = sin(py * 6.8 - uTime * 2.15) * 0.54;',
    '    float w2 = sin(py * 13.0 + uTime * 2.95 + 1.3) * 0.28;',
    '    float w3 = cos(py * 19.5 - uTime * 3.85 + 0.6) * 0.18;',
    '    float fWave = (w1 + w2 + w3) * amp + clamp(uVel * 0.32, -0.45, 0.45);',
    '    float d = px - fWave;',
    '    float bodyMask = smoothstep(aa * 1.5, -aa * 1.5, d);',
    '    float behind = max(0.0, -d);',
    '    float depthT = exp(-behind * (0.40 - 0.06 * uTier)) * 0.70 + exp(-behind * 1.45) * 0.30;',
    '    vec3 liq = tierTone(ramp5(pow(clamp(depthT, 0.0, 1.0), 0.88)));',
    '    for (int k = 1; k <= 3; k++) {',
    '      float fk = float(k);',
    '      float wK = (sin(py * 6.8 - uTime * 2.15 + fk * 0.90) * 0.54 + sin(py * 13.0 + uTime * 2.95 - fk * 0.75 + 1.3) * 0.28) * amp;',
    '      float dK = px - (wK - fk * (0.32 + 0.09 * vAbs));',
    '      float echoW = exp(-pow(dK / (0.13 + 0.03 * fk), 2.0)) * bodyMask * (0.46 / fk);',
    '      liq = mix(liq, mix(uC3, uC4, 0.62), clamp(echoW * (0.55 + 0.45 * uTier), 0.0, 0.78));',
    '    }',
    '    float caust = 0.5 + 0.5 * sin(px * 4.8 + py * 8.5 - uTime * 2.4) * cos(px * 3.2 - py * 6.4 + uTime * 1.8);',
    '    liq += uC4 * caust * depthT * (0.06 + 0.12 * uTier) * bodyMask * (uLight < 0.5 ? 1.0 : 0.45);',
    '    float rim = exp(-pow((d + 0.045) / (0.11 + 0.03 * uTier), 2.0)) * bodyMask;',
    '    float core = exp(-pow((d + 0.014) / 0.038, 2.0)) * bodyMask * (0.56 + 0.42 * uTier);',
    '    liq = mix(liq, uC4, clamp(rim * 0.48, 0.0, 0.85));',
    '    liq = mix(liq, uC5, clamp(core * 0.82, 0.0, 0.92));',
    '    float haze = forwardGlow(d, 2.3) * (0.15 + 0.25 * uTier + 0.14 * vAbs);',
    '    col = composeTrack(uBg, liq, bodyMask, mix(uC3, uC4, 0.55), haze);',
    '  }',
    '',
    '  if (uLight < 0.5) {',
    '    float vig = 1.0 - 0.15 * pow(yNorm, 4.0);',
    '    col *= vig;',
    '  }',
    '  float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 19.3) - 0.5) * 0.012;',
    '  col = clamp(col + dither, 0.0, 1.0);',
    '  fragColor = vec4(col, 1.0);',
    '}',
  ].join('\n');

  var mfEngine = null;

  function destroyMfEngine() {
    if (!mfEngine) return;
    try {
      if (mfEngine.gl) {
        if (mfEngine.prog) mfEngine.gl.deleteProgram(mfEngine.prog);
        if (mfEngine.buf) mfEngine.gl.deleteBuffer(mfEngine.buf);
        var loseExt = mfEngine.gl.getExtension('WEBGL_lose_context');
        if (loseExt && typeof loseExt.loseContext === 'function') loseExt.loseContext();
      }
      if (mfEngine.canvas && mfEngine.canvas.parentNode) {
        mfEngine.canvas.parentNode.removeChild(mfEngine.canvas);
      }
    } catch (_) {}
    mfEngine = null;
  }

  function ensureMfEngine() {
    if (mfEngine && !mfEngine.lost) return mfEngine;
    if (mfEngine && mfEngine.lost) destroyMfEngine();
    try {
      var canvas = document.createElement('canvas');
      var gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'low-power',
        preserveDrawingBuffer: false,
      });
      if (!gl) return null;
      var vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, MF_VERT_SRC);
      gl.compileShader(vs);
      if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
        gl.deleteShader(vs);
        return null;
      }
      var fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, MF_FRAG_SRC);
      gl.compileShader(fs);
      if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return null;
      }
      var prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog);
        return null;
      }
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      var aPos = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      var uniforms = {
        uRes: gl.getUniformLocation(prog, 'uRes'),
        uDpr: gl.getUniformLocation(prog, 'uDpr'),
        uTime: gl.getUniformLocation(prog, 'uTime'),
        uFront: gl.getUniformLocation(prog, 'uFront'),
        uTier: gl.getUniformLocation(prog, 'uTier'),
        uVel: gl.getUniformLocation(prog, 'uVel'),
        uStyle: gl.getUniformLocation(prog, 'uStyle'),
        uLight: gl.getUniformLocation(prog, 'uLight'),
        uBg: gl.getUniformLocation(prog, 'uBg'),
        uC1: gl.getUniformLocation(prog, 'uC1'),
        uC2: gl.getUniformLocation(prog, 'uC2'),
        uC3: gl.getUniformLocation(prog, 'uC3'),
        uC4: gl.getUniformLocation(prog, 'uC4'),
        uC5: gl.getUniformLocation(prog, 'uC5'),
      };
      var eng = {
        canvas: canvas,
        gl: gl,
        prog: prog,
        buf: buf,
        uniforms: uniforms,
        lost: false,
      };
      canvas.addEventListener('webglcontextlost', function (e) {
        e.preventDefault();
        eng.lost = true;
      });
      mfEngine = eng;
      return eng;
    } catch (_) {
      return null;
    }
  }

  function hash01(c, r, seed) {
    var n = Math.imul(c + 1, 374761393) + Math.imul(r + 1, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function fillRoundRect(ctx, x, y, w, h, rad) {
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
    ctx.fill();
  }

  var activeState = null;
  var rafId = null;
  var lastTs = 0;
  var animTime = 0;

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function startLoop() {
    if (isDestroyed || rafId !== null || isPerfSleeping()) return;
    lastTs = performance.now();
    function tick(now) {
      rafId = null;
      if (isDestroyed || !activeState || !activeState.section.isConnected || isPerfSleeping()) return;
      var dt = Math.min(0.033, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      animTime += dt;
      activeState.step(dt);
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);
  }

  function clearTriggerTint(target) {
    if (!target) return;
    if (target.dataset && target.dataset.kesTinted) {
      target.style.color = '';
      delete target.dataset.kesTinted;
      delete target.dataset.kesTintVal;
    }
  }

  function clearStaleTriggerTints(tr, keepTarget) {
    if (!tr) return;
    if (tr !== keepTarget) clearTriggerTint(tr);
    var tinted = tr.querySelectorAll ? tr.querySelectorAll('[data-kes-tinted]') : [];
    for (var ti = 0; ti < tinted.length; ti++) {
      if (tinted[ti] !== keepTarget) clearTriggerTint(tinted[ti]);
    }
  }

  function updateTriggerTint() {
    if (isDestroyed) return;
    var triggers = document.querySelectorAll('[data-testid="model-selector-trigger"]');
    var pal = getPalette();
    var colMap = pal.triggerCol;
    for (var i = 0; i < triggers.length; i++) {
      var tr = triggers[i];
      var spans = tr.querySelectorAll('span');
      var target = tr;
      for (var si = spans.length - 1; si >= 0; si--) {
        if (!isModelIconNode(spans[si]) && (spans[si].textContent || '').trim()) {
          target = spans[si];
          break;
        }
      }
      clearStaleTriggerTints(tr, target);
      if (!settings.tintTrigger) {
        clearTriggerTint(target);
        continue;
      }
      var rawLabel = (tr.getAttribute && tr.getAttribute('data-model-label')) || tr.textContent || '';
      var parsed = parseModelLabel(rawLabel) || parseModelLabel(tr.textContent || '');
      var c = parsed ? colMap[parsed.effort] : '';
      if (!c) {
        clearTriggerTint(target);
        continue;
      }
      if (target.style && (!target.dataset.kesTinted || target.dataset.kesTintVal !== c || !target.style.color)) {
        target.style.color = c;
        target.dataset.kesTinted = '1';
        target.dataset.kesTintVal = c;
      }
    }
  }

  var settingsPanelEl = null;
  var settingsPanelRender = null;
  var settingsCleanup = null;
  var settingsFromPanel = false;

  function closeSettingsPanel() {
    settingsFromPanel = false;
    settingsPanelRender = null;
    if (settingsCleanup) { settingsCleanup(); settingsCleanup = null; }
    if (settingsPanelEl) { settingsPanelEl.remove(); settingsPanelEl = null; }
  }

  function openSettingsPanel(anchorRect, cursorEv, fromPanel) {
    closeSettingsPanel();
    settingsFromPanel = Boolean(fromPanel);
    var panelEl = document.createElement('div');
    panelEl.className = 'kes-settings-panel';
    panelEl.setAttribute('data-kes-root', '1');
    ['pointerdown', 'mousedown', 'click', 'mouseup', 'contextmenu'].forEach(function (evName) {
      panelEl.addEventListener(evName, function (e) { e.stopPropagation(); });
    });

    function renderSettingsBody() {
      panelEl.innerHTML = '';
      var zh = isHostUiChinese();
      var pal = getPalette();
      var hd = document.createElement('div'); hd.className = 'kes-set-hd';
      var title = document.createElement('span'); title.textContent = zh ? '推理滑条设置' : 'Effort Slider Settings';
      var xBtn = document.createElement('button'); xBtn.type = 'button'; xBtn.className = 'kes-set-close'; xBtn.textContent = '×';
      xBtn.onclick = closeSettingsPanel;
      hd.appendChild(title); hd.appendChild(xBtn);
      panelEl.appendChild(hd);

      var list = document.createElement('div'); list.className = 'kes-set-list';
      STYLES_META.forEach(function (m) {
        var opt = document.createElement('button'); opt.type = 'button';
        var isAct = settings.style === m.id;
        opt.className = 'kes-set-opt' + (isAct ? ' active' : '');
        var sw = document.createElement('span'); sw.className = 'kes-set-swatch';
        sw.style.background = (pal.swatches && pal.swatches[m.id]) || '';
        var info = document.createElement('span'); info.className = 'kes-set-info';
        var nm = document.createElement('span'); nm.className = 'kes-set-name';
        var nmLabel = document.createElement('span');
        nmLabel.textContent = zh ? m.name : (m.nameEn || m.name);
        nm.appendChild(nmLabel);
        if (isAct) {
          var nmCheck = document.createElement('span');
          nmCheck.textContent = '✓';
          nm.appendChild(nmCheck);
        }
        var ds = document.createElement('span'); ds.className = 'kes-set-desc'; ds.textContent = zh ? m.desc : (m.descEn || m.desc);
        info.appendChild(nm); info.appendChild(ds);
        opt.appendChild(sw); opt.appendChild(info);
        opt.onclick = function () {
          settings.style = m.id;
          saveSettings(settings);
          if (activeState && activeState.rebuildStyle) activeState.rebuildStyle();
          emitEffortConfigChange(settings);
          renderSettingsBody();
        };
        list.appendChild(opt);
      });
      panelEl.appendChild(list);

      var tgl = document.createElement('div'); tgl.className = 'kes-set-toggles';
      var bShake = document.createElement('button'); bShake.type = 'button';
      bShake.className = 'kes-set-tgl' + (settings.shake ? ' on' : '');
      bShake.textContent = (zh ? '满档微震：' : 'Max Shake: ') + (settings.shake ? (zh ? '开' : 'On') : (zh ? '关' : 'Off'));
      bShake.onclick = function () {
        settings.shake = !settings.shake;
        saveSettings(settings);
        emitEffortConfigChange(settings);
        renderSettingsBody();
      };
      var bTint = document.createElement('button'); bTint.type = 'button';
      bTint.className = 'kes-set-tgl' + (settings.tintTrigger ? ' on' : '');
      bTint.textContent = (zh ? '模型名着色：' : 'Tint Model: ') + (settings.tintTrigger ? (zh ? '开' : 'On') : (zh ? '关' : 'Off'));
      bTint.onclick = function () {
        settings.tintTrigger = !settings.tintTrigger;
        saveSettings(settings);
        updateTriggerTint();
        emitEffortConfigChange(settings);
        renderSettingsBody();
      };
      var INK_LABELS = zh ? { ink: '纯墨', theme: '主题色', off: '关' } : { ink: 'Ink', theme: 'Theme', off: 'Off' };
      var INK_NEXT = { ink: 'theme', theme: 'off', off: 'ink' };
      var bInk = document.createElement('button'); bInk.type = 'button';
      bInk.className = 'kes-set-tgl full' + (settings.inkFade !== 'off' ? ' on' : '');
      bInk.textContent = (zh ? '水墨淡入：' : 'Ink Fade: ') + (INK_LABELS[settings.inkFade] || INK_LABELS.ink);
      bInk.onclick = function () {
        settings.inkFade = INK_NEXT[settings.inkFade] || 'ink';
        saveSettings(settings);
        syncInkAttribute();
        if (inkEngine && inkEngine.syncMode) inkEngine.syncMode();
        emitEffortConfigChange(settings);
        renderSettingsBody();
      };
      tgl.appendChild(bShake); tgl.appendChild(bTint); tgl.appendChild(bInk);
      panelEl.appendChild(tgl);

      var tip = document.createElement('div'); tip.className = 'kes-set-tip';
      tip.textContent = zh ? '右键滑条区域可随时打开 · Esc 关闭' : 'Right-click slider to open · Esc to close';
      panelEl.appendChild(tip);
    }

    settingsPanelRender = renderSettingsBody;
    renderSettingsBody();
    document.body.appendChild(panelEl);
    settingsPanelEl = panelEl;

    var pw = panelEl.offsetWidth || 286;
    var ph = panelEl.offsetHeight || 360;
    var vw = window.innerWidth || 1200;
    var vh = window.innerHeight || 800;
    var left, top;
    if (anchorRect) {
      if (anchorRect.right + 10 + pw <= vw - 8) left = anchorRect.right + 10;
      else if (anchorRect.left - 10 - pw >= 8) left = anchorRect.left - 10 - pw;
      else left = Math.max(8, Math.min(vw - pw - 8, (cursorEv ? cursorEv.clientX : anchorRect.right) - pw / 2));
      top = Math.max(8, Math.min(vh - ph - 8, anchorRect.bottom - ph));
    } else {
      var cx = cursorEv ? cursorEv.clientX : vw / 2;
      var cy = cursorEv ? cursorEv.clientY : vh / 2;
      left = Math.max(8, Math.min(vw - pw - 8, cx));
      top = Math.max(8, Math.min(vh - ph - 8, cy - ph / 2));
    }
    panelEl.style.left = Math.round(left) + 'px';
    panelEl.style.top = Math.round(top) + 'px';

    function onKey(e) { if (e.key === 'Escape') closeSettingsPanel(); }
    function onOut(e) { if (settingsPanelEl && !settingsPanelEl.contains(e.target)) closeSettingsPanel(); }
    document.addEventListener('keydown', onKey, true);
    var outBindTimer = setTimeout(function () {
      outBindTimer = 0;
      if (!isDestroyed && settingsPanelEl) {
        document.addEventListener('pointerdown', onOut, true);
      }
    }, 0);
    settingsCleanup = function () {
      if (outBindTimer) {
        clearTimeout(outBindTimer);
        outBindTimer = 0;
      }
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onOut, true);
    };
  }

  var lastThemeSig = '';
  function syncThemeAttributes() {
    var preset = resolveThemePreset();
    var scheme = isLightMode() ? 'light' : 'dark';
    var lang = isHostUiChinese() ? 'zh' : 'en';
    var sig = preset + ':' + scheme + ':' + lang;
    var root = document.documentElement;
    if (root) {
      if (root.getAttribute('data-kes-theme') !== preset) root.setAttribute('data-kes-theme', preset);
      if (root.getAttribute('data-kes-scheme') !== scheme) root.setAttribute('data-kes-scheme', scheme);
    }
    if (sig !== lastThemeSig) {
      lastThemeSig = sig;
      updateTriggerTint();
      if (document.getElementById(INK_STYLE_ID)) {
        syncInkStyleActive(true);
      }
      if (activeState && activeState.syncLocale) {
        activeState.syncLocale();
      }
      var panel = document.querySelector('[data-testid="model-selector-panel"]');
      if (panel && panel.isConnected) {
        mountPermissionsIntoPanel(panel);
      }
      if (settingsPanelEl && settingsPanelRender) {
        settingsPanelRender();
      }
    }
  }

  function resolveRowBaseModel(itemEl, effortIndex) {
    if (!itemEl) return null;
    var groupSpan = itemEl.querySelector ? itemEl.querySelector('[data-testid="model-selector-effort-group"]') : null;
    var explicitBase =
      (itemEl.getAttribute && itemEl.getAttribute('data-model-base')) ||
      (groupSpan && groupSpan.getAttribute && groupSpan.getAttribute('data-model-base')) ||
      (groupSpan && (groupSpan.textContent || '').trim()) ||
      '';
    if (explicitBase) {
      var explicitHit = lookupByModel(effortIndex, explicitBase, '');
      if (explicitHit) return explicitHit;
    }
    var rawLine = (itemEl.textContent || '').trim().split(/\r?\n/)[0].trim();
    if (!rawLine) return null;
    if (effortIndex instanceof Map && effortIndex.size > 0) {
      var lowLine = rawLine.toLowerCase();
      var keys = Array.from(effortIndex.keys()).sort(function (a, b) { return b.length - a.length; });
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (!k) continue;
        var lk = k.toLowerCase();
        if (lowLine.indexOf(lk) === 0) {
          var rest = rawLine.slice(k.length);
          if (!rest || !/[a-z0-9]/i.test(rest.charAt(0)) || /^(?:off|low|medium|high|xhigh|extra\s+high|extra|max)\b/i.test(rest)) {
            return effortIndex.get(k);
          }
        }
      }
    }
    var baseGuess = rawLine
      .replace(/(?:\s+|\b)(off|low|medium|high|xhigh|extra\s+high|extra|max|全新|new|leaving\s+soon|即将下线|提示|低|中|高|超高|极高|关)(?:$|\s|[\u4e00-\u9fff])/i, ' ')
      .trim();
    return lookupByModel(effortIndex, baseGuess, '');
  }

  function bindPanelRowClicks(panel) {
    if (panel.dataset.kesBound) return;
    panel.dataset.kesBound = '1';
    var onPanelClick = function (ev) {
      if (isDestroyed) return;
      if (ev.target && ev.target.closest && ev.target.closest('[data-kes-root="1"]')) return;
      var itemEl = ev.target && ev.target.closest ? ev.target.closest('[role="menuitem"]') : null;
      if (!itemEl || itemEl.querySelector('[data-testid="model-selector-orchestrator"]')) return;
      if (!itemEl.querySelector('[data-testid="model-selector-effort-group"]')) return;
      var ctx = extractAntigravityContext(panel);
      if (!ctx || !ctx.effortIndex) return;
      var byEffort = resolveRowBaseModel(itemEl, ctx.effortIndex);
      if (!byEffort || byEffort.size === 0) return;
      var curProf = resolveProfile(ctx);
      var wantEffort = (curProf && curProf.levels && curProf.levels[curProf.currentIndex] && curProf.levels[curProf.currentIndex].effort) || 'medium';
      var targetOpt = byEffort.get(wantEffort) || byEffort.get('medium') || byEffort.values().next().value;
      if (!targetOpt) return;
      ev.preventDefault();
      ev.stopPropagation();
      commitOption(ctx, targetOpt, false, true);
      setTimeout(function () {
        if (isDestroyed) return;
        updateTriggerTint();
        if (panel.isConnected) mountIntoPanel(panel);
      }, 20);
    };
    panel.addEventListener('click', onPanelClick, true);
    boundPanelHandlers.push({ panel: panel, handler: onPanelClick });
  }

  function isUsageMenuItem(el) {
    if (!el || (el.closest && el.closest('[data-kes-root="1"]'))) return false;
    if (el.querySelector && el.querySelector('[data-testid="model-selector-effort-group"], [data-testid="model-selector-orchestrator"]')) {
      return false;
    }
    var tid = el.getAttribute ? el.getAttribute('data-testid') : '';
    if (tid === 'model-selector-plan-footer' || tid === 'model-selector-view-usage') return true;
    if (el.closest && el.closest('[data-testid="model-selector-plan-footer"], [data-testid="model-selector-view-usage"]')) return true;
    if (el.querySelector && el.querySelector('[data-testid="model-selector-plan-name"]')) return true;
    var txt = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    return /^(?:view\s+usage|查看用量|view\s+plans|查看方案|查看套餐)$/i.test(txt);
  }

  function isSeparatorNode(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === 'HR') return true;
    if (el.getAttribute && el.getAttribute('role') === 'separator') return true;
    if (el.classList && el.classList.contains('h-px') && el.classList.contains('bg-border')) return true;
    return false;
  }

  function isPureUsageWrapper(container, hiddenSet) {
    if (!container || container.nodeType !== 1) return false;
    if (
      container.querySelector &&
      container.querySelector(
        '[data-kes-root="1"], [data-testid="model-selector-effort-group"], [data-testid="model-selector-orchestrator"], [data-testid="model-selector-api-key-note"], [data-testid="model-selector-manage-api-key"]'
      )
    ) {
      return false;
    }
    var kids = container.childNodes;
    if (!kids || kids.length === 0) return true;
    for (var i = 0; i < kids.length; i++) {
      var ch = kids[i];
      if (ch.nodeType === 3) {
        if (String(ch.nodeValue || '').trim()) return false;
        continue;
      }
      if (ch.nodeType !== 1) continue;
      if (hiddenSet.has(ch) || isUsageMenuItem(ch) || isSeparatorNode(ch)) continue;
      if (!isPureUsageWrapper(ch, hiddenSet)) return false;
    }
    return true;
  }

  function getSiblingNeighborsCompat(el) {
    if (!el) return { prev: null, next: null };
    if ('previousElementSibling' in el || 'nextElementSibling' in el) {
      return { prev: el.previousElementSibling || null, next: el.nextElementSibling || null };
    }
    var kids = el.parentElement && el.parentElement.children;
    if (!Array.isArray(kids)) return { prev: null, next: null };
    var idx = kids.indexOf(el);
    return {
      prev: idx > 0 ? kids[idx - 1] : null,
      next: idx >= 0 && idx + 1 < kids.length ? kids[idx + 1] : null,
    };
  }

  function hasNoVisibleNativeFollowingSibling(el, hiddenSet) {
    var cur = getSiblingNeighborsCompat(el).next;
    while (cur) {
      if (
        (!hiddenSet || !hiddenSet.has(cur)) &&
        (!cur.getAttribute ||
          (cur.getAttribute('data-kes-root') !== '1' &&
            cur.getAttribute('data-kes-hidden-usage') !== '1' &&
            cur.getAttribute('data-kuromi-hidden-usage') !== '1'))
      ) {
        return false;
      }
      cur = getSiblingNeighborsCompat(cur).next;
    }
    return true;
  }

  function syncHiddenUsageRow(panel) {
    if (!panel) return;
    var nextHidden = new Set();
    var items = panel.querySelectorAll('[role="menuitem"], button, a, [data-testid="model-selector-plan-footer"], [data-testid="model-selector-view-usage"]');
    var directCandidates = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (!isUsageMenuItem(item)) continue;
      nextHidden.add(item);
      var cur = item;
      var parent = cur.parentElement;
      while (parent && parent !== panel) {
        if (isPureUsageWrapper(parent, nextHidden)) {
          nextHidden.add(parent);
          cur = parent;
          parent = cur.parentElement;
        } else {
          break;
        }
      }
      if (cur.parentElement === panel) {
        directCandidates.push(cur);
      } else {
        var nbInner = getSiblingNeighborsCompat(cur);
        if (nbInner.prev && isSeparatorNode(nbInner.prev) && hasNoVisibleNativeFollowingSibling(cur, nextHidden)) {
          nextHidden.add(nbInner.prev);
        }
      }
    }
    for (var d = 0; d < directCandidates.length; d++) {
      var directChild = directCandidates[d];
      var nb = getSiblingNeighborsCompat(directChild);
      if (hasNoVisibleNativeFollowingSibling(directChild, nextHidden) && isSeparatorNode(nb.prev)) {
        nextHidden.add(nb.prev);
      }
    }
    nextHidden.forEach(function (el) {
      if (el.getAttribute('data-kes-hidden-usage') !== '1') {
        el.setAttribute('data-kes-hidden-usage', '1');
      }
    });
    var existing = panel.querySelectorAll('[data-kes-hidden-usage="1"]');
    for (var k = 0; k < existing.length; k++) {
      if (!nextHidden.has(existing[k])) {
        existing[k].removeAttribute('data-kes-hidden-usage');
      }
    }
  }

  var FOOTER_SWAP_ATTRS = [
    'data-kes-footer-swap',
    'data-kes-footer-left',
    'data-kes-footer-right',
    'data-kes-footer-attach',
    'data-kes-footer-model',
    'data-kes-footer-actions',
    'data-kes-footer-perm-hidden',
  ];

  function setAttrIfChanged(el, name, val) {
    if (!el) return;
    if (el.getAttribute(name) !== val) el.setAttribute(name, val);
  }

  function clearComposerFooterSwap() {
    for (var i = 0; i < FOOTER_SWAP_ATTRS.length; i++) {
      var attr = FOOTER_SWAP_ATTRS[i];
      var nodes = document.querySelectorAll('[' + attr + ']');
      for (var j = 0; j < nodes.length; j++) {
        nodes[j].removeAttribute(attr);
      }
    }
  }

  function syncComposerFooterSwap() {
    if (settings.modelSelectorPosition !== 'right') {
      clearComposerFooterSwap();
      return;
    }
    try {
      var footers = document.querySelectorAll('.agy-composer-footer');
      var desiredNodes = {
        swap: new Set(),
        left: new Set(),
        right: new Set(),
        attach: new Set(),
        model: new Set(),
        actions: new Set(),
        permHidden: new Set(),
      };
      for (var i = 0; i < footers.length; i++) {
        var footer = footers[i];
        var modelTrig = footer.querySelector('[data-testid="model-selector-trigger"]');
        var permTrig = footer.querySelector('[data-testid="permissions-selector-trigger"]');
        if (!modelTrig) continue;

        var leftZone = null;
        var rightZone = null;
        var ch = footer.children;
        for (var c = 0; c < ch.length; c++) {
          if (ch[c].contains(modelTrig)) leftZone = ch[c];
          else if (permTrig && ch[c].contains(permTrig)) rightZone = ch[c];
        }
        if (!rightZone && leftZone) {
          for (var c2 = ch.length - 1; c2 >= 0; c2--) {
            if (ch[c2] !== leftZone && ch[c2].id !== 'ag-usage-monitor-capsule' && !ch[c2].classList.contains('wm-capsule-host')) {
              rightZone = ch[c2];
              break;
            }
          }
        }
        if (!leftZone || !rightZone || leftZone === rightZone) continue;

        var modelWrap = null;
        for (var lc = 0; lc < leftZone.children.length; lc++) {
          if (leftZone.children[lc].contains(modelTrig)) {
            modelWrap = leftZone.children[lc];
            break;
          }
        }
        var attachNodes = [];
        for (var la = 0; la < leftZone.children.length; la++) {
          var lChild = leftZone.children[la];
          if (lChild !== modelWrap && !lChild.contains(modelTrig)) {
            attachNodes.push(lChild);
          }
        }
        var actionNodes = [];
        for (var rc = 0; rc < rightZone.children.length; rc++) {
          var rChild = rightZone.children[rc];
          if (
            (!permTrig || (rChild !== permTrig && !rChild.contains(permTrig))) &&
            rChild.id !== 'ag-usage-monitor-capsule' &&
            !rChild.classList.contains('wm-capsule-host')
          ) {
            actionNodes.push(rChild);
          }
        }
        if (!modelWrap || actionNodes.length === 0) continue;

        desiredNodes.swap.add(footer);
        desiredNodes.left.add(leftZone);
        desiredNodes.right.add(rightZone);
        for (var an = 0; an < attachNodes.length; an++) desiredNodes.attach.add(attachNodes[an]);
        desiredNodes.model.add(modelWrap);
        for (var ac = 0; ac < actionNodes.length; ac++) desiredNodes.actions.add(actionNodes[ac]);
        if (permTrig) desiredNodes.permHidden.add(permTrig);
      }

      var applyMap = [
        ['data-kes-footer-swap', desiredNodes.swap],
        ['data-kes-footer-left', desiredNodes.left],
        ['data-kes-footer-right', desiredNodes.right],
        ['data-kes-footer-attach', desiredNodes.attach],
        ['data-kes-footer-model', desiredNodes.model],
        ['data-kes-footer-actions', desiredNodes.actions],
        ['data-kes-footer-perm-hidden', desiredNodes.permHidden],
      ];
      for (var m = 0; m < applyMap.length; m++) {
        var aName = applyMap[m][0];
        var set = applyMap[m][1];
        set.forEach(function (el) { setAttrIfChanged(el, aName, '1'); });
        var oldNodes = document.querySelectorAll('[' + aName + ']');
        for (var o = 0; o < oldNodes.length; o++) {
          if (!set.has(oldNodes[o])) oldNodes[o].removeAttribute(aName);
        }
      }
    } catch (_) {}
  }

  function isHostUiChinese() {
    try {
      var htmlLang = String((document.documentElement && document.documentElement.lang) || '').trim();
      if (htmlLang) return /^zh/i.test(htmlLang);
    } catch (_) {}
    try {
      if (window.chrome && window.chrome.i18n && typeof window.chrome.i18n.getUILanguage === 'function') {
        var uiLang = String(window.chrome.i18n.getUILanguage() || '').trim();
        if (uiLang) return /^zh/i.test(uiLang);
      }
    } catch (_) {}
    try {
      var navLang = String((navigator && navigator.language) || '').trim();
      if (navLang) return /^zh/i.test(navLang);
    } catch (_) {}
    return false;
  }

  function localizePermissionOption(key, rawLabel, rawDesc, zh) {
    if (!zh) return { label: rawLabel, description: rawDesc };
    var labels = {
      request_review: '请求审核',
      auto: '自动模式',
      default: '默认模式',
      turbo: '极速模式',
    };
    var descs = {
      request_review: '所有命令均需人工批准。',
      auto: '自动判断风险并在安全范围内执行。',
      default: '遵循默认权限与沙盒规则。',
      turbo: '无限制运行所有命令。',
    };
    return {
      label: /[\u4e00-\u9fff]/.test(rawLabel) ? rawLabel : (labels[key] || rawLabel),
      description: /[\u4e00-\u9fff]/.test(rawDesc) ? rawDesc : (descs[key] || rawDesc),
    };
  }

  function findActivePermissionsTrigger() {
    var list = document.querySelectorAll('[data-testid="permissions-selector-trigger"]');
    if (!list.length) return null;
    var best = null;
    var bestScore = -1;
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (!el.isConnected) continue;
      var score = 0;
      var convView = el.closest && el.closest('[data-testid="conversation-view"]');
      if (convView && !convView.hasAttribute('hidden')) score += 100;
      var footer = el.closest && el.closest('.agy-composer-footer');
      if (footer) {
        var fr = footer.getBoundingClientRect ? footer.getBoundingClientRect() : null;
        if (fr && fr.width > 0 && fr.height > 0) score += 20;
      }
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }
    return best;
  }

  function extractPermissionsContext() {
    var trigger = findActivePermissionsTrigger();
    if (!trigger) return null;
    var locked = trigger.getAttribute('aria-disabled') === 'true' || trigger.disabled === true;
    var triggerAria = trigger.getAttribute('aria-label') || '';
    var triggerText = String(trigger.textContent || '').trim();
    var zh = isHostUiChinese();
    var fiber = getReactFiber(trigger);
    var options = [];
    var seenKeys = new Set();

    function extractReactText(ch) {
      if (typeof ch === 'string' || typeof ch === 'number') return String(ch);
      if (Array.isArray(ch)) return ch.map(extractReactText).filter(Boolean).join(' ');
      if (ch && typeof ch === 'object' && ch.props) {
        if (ch.props['data-testid'] === 'permissions-default-tag') return '';
        return extractReactText(ch.props.children);
      }
      return '';
    }

    function walkReactEl(node, depth) {
      if (!node || depth > 12) return;
      if (Array.isArray(node)) {
        for (var i = 0; i < node.length; i++) walkReactEl(node[i], depth + 1);
        return;
      }
      if (typeof node !== 'object') return;
      var p = node.props;
      if (p && typeof p === 'object') {
        var tid = String(p['data-testid'] || '');
        if (tid.indexOf('permissions-preset-option-') === 0) {
          var key = tid.slice('permissions-preset-option-'.length);
          if (key && !seenKeys.has(key)) {
            seenKeys.add(key);
            var rawLbl = extractReactText(p.children).trim() || key;
            var loc = localizePermissionOption(key, rawLbl, String(p.description || ''), zh);
            options.push({
              key: key,
              label: loc.label,
              description: loc.description,
              selected: Boolean(p.selected),
              disabled: Boolean(p.disabled),
              onClick: typeof p.onClick === 'function' ? p.onClick : null,
            });
          }
        }
        if (p.children) walkReactEl(p.children, depth + 1);
      }
    }

    var cur = fiber;
    for (var d = 0; d < 18 && cur; d++) {
      if (cur.memoizedProps && cur.memoizedProps.children) {
        walkReactEl(cur.memoizedProps.children, 0);
        if (options.length > 0) break;
      }
      cur = cur.return;
    }
    if (!options.length) return null;
    return { trigger: trigger, locked: locked, triggerAria: triggerAria, triggerText: triggerText, zh: zh, options: options };
  }

  function createPermSvgIcon(key) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.45');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    var path = document.createElementNS(ns, 'path');
    if (key === 'turbo') {
      path.setAttribute('d', 'M9 1.5L3.5 9h4.2l-.7 5.5L12.5 7H8.3L9 1.5z');
    } else if (key === 'request_review') {
      path.setAttribute('d', 'M8 1.5l5 2v4.3c0 3.2-2.1 5.6-5 6.7-2.9-1.1-5-3.5-5-6.7V3.5l5-2z');
      svg.appendChild(path);
      var ex = document.createElementNS(ns, 'path');
      ex.setAttribute('d', 'M8 5.2v3.3M8 10.8h.01');
      svg.appendChild(ex);
      return svg;
    } else {
      path.setAttribute('d', 'M8 1.5l5 2v4.3c0 3.2-2.1 5.6-5 6.7-2.9-1.1-5-3.5-5-6.7V3.5l5-2z');
    }
    svg.appendChild(path);
    return svg;
  }

  function mountPermissionsIntoPanel(panel) {
    if (!panel || !panel.isConnected) return;
    var existing = panel.querySelector('.kes-perm-section');
    if (settings.modelSelectorPosition !== 'right') {
      if (existing) existing.remove();
      return;
    }
    var permCtx = extractPermissionsContext();
    if (!permCtx || !permCtx.options.length) {
      if (existing) existing.remove();
      return;
    }

    var sig = (permCtx.locked ? 'L' : 'U') + '|' + (permCtx.zh ? 'zh' : 'en') + '|' +
      permCtx.options.map(function (o) { return o.key + ':' + (o.selected ? 1 : 0) + ':' + (o.disabled ? 1 : 0); }).join(',');

    if (existing && existing.getAttribute('data-kes-perm-sig') === sig) {
      return;
    }
    if (existing) existing.remove();

    var sec = document.createElement('div');
    sec.className = 'kes-perm-section';
    sec.setAttribute('data-kes-root', '1');
    sec.setAttribute('data-kes-perm-sig', sig);
    sec.setAttribute('data-base-ui-swipe-ignore', '');

    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'mouseover', 'mouseout', 'click', 'dblclick'].forEach(function (evName) {
      sec.addEventListener(evName, function (e) { e.stopPropagation(); });
    });

    var head = document.createElement('div');
    head.className = 'kes-perm-head';
    var titleGrp = document.createElement('span');
    titleGrp.className = 'kes-perm-title-grp';
    var ico = document.createElement('span');
    ico.className = 'kes-perm-ico';
    ico.appendChild(createPermSvgIcon('default'));
    var titleTxt = document.createElement('span');
    titleTxt.textContent = permCtx.zh ? '执行权限' : 'Permissions';
    titleGrp.appendChild(ico);
    titleGrp.appendChild(titleTxt);

    var statusEl = document.createElement('span');
    statusEl.className = 'kes-perm-status' + (permCtx.locked ? ' is-locked' : '');
    var activeOpt = permCtx.options.find(function (o) { return o.selected; });
    statusEl.textContent = permCtx.locked
      ? (permCtx.zh ? '运行中锁定' : 'Locked while running')
      : (activeOpt ? activeOpt.label : permCtx.triggerText);
    if (permCtx.locked && permCtx.triggerAria) {
      statusEl.title = permCtx.triggerAria;
    }
    head.appendChild(titleGrp);
    head.appendChild(statusEl);
    sec.appendChild(head);

    var pills = document.createElement('div');
    pills.className = 'kes-perm-pills';
    permCtx.options.forEach(function (opt) {
      var isDis = permCtx.locked || opt.disabled || !opt.onClick;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kes-perm-btn' + (opt.selected ? ' is-active' : '') + (isDis ? ' is-disabled' : '');
      btn.setAttribute('data-testid', 'kes-perm-option-' + opt.key);
      btn.setAttribute('aria-pressed', opt.selected ? 'true' : 'false');
      if (isDis) btn.setAttribute('aria-disabled', 'true');
      btn.title = permCtx.locked && permCtx.triggerAria
        ? (opt.description + (permCtx.zh ? '（智能体运行中不可更改）' : ' (Cannot change while running)'))
        : opt.description;

      var bIco = document.createElement('span');
      bIco.className = 'kes-perm-ico';
      bIco.appendChild(createPermSvgIcon(opt.key));
      var bLbl = document.createElement('span');
      bLbl.className = 'kes-perm-btn-label';
      bLbl.textContent = opt.label;
      btn.appendChild(bIco);
      btn.appendChild(bLbl);

      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (isDis || opt.selected) return;
        try { opt.onClick(); } catch (_) {}
        setTimeout(function () { if (!isDestroyed && panel.isConnected) mountPermissionsIntoPanel(panel); }, 80);
        setTimeout(function () { if (!isDestroyed && panel.isConnected) mountPermissionsIntoPanel(panel); }, 240);
      });
      pills.appendChild(btn);
    });
    sec.appendChild(pills);

    var effortSec = panel.querySelector('.kes-section');
    if (effortSec && effortSec.parentElement === panel) {
      panel.insertBefore(sec, effortSec.nextSibling);
    } else {
      var hiddenUsage = panel.querySelector('[data-kes-hidden-usage="1"]');
      if (hiddenUsage && hiddenUsage.parentElement === panel) {
        panel.insertBefore(sec, hiddenUsage);
      } else {
        panel.appendChild(sec);
      }
    }
  }

  var activeDragCleanup = null;
  function cleanupActiveDrag() {
    if (typeof activeDragCleanup === 'function') {
      var fn = activeDragCleanup;
      activeDragCleanup = null;
      try { fn(); } catch (_) {}
    }
  }

  function mountIntoPanel(panel) {
    if (!panel || !panel.isConnected) return;
    syncMenuStyleActive(true);
    var ctx = extractAntigravityContext(panel);
    var profile = resolveProfile(ctx);
    if (!profile) return;

    panel.classList.add('kes-panel-enhanced');
    bindPanelRowClicks(panel);
    panel.querySelectorAll('[data-kes-brand]').forEach(function (el) { el.removeAttribute('data-kes-brand'); });
    var existing = panel.querySelector('.kes-section');

    if (existing && activeState && activeState.section === existing) {
      activeState.ctx = ctx;
      activeState.syncProfile(profile);
      startLoop();
      return;
    }
    cleanupActiveDrag();
    if (existing) existing.remove();

    var section = document.createElement('div');
    section.className = 'kes-section';
    section.setAttribute('data-kes-root', '1');
    section.setAttribute('data-base-ui-swipe-ignore', '');

    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'mouseover', 'mouseout', 'click', 'dblclick'].forEach(function (evName) {
      section.addEventListener(evName, function (e) { e.stopPropagation(); });
    });

    var row = document.createElement('div');
    row.className = 'kes-row';
    row.setAttribute('data-tier', '0');

    var head = document.createElement('div');
    head.className = 'kes-head';

    var titleGrp = document.createElement('div');
    titleGrp.className = 'kes-title-grp';
    var titleEl = document.createElement('span');
    titleEl.className = 'kes-title';
    var modelEl = document.createElement('span');
    modelEl.className = 'kes-model';
    titleGrp.appendChild(titleEl);
    titleGrp.appendChild(modelEl);

    var valEl = document.createElement('span');
    valEl.className = 'kes-val';
    head.appendChild(titleGrp);
    head.appendChild(valEl);

    var dragEl = document.createElement('div');
    dragEl.className = 'kes-drag';
    dragEl.tabIndex = 0;
    dragEl.setAttribute('role', 'slider');
    dragEl.setAttribute('aria-valuemin', '0');

    function syncLocaleText() {
      var zhNow = isHostUiChinese();
      var titleLabel = zhNow ? '推理等级' : 'Reasoning Effort';
      row.title = zhNow ? '右键打开样式与水墨设置' : 'Right-click for slider & ink settings';
      titleEl.textContent = titleLabel;
      dragEl.setAttribute('aria-label', titleLabel);
    }
    syncLocaleText();

    row.appendChild(head);
    row.appendChild(dragEl);
    section.appendChild(row);

    var insertBeforeEl = null;
    var kids = panel.children;
    for (var i = kids.length - 1; i >= 0; i--) {
      var txt = (kids[i].textContent || '').trim();
      if (/view usage|查看用量|usage/i.test(txt)) {
        insertBeforeEl = kids[i];
        break;
      }
    }
    if (insertBeforeEl) panel.insertBefore(section, insertBeforeEl);
    else panel.appendChild(section);

    var prevEl = section.previousElementSibling;
    var hasPrevDivider = false;
    if (prevEl) {
      var prevCls = String(prevEl.className || '');
      var prevBorder = window.getComputedStyle ? window.getComputedStyle(prevEl).borderBottomWidth : '0px';
      if (prevEl.tagName === 'HR' || prevEl.getAttribute('role') === 'separator' || /border-b|divider|separator/i.test(prevCls) || (prevBorder && prevBorder !== '0px')) {
        hasPrevDivider = true;
      }
    }
    section.classList.toggle('kes-has-divider', !hasPrevDivider);

    var curProfile = profile;
    var targetPos = curProfile.locked ? 0.5 : (curProfile.currentIndex / Math.max(1, curProfile.levels.length - 1));
    var pos = targetPos;
    var vel = 0;
    var dragging = false;
    var lastCommitIdx = curProfile.currentIndex;
    var previewIdx = curProfile.currentIndex;
    var pendingCommitIdx = -1;
    var pendingCommitUntil = 0;
    var lastTierIdx = -1;
    var lastValLabel = '';
    var renderCleanup = null;
    var styleRenderer = null;

    var cesStars = Array.from({ length: 24 }, function () {
      return { x: Math.random(), y: 0.14 + Math.random() * 0.72, r: 0.9 + Math.random() * 1.3, s: 0.35 + Math.random() * 0.55 };
    });
    var mfState = { time: 0, tierSmooth: 0, velSmooth: 0 };

    function buildStyleDom() {
      if (renderCleanup) { renderCleanup(); renderCleanup = null; }
      dragEl.innerHTML = '';
      var sid = settings.style;

      if (sid === 'claude') {
        var trk = document.createElement('div'); trk.className = 'kes-s-cld-track';
        var cvC = document.createElement('canvas'); cvC.style.zIndex = '2';
        var dots = document.createElement('div'); dots.className = 'kes-s-cld-dots';
        for (var di = 0; di < Math.max(2, curProfile.levels.length); di++) dots.appendChild(document.createElement('i'));
        var knC = document.createElement('div'); knC.className = 'kes-s-cld-knob';
        trk.appendChild(cvC); trk.appendChild(dots);
        dragEl.appendChild(trk); dragEl.appendChild(knC);
        var ctxC = cvC.getContext('2d');
        styleRenderer = function (r, v, tier) {
          var pal = getPalette();
          var dimC = syncCanvasDpr(cvC, ctxC, dragEl.clientWidth || 240, 28);
          var w = dimC.w, h = dimC.h;
          var cx = 14 + r * (w - 28);
          knC.style.left = cx + 'px'; knC.style.transform = 'translate(-50%,-50%)';
          ctxC.clearRect(0, 0, w, h);
          ctxC.save(); ctxC.beginPath(); ctxC.rect(0, 0, cx, h); ctxC.clip();
          var wash = ctxC.createLinearGradient(0, 0, Math.max(1, cx), 0);
          wash.addColorStop(0, pal.matrixWashStart);
          wash.addColorStop(1, 'rgba(' + pal.matrixWashRgb + ',' + [0.10, 0.22, 0.36, 0.48][tier] + ')');
          ctxC.fillStyle = wash; ctxC.fillRect(0, 0, cx, h);
          var rows = 5, innerH = h - 4, cell = innerH / rows, sz = Math.max(2, cell - 1.6), cols = Math.ceil(cx / cell);
          var speed = [0.6, 1.8, 3.6, 6.2][tier], density = [0.35, 0.62, 0.90, 1.0][tier], baseM = [0.28, 0.58, 0.92, 1.0][tier];
          for (var col = 0; col < cols; col++) {
            var x = col * cell; if (x >= cx) break;
            var t = Math.max(0, Math.min(1, x / Math.max(1, cx))), fade = Math.pow(t, 0.85);
            var pulse = Math.max(0, Math.sin(t * 7.5 - animTime * speed));
            for (var rw = 0; rw < rows; rw++) {
              var h1 = hash01(col, rw, 17);
              if (h1 > density + fade * 0.25) continue;
              var flick = 0.55 + 0.45 * Math.sin(animTime * (speed * 0.9 + 1.2) + h1 * 14);
              var al = Math.min(1, fade * flick * baseM * (0.55 + 0.45 * hash01(col, rw, 31)));
              if (al < 0.03) continue;
              ctxC.globalAlpha = al;
              ctxC.fillStyle = tier === 3 ? pal.matrixCellTier3 : pal.matrixCell;
              fillRoundRect(ctxC, x + 0.5, 2 + rw * cell + 0.5, sz, sz, 1.0);
              if (tier >= 2) {
                var wa = Math.max(0, Math.min(1, pulse * (0.35 + 0.65 * t))) * (0.55 + 0.45 * hash01(col, rw, 71));
                if (wa > 0.12) {
                  ctxC.globalAlpha = Math.min(1, al * (0.25 + 0.75 * wa));
                  ctxC.fillStyle = tier === 3 ? pal.matrixPulseTier3 : pal.matrixPulse;
                  var ins = sz * 0.14;
                  fillRoundRect(ctxC, x + 0.5 + ins, 2 + rw * cell + 0.5 + ins, sz - ins * 2, sz - ins * 2, 0.7);
                }
              }
            }
          }
          ctxC.globalAlpha = 1; ctxC.restore();
        };
      } else if (sid === 'codex') {
        var trkX = document.createElement('div'); trkX.className = 'kes-s-ces-track';
        var dotsX = document.createElement('div'); dotsX.className = 'kes-s-ces-dots';
        for (var dxi = 0; dxi < Math.max(2, curProfile.levels.length); dxi++) dotsX.appendChild(document.createElement('i'));
        var flX = document.createElement('div'); flX.className = 'kes-s-ces-fill';
        var cvX = document.createElement('canvas');
        var swX = document.createElement('div'); swX.className = 'kes-s-ces-sweep';
        flX.appendChild(cvX); flX.appendChild(swX); trkX.appendChild(dotsX); trkX.appendChild(flX);
        var knX = document.createElement('div'); knX.className = 'kes-s-ces-knob';
        dragEl.appendChild(trkX); dragEl.appendChild(knX);
        var ctxX = cvX.getContext('2d');
        styleRenderer = function (r, v, tier, dt) {
          var pal = getPalette();
          var w = dragEl.clientWidth || 240, fh = flX.clientHeight || 28, cx = 14 + r * (w - 28);
          flX.style.width = Math.min(w, cx + 14) + 'px';
          flX.style.background = pal.codexGrad[tier];
          swX.style.opacity = [0, 0.25, 0.75, 1][tier];
          swX.style.animationDuration = tier === 3 ? '1.35s' : '2.3s';
          knX.style.left = cx + 'px'; knX.style.transform = 'translate(-50%,-50%)';
          cvX.style.width = w + 'px';
          cvX.style.height = fh + 'px';
          var dimX = syncCanvasDpr(cvX, ctxX, w, fh);
          ctxX.clearRect(0, 0, dimX.w, dimX.h);
          if (tier >= 2) {
            var spd = tier === 3 ? 1.55 : 0.75, cnt = tier === 3 ? 24 : 14;
            for (var i = 0; i < cnt; i++) {
              var s = cesStars[i]; s.x -= s.s * spd * dt;
              if (s.x < 0) { s.x = 1; s.y = 0.14 + Math.random() * 0.72; }
              ctxX.globalAlpha = Math.min(1, s.x * 6, (1 - s.x) * 6) * (tier === 3 ? 0.95 : 0.7);
              ctxX.fillStyle = tier === 3 && i % 3 === 0 ? pal.codexStarTint : '#ffffff';
              ctxX.beginPath(); ctxX.arc(s.x * dimX.w, s.y * dimX.h, s.r, 0, 6.283); ctxX.fill();
            }
            ctxX.globalAlpha = 1;
          }
        };
      } else {
        var mfStyleIdx = typeof MF_STYLE_INDEX[sid] === 'number' ? MF_STYLE_INDEX[sid] : 0;
        var trkM = document.createElement('div'); trkM.className = 'kes-s-mf-track';
        var dotsM = document.createElement('div'); dotsM.className = 'kes-s-mf-dots';
        for (var dmi = 0; dmi < Math.max(2, curProfile.levels.length); dmi++) dotsM.appendChild(document.createElement('i'));
        var eng = ensureMfEngine();
        var fallbackCv = null;
        var fallbackCtx = null;
        if (eng && eng.canvas) {
          trkM.appendChild(eng.canvas);
        } else {
          fallbackCv = document.createElement('canvas');
          fallbackCtx = fallbackCv.getContext('2d');
          trkM.appendChild(fallbackCv);
        }
        trkM.appendChild(dotsM);
        dragEl.appendChild(trkM);
        mfState.tierSmooth = Math.max(0, Math.min(1, (lastTierIdx >= 0 ? lastTierIdx : 0) / 3));
        mfState.velSmooth = 0;
        renderCleanup = function () {
          if (mfEngine && mfEngine.canvas && mfEngine.canvas.parentNode === trkM) {
            trkM.removeChild(mfEngine.canvas);
          }
        };
        styleRenderer = function (r, v, tier, dt) {
          var pal = getPalette();
          var mfMap = (pal.mf && pal.mf[sid]) || (pal.mf && pal.mf.slosh) || {
            bg: '#10131b', c1: '#040819', c2: '#061645', c3: '#0f3db2', c4: '#4794ff', c5: '#c7e6ff',
          };
          var pad = STYLE_PAD[sid] || 28;
          var w = dragEl.clientWidth || 260;
          var h = trkM.clientHeight || 28;
          var cx = pad + r * Math.max(1, w - pad * 2);

          var tierTarget = Math.max(0, Math.min(1, tier / 3));
          var smoothStep = Math.min(1, dt * 8.5);
          mfState.tierSmooth += (tierTarget - mfState.tierSmooth) * smoothStep;
          var velClamped = Math.max(-1, Math.min(1, v * 0.24));
          mfState.velSmooth += (velClamped - mfState.velSmooth) * Math.min(1, dt * 11.0);

          var tierSpd = [0.35, 0.85, 1.70, 2.85][tier] || 0.85;
          var dragBoost = 1 + Math.min(1.4, Math.abs(mfState.velSmooth) * 1.15);
          mfState.time += dt * tierSpd * dragBoost;
          if (mfState.time > 10000) mfState.time -= 10000;

          var liveEng = ensureMfEngine();
          if (liveEng && liveEng.gl && liveEng.canvas) {
            if (liveEng.canvas.parentNode !== trkM) trkM.insertBefore(liveEng.canvas, dotsM);
            var dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
            var bw = Math.max(1, Math.round(w * dpr));
            var bh = Math.max(1, Math.round(h * dpr));
            if (liveEng.canvas.width !== bw || liveEng.canvas.height !== bh) {
              liveEng.canvas.width = bw;
              liveEng.canvas.height = bh;
            }
            var gl = liveEng.gl;
            var u = liveEng.uniforms;
            gl.viewport(0, 0, bw, bh);
            gl.useProgram(liveEng.prog);
            gl.uniform2f(u.uRes, bw, bh);
            gl.uniform1f(u.uDpr, dpr);
            gl.uniform1f(u.uTime, mfState.time);
            gl.uniform1f(u.uFront, cx / Math.max(1, w));
            gl.uniform1f(u.uTier, mfState.tierSmooth);
            gl.uniform1f(u.uVel, mfState.velSmooth);
            gl.uniform1f(u.uStyle, mfStyleIdx);
            gl.uniform1f(u.uLight, isLightMode() ? 1.0 : 0.0);
            var bg3 = parseHexRgb01(mfMap.bg);
            var c1 = parseHexRgb01(mfMap.c1);
            var c2 = parseHexRgb01(mfMap.c2);
            var c3 = parseHexRgb01(mfMap.c3);
            var c4 = parseHexRgb01(mfMap.c4);
            var c5 = parseHexRgb01(mfMap.c5);
            gl.uniform3f(u.uBg, bg3[0], bg3[1], bg3[2]);
            gl.uniform3f(u.uC1, c1[0], c1[1], c1[2]);
            gl.uniform3f(u.uC2, c2[0], c2[1], c2[2]);
            gl.uniform3f(u.uC3, c3[0], c3[1], c3[2]);
            gl.uniform3f(u.uC4, c4[0], c4[1], c4[2]);
            gl.uniform3f(u.uC5, c5[0], c5[1], c5[2]);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          } else if (fallbackCv && fallbackCtx) {
            var dimF = syncCanvasDpr(fallbackCv, fallbackCtx, w, h);
            fallbackCtx.fillStyle = mfMap.bg;
            fallbackCtx.fillRect(0, 0, dimF.w, dimF.h);
            var g = fallbackCtx.createLinearGradient(0, 0, Math.max(1, cx + 10), 0);
            g.addColorStop(0, mfMap.c1);
            g.addColorStop(0.55, mfMap.c3);
            g.addColorStop(0.92, mfMap.c4);
            g.addColorStop(1, mfMap.c5);
            fallbackCtx.fillStyle = g;
            fallbackCtx.fillRect(0, 0, Math.min(dimF.w, cx + 4), dimF.h);
          }
        };
      }
    }

    row.addEventListener('contextmenu', function (e) {
      e.preventDefault(); e.stopPropagation();
      openSettingsPanel(panel.getBoundingClientRect(), e, true);
    });

    function triggerTierFeedback(idx, prevIdx) {
      if (idx === curProfile.levels.length - 1 && prevIdx !== idx && settings.shake) {
        row.classList.remove('kes-shake'); void row.offsetWidth; row.classList.add('kes-shake');
      }
      if (prevIdx !== idx) {
        valEl.classList.remove('is-rising'); void valEl.offsetWidth; valEl.classList.add('is-rising');
      }
    }

    function commitIdx(idx, skipFeedback) {
      if (curProfile.locked || !curProfile.levels[idx]) return;
      var item = curProfile.levels[idx];
      if (!skipFeedback) {
        triggerTierFeedback(idx, lastCommitIdx);
      }
      lastCommitIdx = idx;
      previewIdx = idx;
      pendingCommitIdx = idx;
      pendingCommitUntil = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 260;
      if (item.modelOption) {
        var liveCtx = extractAntigravityContext(panel) || (activeState && activeState.ctx);
        if (activeState && liveCtx) activeState.ctx = liveCtx;
        commitOption(liveCtx, item.modelOption, Boolean(curProfile.isOrchestrator), true);
        setTimeout(function () { if (!isDestroyed) updateTriggerTint(); }, 40);
      }
    }

    function ratioFromEv(ev) {
      var rc = dragEl.getBoundingClientRect();
      var pad = STYLE_PAD[settings.style] || 13;
      var span = Math.max(1, rc.width - pad * 2);
      return Math.max(0, Math.min(1, (ev.clientX - rc.left - pad) / span));
    }

    dragEl.addEventListener('mousedown', function (ev) {
      if (ev.button !== 0 || curProfile.locked) return;
      ev.preventDefault();
      ev.stopPropagation();
    });

    dragEl.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 || curProfile.locked) return;
      ev.preventDefault();
      ev.stopPropagation();
      closeSettingsPanel();
      cleanupActiveDrag();

      dragging = true;
      var activePointerId = ev.pointerId;
      try { dragEl.setPointerCapture(activePointerId); } catch (_) {}

      var r = ratioFromEv(ev);
      targetPos = r;
      var initMaxI = Math.max(1, curProfile.levels.length - 1);
      var startIdx = Math.round(r * initMaxI);
      triggerTierFeedback(startIdx, previewIdx);
      previewIdx = startIdx;

      var postAbsorbTimer = 0;
      var postAbsorbAttached = false;
      var pendingAbsorbMouseUp = false;

      function stopShieldEvent(e) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') {
          e.stopImmediatePropagation();
        }
      }

      function removePostDragAbsorber() {
        if (postAbsorbTimer) {
          clearTimeout(postAbsorbTimer);
          postAbsorbTimer = 0;
        }
        if (postAbsorbAttached) {
          postAbsorbAttached = false;
          window.removeEventListener('mouseup', onPostDragMouseUp, true);
          window.removeEventListener('click', onPostDragClick, true);
          window.removeEventListener('pointerdown', onNextPointerDown, true);
        }
        pendingAbsorbMouseUp = false;
      }

      function onPostDragMouseUp(e) {
        if (!pendingAbsorbMouseUp) return;
        pendingAbsorbMouseUp = false;
        stopShieldEvent(e);
      }

      function onPostDragClick(e) {
        stopShieldEvent(e);
        removePostDragAbsorber();
        if (activeDragCleanup === cleanupAll) activeDragCleanup = null;
      }

      function onNextPointerDown() {
        removePostDragAbsorber();
        if (activeDragCleanup === cleanupAll) activeDragCleanup = null;
      }

      function armPostDragAbsorber(needMouseUp) {
        removePostDragAbsorber();
        pendingAbsorbMouseUp = Boolean(needMouseUp);
        postAbsorbAttached = true;
        window.addEventListener('mouseup', onPostDragMouseUp, true);
        window.addEventListener('click', onPostDragClick, true);
        window.addEventListener('pointerdown', onNextPointerDown, true);
        postAbsorbTimer = setTimeout(function () {
          removePostDragAbsorber();
          if (activeDragCleanup === cleanupAll) activeDragCleanup = null;
        }, 180);
      }

      function removeDragListeners() {
        window.removeEventListener('pointermove', onWinPointerMove, true);
        window.removeEventListener('mousemove', onWinMouseMove, true);
        window.removeEventListener('pointerup', onWinPointerUp, true);
        window.removeEventListener('mouseup', onWinMouseUp, true);
        window.removeEventListener('pointercancel', onCancel, true);
        window.removeEventListener('click', onWinDragClick, true);
        window.removeEventListener('contextmenu', onWinDragBlock, true);
        window.removeEventListener('selectstart', onWinDragBlock, true);
        window.removeEventListener('dragstart', onWinDragBlock, true);
        window.removeEventListener('blur', onCancel, false);
        dragEl.removeEventListener('lostpointercapture', onCancel);
        try {
          if (dragEl.hasPointerCapture && dragEl.hasPointerCapture(activePointerId)) {
            dragEl.releasePointerCapture(activePointerId);
          }
        } catch (_) {}
      }

      function cleanupAll() {
        dragging = false;
        removeDragListeners();
        removePostDragAbsorber();
        if (activeDragCleanup === cleanupAll) activeDragCleanup = null;
      }

      function onWinDragBlock(e) {
        if (!dragging) return;
        stopShieldEvent(e);
      }

      function onWinDragClick(e) {
        if (!dragging) return;
        stopShieldEvent(e);
      }

      function onWinPointerMove(e) {
        if (!dragging) return;
        if (e.pointerId !== undefined && e.pointerId !== activePointerId) return;
        stopShieldEvent(e);
        var maxI = Math.max(1, curProfile.levels.length - 1);
        var mr = ratioFromEv(e);
        targetPos = mr;
        var mi = Math.round(mr * maxI);
        if (mi !== previewIdx) {
          triggerTierFeedback(mi, previewIdx);
          previewIdx = mi;
        }
      }

      function onWinMouseMove(e) {
        if (!dragging) return;
        stopShieldEvent(e);
      }

      function finishDrag(e, viaPointerUp) {
        if (!dragging) return;
        stopShieldEvent(e);
        dragging = false;
        var maxI = Math.max(1, curProfile.levels.length - 1);
        var ur = typeof e.clientX === 'number' ? ratioFromEv(e) : targetPos;
        var ui = Math.round(ur * maxI);
        targetPos = ui / maxI;
        previewIdx = ui;
        removeDragListeners();
        armPostDragAbsorber(viaPointerUp);
        if (ui !== lastCommitIdx) {
          commitIdx(ui, true);
        }
      }

      function onWinPointerUp(e) {
        if (e.pointerId !== undefined && e.pointerId !== activePointerId) return;
        finishDrag(e, true);
      }

      function onWinMouseUp(e) {
        finishDrag(e, false);
      }

      function onCancel(e) {
        if (!dragging) return;
        if (e && typeof e.preventDefault === 'function' && e.type !== 'blur' && e.type !== 'lostpointercapture') {
          stopShieldEvent(e);
        }
        dragging = false;
        var maxI = Math.max(1, curProfile.levels.length - 1);
        targetPos = curProfile.locked ? 0.5 : (lastCommitIdx / maxI);
        previewIdx = lastCommitIdx;
        removeDragListeners();
        removePostDragAbsorber();
        if (activeDragCleanup === cleanupAll) activeDragCleanup = null;
      }

      activeDragCleanup = cleanupAll;
      window.addEventListener('pointermove', onWinPointerMove, true);
      window.addEventListener('mousemove', onWinMouseMove, true);
      window.addEventListener('pointerup', onWinPointerUp, true);
      window.addEventListener('mouseup', onWinMouseUp, true);
      window.addEventListener('pointercancel', onCancel, true);
      window.addEventListener('click', onWinDragClick, true);
      window.addEventListener('contextmenu', onWinDragBlock, true);
      window.addEventListener('selectstart', onWinDragBlock, true);
      window.addEventListener('dragstart', onWinDragBlock, true);
      window.addEventListener('blur', onCancel, false);
      dragEl.addEventListener('lostpointercapture', onCancel);
    });

    dragEl.addEventListener('wheel', function (ev) {
      if (curProfile.locked) return;
      ev.preventDefault();
      ev.stopPropagation();
      var maxI = Math.max(1, curProfile.levels.length - 1);
      var curI = Math.round(targetPos * maxI);
      var nextI = Math.max(0, Math.min(maxI, curI + (ev.deltaY > 0 ? -1 : 1)));
      targetPos = nextI / maxI;
      commitIdx(nextI);
    }, { passive: false });

    dragEl.addEventListener('keydown', function (ev) {
      if (curProfile.locked) return;
      var maxI = Math.max(1, curProfile.levels.length - 1);
      var curI = Math.round(targetPos * maxI);
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        ev.stopPropagation();
        var ni = Math.min(maxI, curI + 1); targetPos = ni / maxI; commitIdx(ni);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        ev.stopPropagation();
        var pi = Math.max(0, curI - 1); targetPos = pi / maxI; commitIdx(pi);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        ev.stopPropagation();
        targetPos = 0; commitIdx(0);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        ev.stopPropagation();
        targetPos = 1; commitIdx(maxI);
      }
    });

    function syncProfile(nextProf) {
      var modelChanged = nextProf.baseName !== curProfile.baseName || nextProf.levels.length !== curProfile.levels.length;
      curProfile = nextProf;
      modelEl.textContent = nextProf.baseName || '';
      row.classList.toggle('is-locked', Boolean(nextProf.locked));
      dragEl.setAttribute('aria-valuemax', String(Math.max(0, nextProf.levels.length - 1)));
      dragEl.setAttribute('aria-disabled', nextProf.locked ? 'true' : 'false');
      if (!dragging) {
        var nowTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (!modelChanged && pendingCommitIdx !== -1) {
          if (nextProf.currentIndex === pendingCommitIdx) {
            pendingCommitIdx = -1;
          } else if (nowTs < pendingCommitUntil) {
            return;
          } else {
            pendingCommitIdx = -1;
          }
        } else if (modelChanged) {
          pendingCommitIdx = -1;
        }
        targetPos = nextProf.locked ? 0.5 : (nextProf.currentIndex / Math.max(1, nextProf.levels.length - 1));
        if (modelChanged) {
          pos = targetPos; vel = 0;
          lastCommitIdx = nextProf.currentIndex;
          previewIdx = nextProf.currentIndex;
          buildStyleDom();
        } else {
          lastCommitIdx = nextProf.currentIndex;
          previewIdx = nextProf.currentIndex;
        }
      }
    }

    buildStyleDom();
    syncProfile(profile);

    activeState = {
      section: section,
      ctx: ctx,
      syncProfile: syncProfile,
      syncLocale: syncLocaleText,
      rebuildStyle: buildStyleDom,
      step: function (dt) {
        var k = dragging ? 380 : 210, d = dragging ? 26 : 16;
        vel += ((targetPos - pos) * k - vel * d) * dt;
        pos += vel * dt;
        var r = Math.max(0, Math.min(1, pos));
        var maxI = Math.max(1, curProfile.levels.length - 1);
        var idx = curProfile.locked ? 0 : Math.max(0, Math.min(maxI, Math.round(r * maxI)));
        var lv = curProfile.levels[idx];
        var tier = curProfile.locked ? 0 : effortToTier(lv && lv.effort, r);
        if (tier !== lastTierIdx) {
          lastTierIdx = tier;
          row.setAttribute('data-tier', String(tier));
        }
        var nextLbl = lv ? lv.label : '';
        if (nextLbl !== lastValLabel) {
          lastValLabel = nextLbl;
          valEl.textContent = nextLbl;
          dragEl.setAttribute('aria-valuenow', String(idx));
          dragEl.setAttribute('aria-valuetext', nextLbl);
        }
        if (styleRenderer) styleRenderer(r, vel, tier, dt);
      },
    };
    startLoop();
  }

  var syncScheduled = false;
  var syncTimerId = 0;
  function syncAll() {
    syncScheduled = false;
    if (syncTimerId) {
      clearTimeout(syncTimerId);
      syncTimerId = 0;
    }
    if (isDestroyed) return;
    ensureOnboardingGlitchGuard();
    reclaimLegacyStandalone();
    syncThemeAttributes();
    syncComposerFooterSwap();
    updateTriggerTint();
    var panel = document.querySelector('[data-testid="model-selector-panel"]');
    var hasAnyPopupMenu = Boolean(panel && panel.isConnected);
    syncMenuStyleActive(hasAnyPopupMenu);
    if (panel && panel.isConnected) {
      syncHiddenUsageRow(panel);
      mountIntoPanel(panel);
      mountPermissionsIntoPanel(panel);
    } else if (activeState) {
      cleanupActiveDrag();
      cleanupActiveFocusShield();
      stopLoop();
      activeState = null;
      if (settingsFromPanel) closeSettingsPanel();
    }
  }

  function scheduleSync() {
    if (isDestroyed || syncScheduled) return;
    if (activeState || document.querySelector('[data-testid="model-selector-panel"]')) {
      syncScheduled = true;
      if (syncTimerId) {
        clearTimeout(syncTimerId);
        syncTimerId = 0;
      }
      queueMicrotask(syncAll);
    } else if (!syncTimerId) {
      syncTimerId = setTimeout(syncAll, 80);
    }
  }

  function initInkEngine() {
    var hasCssHighlights = typeof window !== 'undefined' && window.CSS && window.CSS.highlights && typeof window.Highlight === 'function';
    if (!hasCssHighlights) {
      return { syncMode: function () {}, destroy: function () {} };
    }

    var INK_NAMES = ['kes-ink-0', 'kes-ink-1', 'kes-ink-2', 'kes-ink-3', 'kes-ink-4'];
    var INK_DURATION_MS = 340;
    var MAX_ACTIVE_CHUNKS = 160;
    var HISTORY_GUARD_CHARS = 260;
    var SLICE_THRESHOLD = 18;
    var SLICE_SIZE = 12;
    var SLICE_STAGGER_MS = 14;
    var FRAME_INTERVAL_MS = 30;
    var EXCLUDED_ANCESTORS = 'button, input, textarea, [contenteditable="true"], svg, style, script, [data-kes-root="1"]';

    var inkSets = [];
    for (var i = 0; i < INK_NAMES.length; i++) {
      var h = new window.Highlight();
      inkSets.push(h);
    }

    var seenLenMap = new WeakMap();
    var inkChunks = [];
    var inkRafId = 0;
    var lastPaintTime = 0;
    var isDestroyed = false;
    var highlightsAttached = false;

    function attachHighlights() {
      if (highlightsAttached || isDestroyed || settings.inkFade === 'off') return;
      for (var s = 0; s < INK_NAMES.length; s++) {
        window.CSS.highlights.set(INK_NAMES[s], inkSets[s]);
      }
      highlightsAttached = true;
      syncInkStyleActive(true);
    }

    function detachHighlights() {
      clearAllHighlights();
      if (highlightsAttached) {
        for (var s = 0; s < INK_NAMES.length; s++) {
          window.CSS.highlights.delete(INK_NAMES[s]);
        }
        highlightsAttached = false;
      }
      syncInkStyleActive(false);
    }

    function isEligibleTextNode(node) {
      if (!node || node.nodeType !== 3 || !node.isConnected) return false;
      var p = node.parentElement;
      if (!p || !p.closest('[data-testid="agent-response"]')) return false;
      if (p.closest(EXCLUDED_ANCESTORS)) return false;
      return true;
    }

    function seedExistingTextNodes() {
      var containers = document.querySelectorAll('[data-testid="agent-response"]');
      for (var c = 0; c < containers.length; c++) {
        var walker = document.createTreeWalker(containers[c], NodeFilter.SHOW_TEXT);
        var tn;
        while ((tn = walker.nextNode())) {
          if (isEligibleTextNode(tn)) {
            seenLenMap.set(tn, tn.nodeValue ? tn.nodeValue.length : 0);
          }
        }
      }
    }

    function clearAllHighlights() {
      for (var s = 0; s < inkSets.length; s++) {
        inkSets[s].clear();
      }
    }

    function stopInkRaf() {
      if (inkRafId) {
        cancelAnimationFrame(inkRafId);
        inkRafId = 0;
      }
    }

    function paintInk(now) {
      if (isDestroyed || settings.inkFade === 'off') {
        detachHighlights();
        inkChunks.length = 0;
        inkRafId = 0;
        return;
      }

      var nextChunks = [];
      var stagedRanges = [];
      for (var k = 0; k < inkChunks.length; k++) {
        var chunk = inkChunks[k];
        var n = chunk.node;
        if (!n || !n.isConnected) continue;
        var valLen = n.nodeValue ? n.nodeValue.length : 0;
        if (chunk.end > valLen) continue;

        var elapsed = now - chunk.startTime;
        if (elapsed >= INK_DURATION_MS) continue;

        var tier = elapsed <= 0 ? 0 : Math.min(4, Math.floor((elapsed / INK_DURATION_MS) * 5));
        try {
          var range = document.createRange();
          range.setStart(n, chunk.start);
          range.setEnd(n, chunk.end);
          stagedRanges.push({ tier: tier, range: range });
          nextChunks.push(chunk);
        } catch (_) {}
      }

      inkChunks = nextChunks;
      if (stagedRanges.length > 0) {
        clearAllHighlights();
        attachHighlights();
        for (var j = 0; j < stagedRanges.length; j++) {
          inkSets[stagedRanges[j].tier].add(stagedRanges[j].range);
        }
        inkRafId = requestAnimationFrame(onInkRaf);
      } else {
        detachHighlights();
        inkRafId = 0;
      }
    }

    function onInkRaf(ts) {
      inkRafId = 0;
      if (isDestroyed || settings.inkFade === 'off' || inkChunks.length === 0) {
        detachHighlights();
        inkChunks.length = 0;
        return;
      }
      if (ts - lastPaintTime < FRAME_INTERVAL_MS) {
        inkRafId = requestAnimationFrame(onInkRaf);
        return;
      }
      lastPaintTime = ts;
      paintInk(ts);
    }

    function collectCandidateNodes(mutations) {
      var seenSet = new Set();
      var list = [];
      function pushIfNew(tn) {
        if (!seenSet.has(tn) && isEligibleTextNode(tn)) {
          seenSet.add(tn);
          list.push(tn);
        }
      }
      for (var m = 0; m < mutations.length; m++) {
        var mut = mutations[m];
        if (mut.type === 'characterData') {
          pushIfNew(mut.target);
        } else if (mut.type === 'childList' && mut.addedNodes) {
          for (var a = 0; a < mut.addedNodes.length; a++) {
            var node = mut.addedNodes[a];
            if (!node) continue;
            if (node.nodeType === 3) {
              pushIfNew(node);
            } else if (node.nodeType === 1) {
              var hasResp = (node.closest && node.closest('[data-testid="agent-response"]')) ||
                (node.querySelector && node.querySelector('[data-testid="agent-response"]'));
              if (!hasResp) continue;
              var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
              var tn;
              while ((tn = walker.nextNode())) pushIfNew(tn);
            }
          }
        }
      }
      return list;
    }

    var inkObserver = new MutationObserver(function (mutations) {
      if (isDestroyed || settings.inkFade === 'off') return;
      var candidates = collectCandidateNodes(mutations);
      if (candidates.length === 0) return;

      if (isPerfSleeping()) {
        for (var sIdx = 0; sIdx < candidates.length; sIdx++) {
          var sTn = candidates[sIdx];
          seenLenMap.set(sTn, sTn.nodeValue ? sTn.nodeValue.length : 0);
        }
        return;
      }

      var deltas = [];
      var totalNewChars = 0;
      for (var i = 0; i < candidates.length; i++) {
        var tn = candidates[i];
        var nextLen = tn.nodeValue ? tn.nodeValue.length : 0;
        var prevLen = seenLenMap.has(tn) ? seenLenMap.get(tn) : 0;
        if (nextLen <= prevLen) {
          seenLenMap.set(tn, nextLen);
          continue;
        }
        var diff = nextLen - prevLen;
        var addedSlice = tn.nodeValue ? tn.nodeValue.slice(prevLen, nextLen) : '';
        if (!/\S/.test(addedSlice)) {
          seenLenMap.set(tn, nextLen);
          continue;
        }
        totalNewChars += diff;
        deltas.push({ node: tn, prevLen: prevLen, nextLen: nextLen });
      }
      if (deltas.length === 0) return;

      if (totalNewChars > HISTORY_GUARD_CHARS) {
        for (var j = 0; j < deltas.length; j++) {
          seenLenMap.set(deltas[j].node, deltas[j].nextLen);
        }
        return;
      }

      var now = performance.now();
      var addedAny = false;
      var globalSliceIdx = 0;

      for (var d = 0; d < deltas.length; d++) {
        var delta = deltas[d];
        seenLenMap.set(delta.node, delta.nextLen);
        var len = delta.nextLen - delta.prevLen;
        if (len > SLICE_THRESHOLD) {
          for (var off = delta.prevLen; off < delta.nextLen; off += SLICE_SIZE) {
            var end = Math.min(delta.nextLen, off + SLICE_SIZE);
            inkChunks.push({
              node: delta.node,
              start: off,
              end: end,
              startTime: now + globalSliceIdx * SLICE_STAGGER_MS,
            });
            globalSliceIdx++;
            addedAny = true;
          }
        } else {
          inkChunks.push({
            node: delta.node,
            start: delta.prevLen,
            end: delta.nextLen,
            startTime: now,
          });
          addedAny = true;
        }
      }

      if (!addedAny) return;
      if (inkChunks.length > MAX_ACTIVE_CHUNKS) {
        inkChunks.splice(0, inkChunks.length - MAX_ACTIVE_CHUNKS);
      }

      if (!inkRafId) {
        lastPaintTime = now;
        paintInk(now);
      }
    });

    var inkObserving = false;
    function syncInkObserverAttachment() {
      if (isDestroyed) return;
      if (settings.inkFade === 'off') {
        if (inkObserving) {
          inkObserver.disconnect();
          inkObserving = false;
        }
      } else if (!inkObserving && document.body) {
        seedExistingTextNodes();
        inkObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
        inkObserving = true;
      }
    }
    syncInkObserverAttachment();

    return {
      pause: function () {
        if (isDestroyed) return;
        stopInkRaf();
        inkChunks.length = 0;
        detachHighlights();
      },
      syncMode: function () {
        if (isDestroyed) return;
        if (settings.inkFade === 'off') {
          stopInkRaf();
          inkChunks.length = 0;
          detachHighlights();
          syncInkObserverAttachment();
        } else {
          syncInkObserverAttachment();
          seedExistingTextNodes();
          if (document.getElementById(INK_STYLE_ID)) {
            syncInkStyleActive(true);
          }
        }
      },
      destroy: function () {
        isDestroyed = true;
        stopInkRaf();
        inkObserver.disconnect();
        inkChunks.length = 0;
        detachHighlights();
      },
    };
  }

  ensureStyleTag();
  ensureOnboardingGlitchGuard();
  syncInkAttribute();
  syncThemeAttributes();
  syncAll();
  var inkEngine = initInkEngine();

  var migrationTimer = 0;
  if (needsMigrationEmit) {
    migrationTimer = setTimeout(function () {
      migrationTimer = 0;
      emitEffortConfigChange(settings);
    }, 700);
  }

  function applyExternalConfig(patch) {
    if (!patch || typeof patch !== 'object') return;
    var styleChanged = false;
    var posChanged = false;
    if (typeof patch.style === 'string') {
      var nextStyle = normalizeStyleVal(patch.style);
      if (nextStyle !== settings.style) {
        settings.style = nextStyle;
        styleChanged = true;
      }
    }
    if (typeof patch.shake === 'boolean') settings.shake = patch.shake;
    if (typeof patch.tintTrigger === 'boolean') settings.tintTrigger = patch.tintTrigger;
    if (typeof patch.inkFade === 'string') settings.inkFade = normalizeInkFadeVal(patch.inkFade);
    if (typeof patch.modelSelectorPosition === 'string') {
      var nextPos = normalizeModelSelectorPosVal(patch.modelSelectorPosition);
      if (nextPos !== settings.modelSelectorPosition) {
        settings.modelSelectorPosition = nextPos;
        posChanged = true;
      }
    }
    saveSettings(settings);
    syncInkAttribute();
    updateTriggerTint();
    if (posChanged) {
      syncAll();
      try { window.dispatchEvent(new Event('resize')); } catch (_) {}
    }
    if (styleChanged && activeState && activeState.rebuildStyle) activeState.rebuildStyle();
    if (inkEngine && inkEngine.syncMode) inkEngine.syncMode();
    if (settingsPanelEl && settingsPanelRender) settingsPanelRender();
  }

  var themeObserver = new MutationObserver(function (records) {
    if (Array.isArray(records) && records.length > 0) {
      var onlyBodyStyle = true;
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (!(r && r.type === 'attributes' && r.target === document.body && r.attributeName === 'style')) {
          onlyBodyStyle = false;
          break;
        }
      }
      if (onlyBodyStyle) return;
    }
    syncThemeAttributes();
  });
  if (document.documentElement) {
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['lang', 'class', 'style', 'data-kuromi-theme-preset'],
    });
  }
  if (document.body) {
    themeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class', 'style', 'data-kuromi-theme-preset'],
    });
  }
  window.addEventListener('kurogravity:theme-change', syncThemeAttributes);

  function syncPerfActivityState() {
    if (isPerfSleeping()) {
      stopLoop();
      if (inkEngine && inkEngine.pause) inkEngine.pause();
    } else if (activeState && activeState.section && activeState.section.isConnected) {
      startLoop();
    }
  }
  function onVisibilityChange() {
    syncPerfActivityState();
  }
  function onPerfWindowBlur() {
    if (perfMode === 'off') return;
    if (blurTimerId) clearTimeout(blurTimerId);
    blurTimerId = setTimeout(function () {
      blurTimerId = 0;
      isBlurSettled = true;
      syncPerfActivityState();
    }, 1200);
  }
  function onPerfWindowFocus() {
    if (blurTimerId) {
      clearTimeout(blurTimerId);
      blurTimerId = 0;
    }
    isBlurSettled = false;
    syncPerfActivityState();
  }
  function onEffortPerfModeChange(ev) {
    var nextMode = ev && ev.detail && ev.detail.performanceMode ? ev.detail.performanceMode : window.__KUROMI_PERFORMANCE_MODE__;
    if (!VALID_PERF_MODES[nextMode]) return;
    perfMode = nextMode;
    if (perfMode === 'off') {
      if (blurTimerId) {
        clearTimeout(blurTimerId);
        blurTimerId = 0;
      }
      isBlurSettled = false;
    } else if (typeof document !== 'undefined' && typeof document.hasFocus === 'function' && !document.hasFocus()) {
      isBlurSettled = true;
    }
    syncPerfActivityState();
  }
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('blur', onPerfWindowBlur);
  window.addEventListener('focus', onPerfWindowFocus);
  window.addEventListener('kurogravity:performance-mode-change', onEffortPerfModeChange);
  syncPerfActivityState();

  var observer = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var t = mutations[i].target;
      if (t && t.closest && t.closest('[data-kes-root="1"]')) continue;
      if (t && t.nodeType === 1 && t.closest && t.closest('[data-testid="agent-response"]')) continue;
      scheduleSync();
      return;
    }
  });
  if (document.body) observer.observe(document.body, { childList: true, subtree: true });

  window[GLOBAL_KEY] = {
    version: VERSION,
    getSettings: function () { return Object.assign({}, settings); },
    applyConfig: applyExternalConfig,
    isModelIconNode: isModelIconNode,
    findOrchestratorPickerEffortSpan: findOrchestratorPickerEffortSpan,
    resolvePlannerObj: resolvePlannerObj,
    createOnboardingGlitchGuardHandler: createOnboardingGlitchGuardHandler,
    ensureOnboardingGlitchGuard: ensureOnboardingGlitchGuard,
    openSettings: function () {
      var panel = document.querySelector('[data-testid="model-selector-panel"]');
      openSettingsPanel(panel ? panel.getBoundingClientRect() : null, null, false);
    },
    destroy: function () {
      isDestroyed = true;
      disableOnboardingGlitchGuard();
      cleanupActiveDrag();
      cleanupActiveFocusShield();
      stopLoop();
      if (syncTimerId) {
        clearTimeout(syncTimerId);
        syncTimerId = 0;
      }
      if (blurTimerId) {
        clearTimeout(blurTimerId);
        blurTimerId = 0;
      }
      if (migrationTimer) {
        clearTimeout(migrationTimer);
        migrationTimer = 0;
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onPerfWindowBlur);
      window.removeEventListener('focus', onPerfWindowFocus);
      window.removeEventListener('kurogravity:performance-mode-change', onEffortPerfModeChange);
      window.removeEventListener('kurogravity:theme-change', syncThemeAttributes);
      themeObserver.disconnect();
      closeSettingsPanel();
      observer.disconnect();
      for (var bi = 0; bi < boundPanelHandlers.length; bi++) {
        try {
          boundPanelHandlers[bi].panel.removeEventListener('click', boundPanelHandlers[bi].handler, true);
        } catch (_) {}
      }
      boundPanelHandlers.length = 0;
      if (inkEngine && inkEngine.destroy) inkEngine.destroy();
      destroyMfEngine();
      if (document.documentElement) {
        document.documentElement.removeAttribute('data-kes-ink');
        document.documentElement.removeAttribute('data-kes-theme');
        document.documentElement.removeAttribute('data-kes-scheme');
      }
      document.querySelectorAll('.kes-section').forEach(function (el) { el.remove(); });
      document.querySelectorAll('.kes-perm-section').forEach(function (el) { el.remove(); });
      clearComposerFooterSwap();
      document.querySelectorAll('.kes-panel-enhanced').forEach(function (el) {
        el.classList.remove('kes-panel-enhanced');
        delete el.dataset.kesBound;
      });
      document.querySelectorAll('[data-kes-tinted], [data-kes-tint-val]').forEach(function (el) {
        el.style.color = '';
        delete el.dataset.kesTinted;
        delete el.dataset.kesTintVal;
      });
      document.querySelectorAll('[data-kes-brand]').forEach(function (el) { el.removeAttribute('data-kes-brand'); });
      document.querySelectorAll('[data-kes-hidden-usage]').forEach(function (el) { el.removeAttribute('data-kes-hidden-usage'); });
      document.querySelectorAll('[data-kes-part="orch-picker-effort"]').forEach(function (el) { el.removeAttribute('data-kes-part'); });
      var st = document.getElementById(STYLE_ID);
      if (st) st.remove();
      var mst = document.getElementById(MENU_STYLE_ID);
      if (mst) mst.remove();
      var ist = document.getElementById(INK_STYLE_ID);
      if (ist) ist.remove();
      activeState = null;
      delete window[GLOBAL_KEY];
    },
  };
})();
