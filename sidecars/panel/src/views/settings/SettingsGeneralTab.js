/**
 * @fileoverview Preferences Tab 1: `SettingsGeneralTab.js` ("常规").
 * Manages UI Language (`zh-CN` / `en-US` / `auto`), Theme Accent (`host` + 6 swatches),
 * Panel Font Scale (`sm` / `md` / `lg` / `xl`), Pricing Sync, and Plugin Updates.
 */

import { defineComponent } from '../../core/component.js';
import {
  applyAppearanceToRoot,
  normalizeClientFontScale,
  normalizeClientThemeAccent,
  resolveSettingsModernUi,
} from '../../core/appearance.js';
import { h, patchAttr, patchClasses, patchText } from '../../core/domPatch.js';
import { isWindowOverlayMode } from '../../core/httpClient.js';
import { createSvgIcon } from '../../icons/SvgIcon.js';
import { normalizeI18nLanguage, setI18nLanguage, t } from '../../i18n/index.js';
import {
  fetchSuiteStatus,
  postSuiteAction,
  saveSettingsPatch,
  triggerCloudSync,
} from '../../store/telemetryStore.js';
import {
  createSuiteRangeControl,
  normalizeRunningEffectClient,
  normalizeRunningEffectIntensityClient,
  normalizeRunningEffectRangeClient,
  normalizeThemePresetClient,
} from '../../components/settings/BridgeStatusNotice.js';
import { ThemeColorPicker } from '../../components/settings/ThemeColorPicker.js';
import { CustomSelect } from '../../components/ui/CustomSelect.js';
import { SegmentedControl } from '../../components/ui/SegmentedControl.js';
import { ToggleSwitch } from '../../components/ui/ToggleSwitch.js';
import {
  CURRENCY_META,
  DISPLAY_CURRENCIES,
  normalizeDisplayCurrency,
  normalizeTokenUnitMode,
} from '../../../shared/settings-normalization.mjs';

function getDisplayCurrencyOptions() {
  return [
    { value: 'auto', label: t('settings.gen.currencyAuto') },
    ...DISPLAY_CURRENCIES.filter((code) => code !== 'auto' && CURRENCY_META[code]).map((code) => {
      const m = CURRENCY_META[code];
      return { value: code, label: `${m.code} (${m.symbol})` };
    }),
  ];
}

function getTokenUnitOptions() {
  return [
    { value: 'compact', label: t('settings.gen.tokenUnitCompact') },
    { value: 'cjk', label: t('settings.gen.tokenUnitCjk') },
    { value: 'auto', label: t('settings.gen.tokenUnitAuto') },
  ];
}

function getLanguageOptions() {
  return [
    { value: 'auto', label: t('settings.gen.langAuto') },
    { value: 'zh-CN', label: t('settings.gen.langZh') },
    { value: 'en-US', label: t('settings.gen.langEn') },
  ];
}

function getFontScaleOptions() {
  return [
    { value: 'sm', label: t('settings.gen.fontSm') },
    { value: 'md', label: t('settings.gen.fontMd') },
    { value: 'lg', label: t('settings.gen.fontLg') },
    { value: 'xl', label: t('settings.gen.fontXl') },
  ];
}

function getModernUiOptions() {
  return [
    { value: 'on', label: t('settings.gen.modernUiOn') },
    { value: 'off', label: t('settings.gen.modernUiOff') },
  ];
}

function formatCloudSyncTimeText(tsMs, updatedAt) {
  if (Number(tsMs) > 0) {
    const d = new Date(Number(tsMs));
    const pad = (n) => String(n).padStart(2, '0');
    const timeStr = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return t('settings.gen.syncAt', { time: timeStr });
  }
  if (updatedAt) {
    return t('settings.gen.pubAt', { date: String(updatedAt).slice(0, 10) });
  }
  return t('settings.gen.defaultPricing');
}

export const SettingsGeneralTab = defineComponent({
  name: 'SettingsGeneralTab',
  setup({ props, onCleanup }) {
    let draftLanguage = 'auto';
    let draftDisplayCurrency = 'auto';
    let draftTokenUnitMode = 'compact';
    let draftThemeAccent = 'host';
    let draftFontScale = 'md';
    let draftModernUi = true;
    let latestSettings = null;
    let latestCloudStatus = null;
    let latestFxRates = null;
    let appearanceTimer = null;
    let appearanceSaveSeq = 0;
    let cloudTimer = null;

    const appearanceStatusText = h('span', {
      className: 'text-muted',
      style: 'font-size: var(--fs-md);',
      text: '',
    });
    const cloudStatusMsg = h('span', {
      className: 'text-muted',
      style: 'font-size: var(--fs-md);',
      text: '',
    });

    function showAppearanceFeedback(text, autoClearMs = 1500) {
      if (appearanceTimer) {
        clearTimeout(appearanceTimer);
        appearanceTimer = null;
      }
      patchText(appearanceStatusText, text);
      if (text && autoClearMs > 0) {
        appearanceTimer = setTimeout(() => {
          appearanceTimer = null;
          patchText(appearanceStatusText, '');
        }, autoClearMs);
      }
    }

    function showCloudFeedback(text, autoClearMs = 3500) {
      if (cloudTimer) {
        clearTimeout(cloudTimer);
        cloudTimer = null;
      }
      patchText(cloudStatusMsg, text);
      if (text && autoClearMs > 0) {
        cloudTimer = setTimeout(() => {
          cloudTimer = null;
          patchText(cloudStatusMsg, '');
        }, autoClearMs);
      }
    }

    let suiteTimer = null;
    let suiteLoadedOnce = false;
    let latestSuiteStatus = null;

    const suiteStatusMsg = h('span', {
      className: 'text-muted',
      style: 'font-size: var(--fs-md);',
      text: '',
    });

    function showSuiteFeedback(text, autoClearMs = 2600) {
      if (suiteTimer) {
        clearTimeout(suiteTimer);
        suiteTimer = null;
      }
      patchText(suiteStatusMsg, text);
      if (text && autoClearMs > 0) {
        suiteTimer = setTimeout(() => {
          suiteTimer = null;
          patchText(suiteStatusMsg, '');
        }, autoClearMs);
      }
    }

    // --- Card 0: 库洛米套件 (主题 + 汉化) ---
    const suiteTitleEl = h('span', { text: t('settings.suite.title') });
    const suiteModeBadgeEl = h('span', {
      style:
        'display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;font-size:var(--fs-sm);font-weight:600;border:1px solid var(--accent-primary-border);background:var(--accent-primary-soft);color:var(--accent-primary);margin-left:6px;white-space:nowrap;',
      text: t('settings.suite.modeCdp'),
    });
    const suiteThemeLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.suite.themeLabel'),
    });
    const suitePresetLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.suite.themePresetLabel'),
    });
    const suiteEffectLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.suite.runningEffectLabel'),
    });
    const suiteEffectIntensityLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.suite.runningEffectIntensityLabel'),
    });
    const suiteEffectRangeLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.suite.runningEffectRangeLabel'),
    });
    const suiteInnerFlameLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.suite.innerFlameLabel'),
    });
    const suiteIdleDitherBeamLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.suite.idleDitherBeamLabel'),
    });
    const suiteComposerSnowLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.suite.composerSnowLabel'),
    });
    const suiteI18nLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.suite.i18nLabel'),
    });
    const suiteForceTurboLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.suite.forceTurboLabel'),
      title: t('settings.suite.forceTurboDesc'),
    });

    const getSuiteOnOffOptions = () => [
      { value: 'on', label: t('settings.suite.on') },
      { value: 'off', label: t('settings.suite.off') },
    ];
    const getThemePresetOptions = () => [
      { value: 'kuromi', label: t('settings.suite.presetKuromi') },
      { value: 'claude', label: t('settings.suite.presetClaude') },
      {
        value: 'super-antigravity',
        label: t('settings.suite.presetSuperAgy'),
        meta: t('settings.suite.presetComingSoon'),
        disabled: true,
      },
    ];
    const getRunningEffectOptions = () => [
      { value: 'webgl-flame', label: t('settings.suite.effectWebglFlame') },
      { value: 'embers', label: t('settings.suite.effectEmbers') },
      { value: 'apple-glow', label: t('settings.suite.effectAppleGlow') },
      { value: 'voice-glow', label: t('settings.suite.effectVoiceGlow') },
      { value: 'frosted-rays', label: t('settings.suite.effectFrostedRays') },
      { value: 'off', label: t('settings.suite.effectOff') },
    ];

    function syncSuiteParamRows(themeOn, effect) {
      const showParams = Boolean(themeOn && effect !== 'off');
      patchAttr(suitePresetRow, 'hidden', !themeOn);
      patchAttr(suiteEffectRow, 'hidden', !themeOn);
      patchAttr(suiteEffectIntensityRow, 'hidden', !showParams);
      patchAttr(suiteEffectRangeRow, 'hidden', !showParams);
      patchAttr(suiteInnerFlameRow, 'hidden', !themeOn);
      patchAttr(suiteIdleDitherBeamRow, 'hidden', !themeOn);
      patchAttr(suiteComposerSnowRow, 'hidden', !themeOn);
    }

    function applySuiteStatus(status) {
      if (!status || typeof status !== 'object') return;
      latestSuiteStatus = status;
      const cfg = status.config || {};
      const themeOn = cfg.themeEnabled !== false;
      const preset = normalizeThemePresetClient(cfg.themePreset);
      const effect = normalizeRunningEffectClient(cfg.runningEffect);
      const intensity = normalizeRunningEffectIntensityClient(cfg.runningEffectIntensity);
      const range = normalizeRunningEffectRangeClient(cfg.runningEffectRange);
      if (typeof window !== 'undefined') {
        window.__KUROMI_THEME_PRESET__ = preset;
      }
      suiteThemeSwitch.setProps({
        modelValue: themeOn ? 'on' : 'off',
        options: getSuiteOnOffOptions(),
      });
      suitePresetSelect.setProps({
        ariaLabel: t('settings.suite.themePresetLabel'),
        modelValue: preset,
        options: getThemePresetOptions(),
      });
      suiteEffectSelect.setProps({
        ariaLabel: t('settings.suite.runningEffectLabel'),
        modelValue: effect,
        options: getRunningEffectOptions(),
      });
      suiteEffectIntensityRange.setValue(intensity);
      suiteEffectRangeControl.setValue(range);
      suiteInnerFlameSwitch.setProps({
        ariaLabel: t('settings.suite.innerFlameLabel'),
        modelValue: cfg.innerFlameEnabled !== false ? 'on' : 'off',
        options: getSuiteOnOffOptions(),
      });
      suiteIdleDitherBeamSwitch.setProps({
        ariaLabel: t('settings.suite.idleDitherBeamLabel'),
        modelValue: cfg.idleDitherBeamEnabled === true ? 'on' : 'off',
        options: getSuiteOnOffOptions(),
      });
      suiteComposerSnowSwitch.setProps({
        ariaLabel: t('settings.suite.composerSnowLabel'),
        modelValue: cfg.composerSnowEnabled === true ? 'on' : 'off',
        options: getSuiteOnOffOptions(),
      });
      syncSuiteParamRows(themeOn, effect);
      suiteI18nSwitch.setProps({
        modelValue: cfg.i18nEnabled !== false ? 'on' : 'off',
        options: getSuiteOnOffOptions(),
      });
      suiteForceTurboSwitch.setProps({
        ariaLabel: t('settings.suite.forceTurboLabel'),
        modelValue: cfg.forceTurboEnabled === true ? 'on' : 'off',
        options: getSuiteOnOffOptions(),
      });
      patchText(suiteModeBadgeEl, t('settings.suite.modeCdp'));
      props?.onSuiteStatusChange?.(status);
    }

    async function loadSuiteStatus() {
      try {
        const res = await fetchSuiteStatus();
        if (res) applySuiteStatus(res);
        return res;
      } catch {
        // 静默忽略早期未就绪错误
        return null;
      }
    }

    const suiteThemeSwitch = SegmentedControl({
      ariaLabel: t('settings.suite.themeLabel'),
      modelValue: 'on',
      options: getSuiteOnOffOptions(),
      onUpdateModelValue: async (val) => {
        const enabled = val !== 'off';
        suiteThemeSwitch.setValue(enabled ? 'on' : 'off');
        const curEffect = normalizeRunningEffectClient(latestSuiteStatus?.config?.runningEffect);
        syncSuiteParamRows(enabled, curEffect);
        showSuiteFeedback(t('settings.saving'), 0);
        try {
          const res = await postSuiteAction({ action: 'setConfig', themeEnabled: enabled });
          applySuiteStatus(res);
          showSuiteFeedback(
            t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
            2000
          );
        } catch (err) {
          showSuiteFeedback(err?.message || t('settings.saveFailed'), 2800);
        }
      },
    });

    const suitePresetSelect = CustomSelect({
      ariaLabel: t('settings.suite.themePresetLabel'),
      modelValue: 'kuromi',
      options: getThemePresetOptions(),
      onUpdateModelValue: async (val) => {
        const nextPreset = normalizeThemePresetClient(val);
        suitePresetSelect.setProps({ modelValue: nextPreset });
        if (typeof window !== 'undefined') window.__KUROMI_THEME_PRESET__ = nextPreset;
        showSuiteFeedback(t('settings.saving'), 0);
        try {
          const res = await postSuiteAction({ action: 'setConfig', themePreset: nextPreset });
          applySuiteStatus(res);
          showSuiteFeedback(
            t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
            2000
          );
        } catch (err) {
          showSuiteFeedback(err?.message || t('settings.saveFailed'), 2800);
        }
      },
    });

    const suiteEffectSelect = CustomSelect({
      ariaLabel: t('settings.suite.runningEffectLabel'),
      modelValue: 'webgl-flame',
      options: getRunningEffectOptions(),
      onUpdateModelValue: async (val) => {
        const nextEffect = normalizeRunningEffectClient(val);
        suiteEffectSelect.setProps({ modelValue: nextEffect });
        const themeOn = latestSuiteStatus?.config?.themeEnabled !== false;
        syncSuiteParamRows(themeOn, nextEffect);
        showSuiteFeedback(t('settings.saving'), 0);
        try {
          const res = await postSuiteAction({ action: 'setConfig', runningEffect: nextEffect });
          applySuiteStatus(res);
          showSuiteFeedback(
            t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
            2000
          );
        } catch (err) {
          showSuiteFeedback(err?.message || t('settings.saveFailed'), 2800);
        }
      },
    });

    const suiteEffectIntensityRange = createSuiteRangeControl({
      min: 0.3,
      max: 1.6,
      step: 0.05,
      value: 1.0,
      ariaLabel: t('settings.suite.runningEffectIntensityLabel'),
      formatValue: (v) => v.toFixed(2),
      onCommit: async (nextVal) => {
        showSuiteFeedback(t('settings.saving'), 0);
        try {
          const res = await postSuiteAction({
            action: 'setConfig',
            runningEffectIntensity: nextVal,
          });
          applySuiteStatus(res);
          showSuiteFeedback(
            t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
            2000
          );
        } catch (err) {
          showSuiteFeedback(err?.message || t('settings.saveFailed'), 2800);
        }
      },
    });

    const suiteEffectRangeControl = createSuiteRangeControl({
      min: 140,
      max: 360,
      step: 5,
      value: 220,
      ariaLabel: t('settings.suite.runningEffectRangeLabel'),
      formatValue: (v) => `${Math.round(v)}px`,
      onCommit: async (nextVal) => {
        showSuiteFeedback(t('settings.saving'), 0);
        try {
          const res = await postSuiteAction({
            action: 'setConfig',
            runningEffectRange: nextVal,
          });
          applySuiteStatus(res);
          showSuiteFeedback(
            t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
            2000
          );
        } catch (err) {
          showSuiteFeedback(err?.message || t('settings.saveFailed'), 2800);
        }
      },
    });

    const suiteInnerFlameSwitch = SegmentedControl({
      ariaLabel: t('settings.suite.innerFlameLabel'),
      modelValue: 'on',
      options: getSuiteOnOffOptions(),
      onUpdateModelValue: async (val) => {
        const enabled = val !== 'off';
        suiteInnerFlameSwitch.setValue(enabled ? 'on' : 'off');
        showSuiteFeedback(t('settings.saving'), 0);
        try {
          const res = await postSuiteAction({ action: 'setConfig', innerFlameEnabled: enabled });
          applySuiteStatus(res);
          showSuiteFeedback(
            t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
            2000
          );
        } catch (err) {
          showSuiteFeedback(err?.message || t('settings.saveFailed'), 2800);
        }
      },
    });

    const suiteIdleDitherBeamSwitch = SegmentedControl({
      ariaLabel: t('settings.suite.idleDitherBeamLabel'),
      modelValue: 'off',
      options: getSuiteOnOffOptions(),
      onUpdateModelValue: async (val) => {
        const enabled = val !== 'off';
        suiteIdleDitherBeamSwitch.setValue(enabled ? 'on' : 'off');
        showSuiteFeedback(t('settings.saving'), 0);
        try {
          const res = await postSuiteAction({ action: 'setConfig', idleDitherBeamEnabled: enabled });
          applySuiteStatus(res);
          showSuiteFeedback(
            t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
            2000
          );
        } catch (err) {
          showSuiteFeedback(err?.message || t('settings.saveFailed'), 2800);
        }
      },
    });

    const suiteComposerSnowSwitch = SegmentedControl({
      ariaLabel: t('settings.suite.composerSnowLabel'),
      modelValue: 'off',
      options: getSuiteOnOffOptions(),
      onUpdateModelValue: async (val) => {
        const enabled = val !== 'off';
        suiteComposerSnowSwitch.setValue(enabled ? 'on' : 'off');
        showSuiteFeedback(t('settings.saving'), 0);
        try {
          const res = await postSuiteAction({ action: 'setConfig', composerSnowEnabled: enabled });
          applySuiteStatus(res);
          showSuiteFeedback(
            t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
            2000
          );
        } catch (err) {
          showSuiteFeedback(err?.message || t('settings.saveFailed'), 2800);
        }
      },
    });

    const suiteI18nSwitch = SegmentedControl({
      ariaLabel: t('settings.suite.i18nLabel'),
      modelValue: 'on',
      options: getSuiteOnOffOptions(),
      onUpdateModelValue: async (val) => {
        const enabled = val !== 'off';
        suiteI18nSwitch.setValue(enabled ? 'on' : 'off');
        showSuiteFeedback(t('settings.saving'), 0);
        try {
          const res = await postSuiteAction({ action: 'setConfig', i18nEnabled: enabled });
          applySuiteStatus(res);
          showSuiteFeedback(
            t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
            2000
          );
        } catch (err) {
          showSuiteFeedback(err?.message || t('settings.saveFailed'), 2800);
        }
      },
    });

    const suiteForceTurboSwitch = SegmentedControl({
      ariaLabel: t('settings.suite.forceTurboLabel'),
      modelValue: 'off',
      options: getSuiteOnOffOptions(),
      onUpdateModelValue: async (val) => {
        const enabled = val === 'on';
        suiteForceTurboSwitch.setValue(enabled ? 'on' : 'off');
        showSuiteFeedback(t('settings.saving'), 0);
        try {
          const res = await postSuiteAction({ action: 'setConfig', forceTurboEnabled: enabled });
          applySuiteStatus(res);
          showSuiteFeedback(
            t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
            2000
          );
        } catch (err) {
          showSuiteFeedback(err?.message || t('settings.saveFailed'), 2800);
        }
      },
    });

    const suiteReloadBtnText = h('span', { text: t('settings.suite.reloadBtn') });
    const suiteReloadBtn = h(
      'button',
      {
        type: 'button',
        className: 'btn-primary',
        onClick: async () => {
          patchAttr(suiteReloadBtn, 'disabled', true);
          patchText(suiteReloadBtnText, t('settings.suite.reloadingBtn'));
          showSuiteFeedback(t('settings.suite.reloadingBtn'), 0);
          try {
            const res = await postSuiteAction({ action: 'reload' });
            applySuiteStatus(res);
            showSuiteFeedback(
              t('settings.suite.reloadedMsg', { count: res?.reloadedCount ?? 0 }),
              2500
            );
          } catch (err) {
            showSuiteFeedback(err?.message || t('settings.saveFailed'), 3500);
          } finally {
            patchAttr(suiteReloadBtn, 'disabled', false);
            patchText(suiteReloadBtnText, t('settings.suite.reloadBtn'));
          }
        },
      },
      [createSvgIcon('refresh', { size: 12 }), suiteReloadBtnText]
    );

    const suitePresetRow = h('div', { className: 'form-row' }, [
      suitePresetLabelEl,
      suitePresetSelect.el,
    ]);
    const suiteEffectRow = h('div', { className: 'form-row' }, [
      suiteEffectLabelEl,
      suiteEffectSelect.el,
    ]);
    const suiteEffectIntensityRow = h('div', { className: 'form-row' }, [
      suiteEffectIntensityLabelEl,
      suiteEffectIntensityRange.el,
    ]);
    const suiteEffectRangeRow = h('div', { className: 'form-row' }, [
      suiteEffectRangeLabelEl,
      suiteEffectRangeControl.el,
    ]);
    const suiteInnerFlameRow = h('div', { className: 'form-row' }, [
      suiteInnerFlameLabelEl,
      suiteInnerFlameSwitch.el,
    ]);
    const suiteIdleDitherBeamRow = h('div', { className: 'form-row' }, [
      suiteIdleDitherBeamLabelEl,
      suiteIdleDitherBeamSwitch.el,
    ]);
    const suiteComposerSnowRow = h('div', { className: 'form-row' }, [
      suiteComposerSnowLabelEl,
      suiteComposerSnowSwitch.el,
    ]);

    const suiteForceTurboRow = h(
      'div',
      { className: 'form-row', title: t('settings.suite.forceTurboDesc') },
      [suiteForceTurboLabelEl, suiteForceTurboSwitch.el]
    );

    const kuromiSuitePanel = h('section', { className: 'panel' }, [
      h('div', { className: 'panel-header' }, [
        h('span', { className: 'panel-title' }, [
          createSvgIcon('bolt', { size: 13 }),
          suiteTitleEl,
          suiteModeBadgeEl,
        ]),
        suiteStatusMsg,
      ]),
      h('div', { className: 'form-row' }, [suiteThemeLabelEl, suiteThemeSwitch.el]),
      suitePresetRow,
      suiteEffectRow,
      suiteEffectIntensityRow,
      suiteEffectRangeRow,
      suiteInnerFlameRow,
      suiteIdleDitherBeamRow,
      suiteComposerSnowRow,
      h('div', { className: 'form-row' }, [suiteI18nLabelEl, suiteI18nSwitch.el]),
      suiteForceTurboRow,
      h('div', { className: 'cloud-actions-row' }, [suiteReloadBtn]),
    ]);

    // --- Card 1: 界面与外观 ---
    const appearanceTitleEl = h('span', { text: t('settings.gen.appearanceTitle') });
    const langLabelEl = h('span', { className: 'form-label', text: t('settings.gen.language') });
    const currencyLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.gen.currencyLabel'),
    });
    const currencyHintEl = h('span', {
      className: 'settings-hint-text',
      text: t('settings.gen.fxFallback'),
    });
    const tokenUnitLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.gen.tokenUnitLabel'),
    });
    const tokenUnitHintEl = h('span', {
      className: 'settings-hint-text',
      text: t('settings.gen.tokenUnitHint'),
    });
    const accentLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.gen.themeAccent'),
    });
    const fontLabelEl = h('span', { className: 'form-label', text: t('settings.gen.fontScale') });
    const fontHintEl = h('span', {
      className: 'settings-hint-text',
      text: t('settings.gen.fontHint'),
    });
    const modernUiLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.gen.modernUi'),
    });
    const modernUiHintEl = h('span', {
      className: 'settings-hint-text',
      text: t('settings.gen.modernUiHint'),
    });

    const languageSwitch = SegmentedControl({
      ariaLabel: t('settings.gen.language'),
      modelValue: draftLanguage,
      options: getLanguageOptions(),
      onUpdateModelValue: async (val) => {
        const nextLang = normalizeI18nLanguage(val);
        draftLanguage = nextLang;
        setI18nLanguage(nextLang);
        languageSwitch.setValue(nextLang);
        const saveToken = ++appearanceSaveSeq;
        showAppearanceFeedback(t('settings.saving'), 0);
        try {
          await saveSettingsPatch({ language: nextLang });
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saved'), 1500);
          }
        } catch {
          if (latestSettings) renderSettings(latestSettings);
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saveFailed'), 2500);
          }
        }
      },
    });

    const currencySelect = CustomSelect({
      ariaLabel: t('settings.gen.currencyLabel'),
      modelValue: draftDisplayCurrency,
      options: getDisplayCurrencyOptions(),
      onUpdateModelValue: async (val) => {
        const nextCur = normalizeDisplayCurrency(val);
        draftDisplayCurrency = nextCur;
        currencySelect.setProps({ modelValue: nextCur });
        const saveToken = ++appearanceSaveSeq;
        showAppearanceFeedback(t('settings.saving'), 0);
        try {
          await saveSettingsPatch({ displayCurrency: nextCur });
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saved'), 1500);
          }
        } catch {
          if (latestSettings) renderSettings(latestSettings);
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saveFailed'), 2500);
          }
        }
      },
    });

    const tokenUnitSelect = CustomSelect({
      ariaLabel: t('settings.gen.tokenUnitLabel'),
      modelValue: draftTokenUnitMode,
      options: getTokenUnitOptions(),
      onUpdateModelValue: async (val) => {
        const nextUnit = normalizeTokenUnitMode(val);
        draftTokenUnitMode = nextUnit;
        tokenUnitSelect.setProps({ modelValue: nextUnit });
        const saveToken = ++appearanceSaveSeq;
        showAppearanceFeedback(t('settings.saving'), 0);
        try {
          await saveSettingsPatch({ tokenUnitMode: nextUnit });
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saved'), 1500);
          }
        } catch {
          if (latestSettings) renderSettings(latestSettings);
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saveFailed'), 2500);
          }
        }
      },
    });

    const themeColorPicker = ThemeColorPicker({
      modelValue: draftThemeAccent,
      onUpdateModelValue: async (val) => {
        const nextAccent = normalizeClientThemeAccent(val);
        draftThemeAccent = nextAccent;
        themeColorPicker.refs.setValue(nextAccent);
        const saveToken = ++appearanceSaveSeq;
        showAppearanceFeedback(t('settings.saving'), 0);
        try {
          await saveSettingsPatch({ themeAccent: nextAccent });
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saved'), 1500);
          }
        } catch {
          if (latestSettings) renderSettings(latestSettings);
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saveFailed'), 2500);
          }
        }
      },
    });

    const fontScaleSwitch = SegmentedControl({
      ariaLabel: t('settings.gen.fontScale'),
      modelValue: draftFontScale,
      options: getFontScaleOptions(),
      onUpdateModelValue: async (val) => {
        const nextScale = normalizeClientFontScale(val);
        draftFontScale = nextScale;
        fontScaleSwitch.setValue(nextScale);
        const saveToken = ++appearanceSaveSeq;
        showAppearanceFeedback(t('settings.saving'), 0);
        try {
          await saveSettingsPatch({ fontScale: nextScale });
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saved'), 1500);
          }
          props.onLayoutChange?.();
        } catch {
          if (latestSettings) renderSettings(latestSettings);
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saveFailed'), 2500);
          }
        }
      },
    });

    const modernUiSwitch = ToggleSwitch({
      ariaLabelKey: 'settings.gen.modernUi',
      preset: 'modernUi',
      modelValue: 'on',
      onUpdateModelValue: async (val) => {
        const nextModernUi = val !== 'off';
        draftModernUi = nextModernUi;
        modernUiSwitch.setValue(nextModernUi ? 'on' : 'off');
        if (!isWindowOverlayMode() && typeof document !== 'undefined' && document.documentElement) {
          applyAppearanceToRoot(
            document.documentElement,
            {
              ...(latestSettings || {}),
              themeAccent: draftThemeAccent,
              fontScale: draftFontScale,
              modernUi: nextModernUi,
              experimentalModernUi: nextModernUi,
            },
            { includeFontScale: true }
          );
        }
        const saveToken = ++appearanceSaveSeq;
        showAppearanceFeedback(t('settings.saving'), 0);
        try {
          await saveSettingsPatch({ modernUi: nextModernUi });
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saved'), 1500);
          }
          props.onLayoutChange?.();
        } catch {
          if (latestSettings) renderSettings(latestSettings);
          if (saveToken === appearanceSaveSeq) {
            showAppearanceFeedback(t('settings.saveFailed'), 2500);
          }
        }
      },
    });

    const appearancePanel = h('section', { className: 'panel' }, [
      h('div', { className: 'panel-header' }, [
        h('span', { className: 'panel-title' }, [
          createSvgIcon('sliders', { size: 13 }),
          appearanceTitleEl,
        ]),
        appearanceStatusText,
      ]),
      h('div', { className: 'form-row' }, [langLabelEl, languageSwitch.el]),
      h('div', { className: 'form-row' }, [currencyLabelEl, currencySelect.el, currencyHintEl]),
      h('div', { className: 'form-row' }, [tokenUnitLabelEl, tokenUnitSelect.el, tokenUnitHintEl]),
      h('div', { className: 'form-row' }, [accentLabelEl, themeColorPicker.el]),
      h('div', { className: 'form-row' }, [fontLabelEl, fontScaleSwitch.el, fontHintEl]),
      h('div', { className: 'form-row' }, [modernUiLabelEl, modernUiSwitch.el, modernUiHintEl]),
    ]);

    // --- Card 2: 价格表 ---
    const updateTitleEl = h('span', { text: t('settings.gen.updateTitle') });
    const pricingCellLabelEl = h('span', {
      className: 'cell-label',
      text: t('settings.gen.pricingLabel'),
    });

    const pricingCountVal = h('strong', { className: 'cell-value', text: '—' });
    const pricingSyncSub = h('span', { className: 'cell-sub', text: t('quota.loading') });

    const syncPricingBtnText = h('span', { text: t('settings.gen.syncBtn') });
    const syncPricingBtn = h(
      'button',
      {
        type: 'button',
        className: 'btn-secondary',
        onClick: async () => {
          patchAttr(syncPricingBtn, 'disabled', true);
          patchText(syncPricingBtnText, t('settings.gen.syncingBtn'));
          showCloudFeedback(t('settings.gen.syncingMsg'), 0);
          try {
            const res = await triggerCloudSync();
            const cs = res?.cloudStatus;
            if (res?.ok && cs) {
              showCloudFeedback(t('settings.gen.syncedMsg', { count: cs.modelCount }), 3500);
            } else {
              showCloudFeedback(cs?.lastSyncError || t('settings.gen.syncFallbackMsg'), 4500);
            }
          } catch (err) {
            showCloudFeedback(err?.message || t('settings.gen.syncFallbackMsg'), 4500);
          } finally {
            patchAttr(syncPricingBtn, 'disabled', false);
            patchText(syncPricingBtnText, t('settings.gen.syncBtn'));
          }
        },
      },
      [createSvgIcon('refresh', { size: 12 }), syncPricingBtnText]
    );

    const cloudPanel = h('section', { className: 'panel' }, [
      h('div', { className: 'panel-header' }, [
        h('span', { className: 'panel-title' }, [
          createSvgIcon('bolt', { size: 13 }),
          updateTitleEl,
        ]),
        cloudStatusMsg,
      ]),
      h('div', { className: 'matrix-cell' }, [
        pricingCellLabelEl,
        pricingCountVal,
        pricingSyncSub,
      ]),
      h('div', { className: 'cloud-actions-row' }, [syncPricingBtn]),
    ]);

    const rootEl = h('div', { className: 'settings-tab-stack' }, [
      kuromiSuitePanel,
      appearancePanel,
      cloudPanel,
    ]);

    function renderSettings(settings, windowBridge = null, hostPlatform = 'win32') {
      if (!settings) return;
      latestSettings = settings;
      if (!suiteLoadedOnce) {
        suiteLoadedOnce = true;
        void loadSuiteStatus();
      }
      draftLanguage = normalizeI18nLanguage(settings.language);
      draftDisplayCurrency = normalizeDisplayCurrency(settings.displayCurrency);
      draftTokenUnitMode = normalizeTokenUnitMode(settings.tokenUnitMode);
      draftThemeAccent = normalizeClientThemeAccent(settings.themeAccent);
      draftFontScale = normalizeClientFontScale(settings.fontScale);
      draftModernUi = resolveSettingsModernUi(settings);

      languageSwitch.setProps({
        modelValue: draftLanguage,
        options: getLanguageOptions(),
      });
      currencySelect.setProps({
        ariaLabel: t('settings.gen.currencyLabel'),
        modelValue: draftDisplayCurrency,
        options: getDisplayCurrencyOptions(),
      });
      tokenUnitSelect.setProps({
        ariaLabel: t('settings.gen.tokenUnitLabel'),
        modelValue: draftTokenUnitMode,
        options: getTokenUnitOptions(),
      });
      themeColorPicker.refs.setValue(draftThemeAccent);
      fontScaleSwitch.setProps({
        modelValue: draftFontScale,
        options: getFontScaleOptions(),
      });
      modernUiSwitch.setProps({
        modelValue: draftModernUi ? 'on' : 'off',
      });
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
        patchText(currencyHintEl, t('settings.gen.fxLive', { time: ts }));
      } else {
        patchText(currencyHintEl, t('settings.gen.fxFallback'));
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
      patchText(pricingCountVal, t('settings.gen.modelCount', { count: cs.modelCount || 0 }));
      patchText(
        pricingSyncSub,
        `${srcLabel} · ${formatCloudSyncTimeText(cs.lastSyncedAtMs, cs.catalogUpdatedAt)}`
      );
    }

    function refreshLabels() {
      patchText(suiteTitleEl, t('settings.suite.title'));
      patchText(suiteThemeLabelEl, t('settings.suite.themeLabel'));
      patchText(suitePresetLabelEl, t('settings.suite.themePresetLabel'));
      patchText(suiteEffectLabelEl, t('settings.suite.runningEffectLabel'));
      patchText(suiteEffectIntensityLabelEl, t('settings.suite.runningEffectIntensityLabel'));
      suiteEffectIntensityRange.setAriaLabel(t('settings.suite.runningEffectIntensityLabel'));
      patchText(suiteEffectRangeLabelEl, t('settings.suite.runningEffectRangeLabel'));
      suiteEffectRangeControl.setAriaLabel(t('settings.suite.runningEffectRangeLabel'));
      patchText(suiteInnerFlameLabelEl, t('settings.suite.innerFlameLabel'));
      patchText(suiteIdleDitherBeamLabelEl, t('settings.suite.idleDitherBeamLabel'));
      patchText(suiteComposerSnowLabelEl, t('settings.suite.composerSnowLabel'));
      patchText(suiteI18nLabelEl, t('settings.suite.i18nLabel'));
      patchText(suiteForceTurboLabelEl, t('settings.suite.forceTurboLabel'));
      patchAttr(suiteForceTurboLabelEl, 'title', t('settings.suite.forceTurboDesc'));
      patchAttr(suiteForceTurboRow, 'title', t('settings.suite.forceTurboDesc'));
      if (!suiteReloadBtn.hasAttribute('disabled')) {
        patchText(suiteReloadBtnText, t('settings.suite.reloadBtn'));
      }
      if (latestSuiteStatus) {
        applySuiteStatus(latestSuiteStatus);
      } else {
        suiteThemeSwitch.setProps({ modelValue: 'on', options: getSuiteOnOffOptions() });
        suitePresetSelect.setProps({
          ariaLabel: t('settings.suite.themePresetLabel'),
          modelValue: 'kuromi',
          options: getThemePresetOptions(),
        });
        suiteEffectSelect.setProps({
          ariaLabel: t('settings.suite.runningEffectLabel'),
          modelValue: 'webgl-flame',
          options: getRunningEffectOptions(),
        });
        suiteInnerFlameSwitch.setProps({
          ariaLabel: t('settings.suite.innerFlameLabel'),
          modelValue: 'on',
          options: getSuiteOnOffOptions(),
        });
        suiteIdleDitherBeamSwitch.setProps({
          ariaLabel: t('settings.suite.idleDitherBeamLabel'),
          modelValue: 'off',
          options: getSuiteOnOffOptions(),
        });
        suiteComposerSnowSwitch.setProps({
          ariaLabel: t('settings.suite.composerSnowLabel'),
          modelValue: 'off',
          options: getSuiteOnOffOptions(),
        });
        suiteI18nSwitch.setProps({ modelValue: 'on', options: getSuiteOnOffOptions() });
        suiteForceTurboSwitch.setProps({
          ariaLabel: t('settings.suite.forceTurboLabel'),
          modelValue: 'off',
          options: getSuiteOnOffOptions(),
        });
        patchText(suiteModeBadgeEl, t('settings.suite.modeCdp'));
      }
      patchText(appearanceTitleEl, t('settings.gen.appearanceTitle'));
      patchText(langLabelEl, t('settings.gen.language'));
      patchText(currencyLabelEl, t('settings.gen.currencyLabel'));
      renderFxStatus(latestFxRates);
      patchText(tokenUnitLabelEl, t('settings.gen.tokenUnitLabel'));
      patchText(tokenUnitHintEl, t('settings.gen.tokenUnitHint'));
      patchText(accentLabelEl, t('settings.gen.themeAccent'));
      patchText(fontLabelEl, t('settings.gen.fontScale'));
      patchText(fontHintEl, t('settings.gen.fontHint'));
      patchText(modernUiLabelEl, t('settings.gen.modernUi'));
      patchText(modernUiHintEl, t('settings.gen.modernUiHint'));
      patchText(updateTitleEl, t('settings.gen.updateTitle'));
      patchText(pricingCellLabelEl, t('settings.gen.pricingLabel'));
      if (!syncPricingBtn.hasAttribute('disabled')) {
        patchText(syncPricingBtnText, t('settings.gen.syncBtn'));
      }
      languageSwitch.setProps({
        modelValue: draftLanguage,
        options: getLanguageOptions(),
      });
      currencySelect.setProps({
        ariaLabel: t('settings.gen.currencyLabel'),
        modelValue: draftDisplayCurrency,
        options: getDisplayCurrencyOptions(),
      });
      tokenUnitSelect.setProps({
        ariaLabel: t('settings.gen.tokenUnitLabel'),
        modelValue: draftTokenUnitMode,
        options: getTokenUnitOptions(),
      });
      themeColorPicker.refs.refreshLabels();
      fontScaleSwitch.setProps({
        modelValue: draftFontScale,
        options: getFontScaleOptions(),
      });
      modernUiSwitch.setProps({
        modelValue: draftModernUi ? 'on' : 'off',
      });
      if (latestCloudStatus) {
        renderCloudStatus(latestCloudStatus);
      } else {
        patchText(pricingSyncSub, t('quota.loading'));
      }
    }

    onCleanup(() => {
      if (suiteTimer) clearTimeout(suiteTimer);
      if (appearanceTimer) clearTimeout(appearanceTimer);
      if (cloudTimer) clearTimeout(cloudTimer);
      suiteThemeSwitch.destroy();
      suitePresetSelect.destroy();
      suiteEffectSelect.destroy();
      suiteInnerFlameSwitch.destroy();
      suiteComposerSnowSwitch.destroy();
      suiteI18nSwitch.destroy();
      suiteForceTurboSwitch.destroy();
      languageSwitch.destroy();
      currencySelect.destroy();
      tokenUnitSelect.destroy();
      themeColorPicker.destroy();
      fontScaleSwitch.destroy();
      modernUiSwitch.destroy();
    });

    return {
      el: rootEl,
      refs: {
        languageSwitch,
        currencySelect,
        themeColorPicker,
        fontScaleSwitch,
        modernUiSwitch,
        syncPricingBtn,
        renderSettings,
        renderFxStatus,
        renderCloudStatus,
        refreshLabels,
        loadSuiteStatus,
        applySuiteStatus,
      },
    };
  },
});
