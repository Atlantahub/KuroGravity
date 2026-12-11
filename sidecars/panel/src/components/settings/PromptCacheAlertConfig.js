/**
 * @fileoverview Main Session Prompt Cache Expiry Alert Configuration Component (`PromptCacheAlertConfig.js`).
 * Integrated natively into KuroGravity SettingsOtherTab with Kuromi / Claude theme tokens.
 */

import { defineComponent } from '../../core/component.js';
import { h, patchAttr, patchClasses, patchText } from '../../core/domPatch.js';
import { createSvgIcon } from '../../icons/SvgIcon.js';
import { t } from '../../i18n/index.js';
import { CustomSelect } from '../ui/CustomSelect.js';
import { ToggleSwitch } from '../ui/ToggleSwitch.js';
import {
  DEFAULT_PROMPT_CACHE_FAMILY_TTL_SEC,
  DEFAULT_PROMPT_CACHE_MIN_CONTEXT_PCT,
  DEFAULT_PROMPT_CACHE_WARN_BEFORE_SEC,
  PROMPT_CACHE_FAMILIES,
  PROMPT_CACHE_MIN_CONTEXT_PCT_PRESETS,
  PROMPT_CACHE_TTL_PRESET_SECONDS,
  PROMPT_CACHE_WARN_BEFORE_PRESETS,
  normalizePromptCacheAlertEnabled,
  normalizePromptCacheDesktopNotify,
  normalizePromptCacheFamilyName,
  normalizePromptCacheFamilyTtlSec,
  normalizePromptCacheMinContextPct,
  normalizePromptCacheModelTtlSec,
  normalizePromptCacheOverlayAlert,
  normalizePromptCacheWarnBeforeSec,
} from '../../../shared/settings-normalization.mjs';

function inferModelGroupFamily(model) {
  const combined = `${model?.id || ''} ${model?.label || ''}`.toLowerCase();
  if (/claude|anthropic|opus|sonnet|haiku|fable/.test(combined)) return 'Claude';
  if (/gpt|openai|\bo[134](?:[-_\s]|$)/.test(combined)) return 'GPT';
  if (/gemini|carbon|argon|neon|hydrogen|helix|flash|orchestrator|nano-banana/.test(combined)) {
    return 'Gemini';
  }
  return normalizePromptCacheFamilyName(model?.family);
}

function formatTtlDurationLabel(sec) {
  const n = Number(sec || 0);
  if (n <= 0) return t('settings.oth.promptCacheTtlOff');
  if (n % 60 === 0) {
    return t('settings.oth.promptCacheTtlMinutes', { count: Math.round(n / 60) });
  }
  return t('settings.oth.promptCacheTtlSeconds', { count: Math.round(n) });
}

function getFamilyDisplayLabel(family) {
  if (family === 'Other') return t('settings.oth.promptCacheFamilyOther');
  return t('settings.oth.promptCacheFamilyDefault', { family });
}

export const PromptCacheAlertConfig = defineComponent({
  name: 'PromptCacheAlertConfig',
  setup({ getProps, onCleanup }) {
    let availableModels = [];
    let draftEnabled = false;
    let draftMinContextPct = DEFAULT_PROMPT_CACHE_MIN_CONTEXT_PCT;
    let draftWarnBeforeSec = DEFAULT_PROMPT_CACHE_WARN_BEFORE_SEC;
    let draftOverlayAlert = true;
    let draftDesktopNotify = false;
    let draftFamilyTtlSec = { ...DEFAULT_PROMPT_CACHE_FAMILY_TTL_SEC };
    let draftModelTtlSec = {};
    let selectedTargetKey = 'family:Claude';
    let isExpanded = false;

    const savePatch = async (patch) => {
      const fn = getProps?.()?.onSavePatch;
      if (typeof fn === 'function') {
        await fn(patch);
      }
    };

    const toggleLabelEl = h('span', {
      className: 'settings-action-title',
      text: t('settings.oth.promptCacheAlertLabel'),
    });
    const toggleDescEl = h('span', {
      className: 'settings-action-desc',
      text: t('settings.oth.promptCacheAlertDesc'),
    });
    const expandBtnTextEl = h('span', { text: t('settings.oth.promptCacheExpandBtn') });
    const expandChevronEl = createSvgIcon('chevron-down', { size: 11 });
    const expandBtn = h(
      'button',
      {
        type: 'button',
        className: 'btn-secondary prompt-cache-expand-btn',
        'aria-expanded': 'false',
        hidden: true,
        onClick: (e) => {
          e?.stopPropagation?.();
          if (!draftEnabled) return;
          isExpanded = !isExpanded;
          renderControls();
          getProps?.()?.onLayoutChange?.();
        },
      },
      [expandBtnTextEl, expandChevronEl]
    );
    const enableToggle = ToggleSwitch({
      modelValue: 'off',
      ariaLabelKey: 'settings.oth.promptCacheAlertLabel',
      preset: 'enable',
      onUpdateModelValue: async (val) => {
        const nextEnabled = val === 'on';
        draftEnabled = nextEnabled;
        if (!nextEnabled) isExpanded = false;
        else isExpanded = true;
        renderControls();
        getProps?.()?.onLayoutChange?.();
        await savePatch({ promptCacheAlertEnabled: nextEnabled });
      },
    });
    const masterRowEl = h('div', { className: 'settings-action-block' }, [
      h('div', { className: 'settings-action-info' }, [toggleLabelEl, toggleDescEl]),
      h('div', { className: 'prompt-cache-master-actions' }, [expandBtn, enableToggle.el]),
    ]);

    const minCtxLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.oth.promptCacheMinCtxLabel'),
    });
    const minCtxSelect = CustomSelect({
      modelValue: String(DEFAULT_PROMPT_CACHE_MIN_CONTEXT_PCT),
      icon: 'layers',
      options: [],
      onUpdateModelValue: async (val) => {
        draftMinContextPct = normalizePromptCacheMinContextPct(val);
        renderControls();
        await savePatch({ promptCacheMinContextPct: draftMinContextPct });
      },
    });

    const warnBeforeLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.oth.promptCacheWarnBeforeLabel'),
    });
    const warnBeforeSelect = CustomSelect({
      modelValue: String(DEFAULT_PROMPT_CACHE_WARN_BEFORE_SEC),
      icon: 'clock',
      options: [],
      onUpdateModelValue: async (val) => {
        draftWarnBeforeSec = normalizePromptCacheWarnBeforeSec(val);
        renderControls();
        await savePatch({ promptCacheWarnBeforeSec: draftWarnBeforeSec });
      },
    });

    const overlayAlertLabelEl = h('span', {
      className: 'settings-action-title',
      text: t('settings.oth.promptCacheOverlayAlertLabel'),
    });
    const overlayAlertDescEl = h('span', {
      className: 'settings-action-desc',
      text: t('settings.oth.promptCacheOverlayAlertDesc'),
    });
    const overlayAlertToggle = ToggleSwitch({
      modelValue: 'on',
      ariaLabelKey: 'settings.oth.promptCacheOverlayAlertLabel',
      preset: 'enable',
      onUpdateModelValue: async (val) => {
        draftOverlayAlert = val === 'on';
        renderControls();
        await savePatch({ promptCacheOverlayAlert: draftOverlayAlert });
      },
    });

    const desktopNotifyLabelEl = h('span', {
      className: 'settings-action-title',
      text: t('settings.oth.promptCacheDesktopNotifyLabel'),
    });
    const desktopNotifyDescEl = h('span', {
      className: 'settings-action-desc',
      text: t('settings.oth.promptCacheDesktopNotifyDesc'),
    });
    const desktopNotifyToggle = ToggleSwitch({
      modelValue: 'off',
      ariaLabelKey: 'settings.oth.promptCacheDesktopNotifyLabel',
      preset: 'enable',
      onUpdateModelValue: async (val) => {
        draftDesktopNotify = val === 'on';
        renderControls();
        await savePatch({ promptCacheDesktopNotify: draftDesktopNotify });
      },
    });

    const targetLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.oth.promptCacheModelTargetLabel'),
    });
    const targetSelect = CustomSelect({
      modelValue: selectedTargetKey,
      icon: 'sparkles',
      options: [],
      onUpdateModelValue: (val) => {
        selectedTargetKey = String(val || 'family:Claude');
        renderControls();
      },
    });

    const ttlLabelEl = h('span', {
      className: 'form-label',
      text: t('settings.oth.promptCacheTtlLabel'),
    });
    const ttlSelect = CustomSelect({
      modelValue: '300',
      icon: 'clock',
      options: [],
      onUpdateModelValue: async (val) => {
        const strVal = String(val ?? '');
        if (selectedTargetKey.startsWith('family:')) {
          const fam = selectedTargetKey.slice(7);
          const nextFamily = { ...draftFamilyTtlSec, [fam]: Number(strVal) || 0 };
          draftFamilyTtlSec = normalizePromptCacheFamilyTtlSec(nextFamily);
          renderControls();
          await savePatch({ promptCacheFamilyTtlSec: draftFamilyTtlSec });
        } else if (selectedTargetKey.startsWith('modelKey:')) {
          const mKey = selectedTargetKey.slice(9);
          const nextModel = { ...draftModelTtlSec };
          if (strVal === 'inherit') {
            delete nextModel[mKey];
          } else {
            nextModel[mKey] = Number(strVal) || 0;
          }
          draftModelTtlSec = normalizePromptCacheModelTtlSec(nextModel);
          renderControls();
          await savePatch({ promptCacheModelTtlSec: draftModelTtlSec });
        }
      },
    });

    const hintEl = h('div', {
      className: 'settings-hint-text prompt-cache-hint',
      text: t('settings.oth.promptCacheEstimateHint'),
    });

    const detailBodyEl = h('div', { className: 'prompt-cache-detail-body', hidden: true }, [
      h('div', { className: 'form-row' }, [minCtxLabelEl, minCtxSelect.el]),
      h('div', { className: 'form-row' }, [warnBeforeLabelEl, warnBeforeSelect.el]),
      h('div', { className: 'settings-action-block prompt-cache-sub-toggle' }, [
        h('div', { className: 'settings-action-info' }, [overlayAlertLabelEl, overlayAlertDescEl]),
        overlayAlertToggle.el,
      ]),
      h('div', { className: 'settings-action-block prompt-cache-sub-toggle' }, [
        h('div', { className: 'settings-action-info' }, [desktopNotifyLabelEl, desktopNotifyDescEl]),
        desktopNotifyToggle.el,
      ]),
      h('div', { className: 'form-row' }, [targetLabelEl, targetSelect.el]),
      h('div', { className: 'form-row' }, [ttlLabelEl, ttlSelect.el]),
      hintEl,
    ]);

    const rootEl = h('div', { className: 'prompt-cache-config-card' }, [masterRowEl, detailBodyEl]);

    function buildTargetOptions() {
      const opts = PROMPT_CACHE_FAMILIES.map((fam) => ({
        value: `family:${fam}`,
        label: `${getFamilyDisplayLabel(fam)} · ${formatTtlDurationLabel(draftFamilyTtlSec[fam])}`,
      }));
      for (const m of availableModels) {
        const id = String(m?.id || '').trim();
        if (!id) continue;
        const fam = inferModelGroupFamily(m);
        const hasCustom = Object.prototype.hasOwnProperty.call(draftModelTtlSec, id);
        const durText = formatTtlDurationLabel(hasCustom ? draftModelTtlSec[id] : draftFamilyTtlSec[fam]);
        const meta = hasCustom
          ? t('settings.oth.promptCacheTtlCustomMeta', { duration: durText })
          : t('settings.oth.promptCacheTtlInheritMeta', { duration: durText });
        opts.push({
          value: `modelKey:${id}`,
          label: `${m.label || id} · ${meta}`,
        });
      }
      return opts;
    }

    function renderControls() {
      patchText(toggleLabelEl, t('settings.oth.promptCacheAlertLabel'));
      if (draftEnabled && !isExpanded) {
        const pctStr =
          draftMinContextPct === 0
            ? t('settings.oth.promptCacheMinCtxAny')
            : t('settings.oth.promptCacheMinCtxPct', { pct: draftMinContextPct });
        patchText(
          toggleDescEl,
          t('settings.oth.promptCacheCollapsedSummary', {
            pct: pctStr,
            warn: formatTtlDurationLabel(draftWarnBeforeSec),
          })
        );
      } else {
        patchText(toggleDescEl, t('settings.oth.promptCacheAlertDesc'));
      }
      enableToggle.setProps({ modelValue: draftEnabled ? 'on' : 'off' });
      patchAttr(expandBtn, 'hidden', !draftEnabled);
      patchAttr(expandBtn, 'aria-expanded', isExpanded ? 'true' : 'false');
      patchClasses(expandBtn, { 'is-expanded': isExpanded });
      patchText(
        expandBtnTextEl,
        isExpanded ? t('settings.oth.promptCacheCollapseBtn') : t('settings.oth.promptCacheExpandBtn')
      );
      patchAttr(detailBodyEl, 'hidden', !draftEnabled || !isExpanded);

      patchText(minCtxLabelEl, t('settings.oth.promptCacheMinCtxLabel'));
      minCtxSelect.setProps({
        modelValue: String(draftMinContextPct),
        options: PROMPT_CACHE_MIN_CONTEXT_PCT_PRESETS.map((pct) => ({
          value: String(pct),
          label:
            pct === 0
              ? t('settings.oth.promptCacheMinCtxAny')
              : t('settings.oth.promptCacheMinCtxPct', { pct }),
        })),
      });

      patchText(warnBeforeLabelEl, t('settings.oth.promptCacheWarnBeforeLabel'));
      warnBeforeSelect.setProps({
        modelValue: String(draftWarnBeforeSec),
        options: PROMPT_CACHE_WARN_BEFORE_PRESETS.map((sec) => ({
          value: String(sec),
          label: formatTtlDurationLabel(sec),
        })),
      });

      patchText(overlayAlertLabelEl, t('settings.oth.promptCacheOverlayAlertLabel'));
      patchText(overlayAlertDescEl, t('settings.oth.promptCacheOverlayAlertDesc'));
      overlayAlertToggle.setProps({ modelValue: draftOverlayAlert ? 'on' : 'off' });

      patchText(desktopNotifyLabelEl, t('settings.oth.promptCacheDesktopNotifyLabel'));
      patchText(desktopNotifyDescEl, t('settings.oth.promptCacheDesktopNotifyDesc'));
      desktopNotifyToggle.setProps({ modelValue: draftDesktopNotify ? 'on' : 'off' });

      const targetOpts = buildTargetOptions();
      if (!targetOpts.some((o) => o.value === selectedTargetKey)) {
        selectedTargetKey = 'family:Claude';
      }
      patchText(targetLabelEl, t('settings.oth.promptCacheModelTargetLabel'));
      targetSelect.setProps({ modelValue: selectedTargetKey, options: targetOpts });

      patchText(ttlLabelEl, t('settings.oth.promptCacheTtlLabel'));
      const isModelTarget = selectedTargetKey.startsWith('modelKey:');
      let currentTtlVal = '300';
      const ttlOptions = [];
      if (isModelTarget) {
        const mKey = selectedTargetKey.slice(9);
        const mObj = availableModels.find((m) => String(m?.id || '') === mKey);
        const fam = inferModelGroupFamily(mObj);
        const famDur = formatTtlDurationLabel(draftFamilyTtlSec[fam]);
        ttlOptions.push({
          value: 'inherit',
          label: t('settings.oth.promptCacheTtlInheritOption', { duration: famDur }),
        });
        currentTtlVal = Object.prototype.hasOwnProperty.call(draftModelTtlSec, mKey)
          ? String(draftModelTtlSec[mKey])
          : 'inherit';
      } else {
        const fam = selectedTargetKey.slice(7);
        currentTtlVal = String(draftFamilyTtlSec[fam] ?? 0);
      }
      for (const sec of PROMPT_CACHE_TTL_PRESET_SECONDS) {
        ttlOptions.push({ value: String(sec), label: formatTtlDurationLabel(sec) });
      }
      ttlSelect.setProps({ modelValue: currentTtlVal, options: ttlOptions });
      patchText(hintEl, t('settings.oth.promptCacheEstimateHint'));
    }

    function update(settings, models = availableModels) {
      if (Array.isArray(models)) availableModels = models;
      if (settings && typeof settings === 'object') {
        draftEnabled = normalizePromptCacheAlertEnabled(settings.promptCacheAlertEnabled);
        draftMinContextPct = normalizePromptCacheMinContextPct(settings.promptCacheMinContextPct);
        draftWarnBeforeSec = normalizePromptCacheWarnBeforeSec(settings.promptCacheWarnBeforeSec);
        draftOverlayAlert = normalizePromptCacheOverlayAlert(settings.promptCacheOverlayAlert);
        draftDesktopNotify = normalizePromptCacheDesktopNotify(settings.promptCacheDesktopNotify);
        draftFamilyTtlSec = normalizePromptCacheFamilyTtlSec(settings.promptCacheFamilyTtlSec);
        draftModelTtlSec = normalizePromptCacheModelTtlSec(settings.promptCacheModelTtlSec);
        if (!draftEnabled) isExpanded = false;
      }
      renderControls();
    }

    renderControls();

    onCleanup(() => {
      enableToggle.destroy();
      minCtxSelect.destroy();
      warnBeforeSelect.destroy();
      overlayAlertToggle.destroy();
      desktopNotifyToggle.destroy();
      targetSelect.destroy();
      ttlSelect.destroy();
    });

    return {
      el: rootEl,
      refs: {
        update,
        refreshLabels: renderControls,
      },
    };
  },
});
