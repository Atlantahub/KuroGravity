/**
 * @fileoverview Host-aware Theme Accent Swatch Picker (`ThemeColorPicker.js`).
 * Provides the default "跟随宿主" (`host`) pill plus 6 curated color swatches.
 */

import { defineComponent } from '../../core/component.js';
import {
  THEME_ACCENT_PRESETS,
  applyAppearanceToRoot,
  computeContrastTextForHex,
  normalizeClientThemeAccent,
} from '../../core/appearance.js';
import { h, patchAttr, patchClasses, patchStyleVar, patchText } from '../../core/domPatch.js';
import { createSvgIcon } from '../../icons/SvgIcon.js';
import { t } from '../../i18n/index.js';

export const ThemeColorPicker = defineComponent({
  name: 'ThemeColorPicker',
  setup({ props }) {
    let currentKey = normalizeClientThemeAccent(props.modelValue);

    const hostLabelEl = h('span', { text: t('settings.gen.accentHost') });
    const hostBtn = h(
      'button',
      {
        type: 'button',
        className: 'theme-host-chip',
        'data-accent-key': 'host',
        onClick: () => selectAccent('host'),
      },
      [hostLabelEl]
    );

    const swatchPresets = THEME_ACCENT_PRESETS.filter((p) => p.key !== 'host');
    const swatchEntries = swatchPresets.map((preset) => {
      const checkIcon = createSvgIcon('check', { size: 11 });
      const btn = h(
        'button',
        {
          type: 'button',
          className: 'theme-swatch-btn',
          'data-accent-key': preset.key,
          title: t(preset.labelKey),
          'aria-label': t(preset.labelKey),
          onClick: () => selectAccent(preset.key),
        },
        [checkIcon]
      );
      patchStyleVar(btn, '--swatch-color', preset.cssColor);
      return { preset, btn, checkIcon };
    });

    // Lightweight custom hex swatch: live preview during drag, single coalesced save on change/release
    const customCheckIcon = createSvgIcon('check', { size: 11 });
    const customInputEl = h('input', {
      type: 'color',
      className: 'theme-custom-color-input',
      value: currentKey.startsWith('#') ? currentKey : '#a855f7',
      'aria-label': t('settings.gen.accentCustomTitle'),
      onInput: (e) => {
        const previewHex = normalizeClientThemeAccent(e?.target?.value);
        if (!previewHex.startsWith('#')) return;
        currentKey = previewHex;
        syncVisuals();
        if (typeof document !== 'undefined' && document.documentElement) {
          applyAppearanceToRoot(document.documentElement, { themeAccent: previewHex }, { includeFontScale: false });
        }
      },
      onChange: (e) => {
        const committedHex = normalizeClientThemeAccent(e?.target?.value);
        if (!committedHex.startsWith('#')) return;
        currentKey = committedHex;
        syncVisuals();
        if (typeof props.onUpdateModelValue === 'function') {
          props.onUpdateModelValue(committedHex);
        }
      },
    });
    const customSwatchWrap = h(
      'label',
      {
        className: 'theme-swatch-btn theme-swatch-custom',
        title: t('settings.gen.accentCustomTitle'),
      },
      [customInputEl, customCheckIcon]
    );

    const swatchGroup = h(
      'span',
      { className: 'theme-swatch-group' },
      [...swatchEntries.map((s) => s.btn), customSwatchWrap]
    );

    const rootEl = h('div', { className: 'theme-color-picker' }, [hostBtn, swatchGroup]);

    function syncVisuals() {
      const isHost = currentKey === 'host';
      const isCustom = currentKey.startsWith('#');
      patchClasses(hostBtn, { 'is-active': isHost });
      patchAttr(hostBtn, 'aria-pressed', isHost ? 'true' : 'false');
      for (const entry of swatchEntries) {
        const active = entry.preset.key === currentKey;
        patchClasses(entry.btn, { 'is-active': active });
        patchAttr(entry.btn, 'aria-pressed', active ? 'true' : 'false');
        patchAttr(entry.checkIcon, 'hidden', !active);
      }
      patchClasses(customSwatchWrap, { 'is-active': isCustom });
      patchAttr(customCheckIcon, 'hidden', !isCustom);
      if (isCustom) {
        customInputEl.value = currentKey;
        patchStyleVar(customSwatchWrap, '--swatch-color', currentKey);
        customSwatchWrap.style.color = computeContrastTextForHex(currentKey);
      } else {
        patchStyleVar(customSwatchWrap, '--swatch-color', '');
        customSwatchWrap.style.color = '';
      }
    }

    function refreshLabels() {
      patchText(hostLabelEl, t('settings.gen.accentHost'));
      patchAttr(customSwatchWrap, 'title', t('settings.gen.accentCustomTitle'));
      patchAttr(customInputEl, 'aria-label', t('settings.gen.accentCustomTitle'));
      for (const entry of swatchEntries) {
        const label = t(entry.preset.labelKey);
        patchAttr(entry.btn, 'title', label);
        patchAttr(entry.btn, 'aria-label', label);
      }
    }

    function selectAccent(nextRaw) {
      const normalized = normalizeClientThemeAccent(nextRaw);
      if (normalized === currentKey) return;
      currentKey = normalized;
      syncVisuals();
      if (typeof props.onUpdateModelValue === 'function') {
        props.onUpdateModelValue(currentKey);
      }
    }

    function setValue(nextRaw) {
      currentKey = normalizeClientThemeAccent(nextRaw);
      syncVisuals();
    }

    syncVisuals();

    return {
      el: rootEl,
      refs: {
        hostBtn,
        swatchEntries,
        customInputEl,
        customSwatchWrap,
        setValue,
        refreshLabels,
        getValue: () => currentKey,
      },
    };
  },
});
