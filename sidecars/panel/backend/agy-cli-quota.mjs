/**
 * @fileoverview 官方 `agy` CLI 隔离沙箱配额查询引擎 (`agy-cli-quota.mjs`)。
 *
 * 通过官方 `agy.exe` 内置的文件凭据开关 (`AGY_CLI_FORCE_FILE_TOKEN_STORAGE=1` + `SSH_CONNECTION`)
 * 与独立临时沙箱目录 (`HOME` / `USERPROFILE` / `GEMINI_HOME`) 实现：
 * 1. 多账号离线配额刷新：每账号绑定独立持久化 `installation_id`，零触碰 Windows 凭据管理器、零干扰宿主登录态；
 * 2. 自动回收 `agy.exe` 内部静默刷新的 OAuth Token（`refreshedCredential`）；
 * 3. 本地 Language Server RPC 不可用时，为当前活跃账号提供 `agy usage --json` 官方兜底。
 */

import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { normalizeAgyCliPath } from '../shared/settings-normalization.mjs';
import { DATA_DIR, loadSettings } from './config.mjs';
import { buildOfficialQuotaPools } from './quota-pools.mjs';

const DEFAULT_AGY_USAGE_TIMEOUT_MS = 22_000;
const DEFAULT_AGY_STATUS_TIMEOUT_MS = 6_000;
const DEFAULT_AGY_VERSION_TIMEOUT_MS = 4_500;
const AGY_MAX_BUFFER_BYTES = 4 * 1024 * 1024;
const BINARY_DISCOVERY_CACHE_TTL_MS = 60_000;
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ENV_VARS_TO_STRIP = Object.freeze([
  'AGY_ADC_AUTH',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GOOGLE_APPLICATION_CREDENTIALS',
  'GOOGLE_CLOUD_PROJECT',
  'GOOGLE_CLOUD_LOCATION',
  'GOOGLE_GEMINI_BASE_URL',
  'CLOUD_CODE_URL',
]);

let cachedAgyBin = '';
let cachedAgyBinAt = 0;
let cachedAgyConfiguredKey = '';
let cliSerialQueue = Promise.resolve();

export function invalidateAgyCliDiscoveryCache() {
  cachedAgyBin = '';
  cachedAgyBinAt = 0;
  cachedAgyConfiguredKey = '';
}

function enqueueAgyCliTask(taskFn) {
  const next = cliSerialQueue.then(taskFn, taskFn);
  cliSerialQueue = next.catch(() => {});
  return next;
}

function defaultExecFileAsync(file, args, options) {
  return new Promise((resolve) => {
    execFile(file, args, options, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        err: err || null,
        code: typeof err?.code === 'number' ? err.code : err ? -1 : 0,
        killed: Boolean(err?.killed),
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
      });
    });
  });
}

const ALLOWED_AGY_BIN_NAME_RE = /^(?:agy|antigravity-cli)(?:\.exe)?$/i;

function resolveExecutableCandidateFile(rawPath, { platform = process.platform, existsFn = existsSync, statFn = statSync } = {}) {
  const clean = normalizeAgyCliPath(rawPath);
  if (!clean) return '';
  const exeName = platform === 'win32' ? 'agy.exe' : 'agy';
  const isAllowedLeaf = (p) => {
    const leaf = String(p || '').split(/[\\/]/).pop() || '';
    return ALLOWED_AGY_BIN_NAME_RE.test(leaf);
  };
  const checkFile = (p) => {
    try {
      if (!isAllowedLeaf(p)) return false;
      if (!existsFn(p)) return false;
      if (typeof statFn === 'function') {
        const st = statFn(p);
        if (st && typeof st.isFile === 'function') {
          return st.isFile();
        }
      }
      return true;
    } catch {
      return false;
    }
  };
  if (checkFile(clean)) return clean;
  // If user pasted a directory containing agy.exe (e.g., C:\Users\...\AppData\Local\agy\bin), resolve it automatically.
  const nested = join(clean, exeName);
  if (checkFile(nested)) return nested;
  const nestedBin = join(clean, 'bin', exeName);
  if (checkFile(nestedBin)) return nestedBin;
  return '';
}

function readConfiguredAgyCliPath() {
  try {
    return normalizeAgyCliPath(loadSettings()?.agyCliPath || '');
  } catch {
    return '';
  }
}

export function collectAutoAgyCliCandidates({
  env = process.env,
  homeDir = homedir(),
  platform = process.platform,
} = {}) {
  const exeName = platform === 'win32' ? 'agy.exe' : 'agy';
  const seen = new Set();
  const candidates = [];
  const add = (p, source = 'auto') => {
    const clean = normalizeAgyCliPath(p);
    if (!clean) return;
    const key = platform === 'win32' ? clean.toLowerCase() : clean;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ path: clean, source });
  };

  add(env?.AGY_CLI_PATH, 'env');
  add(env?.ANTIGRAVITY_CLI_BIN, 'env');

  if (platform === 'win32') {
    const localAppData = String(env?.LOCALAPPDATA || '').trim() || join(homeDir, 'AppData', 'Local');
    const programFiles = String(env?.ProgramFiles || '').trim() || 'C:\\Program Files';
    const geminiBase = String(env?.ANTIGRAVITY_GEMINI_DIR || '').trim() || join(homeDir, '.gemini');
    add(join(localAppData, 'agy', 'bin', 'agy.exe'), 'auto');
    add(join(geminiBase, 'bin', 'agy.exe'), 'auto');
    add(join(localAppData, 'Programs', 'Antigravity', 'bin', 'agy.exe'), 'auto');
    add(join(localAppData, 'Programs', 'Antigravity', 'resources', 'bin', 'agy.exe'), 'auto');
    add(join(localAppData, 'Programs', 'Antigravity IDE', 'bin', 'agy.exe'), 'auto');
    add(join(programFiles, 'Antigravity', 'bin', 'agy.exe'), 'auto');
  } else {
    const geminiBase = String(env?.ANTIGRAVITY_GEMINI_DIR || '').trim() || join(homeDir, '.gemini');
    add(join(homeDir, '.local', 'bin', 'agy'), 'auto');
    add(join(geminiBase, 'bin', 'agy'), 'auto');
    add('/usr/local/bin/agy', 'auto');
    add('/opt/homebrew/bin/agy', 'auto');
  }

  const rawPath = String(env?.PATH || env?.Path || '').trim();
  if (rawPath) {
    for (const dir of rawPath.split(delimiter)) {
      const trimmedDir = dir.trim().replace(/^"(.*)"$/, '$1');
      if (trimmedDir) add(join(trimmedDir, exeName), 'path');
    }
  }
  return candidates;
}

export function discoverAgyCliBinary({
  configuredPath = undefined,
  includeConfigured = true,
  env = process.env,
  homeDir = homedir(),
  platform = process.platform,
  existsFn = existsSync,
  statFn = statSync,
  bypassCache = false,
} = {}) {
  const effectiveConfigured =
    configuredPath !== undefined
      ? normalizeAgyCliPath(configuredPath)
      : includeConfigured
        ? readConfiguredAgyCliPath()
        : '';

  const isDefaultCall =
    !bypassCache &&
    configuredPath === undefined &&
    includeConfigured &&
    env === process.env &&
    platform === process.platform &&
    existsFn === existsSync &&
    statFn === statSync;

  const now = Date.now();
  if (
    isDefaultCall &&
    cachedAgyBinAt > 0 &&
    cachedAgyConfiguredKey === effectiveConfigured &&
    now - cachedAgyBinAt < BINARY_DISCOVERY_CACHE_TTL_MS
  ) {
    if (!cachedAgyBin || existsFn(cachedAgyBin)) {
      return cachedAgyBin;
    }
  }

  let found = '';
  if (effectiveConfigured) {
    found = resolveExecutableCandidateFile(effectiveConfigured, { platform, existsFn, statFn });
  }
  if (!found) {
    const candidates = collectAutoAgyCliCandidates({ env, homeDir, platform });
    for (const item of candidates) {
      const resolved = resolveExecutableCandidateFile(item.path, { platform, existsFn, statFn });
      if (resolved) {
        found = resolved;
        break;
      }
    }
  }

  if (isDefaultCall) {
    cachedAgyBin = found;
    cachedAgyBinAt = now;
    cachedAgyConfiguredKey = effectiveConfigured;
  }
  return found;
}

function parseAgyVersionOutput(stdout, stderr) {
  const combined = `${stdout || ''}\n${stderr || ''}`.trim();
  const semver = combined.match(/\b(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/);
  if (semver) return semver[1];
  const firstLine = combined.split(/\r?\n/)[0]?.trim() || '';
  return firstLine.slice(0, 48);
}

/**
 * 检测本机 `agy` CLI 路径、有效性及版本号（支持手动路径预检与自动回退诊断）。
 */
export async function inspectAgyCliStatus({
  pathInput = undefined,
  autoDetectOnly = false,
  verifyVersion = true,
  env = process.env,
  homeDir = homedir(),
  platform = process.platform,
  existsFn = existsSync,
  statFn = statSync,
  execFileFn = defaultExecFileAsync,
} = {}) {
  const configuredPath = readConfiguredAgyCliPath();
  const manualInput = autoDetectOnly
    ? ''
    : pathInput !== undefined
      ? normalizeAgyCliPath(pathInput)
      : configuredPath;

  const autoCandidates = collectAutoAgyCliCandidates({ env, homeDir, platform });
  let autoDetectedPath = '';
  let autoSource = 'none';
  for (const item of autoCandidates) {
    const resolved = resolveExecutableCandidateFile(item.path, { platform, existsFn, statFn });
    if (resolved) {
      autoDetectedPath = resolved;
      autoSource = item.source;
      break;
    }
  }

  let manualResolved = '';
  let manualInvalid = false;
  if (manualInput) {
    manualResolved = resolveExecutableCandidateFile(manualInput, { platform, existsFn, statFn });
    if (!manualResolved) {
      manualInvalid = true;
    }
  }

  const resolvedPath = manualResolved || autoDetectedPath || '';
  const source = manualResolved ? 'manual' : autoDetectedPath ? autoSource : 'none';
  const mode = manualInput ? 'manual' : 'auto';

  let available = Boolean(resolvedPath);
  let version = '';
  let error = '';
  if (manualInvalid) {
    error = autoDetectedPath ? 'manualNotFoundFallbackAuto' : 'manualNotFound';
  } else if (!resolvedPath) {
    error = 'notFound';
  }

  if (resolvedPath && verifyVersion) {
    try {
      const res = await execFileFn(resolvedPath, ['--version'], {
        env: buildNativeAgyEnv(env),
        timeout: DEFAULT_AGY_VERSION_TIMEOUT_MS,
        maxBuffer: 256 * 1024,
        windowsHide: true,
        encoding: 'utf8',
      });
      if (res?.ok) {
        version = parseAgyVersionOutput(res.stdout, res.stderr);
        available = true;
      } else {
        available = false;
        error = manualResolved ? 'manualExecFailed' : 'execFailed';
      }
    } catch {
      available = false;
      error = manualResolved ? 'manualExecFailed' : 'execFailed';
    }
  }

  return {
    configuredPath,
    manualInput,
    mode,
    source,
    resolvedPath,
    autoDetectedPath,
    manualInvalid,
    available,
    version,
    fallbackActive: !available,
    error,
    candidates: autoCandidates.slice(0, 6).map((c) => c.path),
  };
}

export function resolveAccountInstallationId(
  email,
  installationsDir = join(DATA_DIR, 'agy-cli-installations')
) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !installationsDir) {
    return randomUUID();
  }
  try {
    mkdirSync(installationsDir, { recursive: true, mode: 0o700 });
    const fileKey = createHash('sha256').update(cleanEmail, 'utf8').digest('hex');
    const idFile = join(installationsDir, fileKey);
    if (existsSync(idFile)) {
      const existing = readFileSync(idFile, 'utf8').trim();
      if (UUID_V4_RE.test(existing)) {
        return existing;
      }
    }
    const created = randomUUID();
    writeFileSync(idFile, created, { encoding: 'utf8', mode: 0o600 });
    return created;
  } catch {
    return randomUUID();
  }
}

const SANDBOX_OVERRIDDEN_ENV_KEYS = [
  'HOME',
  'USERPROFILE',
  'GEMINI_HOME',
  'TMP',
  'TEMP',
  'TMPDIR',
  'SSH_CONNECTION',
  'AGY_CLI_FORCE_FILE_TOKEN_STORAGE',
  'AGY_ACP_FORCE_FILE_STORAGE',
  'AGY_CLI_NONINTERACTIVE_HEADLESS',
  'AGY_CLI_DISABLE_AUTO_UPDATE',
];

export function buildIsolatedAgyEnv(sandboxDir, baseEnv = process.env) {
  const env = { ...(baseEnv || {}) };
  const stripLower = new Set(
    [...ENV_VARS_TO_STRIP, ...SANDBOX_OVERRIDDEN_ENV_KEYS].map((k) => k.toLowerCase())
  );
  for (const existingKey of Object.keys(env)) {
    if (stripLower.has(existingKey.toLowerCase())) {
      delete env[existingKey];
    }
  }
  const geminiDir = join(sandboxDir, '.gemini');
  env.HOME = sandboxDir;
  env.USERPROFILE = sandboxDir;
  env.GEMINI_HOME = geminiDir;
  env.TMP = sandboxDir;
  env.TEMP = sandboxDir;
  env.TMPDIR = sandboxDir;
  env.SSH_CONNECTION = '127.0.0.1 0 127.0.0.1 0';
  env.AGY_CLI_FORCE_FILE_TOKEN_STORAGE = '1';
  env.AGY_ACP_FORCE_FILE_STORAGE = '1';
  env.AGY_CLI_NONINTERACTIVE_HEADLESS = '1';
  env.AGY_CLI_DISABLE_AUTO_UPDATE = 'true';
  return env;
}

function buildNativeAgyEnv(baseEnv = process.env) {
  const env = { ...(baseEnv || {}) };
  env.AGY_CLI_NONINTERACTIVE_HEADLESS = '1';
  env.AGY_CLI_DISABLE_AUTO_UPDATE = 'true';
  return env;
}

function serializeAgyOAuthTokenPayload(credential, email = '') {
  const tok = credential?.token && typeof credential.token === 'object' ? credential.token : null;
  const refreshToken = String(tok?.refresh_token || '').trim();
  const accessToken = String(tok?.access_token || '').trim();
  if (!refreshToken && !accessToken) {
    return null;
  }
  const rawExpiry = typeof tok?.expiry === 'string' && tok.expiry.trim() ? tok.expiry.trim() : '';
  const expiry = Number.isFinite(Date.parse(rawExpiry))
    ? rawExpiry
    : '1970-01-01T00:00:00Z';
  const cleanEmail = String(email || credential?.id_token_email || '').trim().toLowerCase();
  return {
    token: {
      access_token: accessToken,
      token_type: String(tok?.token_type || 'Bearer').trim() || 'Bearer',
      refresh_token: refreshToken,
      expiry,
    },
    auth_method: String(credential?.auth_method || 'consumer').trim() || 'consumer',
    ...(credential?.unified === true ? { unified: true } : {}),
    ...(typeof credential?.id_token === 'string' && credential.id_token
      ? { id_token: credential.id_token }
      : {}),
    ...(cleanEmail ? { id_token_email: cleanEmail } : {}),
  };
}

function adaptAgyBuckets(buckets) {
  return (Array.isArray(buckets) ? buckets : []).map((bucket) => ({
    ...bucket,
    bucketId: bucket?.bucketId ?? bucket?.bucket_id ?? bucket?.id,
    displayName: bucket?.displayName ?? bucket?.display_name ?? bucket?.name,
    remainingFraction: bucket?.remainingFraction ?? bucket?.remaining_fraction,
    resetTime: bucket?.resetTime ?? bucket?.reset_time,
    window: bucket?.window,
    description: bucket?.description,
  }));
}

export function parseAgyUsageJsonOutput(rawStdout) {
  const text = String(rawStdout || '').trim();
  if (!text) return null;
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    const startIdx = text.indexOf('{');
    const endIdx = text.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      try {
        parsed = JSON.parse(text.slice(startIdx, endIdx + 1));
      } catch {
        parsed = null;
      }
    }
  }
  if (!parsed || typeof parsed !== 'object') return null;
  if (typeof parsed.status === 'string' && parsed.status.toUpperCase() !== 'SUCCESS') {
    return null;
  }
  const data =
    parsed?.command?.data && typeof parsed.command.data === 'object'
      ? parsed.command.data
      : parsed?.data && typeof parsed.data === 'object'
        ? parsed.data
        : parsed;

  const rawGroups = Array.isArray(data?.groups) ? data.groups : [];
  const rawBuckets = Array.isArray(data?.buckets) ? data.buckets : [];
  if (!rawGroups.length && !rawBuckets.length) return null;

  return {
    description: typeof data?.description === 'string' ? data.description : '',
    groups: rawGroups.map((group) => ({
      ...group,
      displayName: group?.displayName || group?.display_name || group?.name || '',
      description: group?.description || '',
      buckets: adaptAgyBuckets(group?.buckets),
    })),
    buckets: adaptAgyBuckets(rawBuckets),
  };
}

function classifyAgyCliFailure(result) {
  const combined = `${result?.stderr || ''}\n${result?.stdout || ''}\n${result?.err?.message || ''}`.toLowerCase();
  if (result?.err?.code === 'ENOENT') return 'cliUnavailable';
  if (result?.killed || /etimedout|timed?\s*out/i.test(combined)) return 'cliTimeout';
  if (
    /not signed in|not authenticated|invalid_grant|unauthorized|auth_revoked|token.*expired|credential.*invalid|\b401\b/i.test(
      combined
    )
  ) {
    return 'credentialRejected';
  }
  if (/not eligible|country_not_supported|region.*ineligible|unsupported region/i.test(combined)) {
    return 'regionIneligible';
  }
  if (/validation_required/i.test(combined)) {
    return 'validationRequired';
  }
  return 'cliFailed';
}

function extractRefreshedCredential(rawJson, fallbackEmail = '') {
  if (!rawJson || typeof rawJson !== 'object') return null;
  const tok = rawJson?.token && typeof rawJson.token === 'object' ? rawJson.token : null;
  const accessToken = String(tok?.access_token || '').trim();
  const refreshToken = String(tok?.refresh_token || '').trim();
  const expiry = String(tok?.expiry || '').trim();
  if (!accessToken || !refreshToken || !Number.isFinite(Date.parse(expiry))) {
    return null;
  }
  const cleanEmail = String(rawJson?.id_token_email || fallbackEmail || '').trim().toLowerCase();
  return {
    token: {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: String(tok?.token_type || 'Bearer').trim() || 'Bearer',
      expiry,
    },
    auth_method: String(rawJson?.auth_method || 'consumer').trim() || 'consumer',
    ...(rawJson?.unified === true ? { unified: true } : {}),
    ...(cleanEmail ? { id_token_email: cleanEmail } : {}),
    ...(typeof rawJson?.id_token === 'string' && rawJson.id_token ? { id_token: rawJson.id_token } : {}),
  };
}

/**
 * 在每账号独立隔离沙箱中通过官方 `agy.exe usage --json` 查询任意已存账号的实时配额。
 * 全程强制 `AGY_CLI_FORCE_FILE_TOKEN_STORAGE=1`，绝不读写宿主 Windows 凭据管理器。
 *
 * @param {{
 *   email?: string,
 *   credential: object,
 *   agyBin?: string,
 *   timeoutMs?: number,
 *   installationsDir?: string,
 *   baseEnv?: Record<string, string>,
 *   execFileFn?: Function,
 * }} options
 */
export async function queryQuotaViaAgyCli({
  email = '',
  credential = null,
  agyBin = '',
  timeoutMs = DEFAULT_AGY_USAGE_TIMEOUT_MS,
  installationsDir = join(DATA_DIR, 'agy-cli-installations'),
  baseEnv = process.env,
  execFileFn = defaultExecFileAsync,
} = {}) {
  const binPath = String(agyBin || '').trim() || discoverAgyCliBinary({ env: baseEnv });
  if (!binPath) {
    return { ok: false, reason: 'cliUnavailable', pools: [], quotaPayload: null, refreshedCredential: null };
  }
  const tokenPayload = serializeAgyOAuthTokenPayload(credential, email);
  if (!tokenPayload) {
    return { ok: false, reason: 'invalidCredential', pools: [], quotaPayload: null, refreshedCredential: null };
  }

  return enqueueAgyCliTask(async () => {
    const startedAt = Date.now();
    let sandboxDir = '';
    try {
      sandboxDir = await mkdtemp(join(tmpdir(), 'kuro-agy-quota-'));
      const geminiDir = join(sandboxDir, '.gemini');
      const cliDir = join(geminiDir, 'antigravity-cli');
      await mkdir(cliDir, { recursive: true, mode: 0o700 });

      const installId = resolveAccountInstallationId(email, installationsDir);
      const tokenFilePath = join(cliDir, 'antigravity-oauth-token');
      await Promise.all([
        writeFile(join(geminiDir, 'installation_id'), installId, { encoding: 'utf8', mode: 0o600 }),
        writeFile(tokenFilePath, JSON.stringify(tokenPayload), { encoding: 'utf8', mode: 0o600 }),
      ]);

      const env = buildIsolatedAgyEnv(sandboxDir, baseEnv);
      const result = await execFileFn(binPath, ['usage', '--json'], {
        env,
        timeout: Math.max(5000, Number(timeoutMs) || DEFAULT_AGY_USAGE_TIMEOUT_MS),
        maxBuffer: AGY_MAX_BUFFER_BYTES,
        windowsHide: true,
        encoding: 'utf8',
      });

      let refreshedCredential = null;
      try {
        const afterRaw = await readFile(tokenFilePath, 'utf8');
        const parsedCred = JSON.parse(afterRaw);
        const extracted = extractRefreshedCredential(parsedCred, email);
        if (extracted) {
          refreshedCredential = extracted;
        }
      } catch {}

      if (!result?.ok) {
        return {
          ok: false,
          reason: classifyAgyCliFailure(result),
          pools: [],
          quotaPayload: null,
          refreshedCredential,
          elapsedMs: Date.now() - startedAt,
          error: String(result?.stderr || result?.err?.message || '').trim().slice(0, 300),
        };
      }

      const quotaPayload = parseAgyUsageJsonOutput(result.stdout);
      if (!quotaPayload) {
        return {
          ok: false,
          reason: 'invalidResponse',
          pools: [],
          quotaPayload: null,
          refreshedCredential,
          elapsedMs: Date.now() - startedAt,
        };
      }

      const { quotaPoolsMap } = buildOfficialQuotaPools(quotaPayload, []);
      const pools = Array.from(quotaPoolsMap.values())
        .filter(({ isAvailable }) => isAvailable)
        .map((pool) => ({
          poolKey: pool.poolKey,
          poolLabel: pool.poolLabel,
          remainingPct: pool.remainingPct,
          weeklyRemainingPct: pool.weeklyRemainingPct,
          resetTime: pool.resetTime,
          weeklyResetTime: pool.weeklyResetTime,
        }));

      if (!pools.length) {
        return {
          ok: false,
          reason: 'emptyPools',
          pools: [],
          quotaPayload,
          refreshedCredential,
          elapsedMs: Date.now() - startedAt,
        };
      }

      return {
        ok: true,
        reason: '',
        pools,
        quotaPayload,
        refreshedCredential,
        agyBin: binPath,
        elapsedMs: Date.now() - startedAt,
      };
    } catch (err) {
      return {
        ok: false,
        reason: err?.code === 'ENOENT' ? 'cliUnavailable' : 'cliFailed',
        pools: [],
        quotaPayload: null,
        refreshedCredential: null,
        elapsedMs: Date.now() - startedAt,
        error: String(err?.message || ''),
      };
    } finally {
      if (sandboxDir) {
        await rm(sandboxDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  });
}

function parseSignedInEmailFromStatus(rawText) {
  const m = String(rawText || '').match(/Signed in as\s+([^\s()]+@[^\s()]+)/i);
  return m ? m[1].trim().toLowerCase() : '';
}

/**
 * 面向当前活跃宿主账号的官方 `agy usage --json` 兜底查询（仅在本地 LS RPC 不可用时调用）。
 * 若提供了 `expectedEmail`，先通过 `agy login --status` 核验邮箱一致以防止切换瞬间串号。
 */
export async function queryActiveQuotaSummaryViaAgyCli({
  expectedEmail = '',
  agyBin = '',
  timeoutMs = DEFAULT_AGY_USAGE_TIMEOUT_MS,
  baseEnv = process.env,
  execFileFn = defaultExecFileAsync,
} = {}) {
  const binPath = String(agyBin || '').trim() || discoverAgyCliBinary({ env: baseEnv });
  if (!binPath) {
    return { ok: false, reason: 'cliUnavailable', data: null };
  }

  return enqueueAgyCliTask(async () => {
    const startedAt = Date.now();
    const env = buildNativeAgyEnv(baseEnv);
    const cleanExpected = String(expectedEmail || '').trim().toLowerCase();
    if (cleanExpected && cleanExpected.includes('@')) {
      const stRes = await execFileFn(binPath, ['login', '--status'], {
        env,
        timeout: DEFAULT_AGY_STATUS_TIMEOUT_MS,
        maxBuffer: 512 * 1024,
        windowsHide: true,
        encoding: 'utf8',
      });
      if (!stRes?.ok) {
        return { ok: false, reason: classifyAgyCliFailure(stRes), data: null };
      }
      const signedEmail = parseSignedInEmailFromStatus(`${stRes.stdout || ''}\n${stRes.stderr || ''}`);
      if (!signedEmail || signedEmail !== cleanExpected) {
        return { ok: false, reason: 'identityMismatch', data: null };
      }
    }

    const res = await execFileFn(binPath, ['usage', '--json'], {
      env,
      timeout: Math.max(5000, Number(timeoutMs) || DEFAULT_AGY_USAGE_TIMEOUT_MS),
      maxBuffer: AGY_MAX_BUFFER_BYTES,
      windowsHide: true,
      encoding: 'utf8',
    });
    if (!res?.ok) {
      return {
        ok: false,
        reason: classifyAgyCliFailure(res),
        data: null,
        elapsedMs: Date.now() - startedAt,
      };
    }
    const quotaPayload = parseAgyUsageJsonOutput(res.stdout);
    if (!quotaPayload) {
      return {
        ok: false,
        reason: 'invalidResponse',
        data: null,
        elapsedMs: Date.now() - startedAt,
      };
    }
    return {
      ok: true,
      reason: '',
      data: quotaPayload,
      elapsedMs: Date.now() - startedAt,
    };
  });
}
