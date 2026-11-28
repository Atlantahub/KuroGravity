/**
 * @fileoverview 轻量级 Sidecar / Daemon 单实例宿主租约协调原语 (`host-lock.mjs`)。
 *
 * 仅依赖 Node 内置 `fs` / `os` / `path` 模块（零业务状态与大缓存加载），
 * 供 `main.mjs`、`sidecar-worker.mjs`、`mcp-entry.mjs` 与 `bridge-daemon.mjs` 在启动与运行期快速协商单实例归属：
 * - 当 Antigravity 2.0 UI Sidecar (`main.mjs`) 存活时，持有 `sidecar-host-lease.json` 主权租约；
 * - `mcp-entry.mjs` / `bridge-daemon.mjs` 检测到活着的 Sidecar 主权租约时立即退让进入零负载待命，
 *   不再重复加载 6 MB `trajectory_usage_cache.json` 或双开窗口桥接轮询；
 * - 当运行于 Antigravity IDE (`enable-sidecars = false`) 或 Sidecar 退出时，由 `bridge-daemon.mjs` 接管桥接职责。
 */

import {
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SIDECAR_HOST_LEASE_TTL_MS = 45_000;
export const SIDECAR_HOST_HEARTBEAT_MS = 15_000;
export const EXIT_CODE_YIELD_TO_SIDECAR = 42;

const rawModuleDir = dirname(fileURLToPath(import.meta.url));
const PANEL_DIR = /[\\/]backend$/i.test(rawModuleDir) ? dirname(rawModuleDir) : rawModuleDir;

function resolveGeminiBaseDir() {
  const envGemini = String(process.env.ANTIGRAVITY_GEMINI_DIR || '').trim();
  return envGemini || join(homedir(), '.gemini');
}

function pathExists(filePath) {
  try {
    return Boolean(statSync(filePath, { throwIfNoEntry: false }));
  } catch {
    return false;
  }
}

/**
 * 解析与 `config.mjs` 完全一致的持久化数据目录（不触发任何大缓存读取）。
 *
 * @returns {string}
 */
export function resolveSidecarDataDir() {
  const explicitDataDir = String(process.env.USAGE_MONITOR_DATA_DIR || '').trim();
  if (explicitDataDir) {
    return explicitDataDir;
  }
  if (process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR) {
    return process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR;
  }
  if (String(process.env.ANTIGRAVITY_LS_ADDRESS || '').trim() === 'test.invalid') {
    return join(PANEL_DIR, '.data');
  }
  const geminiBase = resolveGeminiBaseDir();
  const antigravityRoot = join(geminiBase, 'antigravity');
  const cliRoot = join(geminiBase, 'antigravity-cli');
  const panelDataDir = join(antigravityRoot, 'sidecar_data', 'kurogravity', 'panel', 'data');
  const legacyDataDir = join(antigravityRoot, 'sidecar_data', 'kuromi-suite', 'panel', 'data');
  const cliPanelDataDir = join(cliRoot, 'sidecar_data', 'kurogravity', 'panel', 'data');
  if (pathExists(panelDataDir)) return panelDataDir;
  if (pathExists(cliPanelDataDir)) return cliPanelDataDir;
  if (pathExists(antigravityRoot)) return panelDataDir;
  if (pathExists(legacyDataDir)) return panelDataDir;
  if (
    process.env.USAGE_MONITOR_PLUGIN_DATA &&
    !process.env.USAGE_MONITOR_PLUGIN_DATA.includes('${')
  ) {
    return process.env.USAGE_MONITOR_PLUGIN_DATA;
  }
  if (pathExists(cliRoot)) return cliPanelDataDir;
  return join(PANEL_DIR, '.data');
}

export const SIDECAR_HOST_LEASE_FILE = join(resolveSidecarDataDir(), 'sidecar-host-lease.json');

/**
 * 零子进程探测目标 PID 是否仍存活。
 *
 * @param {number} pid
 * @returns {boolean}
 */
export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

/**
 * 安全读取 Sidecar 宿主租约文件；缺失或损坏时返回 `null`。
 *
 * @param {string} [filePath=SIDECAR_HOST_LEASE_FILE]
 * @returns {object|null}
 */
export function readSidecarHostLease(filePath = SIDECAR_HOST_LEASE_FILE) {
  try {
    if (!filePath || !statSync(filePath, { throwIfNoEntry: false })) {
      return null;
    }
    const raw = readFileSync(filePath, 'utf8');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * 原子写入或刷新当前进程的 Sidecar 宿主租约。
 *
 * @param {{ startedAtMs?: number, role?: string, filePath?: string }} [options]
 * @returns {boolean}
 */
export function writeSidecarHostLease({
  startedAtMs = Date.now(),
  role = 'sidecar',
  filePath = SIDECAR_HOST_LEASE_FILE,
} = {}) {
  if (!filePath) return false;
  try {
    mkdirSync(dirname(filePath), { recursive: true });
    const nowMs = Date.now();
    const payload = JSON.stringify(
      {
        pid: process.pid,
        ppid: process.ppid || 0,
        role: String(role || 'sidecar'),
        startedAtMs: Number(startedAtMs || nowMs),
        updatedAtMs: nowMs,
      },
      null,
      2
    );
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    try {
      writeFileSync(tmpPath, payload, 'utf8');
      renameSync(tmpPath, filePath);
    } catch {
      try {
        unlinkSync(tmpPath);
      } catch {
        // 忽略临时文件清理异常
      }
      writeFileSync(filePath, payload, 'utf8');
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * 仅当 `sidecar-host-lease.json` 归属当前进程 PID 时删除它，避免误删新实例租约。
 *
 * @param {string} [filePath=SIDECAR_HOST_LEASE_FILE]
 * @returns {boolean}
 */
export function removeSidecarHostLeaseIfOwned(filePath = SIDECAR_HOST_LEASE_FILE) {
  try {
    const lease = readSidecarHostLease(filePath);
    if (!lease || Number(lease.pid || 0) !== process.pid) {
      return false;
    }
    unlinkSync(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * 检查当前是否存在仍在租约有效期内的 Sidecar 宿主进程。
 *
 * @param {{ ignorePid?: number, ttlMs?: number, filePath?: string }} [options]
 * @returns {{ alive: boolean, pid: number, updatedAtMs: number, lease: object|null }}
 */
export function isSidecarHostAlive({
  ignorePid = 0,
  ttlMs = SIDECAR_HOST_LEASE_TTL_MS,
  filePath = SIDECAR_HOST_LEASE_FILE,
} = {}) {
  const lease = readSidecarHostLease(filePath);
  if (!lease) {
    return { alive: false, pid: 0, updatedAtMs: 0, lease: null };
  }
  const pid = Number(lease.pid || 0);
  const updatedAtMs = Number(lease.updatedAtMs || 0);
  if (!Number.isInteger(pid) || pid <= 0 || pid === ignorePid) {
    return { alive: false, pid: 0, updatedAtMs, lease };
  }
  const ageMs = Date.now() - updatedAtMs;
  if (!Number.isFinite(ageMs) || ageMs < -5000 || ageMs > ttlMs) {
    return { alive: false, pid, updatedAtMs, lease };
  }
  if (!isPidAlive(pid)) {
    return { alive: false, pid, updatedAtMs, lease };
  }
  return { alive: true, pid, updatedAtMs, lease };
}
