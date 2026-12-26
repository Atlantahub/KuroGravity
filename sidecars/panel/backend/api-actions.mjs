/**
 * @fileoverview Sidecar Webview 与主窗口双栖桥接共享的 API 路由分发与运行时引导层。
 *
 * 与 `sidecar_sdk` 完全解耦，使同一套遥测聚合、偏好持久化、云端目录同步与自更新逻辑可同时服务于：
 * 1. Antigravity 2.0 客户端右侧辅助栏 (`main.mjs` -> `SidecarApp`)；
 * 2. Antigravity IDE / 2.0 后台守护桥接进程 (`mcp-entry.mjs` -> `bridge-daemon.mjs`)。
 */

import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  evaluatePromptCacheStatus,
  formatPromptCacheContextSummary,
  formatPromptCacheCountdown,
} from '../shared/telemetry-display-rules.mjs';
import { BRIDGE_API_ROUTE_DEFS, LOCAL_ENDPOINT_ID } from '../shared/window-bridge-protocol.mjs';
import {
  cancelGoogleOAuthSession,
  completeGoogleOAuthManual,
  fetchAvatarDataUrl,
  getGoogleOAuthSessionStatus,
  openGoogleOAuthBrowser,
  retrieveCredentialQuota,
  startGoogleOAuthSession,
} from './account-oauth.mjs';
import {
  inspectAgyCliStatus,
  invalidateAgyCliDiscoveryCache,
} from './agy-cli-quota.mjs';
import {
  getAccountQuotaHistoryPayload,
  getLatestRecordedHostEmail,
  recordAccountQuotaSnapshot,
} from './account-quota-history.mjs';
import {
  handleAccountCredentialAction,
  normalizeAccountEmail,
  saveVerifiedAccountCredential,
  warmAccountPublicListCache,
} from './account-switch.mjs';
import { issueAccountActionNonce, verifyAccountActionNonce } from './account-vault-crypto.mjs';
import {
  clearRemoteEndpointCaches,
  resolveEndpointContext,
  trackEndpointRequestEnd,
  trackEndpointRequestStart,
} from './endpoint-registry.mjs';
import { isLocalHostRequest, readLocalAsync } from './http-helpers.mjs';
import { revealLocalExportFile, writeLocalExportFile } from './file-exporter.mjs';
import {
  clearScannerRuntimeMemos,
  collectAuthoritativeLiveCascadeIds,
} from './local-scanner.mjs';
import {
  DATA_DIR,
  SETTINGS_FILE,
  clearRuntimeCaches,
  cloudSyncState,
  computeRuntimeCodeVersion,
  createDefaultSettingsObject,
  inFlightRequests,
  isPlainObject,
  loadJson,
  loadSettings,
  lsRuntimeEndpoint,
  normalizeFullSettings,
  normalizeModelDisplayMode,
  normalizeModernUi,
  normalizePluginUpdateMode,
  normalizeWindowMountMode,
  saveJson,
} from './config.mjs';
import {
  getContextWindowModels,
  getContextWindowGroups,
  isContextWindowSettingId,
  isContextWindowOption,
  resolveContextWindowOption,
} from './context-windows.mjs';
import { ensureLsEndpointDiscovered } from './ls-discovery.mjs';
import { callLsRpc, getContextModelCatalog, getOfficialQuotaSummary } from './ls-rpc.mjs';
import {
  performPluginUpdate,
  scheduleSidecarRestart,
  setSidecarRestartHandler,
  syncCloudCatalog,
} from './plugin-updater.mjs';
import { getCloudStatus } from './pricing-catalog.mjs';
import { buildTelemetryPayload, clearTelemetryBuilderMemo } from './telemetry-builder.mjs';
import {
  detectCurrentHostProduct,
  ensureDesktopLaunchEntriesConfigured,
  triggerDesktopHostRelaunch,
} from './desktop-launcher-config.mjs';
import {
  ensureIdeRemoteDebuggingArgv,
  evaluateOnDefaultLocalChatWindow,
  evaluateOnDefaultLocalMainWindows,
  getDefaultWindowBridgeStatus,
  isDefaultWindowBridgeLeaderActive,
  notifyModelContextWindowsChanged,
  notifyWindowOverlaySetting,
  resolveDevToolsPortCandidates,
  startDefaultWindowBridge,
  syncDefaultWindowBridgeNow,
} from './window-bridge.mjs';
import { buildHotSwitchOnboardingSuppressionExpr } from './hot-switch-onboarding.mjs';
import {
  getAutoSwitchStatus,
  notifyAutoSwitchSettingsChanged,
  startDefaultAutoSwitchCoordinator,
  stopDefaultAutoSwitchCoordinator,
  triggerAutoSwitchCheckNow,
} from './auto-switch.mjs';
import { executeSuiteAction, getSuiteStatus } from './suite-manager.mjs';
import { getQuotaReservationLogSnapshot } from './quota-reservation.mjs';
import { getSessionMigrationCatalog, migrateSessions } from './session-migrator.mjs';
import {
  ensureCliStatusLineConfigured,
  getCliStatusLineRuntimeStatus,
} from './cli-statusline-config.mjs';
import { setAgarmorProxyEnabled } from './agarmor-status.mjs';
import {
  applyWorkbenchPolicyMutation,
  buildWorkbenchStatePayload,
  executeWorkbenchDeleteAction,
  executeWorkbenchSunderAction,
} from './workbench-manager.mjs';

export const bootBundleVersion = computeRuntimeCodeVersion();

let standalonePortListener = null;

export function setStandalonePortListener(listener) {
  standalonePortListener = typeof listener === 'function' ? listener : null;
}

export { isLocalHostRequest, readLocalAsync };

const MAX_SAFE_DATE_MS = 8_640_000_000_000_000;

function sanitizePositiveFiniteMs(val) {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 && num <= MAX_SAFE_DATE_MS ? Math.floor(num) : 0;
}

function projectDisplayStep(st) {
  const {
    stepIndex, createdAtMs, isCompactionStep, isImageGenStep, modelKey, modelShort, modelLabel,
    modelUpstream, responseModel, modelSource, tokPerSec, ttftSec, totalDurationSec,
    nativeStreamSec, thinkingDurationSec, hasToolCalls, selectedSpeedReason, anomaly, anomalySig,
    contextTokens, inputTokens, cacheReadTokens,
    outputTokens, thinkingTokens, responseTokens, cacheHitPct, costUsd, inCostUsd,
    cacheCostUsd, outCostUsd, agentId, agentCascadeId, agentKind, agentOrdinal,
    agentCustomRole, agentLabel, agentBadge, agentRole, agentIndex, isSubagent,
    isSideQuestion, sideIndex, turnIndex, isTurnStart, isLatestTurn, turnPrompt,
    turnPromptClean, turnHasMedia, turnMediaOnly, rootTurnIndex, isRootTurnStart,
    isRootLatestTurn, rootTurnPrompt, rootTurnPromptClean, rootTurnHasMedia,
    rootTurnMediaOnly,
  } = st;
  return {
    stepIndex, createdAtMs, isCompactionStep, isImageGenStep, modelKey, modelShort, modelLabel,
    modelUpstream, responseModel, modelSource, tokPerSec, ttftSec, totalDurationSec,
    nativeStreamSec, thinkingDurationSec, hasToolCalls, selectedSpeedReason,
    ...(anomaly ? { anomaly, anomalySig } : {}),
    contextTokens, inputTokens, cacheReadTokens,
    outputTokens, thinkingTokens, responseTokens, cacheHitPct, costUsd, inCostUsd,
    cacheCostUsd, outCostUsd, agentId, agentCascadeId, agentKind, agentOrdinal,
    agentCustomRole, agentLabel, agentBadge, agentRole, agentIndex, isSubagent,
    isSideQuestion, sideIndex, turnIndex, isTurnStart, isLatestTurn, turnPrompt,
    turnPromptClean, turnHasMedia, turnMediaOnly, rootTurnIndex, isRootTurnStart,
    isRootLatestTurn, rootTurnPrompt, rootTurnPromptClean, rootTurnHasMedia,
    rootTurnMediaOnly,
  };
}

const MAX_DISPLAY_STEP_CACHE_ENTRIES = 16;
const displayStepsCache = new Map();
const displayStepFields = Object.keys(projectDisplayStep({ anomaly: true, anomalySig: '' })).filter(
  (k) => k !== 'anomaly'
);

function buildEndpointErrorResponse(epCtx) {
  return {
    status: Number(epCtx?.status || 400),
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify({
      error: epCtx?.error || 'Invalid endpointId',
      ...(epCtx?.retryable ? { retryable: true } : {}),
    }),
  };
}

function resolveActionEndpoint(data, opts) {
  const rawId =
    opts && opts.endpointId !== undefined
      ? opts.endpointId
      : isPlainObject(data) && data.endpointId !== undefined
        ? data.endpointId
        : undefined;
  return resolveEndpointContext(rawId);
}

const notifiedPromptCacheDesktopCycles = new Set();

function sendPromptCacheOsNotification(title, body) {
  const cleanTitle = String(title || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
  const cleanBody = String(body || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 240);
  if (!cleanTitle || lsRuntimeEndpoint.addr === 'test.invalid') return;
  try {
    if (process.platform === 'win32') {
      const psScript = [
        "$ErrorActionPreference = 'SilentlyContinue'",
        '$t = [string]$env:AG_PC_TITLE',
        '$b = [string]$env:AG_PC_BODY',
        'try {',
        '  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null',
        '  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null',
        '  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument',
        '  $xml.LoadXml("<toast><visual><binding template=`"ToastText02`"><text id=`"1`"></text><text id=`"2`"></text></binding></visual></toast>")',
        '  $nodes = $xml.GetElementsByTagName("text")',
        '  $nodes.Item(0).InnerText = $t',
        '  $nodes.Item(1).InnerText = $b',
        '  $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)',
        '  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("KuroGravity").Show($toast)',
        '} catch {}',
      ].join('; ');
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
        {
          windowsHide: true,
          timeout: 5000,
          env: { ...process.env, AG_PC_TITLE: cleanTitle, AG_PC_BODY: cleanBody },
        },
        () => {}
      );
    } else if (process.platform === 'darwin') {
      execFile(
        'osascript',
        [
          '-e',
          'on run argv',
          '-e',
          'display notification (item 2 of argv) with title (item 1 of argv)',
          '-e',
          'end run',
          '--',
          cleanTitle,
          cleanBody,
        ],
        { timeout: 5000 },
        () => {}
      );
    }
  } catch {}
}

function maybeNotifyPromptCacheDesktop(payload) {
  const settings = payload?.settings;
  if (!settings?.promptCacheAlertEnabled || !settings?.promptCacheDesktopNotify) return;
  const ev = evaluatePromptCacheStatus(payload?.activeConversation?.promptCache || null, settings);
  if (!ev.enabled || !ev.shouldAlert || ev.state !== 'expiring' || !ev.cycleKey) return;
  if (notifiedPromptCacheDesktopCycles.has(ev.cycleKey)) return;
  notifiedPromptCacheDesktopCycles.add(ev.cycleKey);
  while (notifiedPromptCacheDesktopCycles.size > 64) {
    const oldest = notifiedPromptCacheDesktopCycles.values().next().value;
    if (!oldest) break;
    notifiedPromptCacheDesktopCycles.delete(oldest);
  }
  const hostLoc = String(payload?.hostLocale || '').trim().toLowerCase();
  const lang = String(settings.language || 'auto').toLowerCase();
  const isZh = hostLoc ? hostLoc.startsWith('zh') : (lang === 'auto' ? false : lang.startsWith('zh'));
  const remText = formatPromptCacheCountdown(ev.remainingSec);
  const ctxText = formatPromptCacheContextSummary(ev.contextPct, ev.contextTokens);
  const modelText = ev.modelLabel || ev.modelFamily || 'Model';
  const title = isZh
    ? `主会话缓存即将过期（约剩 ${remText}）`
    : `Main session cache expiring (~${remText} left)`;
  const body = isZh
    ? `${modelText} · 上下文 ${ctxText}，可尽快续聊或执行 /compact`
    : `${modelText} · Context ${ctxText}. Resume or run /compact while warm.`;
  sendPromptCacheOsNotification(title, body);
}

function stripEndpointField(data) {
  if (!isPlainObject(data) || !Object.prototype.hasOwnProperty.call(data, 'endpointId')) {
    return data;
  }
  const { endpointId: _ignored, ...rest } = data;
  return rest;
}

function haveSameDisplaySteps(previous, current) {
  if (!previous || !current) return previous === current;
  if (previous.length !== current.length) return false;
  for (let i = 0; i < current.length; i++) {
    const before = previous[i];
    const after = current[i];
    for (const key of displayStepFields) {
      if (before[key] !== after[key]) return false;
    }
  }
  return true;
}

function projectDisplayTelemetry(payload, requestedRevision) {
  const active = payload.activeConversation;
  const agents = active.agents;
  const endpointKey = payload.endpoint?.id || LOCAL_ENDPOINT_ID;
  const sourceSteps = [active.recentSteps, ...agents.map((agent) => agent.recentSteps)];
  let projected;
  let revision;
  if (typeof requestedRevision === 'string') {
    const cacheKey = `${endpointKey}::${active.cascadeId || '__empty__'}`;
    const scope = [
      endpointKey,
      payload.account?.status,
      payload.account?.email || payload.account?.name || '',
      active.cascadeId,
      ...agents.map((agent) => agent.agentId),
    ];
    const previous = displayStepsCache.get(cacheKey);
    if (previous && isDeepStrictEqual(scope, previous.scope) &&
        sourceSteps.every((steps, index) => (steps && previous.sources[index]?.deref() === steps) ||
          haveSameDisplaySteps(previous.steps[index], steps))) {
      ({ revision, steps: projected } = previous);
      previous.sources = sourceSteps.map((steps) => steps ? new WeakRef(steps) : undefined);
      displayStepsCache.delete(cacheKey);
      displayStepsCache.set(cacheKey, previous);
    } else {
      revision = randomUUID();
      projected = sourceSteps.map((steps) => steps?.map(projectDisplayStep));
      if (!displayStepsCache.has(cacheKey) && displayStepsCache.size >= MAX_DISPLAY_STEP_CACHE_ENTRIES) {
        displayStepsCache.delete(displayStepsCache.keys().next().value);
      }
      displayStepsCache.delete(cacheKey);
      displayStepsCache.set(cacheKey, {
        scope,
        steps: projected,
        revision,
        sources: sourceSteps.map((steps) => steps ? new WeakRef(steps) : undefined),
      });
    }
  }
  projected ||= sourceSteps.map((steps) => steps?.map(projectDisplayStep));
  const stepsUnchanged = revision !== undefined && requestedRevision === revision;
  return {
    ...payload,
    ...(revision ? { stepRevision: revision, stepsUnchanged } : {}),
    activeConversation: {
      ...active,
      recentSteps: stepsUnchanged ? undefined : projected[0],
      agents: agents.map((agent, index) => projected[index + 1]
        ? { ...agent, recentSteps: stepsUnchanged ? undefined : projected[index + 1] }
        : agent),
    },
  };
}

export async function executeTelemetryAction(data, opts = {}) {
  const { onRestart = null } = opts || {};
  const epCtx = resolveActionEndpoint(data, opts);
  if (!epCtx.ok) {
    return buildEndpointErrorResponse(epCtx);
  }
  const isRemote = epCtx.isRemote;
  const rawConvId = String(
    data?.conversationId || (isRemote ? '' : process.env.ANTIGRAVITY_CONVERSATION_ID || '')
  ).trim();
  const convId = rawConvId && !/[\\/]|\.\./.test(rawConvId) ? rawConvId : '';
  const force = data?.force === '1' || data?.force === true;
  if (lsRuntimeEndpoint.addr !== 'test.invalid') {
    if (!isRemote && !lsRuntimeEndpoint.baseUrl) {
      await ensureLsEndpointDiscovered({ force: false });
    }
    if (isRemote || lsRuntimeEndpoint.baseUrl) {
      if (force && Date.now() - cloudSyncState.lastAttemptMs > 15_000) {
        await Promise.race([
          syncCloudCatalog({ force: true }).catch(() => {}),
          new Promise((r) => setTimeout(r, 1200)),
        ]);
      } else {
        syncCloudCatalog({ force: false }).catch(() => {});
      }
    }
  }
  const rawScope = String(data?.scope || '').trim();
  const scope =
    rawScope === 'consumption' ||
    rawScope === 'consumption-presets' ||
    rawScope === 'conversation'
      ? rawScope
      : '';
  const rawPool = typeof data?.pool === 'string' ? data.pool.trim().slice(0, 48) : '';
  const filterOpts = {
    range: data?.range || 'all',
    ...(rawPool ? { pool: rawPool } : {}),
    startMs: sanitizePositiveFiniteMs(data?.startMs),
    endMs: sanitizePositiveFiniteMs(data?.endMs),
    ...(scope ? { scope } : {}),
    endpoint: epCtx.endpoint,
  };
  let payload;
  trackEndpointRequestStart(epCtx.endpoint);
  try {
    payload = await buildTelemetryPayload(convId, force, filterOpts);
  } catch (err) {
    if (
      lsRuntimeEndpoint.addr !== 'test.invalid' &&
      bootBundleVersion &&
      String(computeRuntimeCodeVersion()) !== String(bootBundleVersion)
    ) {
      if (typeof onRestart === 'function') {
        onRestart();
      } else {
        scheduleSidecarRestart(150);
      }
    }
    throw err;
  } finally {
    trackEndpointRequestEnd(epCtx.endpoint);
  }
  if (
    bootBundleVersion &&
    payload?.uiBundleVersion &&
    String(payload.uiBundleVersion) !== String(bootBundleVersion)
  ) {
    if (typeof onRestart === 'function') {
      onRestart();
    } else {
      scheduleSidecarRestart(150);
    }
  }
  if (!isRemote && payload?.account?.email) {
    recordAccountMetaSnapshot({
      email: payload.account.email,
      name: payload.account.name,
      avatarUrl: payload.account.avatarUrl,
      tierId: payload.account.tierId,
      planName: payload.account.planName,
      tierName: payload.account.tierName,
      pools: payload.quotas?.pools,
    });
  }
  if (!isRemote) {
    maybeNotifyPromptCacheDesktop(payload);
  }
  const isScopedConsumptionPayload =
    payload?.scope === 'consumption' || payload?.scope === 'consumption-presets';
  const payloadWithAutoSwitch =
    !isRemote && !isScopedConsumptionPayload && payload && typeof payload === 'object'
      ? { ...payload, autoSwitch: getAutoSwitchStatus() }
      : payload;
  const responsePayload =
    !isScopedConsumptionPayload && data?.stepDetails === 'display'
      ? projectDisplayTelemetry(payloadWithAutoSwitch, data.stepRevision)
      : payloadWithAutoSwitch;
  return {
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(responsePayload),
  };
}

function sanitizePositiveSettingNumber(val, fallback) {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

export function executeSettingsAction(data) {
  const current = loadSettings();
  const payload = isPlainObject(data) ? stripEndpointField(data) : {};
  const nextPluginUpdateMode =
    payload.pluginUpdateMode !== undefined
      ? normalizePluginUpdateMode(payload.pluginUpdateMode)
      : typeof payload.autoUpdatePlugin === 'boolean'
        ? payload.autoUpdatePlugin
          ? 'auto'
          : 'manual'
        : normalizePluginUpdateMode(current.pluginUpdateMode, current.autoUpdatePlugin);
  const nextWindowMountMode =
    payload.windowMountMode !== undefined
      ? normalizeWindowMountMode(payload.windowMountMode)
      : typeof payload.enableWindowOverlay === 'boolean'
        ? payload.enableWindowOverlay
          ? current.windowMountMode === 'composer' || current.windowMountMode === 'composer-bottom'
            ? current.windowMountMode
            : 'dual'
          : 'sidebar'
        : normalizeWindowMountMode(current.windowMountMode, current.enableWindowOverlay);
  const nextModelDisplayMode =
    payload.modelDisplayMode !== undefined
      ? normalizeModelDisplayMode(payload.modelDisplayMode)
      : typeof payload.showUpstreamModel === 'boolean'
        ? payload.showUpstreamModel
          ? 'upstream'
          : 'short'
        : normalizeModelDisplayMode(current.modelDisplayMode, current.showUpstreamModel);
  const nextModernUi =
    payload.modernUi !== undefined
      ? normalizeModernUi(payload.modernUi)
      : payload.experimentalModernUi !== undefined
        ? normalizeModernUi(payload.experimentalModernUi)
        : normalizeModernUi(current.modernUi);
  const updated = normalizeFullSettings({
    ...current,
    ...payload,
    modernUi: nextModernUi,
    modelContextWindows: current.modelContextWindows,
    weeklyTokenBudget: sanitizePositiveSettingNumber(
      payload.weeklyTokenBudget ?? payload.weeklyTokenLimit,
      current.weeklyTokenBudget
    ),
    weeklyCostBudget: sanitizePositiveSettingNumber(
      payload.weeklyCostBudget,
      current.weeklyCostBudget
    ),
    modelDisplayMode: nextModelDisplayMode,
    pluginUpdateMode: nextPluginUpdateMode,
    windowMountMode: nextWindowMountMode,
  });
  if (!saveJson(SETTINGS_FILE, updated)) {
    return {
      ok: false,
      status: 500,
      contentType: 'application/json',
      headers: { 'Cache-Control': 'no-store' },
      body: JSON.stringify({ ok: false, error: 'Failed to persist settings' }),
    };
  }
  const prevMountMode = normalizeWindowMountMode(
    current.windowMountMode,
    current.enableWindowOverlay
  );
  const contextWindowScopeChanged =
    (updated.contextWindowMainEnabled !== false) !== (current.contextWindowMainEnabled !== false) ||
    (updated.contextWindowSwarmEnabled === true) !== (current.contextWindowSwarmEnabled === true);
  const affectsBackendTelemetry =
    updated.weeklyLimitMode !== current.weeklyLimitMode ||
    updated.weeklyTokenBudget !== current.weeklyTokenBudget ||
    updated.weeklyCostBudget !== current.weeklyCostBudget ||
    updated.enableWindowOverlay !== (current.enableWindowOverlay !== false) ||
    updated.windowMountMode !== prevMountMode ||
    updated.composerQuotaBarStyle !== current.composerQuotaBarStyle ||
    updated.composerBottomStyle !== current.composerBottomStyle ||
    updated.composerBottomAlign !== current.composerBottomAlign ||
    contextWindowScopeChanged;
  inFlightRequests.clear();
  if (affectsBackendTelemetry) {
    clearTelemetryBuilderMemo();
  }
  if (
    updated.enableWindowOverlay !== (current.enableWindowOverlay !== false) ||
    updated.windowMountMode !== prevMountMode
  ) {
    void notifyWindowOverlaySetting(updated.enableWindowOverlay);
  } else {
    if (Boolean(updated.autoSwitchEnabled) !== Boolean(current.autoSwitchEnabled)) {
      void syncDefaultWindowBridgeNow({ forceReinject: false });
    }
    if (contextWindowScopeChanged) {
      void notifyModelContextWindowsChanged();
    }
  }
  notifyAutoSwitchSettingsChanged(updated);
  if ((updated.agyCliPath || '') !== (current.agyCliPath || '')) {
    invalidateAgyCliDiscoveryCache();
  }
  if ((updated.enableCliStatusLine !== false) !== (current.enableCliStatusLine !== false)) {
    ensureCliStatusLineConfigured({ enabled: updated.enableCliStatusLine !== false });
  }
  if (
    typeof standalonePortListener === 'function' &&
    Number(updated.standalonePort || 0) !== Number(current.standalonePort || 0)
  ) {
    try {
      standalonePortListener(Number(updated.standalonePort || 0));
    } catch {
      // 忽略独立端口热重载回调异常
    }
  }
  return {
    ok: true,
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    updated,
    body: JSON.stringify(updated),
  };
}

export async function executeModelContextWindowAction(data, opts = {}) {
  const epCtx = resolveActionEndpoint(data, opts);
  if (!epCtx.ok) {
    return buildEndpointErrorResponse(epCtx);
  }
  const { modelId, option } = data || {};
  const respond = (status, payload) => ({
    status,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(payload),
  });
  if (!isContextWindowSettingId(modelId) || (option !== null && !isContextWindowOption(option))) {
    return respond(400, { error: 'Invalid model context window' });
  }

  async function loadGroupsForEndpoint(targetEndpoint) {
    const [{ userStatus }, catalog] = await Promise.all([
      callLsRpc('GetUserStatus', {}, 5000, targetEndpoint),
      getContextModelCatalog(targetEndpoint),
    ]);
    const configs = userStatus?.cascadeModelConfigData?.clientModelConfigs;
    if (!Array.isArray(configs) || configs.length === 0) return null;
    const models = getContextWindowModels(configs, catalog);
    return getContextWindowGroups(models);
  }

  let group;
  let verifiedHostConfigs = false;
  trackEndpointRequestStart(epCtx.endpoint);
  try {
    let groups = null;
    try {
      groups = await loadGroupsForEndpoint(epCtx.endpoint);
    } catch {
      groups = null;
    }
    if (epCtx.isRemote && !groups) {
      // 仅在远端 RPC 异常或未返回模型配置时安全回退本机校验；远端已成功返回时绝不放宽其档位限制
      try {
        groups = await loadGroupsForEndpoint(null);
      } catch {
        groups = null;
      }
    }
    if (Array.isArray(groups)) {
      verifiedHostConfigs = true;
      group = groups.find(({ id }) => id === modelId);
    }
  } finally {
    trackEndpointRequestEnd(epCtx.endpoint);
  }
  if (!verifiedHostConfigs) {
    if (option !== null || modelId.startsWith('model:')) {
      return respond(503, { error: 'Unable to verify the host model configuration' });
    }
  }
  if (option !== null && (!group || resolveContextWindowOption(group, option) === null)) {
    return respond(400, { error: 'This context window is not available for the selected model' });
  }
  const current = loadSettings();
  for (const id of group?.members || []) delete current.modelContextWindows[id];
  if (option === null) {
    delete current.modelContextWindows[modelId];
  } else {
    current.modelContextWindows[modelId] = option;
  }
  if (!saveJson(SETTINGS_FILE, current)) {
    return respond(500, { error: 'Failed to persist model context window' });
  }
  inFlightRequests.clear();
  clearTelemetryBuilderMemo();
  void notifyModelContextWindowsChanged();
  return respond(200, { modelContextWindows: current.modelContextWindows });
}

export function executeResetSettingsAction() {
  const current = loadSettings();
  const updated = createDefaultSettingsObject();
  if (!saveJson(SETTINGS_FILE, updated)) {
    return {
      ok: false,
      status: 500,
      contentType: 'application/json',
      headers: { 'Cache-Control': 'no-store' },
      body: JSON.stringify({ ok: false, error: 'Failed to reset settings' }),
    };
  }
  inFlightRequests.clear();
  clearTelemetryBuilderMemo();
  const prevMountMode = normalizeWindowMountMode(
    current.windowMountMode,
    current.enableWindowOverlay
  );
  if (
    updated.enableWindowOverlay !== (current.enableWindowOverlay !== false) ||
    updated.windowMountMode !== prevMountMode
  ) {
    void notifyWindowOverlaySetting(updated.enableWindowOverlay);
  } else if (
    Object.keys(current.modelContextWindows).length ||
    current.contextWindowMainEnabled === false ||
    current.contextWindowSwarmEnabled === true
  ) {
    void notifyModelContextWindowsChanged();
  }
  if ((updated.enableCliStatusLine !== false) !== (current.enableCliStatusLine !== false)) {
    ensureCliStatusLineConfigured({ enabled: updated.enableCliStatusLine !== false });
  }
  if (
    typeof standalonePortListener === 'function' &&
    Number(updated.standalonePort || 0) !== Number(current.standalonePort || 0)
  ) {
    try {
      standalonePortListener(Number(updated.standalonePort || 0));
    } catch {
      // 忽略独立端口热重载回调异常
    }
  }
  return {
    ok: true,
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    updated,
    body: JSON.stringify(updated),
  };
}

export function executeRebuildCacheAction(data = undefined, opts = {}) {
  const epCtx = resolveActionEndpoint(data, opts);
  if (!epCtx.ok) {
    return buildEndpointErrorResponse(epCtx);
  }
  const liveCascadeIds = collectAuthoritativeLiveCascadeIds(
    epCtx.isRemote ? epCtx.endpoint : null
  );
  const ok = epCtx.isRemote
    ? clearRemoteEndpointCaches(epCtx.id, { liveCascadeIds })
    : clearRuntimeCaches({ liveCascadeIds });
  if (!ok) {
    return {
      ok: false,
      status: 500,
      contentType: 'application/json',
      headers: { 'Cache-Control': 'no-store' },
      body: JSON.stringify({ ok: false, error: 'Failed to clear trajectory cache' }),
    };
  }
  const cachePrefix = `${epCtx.id}::`;
  for (const key of Array.from(displayStepsCache.keys())) {
    if (key.startsWith(cachePrefix)) {
      displayStepsCache.delete(key);
    }
  }
  clearScannerRuntimeMemos(epCtx.isRemote ? epCtx.id : null);
  clearTelemetryBuilderMemo(epCtx.id);
  return {
    ok: true,
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify({ ok: true, endpointId: epCtx.id, clearedAt: Date.now() }),
  };
}

export async function executeCloudSyncAction() {
  const cloudStatus = await syncCloudCatalog({ force: true });
  clearTelemetryBuilderMemo();
  return {
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify({ ok: !cloudStatus.lastSyncError, cloudStatus }),
  };
}

export async function executePluginUpdateAction(data = {}) {
  const result = await performPluginUpdate({
    isAuto: false,
    force: Boolean(data?.force),
  });
  clearTelemetryBuilderMemo();
  return {
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify({ ...result, cloudStatus: getCloudStatus() }),
  };
}

const ACCOUNT_META_FILE = join(DATA_DIR, 'account-meta.json');
let accountMetaCache = null;

function getAccountMetaStore() {
  if (!accountMetaCache) {
    const raw = loadJson(ACCOUNT_META_FILE, {});
    accountMetaCache = isPlainObject(raw) ? { ...raw } : {};
  }
  return accountMetaCache;
}

export function resolveNormalizedTier(...sources) {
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

function extractGemini5hSnapshot(pools) {
  if (!Array.isArray(pools) || !pools.length) return null;
  const stdGemini =
    pools.find((p) => p?.poolKey === 'Gemini') ||
    pools.find(
      (p) =>
        /gemini/i.test(String(p?.poolKey || p?.poolLabel || '')) &&
        !/carbon|argon/i.test(String(p?.poolKey || p?.poolLabel || ''))
    ) ||
    pools.find((p) => /gemini/i.test(String(p?.poolKey || p?.poolLabel || '')));
  if (!stdGemini) return null;
  if (stdGemini.remainingPct !== null && stdGemini.remainingPct !== undefined) {
    const num = Number(stdGemini.remainingPct);
    if (Number.isFinite(num)) {
      return {
        remainingPct: Math.max(0, Math.min(100, Math.round(num))),
        resetTime: typeof stdGemini.resetTime === 'string' ? stdGemini.resetTime : '',
        quotaWindow: '5h',
      };
    }
  }
  if (stdGemini.weeklyRemainingPct !== null && stdGemini.weeklyRemainingPct !== undefined) {
    const num = Number(stdGemini.weeklyRemainingPct);
    if (Number.isFinite(num)) {
      return {
        remainingPct: Math.max(0, Math.min(100, Math.round(num))),
        resetTime: typeof stdGemini.weeklyResetTime === 'string' ? stdGemini.weeklyResetTime : '',
        quotaWindow: '周',
      };
    }
  }
  return null;
}

function roundQuotaPct(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, Number(num.toFixed(1))));
}

export function formatPoolDisplayLabel(label, key) {
  const s = String(label || key || '').trim();
  return /^claude\s*[&/]\s*gpt$/i.test(s) ? 'Claude' : s;
}

export function sanitizeQuotaPoolsSnapshot(pools) {
  if (!Array.isArray(pools) || !pools.length) return [];
  const out = [];
  for (const p of pools) {
    if (!p || typeof p !== 'object') continue;
    const poolKey = String(p.poolKey || p.poolLabel || p.family || '').trim();
    const poolLabel = formatPoolDisplayLabel(p.poolLabel, poolKey || p.family);
    if (!poolKey && !poolLabel) continue;
    const remainingPct = roundQuotaPct(p.remainingPct);
    const weeklyRemainingPct = roundQuotaPct(p.weeklyRemainingPct);
    if (remainingPct === null && weeklyRemainingPct === null) continue;
    out.push({
      poolKey: poolKey || poolLabel,
      poolLabel: poolLabel || poolKey,
      family: String(p.family || poolKey || poolLabel).trim(),
      remainingPct,
      weeklyRemainingPct,
      resetTime: typeof p.resetTime === 'string' ? p.resetTime : '',
      weeklyResetTime: typeof p.weeklyResetTime === 'string' ? p.weeklyResetTime : '',
    });
  }
  return out;
}

function recordAccountMetaSnapshot({
  email,
  name,
  avatarUrl,
  pictureUrl,
  tier,
  manualTier,
  tierId,
  planName,
  tierName,
  pools,
  forceTouchUpdatedAt = false,
}) {
  const key = String(email || '').trim().toLowerCase();
  if (!key) return;
  const store = getAccountMetaStore();
  const prev = isPlainObject(store[key]) ? store[key] : {};
  const nextName = String(name || prev.name || '').trim();
  const rawAvatar = typeof avatarUrl === 'string' && avatarUrl.startsWith('data:image/')
    ? avatarUrl
    : typeof prev.avatarUrl === 'string' && prev.avatarUrl.startsWith('data:image/')
      ? prev.avatarUrl
      : '';
  const nextPictureUrl = String(pictureUrl || prev.pictureUrl || '').trim();
  const nextTierName = String(tierName || prev.tierName || '').trim();
  const nextTierId = String(tierId || prev.tierId || '').trim();
  const nextManualTier =
    manualTier !== undefined
      ? resolveNormalizedTier(manualTier)
      : resolveNormalizedTier(prev.manualTier);
  const nextTier =
    nextManualTier ||
    resolveNormalizedTier(nextTierId, nextTierName, tier, planName) ||
    resolveNormalizedTier(prev.tierId, prev.tierName, prev.tier) ||
    '';
  const g5h = extractGemini5hSnapshot(pools);
  const nextPct = g5h ? g5h.remainingPct : (prev.gemini5hPct ?? null);
  const nextReset = g5h ? g5h.resetTime : (prev.resetTime || '');
  const nextWindow = g5h ? g5h.quotaWindow : (prev.quotaWindow || '5h');
  const sanitizedPools = sanitizeQuotaPoolsSnapshot(pools);
  const nextPools = sanitizedPools.length
    ? sanitizedPools
    : Array.isArray(prev.pools)
      ? prev.pools
      : [];
  const prevPoolsJson = JSON.stringify(Array.isArray(prev.pools) ? prev.pools : []);
  const nextPoolsJson = JSON.stringify(nextPools);
  if (
    !forceTouchUpdatedAt &&
    (prev.name || '') === nextName &&
    (prev.avatarUrl || '') === rawAvatar &&
    (prev.pictureUrl || '') === nextPictureUrl &&
    prev.tier === nextTier &&
    (prev.manualTier || '') === nextManualTier &&
    prev.tierId === nextTierId &&
    prev.tierName === nextTierName &&
    prev.gemini5hPct === nextPct &&
    prev.resetTime === nextReset &&
    prev.quotaWindow === nextWindow &&
    prevPoolsJson === nextPoolsJson
  ) {
    return;
  }
  store[key] = {
    name: nextName,
    avatarUrl: rawAvatar,
    pictureUrl: nextPictureUrl,
    tier: nextTier,
    manualTier: nextManualTier,
    tierId: nextTierId,
    tierName: nextTierName,
    gemini5hPct: nextPct,
    resetTime: nextReset,
    quotaWindow: nextWindow,
    pools: nextPools,
    updatedAt: Date.now(),
  };
  saveJson(ACCOUNT_META_FILE, store);
}

async function maybeRecordProfileMeta({ email, name, picture, tier, tierId, tierName, pools, forceTouchUpdatedAt = false } = {}) {
  const key = String(email || '').trim().toLowerCase();
  if (!key) return;
  const store = getAccountMetaStore();
  const prev = isPlainObject(store[key]) ? store[key] : {};
  const cleanPicture = typeof picture === 'string' ? picture.trim() : '';
  let fetchedAvatar = '';
  if (cleanPicture && (!prev.avatarUrl || prev.pictureUrl !== cleanPicture)) {
    fetchedAvatar = await fetchAvatarDataUrl(cleanPicture);
  }
  recordAccountMetaSnapshot({
    email: key,
    name,
    avatarUrl: fetchedAvatar,
    pictureUrl: cleanPicture,
    tier,
    tierId,
    tierName,
    pools,
    forceTouchUpdatedAt,
  });
}

export function buildPublicAccountMeta() {
  const store = getAccountMetaStore();
  const now = Date.now();
  const out = {};
  for (const [email, raw] of Object.entries(store)) {
    if (!isPlainObject(raw)) continue;
    let pct =
      raw.gemini5hPct !== null && raw.gemini5hPct !== undefined && Number.isFinite(Number(raw.gemini5hPct))
        ? Math.max(0, Math.min(100, Math.round(Number(raw.gemini5hPct))))
        : null;
    const resetMs = raw.resetTime ? Date.parse(raw.resetTime) : NaN;
    if (pct !== null && Number.isFinite(resetMs) && resetMs > 0 && resetMs <= now) {
      pct = 100;
    }
    const rawPools = Array.isArray(raw.pools) ? raw.pools : [];
    const pools = rawPools
      .map((p) => {
        if (!p || typeof p !== 'object') return null;
        let rem5h = roundQuotaPct(p.remainingPct);
        let reset5h = typeof p.resetTime === 'string' ? p.resetTime : '';
        const ms5h = reset5h ? Date.parse(reset5h) : NaN;
        if (rem5h !== null && Number.isFinite(ms5h) && ms5h > 0 && ms5h <= now) {
          rem5h = 100;
          reset5h = '';
        }
        let remWk = roundQuotaPct(p.weeklyRemainingPct);
        let resetWk = typeof p.weeklyResetTime === 'string' ? p.weeklyResetTime : '';
        const msWk = resetWk ? Date.parse(resetWk) : NaN;
        if (remWk !== null && Number.isFinite(msWk) && msWk > 0 && msWk <= now) {
          remWk = 100;
          resetWk = '';
        }
        return {
          poolKey: p.poolKey || p.poolLabel || '',
          poolLabel: formatPoolDisplayLabel(p.poolLabel, p.poolKey),
          family: p.family || p.poolKey || '',
          remainingPct: rem5h,
          weeklyRemainingPct: remWk,
          resetTime: reset5h,
          weeklyResetTime: resetWk,
        };
      })
      .filter(Boolean);
    const manualTier = resolveNormalizedTier(raw.manualTier);
    const resolvedTier = manualTier || resolveNormalizedTier(raw.tierId, raw.tierName, raw.tier);
    out[email] = {
      name: raw.name || '',
      avatarUrl: raw.avatarUrl || '',
      tier: resolvedTier,
      manualTier,
      tierId: raw.tierId || '',
      tierName: raw.tierName || '',
      gemini5hPct: pct,
      resetTime: raw.resetTime || '',
      quotaWindow: raw.quotaWindow || '5h',
      pools,
      updatedAt: Number(raw.updatedAt || 0),
    };
  }
  return out;
}

function buildJsonResponse(payload, status = 200) {
  return {
    status,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(payload),
  };
}

const NONCE_PROTECTED_ACCOUNT_ACTIONS = new Set([
  'save',
  'importBatch',
  'capture',
  'switch',
  'remove',
  'setTier',
  'loginStart',
  'oauthStart',
  'oauthComplete',
  'oauthCancel',
  'oauthOpenBrowser',
  'autoSwitchCheckNow',
  'setPassword',
  'unlockVault',
  'lockVault',
  'changePassword',
  'disablePassword',
  'resetVault',
]);

async function prepareLocalHotSwitchOnboarding(email) {
  const cleanEmail = normalizeAccountEmail(email);
  if (!cleanEmail) return { ok: false, reason: 'invalid_email' };
  return evaluateOnDefaultLocalMainWindows(buildHotSwitchOnboardingSuppressionExpr(cleanEmail), {
    timeoutMs: 1500,
  }).catch((err) => ({ ok: false, reason: err?.message || 'eval_failed' }));
}

export async function executeAccountCredentialAction(data, opts = {}) {
  const epCtx = resolveActionEndpoint(data, opts);
  if (!epCtx.ok) {
    return buildEndpointErrorResponse(epCtx);
  }
  if (epCtx.isRemote) {
    return buildJsonResponse({ supported: false, accounts: [], error: 'unsupported' });
  }
  const cleanData = stripEndpointField(data);
  const action = cleanData?.action || 'list';
  const withNonce = (obj) =>
    obj && typeof obj === 'object' ? { ...obj, actionNonce: issueAccountActionNonce() } : obj;

  if (action === 'autoSwitchStatus') {
    return buildJsonResponse(withNonce({ ok: true, autoSwitchStatus: getAutoSwitchStatus() }));
  }
  if (action === 'oauthStatus') {
    return buildJsonResponse(withNonce(getGoogleOAuthSessionStatus(cleanData?.sessionId)));
  }

  const riskAccepted =
    opts?.bypassRiskCheck === true || loadSettings().accountSwitchRiskAccepted === true;
  if (!riskAccepted) {
    if (action !== 'list') {
      return buildJsonResponse(withNonce({ error: 'riskNotAccepted' }));
    }
    const hostEmail = getLatestRecordedHostEmail();
    return buildJsonResponse(
      withNonce({
        supported: process.platform === 'win32',
        riskLocked: true,
        accounts: [],
        selectedEmail: '',
        quotas: {},
        accountMeta: buildPublicAccountMeta(),
        autoSwitchStatus: getAutoSwitchStatus(),
        quotaHistory: getAccountQuotaHistoryPayload({
          allowedEmails: hostEmail ? [hostEmail] : [],
        }),
      })
    );
  }

  if (
    NONCE_PROTECTED_ACCOUNT_ACTIONS.has(action) &&
    !verifyAccountActionNonce(cleanData?.actionNonce)
  ) {
    return buildJsonResponse(withNonce({ error: 'invalidActionNonce' }));
  }

  if (action === 'setTier' && cleanData?.email) {
    recordAccountMetaSnapshot({
      email: cleanData.email,
      manualTier: cleanData.tier || '',
    });
    return buildJsonResponse(withNonce({ ok: true, accountMeta: buildPublicAccountMeta() }));
  }

  if (action === 'oauthStart') {
    try {
      const vaultProbe = await handleAccountCredentialAction(
        { action: 'list', includeSecurity: true },
        { rpc: (method, body = {}, timeoutMs = 1500) => callLsRpc(method, body, timeoutMs, null) }
      ).catch(() => null);
      if (vaultProbe?.security?.enabled && !vaultProbe.security.unlocked) {
        return buildJsonResponse(withNonce({ error: 'vaultLocked' }));
      }
      const session = await startGoogleOAuthSession({
        openBrowser: cleanData?.openBrowser !== false,
        onCredentialReady: async (verified) => {
          const saved = await saveVerifiedAccountCredential(verified);
          const quotaOut = await retrieveCredentialQuota(verified.credential.token.access_token, {
            email: verified.email,
            credential: verified.credential,
          }).catch(() => null);
          const qPools = Array.isArray(quotaOut) ? quotaOut : quotaOut?.pools || [];
          const qTier = quotaOut?.tier || '';
          const qTierId = quotaOut?.tierId || quotaOut?.tierInfo?.tierId || '';
          const qTierName = quotaOut?.tierName || quotaOut?.tierInfo?.tierName || '';
          if (qPools.length > 0) {
            recordAccountQuotaSnapshot(verified.email, qPools, Date.now(), { isActiveHost: false });
          }
          await maybeRecordProfileMeta({
            email: verified.email,
            name: verified.name,
            picture: verified.picture,
            tier: qTier,
            tierId: qTierId,
            tierName: qTierName,
            pools: qPools,
          });
          return {
            ...saved,
            email: verified.email,
            name: verified.name || '',
            pools: qPools,
            tier: qTier,
            tierId: qTierId,
            tierName: qTierName,
            accountMeta: buildPublicAccountMeta(),
          };
        },
      });
      return buildJsonResponse(withNonce(session));
    } catch (err) {
      return buildJsonResponse(withNonce({ error: err?.message || 'oauthUnavailable' }));
    }
  }
  if (action === 'oauthComplete') {
    try {
      const out = await completeGoogleOAuthManual(cleanData?.sessionId, cleanData?.callbackUrl || '');
      return buildJsonResponse(withNonce({ ...out, accountMeta: buildPublicAccountMeta() }));
    } catch (err) {
      return buildJsonResponse(withNonce({ error: err?.message || 'oauthUnavailable' }));
    }
  }
  if (action === 'oauthCancel') {
    return buildJsonResponse(withNonce(cancelGoogleOAuthSession(cleanData?.sessionId)));
  }
  if (action === 'oauthOpenBrowser') {
    return buildJsonResponse(withNonce(openGoogleOAuthBrowser(cleanData?.sessionId)));
  }
  if (action === 'autoSwitchCheckNow') {
    const autoSwitchStatus = await triggerAutoSwitchCheckNow();
    return buildJsonResponse(withNonce({ ok: true, autoSwitchStatus }));
  }

  const result = await handleAccountCredentialAction(
    {
      ...(isPlainObject(cleanData) ? cleanData : {}),
      action,
      includeSecurity: true,
    },
    {
      prepareHotSwitch: prepareLocalHotSwitchOnboarding,
    }
  );
  if (action === 'switch' && !result?.error) {
    clearTelemetryBuilderMemo(LOCAL_ENDPOINT_ID);
  }
  if (result && !result.error) {
    if (action === 'quota' && result.email) {
      await maybeRecordProfileMeta({
        email: result.email,
        name: result.name,
        picture: result.picture,
        tier: result.tier,
        tierId: result.tierId,
        tierName: result.tierName,
        pools: result.pools,
        forceTouchUpdatedAt: true,
      });
    } else if ((action === 'save' || action === 'capture') && result.savedEmail) {
      await maybeRecordProfileMeta({
        email: result.savedEmail,
        name: result.name,
        picture: result.picture,
      });
    } else if (action === 'switch' && cleanData?.email) {
      await maybeRecordProfileMeta({
        email: cleanData.email,
        name: result.name,
        picture: result.picture,
      });
    } else if (
      action === 'importBatch' &&
      result.importedProfiles &&
      typeof result.importedProfiles === 'object'
    ) {
      await Promise.all(
        Object.entries(result.importedProfiles).map(([em, prof]) =>
          maybeRecordProfileMeta({
            email: em,
            name: prof?.name,
            picture: prof?.picture,
          })
        )
      );
    }
  }
  if (action === 'remove' && result && !result.error) {
    const cleanEmail = normalizeAccountEmail(cleanData?.email);
    const store = getAccountMetaStore();
    if (cleanEmail && Object.prototype.hasOwnProperty.call(store, cleanEmail)) {
      delete store[cleanEmail];
      saveJson(ACCOUNT_META_FILE, store);
    }
    const curSettings = loadSettings();
    if (
      cleanEmail &&
      curSettings?.autoSwitchAccountPriorities &&
      Object.prototype.hasOwnProperty.call(curSettings.autoSwitchAccountPriorities, cleanEmail)
    ) {
      const nextPrios = { ...curSettings.autoSwitchAccountPriorities };
      delete nextPrios[cleanEmail];
      const nextSettings = normalizeFullSettings({
        ...curSettings,
        autoSwitchAccountPriorities: nextPrios,
      });
      if (saveJson(SETTINGS_FILE, nextSettings)) {
        notifyAutoSwitchSettingsChanged(nextSettings);
      }
    }
  }

  const hostEmail = getLatestRecordedHostEmail();
  const allowedHistoryEmails = Array.isArray(result?.accounts)
    ? [...new Set([...result.accounts, ...(hostEmail ? [hostEmail] : [])])]
    : hostEmail
      ? [hostEmail]
      : null;

  let enrichedResult = result;
  if (result && typeof result === 'object') {
    enrichedResult = {
      ...result,
      ...(action === 'list' || Array.isArray(result.accounts)
        ? {
            quotaHistory: getAccountQuotaHistoryPayload({
              allowedEmails: allowedHistoryEmails,
            }),
          }
        : {}),
      ...(!result.error && (Array.isArray(result.accounts) || action === 'quota')
        ? {
            accountMeta: buildPublicAccountMeta(),
            autoSwitchStatus: getAutoSwitchStatus(),
          }
        : {}),
      actionNonce: issueAccountActionNonce(),
    };
  }
  return buildJsonResponse(enrichedResult);
}

export async function executeBridgeRelaunchAction(data = {}) {
  const payload = data && typeof data === 'object' ? data : {};
  const rawProduct = String(payload.product || 'auto').trim().toLowerCase();
  const bridgeSnap = getDefaultWindowBridgeStatus();
  const snapProduct = String(bridgeSnap?.targetProduct || '').trim().toLowerCase();
  const preferredProduct =
    rawProduct === 'ide' || rawProduct === 'desktop'
      ? rawProduct
      : snapProduct === 'ide' || snapProduct === 'desktop'
        ? snapProduct
        : detectCurrentHostProduct() || 'auto';
  ensureIdeRemoteDebuggingArgv({ enabled: true });
  const launchConfig = await ensureDesktopLaunchEntriesConfigured({ enabled: true }).catch(
    () => null
  );
  const result = await triggerDesktopHostRelaunch({
    preferredProduct,
    stalePortFiles: resolveDevToolsPortCandidates(),
    readOnlyShortcutPaths: launchConfig?.readOnlyPaths || [],
  });
  return {
    status: result.ok ? 200 : Number(result.status || 500),
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(result),
  };
}

export async function executeSuiteStatusAction() {
  return {
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(getSuiteStatus()),
  };
}

export async function executeSuiteControlAction(data) {
  const result = await executeSuiteAction(data, {
    syncWindowsFn: syncDefaultWindowBridgeNow,
  });
  if (result?.ok !== false) {
    clearTelemetryBuilderMemo();
  }
  return {
    status: result?.ok === false ? 400 : 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(result),
  };
}

export function executeCliStatusLineAction(rawAction) {
  const action = String(rawAction || '').trim();
  if (action !== 'force_install' && action !== 'clear_flags') {
    return {
      status: 400,
      contentType: 'application/json',
      headers: { 'Cache-Control': 'no-store' },
      body: JSON.stringify({ ok: false, error: 'Unsupported CLI statusLine action' }),
    };
  }

  let current = loadSettings();
  if (action === 'force_install' && current.enableCliStatusLine === false) {
    const nextSettings = normalizeFullSettings({
      ...current,
      enableCliStatusLine: true,
    });
    if (saveJson(SETTINGS_FILE, nextSettings)) {
      current = nextSettings;
    }
  }

  const result = ensureCliStatusLineConfigured({
    enabled: true,
    forceReplaceCustom: action === 'force_install',
    preserveManagedFlags: false,
  });
  const cliStatusLine = getCliStatusLineRuntimeStatus();
  const ok = Boolean(result?.updated || result?.alreadyConfigured || cliStatusLine.configured);
  return {
    status: ok ? 200 : 500,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify({
      ok,
      action,
      result,
      cliStatusLine,
      settings: current,
    }),
  };
}

export function executeSessionMigrationCatalogAction(data = undefined, opts = {}) {
  const epCtx = resolveActionEndpoint(data, opts);
  if (!epCtx.ok) {
    return buildEndpointErrorResponse(epCtx);
  }
  if (epCtx.isRemote) {
    return {
      status: 200,
      contentType: 'application/json',
      headers: { 'Cache-Control': 'no-store' },
      body: JSON.stringify({
        available: false,
        sqliteSupported: false,
        clients: [],
        sessionsByClient: {},
        desktopProjects: [],
        error: 'unsupported_remote',
      }),
    };
  }
  const catalog = getSessionMigrationCatalog();
  return {
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(catalog),
  };
}

export function executeSessionMigrationMigrateAction(data = undefined, opts = {}) {
  const epCtx = resolveActionEndpoint(data, opts);
  if (!epCtx.ok) {
    return buildEndpointErrorResponse(epCtx);
  }
  if (epCtx.isRemote) {
    return {
      status: 400,
      contentType: 'application/json',
      headers: { 'Cache-Control': 'no-store' },
      body: JSON.stringify({ ok: false, error: 'unsupported_remote', results: [] }),
    };
  }
  const cleanData = stripEndpointField(data);
  const result = migrateSessions(cleanData);
  if (result.migratedCount > 0) {
    clearScannerRuntimeMemos(LOCAL_ENDPOINT_ID);
    clearTelemetryBuilderMemo(LOCAL_ENDPOINT_ID);
  }
  return {
    status: Number(result.status || (result.ok ? 200 : 400)),
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(result),
  };
}

export function executeExportFileAction(data, opts = {}) {
  const result = writeLocalExportFile(data || {}, {
    ...(opts?.exportDir ? { overrideDir: opts.exportDir } : {}),
    ...(opts?.homeDir ? { homeDir: opts.homeDir } : {}),
    ...(opts?.fallbackDataDir ? { fallbackDataDir: opts.fallbackDataDir } : {}),
  });
  return {
    status: Number(result.status || (result.ok ? 200 : 400)),
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(result),
  };
}

export function executeQuotaReservationLogAction() {
  const snapshot = getQuotaReservationLogSnapshot();
  return {
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify({ ok: true, ...snapshot }),
  };
}

export function executeRevealFileAction(data, opts = {}) {
  const result = revealLocalExportFile(data?.filePath, {
    ...(opts?.platform ? { platform: opts.platform } : {}),
    ...(typeof opts?.spawnFn === 'function' ? { spawnFn: opts.spawnFn } : {}),
  });
  return {
    status: Number(result.status || (result.ok ? 200 : 400)),
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(result),
  };
}

export async function executeAgyCliDetectAction(data = {}) {
  const payload = isPlainObject(data) ? data : {};
  const hasExplicitPath = Object.prototype.hasOwnProperty.call(payload, 'path');
  const status = await inspectAgyCliStatus({
    pathInput: hasExplicitPath ? payload.path : undefined,
    autoDetectOnly: payload.autoDetectOnly === true,
    verifyVersion: payload.verifyVersion !== false,
  });
  return {
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify({ ok: true, ...status }),
  };
}

export async function executeWorkbenchStateAction(data = {}, opts = {}) {
  const epCtx = resolveActionEndpoint(data, opts);
  const endpoint = epCtx.ok ? epCtx.endpoint : null;
  const force = data?.force === '1' || data?.force === true;
  const includeLayers = data?.includeLayers === '1' || data?.includeLayers === true;
  const payload = await buildWorkbenchStatePayload({ force, includeLayers, endpoint });
  return {
    status: 200,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(payload),
  };
}

export async function executeWorkbenchPolicyAction(data = {}) {
  const res = await applyWorkbenchPolicyMutation(isPlainObject(data) ? data : {});
  return {
    status: res.ok ? 200 : 400,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(res),
  };
}

export async function executeWorkbenchSunderApiAction(data = {}) {
  const res = await executeWorkbenchSunderAction(isPlainObject(data) ? data : {});
  return {
    status: res.ok ? 200 : 502,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(res),
  };
}

export async function executeWorkbenchDeleteApiAction(data = {}, opts = {}) {
  const epCtx = resolveActionEndpoint(data, opts);
  const endpoint = epCtx.ok ? epCtx.endpoint : null;
  const res = await executeWorkbenchDeleteAction(isPlainObject(data) ? data : {}, { endpoint });
  return {
    status: res.ok ? 200 : 400,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify(res),
  };
}

export async function executeAgarmorToggleAction(data = {}) {
  const payload = isPlainObject(data) ? data : {};
  const opts = {};
  if (typeof payload.enabled === 'boolean') opts.enabled = payload.enabled;
  if (typeof payload.cleanHistory === 'boolean') opts.cleanHistory = payload.cleanHistory;
  if (typeof payload.conversationId === 'string' && payload.conversationId.trim()) {
    opts.conversationId = payload.conversationId.trim().toLowerCase();
  }
  const res = await setAgarmorProxyEnabled(opts);
  clearTelemetryBuilderMemo(LOCAL_ENDPOINT_ID);
  return {
    status: res.ok ? 200 : 502,
    contentType: 'application/json',
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify({
      ok: Boolean(res.ok),
      enabled: Boolean(res.status?.enabled),
      cleanSessions: Array.isArray(res.status?.cleanSessions) ? res.status.cleanSessions : [],
      agarmorProxy: res.status,
      ...(res.error ? { error: res.error } : {}),
    }),
  };
}

const BRIDGE_ROUTE_LOOKUP = new Map(
  BRIDGE_API_ROUTE_DEFS.map((r) => [`${r.method}:${r.path}`, r.action])
);

export async function dispatchBridgeApiRequest(pathname, method, data, opts = undefined) {
  const action = BRIDGE_ROUTE_LOOKUP.get(`${String(method || '').toUpperCase()}:${pathname}`);
  switch (action) {
    case 'telemetry':
      return executeTelemetryAction(data, opts);
    case 'settings':
      if (isPlainObject(data) && data.__bridgeAction === 'relaunch') {
        return executeBridgeRelaunchAction(data);
      }
      if (isPlainObject(data) && typeof data.__cliStatusLineAction === 'string') {
        return executeCliStatusLineAction(data.__cliStatusLineAction);
      }
      if (isPlainObject(data) && data.__sessionMigrationAction === 'catalog') {
        return executeSessionMigrationCatalogAction(data, opts);
      }
      if (isPlainObject(data) && data.__sessionMigrationAction === 'migrate') {
        return executeSessionMigrationMigrateAction(data.payload || data, opts);
      }
      if (isPlainObject(data) && data.__exportFileAction === 'save') {
        return executeExportFileAction(data.payload || data, opts);
      }
      if (isPlainObject(data) && data.__exportFileAction === 'reveal') {
        return executeRevealFileAction(data.payload || data, opts);
      }
      if (isPlainObject(data) && data.__quotaReservationAction === 'log') {
        return executeQuotaReservationLogAction();
      }
      if (isPlainObject(data) && data.__agyCliAction === 'detect') {
        return executeAgyCliDetectAction(data.payload || data);
      }
      if (isPlainObject(data) && data.__agarmorAction === 'toggle') {
        return executeAgarmorToggleAction(data.payload || data);
      }
      return executeSettingsAction(data);
    case 'accounts_get':
      return executeAccountCredentialAction(undefined, opts);
    case 'accounts_update':
      return executeAccountCredentialAction(data, opts);
    case 'context_window':
      return executeModelContextWindowAction(data, opts);
    case 'settings_reset':
      return executeResetSettingsAction();
    case 'cache_rebuild':
      return executeRebuildCacheAction(data, opts);
    case 'cloud_sync':
      return executeCloudSyncAction();
    case 'plugin_update':
      return executePluginUpdateAction(data);
    case 'bridge_relaunch':
      return executeBridgeRelaunchAction(data);
    case 'suite_status':
      return executeSuiteStatusAction();
    case 'suite_action':
      return executeSuiteControlAction(data);
    case 'session_migration_catalog':
      return executeSessionMigrationCatalogAction(data, opts);
    case 'session_migration_migrate':
      return executeSessionMigrationMigrateAction(data, opts);
    case 'export_file':
      return executeExportFileAction(data, opts);
    case 'reveal_file':
      return executeRevealFileAction(data, opts);
    case 'quota_reservation_log':
      return executeQuotaReservationLogAction();
    case 'agy_cli_detect':
      return executeAgyCliDetectAction(data);
    case 'workbench_state':
      return executeWorkbenchStateAction(data, opts);
    case 'workbench_policy':
      return executeWorkbenchPolicyAction(data);
    case 'workbench_sunder':
      return executeWorkbenchSunderApiAction(data);
    case 'workbench_delete':
      return executeWorkbenchDeleteApiAction(data, opts);
    default:
      return {
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Not found' }),
      };
  }
}

/**
 * 启动进程级双栖窗口桥接器（兼容 Sidecar 环境与独立后台守护进程环境）。
 *
 * @param {{ allowDynamicLs?: boolean, onRestart?: () => void, leaseRole?: string, onYieldToSidecar?: (info: object) => void }} [options]
 */
export function bootWindowBridgeRuntime({
  allowDynamicLs = false,
  onRestart = null,
  leaseRole = 'daemon',
  onYieldToSidecar = null,
} = {}) {
  if (lsRuntimeEndpoint.addr === 'test.invalid') return null;
  if (!allowDynamicLs && !lsRuntimeEndpoint.addr) return null;

  const bootSettings = loadSettings();
  ensureCliStatusLineConfigured({ enabled: bootSettings.enableCliStatusLine !== false });
  if (allowDynamicLs && bootSettings.accountSwitchRiskAccepted === true) {
    setTimeout(() => {
      void warmAccountPublicListCache();
    }, 80).unref?.();
  }

  const triggerRestart =
    typeof onRestart === 'function' ? onRestart : () => scheduleSidecarRestart(150);
  if (typeof onRestart === 'function') {
    setSidecarRestartHandler(onRestart);
  }

  if (lsRuntimeEndpoint.baseUrl) {
    syncCloudCatalog({ force: false }).catch(() => {});
  } else {
    ensureLsEndpointDiscovered({ force: false })
      .then((ok) => {
        if (ok) {
          syncCloudCatalog({ force: false }).catch(() => {});
        }
      })
      .catch(() => {});
  }

  const bridgeController = startDefaultWindowBridge({
    handleApiRequest: (pathname, method, data, ctx) =>
      dispatchBridgeApiRequest(pathname, method, data, {
        onRestart: triggerRestart,
        ...(ctx?.endpointId !== undefined ? { endpointId: ctx.endpointId } : {}),
      }),
    readAssetFn: readLocalAsync,
    bootBundleVersion,
    onVersionDrift: triggerRestart,
    leaseRole,
    onYieldToSidecar,
  });

  startDefaultAutoSwitchCoordinator({
    loadSettings,
    getTelemetry: (convId = '', force = false) => buildTelemetryPayload(convId, force, {}),
    rpc: (method, body = {}, timeoutMs = 2000) => callLsRpc(method, body, timeoutMs, null),
    accountAction: (actionData) =>
      handleAccountCredentialAction(actionData, {
        prepareHotSwitch: prepareLocalHotSwitchOnboarding,
      }),
    getAccountMeta: () => buildPublicAccountMeta(),
    recordAccountMeta: (meta) => recordAccountMetaSnapshot({ ...meta, forceTouchUpdatedAt: true }),
    clearTelemetryMemo: () => clearTelemetryBuilderMemo(LOCAL_ENDPOINT_ID),
    refreshOfficialQuota: (email = '') => getOfficialQuotaSummary(true, email, null),
    evalChatWindow: (expr, evalOpts) => evaluateOnDefaultLocalChatWindow(expr, evalOpts),
    isLeaderActive: () => isDefaultWindowBridgeLeaderActive(),
  });

  if (!bridgeController) return null;
  return {
    ...bridgeController,
    stop: async (stopOpts) => {
      stopDefaultAutoSwitchCoordinator();
      return bridgeController.stop(stopOpts);
    },
  };
}

