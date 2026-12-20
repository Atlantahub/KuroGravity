/**
 * @fileoverview 折甲楔 · SunderWedge（agarmor divert）本地回环代理健康探测与节流缓存模块。
 *
 * 直接通过 127.0.0.1 无代理回环请求探测 `/__agarmor_health`（兼容回退 `/__agarmor_alive`），
 * 提取端口、工作模式、出口链路、整形/请求计数、运行时长与探活延迟，供顶栏居中 HUD 实时展示。
 */

import { spawn } from 'node:child_process';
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
          if (totalBytes <= 32 * 1024) chunks.push(chunk);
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
          if (totalBytes <= 32 * 1024) chunks.push(chunk);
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
      return {
        alive: true,
        enabled,
        cleanSessions,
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
        sysCacheHits: Number.isFinite(Number(parsed.sysCacheHits)) ? Math.max(0, Number(parsed.sysCacheHits)) : 0,
        probeRetries: Number.isFinite(Number(parsed.probeRetries)) ? Math.max(0, Number(parsed.probeRetries)) : 0,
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
