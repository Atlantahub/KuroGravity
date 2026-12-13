/**
 * @fileoverview Hot-reloadable backend Worker runtime (`sidecar-worker.mjs`) for `main.mjs`.
 *
 * Isolates all ESM backend modules (`api-actions.mjs`, `telemetry-builder.mjs`, `window-bridge.mjs`,
 * `pricing-catalog.mjs`, etc.) inside a dedicated V8 Worker isolate so plugin updates (in-app Git/ZIP
 * or external file overwrite while Antigravity is open) can tear down and respawn a fresh Worker
 * without ever exiting the parent `SidecarApp` process or losing its host-assigned HTTP port.
 */

import { parentPort, workerData } from 'node:worker_threads';
import {
  bootBundleVersion,
  bootWindowBridgeRuntime,
  dispatchBridgeApiRequest,
  setStandalonePortListener,
} from './api-actions.mjs';
import { computeRuntimeCodeVersion, loadSettings, normalizeStandalonePort } from './config.mjs';
import {
  SIDECAR_HOST_HEARTBEAT_MS,
  isPidAlive,
  readSidecarHostLease,
  removeSidecarHostLeaseIfOwned,
  writeSidecarHostLease,
} from './host-lock.mjs';
import { flushAccountQuotaHistoryNow } from './account-quota-history.mjs';
import { flushAllEndpointCachesNow } from './endpoint-registry.mjs';

let shuttingDown = false;
let reloadRequested = false;
const workerStartedAtMs = Number(workerData?.mainStartedAtMs || 0) || Date.now();
let standaloneController = null;
let activeStandalonePort = 0;
let reconcileChain = Promise.resolve();

function isSupersededByNewerSidecar() {
  const curLease = readSidecarHostLease();
  if (!curLease) return false;
  const leasePid = Number(curLease.pid || 0);
  const leaseStarted = Number(curLease.startedAtMs || 0);
  return (
    Number.isInteger(leasePid) &&
    leasePid > 0 &&
    leasePid !== process.pid &&
    leaseStarted > workerStartedAtMs &&
    isPidAlive(leasePid)
  );
}

if (!isSupersededByNewerSidecar()) {
  writeSidecarHostLease({ startedAtMs: workerStartedAtMs, role: 'sidecar' });
}
const hostLeaseHeartbeatTimer = setInterval(() => {
  if (shuttingDown || isSupersededByNewerSidecar()) return;
  writeSidecarHostLease({ startedAtMs: workerStartedAtMs, role: 'sidecar' });
}, SIDECAR_HOST_HEARTBEAT_MS);
hostLeaseHeartbeatTimer.unref?.();

function requestWorkerReload() {
  if (shuttingDown || reloadRequested) return;
  reloadRequested = true;
  try {
    parentPort?.postMessage({ type: 'reload_request' });
  } catch {
    // Ignore postMessage errors if parent is already closing
  }
}

const rawEnvStandalonePort = String(process.env.USAGE_MONITOR_STANDALONE_PORT || '').trim();
const envPinnedStandalonePort = rawEnvStandalonePort
  ? normalizeStandalonePort(rawEnvStandalonePort)
  : null;

function resolveDesiredStandalonePort(settingsOverride = null) {
  if (envPinnedStandalonePort !== null) {
    return envPinnedStandalonePort;
  }
  const settings = settingsOverride || loadSettings();
  return normalizeStandalonePort(settings?.standalonePort);
}

function scheduleStandaloneReconcile(targetPort) {
  reconcileChain = reconcileChain
    .then(async () => {
      if (shuttingDown) return;
      const nextPort = normalizeStandalonePort(targetPort);
      if (nextPort === activeStandalonePort && standaloneController) {
        return;
      }
      if (standaloneController) {
        const prev = standaloneController;
        standaloneController = null;
        activeStandalonePort = 0;
        await prev.stop().catch(() => {});
      }
      if (nextPort <= 0 || shuttingDown) {
        return;
      }
      try {
        const { createStandaloneWebServer, parseStandaloneCliArgs } = await import(
          './standalone-server.mjs'
        );
        if (shuttingDown) return;
        const envArgs = parseStandaloneCliArgs([], process.env, { defaultPort: 0 });
        const srv = createStandaloneWebServer({
          host: envArgs.host,
          port: nextPort,
          token: envArgs.token,
          onRestart: requestWorkerReload,
          skipStartupDiscovery: true,
        });
        const status = await srv.start();
        if (shuttingDown) {
          await srv.stop?.().catch(() => {});
          return;
        }
        standaloneController = srv;
        activeStandalonePort = nextPort;
        console.error(`[usage-monitor] Auto-hosted standalone Web UI at ${status.url}`);
      } catch (err) {
        if (err?.code === 'EADDRINUSE') {
          console.error(
            `[usage-monitor] Standalone port ${nextPort} already in use; keeping existing listener.`
          );
        } else {
          console.error(`[usage-monitor] Auto-hosted standalone server skipped: ${err.message}`);
        }
      }
    })
    .catch(() => {});
}

const bridgeController = bootWindowBridgeRuntime({
  allowDynamicLs: true,
  onRestart: requestWorkerReload,
  leaseRole: 'sidecar',
});

setStandalonePortListener((updatedPort) => {
  if (envPinnedStandalonePort === null) {
    scheduleStandaloneReconcile(updatedPort);
  }
});
scheduleStandaloneReconcile(resolveDesiredStandalonePort());

const driftWatchTimer = setInterval(() => {
  if (shuttingDown || reloadRequested) return;
  try {
    const diskVersion = String(computeRuntimeCodeVersion() || '');
    if (bootBundleVersion && diskVersion && diskVersion !== String(bootBundleVersion)) {
      requestWorkerReload();
    }
  } catch {
    // Ignore transient file stat errors while files are being overwritten
  }
}, 30_000);
driftWatchTimer.unref?.();

async function gracefulStop({ disposeWindows = false } = {}) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(driftWatchTimer);
  clearInterval(hostLeaseHeartbeatTimer);
  setStandalonePortListener(null);
  try {
    flushAccountQuotaHistoryNow();
    flushAllEndpointCachesNow();
  } catch {
    // Ignore cache flush errors
  }
  try {
    await Promise.allSettled([
      bridgeController?.stop?.({ disposeWindows }),
      standaloneController?.stop?.(),
    ]);
  } catch {
    // Ignore shutdown errors
  }
  if (disposeWindows) {
    removeSidecarHostLeaseIfOwned();
  }
}

parentPort?.on('message', async (msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'shutdown') {
    await gracefulStop({ disposeWindows: Boolean(msg.disposeWindows) });
    try {
      parentPort?.postMessage({ type: 'shutdown_ack', id: msg.id });
    } catch {
      // Ignore closed channel
    }
    return;
  }

  if (msg.type === 'api') {
    const reqId = msg.id;
    try {
      const out = await dispatchBridgeApiRequest(
        String(msg.pathname || ''),
        String(msg.method || 'GET'),
        msg.data,
        { onRestart: requestWorkerReload }
      );
      parentPort?.postMessage({
        type: 'api_result',
        id: reqId,
        ok: true,
        response: {
          status: out?.status || 200,
          contentType: out?.contentType || 'application/json',
          headers: out?.headers || { 'Cache-Control': 'no-store' },
          body: typeof out?.body === 'string' ? out.body : JSON.stringify(out?.body ?? {}),
        },
      });
    } catch (err) {
      parentPort?.postMessage({
        type: 'api_result',
        id: reqId,
        ok: false,
        error: err?.message || 'Worker API execution failed',
      });
    }
  }
});

parentPort?.postMessage({ type: 'ready', bundleVersion: bootBundleVersion });
