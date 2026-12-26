/**
 * @fileoverview 折甲楔 · SunderWedge（agarmor divert）本地回环代理健康探测与节流缓存模块。
 *
 * 直接通过 127.0.0.1 无代理回环请求探测 `/__agarmor_health`（兼容回退 `/__agarmor_alive`），
 * 提取端口、工作模式、出口链路、整形/请求计数、运行时长与探活延迟，供顶栏居中 HUD 实时展示。
 */

import { execFile, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const DEFAULT_AGARMOR_DIVERT_PORT = 50100;
const AGARMOR_PROBE_TTL_MS = 2500;
const AGARMOR_PROBE_TIMEOUT_MS = 650;
const AGARMOR_AUTO_HEAL_COOLDOWN_MS = 20000;

let cachedStatus = null;
let cachedAtMs = 0;
let inFlightProbe = null;
let lastAutoHealAtMs = 0;
let cachedLayerReport = null;
let cachedLayerReportAtMs = 0;
let inFlightLayerInspect = null;
const AGARMOR_LAYERS_TTL_MS = 60000;

function buildAgarmorCliEnv(baseEnv = process.env) {
  return {
    ...baseEnv,
    ELECTRON_RUN_AS_NODE: '1',
    ELECTRON_NO_ASAR: '1',
  };
}

export function resolveAgarmorCliEntry({
  env = process.env,
  existsFn = existsSync,
  readFileFn = readFileSync,
} = {}) {
  const directCli = env?.AGARMOR_CLI_PATH ? String(env.AGARMOR_CLI_PATH).trim() : '';
  if (directCli && existsFn(directCli)) return directCli;

  const rootEnv = env?.AGARMOR_ROOT ? String(env.AGARMOR_ROOT).trim() : '';
  if (rootEnv) {
    const fromRoot = join(rootEnv, 'bin', 'agarmor.mjs');
    if (existsFn(fromRoot)) return fromRoot;
  }

  const home = homedir();
  if (home) {
    const hooksJsonPath = join(home, '.gemini', 'config', 'hooks.json');
    try {
      if (existsFn(hooksJsonPath)) {
        const parsed = JSON.parse(readFileFn(hooksJsonPath, 'utf8'));
        const stack = [parsed];
        while (stack.length) {
          const cur = stack.pop();
          if (typeof cur === 'string') {
            const m = cur.match(
              /([A-Za-z]:[\\/][^"'\r\n]+?[\\/]state[\\/]hooks[\\/][^"'\r\n]+?\.cjs|\/[^"'\r\n]+?\/state\/hooks\/[^"'\r\n]+?\.cjs)/i
            );
            if (m && m[1]) {
              const kitRoot = resolve(dirname(m[1].trim()), '..', '..');
              const candidate = join(kitRoot, 'bin', 'agarmor.mjs');
              if (existsFn(candidate)) return candidate;
            }
          } else if (Array.isArray(cur)) {
            for (const item of cur) stack.push(item);
          } else if (cur && typeof cur === 'object') {
            for (const val of Object.values(cur)) stack.push(val);
          }
        }
      }
    } catch {
      // 忽略 hooks.json 解析失败
    }
  }
  return '';
}

function triggerAgarmorAutoEnsure({ force = false, env = process.env } = {}) {
  if (env?.AGARMOR_DISABLE_AUTO_HEAL === '1') return false;
  const now = Date.now();
  if (!force && now - lastAutoHealAtMs < AGARMOR_AUTO_HEAL_COOLDOWN_MS) return false;
  const cliEntry = resolveAgarmorCliEntry({ env });
  if (!cliEntry) return false;

  lastAutoHealAtMs = now;
  try {
    const kitRoot = resolve(dirname(cliEntry), '..');
    const child = spawn(process.execPath, [cliEntry, 'divert', 'ensure'], {
      detached: true,
      stdio: 'ignore',
      cwd: kitRoot,
      env: buildAgarmorCliEnv(env),
      windowsHide: true,
    });
    child.unref?.();
    return true;
  } catch {
    return false;
  }
}

function parseValidPort(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : 0;
}

export function resolveAgarmorDivertPort({
  env = process.env,
  existsFn = existsSync,
  readFileFn = readFileSync,
} = {}) {
  const envPort = parseValidPort(env?.AGARMOR_DIVERT_PORT);
  if (envPort) return envPort;

  const home = homedir();
  const candidates = [
    env?.AGARMOR_CONFIG_PATH ? String(env.AGARMOR_CONFIG_PATH).trim() : '',
    home ? join(home, '.gemini', 'agarmor.config.json') : '',
  ].filter(Boolean);

  for (const cfgPath of candidates) {
    try {
      if (!existsFn(cfgPath)) continue;
      const raw = JSON.parse(readFileFn(cfgPath, 'utf8'));
      const cfgPort = parseValidPort(raw?.divert?.port);
      if (cfgPort) return cfgPort;
    } catch {
      // 忽略单个配置文件解析失败，继续回退默认端口
    }
  }
  return DEFAULT_AGARMOR_DIVERT_PORT;
}

function loopbackHttpGet(port, path, timeoutMs = AGARMOR_PROBE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const req = httpRequest(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method: 'GET',
        agent: false,
        timeout: timeoutMs,
        headers: {
          Accept: 'application/json, text/plain;q=0.9',
          Connection: 'close',
        },
      },
      (res) => {
        const chunks = [];
        let totalBytes = 0;
        res.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes <= 128 * 1024) chunks.push(chunk);
        });
        res.on('end', () => {
          const bodyText = Buffer.concat(chunks).toString('utf8');
          finish({
            ok: Number(res.statusCode || 0) >= 200 && Number(res.statusCode || 0) < 300,
            status: Number(res.statusCode || 0),
            bodyText,
            latencyMs: Math.max(0, Date.now() - startedAt),
            error: null,
          });
        });
        res.on('error', (err) => {
          finish({
            ok: false,
            status: 0,
            bodyText: '',
            latencyMs: null,
            error: err?.code || err?.message || 'read_error',
          });
        });
      }
    );

    const timer = setTimeout(() => {
      try {
        req.destroy(new Error('ETIMEDOUT'));
      } catch {}
      finish({
        ok: false,
        status: 0,
        bodyText: '',
        latencyMs: null,
        error: 'ETIMEDOUT',
      });
    }, timeoutMs);
    timer.unref?.();

    req.on('timeout', () => {
      try {
        req.destroy(new Error('ETIMEDOUT'));
      } catch {}
      finish({
        ok: false,
        status: 0,
        bodyText: '',
        latencyMs: null,
        error: 'ETIMEDOUT',
      });
    });

    req.on('error', (err) => {
      finish({
        ok: false,
        status: 0,
        bodyText: '',
        latencyMs: null,
        error: err?.code || err?.message || 'ECONNREFUSED',
      });
    });

    req.end();
  });
}

function loopbackHttpPostJson(port, path, payload = {}, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const rawBody = Buffer.from(JSON.stringify(payload ?? {}), 'utf8');
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const req = httpRequest(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method: 'POST',
        agent: false,
        timeout: timeoutMs,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': rawBody.length,
          Connection: 'close',
        },
      },
      (res) => {
        const chunks = [];
        let totalBytes = 0;
        res.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes <= 128 * 1024) chunks.push(chunk);
        });
        res.on('end', () => {
          const bodyText = Buffer.concat(chunks).toString('utf8');
          finish({
            ok: Number(res.statusCode || 0) >= 200 && Number(res.statusCode || 0) < 300,
            status: Number(res.statusCode || 0),
            bodyText,
            latencyMs: Math.max(0, Date.now() - startedAt),
            error: null,
          });
        });
        res.on('error', (err) => {
          finish({
            ok: false,
            status: 0,
            bodyText: '',
            latencyMs: null,
            error: err?.code || err?.message || 'read_error',
          });
        });
      }
    );

    const timer = setTimeout(() => {
      try {
        req.destroy(new Error('ETIMEDOUT'));
      } catch {}
      finish({
        ok: false,
        status: 0,
        bodyText: '',
        latencyMs: null,
        error: 'ETIMEDOUT',
      });
    }, timeoutMs);
    timer.unref?.();

    req.on('timeout', () => {
      try {
        req.destroy(new Error('ETIMEDOUT'));
      } catch {}
      finish({
        ok: false,
        status: 0,
        bodyText: '',
        latencyMs: null,
        error: 'ETIMEDOUT',
      });
    });

    req.on('error', (err) => {
      finish({
        ok: false,
        status: 0,
        bodyText: '',
        latencyMs: null,
        error: err?.code || err?.message || 'ECONNREFUSED',
      });
    });

    req.end(rawBody);
  });
}

export async function probeAgarmorDivertOnce({
  port = 0,
  timeoutMs = AGARMOR_PROBE_TIMEOUT_MS,
  httpGetFn = loopbackHttpGet,
} = {}) {
  const targetPort = parseValidPort(port) || resolveAgarmorDivertPort();
  const checkedAtMs = Date.now();
  const healthRes = await httpGetFn(targetPort, '/__agarmor_health', timeoutMs);

  if (healthRes.ok) {
    let parsed = null;
    try {
      parsed = JSON.parse(healthRes.bodyText);
    } catch {
      parsed = null;
    }
    if (parsed && typeof parsed === 'object' && parsed.ok !== false) {
      const mode = typeof parsed.mode === 'string' && parsed.mode ? parsed.mode : 'inject';
      const enabled = parsed.enabled !== false && mode !== 'passthrough';
      const configuredMode =
        typeof parsed.configuredMode === 'string' && parsed.configuredMode
          ? parsed.configuredMode
          : mode;
      const cleanSessions = Array.isArray(parsed.cleanSessions)
        ? parsed.cleanSessions
            .map((x) => String(x || '').trim().toLowerCase())
            .filter(Boolean)
        : [];
      const projectPolicies =
        parsed.projectPolicies && typeof parsed.projectPolicies === 'object' && !Array.isArray(parsed.projectPolicies)
          ? parsed.projectPolicies
          : {};
      const sessionOverrides =
        parsed.sessionOverrides && typeof parsed.sessionOverrides === 'object' && !Array.isArray(parsed.sessionOverrides)
          ? parsed.sessionOverrides
          : {};
      return {
        alive: true,
        enabled,
        autoRoute: parsed.autoRoute !== false,
        cleanSessions,
        projectPolicies,
        sessionOverrides,
        sessionProjectsCount: Number.isFinite(Number(parsed.sessionProjectsCount))
          ? Math.max(0, Number(parsed.sessionProjectsCount))
          : 0,
        port: targetPort,
        mode,
        configuredMode,
        egress: typeof parsed.egress === 'string' ? parsed.egress : '',
        frame: typeof parsed.frame === 'string' ? parsed.frame : '',
        probeGate: parsed.probeGate !== false,
        fastToolTurns: parsed.fastToolTurns !== false,
        uptimeSec: Number.isFinite(Number(parsed.uptimeSec)) ? Math.max(0, Number(parsed.uptimeSec)) : null,
        requests: Number.isFinite(Number(parsed.requests)) ? Math.max(0, Number(parsed.requests)) : 0,
        shaped: Number.isFinite(Number(parsed.shaped)) ? Math.max(0, Number(parsed.shaped)) : 0,
        bypassed: Number.isFinite(Number(parsed.bypassed)) ? Math.max(0, Number(parsed.bypassed)) : 0,
        routedByProject: Number.isFinite(Number(parsed.routedByProject)) ? Math.max(0, Number(parsed.routedByProject)) : 0,
        routedBySession: Number.isFinite(Number(parsed.routedBySession)) ? Math.max(0, Number(parsed.routedBySession)) : 0,
        auxBypassed: Number.isFinite(Number(parsed.auxBypassed)) ? Math.max(0, Number(parsed.auxBypassed)) : 0,
        sysCacheHits: Number.isFinite(Number(parsed.sysCacheHits)) ? Math.max(0, Number(parsed.sysCacheHits)) : 0,
        probeRetries: Number.isFinite(Number(parsed.probeRetries)) ? Math.max(0, Number(parsed.probeRetries)) : 0,
        staleRetries: Number.isFinite(Number(parsed.staleRetries)) ? Math.max(0, Number(parsed.staleRetries)) : 0,
        probeExtensions: Number.isFinite(Number(parsed.probeExtensions)) ? Math.max(0, Number(parsed.probeExtensions)) : 0,
        perf: parsed.perf && typeof parsed.perf === 'object' ? parsed.perf : null,
        recentTurns: Array.isArray(parsed.recentTurns) ? parsed.recentTurns : [],
        latencyMs: healthRes.latencyMs,
        checkedAtMs,
        error: null,
      };
    }
  }

  // 若连接本身已被拒绝或超时，无需再二次请求 /__agarmor_alive
  if (healthRes.error) {
    return {
      alive: false,
      enabled: false,
      cleanSessions: [],
      port: targetPort,
      mode: null,
      configuredMode: null,
      egress: '',
      frame: '',
      probeGate: false,
      fastToolTurns: false,
      uptimeSec: null,
      requests: 0,
      shaped: 0,
      bypassed: 0,
      sysCacheHits: 0,
      probeRetries: 0,
      latencyMs: null,
      checkedAtMs,
      error: String(healthRes.error),
    };
  }

  const aliveRes = await httpGetFn(targetPort, '/__agarmor_alive', timeoutMs);
  if (aliveRes.ok && String(aliveRes.bodyText || '').trim().toLowerCase().startsWith('ok')) {
    return {
      alive: true,
      enabled: true,
      cleanSessions: [],
      port: targetPort,
      mode: 'inject',
      configuredMode: 'inject',
      egress: '',
      frame: '',
      probeGate: true,
      fastToolTurns: true,
      uptimeSec: null,
      requests: 0,
      shaped: 0,
      bypassed: 0,
      sysCacheHits: 0,
      probeRetries: 0,
      latencyMs: aliveRes.latencyMs,
      checkedAtMs,
      error: null,
    };
  }

  return {
    alive: false,
    enabled: false,
    cleanSessions: [],
    port: targetPort,
    mode: null,
    configuredMode: null,
    egress: '',
    frame: '',
    probeGate: false,
    fastToolTurns: false,
    uptimeSec: null,
    requests: 0,
    shaped: 0,
    bypassed: 0,
    sysCacheHits: 0,
    probeRetries: 0,
    latencyMs: null,
    checkedAtMs,
    error: aliveRes.error || (aliveRes.status ? `HTTP_${aliveRes.status}` : 'offline'),
  };
}

export async function getAgarmorProxyStatus({
  force = false,
  port = 0,
  timeoutMs = AGARMOR_PROBE_TIMEOUT_MS,
} = {}) {
  const now = Date.now();
  if (!force && cachedStatus && now - cachedAtMs < AGARMOR_PROBE_TTL_MS) {
    return cachedStatus;
  }
  if (inFlightProbe) {
    return inFlightProbe;
  }
  inFlightProbe = probeAgarmorDivertOnce({ port, timeoutMs })
    .then((res) => {
      if (!res.alive) {
        triggerAgarmorAutoEnsure();
      }
      cachedStatus = res;
      cachedAtMs = Date.now();
      return res;
    })
    .finally(() => {
      inFlightProbe = null;
    });
  return inFlightProbe;
}

export function getCachedAgarmorProxyStatus() {
  return cachedStatus;
}

export function clearAgarmorProxyStatusMemo() {
  cachedStatus = null;
  cachedAtMs = 0;
  inFlightProbe = null;
}

export async function setAgarmorProxyEnabled({
  enabled,
  cleanHistory,
  conversationId,
  port = 0,
  timeoutMs = 1500,
  httpPostFn = loopbackHttpPostJson,
  httpGetFn = loopbackHttpGet,
} = {}) {
  const targetPort = parseValidPort(port) || resolveAgarmorDivertPort();
  const body = {};
  if (typeof enabled === 'boolean') body.enabled = enabled;
  if (typeof cleanHistory === 'boolean') body.cleanHistory = cleanHistory;
  if (typeof conversationId === 'string' && conversationId.trim()) {
    body.conversationId = conversationId.trim().toLowerCase();
  }
  let toggleRes = await httpPostFn(
    targetPort,
    '/__agarmor_toggle',
    body,
    timeoutMs
  );
  // 若代理进程离线且处于默认回环链路，主动触发 divert ensure 自愈并轮询等待上线后补发一次切换请求
  if (
    !toggleRes.ok &&
    httpPostFn === loopbackHttpPostJson &&
    httpGetFn === loopbackHttpGet &&
    triggerAgarmorAutoEnsure({ force: true })
  ) {
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 450));
      const check = await probeAgarmorDivertOnce({ port: targetPort, timeoutMs: 500, httpGetFn });
      if (check.alive) {
        toggleRes = await httpPostFn(targetPort, '/__agarmor_toggle', body, timeoutMs);
        break;
      }
    }
  }
  clearAgarmorProxyStatusMemo();
  const freshStatus = await probeAgarmorDivertOnce({
    port: targetPort,
    timeoutMs,
    httpGetFn,
  });
  cachedStatus = freshStatus;
  cachedAtMs = Date.now();
  return {
    ok: Boolean(toggleRes.ok),
    status: freshStatus,
    error: toggleRes.ok
      ? null
      : toggleRes.error || (toggleRes.status ? `HTTP_${toggleRes.status}` : 'offline'),
  };
}

export async function syncAgarmorRoutingPolicy(
  patch = {},
  {
    port = 0,
    timeoutMs = 1800,
    autoHeal = true,
    httpPostFn = loopbackHttpPostJson,
    httpGetFn = loopbackHttpGet,
  } = {}
) {
  const targetPort = parseValidPort(port) || resolveAgarmorDivertPort();
  const body = patch && typeof patch === 'object' ? { ...patch } : {};
  let res = await httpPostFn(targetPort, '/__agarmor_toggle', body, timeoutMs);
  if (
    !res.ok &&
    autoHeal &&
    httpPostFn === loopbackHttpPostJson &&
    httpGetFn === loopbackHttpGet &&
    triggerAgarmorAutoEnsure({ force: true })
  ) {
    for (let i = 0; i < 6; i += 1) {
      await new Promise((r) => setTimeout(r, 450));
      const check = await probeAgarmorDivertOnce({ port: targetPort, timeoutMs: 500, httpGetFn });
      if (check.alive) {
        res = await httpPostFn(targetPort, '/__agarmor_toggle', body, timeoutMs);
        break;
      }
    }
  }
  clearAgarmorProxyStatusMemo();
  const freshStatus = await probeAgarmorDivertOnce({ port: targetPort, timeoutMs, httpGetFn });
  cachedStatus = freshStatus;
  cachedAtMs = Date.now();
  return {
    ok: Boolean(res.ok),
    status: freshStatus,
    error: res.ok ? null : res.error || (res.status ? `HTTP_${res.status}` : 'offline'),
  };
}

export async function triggerAgarmorEnsureNow({ port = 0, timeoutMs = 4500 } = {}) {
  const targetPort = parseValidPort(port) || resolveAgarmorDivertPort();
  const triggered = triggerAgarmorAutoEnsure({ force: true });
  const deadline = Date.now() + Math.max(1200, Number(timeoutMs) || 4500);
  let fresh = await probeAgarmorDivertOnce({ port: targetPort, timeoutMs: 650 });
  while (!fresh.alive && triggered && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 420));
    fresh = await probeAgarmorDivertOnce({ port: targetPort, timeoutMs: 650 });
  }
  clearAgarmorProxyStatusMemo();
  cachedStatus = fresh;
  cachedAtMs = Date.now();
  cachedLayerReport = null;
  cachedLayerReportAtMs = 0;
  return {
    ok: Boolean(fresh.alive),
    triggered,
    status: fresh,
  };
}

function summarizeAgarmorStatusJson(parsed, proxyStatus) {
  const layersObj = parsed?.layers && typeof parsed.layers === 'object' ? parsed.layers : {};
  const baseline = layersObj.baseline || {};
  const rules = layersObj.rules || {};
  const hooks = layersObj.hooks || {};
  const ide = layersObj.ide || {};
  const binary = layersObj.binary || {};
  const update = layersObj.update || {};
  const hostVersion = String(parsed?.host?.version || parsed?.profile?.version || '');
  const rulesBytes = Number(rules.bytes || 0);
  const rulesKb = rulesBytes > 0 ? `${(rulesBytes / 1024).toFixed(1)} KB` : '未部署';
  const proxyOnline = Boolean(proxyStatus?.alive);
  const proxyPort = Number(proxyStatus?.port || DEFAULT_AGARMOR_DIVERT_PORT);
  const layers = [
    {
      code: 'L0',
      name: '基线策略',
      ok: Number(baseline.pending || 0) === 0,
      detail: Number(baseline.pending || 0) === 0 ? 'config.json 已对齐' : `待同步 ${baseline.pending} 项`,
    },
    {
      code: 'L1',
      name: '规则层',
      ok: Number(rules.pending || 0) === 0 && rulesBytes > 0,
      detail: rulesBytes > 0 ? `AGENTS.md (${rulesKb})` : '未检测到规则文件',
    },
    {
      code: 'L2',
      name: '生命周期钩子',
      ok: Boolean(hooks.exists) && !hooks.bom && Number(hooks.drift || 0) === 0 && Number(hooks.dead || 0) === 0,
      detail: `${Number(hooks.ours || 0)}/5 Hooks · 漂移 ${Number(hooks.drift || 0)} · 异常 ${Number(hooks.dead || 0)}`,
    },
    {
      code: 'L3',
      name: `打包与 :${proxyPort} 代理`,
      ok: Boolean(ide.local) && proxyOnline,
      detail: proxyOnline
        ? `divert 在线 (${proxyStatus?.latencyMs ?? '-'}ms) · asar 已改道`
        : ide.local
          ? 'asar 已改道但本地代理离线'
          : '宿主端点未改道至本地代理',
    },
    {
      code: 'L4',
      name: '内存分流管线',
      ok: proxyOnline,
      detail: proxyOnline
        ? `已整形 ${Number(proxyStatus?.shaped || 0)} / 直通 ${Number(proxyStatus?.bypassed || 0)}`
        : '等待本地代理上线',
    },
    {
      code: 'L5',
      name: '二进制画像',
      ok: Boolean(binary.armored) && Number(binary.residual || 0) === 0,
      detail: binary.total
        ? `${hostVersion || 'host'} · 锚点 ${Number(binary.achievable || 0)}/${Number(binary.total || 0)}`
        : String(binary.shape || '未检测'),
    },
    {
      code: 'UP',
      name: '更新策略',
      ok: Number(update.pending || 0) === 0,
      detail: update.mode === 'manual' ? 'manual（拒自动更新）' : String(update.mode || '默认'),
    },
  ];
  return {
    available: true,
    hostVersion,
    checkedAtMs: Date.now(),
    layers,
    reds: Array.isArray(parsed?.reds) ? parsed.reds.filter((r) => r?.code !== 'appRunning') : [],
  };
}

export async function inspectAgarmorLayers({ force = false, proxyStatus = null } = {}) {
  const now = Date.now();
  if (!force && cachedLayerReport && now - cachedLayerReportAtMs < AGARMOR_LAYERS_TTL_MS) {
    return cachedLayerReport;
  }
  if (inFlightLayerInspect) return inFlightLayerInspect;
  const cliEntry = resolveAgarmorCliEntry();
  if (!cliEntry) {
    return {
      available: false,
      hostVersion: '',
      checkedAtMs: now,
      layers: [],
      reds: [],
      error: 'cli_not_found',
    };
  }
  const kitRoot = resolve(dirname(cliEntry), '..');
  inFlightLayerInspect = new Promise((resolveDone) => {
    execFile(
      process.execPath,
      [cliEntry, 'status', '--json'],
      {
        cwd: kitRoot,
        env: buildAgarmorCliEnv(process.env),
        timeout: 25000,
        maxBuffer: 512 * 1024,
        windowsHide: true,
      },
      async (err, stdout) => {
        const raw = String(stdout || '').trim();
        let parsed = null;
        if (raw) {
          const jsonStart = raw.indexOf('{');
          if (jsonStart >= 0) {
            try {
              parsed = JSON.parse(raw.slice(jsonStart));
            } catch {
              parsed = null;
            }
          }
        }
        const liveProxy = proxyStatus || (await getAgarmorProxyStatus({ force: false }).catch(() => null));
        if (parsed && typeof parsed === 'object') {
          const summary = summarizeAgarmorStatusJson(parsed, liveProxy);
          cachedLayerReport = summary;
          cachedLayerReportAtMs = Date.now();
          resolveDone(summary);
          return;
        }
        resolveDone({
          available: false,
          hostVersion: '',
          checkedAtMs: Date.now(),
          layers: [],
          reds: [],
          error: err?.message || 'status_parse_failed',
        });
      }
    );
  }).finally(() => {
    inFlightLayerInspect = null;
  });
  return inFlightLayerInspect;
}
