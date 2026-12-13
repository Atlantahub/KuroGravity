import {
  ACCOUNT_QUOTA_REFRESH_MINUTES,
  AUTO_SWITCH_PRIORITY_SKIP,
  DEFAULT_AUTO_SWITCH_PROMPT_TEXT,
  DEFAULT_AUTO_SWITCH_THRESHOLD_PCT,
  MAX_AUTO_SWITCH_PRIORITY,
  MAX_AUTO_SWITCH_PROMPT_LEN,
  MAX_AUTO_SWITCH_THRESHOLD_PCT,
  MIN_AUTO_SWITCH_PRIORITY,
  MIN_AUTO_SWITCH_THRESHOLD_PCT,
  normalizeAccountQuotaRefreshMinutes,
  normalizeAgyCliPath,
  normalizeAutoSwitchAccountPriorities,
  normalizeAutoSwitchEnabled,
  normalizeAutoSwitchPromptText,
  normalizeAutoSwitchStrategy,
  normalizeAutoSwitchThresholdPct,
  normalizeAutoSwitchTierPolicy,
} from '../../../shared/settings-normalization.mjs';
import { defineComponent } from '../../core/component.js';
import { h, patchAttr, patchClasses, patchText } from '../../core/domPatch.js';
import { formatCountdown } from '../../core/formatters.js';
import { callSidecarApi } from '../../core/httpClient.js';
import { createSvgIcon } from '../../icons/SvgIcon.js';
import { getEffectiveLocale, t } from '../../i18n/index.js';
import { CustomSelect } from '../../components/ui/CustomSelect.js';
import { AccountQuotaTrendCard } from '../../components/widgets/AccountQuotaTrendCard.js';
import {
  fetchTelemetry,
  saveSettingsPatch,
  telemetryStore,
  triggerBridgeHostRelaunch,
} from '../../store/telemetryStore.js';
/**
 * @fileoverview 多账号凭证管理、OAuth 网页授权、JSON 批量导入与紧凑多池额度卡片视图。
 */

function normalizeAccTier(...sources) {
  for (const raw of sources) {
    const text = String(raw || '').trim();
    if (!text) continue;
    if (/\bultra\b/i.test(text)) return 'ultra';
    if (/\bpro\b/i.test(text)) return 'pro';
    if (/\bplus\b/i.test(text)) return 'plus';
    if (/\bfree\b|\bstarter\b|\bstandard\b|\blegacy\b|\bbasic\b/i.test(text)) return 'free';
  }
  return '';
}

function formatAccError(err) {
  const code = err?.error || err?.message || 'storeFailed';
  const key = `settings.account.${code}`;
  const translated = t(key);
  return translated === key ? t('settings.account.storeFailed') : translated;
}

function isElementFocused(el) {
  if (!el) return false;
  const root = el.getRootNode?.();
  return (root && root.activeElement === el) || (typeof document !== 'undefined' && document.activeElement === el);
}

function getDeepActiveElement(refEl) {
  const root = refEl?.getRootNode?.();
  return (root && root.activeElement) || (typeof document !== 'undefined' ? document.activeElement : null);
}

function formatCompactReset(isoTime) {
  if (!isoTime) return '--';
  const targetMs = Date.parse(isoTime);
  if (!Number.isFinite(targetMs) || targetMs <= 0) return '--';
  const diffMs = targetMs - Date.now();
  const isEn = String(getEffectiveLocale() || '').toLowerCase().startsWith('en');
  if (diffMs <= 0) return isEn ? 'soon' : '即将重置';
  if (diffMs < 60_000) return isEn ? '<1m' : '<1分';
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (isEn) {
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  }
  if (days > 0) return `${days}天${hours}时`;
  if (hours > 0) return `${hours}时${minutes}分`;
  return `${minutes}分`;
}

function formatUpdatedAgo(ts) {
  const num = Number(ts || 0);
  if (!Number.isFinite(num) || num <= 0) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - num) / 60000));
  if (diffMin < 1) {
    return t('settings.account.updatedAgo', { time: t('settings.account.justNow') });
  }
  if (diffMin < 60) {
    return t('settings.account.updatedAgo', { time: t('settings.account.minsAgo', { m: diffMin }) });
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return t('settings.account.updatedAgo', { time: t('settings.account.hoursAgo', { h: diffHours }) });
  }
  return t('settings.account.updatedAgo', {
    time: t('settings.account.daysAgo', { d: Math.floor(diffHours / 24) }),
  });
}

function poolSortOrder(pool) {
  const k = String(pool?.poolKey || pool?.poolLabel || '').toLowerCase();
  if (k === 'gemini') return 0;
  if (k.includes('claude') || k.includes('gpt')) return 1;
  if (k.includes('carbon')) return 2;
  if (k.includes('argon')) return 3;
  return 4;
}

async function copyTextSafe(text) {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
    document.body?.appendChild(ta);
    ta.select();
    const ok = document.execCommand?.('copy');
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

export const AccountManagerSection = defineComponent({
  name: 'AccountManagerSection',
  setup({ props, onCleanup }) {
    let destroyed = false;
    let accountList = [];
    let accountSelectedEmail = '';
    let accountSupported = true;
    let accountLoaded = false;
    let addPanelOpen = false;
    let addMode = 'oauth'; // 'oauth' | 'json'
    let refreshingAll = false;
    let capturingCurrent = false;
    let relaunching = false;
    let jsonImporting = false;
    let selectedFileName = '';
    let switchingEmail = '';
    let removingEmail = '';
    let armedRemoveEmail = '';
    let armedRemoveTimer = null;
    let feedbackTimer = null;
    let copyFlashTimer = null;
    let oauthPollTimer = null;
    let oauthPollInFlight = false;
    let autoQuotaTriggered = false;
    let actionNonce = '';
    let quotaHistory = {};

    const accountMetaMap = new Map();
    const loadingQuotaEmails = new Set();

    const oauthState = {
      sessionId: '',
      status: 'idle', // 'idle' | 'pending' | 'success' | 'error' | 'expired' | 'cancelled'
      authUrl: '',
      redirectUri: '',
      error: '',
      email: '',
      busy: false,
    };

    async function dispatchAccountApiUpdate(bodyPayload, cdpTimeoutMs = 20000) {
      let res = await callSidecarApi('/api/accounts/update', {
        method: 'POST',
        body: {
          ...bodyPayload,
          ...(actionNonce ? { actionNonce } : {}),
        },
        cdpTimeoutMs,
      });
      if (typeof res?.actionNonce === 'string' && res.actionNonce) {
        actionNonce = res.actionNonce;
      }
      if (res?.error === 'invalidActionNonce' && actionNonce) {
        res = await callSidecarApi('/api/accounts/update', {
          method: 'POST',
          body: {
            ...bodyPayload,
            actionNonce,
          },
          cdpTimeoutMs,
        });
        if (typeof res?.actionNonce === 'string' && res.actionNonce) {
          actionNonce = res.actionNonce;
        }
      }
      if (res?.quotaHistory && typeof res.quotaHistory === 'object') {
        quotaHistory = { ...quotaHistory, ...res.quotaHistory };
      }
      return res;
    }

    const emitAccountsChanged = () => {
      try {
        window.dispatchEvent(new CustomEvent('agy:accounts-changed'));
      } catch {}
    };

    // --- Toolbar Elements ---
    const currentDotEl = h('span', { className: 'acc-current-dot' });
    const currentEmailTextEl = h('span', {
      className: 'acc-current-email',
      text: t('settings.account.signedOut'),
    });
    const currentBadgeEl = h('span', { className: 'acc-current-pill' }, [
      currentDotEl,
      currentEmailTextEl,
    ]);
    const countBadgeEl = h('span', {
      className: 'acc-count-pill',
      text: t('settings.account.count', { count: 0 }),
    });
    const feedbackEl = h('span', { className: 'acc-feedback', text: '' });

    const addBtnLabel = h('span', { text: t('settings.account.addBtn') });
    const addToggleBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn acc-btn-primary',
        onClick: () => {
          addPanelOpen = !addPanelOpen;
          syncAddWorkbench();
          props?.onLayoutChange?.();
        },
      },
      [createSvgIcon('plus', { size: 12 }), addBtnLabel]
    );

    const refreshAllLabel = h('span', { text: t('settings.account.refreshAll') });
    const refreshAllBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn',
        onClick: () => void refreshAllAccounts(),
      },
      [createSvgIcon('refresh', { size: 12 }), refreshAllLabel]
    );

    const getAutoRefreshOptions = () =>
      ACCOUNT_QUOTA_REFRESH_MINUTES.map((mins) => ({
        value: String(mins),
        label:
          mins === 0
            ? t('settings.account.autoRefreshOff')
            : mins < 60
              ? t('settings.account.autoRefreshMins', { m: mins })
              : t('settings.account.autoRefreshHours', { h: Math.round(mins / 60) }),
      }));

    let draftAutoRefreshMinutes = normalizeAccountQuotaRefreshMinutes(
      telemetryStore.getState().telemetry?.settings?.accountQuotaRefreshMinutes
    );
    const autoRefreshSelect = CustomSelect({
      className: 'acc-refresh-select',
      ariaLabel: t('settings.account.autoRefreshLabel'),
      modelValue: String(draftAutoRefreshMinutes),
      options: getAutoRefreshOptions(),
      onUpdateModelValue: async (val) => {
        draftAutoRefreshMinutes = normalizeAccountQuotaRefreshMinutes(Number(val));
        autoRefreshSelect.setProps({ modelValue: String(draftAutoRefreshMinutes) });
        try {
          await saveSettingsPatch({ accountQuotaRefreshMinutes: draftAutoRefreshMinutes });
          showFeedback(t('settings.saved'), { tone: 'ok', autoClearMs: 1500 });
        } catch {
          showFeedback(t('settings.saveFailed'), { tone: 'error', autoClearMs: 2500 });
        }
      },
    });

    const captureLabel = h('span', { text: t('settings.account.captureShort') });
    const captureBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn',
        onClick: () => void handleCaptureCurrent(),
      },
      [captureLabel]
    );

    const relaunchLabel = h('span', { text: t('settings.account.relaunchBtn') });
    const relaunchBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn',
        onClick: () => void handleRelaunch(),
      },
      [createSvgIcon('refresh', { size: 12 }), relaunchLabel]
    );

    const toolbarEl = h('div', { className: 'acc-toolbar' }, [
      h('div', { className: 'acc-toolbar-left' }, [
        currentBadgeEl,
        countBadgeEl,
        feedbackEl,
      ]),
      h('div', { className: 'acc-toolbar-actions' }, [
        addToggleBtn,
        refreshAllBtn,
        autoRefreshSelect.el,
        captureBtn,
        relaunchBtn,
      ]),
    ]);

    // --- 5h Auto Hot-Switch & Continue Card ---
    let latestAutoSwitchStatus = telemetryStore.getState().telemetry?.autoSwitch || null;
    let prioSelectBusy = false;
    let pendingGridRender = false;
    let prioSelectInstances = [];
    function destroyPrioSelects() {
      for (const inst of prioSelectInstances) {
        inst?.destroy?.();
      }
      prioSelectInstances = [];
    }
    const AUTO_SWITCH_THRESHOLD_PRESETS = [0, 5, 10, 20];
    const STRATEGY_OPTIONS = ['quota', 'priority', 'round_robin'];
    const TIER_POLICY_OPTIONS = ['same_or_higher', 'exact', 'any'];
    const autoSwitchTitleEl = h('span', {
      className: 'acc-autoswitch-title',
      text: t('settings.account.autoSwitch.title'),
    });
    const autoSwitchRuleBadgeEl = h('span', {
      className: 'acc-autoswitch-rule',
      text: t('settings.account.autoSwitch.tierRule'),
    });
    const autoSwitchStatusPillEl = h('span', {
      className: 'acc-autoswitch-status',
      text: t('settings.account.autoSwitch.stateOff'),
    });
    const autoSwitchSwitchThumbEl = h('span', { className: 'acc-switch-thumb' });
    const autoSwitchToggleBtn = h(
      'button',
      {
        type: 'button',
        role: 'switch',
        className: 'acc-switch',
        'aria-checked': 'false',
        'aria-label': t('settings.account.autoSwitch.toggleAria'),
        onClick: async () => {
          const curSettings = telemetryStore.getState().telemetry?.settings || {};
          const nextEnabled = !normalizeAutoSwitchEnabled(curSettings.autoSwitchEnabled);
          try {
            await saveSettingsPatch({ autoSwitchEnabled: nextEnabled });
            showFeedback(t('settings.saved'), { tone: 'ok', autoClearMs: 1800 });
            void fetchTelemetry({ force: false });
          } catch {
            showFeedback(t('settings.saveFailed'), { tone: 'error', autoClearMs: 2500 });
          }
        },
      },
      [autoSwitchSwitchThumbEl]
    );

    const autoSwitchThresholdLabelEl = h('span', {
      className: 'acc-autoswitch-field-label',
      text: t('settings.account.autoSwitch.thresholdLabel'),
    });
    const commitAutoSwitchThreshold = async (rawVal) => {
      const nextVal = normalizeAutoSwitchThresholdPct(rawVal);
      thresholdInputEl.value = String(nextVal);
      const curSettings = telemetryStore.getState().telemetry?.settings || {};
      if (normalizeAutoSwitchThresholdPct(curSettings.autoSwitchThresholdPct) === nextVal) {
        syncAutoSwitchCard(telemetryStore.getState().telemetry);
        return;
      }
      try {
        await saveSettingsPatch({ autoSwitchThresholdPct: nextVal });
        showFeedback(t('settings.saved'), { tone: 'ok', autoClearMs: 1800 });
      } catch {
        showFeedback(t('settings.saveFailed'), { tone: 'error', autoClearMs: 2500 });
      }
    };
    const thresholdInputEl = h('input', {
      type: 'number',
      min: String(MIN_AUTO_SWITCH_THRESHOLD_PCT),
      max: String(MAX_AUTO_SWITCH_THRESHOLD_PCT),
      step: '1',
      className: 'acc-autoswitch-num acc-mono',
      value: String(DEFAULT_AUTO_SWITCH_THRESHOLD_PCT),
      onChange: () => void commitAutoSwitchThreshold(thresholdInputEl.value),
      onKeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void commitAutoSwitchThreshold(thresholdInputEl.value);
          thresholdInputEl.blur();
        }
      },
    });
    const thresholdPresetBtns = AUTO_SWITCH_THRESHOLD_PRESETS.map((pctVal) =>
      h('button', {
        type: 'button',
        className: 'acc-preset-chip acc-mono',
        text: `${pctVal}%`,
        onClick: () => void commitAutoSwitchThreshold(pctVal),
      })
    );

    const autoSwitchPromptLabelEl = h('span', {
      className: 'acc-autoswitch-field-label',
      text: t('settings.account.autoSwitch.promptLabel'),
    });
    const commitAutoSwitchPrompt = async (rawVal) => {
      const nextText = normalizeAutoSwitchPromptText(rawVal);
      promptInputEl.value = nextText;
      const curSettings = telemetryStore.getState().telemetry?.settings || {};
      if (normalizeAutoSwitchPromptText(curSettings.autoSwitchPromptText) === nextText) {
        return;
      }
      try {
        await saveSettingsPatch({ autoSwitchPromptText: nextText });
        showFeedback(t('settings.saved'), { tone: 'ok', autoClearMs: 1800 });
      } catch {
        showFeedback(t('settings.saveFailed'), { tone: 'error', autoClearMs: 2500 });
      }
    };
    const promptInputEl = h('input', {
      type: 'text',
      maxlength: String(MAX_AUTO_SWITCH_PROMPT_LEN),
      className: 'acc-input acc-autoswitch-prompt',
      placeholder: t('settings.account.autoSwitch.promptPlaceholder'),
      value: DEFAULT_AUTO_SWITCH_PROMPT_TEXT,
      onChange: () => void commitAutoSwitchPrompt(promptInputEl.value),
      onKeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void commitAutoSwitchPrompt(promptInputEl.value);
          promptInputEl.blur();
        }
      },
    });

    const autoSwitchStrategyLabelEl = h('span', {
      className: 'acc-autoswitch-field-label',
      text: t('settings.account.autoSwitch.strategyLabel'),
    });
    const strategyBtns = STRATEGY_OPTIONS.map((key) =>
      h('button', {
        type: 'button',
        className: 'acc-preset-chip',
        text: t(`settings.account.autoSwitch.strategy.${key}`),
        onClick: async () => {
          const curSettings = telemetryStore.getState().telemetry?.settings || {};
          if (normalizeAutoSwitchStrategy(curSettings.autoSwitchStrategy) === key) return;
          try {
            await saveSettingsPatch({ autoSwitchStrategy: key });
            showFeedback(t('settings.saved'), { tone: 'ok', autoClearMs: 1800 });
          } catch {
            showFeedback(t('settings.saveFailed'), { tone: 'error', autoClearMs: 2500 });
          }
        },
      })
    );

    const autoSwitchTierPolicyLabelEl = h('span', {
      className: 'acc-autoswitch-field-label',
      text: t('settings.account.autoSwitch.tierPolicyLabel'),
    });
    const tierPolicyBtns = TIER_POLICY_OPTIONS.map((key) =>
      h('button', {
        type: 'button',
        className: 'acc-preset-chip',
        text: t(`settings.account.autoSwitch.tierPolicy.${key}`),
        onClick: async () => {
          const curSettings = telemetryStore.getState().telemetry?.settings || {};
          if (normalizeAutoSwitchTierPolicy(curSettings.autoSwitchTierPolicy) === key) return;
          try {
            await saveSettingsPatch({ autoSwitchTierPolicy: key });
            showFeedback(t('settings.saved'), { tone: 'ok', autoClearMs: 1800 });
          } catch {
            showFeedback(t('settings.saveFailed'), { tone: 'error', autoClearMs: 2500 });
          }
        },
      })
    );

    const autoSwitchHintEl = h('div', {
      className: 'acc-autoswitch-foot',
      text: t('settings.account.autoSwitch.hintDefault'),
    });

    const autoSwitchCardEl = h('div', { className: 'acc-autoswitch-card' }, [
      h('div', { className: 'acc-autoswitch-head' }, [
        h('div', { className: 'acc-autoswitch-head-left' }, [
          createSvgIcon('bolt', { size: 13 }),
          autoSwitchTitleEl,
          autoSwitchRuleBadgeEl,
          autoSwitchStatusPillEl,
        ]),
        autoSwitchToggleBtn,
      ]),
      h('div', { className: 'acc-autoswitch-body' }, [
        h('div', { className: 'acc-autoswitch-field' }, [
          autoSwitchThresholdLabelEl,
          h('div', { className: 'acc-autoswitch-num-wrap' }, [
            thresholdInputEl,
            h('span', { className: 'acc-autoswitch-unit', text: '%' }),
          ]),
          h('div', { className: 'acc-preset-group' }, thresholdPresetBtns),
        ]),
        h('div', { className: 'acc-autoswitch-field is-grow' }, [
          autoSwitchPromptLabelEl,
          promptInputEl,
        ]),
      ]),
      h('div', { className: 'acc-autoswitch-row' }, [
        h('div', { className: 'acc-autoswitch-field' }, [
          autoSwitchStrategyLabelEl,
          h('div', { className: 'acc-preset-group' }, strategyBtns),
        ]),
        h('div', { className: 'acc-autoswitch-field' }, [
          autoSwitchTierPolicyLabelEl,
          h('div', { className: 'acc-preset-group' }, tierPolicyBtns),
        ]),
      ]),
      autoSwitchHintEl,
    ]);

    function formatAutoSwitchReasonText(st) {
      const code = String(st?.reasonCode || '');
      if (
        code === 'waiting_turn_end' ||
        code === 'all_excluded' ||
        code === 'no_eligible_tier' ||
        code === 'no_eligible_quota' ||
        code === 'unknown_current_tier' ||
        code === 'need_more_accounts' ||
        code === 'unknown_active_pool' ||
        code === 'hot_switch_unconfirmed' ||
        code === 'model_unavailable' ||
        code === 'model_switch_failed' ||
        code === 'draft_present' ||
        code === 'conversation_changed'
      ) {
        return t(`settings.account.autoSwitch.reason.${code}`);
      }
      if (
        code === 'editor_not_found' ||
        code === 'editor_insert_failed' ||
        code === 'send_not_confirmed' ||
        code === 'cdp_unavailable' ||
        code === 'no_devtools_port' ||
        code === 'cdp_unreachable' ||
        code === 'no_targets' ||
        code === 'no_local_targets' ||
        code === 'no_local_chat_target'
      ) {
        return t('settings.account.autoSwitch.reason.window_unavailable');
      }
      return '';
    }

    function syncAutoSwitchCard(tel) {
      const settings = tel?.settings || {};
      const st = tel?.autoSwitch || latestAutoSwitchStatus || null;
      if (tel?.autoSwitch) latestAutoSwitchStatus = tel.autoSwitch;

      const enabled = normalizeAutoSwitchEnabled(settings.autoSwitchEnabled);
      const thresholdPct = normalizeAutoSwitchThresholdPct(settings.autoSwitchThresholdPct);
      const promptText = normalizeAutoSwitchPromptText(settings.autoSwitchPromptText);
      const strategy = normalizeAutoSwitchStrategy(settings.autoSwitchStrategy);
      const tierPolicy = normalizeAutoSwitchTierPolicy(settings.autoSwitchTierPolicy);

      patchClasses(autoSwitchCardEl, { 'is-enabled': enabled });
      patchClasses(autoSwitchToggleBtn, { 'is-on': enabled });
      patchAttr(autoSwitchToggleBtn, 'aria-checked', enabled ? 'true' : 'false');
      patchText(
        autoSwitchRuleBadgeEl,
        `${t(`settings.account.autoSwitch.tierPolicy.${tierPolicy}`)} · ${t(`settings.account.autoSwitch.strategy.${strategy}`)}`
      );

      if (!isElementFocused(thresholdInputEl)) {
        thresholdInputEl.value = String(thresholdPct);
      }
      if (!isElementFocused(promptInputEl)) {
        promptInputEl.value = promptText;
      }

      AUTO_SWITCH_THRESHOLD_PRESETS.forEach((pctVal, idx) => {
        patchClasses(thresholdPresetBtns[idx], { 'is-active': thresholdPct === pctVal });
      });
      STRATEGY_OPTIONS.forEach((key, idx) => {
        patchClasses(strategyBtns[idx], { 'is-active': strategy === key });
      });
      TIER_POLICY_OPTIONS.forEach((key, idx) => {
        patchClasses(tierPolicyBtns[idx], { 'is-active': tierPolicy === key });
      });

      const phase = enabled ? String(st?.phase || 'monitoring') : 'disabled';
      let pillText = t('settings.account.autoSwitch.stateOff');
      let pillTone = 'neutral';
      if (enabled) {
        if (phase === 'waiting_turn_end') {
          pillText = t('settings.account.autoSwitch.stateWaitingTurn');
          pillTone = 'warn';
        } else if (phase === 'checking_accounts') {
          pillText = t('settings.account.autoSwitch.stateChecking');
          pillTone = 'active';
        } else if (phase === 'switching') {
          pillText = t('settings.account.autoSwitch.stateSwitching');
          pillTone = 'active';
        } else if (phase === 'restoring_model' || phase === 'sending') {
          pillText = t('settings.account.autoSwitch.stateRestoring');
          pillTone = 'active';
        } else if (phase === 'cooldown') {
          pillText = st?.lastSwitch
            ? t('settings.account.autoSwitch.stateDone')
            : t('settings.account.autoSwitch.stateCooldown');
          pillTone = 'ok';
        } else if (phase === 'blocked') {
          pillText = t('settings.account.autoSwitch.stateBlocked');
          pillTone = 'warn';
        } else if (phase === 'error') {
          pillText = t('settings.account.autoSwitch.stateError');
          pillTone = 'error';
        } else if (st?.activePoolKey && st.activePoolKey !== 'Unknown' && st?.remainingPct !== null && st?.remainingPct !== undefined) {
          const cleanPoolName = String(st.activePoolKey).replace(/^claude\s*[&/]\s*gpt$/i, 'Claude');
          pillText = t('settings.account.autoSwitch.stateMonitoringPct', {
            pool: cleanPoolName,
            pct: Math.round(Number(st.remainingPct)),
          });
          pillTone = 'ok';
        } else {
          pillText = t('settings.account.autoSwitch.stateMonitoring');
          pillTone = 'ok';
        }
      }

      patchText(autoSwitchStatusPillEl, pillText);
      patchClasses(autoSwitchStatusPillEl, {
        'is-ok': pillTone === 'ok',
        'is-active': pillTone === 'active',
        'is-warn': pillTone === 'warn',
        'is-error': pillTone === 'error',
      });

      let footText = t('settings.account.autoSwitch.hintDefault');
      let footTone = 'neutral';
      if (enabled && (phase === 'blocked' || phase === 'error' || phase === 'waiting_turn_end')) {
        const reasonMsg = formatAutoSwitchReasonText(st);
        if (reasonMsg) {
          footText = reasonMsg;
          footTone = phase === 'error' ? 'error' : 'warn';
        }
      } else if (st?.lastSwitch?.toEmail) {
        footText = t('settings.account.autoSwitch.lastSwitchFmt', {
          from: st.lastSwitch.fromEmail || '--',
          to: st.lastSwitch.toEmail,
          model: st.lastSwitch.modelLabel || '--',
          prompt: st.lastSwitch.promptText || DEFAULT_AUTO_SWITCH_PROMPT_TEXT,
        });
        footTone = 'ok';
      }
      patchText(autoSwitchHintEl, footText);
      patchClasses(autoSwitchHintEl, {
        'is-ok': footTone === 'ok',
        'is-warn': footTone === 'warn',
        'is-error': footTone === 'error',
      });
    }

    // --- Official agy CLI Path Config & Detection Card ---
    let draftAgyCliPath = normalizeAgyCliPath(
      telemetryStore.getState().telemetry?.settings?.agyCliPath
    );
    let agyCliDetecting = false;
    let agyCliSaving = false;
    let agyCliDetectedOnce = false;
    let agyCliProbeStatus = null;

    const agyCliTitleEl = h('span', {
      className: 'acc-autoswitch-title',
      text: t('settings.account.agyCli.title'),
    });
    const agyCliModeBadgeEl = h('span', {
      className: 'acc-autoswitch-rule',
      text: t('settings.account.agyCli.modeAuto'),
    });
    const agyCliStatusPillEl = h('span', {
      className: 'acc-autoswitch-status',
      text: t('settings.account.agyCli.checking'),
    });
    const agyCliHintEl = h('div', {
      className: 'acc-cli-foot',
      text: '',
    });

    const agyCliInputEl = h('input', {
      type: 'text',
      className: 'acc-cli-input',
      value: draftAgyCliPath,
      spellcheck: false,
      autocomplete: 'off',
      placeholder: t('settings.account.agyCli.placeholder'),
      onKeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void handleSaveAgyCliPath();
        }
      },
    });

    const agyCliDetectLabelEl = h('span', { text: t('settings.account.agyCli.detectBtn') });
    const agyCliDetectBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn',
        onClick: () => void handleDetectAgyCli({ interactive: true }),
      },
      [createSvgIcon('search', { size: 12 }), agyCliDetectLabelEl]
    );

    const agyCliSaveLabelEl = h('span', { text: t('settings.account.agyCli.saveBtn') });
    const agyCliSaveBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn acc-btn-primary',
        onClick: () => void handleSaveAgyCliPath(),
      },
      [createSvgIcon('check', { size: 12 }), agyCliSaveLabelEl]
    );

    const agyCliResetLabelEl = h('span', { text: t('settings.account.agyCli.resetBtn') });
    const agyCliResetBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn',
        onClick: () => void handleResetAgyCliPath(),
      },
      [agyCliResetLabelEl]
    );

    const agyCliCardEl = h('div', { className: 'acc-cli-card' }, [
      h('div', { className: 'acc-cli-head' }, [
        h('div', { className: 'acc-cli-head-left' }, [
          createSvgIcon('folder', { size: 13 }),
          agyCliTitleEl,
          agyCliModeBadgeEl,
          agyCliStatusPillEl,
        ]),
      ]),
      h('div', { className: 'acc-cli-row' }, [
        agyCliInputEl,
        h('div', { className: 'acc-cli-actions' }, [
          agyCliDetectBtn,
          agyCliSaveBtn,
          agyCliResetBtn,
        ]),
      ]),
      agyCliHintEl,
    ]);

    function formatAgyCliSourceLabel(source) {
      if (source === 'manual') return t('settings.account.agyCli.sourceManual');
      if (source === 'env') return t('settings.account.agyCli.sourceEnv');
      if (source === 'path') return t('settings.account.agyCli.sourcePath');
      return t('settings.account.agyCli.sourceAuto');
    }

    function syncAgyCliCard(tel) {
      const settingsPath = normalizeAgyCliPath(
        tel?.settings?.agyCliPath !== undefined ? tel.settings.agyCliPath : draftAgyCliPath
      );
      if (settingsPath !== draftAgyCliPath) {
        draftAgyCliPath = settingsPath;
        if (!isElementFocused(agyCliInputEl)) {
          agyCliInputEl.value = draftAgyCliPath;
        }
      } else if (!isElementFocused(agyCliInputEl) && !agyCliSaving && !agyCliDetecting && !agyCliInputEl.value && draftAgyCliPath) {
        agyCliInputEl.value = draftAgyCliPath;
      }

      const st = agyCliProbeStatus;
      const isManualMode = Boolean(draftAgyCliPath || st?.mode === 'manual');
      patchText(
        agyCliModeBadgeEl,
        isManualMode
          ? t('settings.account.agyCli.modeManual')
          : t('settings.account.agyCli.modeAuto')
      );
      patchAttr(
        agyCliInputEl,
        'placeholder',
        st?.autoDetectedPath || t('settings.account.agyCli.placeholder')
      );

      let pillText = t('settings.account.agyCli.checking');
      let pillTone = 'neutral';
      let hintText = t('settings.account.agyCli.hintFallback');
      let hintTone = 'neutral';

      if (agyCliDetecting || agyCliSaving) {
        pillText = t('settings.account.agyCli.checking');
        pillTone = 'active';
      } else if (st) {
        if (st.manualInvalid && st.available && st.resolvedPath) {
          pillText = t('settings.account.agyCli.manualFallbackAuto');
          pillTone = 'warn';
          hintText = t('settings.account.agyCli.hintManualInvalidAuto', { path: st.resolvedPath });
          hintTone = 'warn';
        } else if (st.manualInvalid && !st.available) {
          pillText = t('settings.account.agyCli.manualInvalid');
          pillTone = 'error';
          hintText = t('settings.account.agyCli.hintManualInvalid');
          hintTone = 'error';
        } else if (st.available && st.resolvedPath) {
          pillText = st.version
            ? t('settings.account.agyCli.readyVersion', { ver: st.version })
            : t('settings.account.agyCli.ready');
          pillTone = 'ok';
          hintText = t('settings.account.agyCli.hintActive', {
            path: st.resolvedPath,
            source: formatAgyCliSourceLabel(st.source),
          });
          hintTone = 'ok';
        } else {
          pillText = t('settings.account.agyCli.fallback');
          pillTone = 'warn';
          hintText = t('settings.account.agyCli.hintFallback');
          hintTone = 'warn';
        }
      }

      patchText(agyCliStatusPillEl, pillText);
      patchClasses(agyCliStatusPillEl, {
        'is-ok': pillTone === 'ok',
        'is-active': pillTone === 'active',
        'is-warn': pillTone === 'warn',
        'is-error': pillTone === 'error',
      });
      patchText(agyCliHintEl, hintText);
      patchClasses(agyCliHintEl, {
        'is-ok': hintTone === 'ok',
        'is-warn': hintTone === 'warn',
        'is-error': hintTone === 'error',
      });
      patchAttr(agyCliHintEl, 'title', hintText || null);

      const busy = agyCliDetecting || agyCliSaving;
      agyCliDetectBtn.disabled = busy;
      agyCliSaveBtn.disabled = busy;
      agyCliResetBtn.disabled = busy || (!draftAgyCliPath && !normalizeAgyCliPath(agyCliInputEl.value));
    }

    async function runAgyCliProbe({ pathOverride = undefined, autoDetectOnly = false } = {}) {
      const payload = {
        verifyVersion: true,
        ...(autoDetectOnly ? { autoDetectOnly: true } : {}),
        ...(pathOverride !== undefined ? { path: pathOverride } : {}),
      };
      return callSidecarApi('/api/settings', {
        method: 'POST',
        body: { __agyCliAction: 'detect', payload },
        cdpTimeoutMs: 10000,
      });
    }

    async function handleDetectAgyCli({ interactive = false } = {}) {
      if (agyCliDetecting) return;
      agyCliDetecting = true;
      agyCliDetectedOnce = true;
      syncAgyCliCard(telemetryStore.getState().telemetry);
      try {
        const typedPath = normalizeAgyCliPath(agyCliInputEl.value);
        const res = await runAgyCliProbe({
          pathOverride: interactive ? typedPath : undefined,
        });
        if (destroyed) return;
        if (res && typeof res === 'object') {
          agyCliProbeStatus = res;
          if (interactive) {
            if (res.available && res.resolvedPath) {
              if (res.manualInvalid && res.autoDetectedPath) {
                agyCliInputEl.value = res.autoDetectedPath;
              }
              showFeedback(
                t('settings.account.agyCli.detectedToast', { path: res.resolvedPath }),
                { tone: res.manualInvalid ? 'warn' : 'ok', autoClearMs: 3200 }
              );
            } else {
              showFeedback(t('settings.account.agyCli.notFoundToast'), {
                tone: 'warn',
                autoClearMs: 3500,
              });
            }
          }
        }
      } catch {
        if (!destroyed && interactive) {
          showFeedback(t('settings.account.agyCli.notFoundToast'), {
            tone: 'warn',
            autoClearMs: 3500,
          });
        }
      } finally {
        if (!destroyed) {
          agyCliDetecting = false;
          syncAgyCliCard(telemetryStore.getState().telemetry);
        }
      }
    }

    async function handleSaveAgyCliPath() {
      if (agyCliSaving) return;
      const nextPath = normalizeAgyCliPath(agyCliInputEl.value);
      agyCliInputEl.value = nextPath;
      agyCliSaving = true;
      syncAgyCliCard(telemetryStore.getState().telemetry);
      try {
        await saveSettingsPatch({ agyCliPath: nextPath });
        if (destroyed) return;
        draftAgyCliPath = nextPath;
        const probeRes = await runAgyCliProbe({ pathOverride: nextPath }).catch(() => null);
        if (destroyed) return;
        if (probeRes && typeof probeRes === 'object') {
          agyCliProbeStatus = probeRes;
        }
        showFeedback(t('settings.saved'), {
          tone: probeRes?.manualInvalid ? 'warn' : 'ok',
          autoClearMs: 2200,
        });
      } catch {
        if (!destroyed) {
          showFeedback(t('settings.saveFailed'), { tone: 'error', autoClearMs: 2800 });
        }
      } finally {
        if (!destroyed) {
          agyCliSaving = false;
          syncAgyCliCard(telemetryStore.getState().telemetry);
        }
      }
    }

    async function handleResetAgyCliPath() {
      if (agyCliSaving) return;
      agyCliInputEl.value = '';
      await handleSaveAgyCliPath();
    }

    function showFeedback(text, { tone = 'neutral', autoClearMs = 3000 } = {}) {
      if (feedbackTimer) {
        clearTimeout(feedbackTimer);
        feedbackTimer = null;
      }
      patchText(feedbackEl, text || '');
      patchClasses(feedbackEl, {
        'is-error': tone === 'error',
        'is-ok': tone === 'ok',
      });
      if (text && autoClearMs > 0) {
        feedbackTimer = setTimeout(() => {
          feedbackTimer = null;
          if (destroyed) return;
          patchText(feedbackEl, '');
          patchClasses(feedbackEl, { 'is-error': false, 'is-ok': false });
        }, autoClearMs);
      }
    }

    function mergeAccountMeta(rawMeta) {
      if (!rawMeta || typeof rawMeta !== 'object') return;
      for (const [rawEmail, info] of Object.entries(rawMeta)) {
        const key = String(rawEmail || '').trim().toLowerCase();
        if (!key || !info || typeof info !== 'object') continue;
        const prev = accountMetaMap.get(key) || {};
        const nextPools = Array.isArray(info.pools) && info.pools.length
          ? info.pools
          : Array.isArray(prev.pools)
            ? prev.pools
            : [];
        const tierName = info.tierName || prev.tierName || '';
        const tierId = info.tierId || prev.tierId || '';
        const tier =
          normalizeAccTier(tierName, tierId, info.tier) ||
          normalizeAccTier(prev.tierName, prev.tierId, prev.tier) ||
          '';
        accountMetaMap.set(key, {
          ...prev,
          name: info.name || prev.name || '',
          avatarUrl: info.avatarUrl || prev.avatarUrl || '',
          tier,
          tierId,
          tierName,
          pools: nextPools,
          updatedAt: Math.max(Number(prev.updatedAt || 0), Number(info.updatedAt || 0)),
          error: '',
        });
      }
    }

    // --- Add Account Workbench (OAuth Browser Login + Token / JSON Batch Import) ---
    const tabOAuthLabel = h('span', { text: t('settings.account.tabOAuth') });
    const tabJsonLabel = h('span', { text: t('settings.account.tabJson') });

    const tabOAuthBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-add-tab is-active',
        onClick: () => {
          addMode = 'oauth';
          syncAddWorkbench();
        },
      },
      [createSvgIcon('globe', { size: 12 }), tabOAuthLabel]
    );
    const tabJsonBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-add-tab',
        onClick: () => {
          addMode = 'json';
          syncAddWorkbench();
        },
      },
      [createSvgIcon('key', { size: 12 }), tabJsonLabel]
    );

    // OAuth Pane controls
    const oauthNoticeTextEl = h('span', { text: t('settings.account.oauthNotice') });
    const oauthStartLabel = h('span', { text: t('settings.account.oauthStart') });
    const oauthStartBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn acc-btn-primary',
        onClick: () => void handleStartOAuth(),
      },
      [createSvgIcon('globe', { size: 12 }), oauthStartLabel]
    );
    const oauthContinueLabel = h('span', { text: t('settings.account.oauthContinue') });
    const oauthContinueBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn',
        disabled: true,
        onClick: () => void handleCompleteOAuth(),
      },
      [createSvgIcon('check', { size: 12 }), oauthContinueLabel]
    );
    const oauthCancelLabel = h('span', { text: t('settings.account.oauthCancel') });
    const oauthCancelBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn acc-btn-ghost',
        hidden: true,
        onClick: () => void handleCancelOAuth(),
      },
      [oauthCancelLabel]
    );

    const oauthStatusDot = h('span', { className: 'acc-oauth-dot' });
    const oauthStatusMsg = h('span', { className: 'acc-oauth-status-msg', text: '' });
    const oauthStatusBanner = h('div', { className: 'acc-oauth-status', hidden: true }, [
      oauthStatusDot,
      oauthStatusMsg,
    ]);

    const oauthLinkLabelEl = h('label', {
      className: 'acc-field-label',
      text: t('settings.account.oauthLinkLabel'),
    });
    const oauthLinkInput = h('input', {
      type: 'text',
      readonly: true,
      className: 'acc-input acc-mono',
      value: '',
      onClick: () => oauthLinkInput.select(),
    });
    const oauthCopyLabel = h('span', { text: t('settings.account.oauthCopy') });
    const oauthCopyBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn',
        onClick: async () => {
          const ok = await copyTextSafe(oauthState.authUrl);
          if (ok) {
            if (copyFlashTimer) clearTimeout(copyFlashTimer);
            patchText(oauthCopyLabel, t('settings.account.oauthCopied'));
            copyFlashTimer = setTimeout(() => {
              copyFlashTimer = null;
              if (!destroyed) patchText(oauthCopyLabel, t('settings.account.oauthCopy'));
            }, 1800);
          }
        },
      },
      [createSvgIcon('copy', { size: 12 }), oauthCopyLabel]
    );
    const oauthOpenLabel = h('span', { text: t('settings.account.oauthOpen') });
    const oauthOpenBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn',
        onClick: () => {
          if (!oauthState.sessionId) return;
          void dispatchAccountApiUpdate({ action: 'oauthOpenBrowser', sessionId: oauthState.sessionId }, 6000).catch(() => {});
        },
      },
      [createSvgIcon('external', { size: 12 }), oauthOpenLabel]
    );
    const oauthLinkGroup = h('div', { className: 'acc-field', hidden: true }, [
      oauthLinkLabelEl,
      h('div', { className: 'acc-input-row' }, [oauthLinkInput, oauthCopyBtn, oauthOpenBtn]),
    ]);

    const oauthCallbackLabelEl = h('label', {
      className: 'acc-field-label',
      text: t('settings.account.oauthCallbackLabel'),
    });
    const oauthCallbackInput = h('input', {
      type: 'text',
      autocomplete: 'off',
      className: 'acc-input acc-mono',
      placeholder: t('settings.account.oauthCallbackPlaceholder'),
      onKeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void handleCompleteOAuth();
        }
      },
    });
    const oauthVerifyLabel = h('span', { text: t('settings.account.importBtn') });
    const oauthVerifyBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn',
        onClick: () => void handleCompleteOAuth(),
      },
      [oauthVerifyLabel]
    );
    const oauthCallbackGroup = h('div', { className: 'acc-field', hidden: true }, [
      oauthCallbackLabelEl,
      h('div', { className: 'acc-input-row' }, [oauthCallbackInput, oauthVerifyBtn]),
    ]);

    const oauthPaneEl = h('div', { className: 'acc-add-pane' }, [
      h('div', { className: 'acc-oauth-notice' }, [
        createSvgIcon('globe', { size: 14 }),
        oauthNoticeTextEl,
      ]),
      h('div', { className: 'acc-oauth-actions' }, [
        oauthStartBtn,
        oauthContinueBtn,
        oauthCancelBtn,
      ]),
      oauthStatusBanner,
      oauthLinkGroup,
      oauthCallbackGroup,
    ]);

    // Token / JSON Pane controls
    const jsonHintEl = h('div', {
      className: 'acc-field-hint',
      text: t('settings.account.jsonHint'),
    });
    const jsonTextarea = h('textarea', {
      className: 'acc-textarea acc-mono',
      rows: '4',
      placeholder: t('settings.account.jsonPlaceholder'),
    });
    const jsonFileNameChip = h('span', { className: 'acc-file-chip', hidden: true, text: '' });
    const jsonFileInput = h('input', {
      type: 'file',
      accept: '.json,.txt,application/json,text/plain',
      hidden: true,
      onChange: async () => {
        const file = jsonFileInput.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          jsonTextarea.value = text;
          selectedFileName = file.name;
          patchText(jsonFileNameChip, file.name);
          patchAttr(jsonFileNameChip, 'hidden', false);
        } catch {
          showFeedback(t('settings.account.invalidCredential'), { tone: 'error' });
        } finally {
          jsonFileInput.value = '';
        }
      },
    });
    const chooseFileLabel = h('span', { text: t('settings.account.chooseFile') });
    const chooseFileBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn',
        onClick: () => jsonFileInput.click(),
      },
      [createSvgIcon('upload', { size: 12 }), chooseFileLabel]
    );
    const clearJsonLabel = h('span', { text: t('settings.account.clearInput') });
    const clearJsonBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn acc-btn-ghost',
        onClick: () => {
          jsonTextarea.value = '';
          selectedFileName = '';
          patchText(jsonFileNameChip, '');
          patchAttr(jsonFileNameChip, 'hidden', true);
        },
      },
      [clearJsonLabel]
    );
    const importJsonLabel = h('span', { text: t('settings.account.importBtn') });
    const importJsonBtn = h(
      'button',
      {
        type: 'button',
        className: 'acc-btn acc-btn-primary',
        onClick: () => void handleImportBatchJson(),
      },
      [createSvgIcon('check', { size: 12 }), importJsonLabel]
    );

    const jsonPaneEl = h('div', { className: 'acc-add-pane', hidden: true }, [
      jsonHintEl,
      jsonTextarea,
      jsonFileInput,
      h('div', { className: 'acc-json-foot' }, [
        h('div', { className: 'acc-json-foot-left' }, [chooseFileBtn, jsonFileNameChip]),
        h('div', { className: 'acc-json-foot-right' }, [clearJsonBtn, importJsonBtn]),
      ]),
    ]);

    const addPanelEl = h('section', { className: 'acc-add-panel', hidden: true }, [
      h('div', { className: 'acc-add-head' }, [
        h('div', { className: 'acc-add-tabs' }, [tabOAuthBtn, tabJsonBtn]),
        h(
          'button',
          {
            type: 'button',
            className: 'acc-icon-btn',
            title: t('settings.account.oauthCancel'),
            onClick: () => {
              addPanelOpen = false;
              syncAddWorkbench();
              props?.onLayoutChange?.();
            },
          },
          [createSvgIcon('close', { size: 13 })]
        ),
      ]),
      oauthPaneEl,
      jsonPaneEl,
    ]);

    function syncAddWorkbench() {
      patchAttr(addPanelEl, 'hidden', !addPanelOpen);
      patchClasses(addToggleBtn, { 'is-open': addPanelOpen });
      patchClasses(tabOAuthBtn, { 'is-active': addMode === 'oauth' });
      patchClasses(tabJsonBtn, { 'is-active': addMode === 'json' });
      patchAttr(oauthPaneEl, 'hidden', addMode !== 'oauth');
      patchAttr(jsonPaneEl, 'hidden', addMode !== 'json');

      const hasSession = Boolean(oauthState.sessionId);
      const isPending = oauthState.status === 'pending';
      patchAttr(oauthStartBtn, 'disabled', oauthState.busy);
      patchText(
        oauthStartLabel,
        oauthState.busy ? t('settings.account.oauthStarting') : t('settings.account.oauthStart')
      );
      patchAttr(oauthContinueBtn, 'disabled', oauthState.busy || !hasSession);
      patchAttr(oauthVerifyBtn, 'disabled', oauthState.busy || !hasSession);
      patchAttr(oauthCancelBtn, 'hidden', !isPending);

      const hasUrl = Boolean(oauthState.authUrl);
      patchAttr(oauthLinkGroup, 'hidden', !hasUrl);
      if (oauthLinkInput.value !== (oauthState.authUrl || '')) {
        oauthLinkInput.value = oauthState.authUrl || '';
      }
      patchAttr(oauthCallbackGroup, 'hidden', !hasSession);

      const showBanner = oauthState.status !== 'idle';
      patchAttr(oauthStatusBanner, 'hidden', !showBanner);
      patchClasses(oauthStatusBanner, {
        'is-pending': oauthState.status === 'pending',
        'is-success': oauthState.status === 'success',
        'is-error': oauthState.status === 'error' || oauthState.status === 'expired',
      });
      if (oauthState.status === 'pending') {
        patchText(oauthStatusMsg, t('settings.account.oauthPending'));
      } else if (oauthState.status === 'success') {
        patchText(
          oauthStatusMsg,
          t('settings.account.oauthSuccess', { email: oauthState.email || '' })
        );
      } else if (oauthState.status === 'expired') {
        patchText(oauthStatusMsg, t('settings.account.oauthExpired'));
      } else if (oauthState.status === 'error') {
        patchText(oauthStatusMsg, formatAccError({ error: oauthState.error }));
      } else {
        patchText(oauthStatusMsg, '');
      }

      patchAttr(importJsonBtn, 'disabled', jsonImporting);
      patchText(
        importJsonLabel,
        jsonImporting ? t('settings.account.importing') : t('settings.account.importBtn')
      );
      patchAttr(refreshAllBtn, 'disabled', refreshingAll);
      patchClasses(refreshAllBtn, { 'is-spinning': refreshingAll });
      patchText(
        refreshAllLabel,
        refreshingAll ? t('settings.account.refreshingAll') : t('settings.account.refreshAll')
      );
      patchAttr(captureBtn, 'disabled', capturingCurrent);
      patchAttr(relaunchBtn, 'disabled', relaunching);
    }

    function stopOAuthPolling() {
      if (oauthPollTimer) {
        clearInterval(oauthPollTimer);
        oauthPollTimer = null;
      }
      oauthPollInFlight = false;
    }

    function applyOAuthSuccessResult(payload) {
      stopOAuthPolling();
      oauthState.status = 'success';
      const inner = payload?.result || payload;
      const email = inner?.email || payload?.email || oauthState.email || '';
      oauthState.email = email;
      if (Array.isArray(inner?.accounts)) accountList = inner.accounts;
      if (inner?.selectedEmail !== undefined) accountSelectedEmail = inner.selectedEmail || '';
      mergeAccountMeta(payload?.accountMeta);
      mergeAccountMeta(inner?.accountMeta);
      oauthCallbackInput.value = '';
      quotaTrendCard.refs.refreshLabels();
      syncAddWorkbench();
      renderAccountList();
      emitAccountsChanged();
      if (email) {
        showFeedback(t('settings.account.oauthSuccess', { email }), { tone: 'ok', autoClearMs: 4000 });
        const meta = accountMetaMap.get(email);
        if (!Array.isArray(meta?.pools) || !meta.pools.length) {
          void fetchSingleAccountQuota(email);
        }
      }
    }

    async function pollOAuthOnce() {
      if (destroyed || !oauthState.sessionId || oauthPollInFlight) return;
      oauthPollInFlight = true;
      try {
        const res = await dispatchAccountApiUpdate({ action: 'oauthStatus', sessionId: oauthState.sessionId }, 6000);
        if (destroyed || !res) return;
        if (res.status === 'success') {
          applyOAuthSuccessResult(res);
        } else if (res.status === 'error' || res.status === 'expired' || res.status === 'cancelled') {
          stopOAuthPolling();
          oauthState.status = res.status;
          oauthState.error = res.error || '';
          syncAddWorkbench();
        }
      } catch {} finally {
        oauthPollInFlight = false;
      }
    }

    async function handleStartOAuth() {
      if (oauthState.busy) return;
      stopOAuthPolling();
      oauthState.busy = true;
      oauthState.error = '';
      syncAddWorkbench();
      try {
        const res = await dispatchAccountApiUpdate({ action: 'oauthStart', openBrowser: true }, 15000);
        if (destroyed) return;
        if (res?.error) {
          oauthState.status = 'error';
          oauthState.error = res.error;
          showFeedback(formatAccError(res), { tone: 'error', autoClearMs: 4000 });
        } else {
          oauthState.sessionId = res.sessionId || '';
          oauthState.status = res.status || 'pending';
          oauthState.authUrl = res.authUrl || '';
          oauthState.redirectUri = res.redirectUri || '';
          oauthState.email = '';
          oauthCallbackInput.value = '';
          oauthPollTimer = setInterval(() => void pollOAuthOnce(), 1500);
        }
      } catch (err) {
        if (!destroyed) {
          oauthState.status = 'error';
          oauthState.error = err?.message || 'oauthUnavailable';
          showFeedback(formatAccError(err), { tone: 'error', autoClearMs: 4000 });
        }
      } finally {
        if (!destroyed) {
          oauthState.busy = false;
          syncAddWorkbench();
          props?.onLayoutChange?.();
        }
      }
    }

    async function handleCompleteOAuth() {
      if (oauthState.busy || !oauthState.sessionId) return;
      oauthState.busy = true;
      syncAddWorkbench();
      try {
        const callbackUrl = oauthCallbackInput.value.trim();
        const res = await dispatchAccountApiUpdate({ action: 'oauthComplete', sessionId: oauthState.sessionId, callbackUrl }, 18000);
        if (destroyed) return;
        if (res?.error) {
          showFeedback(formatAccError(res), { tone: 'error', autoClearMs: 4000 });
        } else if (res?.status === 'success') {
          applyOAuthSuccessResult(res);
        } else if (res?.status === 'error' || res?.status === 'expired') {
          stopOAuthPolling();
          oauthState.status = res.status;
          oauthState.error = res.error || '';
          showFeedback(formatAccError({ error: res.error || 'oauthExpired' }), {
            tone: 'error',
            autoClearMs: 4000,
          });
        } else {
          showFeedback(t('settings.account.oauthPending'), { tone: 'neutral', autoClearMs: 3000 });
        }
      } catch (err) {
        if (!destroyed) showFeedback(formatAccError(err), { tone: 'error', autoClearMs: 4000 });
      } finally {
        if (!destroyed) {
          oauthState.busy = false;
          syncAddWorkbench();
        }
      }
    }

    async function handleCancelOAuth() {
      const sid = oauthState.sessionId;
      stopOAuthPolling();
      oauthState.status = 'idle';
      oauthState.sessionId = '';
      oauthState.authUrl = '';
      oauthState.error = '';
      oauthCallbackInput.value = '';
      syncAddWorkbench();
      if (sid) {
        void dispatchAccountApiUpdate({ action: 'oauthCancel', sessionId: sid }, 5000).catch(() => {});
      }
    }

    async function handleImportBatchJson() {
      if (jsonImporting) return;
      const credential = jsonTextarea.value.trim();
      if (!credential) {
        showFeedback(t('settings.account.invalidCredential'), { tone: 'error', autoClearMs: 3000 });
        return;
      }
      jsonImporting = true;
      showFeedback(t('settings.account.importing'), { tone: 'neutral', autoClearMs: 0 });
      syncAddWorkbench();
      try {
        const res = await dispatchAccountApiUpdate({ action: 'importBatch', credential }, 30000);
        if (destroyed) return;
        if (res?.error) {
          showFeedback(formatAccError(res), { tone: 'error', autoClearMs: 4500 });
        } else {
          if (Array.isArray(res?.accounts)) accountList = res.accounts;
          if (res?.selectedEmail !== undefined) accountSelectedEmail = res.selectedEmail || '';
          mergeAccountMeta(res?.accountMeta);
          jsonTextarea.value = '';
          selectedFileName = '';
          patchText(jsonFileNameChip, '');
          patchAttr(jsonFileNameChip, 'hidden', true);

          const imported = Array.isArray(res?.importedEmails) ? res.importedEmails : [];
          const failedCount = Number(res?.failedCount || 0);
          showFeedback(
            failedCount > 0
              ? t('settings.account.importBatchSummary', { ok: imported.length, fail: failedCount })
              : t('settings.account.saved'),
            { tone: 'ok', autoClearMs: 3500 }
          );
          renderAccountList();
          emitAccountsChanged();
          const needQuota = imported.filter((em) => {
            const m = accountMetaMap.get(em);
            return !Array.isArray(m?.pools) || !m.pools.length;
          });
          if (needQuota.length) {
            void fetchAccountsQuotaBatch(needQuota, { concurrency: 2 });
          }
        }
      } catch (err) {
        if (!destroyed) showFeedback(formatAccError(err), { tone: 'error', autoClearMs: 4500 });
      } finally {
        if (!destroyed) {
          jsonImporting = false;
          syncAddWorkbench();
        }
      }
    }

    async function handleCaptureCurrent() {
      if (capturingCurrent) return;
      capturingCurrent = true;
      showFeedback(t('settings.saving'), { tone: 'neutral', autoClearMs: 0 });
      syncAddWorkbench();
      try {
        const res = await dispatchAccountApiUpdate({ action: 'capture' }, 15000);
        if (destroyed) return;
        if (res?.error) {
          showFeedback(formatAccError(res), { tone: 'error', autoClearMs: 4000 });
        } else {
          if (Array.isArray(res?.accounts)) accountList = res.accounts;
          if (res?.selectedEmail !== undefined) accountSelectedEmail = res.selectedEmail || '';
          mergeAccountMeta(res?.accountMeta);
          showFeedback(t('settings.account.saved'), { tone: 'ok', autoClearMs: 2800 });
          renderAccountList();
          emitAccountsChanged();
        }
      } catch (err) {
        if (!destroyed) showFeedback(formatAccError(err), { tone: 'error', autoClearMs: 4000 });
      } finally {
        if (!destroyed) {
          capturingCurrent = false;
          syncAddWorkbench();
        }
      }
    }

    async function handleRelaunch() {
      if (relaunching) return;
      relaunching = true;
      showFeedback(t('settings.account.relaunching'), { tone: 'neutral', autoClearMs: 0 });
      syncAddWorkbench();
      try {
        const res = await triggerBridgeHostRelaunch();
        if (res?.ok === false) {
          showFeedback(res?.message || t('settings.account.relaunchFailed'), {
            tone: 'error',
            autoClearMs: 4000,
          });
        }
      } catch {
        showFeedback(t('settings.account.relaunchFailed'), { tone: 'error', autoClearMs: 4000 });
      } finally {
        if (!destroyed) {
          relaunching = false;
          syncAddWorkbench();
        }
      }
    }

    async function fetchSingleAccountQuota(email) {
      if (!email || loadingQuotaEmails.has(email)) return;
      loadingQuotaEmails.add(email);
      renderAccountList();
      try {
        const res = await dispatchAccountApiUpdate({ action: 'quota', email }, 26000);
        if (destroyed) return;
        if (res?.error) {
          const errText = formatAccError(res);
          const prev = accountMetaMap.get(email) || {};
          accountMetaMap.set(email, { ...prev, error: errText });
          showFeedback(errText, { tone: 'error', autoClearMs: 4500 });
        } else {
          if (res?.accountMeta) {
            mergeAccountMeta(res.accountMeta);
          } else {
            const prev = accountMetaMap.get(email) || {};
            accountMetaMap.set(email, {
              ...prev,
              tier: res?.tier || prev.tier || '',
              tierId: res?.tierId || prev.tierId || '',
              tierName: res?.tierName || prev.tierName || '',
              pools: Array.isArray(res?.pools) ? res.pools : (prev.pools || []),
              updatedAt: Date.now(),
              error: '',
            });
          }
          emitAccountsChanged();
        }
      } catch (err) {
        if (!destroyed) {
          const errText = formatAccError(err);
          const prev = accountMetaMap.get(email) || {};
          accountMetaMap.set(email, { ...prev, error: errText });
          showFeedback(errText, { tone: 'error', autoClearMs: 4500 });
        }
      } finally {
        loadingQuotaEmails.delete(email);
        if (!destroyed) renderAccountList();
      }
    }

    async function fetchAccountsQuotaBatch(emails, { concurrency = 2 } = {}) {
      const queue = emails.filter((em) => em && !loadingQuotaEmails.has(em));
      if (!queue.length) return;
      let cursor = 0;
      const workerCount = Math.min(Math.max(1, concurrency), queue.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (!destroyed && cursor < queue.length) {
            const target = queue[cursor++];
            if (target) await fetchSingleAccountQuota(target);
          }
        })
      );
    }

    async function refreshAllAccounts() {
      if (refreshingAll) return;
      refreshingAll = true;
      syncAddWorkbench();
      try {
        await fetchTelemetry({ force: true }).catch(() => null);
        if (destroyed) return;
        const tel = telemetryStore.getState().telemetry;
        const hostEmail = String(tel?.account?.email || tel?.user?.email || '').trim().toLowerCase();
        const hasLivePools = Array.isArray(tel?.quotas?.pools) && tel.quotas.pools.length > 0;
        const batchTargets = accountList.filter((em) => {
          const clean = String(em || '').trim().toLowerCase();
          if (!clean) return false;
          // Active host account already refreshed via fast local LS RPC telemetry above.
          if (hostEmail && clean === hostEmail && hasLivePools) return false;
          return true;
        });
        await fetchAccountsQuotaBatch(batchTargets, { concurrency: 1 });
        if (destroyed) return;
        emitAccountsChanged();
      } finally {
        if (!destroyed) {
          refreshingAll = false;
          syncAddWorkbench();
          renderAccountList();
        }
      }
    }

    async function handleSwitchAccount(email) {
      if (!email || switchingEmail) return;
      switchingEmail = email;
      showFeedback(t('settings.account.switching'), { tone: 'neutral', autoClearMs: 0 });
      renderAccountList();
      try {
        const res = await dispatchAccountApiUpdate({ action: 'switch', email }, 18000);
        if (destroyed) return;
        if (res?.error) {
          showFeedback(formatAccError(res), { tone: 'error', autoClearMs: 4500 });
        } else {
          if (Array.isArray(res?.accounts)) accountList = res.accounts;
          if (res?.selectedEmail !== undefined) accountSelectedEmail = res.selectedEmail || '';
          mergeAccountMeta(res?.accountMeta);
          void fetchTelemetry({ force: true });
          emitAccountsChanged();
          showFeedback(
            res?.confirmed
              ? t('settings.account.switched')
              : t('settings.account.pending', { email }),
            { tone: 'ok', autoClearMs: 5000 }
          );
        }
      } catch (err) {
        if (!destroyed) showFeedback(formatAccError(err), { tone: 'error', autoClearMs: 4500 });
      } finally {
        if (!destroyed) {
          switchingEmail = '';
          renderAccountList();
        }
      }
    }

    function disarmRemove() {
      armedRemoveEmail = '';
      if (armedRemoveTimer) {
        clearTimeout(armedRemoveTimer);
        armedRemoveTimer = null;
      }
    }

    async function handleRemoveAccount(email) {
      if (!email || removingEmail) return;
      if (armedRemoveEmail !== email) {
        disarmRemove();
        armedRemoveEmail = email;
        renderAccountList();
        armedRemoveTimer = setTimeout(() => {
          armedRemoveTimer = null;
          if (!destroyed) {
            armedRemoveEmail = '';
            renderAccountList();
          }
        }, 3000);
        return;
      }
      disarmRemove();
      removingEmail = email;
      renderAccountList();
      try {
        const res = await dispatchAccountApiUpdate({ action: 'remove', email }, 12000);
        if (destroyed) return;
        if (res?.error) {
          showFeedback(formatAccError(res), { tone: 'error', autoClearMs: 4000 });
        } else {
          if (Array.isArray(res?.accounts)) accountList = res.accounts;
          if (res?.selectedEmail !== undefined) accountSelectedEmail = res.selectedEmail || '';
          accountMetaMap.delete(email);
          mergeAccountMeta(res?.accountMeta);
          showFeedback(t('settings.account.removed'), { tone: 'ok', autoClearMs: 2800 });
          emitAccountsChanged();
        }
      } catch (err) {
        if (!destroyed) showFeedback(formatAccError(err), { tone: 'error', autoClearMs: 4000 });
      } finally {
        if (!destroyed) {
          removingEmail = '';
          renderAccountList();
        }
      }
    }

    // --- Compact Account Card Grid ---
    const gridEl = h('div', { className: 'acc-grid' });

    function buildQuotaBarNode({ windowLabel, poolLabel, remPctRaw, resetIso }) {
      const remPct = Math.max(0, Math.min(100, Number(remPctRaw)));
      const remStr = Number.isInteger(remPct) ? String(remPct) : remPct.toFixed(1);
      const usedPct = Math.max(0, Math.min(100, 100 - remPct));
      const usedStr = Number.isInteger(usedPct) ? String(usedPct) : usedPct.toFixed(1);
      const toneClass = remPct <= 15 ? ' is-danger' : remPct <= 30 ? ' is-warn' : '';
      const isIdleReset = !resetIso && remPct >= 99.95;
      const shortReset = isIdleReset ? t('fmt.resetIdleShort') : formatCompactReset(resetIso);
      const fullReset = isIdleReset ? t('fmt.resetIdle') : formatCountdown(resetIso);
      const tipText = t('settings.account.quotaHoverTip', {
        used: usedStr,
        rem: remStr,
        reset: fullReset,
      });

      return h('div', { className: 'acc-q-item', title: tipText }, [
        h('div', { className: 'acc-q-head' }, [
          h('span', { className: 'acc-q-label', text: `${windowLabel} · ${poolLabel}` }),
          h('span', {
            className: `acc-q-meta${toneClass}`,
            text: `${shortReset} · ${t('settings.account.quotaLeft', { pct: remStr })}`,
          }),
        ]),
        h('div', { className: 'acc-q-track' }, [
          h('div', {
            className: `acc-q-fill${toneClass}`,
            style: `width: ${remPct}%`,
          }),
        ]),
      ]);
    }

    function renderAccountCard(email, activeEmail, tel) {
      const isActive = Boolean(activeEmail && email === activeEmail);
      const isLoading = loadingQuotaEmails.has(email);
      const cached = accountMetaMap.get(email) || {};

      let pools = Array.isArray(cached.pools) ? cached.pools : [];
      let tierName = cached.tierName || '';
      let tier = normalizeAccTier(cached.tierId, tierName, cached.tier);
      let updatedAt = cached.updatedAt || 0;

      if (isActive && tel) {
        const livePools = Array.isArray(tel.quotas?.pools)
          ? tel.quotas.pools.filter((p) => p && (p.remainingPct != null || p.weeklyRemainingPct != null))
          : [];
        if (livePools.length) {
          pools = livePools;
          const parsedIsoTs =
            typeof tel?.timestamp === 'string'
              ? Date.parse(tel.timestamp)
              : Number(tel?.timestamp || 0);
          const liveTs =
            Number.isFinite(parsedIsoTs) && parsedIsoTs > 0
              ? parsedIsoTs
              : Number(tel?.quotas?.meta?.fetchedAtMs || 0);
          updatedAt = liveTs > updatedAt ? liveTs : (updatedAt || Date.now());
        }
        const liveTierName = tel.account?.tierName || '';
        const liveTierId = tel.account?.tierId || '';
        const livePlan = tel.account?.planName || '';
        const liveTier = normalizeAccTier(liveTierId, liveTierName, livePlan);
        if (liveTier) tier = liveTier;
        if (liveTierName) tierName = liveTierName;
      }

      const orderedPools = [...pools]
        .filter((p) => p && (p.remainingPct != null || p.weeklyRemainingPct != null))
        .sort((a, b) => poolSortOrder(a) - poolSortOrder(b));

      const avatarUrl =
        cached.avatarUrl || (isActive && tel?.account?.avatarUrl ? tel.account.avatarUrl : '');
      const displayName = cached.name || (isActive && tel?.account?.name ? tel.account.name : '');
      const initial = ((displayName || email)[0] || 'U').toUpperCase();
      const avatarChild =
        avatarUrl && (avatarUrl.startsWith('data:image/') || avatarUrl.startsWith('https://'))
          ? h('img', {
              src: avatarUrl,
              alt: '',
              onError: (e) => {
                const parent = e.currentTarget?.parentElement;
                if (parent) parent.textContent = initial;
              },
            })
          : initial;
      const isArmedRemove = armedRemoveEmail === email;
      const isSwitchingThis = switchingEmail === email;
      const isRemovingThis = removingEmail === email;

      const card = h('article', {
        className: `acc-card${isActive ? ' is-active' : ''}`,
      });

      const badges = [];
      if (tier) {
        badges.push(
          h('span', {
            className: `acc-tier-tag tier-${tier}`,
            text: tier.toUpperCase(),
          })
        );
      }
      if (isActive) {
        badges.push(
          h('span', {
            className: 'acc-active-pill',
            text: t('settings.account.active'),
          })
        );
      }

      const prioMap = normalizeAutoSwitchAccountPriorities(
        tel?.settings?.autoSwitchAccountPriorities
      );
      const curPrio = prioMap[email] ?? 0;
      const prioOptions = [
        { val: '0', label: t('settings.account.autoSwitch.prioDefault') },
        ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ val: String(n), label: `P${n}` })),
        ...(curPrio >= 10 ? [{ val: String(curPrio), label: `P${curPrio}` }] : []),
        { val: String(AUTO_SWITCH_PRIORITY_SKIP), label: t('settings.account.autoSwitch.prioSkip') },
      ];
      const prioSelect = CustomSelect({
        className: `acc-prio-select${curPrio >= 1 ? ' is-priority' : curPrio === AUTO_SWITCH_PRIORITY_SKIP ? ' is-skip' : ''}`,
        ariaLabel: t('settings.account.autoSwitch.prioLabel'),
        title: t('settings.account.autoSwitch.prioLabel'),
        modelValue: String(curPrio),
        options: prioOptions.map((opt) => ({ value: opt.val, label: opt.label })),
        onOpenChange: (open) => {
          prioSelectBusy = Boolean(open);
          if (!open && pendingGridRender && !destroyed) {
            pendingGridRender = false;
            renderAccountList();
          }
        },
        onUpdateModelValue: async (val) => {
          prioSelectBusy = false;
          pendingGridRender = false;
          const rawNum = Number(val ?? 0);
          const curMap = normalizeAutoSwitchAccountPriorities(
            telemetryStore.getState().telemetry?.settings?.autoSwitchAccountPriorities
          );
          const nextMap = { ...curMap };
          if (rawNum === AUTO_SWITCH_PRIORITY_SKIP) {
            nextMap[email] = AUTO_SWITCH_PRIORITY_SKIP;
          } else if (rawNum >= MIN_AUTO_SWITCH_PRIORITY) {
            nextMap[email] = Math.min(MAX_AUTO_SWITCH_PRIORITY, Math.round(rawNum));
          } else {
            delete nextMap[email];
          }
          try {
            await saveSettingsPatch({ autoSwitchAccountPriorities: nextMap });
            showFeedback(t('settings.saved'), { tone: 'ok', autoClearMs: 1800 });
          } catch {
            showFeedback(t('settings.saveFailed'), { tone: 'error', autoClearMs: 2500 });
          }
        },
      });
      prioSelectInstances.push(prioSelect);
      badges.push(prioSelect.el);

      const refreshBtn = h(
        'button',
        {
          type: 'button',
          className: `acc-icon-btn${isLoading ? ' is-spinning' : ''}`,
          title: t('settings.account.loadQuota'),
          disabled: isLoading,
          onClick: () => void fetchSingleAccountQuota(email),
        },
        [createSvgIcon('refresh', { size: 12 })]
      );

      const switchBtn = isActive
        ? null
        : h(
            'button',
            {
              type: 'button',
              className: 'acc-btn-xs',
              disabled: Boolean(switchingEmail) || isRemovingThis,
              onClick: () => void handleSwitchAccount(email),
            },
            [isSwitchingThis ? t('settings.saving') : t('settings.account.switch')]
          );

      const removeBtn = isArmedRemove
        ? h(
            'button',
            {
              type: 'button',
              className: 'acc-btn-xs is-danger-armed',
              disabled: isRemovingThis,
              onClick: () => void handleRemoveAccount(email),
            },
            [t('settings.account.confirmRemove')]
          )
        : h(
            'button',
            {
              type: 'button',
              className: 'acc-icon-btn is-danger',
              title: t('settings.account.remove'),
              disabled: isRemovingThis,
              onClick: () => void handleRemoveAccount(email),
            },
            [createSvgIcon('trash', { size: 12 })]
          );

      card.appendChild(
        h('div', { className: 'acc-card-head' }, [
          h('div', { className: 'acc-card-id' }, [
            h('span', { className: 'acc-avatar' }, [avatarChild]),
            h('div', { className: 'acc-card-id-text' }, [
              h('span', {
                className: 'acc-email',
                title: displayName ? `${displayName} (${email})` : email,
                text: email,
              }),
              badges.length ? h('div', { className: 'acc-badges' }, badges) : null,
            ].filter(Boolean)),
          ]),
          h('div', { className: 'acc-card-actions' }, [
            refreshBtn,
            switchBtn,
            removeBtn,
          ].filter(Boolean)),
        ])
      );

      // Quota rows section
      const quotasEl = h('div', { className: 'acc-card-quotas' });
      if (isLoading && !orderedPools.length) {
        for (let i = 0; i < 4; i += 1) {
          quotasEl.appendChild(
            h('div', { className: 'acc-q-skeleton' }, [
              h('div', { className: 'acc-skel-line' }),
              h('div', { className: 'acc-skel-bar' }),
            ])
          );
        }
      } else if (orderedPools.length) {
        orderedPools.forEach((pool, idx) => {
          if (idx > 0) {
            quotasEl.appendChild(h('div', { className: 'acc-pool-divider' }));
          }
          const rawPoolLabel = pool.poolLabel || pool.poolKey || 'Quota';
          const poolLabel = /^claude\s*[&/]\s*gpt$/i.test(String(rawPoolLabel).trim())
            ? 'Claude'
            : rawPoolLabel;
          if (pool.remainingPct !== null && pool.remainingPct !== undefined) {
            quotasEl.appendChild(
              buildQuotaBarNode({
                windowLabel: t('settings.account.quotaWin5h'),
                poolLabel,
                remPctRaw: pool.remainingPct,
                resetIso: pool.resetTime,
              })
            );
          }
          if (pool.weeklyRemainingPct !== null && pool.weeklyRemainingPct !== undefined) {
            quotasEl.appendChild(
              buildQuotaBarNode({
                windowLabel: t('settings.account.quotaWinWk'),
                poolLabel,
                remPctRaw: pool.weeklyRemainingPct,
                resetIso: pool.weeklyResetTime,
              })
            );
          }
        });
      } else {
        quotasEl.appendChild(
          h('div', {
            className: `acc-quota-empty${cached.error ? ' is-error' : ''}`,
            text: cached.error || t('settings.account.quotaNotFetched'),
          })
        );
      }
      card.appendChild(quotasEl);

      // Footer micro-row (Tier full name + Last updated time)
      const rightFoot = isLoading
        ? t('settings.account.quotaLoading')
        : formatUpdatedAgo(updatedAt);
      if (tierName || rightFoot) {
        card.appendChild(
          h('div', { className: 'acc-card-foot' }, [
            h('span', { className: 'acc-foot-plan', text: tierName }),
            h('span', { className: 'acc-foot-time', text: rightFoot }),
          ])
        );
      }

      return card;
    }

    function renderAccountList({ preserveGridIfBusy = false } = {}) {
      const tel = telemetryStore.getState().telemetry;
      const hostEmail = String(tel?.account?.email || tel?.user?.email || '').trim().toLowerCase();
      const activeEmail = hostEmail || accountSelectedEmail || '';

      patchText(currentEmailTextEl, activeEmail || t('settings.account.signedOut'));
      patchClasses(currentBadgeEl, { 'is-signed-out': !activeEmail });
      patchText(countBadgeEl, t('settings.account.count', { count: accountList.length }));
      syncAutoSwitchCard(tel);
      syncAgyCliCard(tel);

      const activeEl = getDeepActiveElement(gridEl);
      const isEditingPrio =
        prioSelectBusy ||
        Boolean(gridEl.querySelector?.('.acc-prio-select.is-open')) ||
        Boolean(
          activeEl &&
            gridEl.contains?.(activeEl) &&
            (activeEl.classList?.contains?.('acc-prio-select') ||
              activeEl.closest?.('.acc-prio-select'))
        );
      if (preserveGridIfBusy && isEditingPrio) {
        pendingGridRender = true;
        return;
      }
      pendingGridRender = false;

      destroyPrioSelects();
      gridEl.replaceChildren();
      const savedQuotasMap = new Map();
      for (const [em, meta] of accountMetaMap.entries()) {
        if (Array.isArray(meta?.pools) && meta.pools.length) {
          savedQuotasMap.set(em, { pools: meta.pools, updatedAt: meta.updatedAt || 0 });
        }
      }
      try {
        quotaTrendCard.refs.update({
          activeEmail,
          activePools: tel?.quotas?.pools || [],
          riskAccepted: tel?.settings?.accountSwitchRiskAccepted !== false,
          accounts: accountList,
          savedQuotas: savedQuotasMap,
          quotaHistory,
        });
      } catch (err) {
        console.error('[AccountManagerSection] quotaTrendCard update failed:', err);
      }

      if (!accountSupported) {
        gridEl.appendChild(
          h('div', { className: 'acc-empty-card is-full' }, [
            h('span', { text: t('settings.account.unsupported') }),
          ])
        );
        return;
      }
      if (!accountLoaded) {
        gridEl.appendChild(
          h('div', { className: 'acc-empty-card is-full' }, [
            h('span', { text: t('settings.account.loading') }),
          ])
        );
        return;
      }
      if (!accountList.length) {
        gridEl.appendChild(
          h('div', { className: 'acc-empty-card is-full' }, [
            h('span', { text: t('settings.account.emptyHint') }),
            h(
              'button',
              {
                type: 'button',
                className: 'acc-btn acc-btn-primary',
                onClick: () => {
                  addPanelOpen = true;
                  syncAddWorkbench();
                  props?.onLayoutChange?.();
                },
              },
              [createSvgIcon('plus', { size: 12 }), t('settings.account.addBtn')]
            ),
          ])
        );
        return;
      }

      const prioMap = normalizeAutoSwitchAccountPriorities(
        tel?.settings?.autoSwitchAccountPriorities
      );
      const prioSortWeight = (em) => {
        const p = prioMap[em] ?? 0;
        if (p === AUTO_SWITCH_PRIORITY_SKIP) return 2000;
        if (p >= 1) return p;
        return 1000;
      };
      const sortedEmails = [...accountList].sort((a, b) => {
        if (a === activeEmail) return -1;
        if (b === activeEmail) return 1;
        return prioSortWeight(a) - prioSortWeight(b);
      });
      for (const email of sortedEmails) {
        gridEl.appendChild(renderAccountCard(email, activeEmail, tel));
      }
    }

    async function loadAccounts({ autoFetchMissing = true } = {}) {
      try {
        const res = await callSidecarApi('/api/accounts', {
          method: 'GET',
          cdpTimeoutMs: 12000,
        });
        if (destroyed) return;
        if (typeof res?.actionNonce === 'string' && res.actionNonce) actionNonce = res.actionNonce;
        if (res?.quotaHistory && typeof res.quotaHistory === 'object') quotaHistory = { ...quotaHistory, ...res.quotaHistory };
        if (res?.error) {
          accountLoaded = true;
          showFeedback(formatAccError(res), { tone: 'error', autoClearMs: 4000 });
        } else {
          accountSupported = res?.supported !== false;
          accountList = Array.isArray(res?.accounts) ? res.accounts : [];
          accountSelectedEmail = res?.selectedEmail || '';
          if (typeof res?.actionNonce === 'string' && res.actionNonce) actionNonce = res.actionNonce;
          if (res?.quotaHistory && typeof res.quotaHistory === 'object') quotaHistory = { ...quotaHistory, ...res.quotaHistory };
          if (res?.autoSwitchStatus) latestAutoSwitchStatus = res.autoSwitchStatus;
          mergeAccountMeta(res?.accountMeta);
          accountLoaded = true;
          if (!accountList.length) {
            addPanelOpen = true;
            syncAddWorkbench();
          }
          renderAccountList();

          if (autoFetchMissing && !autoQuotaTriggered && accountList.length) {
            autoQuotaTriggered = true;
            const tel = telemetryStore.getState().telemetry;
            const refreshMins = normalizeAccountQuotaRefreshMinutes(
              tel?.settings?.accountQuotaRefreshMinutes
            );
            // Honor 0 (Auto-Refresh Off): skip automatic quota fetch while keeping manual refresh active
            if (refreshMins > 0) {
              const activeEmail = String(
                tel?.account?.email || tel?.user?.email || accountSelectedEmail || ''
              )
                .trim()
                .toLowerCase();
              const now = Date.now();
              const staleThresholdMs = Math.max(5 * 60_000, refreshMins * 60_000);
              const stale = accountList.filter((em) => {
                if (em === activeEmail && Array.isArray(tel?.quotas?.pools) && tel.quotas.pools.length) {
                  return false;
                }
                const meta = accountMetaMap.get(em);
                const hasPools = Array.isArray(meta?.pools) && meta.pools.length > 0;
                const ageMs = now - Number(meta?.updatedAt || 0);
                return !hasPools || ageMs > staleThresholdMs;
              });
              if (stale.length) {
                void fetchAccountsQuotaBatch(stale, { concurrency: 1 });
              }
            }
          }
        }
      } catch (err) {
        if (!destroyed) {
          accountLoaded = true;
          showFeedback(formatAccError(err), { tone: 'error', autoClearMs: 4000 });
          renderAccountList();
        }
      }
    }

    const quotaTrendCard = AccountQuotaTrendCard();

    const rootEl = h('div', { className: 'acc-root' }, [
      toolbarEl,
      autoSwitchCardEl,
      agyCliCardEl,
      addPanelEl,
      gridEl,
      quotaTrendCard.el,
    ]);

    function onShow() {
      if (!agyCliDetectedOnce) {
        void handleDetectAgyCli({ interactive: false });
      }
      if (!accountLoaded) {
        renderAccountList();
        void loadAccounts({ autoFetchMissing: true });
      } else {
        renderAccountList();
      }
    }

    function refreshLabels() {
      patchText(addBtnLabel, t('settings.account.addBtn'));
      patchText(captureLabel, t('settings.account.captureShort'));
      patchText(relaunchLabel, t('settings.account.relaunchBtn'));
      autoRefreshSelect.setProps({
        ariaLabel: t('settings.account.autoRefreshLabel'),
        modelValue: String(draftAutoRefreshMinutes),
        options: getAutoRefreshOptions(),
      });
      patchText(autoSwitchTitleEl, t('settings.account.autoSwitch.title'));
      patchAttr(autoSwitchToggleBtn, 'aria-label', t('settings.account.autoSwitch.toggleAria'));
      patchText(autoSwitchThresholdLabelEl, t('settings.account.autoSwitch.thresholdLabel'));
      patchText(autoSwitchPromptLabelEl, t('settings.account.autoSwitch.promptLabel'));
      patchAttr(promptInputEl, 'placeholder', t('settings.account.autoSwitch.promptPlaceholder'));
      patchText(autoSwitchStrategyLabelEl, t('settings.account.autoSwitch.strategyLabel'));
      STRATEGY_OPTIONS.forEach((key, idx) => {
        patchText(strategyBtns[idx], t(`settings.account.autoSwitch.strategy.${key}`));
      });
      patchText(autoSwitchTierPolicyLabelEl, t('settings.account.autoSwitch.tierPolicyLabel'));
      TIER_POLICY_OPTIONS.forEach((key, idx) => {
        patchText(tierPolicyBtns[idx], t(`settings.account.autoSwitch.tierPolicy.${key}`));
      });
      patchText(agyCliTitleEl, t('settings.account.agyCli.title'));
      patchText(agyCliDetectLabelEl, t('settings.account.agyCli.detectBtn'));
      patchText(agyCliSaveLabelEl, t('settings.account.agyCli.saveBtn'));
      patchText(agyCliResetLabelEl, t('settings.account.agyCli.resetBtn'));
      syncAgyCliCard(telemetryStore.getState().telemetry);
      patchText(tabOAuthLabel, t('settings.account.tabOAuth'));
      patchText(tabJsonLabel, t('settings.account.tabJson'));
      patchText(oauthNoticeTextEl, t('settings.account.oauthNotice'));
      patchText(oauthContinueLabel, t('settings.account.oauthContinue'));
      patchText(oauthCancelLabel, t('settings.account.oauthCancel'));
      patchText(oauthLinkLabelEl, t('settings.account.oauthLinkLabel'));
      patchText(oauthCopyLabel, t('settings.account.oauthCopy'));
      patchText(oauthOpenLabel, t('settings.account.oauthOpen'));
      patchText(oauthCallbackLabelEl, t('settings.account.oauthCallbackLabel'));
      patchAttr(oauthCallbackInput, 'placeholder', t('settings.account.oauthCallbackPlaceholder'));
      patchText(oauthVerifyLabel, t('settings.account.importBtn'));
      patchText(jsonHintEl, t('settings.account.jsonHint'));
      patchAttr(jsonTextarea, 'placeholder', t('settings.account.jsonPlaceholder'));
      patchText(chooseFileLabel, t('settings.account.chooseFile'));
      patchText(clearJsonLabel, t('settings.account.clearInput'));
      syncAddWorkbench();
      renderAccountList();
    }

    const unsubTelemetry = telemetryStore.subscribe(
      (st) => ({
        account: st.telemetry?.account,
        user: st.telemetry?.user,
        quotas: st.telemetry?.quotas,
        settings: st.telemetry?.settings,
        autoSwitch: st.telemetry?.autoSwitch,
      }),
      (slice) => {
        if (destroyed) return;
        const nextRefreshMins = normalizeAccountQuotaRefreshMinutes(
          slice?.settings?.accountQuotaRefreshMinutes
        );
        if (nextRefreshMins !== draftAutoRefreshMinutes) {
          draftAutoRefreshMinutes = nextRefreshMins;
          autoRefreshSelect.setProps({ modelValue: String(draftAutoRefreshMinutes) });
        }
        renderAccountList({ preserveGridIfBusy: true });
      }
    );

    syncAddWorkbench();
    renderAccountList();

    onCleanup(() => {
      destroyed = true;
      destroyPrioSelects();
      stopOAuthPolling();
      disarmRemove();
      if (feedbackTimer) clearTimeout(feedbackTimer);
      if (copyFlashTimer) clearTimeout(copyFlashTimer);
      unsubTelemetry();
      autoRefreshSelect.destroy();
      quotaTrendCard.destroy();
      if (oauthState.sessionId && oauthState.status === 'pending') {
        void dispatchAccountApiUpdate({ action: 'oauthCancel', sessionId: oauthState.sessionId }, 3000).catch(() => {});
      }
    });

    return {
      el: rootEl,
      refs: {
        onShow,
        load: () => {
          if (!agyCliDetectedOnce) void handleDetectAgyCli({ interactive: false });
          return loadAccounts({ autoFetchMissing: true });
        },
        preload: () => (accountLoaded ? Promise.resolve() : loadAccounts({ autoFetchMissing: false })),
        renderAccount: () => renderAccountList({ preserveGridIfBusy: true }),
        loadAccounts,
        refreshLabels,
      },
    };
  },
});

