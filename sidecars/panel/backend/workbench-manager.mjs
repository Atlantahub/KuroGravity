/**
 * @fileoverview KuroGravity 内置工作台后端引擎：
 * 1. 持久化按项目配置的「折甲楔 · SunderWedge」默认路由策略与单会话临时覆写；
 * 2. 直接复用用量面板 `usage-aggregator.mjs` 产出的 `today / 7d / 30d / all` `topWorkspaces` 项目用量统计与多币种汇率；
 * 3. 与本地折甲楔代理（:50100）实时同步 `projectPolicies` / `sessionProjects` / `sessionOverrides`，并提供 7 层巡检与静默自愈。
 */

import { join } from 'node:path';
import { DATA_DIR, isPlainObject, loadJson, loadSettings, saveJson } from './config.mjs';
import { callLsRpc } from './ls-rpc.mjs';
import { buildTelemetryPayload, clearTelemetryBuilderMemo } from './telemetry-builder.mjs';
import {
  getAgarmorProxyStatus,
  inspectAgarmorLayers,
  resolveAgarmorCliEntry,
  syncAgarmorRoutingPolicy,
  triggerAgarmorEnsureNow,
} from './agarmor-status.mjs';
import { LOCAL_ENDPOINT_ID } from '../shared/window-bridge-protocol.mjs';

export const WORKBENCH_CONFIG_FILE = join(DATA_DIR, 'workbench-config.json');

const VALID_FRAMES = new Set(['inherit', 'home', 'neutral', 'gemini4']);
const VALID_USAGE_WINDOWS = new Set(['today', '7d', '30d', 'all']);
const MAX_PROJECTS = 200;
const MAX_SESSION_OVERRIDES = 400;

export function normalizeWorkbenchProjectKey(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (/^project:/i.test(s)) {
    return `project:${s.slice(8).trim().toLowerCase()}`;
  }
  if (/^file:\/\//i.test(s)) {
    try {
      s = decodeURIComponent(s.replace(/^file:\/\//i, ''));
    } catch {
      s = s.replace(/^file:\/\//i, '');
    }
    if (/^\/[a-zA-Z]:/.test(s)) s = s.slice(1);
  }
  s = s.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '');
  return s.toLowerCase();
}

function normalizeFrame(raw) {
  const v = String(raw || '').trim().toLowerCase();
  return VALID_FRAMES.has(v) ? v : 'inherit';
}

function normalizeUsageWindow(raw) {
  const v = String(raw || '').trim().toLowerCase();
  return VALID_USAGE_WINDOWS.has(v) ? v : 'today';
}

function normalizeArmorMode(raw) {
  const safe = isPlainObject(raw) ? raw : {};
  const m = typeof safe.armorMode === 'string'
    ? safe.armorMode.trim().toLowerCase()
    : typeof safe.mode === 'string'
      ? safe.mode.trim().toLowerCase()
      : '';
  if (m === 'on' || m === 'true') return 'on';
  if (m === 'off' || m === 'false') return 'off';
  if (m === 'inherit') return 'inherit';
  if (safe.armorDefault === null || safe.enabled === null || safe.enabled === 'inherit') return 'inherit';
  if (safe.armorDefault === true || safe.enabled === true) return 'on';
  if (safe.armorDefault === false || safe.enabled === false) return 'off';
  return 'inherit';
}

function normalizeProjectPolicy(raw) {
  const safe = isPlainObject(raw) ? raw : {};
  const armorMode = normalizeArmorMode(safe);
  const armorDefault = armorMode === 'on' ? true : armorMode === 'off' ? false : null;
  return {
    armorMode,
    armorDefault,
    frame: normalizeFrame(safe.frame),
    probeGate: typeof safe.probeGate === 'boolean' ? safe.probeGate : true,
    cleanOnBypass: safe.cleanOnBypass === true,
    defaultModel: typeof safe.defaultModel === 'string' ? safe.defaultModel.trim().slice(0, 80) : '',
    defaultEffort: typeof safe.defaultEffort === 'string' ? safe.defaultEffort.trim().slice(0, 32) : '',
    label: typeof safe.label === 'string' ? safe.label.trim().slice(0, 80) : '',
    updatedAt: Number(safe.updatedAt) || Date.now(),
  };
}

function normalizeSessionOverride(raw) {
  if (!isPlainObject(raw)) return null;
  const out = { updatedAt: Number(raw.updatedAt) || Date.now() };
  if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled;
  if (typeof raw.frame === 'string') {
    const f = normalizeFrame(raw.frame);
    if (f !== 'inherit') out.frame = f;
  }
  if (typeof raw.probeGate === 'boolean') out.probeGate = raw.probeGate;
  if (typeof raw.cleanHistory === 'boolean') out.cleanHistory = raw.cleanHistory;
  if (
    out.enabled === undefined &&
    out.frame === undefined &&
    out.probeGate === undefined &&
    out.cleanHistory === undefined
  ) {
    return null;
  }
  return out;
}

export function normalizeWorkbenchConfig(raw) {
  const safe = isPlainObject(raw) ? raw : {};
  const projectPolicies = {};
  if (isPlainObject(safe.projectPolicies)) {
    const entries = Object.entries(safe.projectPolicies)
      .map(([k, v]) => [normalizeWorkbenchProjectKey(k), normalizeProjectPolicy(v)])
      .filter(([k]) => Boolean(k))
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
      .slice(0, MAX_PROJECTS);
    for (const [k, v] of entries) projectPolicies[k] = v;
  }
  const sessionOverrides = {};
  if (isPlainObject(safe.sessionOverrides)) {
    const entries = Object.entries(safe.sessionOverrides)
      .map(([cid, v]) => [String(cid || '').trim().toLowerCase(), normalizeSessionOverride(v)])
      .filter(([cid, v]) => Boolean(cid) && Boolean(v))
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
      .slice(0, MAX_SESSION_OVERRIDES);
    for (const [cid, v] of entries) sessionOverrides[cid] = v;
  }
  const hiddenProjects = {};
  if (isPlainObject(safe.hiddenProjects)) {
    const entries = Object.entries(safe.hiddenProjects)
      .map(([k, ts]) => [normalizeWorkbenchProjectKey(k), Number(ts) || 0])
      .filter(([k, ts]) => Boolean(k) && ts > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_PROJECTS);
    for (const [k, ts] of entries) hiddenProjects[k] = ts;
  }
  const deletedConversations = {};
  if (isPlainObject(safe.deletedConversations)) {
    const entries = Object.entries(safe.deletedConversations)
      .map(([cid, ts]) => [String(cid || '').trim().toLowerCase(), Number(ts) || 0])
      .filter(([cid, ts]) => Boolean(cid) && ts > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_SESSION_OVERRIDES);
    for (const [cid, ts] of entries) deletedConversations[cid] = ts;
  }
  return {
    autoRoute: safe.autoRoute !== false,
    autoHeal: safe.autoHeal !== false,
    defaultUsageWindow: normalizeUsageWindow(safe.defaultUsageWindow),
    projectPolicies,
    sessionOverrides,
    hiddenProjects,
    deletedConversations,
  };
}

export function loadWorkbenchConfig() {
  return normalizeWorkbenchConfig(loadJson(WORKBENCH_CONFIG_FILE, {}));
}

export function saveWorkbenchConfig(nextConfig) {
  const clean = normalizeWorkbenchConfig(nextConfig);
  saveJson(WORKBENCH_CONFIG_FILE, clean);
  return clean;
}

export function buildDivertProjectPoliciesMap(projectPolicies = {}) {
  const out = {};
  for (const [k, pol] of Object.entries(projectPolicies || {})) {
    const pk = normalizeWorkbenchProjectKey(k);
    if (!pk || !isPlainObject(pol)) continue;
    const mode = normalizeArmorMode(pol);
    const enabled = mode === 'on' ? true : mode === 'off' ? false : null;
    out[pk] = {
      enabled,
      mode,
      frame: normalizeFrame(pol.frame),
      probeGate: typeof pol.probeGate === 'boolean' ? pol.probeGate : true,
      cleanOnBypass: Boolean(mode !== 'inherit' && pol.cleanOnBypass === true),
      ...(pol.label ? { label: pol.label } : {}),
    };
  }
  return out;
}

export function resolveEffectiveSessionArmor(cfg, agarmorGlobalEnabled, { cascadeId, projectKey }) {
  const cid = String(cascadeId || '').trim().toLowerCase();
  const pk = normalizeWorkbenchProjectKey(projectKey);
  const autoRoute = cfg?.autoRoute !== false;
  if (autoRoute) {
    const ov = cid ? cfg?.sessionOverrides?.[cid] : null;
    if (ov && typeof ov.enabled === 'boolean') {
      return { enabled: ov.enabled, source: 'session' };
    }
    if (pk) {
      let matched = cfg?.projectPolicies?.[pk] || null;
      if (!matched) {
        let bestKey = '';
        for (const [k, pol] of Object.entries(cfg?.projectPolicies || {})) {
          if (!k || k.startsWith('project:')) continue;
          if (pk.startsWith(`${k}/`) && k.length > bestKey.length) {
            bestKey = k;
            matched = pol;
          }
        }
      }
      if (matched) {
        const mode = normalizeArmorMode(matched);
        if (mode === 'on') return { enabled: true, source: 'project' };
        if (mode === 'off') return { enabled: false, source: 'project' };
      }
    }
  }
  return { enabled: agarmorGlobalEnabled !== false, source: 'global' };
}

function toWorkspaceUsageEntry(raw) {
  if (!isPlainObject(raw)) return null;
  const workspaceKey = normalizeWorkbenchProjectKey(raw.workspacePath || raw.workspaceKey);
  if (!workspaceKey || raw.isUnbound) return null;
  const inputTokens = Number(raw.inputTokens || 0);
  const cacheReadTokens = Number(raw.cacheReadTokens || 0);
  const responseTokens = Number(raw.responseTokens || 0);
  const thinkingTokens = Number(raw.thinkingTokens || 0);
  const outputTokens = responseTokens + thinkingTokens;
  const totalTokens = Number(raw.totalTokens || inputTokens + cacheReadTokens + outputTokens);
  const costUsd = Number(raw.costUsd || 0);
  const calls = Number(raw.calls || 0);
  const cacheHitPct = Number(raw.cacheHitPct || 0);
  const models = Array.isArray(raw.models)
    ? raw.models.slice(0, 4).map((m) => ({
        name: String(m.modelShort || m.modelLabel || m.modelKey || 'Unknown'),
        costUsd: Number(m.costUsd || 0),
        totalTokens: Number(m.totalTokens || 0),
        calls: Number(m.calls || 0),
      }))
    : [];
  return {
    workspaceKey,
    label: String(raw.label || workspaceKey.split('/').pop() || workspaceKey),
    workspacePath: String(raw.workspacePath || ''),
    sessionCount: Number(raw.sessionCount || 0),
    calls,
    inputTokens,
    cacheReadTokens,
    responseTokens,
    thinkingTokens,
    outputTokens,
    totalTokens,
    costUsd: +costUsd.toFixed(6),
    cacheHitPct: +cacheHitPct.toFixed(1),
    lastTimestampMs: Number(raw.lastTimestampMs || 0),
    latestCascadeId: String(raw.latestCascadeId || ''),
    models,
  };
}

function buildUsageWindowsByWorkspace(presetsPayload, baseTelemetry) {
  const byWindow = { today: {}, '7d': {}, '30d': {}, all: {} };
  const ranges = presetsPayload?.ranges && isPlainObject(presetsPayload.ranges) ? presetsPayload.ranges : {};
  for (const key of ['today', '7d', '30d', 'all']) {
    const list = Array.isArray(ranges[key]?.topWorkspaces) ? ranges[key].topWorkspaces : [];
    for (const raw of list) {
      const item = toWorkspaceUsageEntry(raw);
      if (item) byWindow[key][item.workspaceKey] = item;
    }
  }
  if (Object.keys(byWindow.all).length === 0 && Array.isArray(baseTelemetry?.consumption?.topWorkspaces)) {
    for (const raw of baseTelemetry.consumption.topWorkspaces) {
      const item = toWorkspaceUsageEntry(raw);
      if (item) byWindow.all[item.workspaceKey] = item;
    }
  }
  return byWindow;
}

function buildSessionBindingsFromConversations(conversations = []) {
  const bindings = {};
  for (const conv of conversations) {
    const cid = String(conv?.cascadeId || '').trim().toLowerCase();
    const pk = normalizeWorkbenchProjectKey(conv?.workspacePath || conv?.workspaceUri);
    if (cid && pk) bindings[cid] = pk;
  }
  return bindings;
}

export async function buildWorkbenchStatePayload({
  force = false,
  includeLayers = false,
  endpoint = null,
} = {}) {
  const cfg = loadWorkbenchConfig();
  const settings = loadSettings();
  const [baseTelemetry, presetsPayload, agarmorProxy, liveTrajRes] = await Promise.all([
    buildTelemetryPayload('', force, { range: 'all', endpoint }).catch(() => null),
    buildTelemetryPayload('', false, { scope: 'consumption-presets', endpoint }).catch(() => null),
    getAgarmorProxyStatus({ force }).catch(() => null),
    callLsRpc('GetAllCascadeTrajectories', {}, 2500, endpoint).catch(() => null),
  ]);

  const liveSummaries =
    liveTrajRes?.trajectorySummaries && isPlainObject(liveTrajRes.trajectorySummaries)
      ? liveTrajRes.trajectorySummaries
      : null;
  let liveTopLevelIds = null;
  if (liveSummaries && Object.keys(liveSummaries).length > 0) {
    const sideQuestionIds = new Set();
    for (const v of Object.values(liveSummaries)) {
      const sq = v?.annotations?.sideQuestionCascadeIds;
      if (Array.isArray(sq)) {
        for (const id of sq) sideQuestionIds.add(String(id || '').trim().toLowerCase());
      }
    }
    liveTopLevelIds = new Set();
    for (const [rawId, item] of Object.entries(liveSummaries)) {
      const id = String(rawId || '').trim().toLowerCase();
      if (!id || !isPlainObject(item)) continue;
      if (item.deleted === true || item.isDeleted === true) continue;
      if (item.annotations?.archived === true || item.annotations?.deleted === true) continue;
      if (sideQuestionIds.has(id)) continue;
      if (
        item.isSideQuestion === true ||
        Number(item.trajectoryType) === 22 ||
        item.trajectoryType === 'CORTEX_TRAJECTORY_TYPE_SIDE_QUESTION'
      ) {
        continue;
      }
      const meta = isPlainObject(item.trajectoryMetadata) ? item.trajectoryMetadata : null;
      if (meta) {
        if (meta.parentConversationId || meta.subagentSpec || Number(meta.nestingDepth || 0) > 0) continue;
        if (meta.isBattleModeFork === true) continue;
      }
      liveTopLevelIds.add(id);
    }
  }

  const layers = includeLayers
    ? await inspectAgarmorLayers({ force, proxyStatus: agarmorProxy }).catch(() => null)
    : null;

  const usageByWindow = buildUsageWindowsByWorkspace(presetsPayload, baseTelemetry);
  const rawConvs = Array.isArray(baseTelemetry?.conversations)
    ? baseTelemetry.conversations
    : Array.isArray(baseTelemetry?.sessions?.conversations)
      ? baseTelemetry.sessions.conversations
      : [];
  const convTotalsById = new Map();
  const topConvLists = [
    presetsPayload?.ranges?.all?.topConversations,
    baseTelemetry?.consumption?.topConversations,
  ];
  for (const list of topConvLists) {
    if (!Array.isArray(list)) continue;
    for (const tc of list) {
      const id = String(tc?.cascadeId || '').trim().toLowerCase();
      if (!id || convTotalsById.has(id)) continue;
      convTotalsById.set(id, {
        totalTokens: Number(tc.totalTokens || 0),
        costUsd: Number(tc.costUsd || 0),
        calls: Number(tc.calls || 0),
        modelShort: String(tc.modelShort || tc.primaryModel || ''),
      });
    }
  }
  const globalArmorOn = agarmorProxy ? agarmorProxy.enabled !== false : true;
  const cleanSessionSet = new Set(
    Array.isArray(agarmorProxy?.cleanSessions)
      ? agarmorProxy.cleanSessions.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
      : []
  );
  const deletedConvsMap = cfg.deletedConversations || {};
  const hiddenProjsMap = cfg.hiddenProjects || {};

  const conversations = rawConvs
    .filter((c) => {
      const id = String(c?.cascadeId || '').trim().toLowerCase();
      if (!id || deletedConvsMap[id]) return false;
      if (c?.isSubagent || c?.parentCascadeId || c?.isArchived || c?.isDeleted) return false;
      if (liveTopLevelIds && !liveTopLevelIds.has(id)) return false;
      return true;
    })
    .slice(0, 150)
    .map((c) => {
    const cascadeId = String(c.cascadeId || '').trim();
    const cidLower = cascadeId.toLowerCase();
    const tc = convTotalsById.get(cidLower) || null;
    const workspacePath = String(c.workspacePath || '').trim();
    const workspaceKey = normalizeWorkbenchProjectKey(workspacePath || c.workspaceUri);
    const armor = resolveEffectiveSessionArmor(cfg, globalArmorOn, {
      cascadeId,
      projectKey: workspaceKey,
    });
    const rawOv = cfg.sessionOverrides?.[cidLower] || null;
    const sessionClean =
      rawOv && typeof rawOv.cleanHistory === 'boolean'
        ? rawOv.cleanHistory
        : cleanSessionSet.has(cidLower);
    const rawStatus = String(c.status || '').toUpperCase();
    const isWaiting = Boolean(c.isWaiting || c.waitingForUser || rawStatus.includes('WAITING'));
    const isRunning = Boolean(!isWaiting && (c.isRunning || rawStatus.includes('RUNNING')));
    const isError = Boolean(c.hasError || rawStatus.includes('ERROR'));
    const status = isWaiting ? 'waiting' : isRunning ? 'running' : isError ? 'error' : 'done';
    return {
      cascadeId,
      title: String(c.title || c.swarmTitle || c.summary || '').trim() || cascadeId.slice(0, 8),
      workspaceKey,
      workspacePath,
      workspaceName: String(c.workspaceName || (workspaceKey ? workspaceKey.split('/').pop() : '') || ''),
      status,
      isRunning,
      isWaiting,
      model: String(c.modelShort || tc?.modelShort || c.modelLabel || c.model || ''),
      totalTokens: Number(tc?.totalTokens || c.totalTokens || 0),
      costUsd: Number(c.sessionCostUsd ?? tc?.costUsd ?? c.costUsd ?? 0),
      contextUsedPct: Number.isFinite(Number(c.contextUsedPct)) ? Number(c.contextUsedPct) : null,
      stepCount: Number(c.totalStepCount || c.stepCount || tc?.calls || 0),
      subagentCount: Number(c.subagentCount || 0),
      updatedAtMs: Number(c.lastModifiedMs || c.lastUpdatedMs || c.updatedAtMs || c.lastTimestampMs || 0),
      armorEnabled: armor.enabled,
      armorSource: armor.source,
      sessionPolicy: {
        hasOverride: Boolean(rawOv),
        enabledOverride: rawOv && typeof rawOv.enabled === 'boolean' ? rawOv.enabled : null,
        frame: rawOv?.frame || 'inherit',
        probeGate: rawOv && typeof rawOv.probeGate === 'boolean' ? rawOv.probeGate : true,
        cleanHistory: sessionClean,
      },
    };
  });

  // 合并所有已知项目键（来自用量面板 topWorkspaces、会话记录、已保存策略）
  const projectMap = new Map();
  const ensureProject = (key, meta = {}) => {
    const pk = normalizeWorkbenchProjectKey(key);
    if (!pk) return null;
    let item = projectMap.get(pk);
    if (!item) {
      const savedPol = cfg.projectPolicies[pk] || null;
      item = {
        projectKey: pk,
        label: String(meta.label || savedPol?.label || pk.split('/').pop() || pk),
        workspacePath: String(meta.workspacePath || ''),
        policy: savedPol
          ? { ...savedPol }
          : {
              armorMode: 'inherit',
              armorDefault: null,
              frame: 'inherit',
              probeGate: true,
              cleanOnBypass: false,
              defaultModel: '',
              defaultEffort: '',
              label: String(meta.label || pk.split('/').pop() || pk),
              updatedAt: 0,
              isImplicitDefault: true,
            },
        usage: {
          today: usageByWindow.today[pk] || null,
          '7d': usageByWindow['7d'][pk] || null,
          '30d': usageByWindow['30d'][pk] || null,
          all: usageByWindow.all[pk] || null,
        },
        sessionCount: 0,
        runningCount: 0,
        waitingCount: 0,
        lastActiveMs: 0,
      };
      projectMap.set(pk, item);
    } else {
      if (!item.workspacePath && meta.workspacePath) item.workspacePath = String(meta.workspacePath);
      if ((!item.label || item.label === pk) && meta.label) item.label = String(meta.label);
    }
    return item;
  };

  for (const wKey of ['all', '30d', '7d', 'today']) {
    for (const u of Object.values(usageByWindow[wKey])) {
      const hiddenAt = Number(hiddenProjsMap[u.workspaceKey] || 0);
      if (hiddenAt > 0 && !(u.lastTimestampMs > hiddenAt)) continue;
      const p = ensureProject(u.workspaceKey, { label: u.label, workspacePath: u.workspacePath });
      if (p && u.lastTimestampMs > p.lastActiveMs) p.lastActiveMs = u.lastTimestampMs;
    }
  }
  for (const c of conversations) {
    if (!c.workspaceKey) continue;
    const hiddenAt = Number(hiddenProjsMap[c.workspaceKey] || 0);
    if (hiddenAt > 0 && !(c.updatedAtMs > hiddenAt)) continue;
    const p = ensureProject(c.workspaceKey, {
      label: c.workspaceName,
      workspacePath: c.workspacePath,
    });
    if (p) {
      p.sessionCount += 1;
      if (c.isRunning) p.runningCount += 1;
      if (c.isWaiting) p.waitingCount += 1;
      if (c.updatedAtMs > p.lastActiveMs) p.lastActiveMs = c.updatedAtMs;
    }
  }
  for (const [pk, pol] of Object.entries(cfg.projectPolicies)) {
    ensureProject(pk, { label: pol.label });
  }

  const projects = Array.from(projectMap.values()).sort((a, b) => {
    const runDiff = b.runningCount + b.waitingCount - (a.runningCount + a.waitingCount);
    if (runDiff !== 0) return runDiff;
    const costA = Number(a.usage.today?.costUsd || 0);
    const costB = Number(b.usage.today?.costUsd || 0);
    if (costB !== costA) return costB - costA;
    return (b.lastActiveMs || 0) - (a.lastActiveMs || 0);
  });

  // 如果开启自动路由且折甲楔代理在线，静默同步一次项目策略与最新会话绑定
  if (
    cfg.autoRoute &&
    agarmorProxy?.alive &&
    (Object.keys(cfg.projectPolicies).length > 0 || Object.keys(cfg.sessionOverrides).length > 0)
  ) {
    const sessionProjects = buildSessionBindingsFromConversations(conversations);
    const needSync =
      Object.keys(agarmorProxy.projectPolicies || {}).length !== Object.keys(cfg.projectPolicies).length ||
      Object.keys(sessionProjects).length > Number(agarmorProxy.sessionProjectsCount || 0);
    if (needSync) {
      void syncAgarmorRoutingPolicy(
        {
          autoRoute: cfg.autoRoute,
          projectPolicies: buildDivertProjectPoliciesMap(cfg.projectPolicies),
          sessionProjects,
          sessionOverrides: cfg.sessionOverrides,
        },
        { autoHeal: false }
      ).catch(() => {});
    }
  }

  return {
    ok: true,
    timestamp: new Date().toISOString(),
    config: cfg,
    currency: {
      code: String(settings.costCurrency || 'USD'),
      fxRates: baseTelemetry?.fxRates || null,
    },
    projects,
    conversations,
    sunder: {
      cliInstalled: Boolean(resolveAgarmorCliEntry()),
      proxy: agarmorProxy,
      layers,
    },
  };
}

export async function applyWorkbenchPolicyMutation(payload = {}) {
  const data = isPlainObject(payload) ? payload : {};
  const action = String(data.action || '').trim();
  const cfg = loadWorkbenchConfig();
  let syncPatch = { autoRoute: cfg.autoRoute };

  if (action === 'setProjectPolicy') {
    const pk = normalizeWorkbenchProjectKey(data.projectKey || data.workspacePath || data.projectId);
    if (!pk) return { ok: false, error: 'projectKey is required' };
    if (data.remove === true) {
      delete cfg.projectPolicies[pk];
      syncPatch.projectPolicy = { projectKey: pk, remove: true };
    } else {
      const prev = cfg.projectPolicies[pk] || {};
      const incoming = isPlainObject(data.policy) ? data.policy : data;
      const nextPol = normalizeProjectPolicy({
        ...prev,
        ...incoming,
        updatedAt: Date.now(),
      });
      const isPlainInherit =
        nextPol.armorMode === 'inherit' &&
        nextPol.frame === 'inherit' &&
        nextPol.probeGate !== false &&
        !nextPol.cleanOnBypass &&
        !nextPol.defaultModel &&
        !nextPol.defaultEffort;
      if (isPlainInherit) {
        delete cfg.projectPolicies[pk];
        syncPatch.projectPolicy = { projectKey: pk, remove: true };
      } else {
        cfg.projectPolicies[pk] = nextPol;
        if (cfg.hiddenProjects && cfg.hiddenProjects[pk]) {
          delete cfg.hiddenProjects[pk];
        }
        syncPatch.projectPolicy = {
          projectKey: pk,
          enabled: nextPol.armorMode === 'on' ? true : nextPol.armorMode === 'off' ? false : null,
          mode: nextPol.armorMode,
          frame: nextPol.frame,
          probeGate: nextPol.probeGate,
          cleanOnBypass: nextPol.cleanOnBypass,
          label: nextPol.label,
        };
      }
    }
    if (isPlainObject(data.sessionProjects)) {
      syncPatch.sessionProjects = data.sessionProjects;
    }
    saveWorkbenchConfig(cfg);
  } else if (action === 'setSessionOverride') {
    const cid = String(data.conversationId || data.cascadeId || '').trim().toLowerCase();
    if (!cid) return { ok: false, error: 'conversationId is required' };
    if (data.clear === true) {
      delete cfg.sessionOverrides[cid];
      syncPatch.sessionOverride = { conversationId: cid, clear: true };
      if (typeof data.cleanHistory === 'boolean') {
        syncPatch.conversationId = cid;
        syncPatch.cleanHistory = data.cleanHistory;
      }
    } else {
      const prev = data.replace === true ? {} : { ...(cfg.sessionOverrides[cid] || {}) };
      if (data.enabled === null) delete prev.enabled;
      else if (typeof data.enabled === 'boolean') prev.enabled = data.enabled;
      if (data.frame === 'inherit' || data.frame === null) delete prev.frame;
      else if (typeof data.frame === 'string') prev.frame = data.frame;
      if (data.probeGate === null) delete prev.probeGate;
      else if (typeof data.probeGate === 'boolean') prev.probeGate = data.probeGate;
      if (data.cleanHistory === null) delete prev.cleanHistory;
      else if (typeof data.cleanHistory === 'boolean') prev.cleanHistory = data.cleanHistory;
      prev.updatedAt = Date.now();

      const ov = normalizeSessionOverride(prev);
      if (ov) {
        cfg.sessionOverrides[cid] = ov;
        syncPatch.sessionOverride = {
          conversationId: cid,
          replace: true,
          ...ov,
        };
      } else {
        delete cfg.sessionOverrides[cid];
        syncPatch.sessionOverride = { conversationId: cid, clear: true };
      }
      if (typeof data.cleanHistory === 'boolean') {
        syncPatch.conversationId = cid;
        syncPatch.cleanHistory = data.cleanHistory;
      }
    }
    if (data.projectKey) {
      const pk = normalizeWorkbenchProjectKey(data.projectKey);
      if (pk) syncPatch.sessionProjects = { [cid]: pk };
    }
    saveWorkbenchConfig(cfg);
  } else if (action === 'bindSessions') {
    const map = {};
    if (isPlainObject(data.sessionProjects)) {
      for (const [cid, pk] of Object.entries(data.sessionProjects)) {
        const cleanCid = String(cid || '').trim().toLowerCase();
        const cleanPk = normalizeWorkbenchProjectKey(pk);
        if (cleanCid && cleanPk) map[cleanCid] = cleanPk;
      }
    }
    if (typeof data.conversationId === 'string' && data.projectKey) {
      const cleanCid = data.conversationId.trim().toLowerCase();
      const cleanPk = normalizeWorkbenchProjectKey(data.projectKey);
      if (cleanCid && cleanPk) map[cleanCid] = cleanPk;
    }
    if (Object.keys(map).length === 0) {
      return { ok: true, config: cfg, synced: false };
    }
    syncPatch = {
      autoRoute: cfg.autoRoute,
      projectPolicies: buildDivertProjectPoliciesMap(cfg.projectPolicies),
      sessionProjects: map,
    };
  } else if (action === 'setGlobalOptions') {
    if (typeof data.autoRoute === 'boolean') cfg.autoRoute = data.autoRoute;
    if (typeof data.autoHeal === 'boolean') cfg.autoHeal = data.autoHeal;
    if (typeof data.defaultUsageWindow === 'string') {
      cfg.defaultUsageWindow = normalizeUsageWindow(data.defaultUsageWindow);
    }
    saveWorkbenchConfig(cfg);
    syncPatch = {
      autoRoute: cfg.autoRoute,
      ...(typeof data.enabled === 'boolean' ? { enabled: data.enabled } : {}),
      projectPolicies: buildDivertProjectPoliciesMap(cfg.projectPolicies),
      sessionOverrides: cfg.sessionOverrides,
    };
  } else {
    return { ok: false, error: `Unknown workbench policy action: ${action}` };
  }

  const syncRes = await syncAgarmorRoutingPolicy(syncPatch, {
    autoHeal: cfg.autoHeal !== false,
  });
  clearTelemetryBuilderMemo(LOCAL_ENDPOINT_ID);
  return {
    ok: true,
    config: cfg,
    synced: Boolean(syncRes.ok),
    sunderProxy: syncRes.status,
    ...(syncRes.error ? { syncWarning: syncRes.error } : {}),
  };
}

export async function executeWorkbenchSunderAction(payload = {}) {
  const data = isPlainObject(payload) ? payload : {};
  const action = String(data.action || 'inspect').trim();
  const cfg = loadWorkbenchConfig();

  if (action === 'ensure') {
    const res = await triggerAgarmorEnsureNow();
    if (res.ok && cfg.autoRoute) {
      await syncAgarmorRoutingPolicy(
        {
          autoRoute: cfg.autoRoute,
          projectPolicies: buildDivertProjectPoliciesMap(cfg.projectPolicies),
          sessionOverrides: cfg.sessionOverrides,
        },
        { autoHeal: false }
      ).catch(() => {});
    }
    const layers = await inspectAgarmorLayers({ force: true, proxyStatus: res.status });
    clearTelemetryBuilderMemo(LOCAL_ENDPOINT_ID);
    return { ok: Boolean(res.ok), triggered: res.triggered, proxy: res.status, layers };
  }

  if (action === 'toggleGlobal') {
    const enabled = typeof data.enabled === 'boolean' ? data.enabled : undefined;
    const res = await syncAgarmorRoutingPolicy(
      {
        ...(enabled !== undefined ? { enabled } : {}),
        autoRoute: cfg.autoRoute,
      },
      { autoHeal: cfg.autoHeal !== false }
    );
    clearTelemetryBuilderMemo(LOCAL_ENDPOINT_ID);
    return { ok: Boolean(res.ok), proxy: res.status, error: res.error };
  }

  if (action === 'syncAll') {
    const res = await syncAgarmorRoutingPolicy(
      {
        autoRoute: cfg.autoRoute,
        replaceProjectPolicies: true,
        projectPolicies: buildDivertProjectPoliciesMap(cfg.projectPolicies),
        sessionOverrides: cfg.sessionOverrides,
        ...(isPlainObject(data.sessionProjects) ? { sessionProjects: data.sessionProjects } : {}),
      },
      { autoHeal: cfg.autoHeal !== false }
    );
    return { ok: Boolean(res.ok), proxy: res.status, error: res.error };
  }

  // default: inspect
  const proxy = await getAgarmorProxyStatus({ force: true });
  const layers = await inspectAgarmorLayers({ force: data.force === true, proxyStatus: proxy });
  return {
    ok: true,
    cliInstalled: Boolean(resolveAgarmorCliEntry()),
    proxy,
    layers,
  };
}

export async function executeWorkbenchDeleteAction(
  payload = {},
  {
    callLsRpcFn = callLsRpc,
    syncAgarmorFn = syncAgarmorRoutingPolicy,
    clearMemoFn = clearTelemetryBuilderMemo,
    endpoint = null,
  } = {}
) {
  const data = isPlainObject(payload) ? payload : {};
  const kind = String(data.kind || '').trim().toLowerCase();
  const hostDeleted = data.hostDeleted === true;
  const cfg = loadWorkbenchConfig();
  const now = Date.now();

  if (kind === 'conversation') {
    const rawCid = String(data.cascadeId || data.conversationId || '').trim();
    const cid = rawCid.toLowerCase();
    if (!cid) {
      return { ok: false, error: 'cascadeId is required' };
    }
    let rpcDeleted = false;
    let rpcError = '';
    if (!hostDeleted) {
      try {
        if (data.isRunning === true || data.isWaiting === true) {
          await callLsRpcFn('CancelCascadeInvocation', { cascadeId: rawCid }, 4000, endpoint).catch(
            () => {}
          );
        }
        await callLsRpcFn('DeleteCascadeTrajectory', { cascadeId: rawCid }, 6000, endpoint);
        rpcDeleted = true;
      } catch (err) {
        rpcError = err instanceof Error ? err.message : String(err || 'DeleteCascadeTrajectory failed');
      }
      if (!rpcDeleted) {
        return { ok: false, kind: 'conversation', cascadeId: rawCid, error: rpcError };
      }
    }

    if (cfg.sessionOverrides && cfg.sessionOverrides[cid]) {
      delete cfg.sessionOverrides[cid];
    }
    cfg.deletedConversations = { ...(cfg.deletedConversations || {}), [cid]: now };
    saveWorkbenchConfig(cfg);

    const syncRes = await syncAgarmorFn(
      {
        autoRoute: cfg.autoRoute,
        sessionOverride: { conversationId: cid, clear: true },
      },
      { autoHeal: false }
    ).catch(() => ({ ok: false }));
    clearMemoFn(LOCAL_ENDPOINT_ID);
    return {
      ok: true,
      kind: 'conversation',
      cascadeId: rawCid,
      deletedVia: hostDeleted ? 'host' : 'ls_rpc',
      synced: Boolean(syncRes?.ok),
      config: cfg,
    };
  }

  if (kind === 'project') {
    const pk = normalizeWorkbenchProjectKey(data.projectKey || data.workspacePath || data.projectId);
    const hostProjectId = String(data.hostProjectId || '').trim();
    if (!pk && !hostProjectId) {
      return { ok: false, error: 'projectKey or hostProjectId is required' };
    }
    let rpcDeleted = false;
    let rpcError = '';
    if (!hostDeleted && hostProjectId) {
      try {
        await callLsRpcFn('DeleteProject', { id: hostProjectId }, 6000, endpoint);
        rpcDeleted = true;
      } catch (err) {
        rpcError = err instanceof Error ? err.message : String(err || 'DeleteProject failed');
      }
      if (!rpcDeleted) {
        return {
          ok: false,
          kind: 'project',
          projectKey: pk,
          hostProjectId,
          error: rpcError,
        };
      }
    }

    const effectiveKeys = new Set();
    if (pk) effectiveKeys.add(pk);
    if (hostProjectId) effectiveKeys.add(`project:${hostProjectId.toLowerCase()}`);

    const syncPatches = [];
    for (const key of effectiveKeys) {
      if (cfg.projectPolicies && cfg.projectPolicies[key]) {
        delete cfg.projectPolicies[key];
      }
      cfg.hiddenProjects = { ...(cfg.hiddenProjects || {}), [key]: now };
      syncPatches.push(key);
    }

    const removedConvIds = Array.isArray(data.conversationIds)
      ? data.conversationIds
          .map((x) => String(x || '').trim().toLowerCase())
          .filter(Boolean)
          .slice(0, 200)
      : [];
    for (const cid of removedConvIds) {
      if (cfg.sessionOverrides && cfg.sessionOverrides[cid]) {
        delete cfg.sessionOverrides[cid];
      }
      cfg.deletedConversations = { ...(cfg.deletedConversations || {}), [cid]: now };
    }

    saveWorkbenchConfig(cfg);

    const syncRes = await syncAgarmorFn(
      {
        autoRoute: cfg.autoRoute,
        replaceProjectPolicies: true,
        projectPolicies: buildDivertProjectPoliciesMap(cfg.projectPolicies),
        sessionOverrides: cfg.sessionOverrides,
      },
      { autoHeal: false }
    ).catch(() => ({ ok: false }));
    clearMemoFn(LOCAL_ENDPOINT_ID);
    return {
      ok: true,
      kind: 'project',
      projectKey: pk,
      hostProjectId,
      removedPolicyKeys: syncPatches,
      removedConversations: removedConvIds.length,
      deletedVia: hostDeleted ? 'host' : hostProjectId ? 'ls_rpc' : 'workbench_cleanup',
      synced: Boolean(syncRes?.ok),
      config: cfg,
    };
  }

  return { ok: false, error: `Unknown delete kind: ${kind || '(empty)'}` };
}
