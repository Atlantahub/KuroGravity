/**
 * @fileoverview Reactive lightweight i18n engine (`zh-CN` / `en-US`) that automatically
 * follows Antigravity's native UI language (`chrome.i18n.getUILanguage()` / `<html lang>` / telemetry `hostLocale`).
 */

import { createReactiveStore } from '../core/reactive.js';
import { normalizeLanguageSetting } from '../../shared/settings-normalization.mjs';
import { I18N_MESSAGES_ZH_CN } from './zh-CN.js';
import { I18N_MESSAGES_EN_US } from './en-US.js';

export const I18N_DICTIONARIES = Object.freeze({
  'zh-CN': I18N_MESSAGES_ZH_CN,
  'en-US': I18N_MESSAGES_EN_US,
});

let cachedHostLocale = '';

export function normalizeI18nLanguage(raw) {
  return normalizeLanguageSetting(raw);
}

export function normalizeHostUiLocaleTag(raw) {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (!clean || clean === 'auto' || clean === 'system') return '';
  if (clean.startsWith('zh')) return 'zh-CN';
  return 'en-US';
}

function readDirectHostUiLocale() {
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      // Sidecar standalone HTML mounts `#app-root`; host Antigravity window updates `<html lang>` natively on boot & live switch.
      const isSidecarDoc = Boolean(document.getElementById('app-root'));
      if (!isSidecarDoc) {
        const htmlLang = normalizeHostUiLocaleTag(document.documentElement.lang);
        if (htmlLang) return htmlLang;
      }
    }
    if (typeof window !== 'undefined') {
      const uiLang = window.chrome?.i18n?.getUILanguage?.();
      const normalizedUi = normalizeHostUiLocaleTag(uiLang);
      if (normalizedUi) return normalizedUi;
    }
  } catch {
    // Ignore DOM / chrome.i18n access errors
  }
  return '';
}

export function detectHostSystemLocale(hostLocaleHint = '') {
  const hint = normalizeHostUiLocaleTag(hostLocaleHint);
  if (hint) {
    cachedHostLocale = hint;
  }
  const direct = readDirectHostUiLocale();
  if (direct) {
    cachedHostLocale = direct;
    return direct;
  }
  if (cachedHostLocale) {
    return cachedHostLocale;
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.language) {
      return String(navigator.language).toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US';
    }
  } catch {
    // Ignore environment navigator read errors
  }
  return 'en-US';
}

export const i18nStore = createReactiveStore({
  language: 'auto',
  locale: detectHostSystemLocale(),
});

export function setI18nLanguage(_rawLang = 'auto', hostLocaleHint = '') {
  const locale = detectHostSystemLocale(hostLocaleHint);
  const cur = i18nStore.getState();
  if (cur.language !== 'auto' || cur.locale !== locale) {
    i18nStore.setState({ language: 'auto', locale });
    try {
      if (typeof document !== 'undefined' && document.documentElement && document.getElementById('app-root')) {
        document.documentElement.lang = locale;
      }
    } catch {
      // Ignore document lang update errors
    }
  }
  return locale;
}

export function getEffectiveLocale() {
  return i18nStore.getState().locale || 'en-US';
}

export function isEnglishLocale() {
  return getEffectiveLocale() === 'en-US';
}

/**
 * Translate a message key with optional `{name}` variable interpolation.
 *
 * @param {string} key
 * @param {Record<string, string | number>} [vars]
 * @returns {string}
 */
export function t(key, vars = undefined) {
  const locale = getEffectiveLocale();
  const dict = I18N_DICTIONARIES[locale] || I18N_MESSAGES_ZH_CN;
  const template = dict[key] ?? I18N_MESSAGES_ZH_CN[key] ?? key;
  if (!vars || typeof template !== 'string') return template;
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''
  );
}
