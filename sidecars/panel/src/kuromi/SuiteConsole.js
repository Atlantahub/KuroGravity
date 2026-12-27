import { App } from '../App.js';
import {
  createSuiteRangeControl,
  normalizeCanvasBackdropClient,
  normalizeEffortSliderInkFadeClient,
  normalizeEffortSliderStyleClient,
  normalizePerformanceModeClient,
  normalizeRunningEffectClient,
  normalizeRunningEffectIntensityClient,
  normalizeRunningEffectRangeClient,
  normalizeThemePresetClient,
} from '../components/settings/BridgeStatusNotice.js';
import { createBackdropPreviewCard } from './BackdropPreviewCard.js';
import { CustomSelect } from '../components/ui/CustomSelect.js';
import { ToggleSwitch } from '../components/ui/ToggleSwitch.js';
import { defineComponent } from '../core/component.js';
import { h, patchAttr, patchClasses, patchText } from '../core/domPatch.js';
import { i18nStore, setI18nLanguage, t } from '../i18n/index.js';
import { createSvgIcon } from '../icons/SvgIcon.js';
import {
  DEFAULT_CLIENT_COMPOSER_QUOTA_BAR_STYLE,
  fetchSuiteStatus,
  normalizeClientComposerQuotaBarStyle,
  postSuiteAction,
  saveSettingsPatch,
  telemetryStore,
  triggerCloudSync,
  triggerPluginUpdate,
} from '../store/telemetryStore.js';
import { uiStore } from '../store/uiStore.js';
import { AccountManagerSection } from '../views/settings/AccountManagerSection.js';
import { SettingsOtherTab } from '../views/settings/SettingsOtherTab.js';
import { SettingsStructureTab } from '../views/settings/SettingsStructureTab.js';
import {
  CURRENCY_META,
  DISPLAY_CURRENCIES,
  normalizeDisplayCurrency,
  normalizePluginUpdateMode,
  normalizeTokenUnitMode,
} from '../../shared/settings-normalization.mjs';

function getKsDisplayCurrencyOptions() {
  return [
    { value: 'auto', label: t('settings.gen.currencyAuto') },
    ...DISPLAY_CURRENCIES.filter((code) => code !== 'auto' && CURRENCY_META[code]).map((code) => {
      const m = CURRENCY_META[code];
      return { value: code, label: `${m.code} (${m.symbol})` };
    }),
  ];
}

function getKsTokenUnitOptions() {
  return [
    { value: 'compact', label: t('settings.gen.tokenUnitCompact') },
    { value: 'cjk', label: t('settings.gen.tokenUnitCjk') },
    { value: 'auto', label: t('settings.gen.tokenUnitAuto') },
  ];
}
function formatKsSyncTime(tsMs, updatedAt) {
  if (Number(tsMs) > 0) {
    const d = new Date(Number(tsMs));
    const pad = (n) => String(n).padStart(2, '0');
    return t('settings.gen.syncAt', {
      time: `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
    });
  }
  if (updatedAt) {
    return t('settings.gen.pubAt', { date: String(updatedAt).slice(0, 10) });
  }
  return t('settings.gen.defaultPricing');
}

function createKsAppearanceSvgIcon(kind, size = 15) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.85');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const append = (tag, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    svg.appendChild(node);
  };
  if (kind === 'monitor') {
    append('rect', { x: '2', y: '3', width: '20', height: '14', rx: '2' });
    append('path', { d: 'M8 21h8M12 17v4' });
  } else if (kind === 'sun') {
    append('circle', { cx: '12', cy: '12', r: '4' });
    append('path', { d: 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41' });
  } else if (kind === 'moon') {
    append('path', { d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' });
  } else if (kind === 'chevron-down') {
    append('path', { d: 'm6 9 6 6 6-6' });
  }
  return svg;
}

const NATIVE_APPEARANCE_HANDLES = {
  themeModeProvider: null,
  settingsStore: null,
  storageService: null,
  i18nController: null,
};

function resolveValidHostI18nRef(candidate) {
  if (
    candidate &&
    typeof candidate === 'object' &&
    typeof candidate.setEnabled === 'function' &&
    typeof candidate.setLocale === 'function' &&
    candidate.isDisposed !== true
  ) {
    return candidate;
  }
  return null;
}

function scanNativeAppearanceHandles() {
  const handles = NATIVE_APPEARANCE_HANDLES;
  if (handles.i18nController && !resolveValidHostI18nRef(handles.i18nController)) {
    handles.i18nController = null;
  }
  if (!handles.i18nController && typeof window !== 'undefined') {
    const cached = resolveValidHostI18nRef(window.__KUROMI_HOST_I18N_REF__);
    if (cached) handles.i18nController = cached;
  }
  if (
    handles.themeModeProvider &&
    handles.settingsStore &&
    handles.storageService &&
    handles.i18nController
  ) {
    return handles;
  }
  try {
    const rootEl = document.getElementById('root') || document.body?.firstElementChild;
    const fiberKey = rootEl
      ? Object.keys(rootEl).find(
          (k) => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$')
        )
      : null;
    if (!fiberKey) return handles;
    const visited = new Set();
    const queue = [rootEl[fiberKey]];
    let steps = 0;
    while (queue.length && steps < 15000) {
      steps++;
      const node = queue.shift();
      if (!node || visited.has(node)) continue;
      visited.add(node);
      const mp = node.memoizedProps;
      if (!handles.i18nController && mp && typeof mp === 'object') {
        const directI18n = resolveValidHostI18nRef(mp.i18n);
        if (directI18n) {
          handles.i18nController = directI18n;
          if (typeof window !== 'undefined') {
            window.__KUROMI_HOST_I18N_REF__ = directI18n;
          }
        }
      }
      const val = mp?.value;
      if (val && typeof val === 'object') {
        if (
          !handles.settingsStore &&
          typeof val.getState === 'function' &&
          typeof val.onDidChange === 'function'
        ) {
          try {
            const st = val.getState();
            if (st && typeof st.getPrefValue === 'function' && typeof st.setPrefValue === 'function') {
              handles.settingsStore = val;
            }
          } catch {}
        }
        if (
          !handles.themeModeProvider &&
          val.themeModeProvider &&
          typeof val.themeModeProvider.pushUpdate === 'function'
        ) {
          handles.themeModeProvider = val.themeModeProvider;
        }
        if (
          !handles.storageService &&
          val.core?.storageService &&
          typeof val.core.storageService.store === 'function'
        ) {
          handles.storageService = val.core.storageService;
        }
      }
      if (
        handles.themeModeProvider &&
        handles.settingsStore &&
        handles.storageService &&
        handles.i18nController
      ) {
        break;
      }
      if (node.child) queue.push(node.child);
      if (node.sibling) queue.push(node.sibling);
    }
  } catch {}
  return handles;
}

const PSEUDO_HOST_LOCALES = new Set(['en-xa', 'ar-xb']);
const PRIORITY_HOST_LOCALES = ['zh-CN', 'en', 'zh-TW', 'ja', 'ko'];
const FRIENDLY_LOCALE_LABELS = Object.freeze({
  'zh-cn': '简体中文',
  'zh-tw': '繁體中文（台灣）',
  en: 'English',
});

function formatNativeLocaleDisplayName(code) {
  const tag = String(code || '').trim();
  if (!tag) return '';
  const friendly = FRIENDLY_LOCALE_LABELS[tag.toLowerCase()];
  if (friendly) return friendly;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const dn = new Intl.DisplayNames([tag], { type: 'language' });
      const raw = dn.of(tag);
      if (raw) {
        const cp = raw.codePointAt(0);
        if (cp !== undefined) {
          const first = String.fromCodePoint(cp);
          const upper = first.toLocaleUpperCase(tag);
          return upper !== first ? upper + raw.slice(first.length) : raw;
        }
        return raw;
      }
    }
  } catch {}
  return tag;
}

function buildNativeLanguageOptions(supportedLocales = []) {
  const cleanList = [];
  const seen = new Set();
  for (const raw of Array.isArray(supportedLocales) ? supportedLocales : []) {
    const tag = String(raw || '').trim();
    const low = tag.toLowerCase();
    if (!tag || seen.has(low) || PSEUDO_HOST_LOCALES.has(low)) continue;
    seen.add(low);
    cleanList.push(tag);
  }
  const rankMap = new Map(PRIORITY_HOST_LOCALES.map((k, idx) => [k.toLowerCase(), idx]));
  cleanList.sort((a, b) => {
    const ra = rankMap.has(a.toLowerCase()) ? rankMap.get(a.toLowerCase()) : 999;
    const rb = rankMap.has(b.toLowerCase()) ? rankMap.get(b.toLowerCase()) : 999;
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b);
  });
  return [
    {
      value: 'auto',
      label: t('settings.suite.nativeLanguageAuto'),
      searchText: 'auto system follow 自动 跟随系统',
    },
    ...cleanList.map((code) => ({
      value: code,
      label: formatNativeLocaleDisplayName(code),
      searchText: `${code} ${formatNativeLocaleDisplayName(code)}`,
    })),
  ];
}

function disposeSubscription(sub) {
  if (!sub) return;
  try {
    if (typeof sub === 'function') sub();
    else if (typeof sub.dispose === 'function') sub.dispose();
  } catch {}
}

function resolveNativeAppearanceBridge() {
  return {
    read() {
      const h = scanNativeAppearanceHandles();
      const tmState = Number(h.themeModeProvider?.getState?.());
      const bodyDark =
        document.body?.classList?.contains('theme-dark') ||
        document.body?.classList?.contains('dark');
      const themeMode = [1, 2, 3].includes(tmState) ? tmState : bodyDark ? 3 : 2;
      const st = h.settingsStore?.getState?.();
      const contrastRaw = Number(st?.getPrefValue?.('contrast'));
      const contrast = contrastRaw === 2 ? 2 : 1;
      const ssFont = h.storageService?.get?.('jetski.typeface');
      const domFont = document.body?.getAttribute?.('data-agy-font');
      const typeface = ['google-sans', 'inter', 'system'].includes(ssFont)
        ? ssFont
        : ['google-sans', 'inter', 'system'].includes(domFont)
          ? domFont
          : 'google-sans';
      const fontSizeRaw = Number(st?.getPrefValue?.('fontSize'));
      const fontSize = [12, 14, 16].includes(fontSizeRaw) ? fontSizeRaw : 14;
      const verboseConversationSteps = Boolean(st?.getPrefValue?.('verboseConversationSteps'));
      const convWidthRaw = Number(st?.getPrefValue?.('conversationWidth'));
      const conversationWidth = [1, 2, 3, 4].includes(convWidthRaw) ? convWidthRaw : 1;
      const srPref = st?.getPrefValue?.('screenReaderMode');
      const screenReaderMode =
        typeof srPref === 'boolean'
          ? srPref
          : h.storageService?.get?.('screenReaderMode') === 'true';
      const i18nCtrl = resolveValidHostI18nRef(h.i18nController);
      const supportedLocales = Array.isArray(i18nCtrl?.supportedLocales)
        ? i18nCtrl.supportedLocales
        : [];
      const rawPref = i18nCtrl?.preference;
      const i18nPreference =
        typeof rawPref === 'string' && rawPref.trim() ? rawPref.trim() : 'auto';
      return {
        themeMode,
        contrast,
        typeface,
        fontSize,
        verboseConversationSteps,
        conversationWidth,
        screenReaderMode,
        i18nAvailable: Boolean(i18nCtrl && supportedLocales.length > 1),
        i18nPreference,
        i18nLocale: String(i18nCtrl?.locale || document.documentElement?.lang || 'en'),
        supportedLocales,
      };
    },
    async setLanguage(pref) {
      const h = scanNativeAppearanceHandles();
      const i18nCtrl = resolveValidHostI18nRef(h.i18nController);
      if (!i18nCtrl) return false;
      if (i18nCtrl.enabled !== true) {
        await i18nCtrl.setEnabled(true);
      }
      const nextPref = String(pref || '').trim();
      return Boolean(await i18nCtrl.setLocale(!nextPref || nextPref === 'auto' ? 'auto' : nextPref));
    },
    setThemeMode(mode) {
      const h = scanNativeAppearanceHandles();
      const val = [1, 2, 3].includes(Number(mode)) ? Number(mode) : 3;
      h.themeModeProvider?.pushUpdate?.(val);
    },
    async setContrast(val) {
      const h = scanNativeAppearanceHandles();
      const st = h.settingsStore?.getState?.();
      if (st?.setPrefValue) {
        await st.setPrefValue('contrast', Number(val) === 2 ? 2 : 1);
      }
    },
    setTypeface(val) {
      const h = scanNativeAppearanceHandles();
      const clean = ['google-sans', 'inter', 'system'].includes(val) ? val : 'google-sans';
      h.storageService?.store?.('jetski.typeface', clean);
    },
    async setFontSize(val) {
      const h = scanNativeAppearanceHandles();
      const st = h.settingsStore?.getState?.();
      const clean = [12, 14, 16].includes(Number(val)) ? Number(val) : 14;
      if (st?.setPrefValue) {
        await st.setPrefValue('fontSize', clean);
      }
    },
    async setVerboseConversationSteps(val) {
      const h = scanNativeAppearanceHandles();
      const st = h.settingsStore?.getState?.();
      if (st?.setPrefValue) {
        await st.setPrefValue('verboseConversationSteps', Boolean(val));
      }
    },
    async setConversationWidth(val) {
      const h = scanNativeAppearanceHandles();
      const st = h.settingsStore?.getState?.();
      const clean = [1, 2, 3, 4].includes(Number(val)) ? Number(val) : 1;
      if (st?.setPrefValue) {
        await st.setPrefValue('conversationWidth', clean);
      }
    },
    async setScreenReaderMode(val) {
      const h = scanNativeAppearanceHandles();
      const st = h.settingsStore?.getState?.();
      const next = Boolean(val);
      if (st?.setPrefValue) {
        await st.setPrefValue('screenReaderMode', next);
      } else {
        h.storageService?.store?.('screenReaderMode', String(next));
      }
    },
    subscribe(onChange) {
      const h = scanNativeAppearanceHandles();
      const subs = [];
      if (typeof h.themeModeProvider?.onDidChange === 'function') {
        subs.push(h.themeModeProvider.onDidChange(() => onChange?.()));
      }
      if (typeof h.settingsStore?.onDidChange === 'function') {
        subs.push(h.settingsStore.onDidChange(() => onChange?.()));
      }
      if (typeof h.storageService?.onDidChange === 'function') {
        subs.push(
          h.storageService.onDidChange((changes) => {
            if (
              !changes ||
              'jetski.typeface' in changes ||
              'jetski.contrast' in changes ||
              'jetski.fontSize' in changes ||
              'screenReaderMode' in changes ||
              'agy.locale' in changes
            ) {
              onChange?.();
            }
          })
        );
      }
      if (typeof h.i18nController?.subscribe === 'function') {
        subs.push(h.i18nController.subscribe(() => onChange?.()));
      }
      return () => {
        for (const s of subs) disposeSubscription(s);
      };
    },
  };
}

function createToggleSwitch({ checked = false, ariaLabel = '', onToggle }) {
  let current = Boolean(checked);
  const thumbEl = h('span', { className: 'ks-switch-thumb' });
  const btn = h(
    'button',
    {
      type: 'button',
      role: 'switch',
      className: 'ks-switch',
      'aria-checked': current ? 'true' : 'false',
      'aria-label': ariaLabel,
      onClick: () => {
        if (btn.disabled) return;
        const next = !current;
        setChecked(next);
        onToggle?.(next);
      },
    },
    [thumbEl]
  );

  function setChecked(val) {
    current = Boolean(val);
    patchAttr(btn, 'aria-checked', current ? 'true' : 'false');
  }

  return {
    el: btn,
    setChecked,
    setDisabled: (d) => patchAttr(btn, 'disabled', Boolean(d)),
    setAriaLabel: (label) => patchAttr(btn, 'aria-label', label || ''),
  };
}

function createSettingRow({ title, desc = '', controlEl, extraEl = null }) {
  const titleEl = h('div', { className: 'ks-row-title', text: title });
  const infoChildren = [titleEl];
  let descEl = null;
  if (desc) {
    descEl = h('div', { className: 'ks-row-desc', text: desc });
    infoChildren.push(descEl);
  }
  const ctrlChildren = extraEl ? [extraEl, controlEl] : [controlEl];
  const rowEl = h('div', { className: 'ks-row' }, [
    h('div', { className: 'ks-row-info' }, infoChildren),
    h('div', { className: 'ks-row-ctrl' }, ctrlChildren),
  ]);

  return {
    el: rowEl,
    setTitle: (text) => patchText(titleEl, text),
    setDesc: (text) => {
      if (descEl) patchText(descEl, text);
    },
  };
}

function normalizeModelSelectorPositionClient(val) {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return clean === 'left' ? 'left' : 'right';
}

const KuromiSuiteGeneralView = defineComponent({
  name: 'KuromiSuiteGeneralView',
  setup({ props, onCleanup }) {
    let latestCloudStatus = null;
    let latestSuiteStatus = null;
    let suiteLoadedOnce = false;
    let bridgeUnsub = null;
    const bridge = resolveNativeAppearanceBridge();

    function notifyFeedback(text, ms = 2200) {
      props?.onFeedback?.(text, ms);
    }

    let draftThemeEnabled =
      typeof window !== 'undefined' ? window.__KUROMI_THEME_ENABLED__ !== false : true;
    let draftThemePreset = normalizeThemePresetClient(
      typeof window !== 'undefined' ? window.__KUROMI_THEME_PRESET__ : 'kuromi'
    );
    let draftCanvasBackdrop = normalizeCanvasBackdropClient(
      typeof window !== 'undefined' ? window.__KUROMI_CANVAS_BACKDROP__ : 'silk'
    );
    let draftRunningEffect = normalizeRunningEffectClient(
      typeof window !== 'undefined' ? window.__KUROMI_RUNNING_EFFECT__ : 'webgl-flame'
    );
    let draftRunningEffectIntensity = normalizeRunningEffectIntensityClient(
      typeof window !== 'undefined' ? window.__KUROMI_RUNNING_EFFECT_INTENSITY__ : 1.0
    );
    let draftRunningEffectRange = normalizeRunningEffectRangeClient(
      typeof window !== 'undefined' ? window.__KUROMI_RUNNING_EFFECT_RANGE__ : 220
    );
    let draftInnerFlameEnabled =
      typeof window !== 'undefined' ? window.__KUROMI_INNER_FLAME_ENABLED__ !== false : true;
    let draftIdleDitherBeamEnabled =
      typeof window !== 'undefined' ? window.__KUROMI_IDLE_DITHER_BEAM_ENABLED__ === true : false;
    let draftComposerSnowEnabled =
      typeof window !== 'undefined' ? window.__KUROMI_COMPOSER_SNOW_ENABLED__ === true : false;
    const initEffortCfg =
      typeof window !== 'undefined' && window.__KUROMI_EFFORT_CONFIG__ && typeof window.__KUROMI_EFFORT_CONFIG__ === 'object'
        ? window.__KUROMI_EFFORT_CONFIG__
        : {};
    let draftEffortEnabled =
      typeof window !== 'undefined' ? window.__KUROMI_EFFORT_ENABLED__ !== false : true;
    let draftEffortStyle = normalizeEffortSliderStyleClient(initEffortCfg.style);
    let draftEffortShake = initEffortCfg.shake !== false;
    let draftEffortTintTrigger = initEffortCfg.tintTrigger !== false;
    let draftEffortInkFade = normalizeEffortSliderInkFadeClient(initEffortCfg.inkFade);
    let draftModelSelectorPos = normalizeModelSelectorPositionClient(initEffortCfg.modelSelectorPosition);
    let draftPerformanceMode = normalizePerformanceModeClient(
      typeof window !== 'undefined' ? window.__KUROMI_PERFORMANCE_MODE__ : 'eco'
    );
    let draftForceTurboEnabled =
      typeof window !== 'undefined' ? window.__KUROMI_FORCE_TURBO_ENABLED__ === true : false;
    let draftWorkbenchEnabled =
      typeof window !== 'undefined' ? window.__KUROMI_WORKBENCH_ENABLED__ !== false : true;
    let draftComposerQuotaBarStyle = normalizeClientComposerQuotaBarStyle(
      telemetryStore.getState().telemetry?.settings?.composerQuotaBarStyle ??
        DEFAULT_CLIENT_COMPOSER_QUOTA_BAR_STYLE
    );

    async function submitSuiteConfigPatch(patch, onRollback) {
      notifyFeedback(t('settings.saving'), 0);
      try {
        const res = await postSuiteAction({ action: 'setConfig', ...patch });
        applySuiteStatus(res);
        const msg =
          patch.themeEnabled !== undefined ||
          patch.themePreset !== undefined ||
          patch.canvasBackdrop !== undefined ||
          patch.runningEffect !== undefined ||
          patch.runningEffectIntensity !== undefined ||
          patch.runningEffectRange !== undefined ||
          patch.innerFlameEnabled !== undefined ||
          patch.idleDitherBeamEnabled !== undefined ||
          patch.composerSnowEnabled !== undefined ||
          patch.performanceMode !== undefined ||
          patch.effortSliderEnabled !== undefined ||
          patch.effortSliderStyle !== undefined ||
          patch.effortSliderShake !== undefined ||
          patch.effortSliderTintTrigger !== undefined ||
          patch.effortSliderInkFade !== undefined ||
          patch.modelSelectorPosition !== undefined ||
          patch.forceTurboEnabled !== undefined ||
          patch.workbenchEnabled !== undefined
            ? t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 })
            : t('settings.saved');
        notifyFeedback(msg, 2000);
      } catch (err) {
        onRollback?.();
        notifyFeedback(err?.message || t('settings.saveFailed'), 2800);
      }
    }

    const themeSwitch = createToggleSwitch({
      checked: draftThemeEnabled,
      ariaLabel: t('settings.suite.themeLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftThemeEnabled = next;
        if (typeof window !== 'undefined') {
          window.__KUROMI_THEME_ENABLED__ = next;
          window.dispatchEvent(new CustomEvent('kurogravity:theme-change'));
        }
        syncAppearanceVisibility();
        syncBackdropPreview();
        void submitSuiteConfigPatch({ themeEnabled: next }, () => {
          draftThemeEnabled = prev;
          if (typeof window !== 'undefined') {
            window.__KUROMI_THEME_ENABLED__ = prev;
            window.dispatchEvent(new CustomEvent('kurogravity:theme-change'));
          }
          themeSwitch.setChecked(prev);
          syncAppearanceVisibility();
          syncBackdropPreview();
        });
      },
    });

    const getRunningEffectOptions = () => [
      { value: 'webgl-flame', label: t('settings.suite.effectWebglFlame') },
      { value: 'embers', label: t('settings.suite.effectEmbers') },
      { value: 'apple-glow', label: t('settings.suite.effectAppleGlow') },
      { value: 'voice-glow', label: t('settings.suite.effectVoiceGlow') },
      { value: 'frosted-rays', label: t('settings.suite.effectFrostedRays') },
      { value: 'off', label: t('settings.suite.effectOff') },
    ];
    const runningEffectSelect = CustomSelect({
      className: 'ks-custom-select',
      ariaLabel: t('settings.suite.runningEffectLabel'),
      modelValue: draftRunningEffect,
      options: getRunningEffectOptions(),
      onUpdateModelValue: (val) => {
        const next = normalizeRunningEffectClient(val);
        if (next === draftRunningEffect) return;
        const prev = draftRunningEffect;
        draftRunningEffect = next;
        runningEffectSelect.setProps({ modelValue: next });
        syncAppearanceVisibility();
        syncBackdropPreview({ focus: next === 'off' ? undefined : 'running' });
        void submitSuiteConfigPatch({ runningEffect: next }, () => {
          draftRunningEffect = prev;
          runningEffectSelect.setProps({ modelValue: prev });
          syncAppearanceVisibility();
          syncBackdropPreview();
        });
      },
    });

    const intensitySliderCtrl = createSuiteRangeControl({
      min: 0.3,
      max: 1.6,
      step: 0.05,
      value: draftRunningEffectIntensity,
      ariaLabel: t('settings.suite.runningEffectIntensityLabel'),
      formatValue: (v) => v.toFixed(2),
      onInput: (nextVal) => {
        draftRunningEffectIntensity = nextVal;
        syncBackdropPreview({ focus: 'running' });
      },
      onCommit: (nextVal) => {
        const prev = latestSuiteStatus?.config?.runningEffectIntensity ?? 1.0;
        draftRunningEffectIntensity = nextVal;
        syncBackdropPreview({ focus: 'running' });
        void submitSuiteConfigPatch({ runningEffectIntensity: nextVal }, () => {
          draftRunningEffectIntensity = normalizeRunningEffectIntensityClient(prev);
          intensitySliderCtrl.setValue(draftRunningEffectIntensity);
          syncBackdropPreview();
        });
      },
    });

    const rangeSliderCtrl = createSuiteRangeControl({
      min: 140,
      max: 360,
      step: 5,
      value: draftRunningEffectRange,
      ariaLabel: t('settings.suite.runningEffectRangeLabel'),
      formatValue: (v) => `${Math.round(v)}px`,
      onInput: (nextVal) => {
        draftRunningEffectRange = nextVal;
        syncBackdropPreview({ focus: 'running' });
      },
      onCommit: (nextVal) => {
        const prev = latestSuiteStatus?.config?.runningEffectRange ?? 220;
        draftRunningEffectRange = nextVal;
        syncBackdropPreview({ focus: 'running' });
        void submitSuiteConfigPatch({ runningEffectRange: nextVal }, () => {
          draftRunningEffectRange = normalizeRunningEffectRangeClient(prev);
          rangeSliderCtrl.setValue(draftRunningEffectRange);
          syncBackdropPreview();
        });
      },
    });

    const innerFlameSwitch = createToggleSwitch({
      checked: draftInnerFlameEnabled,
      ariaLabel: t('settings.suite.innerFlameLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftInnerFlameEnabled = next;
        syncBackdropPreview({ focus: next ? 'running' : undefined });
        void submitSuiteConfigPatch({ innerFlameEnabled: next }, () => {
          draftInnerFlameEnabled = prev;
          innerFlameSwitch.setChecked(prev);
          syncBackdropPreview();
        });
      },
    });

    const idleDitherBeamSwitch = createToggleSwitch({
      checked: draftIdleDitherBeamEnabled,
      ariaLabel: t('settings.suite.idleDitherBeamLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftIdleDitherBeamEnabled = next;
        syncBackdropPreview({ focus: next ? 'idle' : undefined });
        void submitSuiteConfigPatch({ idleDitherBeamEnabled: next }, () => {
          draftIdleDitherBeamEnabled = prev;
          idleDitherBeamSwitch.setChecked(prev);
          syncBackdropPreview();
        });
      },
    });

    const composerSnowSwitch = createToggleSwitch({
      checked: draftComposerSnowEnabled,
      ariaLabel: t('settings.suite.composerSnowLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftComposerSnowEnabled = next;
        syncBackdropPreview();
        void submitSuiteConfigPatch({ composerSnowEnabled: next }, () => {
          draftComposerSnowEnabled = prev;
          composerSnowSwitch.setChecked(prev);
          syncBackdropPreview();
        });
      },
    });

    const perfModeDefs = [
      { value: 'off', labelKey: 'settings.suite.perfOff' },
      { value: 'balanced', labelKey: 'settings.suite.perfBalanced' },
      { value: 'eco', labelKey: 'settings.suite.perfEco' },
    ];
    const perfModeButtons = new Map();
    const perfModeSegEl = h('div', {
      className: 'ks-seg',
      role: 'group',
      'aria-label': t('settings.suite.performanceModeLabel'),
    });

    function renderPerfModeButtons() {
      for (const [val, entry] of perfModeButtons.entries()) {
        const active = val === draftPerformanceMode;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
      }
    }

    for (const def of perfModeDefs) {
      const btn = h('button', {
        type: 'button',
        className: 'ks-seg-btn',
        'aria-pressed': 'false',
        text: t(def.labelKey),
        onClick: () => {
          if (draftPerformanceMode === def.value) return;
          const prev = draftPerformanceMode;
          draftPerformanceMode = def.value;
          if (typeof window !== 'undefined') {
            window.__KUROMI_PERFORMANCE_MODE__ = def.value;
            window.dispatchEvent(
              new CustomEvent('kurogravity:performance-mode-change', {
                detail: { performanceMode: def.value },
              })
            );
          }
          renderPerfModeButtons();
          syncBackdropPreview();
          void submitSuiteConfigPatch({ performanceMode: def.value }, () => {
            draftPerformanceMode = prev;
            if (typeof window !== 'undefined') {
              window.__KUROMI_PERFORMANCE_MODE__ = prev;
              window.dispatchEvent(
                new CustomEvent('kurogravity:performance-mode-change', {
                  detail: { performanceMode: prev },
                })
              );
            }
            renderPerfModeButtons();
            syncBackdropPreview();
          });
        },
      });
      perfModeButtons.set(def.value, { btn, def });
      perfModeSegEl.appendChild(btn);
    }
    renderPerfModeButtons();

    const rowTheme = createSettingRow({
      title: t('settings.suite.themeLabel'),
      desc: t('settings.suite.themeDesc'),
      controlEl: themeSwitch.el,
    });
    const rowRunningEffect = createSettingRow({
      title: t('settings.suite.runningEffectLabel'),
      desc: t('settings.suite.runningEffectDesc'),
      controlEl: runningEffectSelect.el,
    });
    const rowRunningEffectIntensity = createSettingRow({
      title: t('settings.suite.runningEffectIntensityLabel'),
      desc: t('settings.suite.runningEffectIntensityDesc'),
      controlEl: intensitySliderCtrl.el,
    });
    const rowRunningEffectRange = createSettingRow({
      title: t('settings.suite.runningEffectRangeLabel'),
      desc: t('settings.suite.runningEffectRangeDesc'),
      controlEl: rangeSliderCtrl.el,
    });
    const rowInnerFlame = createSettingRow({
      title: t('settings.suite.innerFlameLabel'),
      desc: t('settings.suite.innerFlameDesc'),
      controlEl: innerFlameSwitch.el,
    });
    const rowIdleDitherBeam = createSettingRow({
      title: t('settings.suite.idleDitherBeamLabel'),
      desc: t('settings.suite.idleDitherBeamDesc'),
      controlEl: idleDitherBeamSwitch.el,
    });
    const rowComposerSnow = createSettingRow({
      title: t('settings.suite.composerSnowLabel'),
      desc: t('settings.suite.composerSnowDesc'),
      controlEl: composerSnowSwitch.el,
    });
    const rowPerformanceMode = createSettingRow({
      title: t('settings.suite.performanceModeLabel'),
      desc: t('settings.suite.performanceModeDesc'),
      controlEl: perfModeSegEl,
    });

    const secSuiteTitle = h('h3', { className: 'ks-section-title', text: t('settings.suite.secSuite') });
    const suiteSection = h('section', { className: 'ks-section' }, [
      secSuiteTitle,
      h('div', { className: 'ks-group' }, [
        rowTheme.el,
        rowRunningEffect.el,
        rowRunningEffectIntensity.el,
        rowRunningEffectRange.el,
        rowInnerFlame.el,
        rowIdleDitherBeam.el,
        rowComposerSnow.el,
        rowPerformanceMode.el,
      ]),
    ]);

    // --- Section 2: Antigravity 全局外观（主题 / 对比度 / 字体 / 字号） ---
    const nativeState = bridge.read();
    let draftThemeMode = nativeState.themeMode;
    let draftContrast = nativeState.contrast;
    let draftTypeface = nativeState.typeface || 'google-sans';
    let draftFontSize = Number(nativeState.fontSize) || 14;
    let draftVerboseSteps = Boolean(nativeState.verboseConversationSteps);
    let draftConversationWidth = nativeState.conversationWidth || 1;
    let draftScreenReaderMode = Boolean(nativeState.screenReaderMode);
    let draftNativeLanguage = nativeState.i18nPreference || 'auto';
    let cachedSupportedLocales = nativeState.supportedLocales || [];

    const nativeLanguageSelect = CustomSelect({
      className: 'ks-custom-select',
      ariaLabel: t('settings.suite.nativeLanguageLabel'),
      searchable: true,
      modelValue: draftNativeLanguage,
      options: buildNativeLanguageOptions(cachedSupportedLocales),
      onUpdateModelValue: async (val) => {
        const nextVal = String(val || 'auto').trim() || 'auto';
        if (nextVal === draftNativeLanguage) return;
        const prev = draftNativeLanguage;
        draftNativeLanguage = nextVal;
        nativeLanguageSelect.setProps({ modelValue: nextVal });
        notifyFeedback(t('settings.saving'), 0);
        try {
          const ok = await bridge.setLanguage(nextVal);
          if (ok) {
            setI18nLanguage('auto', nextVal === 'auto' ? '' : nextVal);
            notifyFeedback(t('settings.saved'), 1800);
            props?.onHostAppearanceChange?.();
          } else {
            draftNativeLanguage = prev;
            syncNativeAppearance();
            notifyFeedback(t('settings.saveFailed'), 2400);
          }
        } catch (err) {
          draftNativeLanguage = prev;
          syncNativeAppearance();
          notifyFeedback(err?.message || t('settings.saveFailed'), 2400);
        }
      },
    });

    const themeModeDefs = [
      { value: 1, icon: 'monitor', labelKey: 'settings.suite.themeSystem' },
      { value: 2, icon: 'sun', labelKey: 'settings.suite.themeLight' },
      { value: 3, icon: 'moon', labelKey: 'settings.suite.themeDark' },
    ];
    const themeModeButtons = new Map();
    const themeSegEl = h('div', {
      className: 'ks-seg',
      role: 'group',
      'aria-label': t('settings.suite.nativeThemeLabel'),
    });
    for (const def of themeModeDefs) {
      const lbl = t(def.labelKey);
      const btn = h(
        'button',
        {
          type: 'button',
          className: 'ks-seg-btn is-icon',
          title: lbl,
          'aria-label': lbl,
          'aria-pressed': 'false',
          onClick: () => {
            draftThemeMode = def.value;
            renderThemeModeButtons();
            syncBackdropPreview();
            bridge.setThemeMode(def.value);
            setTimeout(() => {
              syncBackdropPreview();
              props?.onHostAppearanceChange?.();
            }, 60);
          },
        },
        [createKsAppearanceSvgIcon(def.icon, 15)]
      );
      themeModeButtons.set(def.value, { btn, def });
      themeSegEl.appendChild(btn);
    }

    function renderThemeModeButtons() {
      for (const [val, entry] of themeModeButtons.entries()) {
        const active = val === draftThemeMode;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
      }
    }

    const contrastDefs = [
      { value: 1, labelKey: 'settings.suite.contrastDefault' },
      { value: 2, labelKey: 'settings.suite.contrastStrong' },
    ];
    const contrastButtons = new Map();
    const contrastSegEl = h('div', {
      className: 'ks-seg',
      role: 'group',
      'aria-label': t('settings.suite.contrastLabel'),
    });
    for (const def of contrastDefs) {
      const btn = h('button', {
        type: 'button',
        className: 'ks-seg-btn',
        'aria-pressed': 'false',
        text: t(def.labelKey),
        onClick: async () => {
          const prev = draftContrast;
          draftContrast = def.value;
          renderContrastButtons();
          syncBackdropPreview();
          try {
            await bridge.setContrast(def.value);
            props?.onHostAppearanceChange?.();
          } catch (err) {
            draftContrast = prev;
            renderContrastButtons();
            syncBackdropPreview();
            notifyFeedback(err?.message || t('settings.saveFailed'), 2400);
          }
        },
      });
      contrastButtons.set(def.value, { btn, def });
      contrastSegEl.appendChild(btn);
    }

    function renderContrastButtons() {
      for (const [val, entry] of contrastButtons.entries()) {
        const active = val === draftContrast;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
      }
    }

    const themePresetDefs = [
      { value: 'kuromi', labelKey: 'settings.suite.presetKuromi', disabled: false },
      { value: 'claude', labelKey: 'settings.suite.presetClaude', disabled: false },
      {
        value: 'super-antigravity',
        labelKey: 'settings.suite.presetSuperAgy',
        disabled: true,
        tooltipKey: 'settings.suite.presetComingSoon',
      },
    ];
    const themePresetButtons = new Map();
    const themePresetSegEl = h('div', {
      className: 'ks-seg ks-preset-seg',
      role: 'group',
      'aria-label': t('settings.suite.themePresetLabel'),
    });

    function renderThemePresetButtons() {
      for (const [val, entry] of themePresetButtons.entries()) {
        if (entry.def.disabled) {
          patchClasses(entry.btn, { 'is-active': false, 'is-disabled': true });
          patchAttr(entry.btn, 'aria-pressed', 'false');
          continue;
        }
        const active = val === draftThemePreset;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
      }
    }

    for (const def of themePresetDefs) {
      const btn = h('button', {
        type: 'button',
        className: `ks-seg-btn${def.disabled ? ' is-disabled' : ''}`,
        'aria-pressed': 'false',
        disabled: def.disabled,
        title: def.tooltipKey ? t(def.tooltipKey) : undefined,
        text: t(def.labelKey),
        onClick: () => {
          if (def.disabled || draftThemePreset === def.value) return;
          const prev = draftThemePreset;
          draftThemePreset = def.value;
          if (typeof window !== 'undefined') {
            window.__KUROMI_THEME_PRESET__ = def.value;
            window.dispatchEvent(new CustomEvent('kurogravity:theme-change'));
          }
          renderThemePresetButtons();
          syncBackdropPreview();
          props?.onHostAppearanceChange?.();
          void submitSuiteConfigPatch({ themePreset: def.value }, () => {
            draftThemePreset = prev;
            if (typeof window !== 'undefined') {
              window.__KUROMI_THEME_PRESET__ = prev;
              window.dispatchEvent(new CustomEvent('kurogravity:theme-change'));
            }
            renderThemePresetButtons();
            syncBackdropPreview();
            props?.onHostAppearanceChange?.();
          });
        },
      });
      themePresetButtons.set(def.value, { btn, def });
      themePresetSegEl.appendChild(btn);
    }
    renderThemePresetButtons();

    const fontOptions = [
      { value: 'google-sans', label: 'Google Sans' },
      { value: 'inter', label: 'Inter' },
      { value: 'system', label: 'System UI' },
    ];
    const fontSelect = CustomSelect({
      className: 'ks-custom-select',
      ariaLabel: t('settings.suite.fontFamilyLabel'),
      modelValue: draftTypeface,
      options: fontOptions,
      onUpdateModelValue: (val) => {
        const cleanVal = String(val || 'google-sans');
        draftTypeface = cleanVal;
        fontSelect.setProps({ modelValue: cleanVal });
        syncBackdropPreview();
        bridge.setTypeface(cleanVal);
        setTimeout(() => props?.onHostAppearanceChange?.(), 50);
      },
    });

    const fontSizeOptions = [
      { value: '12', label: '12px' },
      { value: '14', label: '14px' },
      { value: '16', label: '16px' },
    ];
    const fontSizeSelect = CustomSelect({
      className: 'ks-custom-select',
      ariaLabel: t('settings.suite.fontSizeLabel'),
      modelValue: String(draftFontSize),
      options: fontSizeOptions,
      onUpdateModelValue: async (val) => {
        const nextSize = Number(val) || 14;
        draftFontSize = nextSize;
        fontSizeSelect.setProps({ modelValue: String(nextSize) });
        syncBackdropPreview();
        try {
          await bridge.setFontSize(nextSize);
          props?.onHostAppearanceChange?.();
        } catch (err) {
          syncNativeAppearance();
          notifyFeedback(err?.message || t('settings.saveFailed'), 2400);
        }
      },
    });

    const rowNativeLanguage = createSettingRow({
      title: t('settings.suite.nativeLanguageLabel'),
      desc: t('settings.suite.nativeLanguageDesc'),
      controlEl: nativeLanguageSelect.el,
    });
    patchAttr(rowNativeLanguage.el, 'hidden', !nativeState.i18nAvailable);

    const getCanvasBackdropOptions = () => [
      { value: 'silk', label: t('settings.suite.backdropSilk') },
      { value: 'aurora', label: t('settings.suite.backdropAurora') },
      { value: 'prism', label: t('settings.suite.backdropPrism') },
      { value: 'topo', label: t('settings.suite.backdropTopo') },
      { value: 'off', label: t('settings.suite.backdropOff') },
    ];
    const canvasBackdropSelect = CustomSelect({
      className: 'ks-custom-select',
      ariaLabel: t('settings.suite.canvasBackdropLabel'),
      modelValue: draftCanvasBackdrop,
      options: getCanvasBackdropOptions(),
      onUpdateModelValue: (val) => {
        const next = normalizeCanvasBackdropClient(val);
        if (next === draftCanvasBackdrop) return;
        const prev = draftCanvasBackdrop;
        draftCanvasBackdrop = next;
        if (typeof window !== 'undefined') {
          window.__KUROMI_CANVAS_BACKDROP__ = next;
        }
        canvasBackdropSelect.setProps({ modelValue: next });
        syncBackdropPreview();
        void submitSuiteConfigPatch({ canvasBackdrop: next }, () => {
          draftCanvasBackdrop = prev;
          if (typeof window !== 'undefined') {
            window.__KUROMI_CANVAS_BACKDROP__ = prev;
          }
          canvasBackdropSelect.setProps({ modelValue: prev });
          syncBackdropPreview();
        });
      },
    });

    function resolvePreviewIsDark() {
      if (draftThemeMode === 2) return false;
      if (draftThemeMode === 3) return true;
      if (typeof document !== 'undefined') {
        if (document.body?.classList?.contains('theme-dark') || document.body?.classList?.contains('dark')) {
          return true;
        }
        if (document.body?.classList?.contains('theme-light')) {
          return false;
        }
      }
      return true;
    }

    function buildPreviewSnapshot() {
      return {
        themeEnabled: draftThemeEnabled,
        preset: draftThemePreset,
        isDark: resolvePreviewIsDark(),
        backdropStyle: draftCanvasBackdrop,
        runningEffect: draftRunningEffect,
        runningEffectIntensity: draftRunningEffectIntensity,
        runningEffectRange: draftRunningEffectRange,
        innerFlameEnabled: draftInnerFlameEnabled,
        idleDitherBeamEnabled: draftIdleDitherBeamEnabled,
        composerSnowEnabled: draftComposerSnowEnabled,
        performanceMode: draftPerformanceMode,
        contrast: draftContrast,
        typeface: draftTypeface,
        fontSize: draftFontSize,
        workbenchEnabled: draftWorkbenchEnabled,
        forceTurboEnabled: draftForceTurboEnabled,
        verboseConversationSteps: draftVerboseSteps,
        conversationWidth: draftConversationWidth,
        screenReaderMode: draftScreenReaderMode,
        effortSliderEnabled: draftEffortEnabled,
        modelSelectorPosition: draftModelSelectorPos,
        effortSliderStyle: draftEffortStyle,
        effortSliderInkFade: draftEffortInkFade,
        effortSliderShake: draftEffortShake,
        effortSliderTintTrigger: draftEffortTintTrigger,
        composerQuotaBarStyle: draftComposerQuotaBarStyle,
      };
    }

    const backdropPreviewCard = createBackdropPreviewCard(buildPreviewSnapshot());

    function syncBackdropPreview(opts) {
      backdropPreviewCard.update(buildPreviewSnapshot(), opts);
    }

    const rowThemePreset = createSettingRow({
      title: t('settings.suite.themePresetLabel'),
      controlEl: themePresetSegEl,
    });
    const rowNativeTheme = createSettingRow({
      title: t('settings.suite.nativeThemeLabel'),
      controlEl: themeSegEl,
    });
    const rowCanvasBackdrop = createSettingRow({
      title: t('settings.suite.canvasBackdropLabel'),
      desc: t('settings.suite.canvasBackdropDesc'),
      controlEl: canvasBackdropSelect.el,
    });
    const rowContrast = createSettingRow({
      title: t('settings.suite.contrastLabel'),
      controlEl: contrastSegEl,
    });
    const rowFontFamily = createSettingRow({
      title: t('settings.suite.fontFamilyLabel'),
      controlEl: fontSelect.el,
    });
    const rowFontSize = createSettingRow({
      title: t('settings.suite.fontSizeLabel'),
      controlEl: fontSizeSelect.el,
    });

    const secAppTitle = h('h3', {
      className: 'ks-section-title',
      text: t('settings.suite.secAppearance'),
    });
    const appearanceSection = h(
      'section',
      { className: 'ks-section', hidden: !draftThemeEnabled },
      [
        secAppTitle,
        h('div', { className: 'ks-group' }, [
          rowNativeLanguage.el,
          rowThemePreset.el,
          rowNativeTheme.el,
          rowCanvasBackdrop.el,
          rowContrast.el,
          rowFontFamily.el,
          rowFontSize.el,
        ]),
      ]
    );

    const stepDetailDefs = [
      { value: false, labelKey: 'settings.suite.stepDetailDefault' },
      { value: true, labelKey: 'settings.suite.stepDetailVerbose' },
    ];
    const stepDetailButtons = new Map();
    const stepDetailSegEl = h('div', {
      className: 'ks-seg',
      role: 'group',
      'aria-label': t('settings.suite.stepDetailLabel'),
    });

    function renderStepDetailButtons() {
      for (const [val, entry] of stepDetailButtons.entries()) {
        const active = val === draftVerboseSteps;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
      }
    }

    for (const def of stepDetailDefs) {
      const btn = h('button', {
        type: 'button',
        className: 'ks-seg-btn',
        'aria-pressed': 'false',
        text: t(def.labelKey),
        onClick: async () => {
          const prev = draftVerboseSteps;
          draftVerboseSteps = def.value;
          renderStepDetailButtons();
          syncBackdropPreview({ focus: 'chat' });
          try {
            await bridge.setVerboseConversationSteps(def.value);
            props?.onHostAppearanceChange?.();
          } catch (err) {
            draftVerboseSteps = prev;
            renderStepDetailButtons();
            syncBackdropPreview();
            notifyFeedback(err?.message || t('settings.saveFailed'), 2400);
          }
        },
      });
      stepDetailButtons.set(def.value, { btn, def });
      stepDetailSegEl.appendChild(btn);
    }

    const conversationWidthDefs = [
      { value: 2, labelKey: 'settings.suite.widthCompact' },
      { value: 1, labelKey: 'settings.suite.widthDefault' },
      { value: 3, labelKey: 'settings.suite.widthWide' },
      { value: 4, labelKey: 'settings.suite.widthFull' },
    ];
    const conversationWidthButtons = new Map();
    const conversationWidthSegEl = h('div', {
      className: 'ks-seg',
      role: 'group',
      'aria-label': t('settings.suite.conversationWidthLabel'),
    });

    function renderConversationWidthButtons() {
      for (const [val, entry] of conversationWidthButtons.entries()) {
        const active = val === draftConversationWidth;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
      }
    }

    for (const def of conversationWidthDefs) {
      const btn = h('button', {
        type: 'button',
        className: 'ks-seg-btn',
        'aria-pressed': 'false',
        text: t(def.labelKey),
        onClick: async () => {
          const prev = draftConversationWidth;
          draftConversationWidth = def.value;
          renderConversationWidthButtons();
          syncBackdropPreview({ focus: 'chat' });
          try {
            await bridge.setConversationWidth(def.value);
            props?.onHostAppearanceChange?.();
          } catch (err) {
            draftConversationWidth = prev;
            renderConversationWidthButtons();
            syncBackdropPreview();
            notifyFeedback(err?.message || t('settings.saveFailed'), 2400);
          }
        },
      });
      conversationWidthButtons.set(def.value, { btn, def });
      conversationWidthSegEl.appendChild(btn);
    }

    const screenReaderSwitch = createToggleSwitch({
      checked: draftScreenReaderMode,
      ariaLabel: t('settings.suite.screenReaderLabel'),
      onToggle: async (next) => {
        const prev = !next;
        draftScreenReaderMode = next;
        syncBackdropPreview();
        try {
          await bridge.setScreenReaderMode(next);
          props?.onHostAppearanceChange?.();
        } catch (err) {
          draftScreenReaderMode = prev;
          screenReaderSwitch.setChecked(prev);
          syncBackdropPreview();
          notifyFeedback(err?.message || t('settings.saveFailed'), 2400);
        }
      },
    });

    const forceTurboSwitch = createToggleSwitch({
      checked: draftForceTurboEnabled,
      ariaLabel: t('settings.suite.forceTurboLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftForceTurboEnabled = next;
        if (typeof window !== 'undefined') {
          window.__KUROMI_FORCE_TURBO_ENABLED__ = next;
        }
        syncBackdropPreview();
        void submitSuiteConfigPatch({ forceTurboEnabled: next }, () => {
          draftForceTurboEnabled = prev;
          if (typeof window !== 'undefined') {
            window.__KUROMI_FORCE_TURBO_ENABLED__ = prev;
          }
          forceTurboSwitch.setChecked(prev);
          syncBackdropPreview();
        });
      },
    });

    const rowForceTurbo = createSettingRow({
      title: t('settings.suite.forceTurboLabel'),
      desc: t('settings.suite.forceTurboDesc'),
      controlEl: forceTurboSwitch.el,
    });
    const workbenchSwitch = createToggleSwitch({
      checked: draftWorkbenchEnabled,
      ariaLabel: t('settings.suite.workbenchLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftWorkbenchEnabled = next;
        if (typeof window !== 'undefined') {
          window.__KUROMI_WORKBENCH_ENABLED__ = next;
        }
        syncBackdropPreview();
        void submitSuiteConfigPatch({ workbenchEnabled: next }, () => {
          draftWorkbenchEnabled = prev;
          if (typeof window !== 'undefined') {
            window.__KUROMI_WORKBENCH_ENABLED__ = prev;
          }
          workbenchSwitch.setChecked(prev);
          syncBackdropPreview();
        });
      },
    });
    const rowWorkbench = createSettingRow({
      title: t('settings.suite.workbenchLabel'),
      desc: t('settings.suite.workbenchDesc'),
      controlEl: workbenchSwitch.el,
    });
    const rowStepDetail = createSettingRow({
      title: t('settings.suite.stepDetailLabel'),
      desc: t('settings.suite.stepDetailDesc'),
      controlEl: stepDetailSegEl,
    });
    const rowConversationWidth = createSettingRow({
      title: t('settings.suite.conversationWidthLabel'),
      desc: t('settings.suite.conversationWidthDesc'),
      controlEl: conversationWidthSegEl,
    });
    const rowScreenReader = createSettingRow({
      title: t('settings.suite.screenReaderLabel'),
      desc: t('settings.suite.screenReaderDesc'),
      controlEl: screenReaderSwitch.el,
    });

    const secConversationTitle = h('h3', {
      className: 'ks-section-title',
      text: t('settings.suite.secConversation'),
    });
    const conversationSection = h('section', { className: 'ks-section' }, [
      secConversationTitle,
      h('div', { className: 'ks-group' }, [
        rowWorkbench.el,
        rowForceTurbo.el,
        rowStepDetail.el,
        rowConversationWidth.el,
        rowScreenReader.el,
      ]),
    ]);

    const effortEnabledSwitch = createToggleSwitch({
      checked: draftEffortEnabled,
      ariaLabel: t('settings.suite.effortEnabledLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftEffortEnabled = next;
        syncAppearanceVisibility();
        syncBackdropPreview({ focus: next ? 'effort' : undefined });
        void submitSuiteConfigPatch({ effortSliderEnabled: next }, () => {
          draftEffortEnabled = prev;
          effortEnabledSwitch.setChecked(prev);
          syncAppearanceVisibility();
          syncBackdropPreview();
        });
      },
    });

    const getEffortStyleOptions = () => [
      { value: 'claude', label: t('settings.suite.effortStyleClaude') },
      { value: 'codex', label: t('settings.suite.effortStyleCodex') },
      { value: 'slosh', label: t('settings.suite.effortStyleSlosh') },
      { value: 'smoke', label: t('settings.suite.effortStyleSmoke') },
      { value: 'bands', label: t('settings.suite.effortStyleBands') },
      { value: 'grain', label: t('settings.suite.effortStyleGrain') },
      { value: 'liquid', label: t('settings.suite.effortStyleLiquid') },
    ];
    const effortStyleSelect = CustomSelect({
      className: 'ks-custom-select',
      ariaLabel: t('settings.suite.effortStyleLabel'),
      modelValue: draftEffortStyle,
      options: getEffortStyleOptions(),
      onUpdateModelValue: (val) => {
        const next = normalizeEffortSliderStyleClient(val);
        if (next === draftEffortStyle) return;
        const prev = draftEffortStyle;
        draftEffortStyle = next;
        effortStyleSelect.setProps({ modelValue: next });
        syncBackdropPreview({ focus: 'effort' });
        void submitSuiteConfigPatch({ effortSliderStyle: next }, () => {
          draftEffortStyle = prev;
          effortStyleSelect.setProps({ modelValue: prev });
          syncBackdropPreview();
        });
      },
    });

    const effortInkModeDefs = [
      { value: 'ink', labelKey: 'settings.suite.effortInkPure' },
      { value: 'theme', labelKey: 'settings.suite.effortInkTheme' },
      { value: 'off', labelKey: 'settings.suite.effortInkOff' },
    ];
    const effortInkButtons = new Map();
    const effortInkSegEl = h('div', {
      className: 'ks-seg',
      role: 'group',
      'aria-label': t('settings.suite.effortInkFadeLabel'),
    });

    function renderEffortInkButtons() {
      for (const [val, entry] of effortInkButtons.entries()) {
        const active = val === draftEffortInkFade;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
      }
    }

    for (const def of effortInkModeDefs) {
      const btn = h('button', {
        type: 'button',
        className: 'ks-seg-btn',
        'aria-pressed': 'false',
        text: t(def.labelKey),
        onClick: () => {
          if (draftEffortInkFade === def.value) return;
          const prev = draftEffortInkFade;
          draftEffortInkFade = def.value;
          renderEffortInkButtons();
          syncBackdropPreview({ focus: def.value === 'off' ? undefined : 'running' });
          void submitSuiteConfigPatch({ effortSliderInkFade: def.value }, () => {
            draftEffortInkFade = prev;
            renderEffortInkButtons();
            syncBackdropPreview();
          });
        },
      });
      effortInkButtons.set(def.value, { btn, def });
      effortInkSegEl.appendChild(btn);
    }
    renderEffortInkButtons();

    const effortShakeSwitch = createToggleSwitch({
      checked: draftEffortShake,
      ariaLabel: t('settings.suite.effortShakeLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftEffortShake = next;
        syncBackdropPreview({ focus: 'effort', shakeDemo: next });
        void submitSuiteConfigPatch({ effortSliderShake: next }, () => {
          draftEffortShake = prev;
          effortShakeSwitch.setChecked(prev);
          syncBackdropPreview();
        });
      },
    });

    const effortTintSwitch = createToggleSwitch({
      checked: draftEffortTintTrigger,
      ariaLabel: t('settings.suite.effortTintTriggerLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftEffortTintTrigger = next;
        syncBackdropPreview({ focus: 'effort' });
        void submitSuiteConfigPatch({ effortSliderTintTrigger: next }, () => {
          draftEffortTintTrigger = prev;
          effortTintSwitch.setChecked(prev);
          syncBackdropPreview();
        });
      },
    });

    const rowEffortEnabled = createSettingRow({
      title: t('settings.suite.effortEnabledLabel'),
      desc: t('settings.suite.effortEnabledDesc'),
      controlEl: effortEnabledSwitch.el,
    });
    const rowEffortStyle = createSettingRow({
      title: t('settings.suite.effortStyleLabel'),
      desc: t('settings.suite.effortStyleDesc'),
      controlEl: effortStyleSelect.el,
    });
    const rowEffortInkFade = createSettingRow({
      title: t('settings.suite.effortInkFadeLabel'),
      desc: t('settings.suite.effortInkFadeDesc'),
      controlEl: effortInkSegEl,
    });
    const rowEffortShake = createSettingRow({
      title: t('settings.suite.effortShakeLabel'),
      desc: t('settings.suite.effortShakeDesc'),
      controlEl: effortShakeSwitch.el,
    });
    const rowEffortTint = createSettingRow({
      title: t('settings.suite.effortTintTriggerLabel'),
      desc: t('settings.suite.effortTintTriggerDesc'),
      controlEl: effortTintSwitch.el,
    });

    const modelPosDefs = [
      { value: 'left', labelKey: 'settings.suite.modelPosLeft' },
      { value: 'right', labelKey: 'settings.suite.modelPosRight' },
    ];
    const modelPosButtons = new Map();
    const modelPosSegEl = h('div', {
      className: 'ks-seg',
      role: 'group',
      'aria-label': t('settings.suite.modelPosLabel'),
    });

    function renderModelPosButtons() {
      for (const [val, entry] of modelPosButtons.entries()) {
        const active = val === draftModelSelectorPos;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
      }
    }

    for (const def of modelPosDefs) {
      const btn = h('button', {
        type: 'button',
        className: 'ks-seg-btn',
        'aria-pressed': 'false',
        text: t(def.labelKey),
        onClick: () => {
          if (draftModelSelectorPos === def.value) return;
          const prev = draftModelSelectorPos;
          draftModelSelectorPos = def.value;
          renderModelPosButtons();
          syncBackdropPreview({ focus: 'effort' });
          void submitSuiteConfigPatch({ modelSelectorPosition: def.value }, () => {
            draftModelSelectorPos = prev;
            renderModelPosButtons();
            syncBackdropPreview();
          });
        },
      });
      modelPosButtons.set(def.value, { btn, def });
      modelPosSegEl.appendChild(btn);
    }
    renderModelPosButtons();

    const rowModelSelectorPos = createSettingRow({
      title: t('settings.suite.modelPosLabel'),
      desc: t('settings.suite.modelPosDesc'),
      controlEl: modelPosSegEl,
    });

    const secEffortTitle = h('h3', {
      className: 'ks-section-title',
      text: t('settings.suite.secEffort'),
    });
    const effortSection = h('section', { className: 'ks-section' }, [
      secEffortTitle,
      h('div', { className: 'ks-group' }, [
        rowEffortEnabled.el,
        rowModelSelectorPos.el,
        rowEffortStyle.el,
        rowEffortInkFade.el,
        rowEffortShake.el,
        rowEffortTint.el,
      ]),
    ]);

    const composerQuotaStyleDefs = [
      { value: 'transparent', labelKey: 'settings.suite.composerQuotaTransparent' },
      { value: 'tab', labelKey: 'settings.suite.composerQuotaTab' },
      { value: 'off', labelKey: 'settings.suite.composerQuotaOff' },
    ];
    const composerQuotaButtons = new Map();
    const composerQuotaSegEl = h('div', {
      className: 'ks-seg',
      role: 'group',
      'aria-label': t('settings.suite.composerQuotaLabel'),
    });

    function renderComposerQuotaButtons() {
      for (const [val, entry] of composerQuotaButtons.entries()) {
        const active = val === draftComposerQuotaBarStyle;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
      }
    }

    for (const def of composerQuotaStyleDefs) {
      const btn = h('button', {
        type: 'button',
        className: 'ks-seg-btn',
        'aria-pressed': 'false',
        text: t(def.labelKey),
        onClick: async () => {
          if (draftComposerQuotaBarStyle === def.value) return;
          const prev = draftComposerQuotaBarStyle;
          draftComposerQuotaBarStyle = def.value;
          renderComposerQuotaButtons();
          syncBackdropPreview({ focus: 'chat' });
          notifyFeedback(t('settings.saving'), 0);
          try {
            await saveSettingsPatch({ composerQuotaBarStyle: def.value });
            notifyFeedback(t('settings.saved'), 2000);
          } catch (err) {
            draftComposerQuotaBarStyle = prev;
            renderComposerQuotaButtons();
            syncBackdropPreview();
            notifyFeedback(err?.message || t('settings.saveFailed'), 2800);
          }
        },
      });
      composerQuotaButtons.set(def.value, { btn, def });
      composerQuotaSegEl.appendChild(btn);
    }
    renderComposerQuotaButtons();

    const rowComposerQuotaBar = createSettingRow({
      title: t('settings.suite.composerQuotaLabel'),
      desc: t('settings.suite.composerQuotaDesc'),
      controlEl: composerQuotaSegEl,
    });
    const secComposerQuotaTitle = h('h3', {
      className: 'ks-section-title',
      text: t('settings.suite.secComposerQuota'),
    });
    const composerQuotaSection = h('section', { className: 'ks-section' }, [
      secComposerQuotaTitle,
      h('div', { className: 'ks-group' }, [rowComposerQuotaBar.el]),
    ]);

    function syncAppearanceVisibility() {
      const showEffectParams = draftThemeEnabled && draftRunningEffect !== 'off';
      patchAttr(appearanceSection, 'hidden', !draftThemeEnabled);
      patchAttr(rowRunningEffect.el, 'hidden', !draftThemeEnabled);
      patchAttr(rowRunningEffectIntensity.el, 'hidden', !showEffectParams);
      patchAttr(rowRunningEffectRange.el, 'hidden', !showEffectParams);
      patchAttr(rowInnerFlame.el, 'hidden', !draftThemeEnabled);
      patchAttr(rowIdleDitherBeam.el, 'hidden', !draftThemeEnabled);
      patchAttr(rowComposerSnow.el, 'hidden', !draftThemeEnabled);
      patchAttr(rowModelSelectorPos.el, 'hidden', !draftEffortEnabled);
      patchAttr(rowEffortStyle.el, 'hidden', !draftEffortEnabled);
      patchAttr(rowEffortInkFade.el, 'hidden', !draftEffortEnabled);
      patchAttr(rowEffortShake.el, 'hidden', !draftEffortEnabled);
      patchAttr(rowEffortTint.el, 'hidden', !draftEffortEnabled);
    }
    syncAppearanceVisibility();

    const syncBtnText = h('span', { text: t('settings.gen.syncBtn') });
    const syncBtn = h(
      'button',
      {
        type: 'button',
        className: 'ks-btn',
        onClick: async () => {
          patchAttr(syncBtn, 'disabled', true);
          patchText(syncBtnText, t('settings.gen.syncingBtn'));
          notifyFeedback(t('settings.gen.syncingMsg'), 0);
          try {
            const res = await triggerCloudSync();
            const cs = res?.cloudStatus;
            if (res?.ok && cs) {
              notifyFeedback(t('settings.gen.syncedMsg', { count: cs.modelCount }), 3000);
            } else {
              notifyFeedback(cs?.lastSyncError || t('settings.gen.syncFallbackMsg'), 4000);
            }
          } catch (err) {
            notifyFeedback(err?.message || t('settings.gen.syncFallbackMsg'), 4000);
          } finally {
            patchAttr(syncBtn, 'disabled', false);
            patchText(syncBtnText, t('settings.gen.syncBtn'));
          }
        },
      },
      [syncBtnText]
    );

    let draftDisplayCurrency = 'auto';
    let draftTokenUnitMode = 'compact';
    let latestFxRates = null;

    const currencySelect = CustomSelect({
      ariaLabel: t('settings.gen.currencyLabel'),
      modelValue: draftDisplayCurrency,
      options: getKsDisplayCurrencyOptions(),
      onUpdateModelValue: async (val) => {
        draftDisplayCurrency = normalizeDisplayCurrency(val);
        currencySelect.setProps({ modelValue: draftDisplayCurrency });
        notifyFeedback(t('settings.saving'), 0);
        try {
          await saveSettingsPatch({ displayCurrency: draftDisplayCurrency });
          notifyFeedback(t('settings.saved'), 1500);
        } catch {
          notifyFeedback(t('settings.saveFailed'), 2500);
        }
      },
    });

    const tokenUnitSelect = CustomSelect({
      ariaLabel: t('settings.gen.tokenUnitLabel'),
      modelValue: draftTokenUnitMode,
      options: getKsTokenUnitOptions(),
      onUpdateModelValue: async (val) => {
        draftTokenUnitMode = normalizeTokenUnitMode(val);
        tokenUnitSelect.setProps({ modelValue: draftTokenUnitMode });
        notifyFeedback(t('settings.saving'), 0);
        try {
          await saveSettingsPatch({ tokenUnitMode: draftTokenUnitMode });
          notifyFeedback(t('settings.saved'), 1500);
        } catch {
          notifyFeedback(t('settings.saveFailed'), 2500);
        }
      },
    });

    const rowCurrency = createSettingRow({
      title: t('settings.gen.currencyLabel'),
      desc: t('settings.gen.fxFallback'),
      controlEl: currencySelect.el,
    });

    const rowTokenUnit = createSettingRow({
      title: t('settings.gen.tokenUnitLabel'),
      desc: t('settings.gen.tokenUnitHint'),
      controlEl: tokenUnitSelect.el,
    });

    const rowPricing = createSettingRow({
      title: t('settings.gen.pricingLabel'),
      desc: t('quota.loading'),
      controlEl: syncBtn,
    });

    const secPricingTitle = h('h3', {
      className: 'ks-section-title',
      text: t('settings.gen.updateTitle'),
    });
    const pricingSection = h('section', { className: 'ks-section' }, [
      secPricingTitle,
      h('div', { className: 'ks-group' }, [rowCurrency.el, rowTokenUnit.el, rowPricing.el]),
    ]);

    const controlsColEl = h('div', { className: 'ks-suite-controls ks-stack' }, [
      suiteSection,
      appearanceSection,
      conversationSection,
      effortSection,
      composerQuotaSection,
    ]);
    const previewColEl = h('aside', { className: 'ks-suite-preview-col' }, [
      backdropPreviewCard.el,
    ]);
    const rootEl = h('div', { className: 'ks-suite-layout' }, [
      controlsColEl,
      previewColEl,
    ]);

    function ensureBridgeSubscribed() {
      if (bridgeUnsub) return;
      const unsub = bridge.subscribe(() => {
        syncNativeAppearance();
        const curLang =
          (typeof document !== 'undefined' && document.documentElement?.lang) || '';
        setI18nLanguage('auto', curLang);
        props?.onHostAppearanceChange?.();
      });
      if (typeof unsub === 'function') bridgeUnsub = unsub;
    }

    function syncNativeAppearance() {
      ensureBridgeSubscribed();
      const next = bridge.read();
      draftThemeMode = next.themeMode;
      draftContrast = next.contrast;
      draftTypeface = next.typeface || 'google-sans';
      draftFontSize = Number(next.fontSize) || 14;
      draftVerboseSteps = Boolean(next.verboseConversationSteps);
      draftConversationWidth = next.conversationWidth || 1;
      draftScreenReaderMode = Boolean(next.screenReaderMode);
      draftNativeLanguage = next.i18nPreference || 'auto';
      if (Array.isArray(next.supportedLocales) && next.supportedLocales.length > 0) {
        cachedSupportedLocales = next.supportedLocales;
      }
      patchAttr(rowNativeLanguage.el, 'hidden', !next.i18nAvailable);
      nativeLanguageSelect.setProps({
        ariaLabel: t('settings.suite.nativeLanguageLabel'),
        modelValue: draftNativeLanguage,
        options: buildNativeLanguageOptions(cachedSupportedLocales),
      });
      renderThemeModeButtons();
      renderContrastButtons();
      syncBackdropPreview();
      fontSelect.setProps({ modelValue: next.typeface });
      fontSizeSelect.setProps({ modelValue: String(next.fontSize) });
      renderStepDetailButtons();
      renderConversationWidthButtons();
      screenReaderSwitch.setChecked(draftScreenReaderMode);
    }

    function applySuiteStatus(status) {
      if (!status || typeof status !== 'object') return;
      latestSuiteStatus = status;
      const cfg = status.config || {};
      draftThemeEnabled = cfg.themeEnabled !== false;
      draftThemePreset = normalizeThemePresetClient(cfg.themePreset);
      draftCanvasBackdrop = normalizeCanvasBackdropClient(cfg.canvasBackdrop);
      draftRunningEffect = normalizeRunningEffectClient(cfg.runningEffect);
      draftRunningEffectIntensity = normalizeRunningEffectIntensityClient(cfg.runningEffectIntensity);
      draftRunningEffectRange = normalizeRunningEffectRangeClient(cfg.runningEffectRange);
      draftInnerFlameEnabled = cfg.innerFlameEnabled !== false;
      draftIdleDitherBeamEnabled = cfg.idleDitherBeamEnabled === true;
      draftComposerSnowEnabled = cfg.composerSnowEnabled === true;
      draftEffortEnabled = cfg.effortSliderEnabled !== false;
      draftEffortStyle = normalizeEffortSliderStyleClient(cfg.effortSliderStyle);
      draftEffortShake = cfg.effortSliderShake !== false;
      draftEffortTintTrigger = cfg.effortSliderTintTrigger !== false;
      draftEffortInkFade = normalizeEffortSliderInkFadeClient(cfg.effortSliderInkFade);
      draftModelSelectorPos = normalizeModelSelectorPositionClient(cfg.modelSelectorPosition);
      draftPerformanceMode = normalizePerformanceModeClient(cfg.performanceMode);
      draftForceTurboEnabled = cfg.forceTurboEnabled === true;
      draftWorkbenchEnabled = cfg.workbenchEnabled !== false;
      if (typeof window !== 'undefined') {
        window.__KUROMI_THEME_ENABLED__ = draftThemeEnabled;
        window.__KUROMI_THEME_PRESET__ = draftThemePreset;
        window.__KUROMI_CANVAS_BACKDROP__ = draftCanvasBackdrop;
        window.__KUROMI_RUNNING_EFFECT__ = draftRunningEffect;
        window.__KUROMI_RUNNING_EFFECT_INTENSITY__ = draftRunningEffectIntensity;
        window.__KUROMI_RUNNING_EFFECT_RANGE__ = draftRunningEffectRange;
        window.__KUROMI_INNER_FLAME_ENABLED__ = draftInnerFlameEnabled;
        window.__KUROMI_IDLE_DITHER_BEAM_ENABLED__ = draftIdleDitherBeamEnabled;
        window.__KUROMI_COMPOSER_SNOW_ENABLED__ = draftComposerSnowEnabled;
        window.__KUROMI_PERFORMANCE_MODE__ = draftPerformanceMode;
        window.__KUROMI_FORCE_TURBO_ENABLED__ = draftForceTurboEnabled;
        window.__KUROMI_WORKBENCH_ENABLED__ = draftWorkbenchEnabled;
        window.__KUROMI_EFFORT_ENABLED__ = draftEffortEnabled;
        window.__KUROMI_EFFORT_CONFIG_EXPLICIT__ = true;
        window.__KUROMI_EFFORT_CONFIG__ = {
          style: draftEffortStyle,
          shake: draftEffortShake,
          tintTrigger: draftEffortTintTrigger,
          inkFade: draftEffortInkFade,
          modelSelectorPosition: draftModelSelectorPos,
        };
        if (typeof status?.versions?.effortVer === 'string' && status.versions.effortVer) {
          window.__KUROMI_EFFORT_VERSION__ = status.versions.effortVer;
        }
        if (typeof status?.versions?.forceTurboVer === 'string' && status.versions.forceTurboVer) {
          window.__KUROMI_FORCE_TURBO_VERSION__ = status.versions.forceTurboVer;
        }
        window.dispatchEvent(new CustomEvent('kurogravity:theme-change'));
        window.dispatchEvent(
          new CustomEvent('kurogravity:performance-mode-change', {
            detail: { performanceMode: draftPerformanceMode },
          })
        );
      }
      themeSwitch.setChecked(draftThemeEnabled);
      renderThemePresetButtons();
      canvasBackdropSelect.setProps({
        ariaLabel: t('settings.suite.canvasBackdropLabel'),
        modelValue: draftCanvasBackdrop,
        options: getCanvasBackdropOptions(),
      });
      syncBackdropPreview();
      runningEffectSelect.setProps({
        ariaLabel: t('settings.suite.runningEffectLabel'),
        modelValue: draftRunningEffect,
        options: getRunningEffectOptions(),
      });
      intensitySliderCtrl.setValue(draftRunningEffectIntensity);
      rangeSliderCtrl.setValue(draftRunningEffectRange);
      innerFlameSwitch.setChecked(draftInnerFlameEnabled);
      idleDitherBeamSwitch.setChecked(draftIdleDitherBeamEnabled);
      composerSnowSwitch.setChecked(draftComposerSnowEnabled);
      renderPerfModeButtons();
      forceTurboSwitch.setChecked(draftForceTurboEnabled);
      workbenchSwitch.setChecked(draftWorkbenchEnabled);
      effortEnabledSwitch.setChecked(draftEffortEnabled);
      renderModelPosButtons();
      effortStyleSelect.setProps({
        ariaLabel: t('settings.suite.effortStyleLabel'),
        modelValue: draftEffortStyle,
        options: getEffortStyleOptions(),
      });
      renderEffortInkButtons();
      effortShakeSwitch.setChecked(draftEffortShake);
      effortTintSwitch.setChecked(draftEffortTintTrigger);
      syncAppearanceVisibility();
      props?.onSuiteStatusChange?.(status);
      props?.onHostAppearanceChange?.();
    }

    async function loadSuiteStatus() {
      try {
        const res = await fetchSuiteStatus();
        if (res) applySuiteStatus(res);
        return res;
      } catch {
        return null;
      }
    }

    function renderSettings(settings) {
      if (!settings) return;
      draftComposerQuotaBarStyle = normalizeClientComposerQuotaBarStyle(
        settings.composerQuotaBarStyle
      );
      draftDisplayCurrency = normalizeDisplayCurrency(settings.displayCurrency);
      currencySelect.setProps({
        ariaLabel: t('settings.gen.currencyLabel'),
        modelValue: draftDisplayCurrency,
        options: getKsDisplayCurrencyOptions(),
      });
      draftTokenUnitMode = normalizeTokenUnitMode(settings.tokenUnitMode);
      tokenUnitSelect.setProps({
        ariaLabel: t('settings.gen.tokenUnitLabel'),
        modelValue: draftTokenUnitMode,
        options: getKsTokenUnitOptions(),
      });
      renderComposerQuotaButtons();
      syncBackdropPreview();
      if (!suiteLoadedOnce) {
        suiteLoadedOnce = true;
        void loadSuiteStatus();
      }
      syncNativeAppearance();
    }

    function renderFxStatus(fxRates) {
      if (fxRates && typeof fxRates === 'object') {
        latestFxRates = fxRates;
      }
      const fx = latestFxRates;
      if (fx && fx.source === 'live' && Number(fx.updatedAtMs) > 0) {
        const d = new Date(Number(fx.updatedAtMs));
        const pad = (n) => String(n).padStart(2, '0');
        const ts = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        rowCurrency.setDesc(t('settings.gen.fxLive', { time: ts }));
      } else {
        rowCurrency.setDesc(t('settings.gen.fxFallback'));
      }
    }

    function renderCloudStatus(cs) {
      if (!cs) return;
      latestCloudStatus = cs;
      const srcLabel =
        cs.source === 'remote'
          ? t('settings.gen.srcRemote')
          : cs.source === 'local'
            ? t('settings.gen.srcLocal')
            : t('settings.gen.srcDefault');
      rowPricing.setTitle(t('settings.gen.modelCount', { count: cs.modelCount || 0 }));
      rowPricing.setDesc(`${srcLabel} · ${formatKsSyncTime(cs.lastSyncedAtMs, cs.catalogUpdatedAt)}`);
    }

    function refreshLabels() {
      patchText(secSuiteTitle, t('settings.suite.secSuite'));
      rowTheme.setTitle(t('settings.suite.themeLabel'));
      rowTheme.setDesc(t('settings.suite.themeDesc'));
      themeSwitch.setAriaLabel(t('settings.suite.themeLabel'));
      rowRunningEffect.setTitle(t('settings.suite.runningEffectLabel'));
      rowRunningEffect.setDesc(t('settings.suite.runningEffectDesc'));
      runningEffectSelect.setProps({
        ariaLabel: t('settings.suite.runningEffectLabel'),
        modelValue: draftRunningEffect,
        options: getRunningEffectOptions(),
      });
      rowRunningEffectIntensity.setTitle(t('settings.suite.runningEffectIntensityLabel'));
      rowRunningEffectIntensity.setDesc(t('settings.suite.runningEffectIntensityDesc'));
      intensitySliderCtrl.setAriaLabel(t('settings.suite.runningEffectIntensityLabel'));
      rowRunningEffectRange.setTitle(t('settings.suite.runningEffectRangeLabel'));
      rowRunningEffectRange.setDesc(t('settings.suite.runningEffectRangeDesc'));
      rangeSliderCtrl.setAriaLabel(t('settings.suite.runningEffectRangeLabel'));
      rowInnerFlame.setTitle(t('settings.suite.innerFlameLabel'));
      rowInnerFlame.setDesc(t('settings.suite.innerFlameDesc'));
      innerFlameSwitch.setAriaLabel(t('settings.suite.innerFlameLabel'));
      rowIdleDitherBeam.setTitle(t('settings.suite.idleDitherBeamLabel'));
      rowIdleDitherBeam.setDesc(t('settings.suite.idleDitherBeamDesc'));
      idleDitherBeamSwitch.setAriaLabel(t('settings.suite.idleDitherBeamLabel'));
      rowComposerSnow.setTitle(t('settings.suite.composerSnowLabel'));
      rowComposerSnow.setDesc(t('settings.suite.composerSnowDesc'));
      composerSnowSwitch.setAriaLabel(t('settings.suite.composerSnowLabel'));
      rowPerformanceMode.setTitle(t('settings.suite.performanceModeLabel'));
      rowPerformanceMode.setDesc(t('settings.suite.performanceModeDesc'));
      patchAttr(perfModeSegEl, 'aria-label', t('settings.suite.performanceModeLabel'));
      for (const entry of perfModeButtons.values()) {
        patchText(entry.btn, t(entry.def.labelKey));
      }
      renderPerfModeButtons();
      syncAppearanceVisibility();
      if (latestSuiteStatus) {
        applySuiteStatus(latestSuiteStatus);
      }
      patchText(secAppTitle, t('settings.suite.secAppearance'));
      rowNativeLanguage.setTitle(t('settings.suite.nativeLanguageLabel'));
      rowNativeLanguage.setDesc(t('settings.suite.nativeLanguageDesc'));
      nativeLanguageSelect.setProps({
        ariaLabel: t('settings.suite.nativeLanguageLabel'),
        modelValue: draftNativeLanguage,
        options: buildNativeLanguageOptions(cachedSupportedLocales),
      });
      rowThemePreset.setTitle(t('settings.suite.themePresetLabel'));
      patchAttr(themePresetSegEl, 'aria-label', t('settings.suite.themePresetLabel'));
      for (const entry of themePresetButtons.values()) {
        patchText(entry.btn, t(entry.def.labelKey));
        if (entry.def.tooltipKey) {
          patchAttr(entry.btn, 'title', t(entry.def.tooltipKey));
        }
      }
      renderThemePresetButtons();
      rowNativeTheme.setTitle(t('settings.suite.nativeThemeLabel'));
      rowCanvasBackdrop.setTitle(t('settings.suite.canvasBackdropLabel'));
      rowCanvasBackdrop.setDesc(t('settings.suite.canvasBackdropDesc'));
      canvasBackdropSelect.setProps({
        ariaLabel: t('settings.suite.canvasBackdropLabel'),
        modelValue: draftCanvasBackdrop,
        options: getCanvasBackdropOptions(),
      });
      backdropPreviewCard.refreshLabels();
      patchAttr(themeSegEl, 'aria-label', t('settings.suite.nativeThemeLabel'));
      for (const entry of themeModeButtons.values()) {
        const lbl = t(entry.def.labelKey);
        patchAttr(entry.btn, 'title', lbl);
        patchAttr(entry.btn, 'aria-label', lbl);
      }
      rowContrast.setTitle(t('settings.suite.contrastLabel'));
      patchAttr(contrastSegEl, 'aria-label', t('settings.suite.contrastLabel'));
      for (const entry of contrastButtons.values()) {
        patchText(entry.btn, t(entry.def.labelKey));
      }
      rowFontFamily.setTitle(t('settings.suite.fontFamilyLabel'));
      fontSelect.setProps({ ariaLabel: t('settings.suite.fontFamilyLabel') });
      rowFontSize.setTitle(t('settings.suite.fontSizeLabel'));
      fontSizeSelect.setProps({ ariaLabel: t('settings.suite.fontSizeLabel') });
      patchText(secConversationTitle, t('settings.suite.secConversation'));
      rowForceTurbo.setTitle(t('settings.suite.forceTurboLabel'));
      rowForceTurbo.setDesc(t('settings.suite.forceTurboDesc'));
      forceTurboSwitch.setAriaLabel(t('settings.suite.forceTurboLabel'));
      rowStepDetail.setTitle(t('settings.suite.stepDetailLabel'));
      rowStepDetail.setDesc(t('settings.suite.stepDetailDesc'));
      patchAttr(stepDetailSegEl, 'aria-label', t('settings.suite.stepDetailLabel'));
      for (const entry of stepDetailButtons.values()) {
        patchText(entry.btn, t(entry.def.labelKey));
      }
      renderStepDetailButtons();
      rowConversationWidth.setTitle(t('settings.suite.conversationWidthLabel'));
      rowConversationWidth.setDesc(t('settings.suite.conversationWidthDesc'));
      patchAttr(conversationWidthSegEl, 'aria-label', t('settings.suite.conversationWidthLabel'));
      for (const entry of conversationWidthButtons.values()) {
        patchText(entry.btn, t(entry.def.labelKey));
      }
      renderConversationWidthButtons();
      rowScreenReader.setTitle(t('settings.suite.screenReaderLabel'));
      rowScreenReader.setDesc(t('settings.suite.screenReaderDesc'));
      screenReaderSwitch.setAriaLabel(t('settings.suite.screenReaderLabel'));
      patchText(secEffortTitle, t('settings.suite.secEffort'));
      rowEffortEnabled.setTitle(t('settings.suite.effortEnabledLabel'));
      rowEffortEnabled.setDesc(t('settings.suite.effortEnabledDesc'));
      effortEnabledSwitch.setAriaLabel(t('settings.suite.effortEnabledLabel'));
      rowModelSelectorPos.setTitle(t('settings.suite.modelPosLabel'));
      rowModelSelectorPos.setDesc(t('settings.suite.modelPosDesc'));
      patchAttr(modelPosSegEl, 'aria-label', t('settings.suite.modelPosLabel'));
      for (const entry of modelPosButtons.values()) {
        patchText(entry.btn, t(entry.def.labelKey));
      }
      renderModelPosButtons();
      rowEffortStyle.setTitle(t('settings.suite.effortStyleLabel'));
      rowEffortStyle.setDesc(t('settings.suite.effortStyleDesc'));
      effortStyleSelect.setProps({
        ariaLabel: t('settings.suite.effortStyleLabel'),
        modelValue: draftEffortStyle,
        options: getEffortStyleOptions(),
      });
      rowEffortInkFade.setTitle(t('settings.suite.effortInkFadeLabel'));
      rowEffortInkFade.setDesc(t('settings.suite.effortInkFadeDesc'));
      patchAttr(effortInkSegEl, 'aria-label', t('settings.suite.effortInkFadeLabel'));
      for (const entry of effortInkButtons.values()) {
        patchText(entry.btn, t(entry.def.labelKey));
      }
      renderEffortInkButtons();
      rowEffortShake.setTitle(t('settings.suite.effortShakeLabel'));
      rowEffortShake.setDesc(t('settings.suite.effortShakeDesc'));
      effortShakeSwitch.setAriaLabel(t('settings.suite.effortShakeLabel'));
      rowEffortTint.setTitle(t('settings.suite.effortTintTriggerLabel'));
      rowEffortTint.setDesc(t('settings.suite.effortTintTriggerDesc'));
      effortTintSwitch.setAriaLabel(t('settings.suite.effortTintTriggerLabel'));
      patchText(secComposerQuotaTitle, t('settings.suite.secComposerQuota'));
      rowComposerQuotaBar.setTitle(t('settings.suite.composerQuotaLabel'));
      rowComposerQuotaBar.setDesc(t('settings.suite.composerQuotaDesc'));
      patchAttr(composerQuotaSegEl, 'aria-label', t('settings.suite.composerQuotaLabel'));
      for (const entry of composerQuotaButtons.values()) {
        patchText(entry.btn, t(entry.def.labelKey));
      }
      renderComposerQuotaButtons();
      patchText(secPricingTitle, t('settings.gen.updateTitle'));
      rowCurrency.setTitle(t('settings.gen.currencyLabel'));
      currencySelect.setProps({
        ariaLabel: t('settings.gen.currencyLabel'),
        modelValue: draftDisplayCurrency,
        options: getKsDisplayCurrencyOptions(),
      });
      renderFxStatus(latestFxRates);
      rowTokenUnit.setTitle(t('settings.gen.tokenUnitLabel'));
      rowTokenUnit.setDesc(t('settings.gen.tokenUnitHint'));
      tokenUnitSelect.setProps({
        ariaLabel: t('settings.gen.tokenUnitLabel'),
        modelValue: draftTokenUnitMode,
        options: getKsTokenUnitOptions(),
      });
      if (!syncBtn.hasAttribute('disabled')) patchText(syncBtnText, t('settings.gen.syncBtn'));
      if (latestCloudStatus) {
        renderCloudStatus(latestCloudStatus);
      } else {
        rowPricing.setTitle(t('settings.gen.pricingLabel'));
        rowPricing.setDesc(t('quota.loading'));
      }
    }

    syncNativeAppearance();

    function handleEffortConfigChange(ev) {
      const detail = ev?.detail;
      if (!detail || typeof detail !== 'object') return;
      const patch = {};
      if (typeof detail.effortSliderStyle === 'string') {
        draftEffortStyle = normalizeEffortSliderStyleClient(detail.effortSliderStyle);
        effortStyleSelect.setProps({ modelValue: draftEffortStyle });
        patch.effortSliderStyle = draftEffortStyle;
      }
      if (typeof detail.effortSliderShake === 'boolean') {
        draftEffortShake = detail.effortSliderShake;
        effortShakeSwitch.setChecked(draftEffortShake);
        patch.effortSliderShake = draftEffortShake;
      }
      if (typeof detail.effortSliderTintTrigger === 'boolean') {
        draftEffortTintTrigger = detail.effortSliderTintTrigger;
        effortTintSwitch.setChecked(draftEffortTintTrigger);
        patch.effortSliderTintTrigger = draftEffortTintTrigger;
      }
      if (typeof detail.effortSliderInkFade === 'string') {
        draftEffortInkFade = normalizeEffortSliderInkFadeClient(detail.effortSliderInkFade);
        renderEffortInkButtons();
        patch.effortSliderInkFade = draftEffortInkFade;
      }
      if (typeof detail.modelSelectorPosition === 'string') {
        draftModelSelectorPos = normalizeModelSelectorPositionClient(detail.modelSelectorPosition);
        renderModelPosButtons();
        patch.modelSelectorPosition = draftModelSelectorPos;
      }
      if (!Object.keys(patch).length) return;
      syncBackdropPreview({ focus: 'effort' });
      if (typeof window !== 'undefined') {
        window.__KUROMI_EFFORT_CONFIG_EXPLICIT__ = true;
        window.__KUROMI_EFFORT_CONFIG__ = {
          style: draftEffortStyle,
          shake: draftEffortShake,
          tintTrigger: draftEffortTintTrigger,
          inkFade: draftEffortInkFade,
          modelSelectorPosition: draftModelSelectorPos,
        };
      }
      void postSuiteAction({ action: 'setConfig', ...patch, skipReload: true })
        .then((res) => {
          if (res && typeof res === 'object') {
            latestSuiteStatus = res;
            if (typeof window !== 'undefined' && typeof res.versions?.effortVer === 'string' && res.versions.effortVer) {
              window.__KUROMI_EFFORT_VERSION__ = res.versions.effortVer;
            }
          }
        })
        .catch(() => {});
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('kurogravity:effort-config-change', handleEffortConfigChange);
    }

    onCleanup(() => {
      backdropPreviewCard.destroy();
      if (typeof window !== 'undefined') {
        window.removeEventListener('kurogravity:effort-config-change', handleEffortConfigChange);
      }
      runningEffectSelect.destroy();
      effortStyleSelect.destroy();
      nativeLanguageSelect.destroy();
      fontSelect.destroy();
      fontSizeSelect.destroy();
      currencySelect.destroy();
      tokenUnitSelect.destroy();
      if (bridgeUnsub) {
        bridgeUnsub();
        bridgeUnsub = null;
      }
    });

    return {
      el: rootEl,
      refs: {
        pricingSection,
        renderSettings,
        renderFxStatus,
        renderCloudStatus,
        applySuiteStatus,
        loadSuiteStatus,
        refreshLabels,
        syncNativeAppearance,
      },
    };
  },
});

const KS_TAB_ITEMS = Object.freeze([
  { key: 'suite', labelKey: 'settings.suite.tabGeneral' },
  { key: 'structure', labelKey: 'settings.suite.tabUsage' },
  { key: 'account', labelKey: 'settings.suite.tabAccount' },
  { key: 'about', labelKey: 'settings.suite.tabAbout' },
]);

export const KuromiSuiteConsole = defineComponent({
  name: 'KuromiSuiteConsole',
  setup({ props, onCleanup }) {
    let activeTab = uiStore.getState().suiteStageTab || 'suite';
    let feedbackTimer = null;
    let latestPluginVersion = '2.4.1';

    const versionTextEl = h('span', {
      className: 'ks-mode-text',
      text: `v${latestPluginVersion}`,
    });
    const feedbackEl = h('span', { className: 'ks-feedback', text: '' });

    function showFeedback(text, ms = 2200) {
      if (feedbackTimer) {
        clearTimeout(feedbackTimer);
        feedbackTimer = null;
      }
      patchText(feedbackEl, text || '');
      if (text && ms > 0) {
        feedbackTimer = setTimeout(() => {
          feedbackTimer = null;
          patchText(feedbackEl, '');
        }, ms);
      }
    }

    const aboutLogoEl = h('img', {
      className: 'ks-about-logo',
      alt: 'KuroGravity',
      hidden: true,
    });
    const aboutVersionEl = h('span', {
      className: 'ks-about-version',
      text: `v${latestPluginVersion}`,
    });
    const aboutDescEl = h('p', {
      className: 'ks-about-desc',
      text: t('settings.suite.aboutDesc'),
    });
    const aboutCreditEl = h('div', {
      className: 'ks-about-credit',
      text: t('settings.suite.aboutCredit'),
    });

    // --- 版本号热更新区块 ---
    let hotUpdateChecking = false;
    let hotUpdating = false;
    let draftPluginUpdateMode = 'manual';
    let lastAboutCloudStatus = null;

    const hotUpdateSecTitleEl = h('h3', {
      className: 'ks-section-title',
      text: t('settings.suite.hotUpdateSec'),
    });
    const checkUpdateBtnText = h('span', { text: t('settings.gen.checkUpdateBtn') });
    const checkUpdateBtn = h(
      'button',
      {
        type: 'button',
        className: 'ks-btn',
        onClick: async () => {
          if (hotUpdateChecking || hotUpdating) return;
          hotUpdateChecking = true;
          patchAttr(checkUpdateBtn, 'disabled', true);
          patchText(checkUpdateBtnText, t('settings.gen.checkingBtn'));
          showFeedback(t('settings.gen.checkingMsg'), 0);
          try {
            const res = await triggerCloudSync();
            const cs = res?.cloudStatus || telemetryStore.getState().telemetry?.cloudStatus;
            if (cs) renderAboutHotUpdate(cs, telemetryStore.getState().telemetry?.settings);
            if (cs?.lastSyncError) {
              showFeedback(t('settings.gen.checkFailedMsg', { err: cs.lastSyncError }), 4000);
            } else if (cs?.updateAvailable) {
              showFeedback(
                t('settings.suite.hotUpdateReadySub', {
                  ver: cs.latestPluginVersion,
                  mode:
                    cs.installMode === 'git'
                      ? t('settings.suite.hotUpdateGitMode')
                      : t('settings.suite.hotUpdateZipMode'),
                }),
                3500
              );
            } else {
              showFeedback(
                t('settings.gen.upToDateMsg', { ver: cs?.currentPluginVersion || latestPluginVersion }),
                2600
              );
            }
          } catch (err) {
            showFeedback(t('settings.gen.checkFailedMsg', { err: err?.message || 'network' }), 4000);
          } finally {
            hotUpdateChecking = false;
            patchAttr(checkUpdateBtn, 'disabled', false);
            patchText(checkUpdateBtnText, t('settings.gen.checkUpdateBtn'));
          }
        },
      },
      [checkUpdateBtnText]
    );

    const hotUpdateNowBtnText = h('span', {
      text: t('settings.suite.hotUpdateNowBtn', { ver: latestPluginVersion }),
    });
    const hotUpdateNowBtn = h(
      'button',
      {
        type: 'button',
        className: 'ks-btn ks-btn-primary',
        hidden: true,
        onClick: async () => {
          if (hotUpdating) return;
          hotUpdating = true;
          patchAttr(hotUpdateNowBtn, 'disabled', true);
          patchAttr(checkUpdateBtn, 'disabled', true);
          patchText(hotUpdateNowBtnText, t('settings.suite.hotUpdatingBtn'));
          showFeedback(t('settings.gen.downloadingMsg'), 0);
          try {
            const res = await triggerPluginUpdate();
            if (res?.ok && res?.updated) {
              showFeedback(
                res?.message || t('settings.suite.hotUpdateDoneMsg', { ver: res.toVersion || '' }),
                3500
              );
              void generalView.refs.loadSuiteStatus?.();
            } else if (res?.ok && !res?.updated) {
              showFeedback(
                res?.message || t('settings.gen.upToDateMsg', { ver: res.currentVersion || latestPluginVersion }),
                2600
              );
            } else {
              showFeedback(res?.message || t('settings.gen.updateFailedMsg'), 4500);
            }
          } catch (err) {
            showFeedback(err?.message || t('settings.gen.updateFailedMsg'), 4500);
          } finally {
            hotUpdating = false;
            patchAttr(hotUpdateNowBtn, 'disabled', false);
            patchAttr(checkUpdateBtn, 'disabled', false);
            renderAboutHotUpdate(
              telemetryStore.getState().telemetry?.cloudStatus || lastAboutCloudStatus,
              telemetryStore.getState().telemetry?.settings
            );
          }
        },
      },
      [hotUpdateNowBtnText]
    );

    const hotUpdateActionsEl = h('div', { className: 'ks-about-update-actions' }, [
      checkUpdateBtn,
      hotUpdateNowBtn,
    ]);
    const rowHotUpdateStatus = createSettingRow({
      title: `v${latestPluginVersion}`,
      desc: t('settings.suite.hotUpdateLatestSub', { mode: t('settings.suite.hotUpdateZipMode') }),
      controlEl: hotUpdateActionsEl,
    });

    const HOT_UPDATE_MODES = [
      { value: 'manual', labelKey: 'settings.suite.hotUpdateModeManual' },
      { value: 'auto', labelKey: 'settings.suite.hotUpdateModeAuto' },
      { value: 'off', labelKey: 'settings.suite.hotUpdateModeOff' },
    ];
    const updateModeButtons = new Map();
    const updateModeSegEl = h(
      'div',
      {
        className: 'ks-seg',
        role: 'radiogroup',
        'aria-label': t('settings.suite.hotUpdateModeLabel'),
      },
      HOT_UPDATE_MODES.map((def) => {
        const btn = h('button', {
          type: 'button',
          className: 'ks-seg-btn',
          text: t(def.labelKey),
          onClick: async () => {
            if (draftPluginUpdateMode === def.value) return;
            draftPluginUpdateMode = def.value;
            renderUpdateModeButtons();
            showFeedback(t('settings.saving'), 0);
            try {
              await saveSettingsPatch({
                pluginUpdateMode: def.value,
                autoUpdatePlugin: def.value === 'auto',
              });
              showFeedback(t('settings.saved'), 1500);
            } catch {
              showFeedback(t('settings.saveFailed'), 2500);
            }
          },
        });
        updateModeButtons.set(def.value, { def, btn });
        return btn;
      })
    );
    function renderUpdateModeButtons() {
      for (const [val, entry] of updateModeButtons.entries()) {
        const active = draftPluginUpdateMode === val;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-checked', active ? 'true' : 'false');
      }
    }
    renderUpdateModeButtons();

    const rowHotUpdateMode = createSettingRow({
      title: t('settings.suite.hotUpdateModeLabel'),
      desc: t('settings.suite.hotUpdateModeDesc'),
      controlEl: updateModeSegEl,
    });

    const releaseNotesTitleEl = h('div', {
      className: 'ks-about-notes-title',
      text: t('settings.suite.hotUpdateNotesLabel'),
    });
    const releaseNotesBodyEl = h('pre', { className: 'ks-about-notes-body', text: '' });
    const releaseLinkEl = h('a', {
      className: 'ks-about-release-link',
      href: 'https://github.com/Atlantahub/KuroGravity/releases/latest',
      target: '_blank',
      rel: 'noopener noreferrer',
      text: t('settings.suite.hotUpdateReleaseLink'),
    });
    const releaseNotesBoxEl = h('div', { className: 'ks-about-release-notes', hidden: true }, [
      h('div', { className: 'ks-about-notes-head' }, [releaseNotesTitleEl, releaseLinkEl]),
      releaseNotesBodyEl,
    ]);

    const hotUpdateSectionEl = h('section', { className: 'ks-section' }, [
      hotUpdateSecTitleEl,
      h('div', { className: 'ks-group' }, [rowHotUpdateStatus.el, rowHotUpdateMode.el]),
      releaseNotesBoxEl,
    ]);

    function renderAboutHotUpdate(cs, settings) {
      if (settings) {
        draftPluginUpdateMode = normalizePluginUpdateMode(
          settings.pluginUpdateMode,
          settings.autoUpdatePlugin
        );
        renderUpdateModeButtons();
      }
      if (!cs) return;
      lastAboutCloudStatus = cs;
      const curVer = String(cs.currentPluginVersion || latestPluginVersion || '2.4.1').trim();
      if (curVer) {
        latestPluginVersion = curVer;
        patchText(versionTextEl, `v${curVer}`);
        patchText(aboutVersionEl, `v${curVer}`);
      }
      const modeLabel =
        cs.installMode === 'git'
          ? t('settings.suite.hotUpdateGitMode')
          : t('settings.suite.hotUpdateZipMode');
      const hasUpdate = Boolean(cs.updateAvailable && cs.latestPluginVersion);
      rowHotUpdateStatus.setTitle(
        hasUpdate
          ? `v${curVer} → v${cs.latestPluginVersion}`
          : `${t('settings.suite.hotUpdateVersionLabel')} v${curVer}`
      );
      if (cs.isUpdating || hotUpdating) {
        rowHotUpdateStatus.setDesc(t('settings.gen.downloadingMsg'));
      } else if (hasUpdate) {
        rowHotUpdateStatus.setDesc(
          t('settings.suite.hotUpdateReadySub', { ver: cs.latestPluginVersion, mode: modeLabel })
        );
      } else if (cs.lastSyncError) {
        rowHotUpdateStatus.setDesc(t('settings.gen.checkFailedMsg', { err: cs.lastSyncError }));
      } else {
        rowHotUpdateStatus.setDesc(t('settings.suite.hotUpdateLatestSub', { mode: modeLabel }));
      }
      patchAttr(hotUpdateNowBtn, 'hidden', !hasUpdate);
      if (!hotUpdating) {
        patchText(
          hotUpdateNowBtnText,
          t('settings.suite.hotUpdateNowBtn', { ver: cs.latestPluginVersion || curVer })
        );
      }
      if (cs.releaseUrl) {
        patchAttr(releaseLinkEl, 'href', cs.releaseUrl);
      }
      const notes = String(cs.releaseNotes || '').trim();
      const showNotes = hasUpdate && Boolean(notes);
      patchAttr(releaseNotesBoxEl, 'hidden', !showNotes);
      if (showNotes) {
        patchText(releaseNotesBodyEl, notes);
      }
    }

    const aboutViewEl = h('div', { className: 'ks-stack' }, [
      h('section', { className: 'ks-about-card' }, [
        aboutLogoEl,
        h('div', { className: 'ks-about-heading' }, [
          h('h2', { className: 'ks-about-name', text: 'KuroGravity' }),
          aboutVersionEl,
        ]),
        aboutDescEl,
        h('div', { className: 'ks-about-divider' }),
        aboutCreditEl,
      ]),
      hotUpdateSectionEl,
    ]);

    function updateSuiteStatus(status) {
      if (!status || typeof status !== 'object') return;
      if (typeof status.pluginVersion === 'string' && status.pluginVersion.trim()) {
        latestPluginVersion = status.pluginVersion.trim();
      }
      patchText(versionTextEl, `v${latestPluginVersion}`);
      patchText(aboutVersionEl, `v${latestPluginVersion}`);
      if (typeof status.logoDataUrl === 'string' && status.logoDataUrl.startsWith('data:image/')) {
        if (aboutLogoEl.getAttribute('src') !== status.logoDataUrl) {
          aboutLogoEl.setAttribute('src', status.logoDataUrl);
        }
        patchAttr(aboutLogoEl, 'hidden', false);
      }
    }

    const scrollRefWrap = { el: null };
    const refreshInnerScroll = () => {
      if (scrollRefWrap.el && activeTab === 'structure') {
        structureTab.refs.refreshLabels?.();
      }
    };

    const generalView = KuromiSuiteGeneralView({
      onFeedback: showFeedback,
      onLayoutChange: refreshInnerScroll,
      onSuiteStatusChange: updateSuiteStatus,
      onHostAppearanceChange: () => props?.onHostAppearanceChange?.(),
    });

    const structureTab = SettingsStructureTab({ onLayoutChange: refreshInnerScroll });
    const usageOtherTab = SettingsOtherTab({
      onLayoutChange: refreshInnerScroll,
      sections: ['model', 'experimental', 'baseline', 'maint', 'migration'],
    });
    const accountTab = AccountManagerSection({
      onLayoutChange: refreshInnerScroll,
    });

    const panes = {
      suite: h('div', { className: 'ks-pane' }, [generalView.el]),
      structure: h('div', { className: 'ks-pane ks-pane-legacy', hidden: true }, [
        structureTab.refs.thirdNavBar,
        structureTab.el,
        h('div', { className: 'ks-usage-extra' }, [
          generalView.refs.pricingSection,
          usageOtherTab.el,
        ]),
      ]),
      account: h('div', { className: 'ks-pane', hidden: true }, [accountTab.el]),
      about: h('div', { className: 'ks-pane', hidden: true }, [aboutViewEl]),
    };

    const reloadBtnText = h('span', { text: t('settings.suite.reloadBtn') });
    const reloadBtn = h(
      'button',
      {
        type: 'button',
        className: 'ks-btn',
        onClick: async () => {
          patchAttr(reloadBtn, 'disabled', true);
          patchText(reloadBtnText, t('settings.suite.reloadingBtn'));
          showFeedback(t('settings.suite.reloadingBtn'), 0);
          try {
            const res = await postSuiteAction({ action: 'reload' });
            generalView.refs.applySuiteStatus?.(res);
            updateSuiteStatus(res);
            showFeedback(t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }), 2400);
          } catch (err) {
            showFeedback(err?.message || t('settings.saveFailed'), 3200);
          } finally {
            patchAttr(reloadBtn, 'disabled', false);
            patchText(reloadBtnText, t('settings.suite.reloadBtn'));
          }
        },
      },
      [createSvgIcon('refresh', { size: 12 }), reloadBtnText]
    );

    const closeBtn = h(
      'button',
      {
        type: 'button',
        className: 'ks-icon-btn ks-close-btn',
        title: t('settings.suite.backToChat'),
        'aria-label': t('settings.suite.backToChat'),
        onClick: () => props?.onClose?.(),
      },
      [createSvgIcon('close', { size: 15 })]
    );

    const tabButtons = new Map();
    const tabBarEl = h('nav', {
      className: 'ks-tabs',
      role: 'tablist',
      'aria-label': 'KuroGravity Settings',
    });

    for (const def of KS_TAB_ITEMS) {
      const btn = h(
        'button',
        {
          type: 'button',
          role: 'tab',
          className: 'ks-tab-btn',
          'aria-selected': 'false',
          text: t(def.labelKey),
          onClick: () => setActiveTab(def.key),
        }
      );
      tabButtons.set(def.key, btn);
      tabBarEl.appendChild(btn);
    }

    const topbarEl = h('header', { className: 'ks-topbar' }, [
      h('div', { className: 'ks-topbar-inner' }, [
        h('div', { className: 'ks-title-row' }, [
          h('div', { className: 'ks-title-left' }, [
            h('h1', { className: 'ks-title', text: 'KuroGravity' }),
            versionTextEl,
          ]),
          h('div', { className: 'ks-title-actions' }, [feedbackEl, reloadBtn, closeBtn]),
        ]),
        tabBarEl,
      ]),
    ]);

    const scrollContainerEl = h('div', { className: 'ks-container' }, [
      panes.suite,
      panes.structure,
      panes.account,
      panes.about,
    ]);
    const scrollEl = h('div', { className: 'ks-scroll' }, [scrollContainerEl]);
    scrollRefWrap.el = scrollEl;

    const rootEl = h('div', { className: 'ks-console' }, [topbarEl, scrollEl]);

    function syncActivePaneData() {
      const telemetry = telemetryStore.getState().telemetry;
      const settings = telemetry?.settings;
      if (activeTab === 'suite') {
        if (settings) generalView.refs.renderSettings(settings);
      } else if (activeTab === 'structure') {
        if (settings) {
          generalView.refs.renderSettings(settings);
          structureTab.refs.renderSettings(
            settings,
            telemetry?.windowBridge,
            telemetry?.hostPlatform,
            telemetry?.cliStatusLine,
            telemetry?.quotas
          );
          usageOtherTab.refs.renderSettings(
            settings,
            telemetry?.contextWindowModels || [],
            telemetry?.windowBridge,
            telemetry?.hostPlatform,
            telemetry?.cloudCodeProxy
          );
        }
        if (telemetry?.cloudStatus) generalView.refs.renderCloudStatus(telemetry.cloudStatus);
        if (telemetry?.fxRates) generalView.refs.renderFxStatus?.(telemetry.fxRates);
      } else if (activeTab === 'account') {
        accountTab.refs.onShow?.();
      } else if (activeTab === 'about') {
        renderAboutHotUpdate(telemetry?.cloudStatus, settings);
      }
      if (telemetry?.cloudStatus?.currentPluginVersion) {
        const liveVer = String(telemetry.cloudStatus.currentPluginVersion).trim();
        if (liveVer && liveVer !== latestPluginVersion) {
          latestPluginVersion = liveVer;
          patchText(versionTextEl, `v${liveVer}`);
          patchText(aboutVersionEl, `v${liveVer}`);
        }
      }
    }

    function setActiveTab(nextKey) {
      const target = KS_TAB_ITEMS.some((d) => d.key === nextKey) ? nextKey : 'suite';
      activeTab = target;
      rootEl.dataset.activeTab = target;
      uiStore.setState({ suiteStageTab: target }, { sync: true });
      for (const [k, btn] of tabButtons.entries()) {
        const active = k === target;
        patchClasses(btn, { 'is-active': active });
        patchAttr(btn, 'aria-selected', active ? 'true' : 'false');
      }
      for (const [k, paneEl] of Object.entries(panes)) {
        patchAttr(paneEl, 'hidden', k !== target);
      }
      if (scrollEl) scrollEl.scrollTop = 0;
      syncActivePaneData();
      if (target === 'suite') {
        generalView.refs.syncNativeAppearance?.();
      }
    }

    function refreshAllLabels() {
      for (const def of KS_TAB_ITEMS) {
        const btn = tabButtons.get(def.key);
        if (btn) patchText(btn, t(def.labelKey));
      }
      patchAttr(closeBtn, 'title', t('settings.suite.backToChat'));
      patchAttr(closeBtn, 'aria-label', t('settings.suite.backToChat'));
      if (!reloadBtn.hasAttribute('disabled')) {
        patchText(reloadBtnText, t('settings.suite.reloadBtn'));
      }
      patchText(aboutDescEl, t('settings.suite.aboutDesc'));
      patchText(aboutCreditEl, t('settings.suite.aboutCredit'));
      patchText(hotUpdateSecTitleEl, t('settings.suite.hotUpdateSec'));
      if (!hotUpdateChecking) patchText(checkUpdateBtnText, t('settings.gen.checkUpdateBtn'));
      rowHotUpdateMode.setTitle(t('settings.suite.hotUpdateModeLabel'));
      rowHotUpdateMode.setDesc(t('settings.suite.hotUpdateModeDesc'));
      patchAttr(updateModeSegEl, 'aria-label', t('settings.suite.hotUpdateModeLabel'));
      for (const entry of updateModeButtons.values()) {
        patchText(entry.btn, t(entry.def.labelKey));
      }
      patchText(releaseNotesTitleEl, t('settings.suite.hotUpdateNotesLabel'));
      patchText(releaseLinkEl, t('settings.suite.hotUpdateReleaseLink'));
      renderAboutHotUpdate(
        telemetryStore.getState().telemetry?.cloudStatus || lastAboutCloudStatus,
        telemetryStore.getState().telemetry?.settings
      );
      generalView.refs.refreshLabels();
      structureTab.refs.refreshLabels();
      usageOtherTab.refs.refreshLabels();
      accountTab.refs.refreshLabels();
    }

    const unsubTelemetry = telemetryStore.subscribe(
      (st) => ({
        settings: st.telemetry?.settings,
        windowBridge: st.telemetry?.windowBridge,
        cloudCodeProxy: st.telemetry?.cloudCodeProxy,
        cliStatusLine: st.telemetry?.cliStatusLine,
        hostPlatform: st.telemetry?.hostPlatform,
        cloudStatus: st.telemetry?.cloudStatus,
        contextWindowModels: st.telemetry?.contextWindowModels,
        quotas: st.telemetry?.quotas,
        fxRates: st.telemetry?.fxRates,
      }),
      () => {
        if (uiStore.getState().suiteStageOpen) {
          syncActivePaneData();
        }
      }
    );

    const unsubI18n = i18nStore.subscribe(
      (st) => st.locale,
      () => refreshAllLabels()
    );

    setActiveTab(activeTab);

    onCleanup(() => {
      if (feedbackTimer) clearTimeout(feedbackTimer);
      unsubTelemetry();
      unsubI18n();
      generalView.destroy();
      structureTab.destroy();
      usageOtherTab.destroy();
      accountTab.destroy();
    });

    return {
      el: rootEl,
      refs: {
        setActiveTab,
        onOpen: (tabKey) => {
          if (tabKey) setActiveTab(tabKey);
          else syncActivePaneData();
          generalView.refs.syncNativeAppearance?.();
          void generalView.refs.loadSuiteStatus?.();
        },
        refreshLabels: refreshAllLabels,
      },
    };
  },
});
