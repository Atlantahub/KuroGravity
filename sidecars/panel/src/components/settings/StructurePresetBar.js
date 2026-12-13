/**
 * @fileoverview Compact Structure Layout Presets Bar (`StructurePresetBar.js`).
 * Supports built-in `default` and `minimal` presets plus up to 8 named custom user presets,
 * without modal dialogs or browser `prompt()`.
 */

import { defineComponent } from '../../core/component.js';
import { h, patchAttr, patchClasses, patchText } from '../../core/domPatch.js';
import { createSvgIcon } from '../../icons/SvgIcon.js';
import { t } from '../../i18n/index.js';
import {
  BUILTIN_STRUCTURE_PRESETS,
  MAX_CUSTOM_STRUCTURE_PRESETS,
  normalizeStructurePresets,
} from '../../../shared/settings-normalization.mjs';

export const StructurePresetBar = defineComponent({
  name: 'StructurePresetBar',
  setup({ props, onCleanup }) {
    let customPresets = [];
    let saveFormOpen = false;
    let feedbackTimer = null;

    const labelEl = h('span', {
      className: 'structure-preset-label',
      text: t('settings.str.presetsLabel'),
    });
    const feedbackEl = h('span', { className: 'structure-preset-feedback text-muted', text: '' });

    function showFeedback(text, autoClearMs = 2000) {
      if (feedbackTimer) {
        clearTimeout(feedbackTimer);
        feedbackTimer = null;
      }
      patchText(feedbackEl, text);
      if (text && autoClearMs > 0) {
        feedbackTimer = setTimeout(() => {
          feedbackTimer = null;
          patchText(feedbackEl, '');
        }, autoClearMs);
      }
    }

    const defaultBtnLabel = h('span', { text: t('settings.str.presetDefault') });
    const defaultBtn = h(
      'button',
      {
        type: 'button',
        className: 'structure-preset-chip',
        'data-preset-id': 'default',
        onClick: () => {
          props.onApplyPreset?.({ ...BUILTIN_STRUCTURE_PRESETS.default.patch }, t('settings.str.presetDefault'));
          showFeedback(t('settings.str.presetApplied', { name: t('settings.str.presetDefault') }));
        },
      },
      [defaultBtnLabel]
    );

    const minimalBtnLabel = h('span', { text: t('settings.str.presetMinimal') });
    const minimalBtn = h(
      'button',
      {
        type: 'button',
        className: 'structure-preset-chip',
        'data-preset-id': 'minimal',
        onClick: () => {
          props.onApplyPreset?.({ ...BUILTIN_STRUCTURE_PRESETS.minimal.patch }, t('settings.str.presetMinimal'));
          showFeedback(t('settings.str.presetApplied', { name: t('settings.str.presetMinimal') }));
        },
      },
      [minimalBtnLabel]
    );

    const customWrapEl = h('span', { className: 'structure-preset-custom-list' });

    const saveTriggerLabel = h('span', { text: t('settings.str.presetSaveBtn') });
    const saveTriggerBtn = h(
      'button',
      {
        type: 'button',
        className: 'structure-preset-chip is-add',
        onClick: () => {
          saveFormOpen = !saveFormOpen;
          syncSaveForm();
          if (saveFormOpen) {
            nameInput.value = '';
            nameInput.focus?.();
          }
        },
      },
      [createSvgIcon('plus', { size: 11 }), saveTriggerLabel]
    );

    const nameInput = h('input', {
      type: 'text',
      className: 'structure-preset-input',
      maxLength: 32,
      placeholder: t('settings.str.presetNamePlaceholder'),
      onKeydown: (e) => {
        if (e?.key === 'Enter') {
          e.preventDefault?.();
          commitSavePreset();
        } else if (e?.key === 'Escape') {
          e.preventDefault?.();
          e.stopPropagation?.();
          saveFormOpen = false;
          syncSaveForm();
        }
      },
    });
    const confirmSaveBtn = h('button', {
      type: 'button',
      className: 'btn-secondary structure-preset-act-btn',
      text: t('settings.str.presetSaveConfirm'),
      onClick: () => commitSavePreset(),
    });
    const cancelSaveBtn = h('button', {
      type: 'button',
      className: 'btn-secondary structure-preset-act-btn',
      text: t('settings.str.presetCancel'),
      onClick: () => {
        saveFormOpen = false;
        syncSaveForm();
      },
    });
    const saveFormRow = h('div', { className: 'structure-preset-save-row', hidden: true }, [
      nameInput,
      confirmSaveBtn,
      cancelSaveBtn,
    ]);

    function syncSaveForm() {
      patchAttr(saveFormRow, 'hidden', !saveFormOpen);
      patchAttr(saveTriggerBtn, 'disabled', customPresets.length >= MAX_CUSTOM_STRUCTURE_PRESETS);
      props.onLayoutChange?.();
    }

    function commitSavePreset() {
      const name = String(nameInput.value || '').trim().slice(0, 32);
      if (!name) return;
      const patch = props.getCurrentSnapshot?.();
      if (!patch || typeof patch !== 'object') return;
      const id = `preset_${Date.now().toString(36)}`;
      const next = normalizeStructurePresets([...customPresets, { id, name, patch }]);
      customPresets = next;
      saveFormOpen = false;
      renderCustomChips();
      syncSaveForm();
      props.onSavePresets?.(next);
      showFeedback(t('settings.str.presetSaved', { name }));
    }

    function renderCustomChips() {
      customWrapEl.textContent = '';
      for (const preset of customPresets) {
        const applyBtn = h('button', {
          type: 'button',
          className: 'structure-preset-chip-main',
          text: preset.name,
          onClick: () => {
            props.onApplyPreset?.({ ...preset.patch }, preset.name);
            showFeedback(t('settings.str.presetApplied', { name: preset.name }));
          },
        });
        const delBtn = h(
          'button',
          {
            type: 'button',
            className: 'structure-preset-del',
            title: t('settings.str.presetDeleteTitle'),
            'aria-label': t('settings.str.presetDeleteTitle'),
            onClick: (e) => {
              e?.stopPropagation?.();
              const next = customPresets.filter((p) => p.id !== preset.id);
              customPresets = next;
              renderCustomChips();
              syncSaveForm();
              props.onSavePresets?.(next);
              showFeedback(t('settings.str.presetDeleted'));
            },
          },
          [createSvgIcon('close', { size: 10 })]
        );
        customWrapEl.appendChild(
          h('span', { className: 'structure-preset-chip is-custom', 'data-preset-id': preset.id }, [
            applyBtn,
            delBtn,
          ])
        );
      }
    }

    const rootEl = h('div', { className: 'structure-preset-bar panel' }, [
      h('div', { className: 'structure-preset-head' }, [labelEl, feedbackEl]),
      h('div', { className: 'structure-preset-chips' }, [
        defaultBtn,
        minimalBtn,
        customWrapEl,
        saveTriggerBtn,
      ]),
      saveFormRow,
    ]);

    function update(presets) {
      customPresets = normalizeStructurePresets(presets);
      renderCustomChips();
      patchAttr(saveTriggerBtn, 'disabled', customPresets.length >= MAX_CUSTOM_STRUCTURE_PRESETS);
    }

    function refreshLabels() {
      patchText(labelEl, t('settings.str.presetsLabel'));
      patchText(defaultBtnLabel, t('settings.str.presetDefault'));
      patchText(minimalBtnLabel, t('settings.str.presetMinimal'));
      patchText(saveTriggerLabel, t('settings.str.presetSaveBtn'));
      patchAttr(nameInput, 'placeholder', t('settings.str.presetNamePlaceholder'));
      patchText(confirmSaveBtn, t('settings.str.presetSaveConfirm'));
      patchText(cancelSaveBtn, t('settings.str.presetCancel'));
      renderCustomChips();
    }

    onCleanup(() => {
      if (feedbackTimer) clearTimeout(feedbackTimer);
    });

    return {
      el: rootEl,
      refs: {
        update,
        refreshLabels,
      },
    };
  },
});
