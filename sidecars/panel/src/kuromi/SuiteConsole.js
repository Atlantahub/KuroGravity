import { App } from '../App.js';
import {
  createSuiteRangeControl,
  normalizeEffortSliderInkFadeClient,
  normalizeEffortSliderStyleClient,
  normalizePerformanceModeClient,
  normalizeRunningEffectClient,
  normalizeRunningEffectIntensityClient,
  normalizeRunningEffectRangeClient,
  normalizeThemePresetClient,
} from '../components/settings/BridgeStatusNotice.js';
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
};

function scanNativeAppearanceHandles() {
  const handles = NATIVE_APPEARANCE_HANDLES;
  if (handles.themeModeProvider && handles.settingsStore && handles.storageService) {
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
      const val = node.memoizedProps?.value;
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
      if (handles.themeModeProvider && handles.settingsStore && handles.storageService) break;
      if (node.child) queue.push(node.child);
      if (node.sibling) queue.push(node.sibling);
    }
  } catch {}
  return handles;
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
      return {
        themeMode,
        contrast,
        typeface,
        fontSize,
        verboseConversationSteps,
        conversationWidth,
        screenReaderMode,
      };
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
              'screenReaderMode' in changes
            ) {
              onChange?.();
            }
          })
        );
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
    let draftI18nEnabled =
      typeof window !== 'undefined' ? window.__KUROMI_I18N_ENABLED__ !== false : true;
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
          patch.runningEffect !== undefined ||
          patch.runningEffectIntensity !== undefined ||
          patch.runningEffectRange !== undefined ||
          patch.innerFlameEnabled !== undefined ||
          patch.idleDitherBeamEnabled !== undefined ||
          patch.composerSnowEnabled !== undefined ||
          patch.i18nEnabled !== undefined ||
          patch.performanceMode !== undefined ||
          patch.effortSliderEnabled !== undefined ||
          patch.effortSliderStyle !== undefined ||
          patch.effortSliderShake !== undefined ||
          patch.effortSliderTintTrigger !== undefined ||
          patch.effortSliderInkFade !== undefined ||
          patch.modelSelectorPosition !== undefined ||
          patch.forceTurboEnabled !== undefined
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
        void submitSuiteConfigPatch({ themeEnabled: next }, () => {
          draftThemeEnabled = prev;
          if (typeof window !== 'undefined') {
            window.__KUROMI_THEME_ENABLED__ = prev;
            window.dispatchEvent(new CustomEvent('kurogravity:theme-change'));
          }
          themeSwitch.setChecked(prev);
          syncAppearanceVisibility();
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
        void submitSuiteConfigPatch({ runningEffect: next }, () => {
          draftRunningEffect = prev;
          runningEffectSelect.setProps({ modelValue: prev });
          syncAppearanceVisibility();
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
      },
      onCommit: (nextVal) => {
        const prev = latestSuiteStatus?.config?.runningEffectIntensity ?? 1.0;
        draftRunningEffectIntensity = nextVal;
        void submitSuiteConfigPatch({ runningEffectIntensity: nextVal }, () => {
          draftRunningEffectIntensity = normalizeRunningEffectIntensityClient(prev);
          intensitySliderCtrl.setValue(draftRunningEffectIntensity);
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
      },
      onCommit: (nextVal) => {
        const prev = latestSuiteStatus?.config?.runningEffectRange ?? 220;
        draftRunningEffectRange = nextVal;
        void submitSuiteConfigPatch({ runningEffectRange: nextVal }, () => {
          draftRunningEffectRange = normalizeRunningEffectRangeClient(prev);
          rangeSliderCtrl.setValue(draftRunningEffectRange);
        });
      },
    });

    const innerFlameSwitch = createToggleSwitch({
      checked: draftInnerFlameEnabled,
      ariaLabel: t('settings.suite.innerFlameLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftInnerFlameEnabled = next;
        void submitSuiteConfigPatch({ innerFlameEnabled: next }, () => {
          draftInnerFlameEnabled = prev;
          innerFlameSwitch.setChecked(prev);
        });
      },
    });

    const idleDitherBeamSwitch = createToggleSwitch({
      checked: draftIdleDitherBeamEnabled,
      ariaLabel: t('settings.suite.idleDitherBeamLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftIdleDitherBeamEnabled = next;
        void submitSuiteConfigPatch({ idleDitherBeamEnabled: next }, () => {
          draftIdleDitherBeamEnabled = prev;
          idleDitherBeamSwitch.setChecked(prev);
        });
      },
    });

    const composerSnowSwitch = createToggleSwitch({
      checked: draftComposerSnowEnabled,
      ariaLabel: t('settings.suite.composerSnowLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftComposerSnowEnabled = next;
        void submitSuiteConfigPatch({ composerSnowEnabled: next }, () => {
          draftComposerSnowEnabled = prev;
          composerSnowSwitch.setChecked(prev);
        });
      },
    });

    const i18nModeDefs = [
      { value: true, labelKey: 'settings.suite.langZh' },
      { value: false, labelKey: 'settings.suite.langEn' },
    ];
    const i18nButtons = new Map();
    const i18nSegEl = h('div', {
      className: 'ks-seg',
      role: 'group',
      'aria-label': t('settings.suite.i18nLabel'),
    });

    function renderI18nButtons() {
      for (const [val, entry] of i18nButtons.entries()) {
        const active = val === draftI18nEnabled;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
      }
    }

    for (const def of i18nModeDefs) {
      const btn = h('button', {
        type: 'button',
        className: 'ks-seg-btn',
        'aria-pressed': 'false',
        text: t(def.labelKey),
        onClick: () => {
          if (draftI18nEnabled === def.value) return;
          const prev = draftI18nEnabled;
          draftI18nEnabled = def.value;
          renderI18nButtons();
          void submitSuiteConfigPatch({ i18nEnabled: def.value }, () => {
            draftI18nEnabled = prev;
            renderI18nButtons();
          });
        },
      });
      i18nButtons.set(def.value, { btn, def });
      i18nSegEl.appendChild(btn);
    }
    renderI18nButtons();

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
    const rowI18n = createSettingRow({
      title: t('settings.suite.i18nLabel'),
      desc: t('settings.suite.i18nDesc'),
      controlEl: i18nSegEl,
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
        rowI18n.el,
        rowPerformanceMode.el,
      ]),
    ]);

    // --- Section 2: Antigravity 全局外观（主题 / 对比度 / 字体 / 字号） ---
    const nativeState = bridge.read();
    let draftThemeMode = nativeState.themeMode;
    let draftContrast = nativeState.contrast;
    let draftVerboseSteps = Boolean(nativeState.verboseConversationSteps);
    let draftConversationWidth = nativeState.conversationWidth || 1;
    let draftScreenReaderMode = Boolean(nativeState.screenReaderMode);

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
            bridge.setThemeMode(def.value);
            setTimeout(() => props?.onHostAppearanceChange?.(), 50);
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
          try {
            await bridge.setContrast(def.value);
            props?.onHostAppearanceChange?.();
          } catch (err) {
            draftContrast = prev;
            renderContrastButtons();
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
          props?.onHostAppearanceChange?.();
          void submitSuiteConfigPatch({ themePreset: def.value }, () => {
            draftThemePreset = prev;
            if (typeof window !== 'undefined') {
              window.__KUROMI_THEME_PRESET__ = prev;
              window.dispatchEvent(new CustomEvent('kurogravity:theme-change'));
            }
            renderThemePresetButtons();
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
      modelValue: nativeState.typeface || 'google-sans',
      options: fontOptions,
      onUpdateModelValue: (val) => {
        const cleanVal = String(val || 'google-sans');
        fontSelect.setProps({ modelValue: cleanVal });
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
      modelValue: String(nativeState.fontSize || 14),
      options: fontSizeOptions,
      onUpdateModelValue: async (val) => {
        const nextSize = Number(val) || 14;
        fontSizeSelect.setProps({ modelValue: String(nextSize) });
        try {
          await bridge.setFontSize(nextSize);
          props?.onHostAppearanceChange?.();
        } catch (err) {
          syncNativeAppearance();
          notifyFeedback(err?.message || t('settings.saveFailed'), 2400);
        }
      },
    });

    const rowThemePreset = createSettingRow({
      title: t('settings.suite.themePresetLabel'),
      controlEl: themePresetSegEl,
    });
    const rowNativeTheme = createSettingRow({
      title: t('settings.suite.nativeThemeLabel'),
      controlEl: themeSegEl,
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
          rowThemePreset.el,
          rowNativeTheme.el,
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
          try {
            await bridge.setVerboseConversationSteps(def.value);
            props?.onHostAppearanceChange?.();
          } catch (err) {
            draftVerboseSteps = prev;
            renderStepDetailButtons();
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
          try {
            await bridge.setConversationWidth(def.value);
            props?.onHostAppearanceChange?.();
          } catch (err) {
            draftConversationWidth = prev;
            renderConversationWidthButtons();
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
        try {
          await bridge.setScreenReaderMode(next);
          props?.onHostAppearanceChange?.();
        } catch (err) {
          draftScreenReaderMode = prev;
          screenReaderSwitch.setChecked(prev);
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
        void submitSuiteConfigPatch({ forceTurboEnabled: next }, () => {
          draftForceTurboEnabled = prev;
          if (typeof window !== 'undefined') {
            window.__KUROMI_FORCE_TURBO_ENABLED__ = prev;
          }
          forceTurboSwitch.setChecked(prev);
        });
      },
    });

    const rowForceTurbo = createSettingRow({
      title: t('settings.suite.forceTurboLabel'),
      desc: t('settings.suite.forceTurboDesc'),
      controlEl: forceTurboSwitch.el,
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
        void submitSuiteConfigPatch({ effortSliderEnabled: next }, () => {
          draftEffortEnabled = prev;
          effortEnabledSwitch.setChecked(prev);
          syncAppearanceVisibility();
        });
      },
    });

    const getEffortStyleOptions = () => [
      { value: 'potion', label: t('settings.suite.effortStylePotion') },
      { value: 'claude', label: t('settings.suite.effortStyleClaude') },
      { value: 'codex', label: t('settings.suite.effortStyleCodex') },
      { value: 'arc', label: t('settings.suite.effortStyleArc') },
      { value: 'rings', label: t('settings.suite.effortStyleRings') },
      { value: 'nebula', label: t('settings.suite.effortStyleNebula') },
      { value: 'jelly', label: t('settings.suite.effortStyleJelly') },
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
        void submitSuiteConfigPatch({ effortSliderStyle: next }, () => {
          draftEffortStyle = prev;
          effortStyleSelect.setProps({ modelValue: prev });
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
          void submitSuiteConfigPatch({ effortSliderInkFade: def.value }, () => {
            draftEffortInkFade = prev;
            renderEffortInkButtons();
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
        void submitSuiteConfigPatch({ effortSliderShake: next }, () => {
          draftEffortShake = prev;
          effortShakeSwitch.setChecked(prev);
        });
      },
    });

    const effortTintSwitch = createToggleSwitch({
      checked: draftEffortTintTrigger,
      ariaLabel: t('settings.suite.effortTintTriggerLabel'),
      onToggle: (next) => {
        const prev = !next;
        draftEffortTintTrigger = next;
        void submitSuiteConfigPatch({ effortSliderTintTrigger: next }, () => {
          draftEffortTintTrigger = prev;
          effortTintSwitch.setChecked(prev);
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
          void submitSuiteConfigPatch({ modelSelectorPosition: def.value }, () => {
            draftModelSelectorPos = prev;
            renderModelPosButtons();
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
          notifyFeedback(t('settings.saving'), 0);
          try {
            await saveSettingsPatch({ composerQuotaBarStyle: def.value });
            notifyFeedback(t('settings.saved'), 2000);
          } catch (err) {
            draftComposerQuotaBarStyle = prev;
            renderComposerQuotaButtons();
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

    const rootEl = h('div', { className: 'ks-stack' }, [
      suiteSection,
      appearanceSection,
      conversationSection,
      effortSection,
      composerQuotaSection,
    ]);

    function ensureBridgeSubscribed() {
      if (bridgeUnsub) return;
      const unsub = bridge.subscribe(() => {
        syncNativeAppearance();
        props?.onHostAppearanceChange?.();
      });
      if (typeof unsub === 'function') bridgeUnsub = unsub;
    }

    function syncNativeAppearance() {
      ensureBridgeSubscribed();
      const next = bridge.read();
      draftThemeMode = next.themeMode;
      draftContrast = next.contrast;
      draftVerboseSteps = Boolean(next.verboseConversationSteps);
      draftConversationWidth = next.conversationWidth || 1;
      draftScreenReaderMode = Boolean(next.screenReaderMode);
      renderThemeModeButtons();
      renderContrastButtons();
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
      draftRunningEffect = normalizeRunningEffectClient(cfg.runningEffect);
      draftRunningEffectIntensity = normalizeRunningEffectIntensityClient(cfg.runningEffectIntensity);
      draftRunningEffectRange = normalizeRunningEffectRangeClient(cfg.runningEffectRange);
      draftInnerFlameEnabled = cfg.innerFlameEnabled !== false;
      draftIdleDitherBeamEnabled = cfg.idleDitherBeamEnabled === true;
      draftComposerSnowEnabled = cfg.composerSnowEnabled === true;
      draftI18nEnabled = cfg.i18nEnabled !== false;
      draftEffortEnabled = cfg.effortSliderEnabled !== false;
      draftEffortStyle = normalizeEffortSliderStyleClient(cfg.effortSliderStyle);
      draftEffortShake = cfg.effortSliderShake !== false;
      draftEffortTintTrigger = cfg.effortSliderTintTrigger !== false;
      draftEffortInkFade = normalizeEffortSliderInkFadeClient(cfg.effortSliderInkFade);
      draftModelSelectorPos = normalizeModelSelectorPositionClient(cfg.modelSelectorPosition);
      draftPerformanceMode = normalizePerformanceModeClient(cfg.performanceMode);
      draftForceTurboEnabled = cfg.forceTurboEnabled === true;
      if (typeof window !== 'undefined') {
        window.__KUROMI_THEME_ENABLED__ = draftThemeEnabled;
        window.__KUROMI_THEME_PRESET__ = draftThemePreset;
        window.__KUROMI_RUNNING_EFFECT__ = draftRunningEffect;
        window.__KUROMI_RUNNING_EFFECT_INTENSITY__ = draftRunningEffectIntensity;
        window.__KUROMI_RUNNING_EFFECT_RANGE__ = draftRunningEffectRange;
        window.__KUROMI_INNER_FLAME_ENABLED__ = draftInnerFlameEnabled;
        window.__KUROMI_IDLE_DITHER_BEAM_ENABLED__ = draftIdleDitherBeamEnabled;
        window.__KUROMI_COMPOSER_SNOW_ENABLED__ = draftComposerSnowEnabled;
        window.__KUROMI_I18N_ENABLED__ = draftI18nEnabled;
        window.__KUROMI_PERFORMANCE_MODE__ = draftPerformanceMode;
        window.__KUROMI_FORCE_TURBO_ENABLED__ = draftForceTurboEnabled;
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
        setI18nLanguage('auto');
      }
      themeSwitch.setChecked(draftThemeEnabled);
      renderThemePresetButtons();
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
      renderI18nButtons();
      renderPerfModeButtons();
      forceTurboSwitch.setChecked(draftForceTurboEnabled);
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
      rowI18n.setTitle(t('settings.suite.i18nLabel'));
      rowI18n.setDesc(t('settings.suite.i18nDesc'));
      patchAttr(i18nSegEl, 'aria-label', t('settings.suite.i18nLabel'));
      for (const entry of i18nButtons.values()) {
        patchText(entry.btn, t(entry.def.labelKey));
      }
      renderI18nButtons();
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
      if (typeof window !== 'undefined') {
        window.removeEventListener('kurogravity:effort-config-change', handleEffortConfigChange);
      }
      runningEffectSelect.destroy();
      effortStyleSelect.destroy();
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

const KuromiCustomDictTab = defineComponent({
  name: 'KuromiCustomDictTab',
  setup({ props, onCleanup }) {
    let entries = [];
    let statusTimer = null;
    let dirty = false;

    const titleEl = h('h3', { className: 'ks-section-title', text: t('settings.suite.dictPanelTitle') });
    const descEl = h('p', {
      className: 'ks-row-desc',
      style: 'margin: 0 0 10px 2px;',
      text: t('settings.suite.dictPanelHint'),
    });
    const statusMsg = h('span', { className: 'ks-feedback', text: '' });

    function showStatus(text, ms = 2500) {
      if (statusTimer) {
        clearTimeout(statusTimer);
        statusTimer = null;
      }
      patchText(statusMsg, text);
      if (text && ms > 0) {
        statusTimer = setTimeout(() => {
          statusTimer = null;
          patchText(statusMsg, '');
        }, ms);
      }
    }

    const srcInput = h('input', {
      type: 'text',
      className: 'ks-dict-input',
      placeholder: t('settings.suite.dictSrcPlaceholder'),
    });
    const dstInput = h('input', {
      type: 'text',
      className: 'ks-dict-input',
      placeholder: t('settings.suite.dictDstPlaceholder'),
    });

    function commitDraftEntry() {
      const k = String(srcInput.value || '').trim();
      const v = String(dstInput.value || '').trim();
      if (!k || !v) return;
      const idx = entries.findIndex((item) => item.key === k);
      if (idx >= 0) {
        entries[idx].value = v;
      } else {
        entries.unshift({ key: k, value: v });
      }
      srcInput.value = '';
      dstInput.value = '';
      dirty = true;
      renderList();
    }

    dstInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitDraftEntry();
      }
    });

    const addBtnText = h('span', { text: t('settings.suite.dictAddBtn') });
    const addBtn = h(
      'button',
      {
        type: 'button',
        className: 'ks-btn',
        onClick: commitDraftEntry,
      },
      [createSvgIcon('plus', { size: 12 }), addBtnText]
    );

    const listContainer = h('div', { className: 'ks-dict-list' });
    const saveBtnText = h('span', { text: t('settings.suite.dictSaveBtn') });
    const saveBtn = h(
      'button',
      {
        type: 'button',
        className: 'ks-btn ks-btn-primary',
        onClick: async () => {
          patchAttr(saveBtn, 'disabled', true);
          showStatus(t('settings.saving'), 0);
          const obj = {};
          for (const item of entries) {
            const k = String(item.key || '').trim();
            const v = String(item.value || '').trim();
            if (k && v) obj[k] = v;
          }
          try {
            const res = await postSuiteAction({ action: 'saveCustomDict', customDict: obj });
            dirty = false;
            if (res?.customDict) {
              setEntriesFromObject(res.customDict);
            }
            props?.onDictSaved?.(res);
            showStatus(t('settings.suite.dictSavedMsg', { count: res?.reloadedCount ?? 0 }), 2800);
          } catch (err) {
            showStatus(err?.message || t('settings.saveFailed'), 3500);
          } finally {
            patchAttr(saveBtn, 'disabled', false);
          }
        },
      },
      [createSvgIcon('refresh', { size: 12 }), saveBtnText]
    );

    function renderList() {
      listContainer.replaceChildren();
      if (!entries.length) {
        listContainer.appendChild(
          h('div', { className: 'ks-dict-empty', text: t('settings.suite.dictEmpty') })
        );
        return;
      }
      entries.forEach((item, index) => {
        const keyInput = h('input', {
          type: 'text',
          className: 'ks-dict-input',
          value: item.key,
          onInput: (e) => {
            entries[index].key = String(e.target?.value || '');
            dirty = true;
          },
        });
        const valInput = h('input', {
          type: 'text',
          className: 'ks-dict-input',
          value: item.value,
          onInput: (e) => {
            entries[index].value = String(e.target?.value || '');
            dirty = true;
          },
        });
        const delBtn = h(
          'button',
          {
            type: 'button',
            className: 'ks-icon-btn',
            title: t('settings.suite.dictRemoveBtn'),
            'aria-label': t('settings.suite.dictRemoveBtn'),
            onClick: () => {
              entries.splice(index, 1);
              dirty = true;
              renderList();
            },
          },
          [createSvgIcon('close', { size: 13 })]
        );
        listContainer.appendChild(
          h('div', { className: 'ks-dict-item' }, [
            keyInput,
            h('span', { className: 'ks-dict-arrow', text: '→' }),
            valInput,
            delBtn,
          ])
        );
      });
    }

    function setEntriesFromObject(dictObj) {
      if (!dictObj || typeof dictObj !== 'object') return;
      entries = Object.entries(dictObj).map(([key, value]) => ({
        key: String(key),
        value: String(value),
      }));
      renderList();
    }

    function applySuiteStatus(status) {
      if (dirty || !status || typeof status !== 'object') return;
      if (status.customDict && typeof status.customDict === 'object') {
        setEntriesFromObject(status.customDict);
      }
    }

    function refreshLabels() {
      patchText(titleEl, t('settings.suite.dictPanelTitle'));
      patchText(descEl, t('settings.suite.dictPanelHint'));
      patchAttr(srcInput, 'placeholder', t('settings.suite.dictSrcPlaceholder'));
      patchAttr(dstInput, 'placeholder', t('settings.suite.dictDstPlaceholder'));
      patchText(addBtnText, t('settings.suite.dictAddBtn'));
      patchText(saveBtnText, t('settings.suite.dictSaveBtn'));
      renderList();
    }

    renderList();

    const rootEl = h('section', { className: 'ks-section' }, [
      titleEl,
      descEl,
      h('div', { className: 'ks-group' }, [
        h('div', { className: 'ks-dict-add' }, [
          srcInput,
          h('span', { className: 'ks-dict-arrow', text: '→' }),
          dstInput,
          addBtn,
        ]),
        listContainer,
      ]),
      h('div', { className: 'ks-dict-footer' }, [statusMsg, saveBtn]),
    ]);

    onCleanup(() => {
      if (statusTimer) clearTimeout(statusTimer);
    });

    return {
      el: rootEl,
      refs: {
        applySuiteStatus,
        refreshLabels,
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
    let latestPluginVersion = '2.3.0';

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
      const curVer = String(cs.currentPluginVersion || latestPluginVersion || '2.3.0').trim();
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

    const dictSummaryTitleEl = h('span', {
      className: 'ks-dict-summary-title',
      text: t('settings.suite.dictPanelTitle'),
    });
    const dictSummaryHintEl = h('span', {
      className: 'ks-dict-summary-hint',
      text: t('settings.suite.dictCollapseHint'),
    });
    const dictSummaryCountEl = h('span', {
      className: 'ks-dict-summary-count',
      text: '0',
    });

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
      const dictCount = Number.isFinite(Number(status.customDictCount))
        ? Number(status.customDictCount)
        : Object.keys(status.customDict || {}).length;
      patchText(dictSummaryCountEl, String(dictCount));
      dictTab.refs.applySuiteStatus(status);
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
    const dictTab = KuromiCustomDictTab({
      onDictSaved: updateSuiteStatus,
    });
    const dictDetailsEl = h('details', { className: 'ks-section ks-dict-details' }, [
      h('summary', { className: 'ks-dict-summary' }, [
        h('div', { className: 'ks-dict-summary-left' }, [
          dictSummaryTitleEl,
          dictSummaryHintEl,
        ]),
        h('div', { className: 'ks-dict-summary-right' }, [
          dictSummaryCountEl,
          createSvgIcon('chevron-down', { size: 13, className: 'ks-dict-chevron' }),
        ]),
      ]),
      h('div', { className: 'ks-dict-body' }, [dictTab.el]),
    ]);

    const structureTab = SettingsStructureTab({ onLayoutChange: refreshInnerScroll });
    const usageOtherTab = SettingsOtherTab({
      onLayoutChange: refreshInnerScroll,
      sections: ['model', 'experimental', 'baseline', 'maint', 'migration'],
    });
    const accountTab = AccountManagerSection({
      onLayoutChange: refreshInnerScroll,
    });

    const panes = {
      suite: h('div', { className: 'ks-pane' }, [generalView.el, dictDetailsEl]),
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
      patchText(dictSummaryTitleEl, t('settings.suite.dictPanelTitle'));
      patchText(dictSummaryHintEl, t('settings.suite.dictCollapseHint'));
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
      dictTab.refs.refreshLabels();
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
      dictTab.destroy();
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
