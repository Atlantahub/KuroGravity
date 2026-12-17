/** @fileoverview Antigravity shared credentials and the plugin's Windows credential vault. */

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { accountLoginController } from './account-login.mjs';
import {
  isAllowedOAuthClientId,
  loadNativeOAuthClients,
  resolveGoogleCredential,
  retrieveCredentialQuota,
} from './account-oauth.mjs';
import {
  recordAccountQuotaSnapshot,
  removeAccountQuotaHistory,
} from './account-quota-history.mjs';
import {
  checkVaultUnlockCooldown,
  createVaultSecurityMetadata,
  decryptVaultEntryCredential,
  encryptVaultEntryCredential,
  getUnlockedVaultSessionKey,
  isEncryptedVaultCredential,
  isVaultSessionUnlocked,
  lockVaultSession,
  normalizeVaultPassword,
  recordVaultUnlockFailure,
  resetVaultUnlockFailures,
  setUnlockedVaultSessionKey,
  verifyVaultPassword,
} from './account-vault-crypto.mjs';
import { HERE } from './config.mjs';
import { callLsRpc } from './ls-rpc.mjs';

const ACCOUNT_ERRORS = new Set([
  'unsupported', 'invalidEmail', 'invalidCredential', 'credentialTooLarge', 'notFound',
  'noCurrentCredential', 'busy', 'storeFailed', 'rollbackFailed', 'credentialAccessDenied',
  'credentialChanged', 'credentialRejected', 'identityMismatch', 'oauthClientUnavailable',
  'oauthUnavailable', 'quotaUnavailable', 'missingRefreshToken', 'oauthDenied',
  'oauthStateMismatch', 'oauthExpired', 'oauthInvalidCallback',
  'switchStartFailed', 'clientCloseFailed', 'clientRestartFailed',
  'vaultLocked', 'wrongPassword', 'invalidPassword', 'passwordRateLimited',
  'vaultDecryptFailed', 'invalidActionNonce', 'riskNotAccepted',
]);

const ALLOWED_ACTIONS = new Set([
  'list', 'save', 'importBatch', 'capture', 'switch', 'remove', 'quota',
  'loginStart', 'loginStatus', 'loginCancel',
  'setPassword', 'unlockVault', 'lockVault', 'changePassword', 'disablePassword', 'resetVault',
]);

const MAX_TRANSIENT_TOKENS = 32;
const transientAccessTokens = new Map();
const vaultSecurityByPath = new Map();

export function clearAccountVaultRuntimeState() {
  lockVaultSession();
  resetVaultUnlockFailures();
  transientAccessTokens.clear();
  vaultSecurityByPath.clear();
}

function rememberTransientAccessToken(email, credential) {
  const addr = normalizeAccountEmail(email);
  const tok = credential?.token;
  if (!addr || !tok?.access_token || !tok?.refresh_token) return;
  const expiryMs = Date.parse(tok.expiry || '');
  if (!Number.isFinite(expiryMs) || expiryMs <= Date.now() + 60_000) return;
  if (!transientAccessTokens.has(addr) && transientAccessTokens.size >= MAX_TRANSIENT_TOKENS) {
    const oldestKey = transientAccessTokens.keys().next().value;
    if (oldestKey !== undefined) transientAccessTokens.delete(oldestKey);
  }
  transientAccessTokens.set(addr, {
    refreshToken: tok.refresh_token,
    accessToken: tok.access_token,
    expiry: tok.expiry,
    ...(typeof credential.id_token === 'string' && credential.id_token
      ? { idToken: credential.id_token }
      : {}),
  });
}

function clearTransientAccessTokens(email = '') {
  if (email) {
    transientAccessTokens.delete(normalizeAccountEmail(email));
    return;
  }
  transientAccessTokens.clear();
}

export function normalizeAccountEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

function parseCredentialExpiry(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'number' || (typeof raw === 'string' && /^\d+(?:\.\d+)?$/.test(raw.trim()))) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return null;
    const ms = num < 1e12 ? Math.round(num * 1000) : Math.round(num);
    if (!Number.isSafeInteger(ms) || ms <= 0 || ms > 253402300799999) return null;
    return new Date(ms).toISOString();
  }
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return new Date(parsed).toISOString();
  }
  return null;
}

const REFRESH_TOKEN_RE = /^1\/{1,2}[\w./~+=-]{20,}$/;
const MAX_BATCH_IMPORT_ITEMS = 100;
const MAX_BATCH_IMPORT_BYTES = 1024 * 1024;

function sanitizeJsonText(rawText) {
  let text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!text) return '';
  const fenced = /^```(?:json|jsonc|txt)?\s*\r?\n([\s\S]*?)\r?\n```$/i.exec(text);
  if (fenced) text = fenced[1].trim();
  return text;
}

function tryParseJsonRelaxed(rawText) {
  const text = sanitizeJsonText(rawText);
  if (!text) return { ok: false, value: null };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    // Allow trailing commas in hand-edited JSON arrays/objects without breaking strings
    try {
      const noTrailing = text.replace(/,(\s*[}\]])/g, '$1');
      if (noTrailing !== text) {
        return { ok: true, value: JSON.parse(noTrailing) };
      }
    } catch {}
    return { ok: false, value: null };
  }
}

export function normalizeAccountCredentialObject(source, { allowedClientIds = null } = {}) {
  if (typeof source === 'string') {
    const trimmed = source.trim();
    if (!REFRESH_TOKEN_RE.test(trimmed)) return null;
    source = { refresh_token: trimmed };
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  if (source.auth_method && source.auth_method !== 'consumer') return null;
  if (
    source.type !== undefined &&
    !['authorized_user', 'oauth2'].includes(String(source.type).trim().toLowerCase())
  ) {
    return null;
  }
  const explicitClientId =
    source.client_id ??
    source.token?.client_id ??
    source.installed?.client_id ??
    source.web?.client_id;
  if (explicitClientId !== undefined && explicitClientId !== null && String(explicitClientId).trim() !== '') {
    if (
      typeof explicitClientId !== 'string' ||
      !isAllowedOAuthClientId(explicitClientId, allowedClientIds)
    ) {
      return null;
    }
  }

  const candidates = [
    source?.credential?.token,
    source?.token,
    source?.oauth,
    source?.credential,
    source?.credentials,
    source,
  ].filter((c) => c && typeof c === 'object' && !Array.isArray(c));

  const primary = candidates[0] || source;
  let refreshToken = '';
  let accessToken = '';
  let tokenType = '';
  let idToken = '';
  let emailHint = '';
  let rawExpiry = null;

  for (const obj of [...candidates, source]) {
    if (!refreshToken) {
      const rt = obj.refresh_token ?? obj.refreshToken ?? obj.rt;
      if (typeof rt === 'string' && rt.trim()) {
        refreshToken = rt.trim();
      } else if (typeof obj.token === 'string' && REFRESH_TOKEN_RE.test(obj.token.trim())) {
        refreshToken = obj.token.trim();
      } else if (typeof obj.credential === 'string' && REFRESH_TOKEN_RE.test(obj.credential.trim())) {
        refreshToken = obj.credential.trim();
      }
    }
    if (!accessToken) {
      const at = obj.access_token ?? obj.accessToken;
      if (typeof at === 'string' && at.trim()) accessToken = at.trim();
    }
    if (!tokenType) {
      const tt = obj.token_type ?? obj.tokenType;
      if (typeof tt === 'string' && tt.trim()) tokenType = tt.trim();
    }
    if (!idToken) {
      const it = obj.id_token ?? obj.idToken;
      if (typeof it === 'string' && it.trim()) idToken = it.trim();
    }
    if (!emailHint) {
      const em = normalizeAccountEmail(obj.id_token_email ?? obj.email ?? obj.account);
      if (em) emailHint = em;
    }
    if (rawExpiry === null) {
      rawExpiry =
        obj.expiry ??
        obj.expiry_date ??
        obj.expiryDate ??
        obj.expiry_timestamp ??
        obj.expiryTimestamp ??
        obj.expires_at ??
        obj.expiresAt ??
        null;
    }
  }

  if (primary?.auth_method && primary.auth_method !== 'consumer') return null;
  if (typeof refreshToken !== 'string' || !refreshToken || /\s/.test(refreshToken)) return null;
  if (tokenType && !/^bearer$/i.test(tokenType)) return null;

  let expiry = '1970-01-01T00:00:00.000Z';
  if (rawExpiry !== null && rawExpiry !== undefined && rawExpiry !== '') {
    const parsedExpiry = parseCredentialExpiry(rawExpiry);
    if (!parsedExpiry) return null;
    expiry = parsedExpiry;
  }

  const isUnified = source.unified === true || primary?.unified === true;
  const payload = {
    token: {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expiry,
    },
    auth_method: 'consumer',
  };
  if (isUnified) payload.unified = true;
  if (emailHint) payload.id_token_email = emailHint;
  if (idToken) payload.id_token = idToken;
  if (
    Number.isSafeInteger(source.aicode_scope_sign_out_attempted_at) &&
    source.aicode_scope_sign_out_attempted_at > 0
  ) {
    payload.aicode_scope_sign_out_attempted_at = source.aicode_scope_sign_out_attempted_at;
  }
  return payload;
}

export function normalizeAccountCredential(input, { allowedClientIds = null } = {}) {
  let source = null;
  if (input && typeof input === 'object') {
    source = Array.isArray(input) ? (input.length === 1 ? input[0] : null) : input;
  } else {
    if (typeof input !== 'string' || Buffer.byteLength(input, 'utf8') > 32768) return null;
    const text = sanitizeJsonText(input);
    if (!text) return null;
    const parsed = tryParseJsonRelaxed(text);
    if (parsed.ok) {
      source = Array.isArray(parsed.value)
        ? (parsed.value.length === 1 ? parsed.value[0] : null)
        : parsed.value;
    } else {
      const bare = text.replace(/^["'`]+|["'`]+$/g, '').trim();
      if (!REFRESH_TOKEN_RE.test(bare)) return null;
      source = { refresh_token: bare };
    }
  }
  const normalized = normalizeAccountCredentialObject(source, { allowedClientIds });
  return normalized ? JSON.stringify(normalized) : null;
}

export function extractCredentialInputs(rawInput, { allowedClientIds = null } = {}) {
  const out = [];
  const seenTokens = new Set();
  const pushNormalized = (obj, fallbackEmail = '') => {
    let candidate = obj;
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim();
      if (!REFRESH_TOKEN_RE.test(trimmed)) return;
      candidate = fallbackEmail ? { email: fallbackEmail, refresh_token: trimmed } : { refresh_token: trimmed };
    } else if (candidate && typeof candidate === 'object' && !Array.isArray(candidate) && fallbackEmail && !candidate.email && !candidate.id_token_email) {
      candidate = { ...candidate, email: fallbackEmail };
    }
    const norm = normalizeAccountCredentialObject(candidate, { allowedClientIds });
    if (!norm) return;
    const rt = norm.token.refresh_token;
    if (seenTokens.has(rt)) return;
    seenTokens.add(rt);
    if (out.length < MAX_BATCH_IMPORT_ITEMS) {
      out.push(JSON.stringify(norm));
    }
  };

  const ingestParsedValue = (parsed) => {
    if (Array.isArray(parsed)) {
      for (const item of parsed) pushNormalized(item);
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;
    const arrayCandidate =
      (Array.isArray(parsed.accounts) && parsed.accounts) ||
      (Array.isArray(parsed.credentials) && parsed.credentials) ||
      (Array.isArray(parsed.items) && parsed.items) ||
      (Array.isArray(parsed.entries) && parsed.entries) ||
      (Array.isArray(parsed.data) && parsed.data) ||
      (Array.isArray(parsed.list) && parsed.list) ||
      (Array.isArray(parsed.tokens) && parsed.tokens) ||
      null;
    if (arrayCandidate) {
      for (const item of arrayCandidate) pushNormalized(item);
      return;
    }
    const before = out.length;
    pushNormalized(parsed);
    if (out.length === before) {
      // Support email-keyed map objects, e.g. { "a@gmail.com": "1//...", "b@gmail.com": { "refresh_token": "1//..." } }
      for (const [key, val] of Object.entries(parsed)) {
        const keyEmail = normalizeAccountEmail(key);
        if (keyEmail) {
          pushNormalized(val, keyEmail);
        }
      }
    }
  };

  if (rawInput && typeof rawInput === 'object') {
    ingestParsedValue(rawInput);
    return out;
  }
  if (typeof rawInput !== 'string' || Buffer.byteLength(rawInput, 'utf8') > MAX_BATCH_IMPORT_BYTES) return [];
  const text = sanitizeJsonText(rawInput);
  if (!text) return [];

  const parsed = tryParseJsonRelaxed(text);
  if (parsed.ok) {
    ingestParsedValue(parsed.value);
    return out;
  }

  // Try NDJSON (one JSON object per line)
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let matchedNdjson = false;
  for (const line of lines) {
    if (line.startsWith('{') || line.startsWith('[')) {
      const lp = tryParseJsonRelaxed(line.replace(/,\s*$/, ''));
      if (lp.ok) {
        ingestParsedValue(lp.value);
        matchedNdjson = true;
      }
    }
  }
  if (matchedNdjson && out.length) return out;

  // Fallback: extract bare or quoted refresh_token literals from plain text / broken snippets
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  for (const rawPart of parts) {
    const part = rawPart.replace(/^["'`({[\]}:]+|["'`({[\]}:]+$/g, '');
    if (REFRESH_TOKEN_RE.test(part)) {
      pushNormalized({ refresh_token: part });
    }
  }
  return out;
}

/**
 * At-rest minimization: strips short-lived `access_token`, `id_token`, `expiry`,
 * and any extra fields before persisting to `accounts.dpapi`.
 */
export function serializeVaultCredential(credential) {
  const refreshToken = String(credential?.token?.refresh_token || '').trim();
  if (!refreshToken || /\s/.test(refreshToken)) {
    throw new Error('invalidCredential');
  }
  return JSON.stringify({
    token: { refresh_token: refreshToken, token_type: 'Bearer' },
    auth_method: 'consumer',
    ...(credential?.unified === true ? { unified: true } : {}),
  });
}

export function runWindowsCredentialStore(request) {
  const scriptPath = join(HERE, 'backend', 'account-credentials.ps1');
  const shell = join(
    process.env.SystemRoot || 'C:/Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  );
  return new Promise((resolve, reject) => {
    // The helper exchanges private data over its pipes, keeping it out of process arguments.
    const child = spawn(
      shell,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
    );
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.on('error', reject);
    child.stdin.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error('storeFailed'));
      try {
        resolve(JSON.parse(output.replace(/^\uFEFF/, '')));
      } catch {
        reject(new Error('storeFailed'));
      }
    });
    child.stdin.end(JSON.stringify(request), 'utf8');
  });
}

function serializeHostCredential(credential, { forHostSwitch = false } = {}) {
  const isUnified = credential?.unified === true;
  const target = { ...credential };
  if (isUnified) {
    target.unified = true;
    delete target.aicode_scope_sign_out_attempted_at;
  } else {
    delete target.unified;
    if (forHostSwitch && !target.aicode_scope_sign_out_attempted_at) {
      target.aicode_scope_sign_out_attempted_at = Math.floor(Date.now() / 1000);
    }
  }
  if (forHostSwitch) {
    // Stamp a fresh writer_id so Antigravity's refreshSaveDecision recognizes an external slot takeover
    // and never race-overwrites the switched credential with the outgoing account's refreshed token.
    target.writer_id = randomBytes(32).toString('base64url');
  }
  let payload = JSON.stringify(target);
  if (Buffer.byteLength(payload, 'utf8') > 2560 && target.id_token) {
    const { id_token: _ignored, ...compact } = target;
    payload = JSON.stringify(compact);
  }
  if (Buffer.byteLength(payload, 'utf8') > 2560) throw new Error('credentialTooLarge');
  return payload;
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function confirmHostCredential(email, rpc) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await rpc('GetAuthStatus', {}, 2500).catch(() => null);
    const status = await rpc('GetUserStatus', {}, 2000).catch(() => null);
    if (normalizeAccountEmail(status?.userStatus?.email) === email) return true;
    if (attempt < 11) await delay(350);
  }
  return false;
}

function getAccountVaultConfig() {
  const gemini = String(process.env.ANTIGRAVITY_GEMINI_DIR || '').trim() || join(homedir(), '.gemini');
  const cliFallback = join(gemini, 'antigravity-cli', 'antigravity-oauth-token');
  return {
    target: 'gemini:antigravity',
    unifiedTarget: 'gemini:antigravity-unified',
    unifiedFlagFile: join(gemini, 'antigravity-unified-session'),
    vault: join(
      process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'),
      'AntigravityUsageMonitor',
      'accounts.dpapi'
    ),
    statusFile: join(
      process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'),
      'AntigravityUsageMonitor',
      'switch-state.json'
    ),
    scriptPath: join(HERE, 'backend', 'account-credentials.ps1'),
    fallbacks: [
      join(gemini, 'jetski-standalone-oauth-token'),
      cliFallback,
    ],
    unifiedFallbacks: [
      join(gemini, 'jetski-standalone-oauth-token-unified'),
    ],
    cliFallback,
  };
}

let cachedPublicVaultState = null;
let cachedPublicVaultSig = '';

function computePublicVaultDiskSig(config) {
  try {
    const vStat = statSync(config.vault, { throwIfNoEntry: false });
    const sStat = config.statusFile ? statSync(config.statusFile, { throwIfNoEntry: false }) : null;
    return `${config.vault}|${vStat ? `${vStat.size}:${vStat.mtimeMs}` : '0'}|${sStat ? `${sStat.size}:${sStat.mtimeMs}` : '0'}`;
  } catch {
    return '';
  }
}

function recordKnownVaultSecurity(vaultPath, security) {
  if (!vaultPath) return;
  if (security?.enabled) {
    vaultSecurityByPath.set(vaultPath, { enabled: true, salt: String(security.salt || '') });
  } else {
    vaultSecurityByPath.delete(vaultPath);
  }
}

function cacheSanitizedVaultState(config, result) {
  const sig = computePublicVaultDiskSig(config);
  if (!sig || !result || !Array.isArray(result.accounts)) return;
  cachedPublicVaultSig = sig;
  cachedPublicVaultState = {
    accounts: [...result.accounts],
    selectedEmail: result.selectedEmail || '',
    quotas: result.quotas ? { ...result.quotas } : {},
    ...(result.security?.enabled
      ? { security: { enabled: true, salt: String(result.security.salt || '') } }
      : {}),
    ...(result.switchState ? { switchState: { ...result.switchState } } : {}),
  };
}

export async function warmAccountPublicListCache() {
  if (process.platform !== 'win32') return;
  await handleAccountCredentialAction({ action: 'list' }).catch(() => null);
}

function openStoredVaultCredential(storedRaw, email, vaultSecurity) {
  let jsonText = storedRaw;
  if (isEncryptedVaultCredential(storedRaw)) {
    const keyBuf = getUnlockedVaultSessionKey(vaultSecurity?.salt || '');
    if (!keyBuf) throw new Error('vaultLocked');
    jsonText = decryptVaultEntryCredential(storedRaw, keyBuf, email);
  } else if (vaultSecurity?.enabled && !isVaultSessionUnlocked(vaultSecurity)) {
    throw new Error('vaultLocked');
  }
  const normalized = normalizeAccountCredential(jsonText);
  if (!normalized) throw new Error('invalidCredential');
  const parsed = JSON.parse(normalized);
  if (!parsed.token.access_token) {
    const cached = transientAccessTokens.get(normalizeAccountEmail(email));
    if (
      cached &&
      cached.refreshToken === parsed.token.refresh_token &&
      Date.parse(cached.expiry) > Date.now() + 60_000
    ) {
      parsed.token.access_token = cached.accessToken;
      parsed.token.expiry = cached.expiry;
      if (cached.idToken && !parsed.id_token) parsed.id_token = cached.idToken;
    }
  }
  return parsed;
}

function sealVaultCredential(credentialObj, email, vaultSecurity) {
  const minJson = serializeVaultCredential(credentialObj);
  if (vaultSecurity?.enabled) {
    const keyBuf = getUnlockedVaultSessionKey(vaultSecurity.salt);
    if (!keyBuf) throw new Error('vaultLocked');
    return {
      stored: encryptVaultEntryCredential(minJson, keyBuf, email),
      vaultUnlocked: true,
      expectedSecuritySalt: String(vaultSecurity.salt),
    };
  }
  return { stored: minJson, vaultUnlocked: false, expectedSecuritySalt: '' };
}

export async function saveVerifiedAccountCredential(
  verified,
  { platform = process.platform, store = runWindowsCredentialStore } = {}
) {
  if (platform !== 'win32') throw new Error('unsupported');
  const email = normalizeAccountEmail(verified?.email);
  if (!email) throw new Error('credentialRejected');
  const config = getAccountVaultConfig();
  rememberTransientAccessToken(email, verified.credential);
  let activeSec = vaultSecurityByPath.get(config.vault) || null;
  if (!activeSec) {
    const listProbe = await store({ ...config, action: 'list', email: '' }).catch(() => null);
    if (listProbe?.security?.enabled) {
      recordKnownVaultSecurity(config.vault, listProbe.security);
      activeSec = listProbe.security;
    }
  }
  const sealed = sealVaultCredential(verified.credential, email, activeSec);
  const result = await store({
    ...config,
    action: 'save',
    email,
    credential: sealed.stored,
    ...(sealed.vaultUnlocked
      ? { vaultUnlocked: true, expectedSecuritySalt: sealed.expectedSecuritySalt }
      : {}),
  });
  if (!result || result.error) throw new Error(result?.error || 'storeFailed');
  if (store === runWindowsCredentialStore) {
    cacheSanitizedVaultState(config, result);
  }
  return {
    supported: true,
    accounts: (Array.isArray(result.accounts) ? result.accounts : [])
      .map(normalizeAccountEmail)
      .filter(Boolean),
    selectedEmail: normalizeAccountEmail(result.selectedEmail),
    quotas: result.quotas || {},
    savedEmail: email,
  };
}

export async function handleAccountCredentialAction(
  data,
  {
    platform = process.platform,
    store = runWindowsCredentialStore,
    rpc = callLsRpc,
    resolveCredential = resolveGoogleCredential,
    getQuota = retrieveCredentialQuota,
    login = accountLoginController,
    prepareHotSwitch = null,
  } = {}
) {
  if (platform !== 'win32') return { supported: false, accounts: [], error: 'unsupported' };
  const action = data?.action || 'list';
  if (!ALLOWED_ACTIONS.has(action)) return { error: 'invalidCredential' };
  const email = normalizeAccountEmail(data?.email);
  if (['switch', 'remove', 'quota'].includes(action) && !email) return { error: 'invalidEmail' };

  const config = getAccountVaultConfig();
  const useDiskSigCache = store === runWindowsCredentialStore;

  async function runStore(fields) {
    const result = await store({ ...config, ...fields });
    if (!result || result.error) throw new Error(result?.error || 'storeFailed');
    if (['list', 'read', 'readVault', 'writeVault', 'scheduleSwitch'].includes(fields.action)) {
      recordKnownVaultSecurity(config.vault, result.security);
    }
    if (useDiskSigCache) {
      if (fields.action === 'scheduleSwitch') {
        cachedPublicVaultState = null;
        cachedPublicVaultSig = '';
      } else if (['list', 'save', 'remove', 'saveQuota', 'writeVault', 'switch'].includes(fields.action)) {
        cacheSanitizedVaultState(config, result);
      }
    }
    return result;
  }

  function resolveKnownVaultSecurity() {
    if (useDiskSigCache && cachedPublicVaultState) {
      return cachedPublicVaultState.security || null;
    }
    return vaultSecurityByPath.get(config.vault) || null;
  }

  async function ensureUnlockedVaultContext() {
    if (useDiskSigCache && !cachedPublicVaultState) {
      await runStore({ action: 'list', email: '' });
    }
    const sec = resolveKnownVaultSecurity();
    if (sec?.enabled && !isVaultSessionUnlocked(sec)) {
      throw new Error('vaultLocked');
    }
    return sec;
  }

  function publicList(result) {
    const rawSwitchState = result.switchState;
    const switchAgeMs = rawSwitchState ? Date.now() - Number(rawSwitchState.updatedAt || 0) : Infinity;
    const stalled = rawSwitchState?.state === 'starting' && switchAgeMs > 120000;
    const expiredSwitchState =
      rawSwitchState && rawSwitchState.state !== 'starting' && switchAgeMs > 5 * 60 * 1000;
    const switchState = expiredSwitchState ? null : rawSwitchState;
    const sec = result.security?.enabled ? result.security : null;
    const cooldownSec = checkVaultUnlockCooldown();
    return {
      supported: true,
      accounts: (Array.isArray(result.accounts) ? result.accounts : [])
        .map(normalizeAccountEmail)
        .filter(Boolean),
      selectedEmail: expiredSwitchState ? '' : normalizeAccountEmail(result.selectedEmail),
      quotas: result.quotas || {},
      ...(sec || data?.includeSecurity
        ? {
            security: {
              enabled: Boolean(sec?.enabled),
              unlocked: isVaultSessionUnlocked(sec),
              ...(cooldownSec > 0 ? { cooldownSec } : {}),
            },
          }
        : {}),
      ...(login.getStatus() ? { login: login.getStatus() } : {}),
      ...(switchState
        ? {
            switchState: {
              email: normalizeAccountEmail(switchState.email),
              state:
                !stalled && ['starting', 'written', 'failed'].includes(switchState.state)
                  ? switchState.state
                  : 'failed',
              error: stalled
                ? 'switchStartFailed'
                : ACCOUNT_ERRORS.has(switchState.error)
                  ? switchState.error
                  : '',
            },
          }
        : {}),
    };
  }

  async function verifyCredentialObj(parsedObj, refresh = false) {
    let result;
    try {
      result = await resolveCredential(parsedObj, { refresh });
    } catch (error) {
      throw new Error(ACCOUNT_ERRORS.has(error?.message) ? error.message : 'oauthUnavailable');
    }
    result.email = normalizeAccountEmail(result.email);
    if (!result.email) throw new Error('credentialRejected');
    rememberTransientAccessToken(result.email, result.credential);
    return result;
  }

  async function verifyCredential(raw, refresh = false) {
    let normalized = normalizeAccountCredential(raw);
    if (!normalized && typeof raw === 'string' && raw.includes('client_id')) {
      const liveClients = await loadNativeOAuthClients().catch(() => []);
      if (liveClients.length > 0) {
        normalized = normalizeAccountCredential(raw, {
          allowedClientIds: liveClients.map((c) => c.id),
        });
      }
    }
    if (!normalized) throw new Error('invalidCredential');
    return verifyCredentialObj(JSON.parse(normalized), refresh);
  }

  try {
    if (action === 'list') {
      if (useDiskSigCache && cachedPublicVaultState) {
        const curSig = computePublicVaultDiskSig(config);
        if (curSig && curSig === cachedPublicVaultSig) {
          return publicList(cachedPublicVaultState);
        }
      }
      return publicList(await runStore({ action, email }));
    }

    if (action === 'setPassword') {
      const vaultData = await runStore({ action: 'readVault' });
      if (vaultData.security?.enabled) throw new Error('credentialChanged');
      const { security, keyBuf } = await createVaultSecurityMetadata(
        data?.newPassword ?? data?.password
      );
      try {
        const nextEntries = (Array.isArray(vaultData.entries) ? vaultData.entries : []).map((entry) => {
          const entryEmail = normalizeAccountEmail(entry?.email);
          if (!entryEmail) throw new Error('invalidEmail');
          const norm = normalizeAccountCredential(entry.credential);
          if (!norm) throw new Error('invalidCredential');
          const minJson = serializeVaultCredential(JSON.parse(norm));
          return {
            ...entry,
            email: entryEmail,
            credential: encryptVaultEntryCredential(minJson, keyBuf, entryEmail),
          };
        });
        const savedVault = await runStore({
          action: 'writeVault',
          entries: nextEntries,
          selectedEmail: vaultData.selectedEmail || '',
          security,
        });
        setUnlockedVaultSessionKey(security.salt, keyBuf);
        resetVaultUnlockFailures();
        return publicList(savedVault);
      } finally {
        keyBuf.fill(0);
      }
    }

    if (action === 'unlockVault') {
      const cooldownSec = checkVaultUnlockCooldown();
      if (cooldownSec > 0) {
        return { error: 'passwordRateLimited', retryAfterSec: cooldownSec };
      }
      const vaultData = await runStore({ action: 'readVault' });
      if (!vaultData.security?.enabled) {
        return publicList({
          accounts: (vaultData.entries || []).map((e) => e.email),
          selectedEmail: vaultData.selectedEmail || '',
          quotas: Object.fromEntries(
            (vaultData.entries || []).filter((e) => e?.quota).map((e) => [e.email, e.quota])
          ),
        });
      }
      let keyBuf = null;
      try {
        keyBuf = await verifyVaultPassword(data?.password, vaultData.security);
      } catch (err) {
        if (err?.message === 'wrongPassword') {
          const waitSec = recordVaultUnlockFailure();
          return waitSec > 0
            ? { error: 'passwordRateLimited', retryAfterSec: waitSec }
            : { error: 'wrongPassword' };
        }
        throw err;
      }
      try {
        const firstEnc = (vaultData.entries || []).find((e) =>
          isEncryptedVaultCredential(e?.credential)
        );
        if (firstEnc) {
          decryptVaultEntryCredential(firstEnc.credential, keyBuf, firstEnc.email);
        }
        setUnlockedVaultSessionKey(vaultData.security.salt, keyBuf);
        resetVaultUnlockFailures();
        return publicList({
          accounts: (vaultData.entries || []).map((e) => e.email),
          selectedEmail: vaultData.selectedEmail || '',
          quotas: Object.fromEntries(
            (vaultData.entries || []).filter((e) => e?.quota).map((e) => [e.email, e.quota])
          ),
          security: { enabled: true, salt: vaultData.security.salt },
        });
      } finally {
        keyBuf.fill(0);
      }
    }

    if (action === 'lockVault') {
      lockVaultSession();
      clearTransientAccessTokens();
      const curLogin = login.getStatus();
      if (curLogin?.id && curLogin.status === 'waiting') {
        login.cancel(curLogin.id);
      }
      return publicList(await runStore({ action: 'list', email: '' }));
    }

    if (action === 'changePassword') {
      const cooldownSec = checkVaultUnlockCooldown();
      if (cooldownSec > 0) {
        return { error: 'passwordRateLimited', retryAfterSec: cooldownSec };
      }
      if (!normalizeVaultPassword(data?.newPassword)) {
        throw new Error('invalidPassword');
      }
      const vaultData = await runStore({ action: 'readVault' });
      if (!vaultData.security?.enabled) throw new Error('notFound');
      let oldKeyBuf = null;
      try {
        oldKeyBuf = await verifyVaultPassword(data?.currentPassword, vaultData.security);
      } catch (err) {
        if (err?.message === 'wrongPassword') {
          const waitSec = recordVaultUnlockFailure();
          return waitSec > 0
            ? { error: 'passwordRateLimited', retryAfterSec: waitSec }
            : { error: 'wrongPassword' };
        }
        throw err;
      }
      resetVaultUnlockFailures();
      let newKeyBuf = null;
      try {
        const created = await createVaultSecurityMetadata(data.newPassword);
        newKeyBuf = created.keyBuf;
        const nextEntries = (vaultData.entries || []).map((entry) => {
          const entryEmail = normalizeAccountEmail(entry?.email);
          if (!entryEmail) throw new Error('invalidEmail');
          const plainJson = isEncryptedVaultCredential(entry.credential)
            ? decryptVaultEntryCredential(entry.credential, oldKeyBuf, entryEmail)
            : entry.credential;
          const norm = normalizeAccountCredential(plainJson);
          if (!norm) throw new Error('invalidCredential');
          const minJson = serializeVaultCredential(JSON.parse(norm));
          return {
            ...entry,
            email: entryEmail,
            credential: encryptVaultEntryCredential(minJson, newKeyBuf, entryEmail),
          };
        });
        const savedVault = await runStore({
          action: 'writeVault',
          entries: nextEntries,
          selectedEmail: vaultData.selectedEmail || '',
          security: created.security,
        });
        clearTransientAccessTokens();
        setUnlockedVaultSessionKey(created.security.salt, newKeyBuf);
        return publicList(savedVault);
      } finally {
        oldKeyBuf?.fill(0);
        newKeyBuf?.fill(0);
      }
    }

    if (action === 'disablePassword') {
      const cooldownSec = checkVaultUnlockCooldown();
      if (cooldownSec > 0) {
        return { error: 'passwordRateLimited', retryAfterSec: cooldownSec };
      }
      const vaultData = await runStore({ action: 'readVault' });
      if (!vaultData.security?.enabled) {
        return publicList({
          accounts: (vaultData.entries || []).map((e) => e.email),
          selectedEmail: vaultData.selectedEmail || '',
          quotas: Object.fromEntries(
            (vaultData.entries || []).filter((e) => e?.quota).map((e) => [e.email, e.quota])
          ),
        });
      }
      let oldKeyBuf = null;
      try {
        oldKeyBuf = await verifyVaultPassword(data?.currentPassword, vaultData.security);
      } catch (err) {
        if (err?.message === 'wrongPassword') {
          const waitSec = recordVaultUnlockFailure();
          return waitSec > 0
            ? { error: 'passwordRateLimited', retryAfterSec: waitSec }
            : { error: 'wrongPassword' };
        }
        throw err;
      }
      resetVaultUnlockFailures();
      try {
        const plainEntries = (vaultData.entries || []).map((entry) => {
          const entryEmail = normalizeAccountEmail(entry?.email);
          if (!entryEmail) throw new Error('invalidEmail');
          const plainJson = isEncryptedVaultCredential(entry.credential)
            ? decryptVaultEntryCredential(entry.credential, oldKeyBuf, entryEmail)
            : entry.credential;
          const norm = normalizeAccountCredential(plainJson);
          if (!norm) throw new Error('invalidCredential');
          return {
            ...entry,
            email: entryEmail,
            credential: serializeVaultCredential(JSON.parse(norm)),
          };
        });
        const savedVault = await runStore({
          action: 'writeVault',
          entries: plainEntries,
          selectedEmail: vaultData.selectedEmail || '',
          security: null,
        });
        lockVaultSession();
        clearTransientAccessTokens();
        return publicList(savedVault);
      } finally {
        oldKeyBuf?.fill(0);
      }
    }

    if (action === 'resetVault') {
      if (data?.confirmReset !== 'RESET') throw new Error('invalidCredential');
      lockVaultSession();
      clearTransientAccessTokens();
      resetVaultUnlockFailures();
      const curLogin = login.getStatus();
      if (curLogin?.id && curLogin.status === 'waiting') {
        login.cancel(curLogin.id);
      }
      const savedVault = await runStore({
        action: 'writeVault',
        entries: [],
        selectedEmail: '',
        security: null,
        clearStatus: true,
      });
      return publicList(savedVault);
    }

    if (action === 'loginStart') {
      await ensureUnlockedVaultContext();
      const session = await login.start(async (verified) => {
        const address = normalizeAccountEmail(verified.email);
        if (!address) throw new Error('credentialRejected');
        rememberTransientAccessToken(address, verified.credential);
        const activeSec = await ensureUnlockedVaultContext();
        const sealed = sealVaultCredential(verified.credential, address, activeSec);
        await runStore({
          action: 'save',
          email: address,
          credential: sealed.stored,
          ...(sealed.vaultUnlocked
            ? { vaultUnlocked: true, expectedSecuritySalt: sealed.expectedSecuritySalt }
            : {}),
        });
      }, data.language);
      return { supported: true, login: session };
    }

    if (action === 'loginStatus' || action === 'loginCancel') {
      const session = action === 'loginCancel' ? login.cancel(data.id) : login.getStatus(data.id);
      return {
        supported: true,
        login: session || { id: data.id, status: 'expired', error: 'loginExpired' },
      };
    }

    if (action === 'remove') {
      const activeSec = await ensureUnlockedVaultContext();
      clearTransientAccessTokens(email);
      removeAccountQuotaHistory(email);
      return publicList(
        await runStore({
          action,
          email,
          ...(activeSec?.enabled
            ? { vaultUnlocked: true, expectedSecuritySalt: String(activeSec.salt) }
            : {}),
        })
      );
    }
    if (action === 'save') {
      const activeSec = await ensureUnlockedVaultContext();
      const verified = await verifyCredential(data.credential, true);
      const sealed = sealVaultCredential(verified.credential, verified.email, activeSec);
      const updated = await runStore({
        action,
        email: verified.email,
        credential: sealed.stored,
        ...(sealed.vaultUnlocked
          ? { vaultUnlocked: true, expectedSecuritySalt: sealed.expectedSecuritySalt }
          : {}),
      });
      return {
        ...publicList(updated),
        savedEmail: verified.email,
        name: verified.name || '',
        picture: verified.picture || '',
      };
    }

    if (action === 'importBatch') {
      const activeSec = await ensureUnlockedVaultContext();
      let items = extractCredentialInputs(data?.credential);
      if (!items.length && typeof data?.credential === 'string' && data.credential.includes('client_id')) {
        const liveClients = await loadNativeOAuthClients().catch(() => []);
        if (liveClients.length > 0) {
          items = extractCredentialInputs(data.credential, {
            allowedClientIds: liveClients.map((c) => c.id),
          });
        }
      }
      if (!items.length) throw new Error('invalidCredential');
      const importedEmails = [];
      const importedProfiles = {};
      const errors = [];
      let lastStoreResult = null;
      for (let i = 0; i < items.length; i += 1) {
        try {
          const verified = await verifyCredential(items[i], true);
          const sealed = sealVaultCredential(verified.credential, verified.email, activeSec);
          lastStoreResult = await runStore({
            action: 'save',
            email: verified.email,
            credential: sealed.stored,
            ...(sealed.vaultUnlocked
              ? { vaultUnlocked: true, expectedSecuritySalt: sealed.expectedSecuritySalt }
              : {}),
          });
          if (!importedEmails.includes(verified.email)) {
            importedEmails.push(verified.email);
          }
          importedProfiles[verified.email] = {
            name: verified.name || '',
            picture: verified.picture || '',
          };
        } catch (err) {
          errors.push({
            index: i,
            error: ACCOUNT_ERRORS.has(err?.message) ? err.message : 'oauthUnavailable',
          });
        }
      }
      if (!importedEmails.length) {
        return {
          error: errors[0]?.error || 'invalidCredential',
          importedEmails: [],
          failedCount: errors.length,
          errors,
        };
      }
      return {
        ...publicList(lastStoreResult || {}),
        importedEmails,
        importedProfiles,
        failedCount: errors.length,
        errors,
      };
    }

    if (action === 'capture') {
      const activeSec = await ensureUnlockedVaultContext();
      const status = await rpc('GetUserStatus', {}, 2000).catch(() => null);
      const activeEmail = normalizeAccountEmail(status?.userStatus?.email);
      if (!activeEmail) throw new Error('noCurrentCredential');
      const currentRead = await runStore({ action: 'readCurrent' });
      const verified = await verifyCredential(currentRead.credential);
      if (verified.email !== activeEmail) throw new Error('identityMismatch');
      const capturedCredential =
        currentRead.slot === 'unified' && verified.credential?.unified !== true
          ? { ...verified.credential, unified: true }
          : verified.credential;
      const sealed = sealVaultCredential(capturedCredential, activeEmail, activeSec);
      const updated = await runStore({
        action: 'save',
        email: activeEmail,
        credential: sealed.stored,
        ...(sealed.vaultUnlocked
          ? { vaultUnlocked: true, expectedSecuritySalt: sealed.expectedSecuritySalt }
          : {}),
      });
      return {
        ...publicList(updated),
        savedEmail: activeEmail,
        name: verified.name || '',
        picture: verified.picture || '',
      };
    }

    const saved = await runStore({ action: 'read', email });
    const entrySec = saved.security || resolveKnownVaultSecurity();
    const openedObj = openStoredVaultCredential(saved.credential, email, entrySec);
    let verified = null;
    try {
      verified = await verifyCredentialObj(openedObj);
    } catch (verifyErr) {
      // Even if native OAuth client extraction is unavailable, isolated agy.exe can still refresh & query quota.
      if (action === 'quota' && verifyErr?.message === 'oauthClientUnavailable' && openedObj?.token?.refresh_token) {
        verified = { email, name: '', picture: '', credential: openedObj };
      } else {
        throw verifyErr;
      }
    }
    if (verified.email !== email) throw new Error('identityMismatch');

    const sealedCurrent = sealVaultCredential(verified.credential, email, entrySec);
    if (action === 'quota') {
      const tokenRotated =
        verified.credential.token.refresh_token !== openedObj.token.refresh_token;
      const unifiedChanged =
        Boolean(openedObj.unified) !== Boolean(verified.credential.unified);
      const legacyUnminimized =
        useDiskSigCache && !entrySec?.enabled && saved.credential !== sealedCurrent.stored;
      let expectedCredForQuota = saved.credential;
      if (tokenRotated || unifiedChanged || legacyUnminimized) {
        await runStore({
          action: 'save',
          email,
          credential: sealedCurrent.stored,
          expectedCredential: saved.credential,
          ...(sealedCurrent.vaultUnlocked
            ? { vaultUnlocked: true, expectedSecuritySalt: sealedCurrent.expectedSecuritySalt }
            : {}),
        });
        expectedCredForQuota = sealedCurrent.stored;
      }
      const quotaOut = await getQuota(verified.credential.token.access_token, {
        email,
        credential: verified.credential,
      });
      const cliRefreshedCred = quotaOut?.refreshedCredential || null;
      if (cliRefreshedCred?.token?.access_token && cliRefreshedCred?.token?.refresh_token) {
        rememberTransientAccessToken(email, cliRefreshedCred);
        if (cliRefreshedCred.token.refresh_token !== verified.credential.token.refresh_token) {
          const sealedRefreshed = sealVaultCredential(cliRefreshedCred, email, entrySec);
          await runStore({
            action: 'save',
            email,
            credential: sealedRefreshed.stored,
            expectedCredential: expectedCredForQuota,
            ...(sealedRefreshed.vaultUnlocked
              ? { vaultUnlocked: true, expectedSecuritySalt: sealedRefreshed.expectedSecuritySalt }
              : {}),
          });
          expectedCredForQuota = sealedRefreshed.stored;
        }
      }
      const pools = Array.isArray(quotaOut) ? quotaOut : quotaOut?.pools || [];
      const tierInfo = pools?.tierInfo || quotaOut?.tierInfo || null;
      const tier = pools?.tier || quotaOut?.tier || '';
      const tierId = tierInfo?.tierId || pools?.tierId || quotaOut?.tierId || '';
      const tierName =
        tierInfo?.tierName ||
        (typeof pools?.tierName === 'string' ? pools.tierName : '') ||
        quotaOut?.tierName ||
        '';
      const tierMeta = {
        ...(tier ? { tier } : {}),
        ...(tierId ? { tierId } : {}),
        ...(tierName ? { tierName } : {}),
        ...(tierInfo?.tierMultiplier ? { tierMultiplier: tierInfo.tierMultiplier } : {}),
      };
      const fetchedAt = Date.now();
      const quotaPayload = { pools, fetchedAt, ...tierMeta };
      await runStore({
        action: 'saveQuota',
        email,
        expectedCredential: expectedCredForQuota,
        quota: quotaPayload,
      });
      if (useDiskSigCache) {
        recordAccountQuotaSnapshot(email, pools, fetchedAt, { isActiveHost: false });
      }
      return {
        email,
        pools,
        fetchedAt,
        tier,
        tierId,
        tierName,
        ...(tierInfo?.tierMultiplier ? { tierMultiplier: tierInfo.tierMultiplier } : {}),
        ...(quotaOut?.source ? { quotaSource: quotaOut.source } : {}),
        name: verified.name || '',
        picture: verified.picture || '',
      };
    }

    let prevActiveEmail = normalizeAccountEmail(data?.activeEmail);
    if (!prevActiveEmail) {
      const liveStatus = await rpc('GetUserStatus', {}, 1500).catch(() => null);
      prevActiveEmail = normalizeAccountEmail(liveStatus?.userStatus?.email);
    }
    if (prevActiveEmail && prevActiveEmail !== email) {
      try {
        const existingPrev = await store({ ...config, action: 'read', email: prevActiveEmail });
        if (!existingPrev || existingPrev.error === 'notFound') {
          const currentHost = await store({ ...config, action: 'readCurrent' });
          if (currentHost?.credential) {
            const verifiedPrev = await verifyCredential(currentHost.credential);
            if (verifiedPrev.email === prevActiveEmail) {
              const prevCred =
                currentHost.slot === 'unified' && verifiedPrev.credential?.unified !== true
                  ? { ...verifiedPrev.credential, unified: true }
                  : verifiedPrev.credential;
              const sealedPrev = sealVaultCredential(prevCred, prevActiveEmail, entrySec);
              await runStore({
                action: 'save',
                email: prevActiveEmail,
                credential: sealedPrev.stored,
                ...(sealedPrev.vaultUnlocked
                  ? { vaultUnlocked: true, expectedSecuritySalt: sealedPrev.expectedSecuritySalt }
                  : {}),
              });
            }
          }
        }
      } catch {
        // Best-effort backup of active host login before switching away
      }
    }

    const isUnifiedTarget = verified.credential?.unified === true;
    const hostSwitchCredential = serializeHostCredential(verified.credential, {
      forHostSwitch: true,
    });
    if (data?.restart === true) {
      const updated = await runStore({
        action: 'scheduleSwitch',
        email,
        unified: isUnifiedTarget,
        credential: hostSwitchCredential,
        vaultCredential: sealedCurrent.stored,
        expectedCredential: saved.credential,
        ...(sealedCurrent.vaultUnlocked
          ? { vaultUnlocked: true, expectedSecuritySalt: sealedCurrent.expectedSecuritySalt }
          : {}),
      });
      return { ...publicList(updated), restarting: updated.scheduled === true };
    }
    const runHotSwitchPrep = async () => {
      if (typeof prepareHotSwitch !== 'function') return false;
      try {
        const prepRes = await Promise.race([
          Promise.resolve().then(() => prepareHotSwitch(email)),
          delay(1500).then(() => ({ ok: false, reason: 'timeout' })),
        ]);
        return prepRes?.ok === true;
      } catch {
        return false;
      }
    };
    const updated = await runStore({
      action: 'switch',
      email,
      unified: isUnifiedTarget,
      credential: hostSwitchCredential,
      vaultCredential: sealedCurrent.stored,
      expectedCredential: saved.credential,
    });
    const confirmed = await confirmHostCredential(email, rpc);
    await runHotSwitchPrep();
    return {
      ...publicList(updated),
      confirmed,
      name: verified.name || '',
      picture: verified.picture || '',
    };
  } catch (error) {
    return { error: ACCOUNT_ERRORS.has(error?.message) ? error.message : 'storeFailed' };
  }
}
