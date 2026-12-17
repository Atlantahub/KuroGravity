/** @fileoverview Google OAuth identity and quota queries for saved Antigravity credentials. */

import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, promises as fsPromises } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fetchGoogleAccount } from './account-http.mjs';
import { queryQuotaViaAgyCli } from './agy-cli-quota.mjs';
import { buildOfficialQuotaPools } from './quota-pools.mjs';

const OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const OAUTH_USER_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';
const OAUTH_SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/aicode',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/cclog',
  'https://www.googleapis.com/auth/experimentsandconfigs',
];
const OAUTH_SESSION_TTL_MS = 5 * 60 * 1000;
const CLOUD_CODE_HOSTS = [
  'daily-cloudcode-pa.googleapis.com',
  'cloudcode-pa.googleapis.com',
  'daily-cloudcode-pa.sandbox.googleapis.com',
];
const OAUTH_CLIENT_ID_RE = /^\d+-[\w-]+\.apps\.googleusercontent\.com$/;
const OAUTH_CLIENT_SECRET_RE = /^GOCSPX-[\w-]+$/;
// One-way SHA-256 digests of official Antigravity desktop OAuth client_ids (legacy consumer + 2.40+ unified)
// for synchronous allowlist & slot classification without embedding plaintext OAuth credentials in source control.
const LEGACY_OAUTH_CLIENT_ID_HASHES = Object.freeze(
  new Set(['bf00c418024ba6bf606ccdc37120976e41bc429dd1d46ecf16a729aa532626ea'])
);
const UNIFIED_OAUTH_CLIENT_ID_HASHES = Object.freeze(
  new Set(['69dee430c4e956f6b672b99a846566d6a86814999fc3b3b050697c0d65ea80c3'])
);
const OFFICIAL_OAUTH_CLIENT_ID_HASHES = Object.freeze(
  new Set([...LEGACY_OAUTH_CLIENT_ID_HASHES, ...UNIFIED_OAUTH_CLIENT_ID_HASHES])
);
const ACCOUNT_USER_AGENT = `antigravity/hub/4.3.0 (os_type=${process.platform === 'win32' ? 'windows' : process.platform}; arch=${process.arch === 'x64' ? 'amd64' : process.arch})`;
let nativeOAuthClients;
let cachedProxyUrl = null;
let cachedProxyAt = 0;

function parseProxyHostPort(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let picked = s;
  if (s.includes('=')) {
    const parts = s.split(';').map((p) => p.trim());
    const httpsPart = parts.find((p) => /^https=/i.test(p));
    const httpPart = parts.find((p) => /^http=/i.test(p));
    picked = (httpsPart || httpPart || '').replace(/^https?=/i, '').trim();
  }
  if (!picked || /^socks/i.test(picked)) return null;
  if (!/^https?:\/\//i.test(picked)) picked = `http://${picked}`;
  try {
    const u = new URL(picked);
    if (!u.hostname || !u.port) return null;
    return { host: u.hostname, port: Number(u.port) };
  } catch {
    return null;
  }
}

async function resolveHttpProxy() {
  const envRaw =
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    '';
  const fromEnv = parseProxyHostPort(envRaw);
  if (fromEnv) return fromEnv;
  if (process.platform !== 'win32') return null;

  const now = Date.now();
  if (now - cachedProxyAt < 30_000) return cachedProxyUrl;
  cachedProxyAt = now;
  cachedProxyUrl = await new Promise((resolve) => {
    const regExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
    execFile(
      regExe,
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
      { windowsHide: true, timeout: 1500 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        const enMatch = stdout.match(/ProxyEnable\s+REG_DWORD\s+0x([0-9a-f]+)/i);
        if (!enMatch || parseInt(enMatch[1], 16) !== 1) return resolve(null);
        const srvMatch = stdout.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i);
        resolve(srvMatch ? parseProxyHostPort(srvMatch[1]) : null);
      }
    );
  });
  return cachedProxyUrl;
}

async function proxyAwareFetch(urlStr, options = {}, _redirectDepth = 0) {
  const proxy = await resolveHttpProxy();
  if (!proxy) return fetch(urlStr, options);

  const target = new URL(urlStr);
  if (target.protocol !== 'https:') return fetch(urlStr, options);
  const method = String(options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };
  let bodyBuf = null;
  if (options.body !== undefined && options.body !== null) {
    if (options.body instanceof URLSearchParams) {
      bodyBuf = Buffer.from(options.body.toString(), 'utf8');
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    } else if (typeof options.body === 'string') {
      bodyBuf = Buffer.from(options.body, 'utf8');
    } else if (Buffer.isBuffer(options.body)) {
      bodyBuf = options.body;
    }
    if (bodyBuf) headers['Content-Length'] = String(bodyBuf.length);
  }

  const extSignal = options.signal || null;
  const response = await new Promise((resolve, reject) => {
    if (extSignal?.aborted) {
      const err = new Error('aborted');
      err.name = 'AbortError';
      return reject(err);
    }
    let settled = false;
    let activeSocket = null;
    let activeReq = null;
    const destroyActive = () => {
      try { activeReq?.destroy(); } catch {}
      try { activeSocket?.destroy(); } catch {}
      try { connectReq?.destroy(); } catch {}
    };
    const onAbort = () => {
      destroyActive();
      const err = new Error('aborted');
      err.name = 'AbortError';
      done(reject, err);
    };
    const done = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (extSignal) {
        try { extSignal.removeEventListener('abort', onAbort); } catch {}
      }
      fn(val);
    };
    if (extSignal) {
      extSignal.addEventListener('abort', onAbort, { once: true });
    }
    const timer = setTimeout(() => {
      destroyActive();
      done(reject, new Error('timeout'));
    }, 6500);

    const targetPort = Number(target.port || 443);
    const connectReq = http.request({
      host: proxy.host,
      port: proxy.port,
      method: 'CONNECT',
      path: `${target.hostname}:${targetPort}`,
      headers: { Host: `${target.hostname}:${targetPort}` },
    });

    connectReq.on('connect', (res, socket) => {
      activeSocket = socket;
      if (settled) {
        try { socket.destroy(); } catch {}
        return;
      }
      if (res.statusCode !== 200) {
        try { socket.destroy(); } catch {}
        return done(reject, new Error(`proxyConnect_${res.statusCode}`));
      }
      const req = https.request(
        {
          socket,
          servername: target.hostname,
          hostname: target.hostname,
          port: targetPort,
          path: `${target.pathname}${target.search}`,
          method,
          headers: { Host: target.host, ...headers },
        },
        (resp) => {
          const chunks = [];
          resp.on('data', (c) => chunks.push(c));
          resp.on('end', () => {
            const rawBuf = Buffer.concat(chunks);
            const text = rawBuf.toString('utf8');
            const status = Number(resp.statusCode || 0);
            const rawHeaders = resp.headers || {};
            const respHeaders = {
              ...rawHeaders,
              get(name) {
                const k = String(name || '').toLowerCase();
                const val = rawHeaders[k];
                return Array.isArray(val) ? val.join(', ') : val ?? null;
              },
            };
            done(resolve, {
              ok: status >= 200 && status < 300,
              status,
              headers: respHeaders,
              arrayBuffer: async () =>
                rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength),
              text: async () => text,
              json: async () => JSON.parse(text),
            });
          });
          resp.on('error', (err) => {
            destroyActive();
            done(reject, err);
          });
        }
      );
      activeReq = req;
      req.on('error', (err) => {
        destroyActive();
        done(reject, err);
      });
      if (bodyBuf) req.write(bodyBuf);
      req.end();
    });
    connectReq.on('error', (err) => {
      destroyActive();
      done(reject, err);
    });
    connectReq.end();
  });

  if (
    options.redirect !== 'manual' &&
    _redirectDepth < 3 &&
    [301, 302, 303, 307, 308].includes(response.status)
  ) {
    const loc = response.headers?.get?.('location');
    if (loc) {
      const nextUrl = new URL(loc, urlStr);
      if (nextUrl.protocol === 'https:') {
        const nextMethod = response.status === 303 || ((response.status === 301 || response.status === 302) && method === 'POST') ? 'GET' : method;
        const nextOpts = nextMethod === 'GET' ? { ...options, method: 'GET', body: undefined } : options;
        return proxyAwareFetch(nextUrl.toString(), nextOpts, _redirectDepth + 1);
      }
    }
  }
  return response;
}

const RDATA_ID_SUFFIX = Buffer.from('.apps.googleusercontent.com', 'ascii');
const RDATA_SECRET_PREFIX = Buffer.from('GOCSPX-', 'ascii');
const RDATA_SCAN_CHUNK_BYTES = 4 * 1024 * 1024;
const RDATA_SCAN_OVERLAP_BYTES = 160;

let nativeOAuthClientsPromise = null;
const discoveredAllowedClientIds = new Set();

function sha256Hex(value) {
  return createHash('sha256').update(String(value || ''), 'utf8').digest('hex');
}

function isOfficialOAuthClientId(clientId) {
  return Boolean(clientId) && OFFICIAL_OAUTH_CLIENT_ID_HASHES.has(sha256Hex(clientId));
}

function isLegacyOfficialOAuthClientId(clientId) {
  return Boolean(clientId) && LEGACY_OAUTH_CLIENT_ID_HASHES.has(sha256Hex(clientId));
}

export function isUnifiedOAuthClientId(clientId) {
  return Boolean(clientId) && UNIFIED_OAUTH_CLIENT_ID_HASHES.has(sha256Hex(clientId));
}

function sortNativeOAuthClients(clients) {
  const rank = (clientId) => {
    if (isLegacyOfficialOAuthClientId(clientId)) return 2;
    if (isUnifiedOAuthClientId(clientId)) return 1;
    return 0;
  };
  return [...clients].sort((a, b) => rank(b?.id) - rank(a?.id));
}

function parsePeTextAndRdata(headerBuf) {
  if (!Buffer.isBuffer(headerBuf) || headerBuf.length < 64) return null;
  const pe = headerBuf.readUInt16LE(0) === 0x5a4d ? headerBuf.readUInt32LE(60) : 0;
  if (!pe || pe + 24 > headerBuf.length || headerBuf.readUInt32LE(pe) !== 0x4550 || headerBuf.readUInt16LE(pe + 4) !== 0x8664) {
    return null;
  }
  const count = headerBuf.readUInt16LE(pe + 6);
  const table = pe + 24 + headerBuf.readUInt16LE(pe + 20);
  if (table + count * 40 > headerBuf.length) return null;

  let text = null;
  let rodata = null;
  for (let i = 0; i < count; i += 1) {
    const offset = table + i * 40;
    const name = headerBuf.toString('ascii', offset, offset + 8).replace(/\0+$/, '');
    const section = {
      name,
      rva: headerBuf.readUInt32LE(offset + 12),
      size: headerBuf.readUInt32LE(offset + 16),
      start: headerBuf.readUInt32LE(offset + 20),
    };
    if (name === '.text') text = section;
    else if (name === '.rdata') rodata = section;
  }
  return text && rodata ? { text, rodata } : null;
}

// Parse `mov qword ptr [baseReg + disp8], imm32` for any x64 GP base register (RAX..R15).
function parseMovMemDisp8Imm32(buf, pos) {
  if (pos < 0 || pos + 8 > buf.length) return null;
  const rex = buf[pos];
  if ((rex !== 0x48 && rex !== 0x49) || buf[pos + 1] !== 0xc7) return null;
  const modrm = buf[pos + 2];
  if (modrm < 0x40 || modrm > 0x47) return null;
  const baseHigh = rex & 1;
  const rm = modrm & 7;
  if (rm === 4) {
    if (pos + 9 > buf.length || buf[pos + 3] !== 0x24) return null;
    return {
      baseReg: (baseHigh << 3) | 4,
      disp8: buf[pos + 4],
      imm32: buf.readUInt32LE(pos + 5),
      length: 9,
    };
  }
  return {
    baseReg: (baseHigh << 3) | rm,
    disp8: buf[pos + 3],
    imm32: buf.readUInt32LE(pos + 4),
    length: 8,
  };
}

// Parse `lea reg64, [rip + disp32]` for any x64 GP destination register (RAX..R15).
function parseLeaRipRel(buf, pos, textRva) {
  if (pos < 0 || pos + 7 > buf.length) return null;
  const rex = buf[pos];
  if ((rex !== 0x48 && rex !== 0x4c) || buf[pos + 1] !== 0x8d) return null;
  const modrm = buf[pos + 2];
  if ((modrm & 0xc7) !== 0x05) return null;
  const disp32 = buf.readInt32LE(pos + 3);
  const regHigh = (rex & 0x04) ? 1 : 0;
  return {
    reg: (regHigh << 3) | ((modrm >> 3) & 7),
    targetRva: textRva + pos + 7 + disp32,
    length: 7,
  };
}

// Match `mov [baseReg], srcReg` (used right after loading the ClientID pointer).
function matchMovBaseZeroReg(buf, pos, baseReg, srcReg) {
  if (pos < 0 || pos + 3 > buf.length) return 0;
  const baseLow = baseReg & 7;
  const baseHigh = (baseReg >> 3) & 1;
  const srcLow = srcReg & 7;
  const srcHigh = (srcReg >> 3) & 1;
  const expectedRex = 0x48 | (srcHigh << 2) | baseHigh;
  if (buf[pos] !== expectedRex || buf[pos + 1] !== 0x89) return 0;
  if (baseLow === 4) {
    if (pos + 4 <= buf.length && buf[pos + 2] === ((srcLow << 3) | 4) && buf[pos + 3] === 0x24) {
      return 4;
    }
    return 0;
  }
  if (baseLow === 5) {
    if (pos + 4 <= buf.length && buf[pos + 2] === (0x40 | (srcLow << 3) | 5) && buf[pos + 3] === 0x00) {
      return 4;
    }
    return 0;
  }
  return buf[pos + 2] === ((srcLow << 3) | baseLow) ? 3 : 0;
}

// Go's x64 OAuth config initializer stores ClientID and ClientSecret as two consecutive pointer/length pairs
// regardless of which GP registers the Go compiler allocates (e.g., RCX in <=2.38, RDX/R8 in 2.39+).
function scanGoOAuthInitializerMatches(machineCode, textRva, rodata) {
  const matches = [];
  for (
    let opPos = machineCode.indexOf(0xc7, 1);
    opPos >= 1 && opPos + 28 <= machineCode.length;
    opPos = machineCode.indexOf(0xc7, opPos + 1)
  ) {
    const i = opPos - 1;
    const movId = parseMovMemDisp8Imm32(machineCode, i);
    if (!movId || movId.disp8 !== 0x08 || movId.imm32 < 30 || movId.imm32 > 120) {
      continue;
    }
    const leaId = parseLeaRipRel(machineCode, i + movId.length, textRva);
    if (!leaId) continue;
    const idLen = movId.imm32;
    const idOffset = leaId.targetRva - rodata.rva;
    if (idOffset < 0 || idOffset + idLen > rodata.size) continue;

    const afterLeaId = i + movId.length + leaId.length;
    const movPtrLen = matchMovBaseZeroReg(machineCode, afterLeaId, movId.baseReg, leaId.reg);
    let movSec = null;
    let movSecPos = -1;
    if (movPtrLen > 0) {
      const candidate = parseMovMemDisp8Imm32(machineCode, afterLeaId + movPtrLen);
      if (candidate && candidate.baseReg === movId.baseReg && candidate.disp8 === 0x18) {
        movSec = candidate;
        movSecPos = afterLeaId + movPtrLen;
      }
    }
    if (!movSec) {
      const searchEnd = Math.min(machineCode.length - 15, afterLeaId + 24);
      for (let p = afterLeaId + 2; p <= searchEnd; p += 1) {
        const candidate = parseMovMemDisp8Imm32(machineCode, p);
        if (candidate && candidate.baseReg === movId.baseReg && candidate.disp8 === 0x18) {
          movSec = candidate;
          movSecPos = p;
          break;
        }
      }
    }
    if (!movSec || movSec.imm32 < 16 || movSec.imm32 > 100) continue;

    const leaSec = parseLeaRipRel(machineCode, movSecPos + movSec.length, textRva);
    if (!leaSec) continue;
    const secretLen = movSec.imm32;
    const secretOffset = leaSec.targetRva - rodata.rva;
    if (secretOffset < 0 || secretOffset + secretLen > rodata.size) continue;

    matches.push({ idOffset, idLen, secretOffset, secretLen });
  }
  return matches;
}

function isAsciiOAuthChar(byte) {
  return (
    (byte >= 0x30 && byte <= 0x39) ||
    (byte >= 0x41 && byte <= 0x5a) ||
    (byte >= 0x61 && byte <= 0x7a) ||
    byte === 0x2d ||
    byte === 0x5f
  );
}

// Inspect immediate string-length stores/moves near a `lea reg, [rip+disp32]` xref to recover Go string length.
function inferNearbyGoStringLen(textBuf, leaPos, minLen = 20, maxLen = 64) {
  const start = Math.max(0, leaPos - 28);
  const end = Math.min(textBuf.length, leaPos + 28);
  let bestLen = 0;
  let bestDist = Infinity;
  const record = (pos, val) => {
    if (val < minLen || val > maxLen) return;
    const dist = Math.abs(pos - leaPos);
    if (dist < bestDist) {
      bestDist = dist;
      bestLen = val;
    }
  };
  for (let p = start; p < end; p += 1) {
    if (p >= leaPos && p < leaPos + 7) continue;
    const b0 = textBuf[p];
    if (b0 === 0x48 || b0 === 0x49) {
      if (p + 7 <= end && textBuf[p + 1] === 0xc7) {
        const modrm = textBuf[p + 2];
        const mod = (modrm >> 6) & 3;
        const reg = (modrm >> 3) & 7;
        const rm = modrm & 7;
        if (reg === 0) {
          const sib = rm === 4 ? 1 : 0;
          if (mod === 0 && rm !== 5 && p + 7 + sib <= end) {
            record(p, textBuf.readUInt32LE(p + 3 + sib));
          } else if (mod === 1 && p + 8 + sib <= end) {
            record(p, textBuf.readUInt32LE(p + 4 + sib));
          } else if (mod === 2 && p + 11 + sib <= end) {
            record(p, textBuf.readUInt32LE(p + 7 + sib));
          }
        }
      }
    } else if (b0 >= 0xb8 && b0 <= 0xbf && p + 5 <= end) {
      record(p, textBuf.readUInt32LE(p + 1));
    } else if (b0 === 0x41 && p + 6 <= end && textBuf[p + 1] >= 0xb8 && textBuf[p + 1] <= 0xbf) {
      record(p, textBuf.readUInt32LE(p + 2));
    }
  }
  return bestLen;
}

function findEnclosingIdRegion(idRegions, rdataOffset) {
  let lo = 0;
  let hi = idRegions.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (idRegions[mid].suffixStart <= rdataOffset) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  if (lo < idRegions.length && rdataOffset >= idRegions[lo].minStart) {
    return idRegions[lo];
  }
  return null;
}

// Compiler-agnostic fallback: locate `.apps.googleusercontent.com` & `GOCSPX-` anchors in `.rdata`,
// resolve exact Go string starts via RIP-relative `lea` xrefs in `.text`, and pair nearby xrefs.
async function scanGoOAuthClientsByXref(textBuf, textRva, rodata, readRdataChunk) {
  const idRegions = [];
  const secretByRva = new Map();
  const seenSuffixOffsets = new Set();

  for (let pos = 0; pos < rodata.size; pos += RDATA_SCAN_CHUNK_BYTES) {
    const winStart = Math.max(0, pos - RDATA_SCAN_OVERLAP_BYTES);
    const winEnd = Math.min(rodata.size, pos + RDATA_SCAN_CHUNK_BYTES + RDATA_SCAN_OVERLAP_BYTES);
    const chunk = await readRdataChunk(winStart, winEnd - winStart);
    if (!chunk || !chunk.length) continue;

    for (
      let hit = chunk.indexOf(RDATA_ID_SUFFIX, 0);
      hit >= 0;
      hit = chunk.indexOf(RDATA_ID_SUFFIX, hit + 1)
    ) {
      const suffixStart = winStart + hit;
      if (seenSuffixOffsets.has(suffixStart)) continue;
      seenSuffixOffsets.add(suffixStart);
      idRegions.push({
        minStart: Math.max(0, suffixStart - 96),
        suffixStart,
        suffixEnd: suffixStart + RDATA_ID_SUFFIX.length,
      });
    }

    for (
      let hit = chunk.indexOf(RDATA_SECRET_PREFIX, 0);
      hit >= 0;
      hit = chunk.indexOf(RDATA_SECRET_PREFIX, hit + 1)
    ) {
      const secStart = winStart + hit;
      let scanEnd = hit + RDATA_SECRET_PREFIX.length;
      const limit = Math.min(chunk.length, hit + 96);
      while (scanEnd < limit && isAsciiOAuthChar(chunk[scanEnd])) {
        scanEnd += 1;
      }
      const rawMax = chunk.toString('ascii', hit, scanEnd);
      if (rawMax.length >= 20) {
        const rva = rodata.rva + secStart;
        const prev = secretByRva.get(rva);
        if (!prev || rawMax.length > prev.rawMax.length) {
          secretByRva.set(rva, { offset: secStart, rawMax });
        }
      }
    }
  }

  if (!idRegions.length || !secretByRva.size) return [];
  idRegions.sort((a, b) => a.suffixStart - b.suffixStart);

  const idXrefs = [];
  const secXrefs = [];
  for (
    let opPos = textBuf.indexOf(0x8d, 1);
    opPos >= 1 && opPos + 6 <= textBuf.length;
    opPos = textBuf.indexOf(0x8d, opPos + 1)
  ) {
    const lea = parseLeaRipRel(textBuf, opPos - 1, textRva);
    if (!lea) continue;
    const rdataOff = lea.targetRva - rodata.rva;
    if (rdataOff < 0 || rdataOff >= rodata.size) continue;

    const secEntry = secretByRva.get(lea.targetRva);
    if (secEntry) {
      secXrefs.push({
        textPos: opPos - 1,
        entry: secEntry,
        guessedLen: inferNearbyGoStringLen(textBuf, opPos - 1, 20, Math.min(64, secEntry.rawMax.length)),
      });
      continue;
    }

    const region = findEnclosingIdRegion(idRegions, rdataOff);
    if (region) {
      idXrefs.push({
        textPos: opPos - 1,
        offset: rdataOff,
        endOffset: region.suffixEnd,
      });
    }
  }

  if (!idXrefs.length || !secXrefs.length) return [];

  const resolvedIds = new Map();
  for (const x of idXrefs) {
    const key = `${x.offset}:${x.endOffset}`;
    if (resolvedIds.has(key)) continue;
    const len = x.endOffset - x.offset;
    if (len < 30 || len > 120) {
      resolvedIds.set(key, '');
      continue;
    }
    const slice = await readRdataChunk(x.offset, len);
    const id = slice ? slice.toString('ascii') : '';
    resolvedIds.set(key, OAUTH_CLIENT_ID_RE.test(id) ? id : '');
  }

  const clients = new Map();
  for (const ix of idXrefs) {
    const id = resolvedIds.get(`${ix.offset}:${ix.endOffset}`);
    if (!id) continue;
    let bestSec = null;
    let bestDist = 1025;
    for (const sx of secXrefs) {
      const dist = Math.abs(sx.textPos - ix.textPos);
      if (dist < bestDist) {
        bestDist = dist;
        bestSec = sx;
      }
    }
    if (!bestSec) continue;
    const rawMax = bestSec.entry.rawMax;
    const secLen =
      bestSec.guessedLen >= 20 && bestSec.guessedLen <= rawMax.length
        ? bestSec.guessedLen
        : rawMax.length <= 48
          ? rawMax.length
          : 35;
    const secret = rawMax.slice(0, secLen);
    if (OAUTH_CLIENT_SECRET_RE.test(secret)) {
      clients.set(id, { id, secret });
    }
  }
  return Array.from(clients.values());
}

function scanGoOAuthClientsByXrefSync(binary, textBuf, textRva, rodata) {
  const rdataSlice = binary.subarray(rodata.start, rodata.start + rodata.size);
  const idRegions = [];
  const secretByRva = new Map();

  for (
    let hit = rdataSlice.indexOf(RDATA_ID_SUFFIX, 0);
    hit >= 0;
    hit = rdataSlice.indexOf(RDATA_ID_SUFFIX, hit + 1)
  ) {
    idRegions.push({
      minStart: Math.max(0, hit - 96),
      suffixStart: hit,
      suffixEnd: hit + RDATA_ID_SUFFIX.length,
    });
  }
  for (
    let hit = rdataSlice.indexOf(RDATA_SECRET_PREFIX, 0);
    hit >= 0;
    hit = rdataSlice.indexOf(RDATA_SECRET_PREFIX, hit + 1)
  ) {
    let scanEnd = hit + RDATA_SECRET_PREFIX.length;
    const limit = Math.min(rdataSlice.length, hit + 96);
    while (scanEnd < limit && isAsciiOAuthChar(rdataSlice[scanEnd])) {
      scanEnd += 1;
    }
    const rawMax = rdataSlice.toString('ascii', hit, scanEnd);
    if (rawMax.length >= 20) {
      secretByRva.set(rodata.rva + hit, { offset: hit, rawMax });
    }
  }
  if (!idRegions.length || !secretByRva.size) return [];

  const idXrefs = [];
  const secXrefs = [];
  for (
    let opPos = textBuf.indexOf(0x8d, 1);
    opPos >= 1 && opPos + 6 <= textBuf.length;
    opPos = textBuf.indexOf(0x8d, opPos + 1)
  ) {
    const lea = parseLeaRipRel(textBuf, opPos - 1, textRva);
    if (!lea) continue;
    const rdataOff = lea.targetRva - rodata.rva;
    if (rdataOff < 0 || rdataOff >= rodata.size) continue;
    const secEntry = secretByRva.get(lea.targetRva);
    if (secEntry) {
      secXrefs.push({
        textPos: opPos - 1,
        entry: secEntry,
        guessedLen: inferNearbyGoStringLen(textBuf, opPos - 1, 20, Math.min(64, secEntry.rawMax.length)),
      });
      continue;
    }
    const region = findEnclosingIdRegion(idRegions, rdataOff);
    if (region) {
      idXrefs.push({ textPos: opPos - 1, offset: rdataOff, endOffset: region.suffixEnd });
    }
  }
  if (!idXrefs.length || !secXrefs.length) return [];

  const clients = new Map();
  for (const ix of idXrefs) {
    const len = ix.endOffset - ix.offset;
    if (len < 30 || len > 120) continue;
    const id = rdataSlice.toString('ascii', ix.offset, ix.endOffset);
    if (!OAUTH_CLIENT_ID_RE.test(id)) continue;
    let bestSec = null;
    let bestDist = 1025;
    for (const sx of secXrefs) {
      const dist = Math.abs(sx.textPos - ix.textPos);
      if (dist < bestDist) {
        bestDist = dist;
        bestSec = sx;
      }
    }
    if (!bestSec) continue;
    const rawMax = bestSec.entry.rawMax;
    const secLen =
      bestSec.guessedLen >= 20 && bestSec.guessedLen <= rawMax.length
        ? bestSec.guessedLen
        : rawMax.length <= 48
          ? rawMax.length
          : 35;
    const secret = rawMax.slice(0, secLen);
    if (OAUTH_CLIENT_SECRET_RE.test(secret)) {
      clients.set(id, { id, secret });
    }
  }
  return Array.from(clients.values());
}

export function extractNativeOAuthClients(binary) {
  const sections = parsePeTextAndRdata(binary);
  if (!sections) return [];
  const { text, rodata } = sections;
  if (text.start + text.size > binary.length || rodata.start + rodata.size > binary.length) {
    return [];
  }
  const machineCode = binary.subarray(text.start, text.start + text.size);
  const clients = new Map();
  for (const m of scanGoOAuthInitializerMatches(machineCode, text.rva, rodata)) {
    const id = binary.toString('ascii', rodata.start + m.idOffset, rodata.start + m.idOffset + m.idLen);
    const secret = binary.toString('ascii', rodata.start + m.secretOffset, rodata.start + m.secretOffset + m.secretLen);
    if (OAUTH_CLIENT_ID_RE.test(id) && OAUTH_CLIENT_SECRET_RE.test(secret)) {
      clients.set(id, { id, secret });
    }
  }
  const hasOfficial = Array.from(clients.keys()).some(isOfficialOAuthClientId);
  if (clients.size === 0 || !hasOfficial) {
    for (const c of scanGoOAuthClientsByXrefSync(binary, machineCode, text.rva, rodata)) {
      if (!clients.has(c.id)) clients.set(c.id, c);
    }
  }
  return sortNativeOAuthClients(Array.from(clients.values()).reverse());
}

async function extractNativeOAuthClientsFromFile(filePath) {
  if (typeof fsPromises === 'undefined' || typeof fsPromises?.open !== 'function') {
    return [];
  }
  let handle = null;
  try {
    handle = await fsPromises.open(filePath, 'r');
    const st = await handle.stat();
    if (!st.isFile() || st.size < 64) return [];
    const headerLen = Math.min(4096, st.size);
    const headerBuf = Buffer.alloc(headerLen);
    await handle.read(headerBuf, 0, headerLen, 0);
    const sections = parsePeTextAndRdata(headerBuf);
    if (!sections) return [];
    const { text, rodata } = sections;
    if (text.start + text.size > st.size || rodata.start + rodata.size > st.size) {
      return [];
    }
    // Read only .text into memory and fetch matching <=120B literals directly from .rdata on demand.
    const textBuf = Buffer.allocUnsafe(text.size);
    let offset = 0;
    while (offset < text.size) {
      const { bytesRead } = await handle.read(textBuf, offset, text.size - offset, text.start + offset);
      if (bytesRead <= 0) return [];
      offset += bytesRead;
    }
    const matches = scanGoOAuthInitializerMatches(textBuf, text.rva, rodata);
    const clients = new Map();
    for (const m of matches) {
      const idBuf = Buffer.allocUnsafe(m.idLen);
      const secBuf = Buffer.allocUnsafe(m.secretLen);
      const [idRead, secRead] = await Promise.all([
        handle.read(idBuf, 0, m.idLen, rodata.start + m.idOffset),
        handle.read(secBuf, 0, m.secretLen, rodata.start + m.secretOffset),
      ]);
      if (idRead.bytesRead !== m.idLen || secRead.bytesRead !== m.secretLen) continue;
      const id = idBuf.toString('ascii');
      const secret = secBuf.toString('ascii');
      if (OAUTH_CLIENT_ID_RE.test(id) && OAUTH_CLIENT_SECRET_RE.test(secret)) {
        clients.set(id, { id, secret });
      }
    }
    const hasOfficial = Array.from(clients.keys()).some(isOfficialOAuthClientId);
    if (clients.size === 0 || !hasOfficial) {
      const fallbackClients = await scanGoOAuthClientsByXref(
        textBuf,
        text.rva,
        rodata,
        async (rdataOff, len) => {
          const buf = Buffer.allocUnsafe(len);
          let got = 0;
          while (got < len) {
            const { bytesRead } = await handle.read(buf, got, len - got, rodata.start + rdataOff + got);
            if (bytesRead <= 0) break;
            got += bytesRead;
          }
          return got === len ? buf : buf.subarray(0, got);
        }
      );
      for (const c of fallbackClients) {
        if (!clients.has(c.id)) clients.set(c.id, c);
      }
    }
    return sortNativeOAuthClients(Array.from(clients.values()).reverse());
  } catch {
    return [];
  } finally {
    await handle?.close?.().catch(() => {});
  }
}

export function collectNativeOAuthBinaryCandidates({
  env = process.env,
  homeDir = homedir(),
  existsFn = existsSync,
} = {}) {
  const seen = new Set();
  const candidates = [];
  const add = (filePath) => {
    const clean = String(filePath || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(clean);
  };
  const addFromInstallRoot = (installRoot) => {
    if (!installRoot) return;
    add(join(installRoot, 'resources', 'bin', 'language_server.exe'));
    add(join(installRoot, 'resources', 'app', 'extensions', 'antigravity', 'bin', 'language_server_windows_x64.exe'));
  };

  add(env?.ANTIGRAVITY_LS_BIN);
  const hints = [
    env?.USAGE_MONITOR_HOST_EXE,
    env?.ANTIGRAVITY_AGENTAPI_EXE,
    env?.CHROME_DEVTOOLS_MCP_JS,
  ];
  for (const rawHint of hints) {
    const hint = String(rawHint || '').trim();
    if (!hint) continue;
    const leaf = basename(hint).toLowerCase();
    if (/^(?:language_server.*|agy)\.exe$/i.test(leaf)) {
      add(hint);
      continue;
    }
    if (/\.exe$/i.test(leaf)) {
      addFromInstallRoot(dirname(hint));
    }
    let cur = hint;
    for (let depth = 0; depth < 8 && cur && dirname(cur) !== cur; depth += 1) {
      if (basename(cur).toLowerCase() === 'resources') {
        addFromInstallRoot(dirname(cur));
        break;
      }
      cur = dirname(cur);
    }
  }

  const localAppData = String(env?.LOCALAPPDATA || '').trim() || join(homeDir, 'AppData', 'Local');
  const programFiles = String(env?.ProgramFiles || '').trim() || 'C:\\Program Files';
  const geminiBase = String(env?.ANTIGRAVITY_GEMINI_DIR || '').trim() || join(homeDir, '.gemini');
  addFromInstallRoot(join(localAppData, 'Programs', 'Antigravity'));
  addFromInstallRoot(join(localAppData, 'Programs', 'Antigravity IDE'));
  addFromInstallRoot(join(programFiles, 'Antigravity'));
  addFromInstallRoot(join(programFiles, 'Antigravity IDE'));
  add(join(localAppData, 'agy', 'bin', 'agy.exe'));
  add(join(geminiBase, 'bin', 'agy.exe'));

  if (typeof existsFn !== 'function') return candidates;
  return candidates.filter((p) => {
    try {
      return Boolean(existsFn(p));
    } catch {
      return false;
    }
  });
}

function discoverRunningOAuthBinaryPaths() {
  if (process.platform !== 'win32' || typeof execFile !== 'function') {
    return Promise.resolve([]);
  }
  const shell = join(
    process.env.SystemRoot || 'C:/Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  );
  const cmd =
    "Get-CimInstance Win32_Process -Filter \"Name LIKE 'language_server%' OR Name LIKE 'agy%'\" | Select-Object -ExpandProperty ExecutablePath -Unique";
  return new Promise((resolve) => {
    execFile(
      shell,
      ['-NoProfile', '-NonInteractive', '-Command', cmd],
      { windowsHide: true, timeout: 3000, encoding: 'utf8' },
      (err, stdout) => {
        if (err || !stdout) {
          resolve([]);
          return;
        }
        const paths = String(stdout)
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((p) => /^(?:language_server.*|agy)\.exe$/i.test(basename(p)));
        resolve(paths);
      }
    );
  });
}

function rememberDiscoveredClients(clients) {
  for (const client of clients) {
    if (client?.id) discoveredAllowedClientIds.add(client.id);
  }
  return Object.freeze(clients.map((c) => Object.freeze({ id: c.id, secret: c.secret })));
}

export async function loadNativeOAuthClients(options = undefined) {
  const customRun = Boolean(options && Object.keys(options).length > 0);
  const env = options?.env ?? process.env;
  const overrideId = String(env?.USAGE_MONITOR_OAUTH_CLIENT_ID || '').trim();
  const overrideSecret = String(env?.USAGE_MONITOR_OAUTH_CLIENT_SECRET || '').trim();
  if (OAUTH_CLIENT_ID_RE.test(overrideId) && OAUTH_CLIENT_SECRET_RE.test(overrideSecret)) {
    return rememberDiscoveredClients([{ id: overrideId, secret: overrideSecret }]);
  }

  const runLoad = async () => {
    const extractFromFileFn = options?.extractFromFileFn || extractNativeOAuthClientsFromFile;
    const discoverRunningFn = options?.discoverRunningFn || discoverRunningOAuthBinaryPaths;
    const candidates = collectNativeOAuthBinaryCandidates({
      env,
      homeDir: options?.homeDir ?? homedir(),
      existsFn: options?.existsFn ?? existsSync,
    });
    const tried = new Set();
    for (const filePath of candidates) {
      tried.add(filePath.toLowerCase());
      const clients = await extractFromFileFn(filePath);
      if (Array.isArray(clients) && clients.length > 0) {
        return rememberDiscoveredClients(clients);
      }
    }
    const runningPaths = await discoverRunningFn().catch(() => []);
    for (const filePath of runningPaths) {
      const key = String(filePath || '').trim().toLowerCase();
      if (!key || tried.has(key)) continue;
      tried.add(key);
      const clients = await extractFromFileFn(filePath);
      if (Array.isArray(clients) && clients.length > 0) {
        return rememberDiscoveredClients(clients);
      }
    }
    return Object.freeze([]);
  };

  if (customRun) {
    return runLoad();
  }
  if (!nativeOAuthClientsPromise) {
    nativeOAuthClientsPromise = runLoad();
  }
  const clients = await nativeOAuthClientsPromise;
  if (!clients.length) {
    nativeOAuthClientsPromise = null;
  }
  return clients;
}

export function isAllowedOAuthClientId(clientId, allowedIds = null) {
  if (typeof clientId !== 'string') return false;
  const clean = clientId.trim();
  if (!clean) return false;
  if (allowedIds) {
    if (allowedIds instanceof Set && allowedIds.has(clean)) return true;
    if (Array.isArray(allowedIds) && allowedIds.includes(clean)) return true;
  }
  if (discoveredAllowedClientIds.has(clean)) return true;
  return OFFICIAL_OAUTH_CLIENT_ID_HASHES.has(sha256Hex(clean));
}

export async function buildGoogleAccountLoginUrl(
  redirectUri,
  state,
  codeChallenge,
  { getClients = loadNativeOAuthClients } = {}
) {
  const clients = await getClients();
  if (!Array.isArray(clients) || !clients.length || !clients[0]?.id) {
    throw new Error('oauthClientUnavailable');
  }
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clients[0].id,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: [
      'openid',
      'https://www.googleapis.com/auth/cloud-platform',
      'https://www.googleapis.com/auth/aicode',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile',
      'https://www.googleapis.com/auth/cclog',
      'https://www.googleapis.com/auth/experimentsandconfigs',
    ].join(' '),
    access_type: 'offline',
    prompt: 'consent select_account',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

export async function exchangeGoogleAccountCode(
  code,
  redirectUri,
  codeVerifier,
  { fetchFn = fetchGoogleAccount, getClients = loadNativeOAuthClients } = {}
) {
  const clients = await getClients();
  if (!Array.isArray(clients) || !clients.length || !clients[0]?.id || !clients[0]?.secret) {
    throw new Error('oauthClientUnavailable');
  }
  const client = clients[0];
  const response = await fetchFn(OAUTH_TOKEN_URL, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': ACCOUNT_USER_AGENT },
    body: new URLSearchParams({
      client_id: client.id,
      client_secret: client.secret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  });
  const result = await response.json();
  if (!response.ok || !result.access_token || !result.refresh_token ||
      !Number.isFinite(result.expires_in) || result.expires_in <= 0) throw new Error('loginExchangeFailed');
  return resolveGoogleCredential({
    token: { ...result, expiry: new Date(Date.now() + result.expires_in * 1000).toISOString() },
    ...(result.id_token ? { id_token: result.id_token } : {}),
  }, { fetchFn, getClients: async () => clients });
}

function decodeJwtPayload(jwtToken) {
  if (typeof jwtToken !== 'string') return null;
  const parts = jwtToken.split('.');
  if (parts.length < 2 || !parts[1]) return null;
  try {
    const parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export async function resolveGoogleCredential(
  credential,
  {
    refresh = false,
    fetchFn = fetchGoogleAccount,
    getClients = loadNativeOAuthClients,
    isUnifiedClient = isUnifiedOAuthClientId,
  } = {}
) {
  let { access_token: accessToken, refresh_token: refreshToken, expiry } = credential.token;
  let idToken = credential.id_token;
  let unified = credential?.unified === true;
  let refreshedNow = false;
  if (refresh || !accessToken || !Number.isFinite(Date.parse(expiry)) || Date.parse(expiry) <= Date.now() + 60_000) {
    const clients = await getClients();
    if (!clients.length) throw new Error('oauthClientUnavailable');
    const orderedClients = unified
      ? [...clients].sort(
          (a, b) => (isUnifiedClient(b?.id) ? 1 : 0) - (isUnifiedClient(a?.id) ? 1 : 0)
        )
      : clients;
    for (const { id, secret } of orderedClients) {
      const response = await fetchFn(OAUTH_TOKEN_URL, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
        body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'refresh_token', refresh_token: refreshToken }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(result?.error)) continue;
        throw new Error('oauthUnavailable');
      }
      if (!result.access_token || !Number.isFinite(result.expires_in) || result.expires_in <= 0) throw new Error('oauthUnavailable');
      accessToken = result.access_token;
      refreshToken = result.refresh_token || refreshToken;
      idToken = result.id_token;
      expiry = new Date(Date.now() + result.expires_in * 1000).toISOString();
      if (isUnifiedClient(id)) {
        unified = true;
      } else if (isLegacyOfficialOAuthClientId(id)) {
        unified = false;
      }
      refreshedNow = true;
      break;
    }
    if (!refreshedNow) throw new Error('credentialRejected');
  }
  const userResponse = await fetchFn(OAUTH_USER_URL, {
    redirect: 'error', signal: AbortSignal.timeout(5000), headers: { Authorization: `Bearer ${accessToken}` },
  });
  let resolvedEmail = '';
  let resolvedName = '';
  let resolvedPicture = '';
  if (userResponse.ok) {
    const user = await userResponse.json();
    if (user?.email && user.verified_email !== false) {
      resolvedEmail = String(user.email).trim();
      resolvedName = typeof user.name === 'string' ? user.name.trim() : '';
      resolvedPicture = typeof user.picture === 'string' ? user.picture.trim() : '';
    }
  }
  if (!resolvedEmail && refreshedNow && idToken) {
    const claims = decodeJwtPayload(idToken);
    if (typeof claims?.email === 'string' && claims.email.trim() && claims.email_verified !== false) {
      resolvedEmail = claims.email.trim();
      resolvedName = typeof claims.name === 'string' ? claims.name.trim() : '';
      resolvedPicture = typeof claims.picture === 'string' ? claims.picture.trim() : '';
    }
  }
  if (
    !resolvedEmail &&
    refreshedNow &&
    (userResponse.status === 401 || userResponse.status === 403) &&
    typeof credential?.id_token_email === 'string' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(credential.id_token_email.trim())
  ) {
    resolvedEmail = credential.id_token_email.trim().toLowerCase();
  }
  if (!resolvedEmail) {
    if (!userResponse.ok) {
      throw new Error(userResponse.status === 401 ? 'credentialRejected' : 'oauthUnavailable');
    }
    throw new Error('credentialRejected');
  }
  return {
    email: resolvedEmail,
    name: resolvedName,
    picture: resolvedPicture,
    credential: {
      token: { access_token: accessToken, refresh_token: refreshToken, token_type: 'Bearer', expiry },
      auth_method: 'consumer',
      ...(unified ? { unified: true } : {}),
      id_token_email: resolvedEmail,
      ...(idToken ? { id_token: idToken } : {}),
      ...(Number.isSafeInteger(credential.aicode_scope_sign_out_attempted_at) &&
      credential.aicode_scope_sign_out_attempted_at > 0
        ? { aicode_scope_sign_out_attempted_at: credential.aicode_scope_sign_out_attempted_at }
        : {}),
    },
  };
}

export async function fetchAvatarDataUrl(pictureUrl, fetchFn = proxyAwareFetch) {
  const raw = typeof pictureUrl === 'string' ? pictureUrl.trim() : '';
  if (!raw || !/^https:\/\//i.test(raw)) return '';
  let targetUrl = raw;
  try {
    const parsed = new URL(raw);
    if (/googleusercontent\.com$/i.test(parsed.hostname)) {
      if (/=s\d+(?:-[a-z]+)?$/i.test(parsed.pathname)) {
        parsed.pathname = parsed.pathname.replace(/=s\d+(?:-[a-z]+)?$/i, '=s96-c');
      } else if (!/=[^/]+$/.test(parsed.pathname)) {
        parsed.pathname = `${parsed.pathname}=s96-c`;
      }
      targetUrl = parsed.toString();
    }
  } catch {
    return '';
  }
  try {
    const res = await fetchFn(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(4000),
    });
    if (!res?.ok || typeof res.arrayBuffer !== 'function') return '';
    const ctRaw =
      (typeof res.headers?.get === 'function' ? res.headers.get('content-type') : res.headers?.['content-type']) ||
      'image/jpeg';
    const mime = String(ctRaw).split(';')[0].trim().toLowerCase();
    if (!mime.startsWith('image/')) return '';
    const ab = await res.arrayBuffer();
    const buf = Buffer.from(ab);
    if (!buf.length || buf.length > 100 * 1024) return '';
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

export function resolveSetupTierInfo(setup) {
  const tierObj = setup?.paidTier || setup?.currentTier || setup?.userTier || null;
  if (!tierObj) return null;
  const tierId = String(tierObj?.id || '').trim();
  const rawName = String(tierObj?.name || '').trim();
  const rawDesc = String(tierObj?.description || '').trim();
  const tierIdLower = tierId.toLowerCase();
  const tierText = `${tierId} ${rawName} ${rawDesc}`;
  const tierMultiplier = /(?:^|[-_\s])5x(?:$|[-_\s])|ultra[-_]?lite/i.test(tierText)
    ? '5x'
    : /(?:^|[-_\s])20x(?:$|[-_\s])/i.test(tierText) ||
        tierIdLower === 'g1-ultra-tier' ||
        (/^g1-ultra(?:-[a-z0-9]+)?-tier$/i.test(tierIdLower) && !/lite|5x/i.test(tierIdLower))
      ? '20x'
      : '';
  const tierName =
    rawName ||
    (/ultra/i.test(tierIdLower)
      ? 'Google AI Ultra'
      : /pro/i.test(tierIdLower)
        ? 'Google AI Pro'
        : /free|standard/i.test(tierIdLower)
          ? 'Google AI Free'
          : '');
  if (!tierName && !tierId) return null;
  return { tierId, tierName: tierName || 'Google AI', tierMultiplier };
}

function attachQuotaPoolMetadata(pools, { setup = null, summary = null, refreshedCredential = null, source = '' } = {}) {
  const tierInfo = resolveSetupTierInfo(setup);
  const tierId =
    tierInfo?.tierId ||
    setup?.paidTier?.id ||
    setup?.userTier?.id ||
    setup?.planStatus?.planInfo?.tierId ||
    setup?.currentTier?.id ||
    '';
  const tierSources = [
    tierInfo?.tierId,
    tierInfo?.tierName,
    setup?.paidTier?.id,
    setup?.paidTier?.name,
    setup?.currentTier?.id,
    setup?.currentTier?.name,
    setup?.userTier?.id,
    setup?.userTier?.name,
    summary?.userTier?.id,
    summary?.userTier?.name,
    setup?.planStatus?.planInfo?.tierId,
    setup?.planStatus?.planInfo?.planName,
    summary?.planInfo?.planName,
  ];
  let tier = '';
  for (const rawField of tierSources) {
    const text = String(rawField || '').trim();
    if (!text) continue;
    if (/\bultra\b/i.test(text)) {
      tier = 'ultra';
      break;
    }
    if (/\bpro\b/i.test(text)) {
      tier = 'pro';
      break;
    }
    if (/\bplus\b/i.test(text)) {
      tier = 'plus';
      break;
    }
    if (/\bfree\b|\bstarter\b|\bstandard\b|\blegacy\b|\bbasic\b/i.test(text)) {
      tier = 'free';
      break;
    }
  }
  const tierName =
    tierInfo?.tierName ||
    setup?.paidTier?.name ||
    setup?.userTier?.name ||
    setup?.planStatus?.planInfo?.planName ||
    setup?.currentTier?.name ||
    setup?.paidTier?.id ||
    setup?.currentTier?.id ||
    '';
  const normalizedTierInfo =
    tierInfo || (tierId || tierName ? { tierId, tierName: tierName || 'Google AI', tierMultiplier: '' } : null);
  if (normalizedTierInfo) {
    Object.defineProperty(pools, 'tierInfo', { value: normalizedTierInfo, enumerable: false });
  }
  if (tierName) Object.defineProperty(pools, 'tierName', { value: tierName, enumerable: false });
  if (tierId) Object.defineProperty(pools, 'tierId', { value: tierId, enumerable: false });
  if (tier) Object.defineProperty(pools, 'tier', { value: tier, enumerable: false });
  if (refreshedCredential) {
    Object.defineProperty(pools, 'refreshedCredential', { value: refreshedCredential, enumerable: false });
  }
  if (source) {
    Object.defineProperty(pools, 'source', { value: source, enumerable: false });
  }
  return pools;
}

export async function retrieveCredentialQuota(accessToken, fetchOrOptions = fetchGoogleAccount) {
  const opts =
    typeof fetchOrOptions === 'function'
      ? { fetchFn: fetchOrOptions }
      : fetchOrOptions && typeof fetchOrOptions === 'object'
        ? fetchOrOptions
        : {};
  const fetchFn = typeof opts.fetchFn === 'function' ? opts.fetchFn : fetchGoogleAccount;
  const email = typeof opts.email === 'string' ? opts.email.trim().toLowerCase() : '';
  const credential = opts.credential && typeof opts.credential === 'object' ? opts.credential : null;
  const preferAgyCli = opts.preferAgyCli !== false;
  const queryAgyCliFn = typeof opts.queryAgyCliFn === 'function' ? opts.queryAgyCliFn : queryQuotaViaAgyCli;

  let activeAccessToken = String(accessToken || credential?.token?.access_token || '').trim();
  let preferredHost = '';
  async function post(method, data, retryWithoutProject = true, tokenOverride = '') {
    const bearer = String(tokenOverride || activeAccessToken || '').trim();
    if (!bearer) return null;
    const hosts = preferredHost
      ? [preferredHost, ...CLOUD_CODE_HOSTS.filter((h) => h !== preferredHost)]
      : CLOUD_CODE_HOSTS;
    for (const host of hosts) {
      const response = await fetchFn(`https://${host}/v1internal:${method}`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4500),
        headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json', 'User-Agent': ACCOUNT_USER_AGENT },
        body: JSON.stringify(data),
      }).catch(() => null);
      if (response?.ok) {
        const payload = await response.json().catch(() => null);
        const result = payload?.response ?? payload;
        const valid = method === 'loadCodeAssist' ? result && typeof result === 'object' :
          method === 'fetchAvailableModels' ? result?.models && typeof result.models === 'object' :
            Array.isArray(result?.groups) || Array.isArray(result?.quotaSummary?.groups) || Array.isArray(result?.buckets);
        if (valid) {
          preferredHost = host;
          return result;
        }
      }
      if (response?.status === 401) throw new Error('credentialRejected');
      if (response?.status === 403 && data.project && retryWithoutProject) return post(method, {}, false, bearer);
    }
    return null;
  }

  let preloadedSetup = null;
  if (preferAgyCli && credential) {
    const setupPromise = activeAccessToken
      ? post('loadCodeAssist', {
          metadata: { ideType: 'ANTIGRAVITY', platform: 'PLATFORM_UNSPECIFIED', pluginType: 'GEMINI' },
        }).catch(() => null)
      : Promise.resolve(null);
    const [cliRes, setupFromCloudCode] = await Promise.all([
      queryAgyCliFn({ email, credential }).catch(() => null),
      setupPromise,
    ]);
    preloadedSetup = setupFromCloudCode;
    if (cliRes?.refreshedCredential?.token?.access_token) {
      activeAccessToken = cliRes.refreshedCredential.token.access_token;
    }
    if (cliRes?.ok && Array.isArray(cliRes.pools) && cliRes.pools.length > 0) {
      let tierSetup = preloadedSetup;
      if (!tierSetup && activeAccessToken) {
        tierSetup = await post(
          'loadCodeAssist',
          { metadata: { ideType: 'ANTIGRAVITY', platform: 'PLATFORM_UNSPECIFIED', pluginType: 'GEMINI' } },
          true,
          activeAccessToken
        ).catch(() => null);
      }
      return attachQuotaPoolMetadata(cliRes.pools, {
        setup: tierSetup,
        summary: null,
        refreshedCredential: cliRes.refreshedCredential || null,
        source: 'agy-cli',
      });
    }
    if (cliRes?.reason === 'credentialRejected' && !activeAccessToken) {
      throw new Error('credentialRejected');
    }
  }

  if (!activeAccessToken) {
    throw new Error('quotaUnavailable');
  }

  const setup =
    preloadedSetup ||
    (await post('loadCodeAssist', {
      metadata: { ideType: 'ANTIGRAVITY', platform: 'PLATFORM_UNSPECIFIED', pluginType: 'GEMINI' },
    }));
  const project = setup?.cloudaicompanionProject?.id || setup?.cloudaicompanionProject;
  if (!setup) throw new Error('quotaUnavailable');
  const request = typeof project === 'string' && project ? { project } : {};
  const clientConfigs = setup.cascadeModelConfigData?.clientModelConfigs;
  const [summary, available] = await Promise.all([
    post('retrieveUserQuotaSummary', request),
    Array.isArray(clientConfigs) && clientConfigs.length ? null : post('fetchAvailableModels', request),
  ]);
  const configs = Array.isArray(clientConfigs) && clientConfigs.length ? clientConfigs :
    Object.entries(available?.models || {}).filter(([, model]) => model?.quotaInfo && !model.disabled)
      .map(([modelId, model]) => ({ modelId, modelOrAlias: { model: modelId }, label: model.displayName, quotaInfo: model.quotaInfo }));
  const raw = summary?.quotaSummary ?? summary;
  if (!Array.isArray(raw?.groups) && !Array.isArray(raw?.buckets) && !configs.length) throw new Error('quotaUnavailable');
  const adaptBuckets = (buckets) => (Array.isArray(buckets) ? buckets : []).map((bucket) => ({
    ...bucket,
    bucketId: bucket?.bucketId ?? bucket?.bucket_id,
    remainingFraction: bucket?.remainingFraction ?? bucket?.remaining_fraction,
    resetTime: bucket?.resetTime ?? bucket?.reset_time,
  }));
  const quota = {
    groups: (Array.isArray(raw?.groups) ? raw.groups : []).map((group) => ({
      ...group, displayName: group?.displayName || group?.name, buckets: adaptBuckets(group?.buckets),
    })),
    buckets: adaptBuckets(raw?.buckets),
  };
  const { quotaPoolsMap } = buildOfficialQuotaPools(quota, configs);
  const pools = Array.from(quotaPoolsMap.values()).filter(({ isAvailable }) => isAvailable).map((pool) => ({
    poolKey: pool.poolKey,
    poolLabel: pool.poolLabel,
    remainingPct: pool.remainingPct,
    weeklyRemainingPct: pool.weeklyRemainingPct,
    resetTime: pool.resetTime,
    weeklyResetTime: pool.weeklyResetTime,
  }));
  return attachQuotaPoolMetadata(pools, { setup, summary, source: 'cloudcode' });
}

// ---------------------------------------------------------------------------
// Google OAuth 2.0 Loopback Browser Flow (Cockpit Tools compatible)
// ---------------------------------------------------------------------------

const oauthSessions = new Map();
let activeOAuthSessionId = '';

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function openExternalOAuthUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('https://accounts.google.com/')) {
    return false;
  }
  try {
    if (process.platform === 'win32') {
      const psExe = join(
        process.env.SystemRoot || 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe'
      );
      execFile(
        psExe,
        ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:KURO_OAUTH_URL'],
        { windowsHide: true, env: { ...process.env, KURO_OAUTH_URL: url } },
        () => {}
      );
      return true;
    }
    if (process.platform === 'darwin') {
      execFile('open', [url], () => {});
      return true;
    }
    execFile('xdg-open', [url], () => {});
    return true;
  } catch {
    return false;
  }
}

async function exchangeGoogleAuthCode({
  code,
  redirectUri,
  codeVerifier,
  client,
  fetchFn = fetchGoogleAccount,
}) {
  const params = new URLSearchParams({
    client_id: client.id,
    client_secret: client.secret,
    code,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  if (codeVerifier) {
    params.set('code_verifier', codeVerifier);
  }
  const response = await fetchFn(OAUTH_TOKEN_URL, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    body: params,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(result?.error)) {
      throw new Error('credentialRejected');
    }
    throw new Error('oauthUnavailable');
  }
  const expiresInSec = Number(result?.expires_in);
  if (!result?.access_token) {
    throw new Error('oauthUnavailable');
  }
  if (!result?.refresh_token) {
    throw new Error('missingRefreshToken');
  }
  const ttlMs = Number.isFinite(expiresInSec) && expiresInSec > 0 ? expiresInSec * 1000 : 3600_000;
  const expiry = new Date(Date.now() + ttlMs).toISOString();

  const userResponse = await fetchFn(OAUTH_USER_URL, {
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
    headers: { Authorization: `Bearer ${result.access_token}` },
  });
  if (!userResponse.ok) {
    throw new Error(userResponse.status === 401 ? 'credentialRejected' : 'oauthUnavailable');
  }
  const user = await userResponse.json().catch(() => null);
  if (!user?.email || user.verified_email === false) {
    throw new Error('credentialRejected');
  }
  const email = String(user.email).trim().toLowerCase();
  return {
    email,
    name: typeof user.name === 'string' ? user.name.trim() : '',
    picture: typeof user.picture === 'string' ? user.picture.trim() : '',
    credential: {
      token: {
        access_token: result.access_token,
        refresh_token: result.refresh_token,
        token_type: 'Bearer',
        expiry,
      },
      auth_method: 'consumer',
      id_token_email: email,
      ...(result.id_token ? { id_token: result.id_token } : {}),
    },
  };
}

function closeSessionServers(session) {
  if (!session) return;
  if (session.timer) {
    clearTimeout(session.timer);
    session.timer = null;
  }
  if (Array.isArray(session.servers)) {
    for (const srv of session.servers) {
      try {
        srv.closeIdleConnections?.();
        srv.closeAllConnections?.();
        srv.close(() => {});
      } catch {}
    }
    session.servers.length = 0;
  }
}

function formatOAuthCallbackError(code) {
  switch (code) {
    case 'oauthDenied':
      return '您已取消或拒绝 Google 授权。请返回 KuroGravity 重试。';
    case 'oauthStateMismatch':
      return '安全校验失败（state 不匹配），请返回 KuroGravity 重新发起授权。';
    case 'missingRefreshToken':
      return 'Google 未返回 refresh_token，请在授权页确认授予完整权限后重试。';
    case 'credentialRejected':
      return '授权码无效或已过期，请返回 KuroGravity 重新发起登录。';
    case 'oauthExpired':
      return '登录会话已超时，请返回 KuroGravity 重新开始授权。';
    default:
      return '授权未能完成，请检查网络连接并重试。';
  }
}

function renderCallbackHtml({ ok, email = '', error = '' }) {
  const safeEmail = escapeHtml(email);
  const safeErr = escapeHtml(formatOAuthCallbackError(error));
  const title = ok ? 'Google 账号授权成功' : 'Google 账号授权失败';
  const heading = ok ? '已成功添加账号到 KuroGravity' : '未能完成授权';
  const detail = ok
    ? `账号 <strong>${safeEmail}</strong> 已完成本地加密保存，现在可以关闭此浏览器标签页并回到 Antigravity。`
    : safeErr;
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f6f2fc;
      --card: #ffffff;
      --border: rgba(98, 70, 168, 0.16);
      --text: #1d162c;
      --muted: #5e5478;
      --accent: ${ok ? '#1f8a5b' : '#c93b5b'};
      --accent-soft: ${ok ? 'rgba(31, 138, 91, 0.12)' : 'rgba(201, 59, 91, 0.12)'};
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #161221;
        --card: #211c2e;
        --border: rgba(216, 198, 255, 0.14);
        --text: #f2eefb;
        --muted: #b0a6ca;
        --accent: ${ok ? '#5cd6a0' : '#f07b96'};
        --accent-soft: ${ok ? 'rgba(92, 214, 160, 0.16)' : 'rgba(240, 123, 150, 0.16)'};
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--bg);
      color: var(--text);
    }
    .card {
      width: min(440px, 100%);
      padding: 28px 26px;
      border-radius: 16px;
      background: var(--card);
      border: 1px solid var(--border);
      box-shadow: 0 12px 32px -10px rgba(0, 0, 0, 0.18);
      text-align: center;
    }
    .badge {
      width: 48px;
      height: 48px;
      margin: 0 auto 14px;
      border-radius: 999px;
      display: grid;
      place-items: center;
      background: var(--accent-soft);
      color: var(--accent);
    }
    h1 {
      margin: 0 0 8px;
      font-size: 18px;
      font-weight: 650;
      letter-spacing: -0.02em;
    }
    p {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.6;
      color: var(--muted);
    }
    strong { color: var(--text); }
  </style>
</head>
<body>
  <main class="card">
    <div class="badge">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        ${ok ? '<path d="M5 13l4 4L19 7"/>' : '<path d="M18 6L6 18M6 6l12 12"/>'}
      </svg>
    </div>
    <h1>${escapeHtml(heading)}</h1>
    <p>${detail}</p>
  </main>
</body>
</html>`;
}

async function completeSessionWithCode(
  session,
  code,
  overrideRedirectUri = '',
  { deferServerClose = false } = {}
) {
  if (session.status === 'success' && session.result) {
    return session.result;
  }
  if (session.completingPromise) {
    return session.completingPromise;
  }
  session.completingPromise = (async () => {
    try {
      const verified = await exchangeGoogleAuthCode({
        code,
        redirectUri: overrideRedirectUri || session.redirectUri,
        codeVerifier: session.codeVerifier,
        client: session.client,
        fetchFn: session.fetchFn,
      });
      const savedResult =
        typeof session.onCredentialReady === 'function'
          ? await session.onCredentialReady(verified)
          : { email: verified.email };
      session.status = 'success';
      session.email = verified.email;
      session.error = '';
      session.result = savedResult || { email: verified.email };
      if (!deferServerClose) {
        closeSessionServers(session);
      }
      return session.result;
    } catch (err) {
      const errCode = err?.message || 'oauthUnavailable';
      session.status = 'error';
      session.error = errCode;
      if (!deferServerClose) {
        closeSessionServers(session);
      }
      throw err;
    } finally {
      session.completingPromise = null;
    }
  })();
  return session.completingPromise;
}

function serializeSessionStatus(s) {
  if (!s) return { status: 'idle' };
  return {
    sessionId: s.sessionId,
    status: s.status,
    email: s.email || '',
    error: s.error || '',
    authUrl: s.authUrl || '',
    redirectUri: s.redirectUri || '',
    expiresAt: s.expiresAt || 0,
    result: s.result || null,
  };
}

export async function startGoogleOAuthSession({
  openBrowser = true,
  onCredentialReady = null,
  getClients = loadNativeOAuthClients,
  fetchFn = fetchGoogleAccount,
} = {}) {
  const clients = await getClients();
  if (!Array.isArray(clients) || !clients.length) {
    throw new Error('oauthClientUnavailable');
  }
  const client = clients[0];

  if (activeOAuthSessionId) {
    cancelGoogleOAuthSession(activeOAuthSessionId);
  }

  const sessionId = randomBytes(12).toString('hex');
  const state = randomBytes(20).toString('hex');
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');

  const session = {
    sessionId,
    state,
    codeVerifier,
    client,
    fetchFn,
    onCredentialReady,
    status: 'pending',
    email: '',
    error: '',
    authUrl: '',
    redirectUri: '',
    expiresAt: Date.now() + OAUTH_SESSION_TTL_MS,
    result: null,
    servers: [],
    timer: null,
    completingPromise: null,
  };

  const handleRequest = async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      if (reqUrl.pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      const code = reqUrl.searchParams.get('code') || '';
      const errParam = reqUrl.searchParams.get('error') || '';
      const retState = reqUrl.searchParams.get('state') || '';
      const validPath =
        reqUrl.pathname === '/oauth-callback' ||
        reqUrl.pathname === '/auth/callback' ||
        (reqUrl.pathname === '/' && Boolean(code || errParam));
      if (!validPath) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      if (!retState || retState !== session.state) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderCallbackHtml({ ok: false, error: 'oauthStateMismatch' }));
        return;
      }
      const closeAfterResponse = () => {
        let closed = false;
        const doClose = () => {
          if (closed) return;
          closed = true;
          clearTimeout(fallbackTimer);
          closeSessionServers(session);
        };
        const fallbackTimer = setTimeout(doClose, 250);
        fallbackTimer.unref?.();
        res.once('finish', () => setTimeout(doClose, 20).unref?.());
        res.once('close', doClose);
      };
      if (errParam) {
        session.status = 'error';
        session.error = 'oauthDenied';
        closeAfterResponse();
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
        res.end(renderCallbackHtml({ ok: false, error: 'oauthDenied' }));
        return;
      }
      if (!code) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderCallbackHtml({ ok: false, error: 'oauthInvalidCallback' }));
        return;
      }
      try {
        const result = await completeSessionWithCode(session, code, '', { deferServerClose: true });
        closeAfterResponse();
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
        res.end(renderCallbackHtml({ ok: true, email: result?.email || session.email }));
      } catch (err) {
        closeAfterResponse();
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
        res.end(renderCallbackHtml({ ok: false, error: err?.message || 'oauthUnavailable' }));
      }
    } catch {
      try {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Internal error');
      } catch {}
    }
  };

  const v4Server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });
  await new Promise((resolve, reject) => {
    v4Server.once('error', reject);
    v4Server.listen(0, '127.0.0.1', () => {
      v4Server.off('error', reject);
      resolve();
    });
  });
  const addr = v4Server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  if (!port) {
    try { v4Server.close(); } catch {}
    throw new Error('oauthUnavailable');
  }
  session.servers.push(v4Server);

  // Also bind IPv6 ::1 on the same port (best-effort) so browsers resolving localhost -> ::1 succeed.
  try {
    const v6Server = http.createServer((req, res) => {
      void handleRequest(req, res);
    });
    await new Promise((resolve) => {
      v6Server.once('error', () => resolve());
      v6Server.listen(port, '::1', () => {
        session.servers.push(v6Server);
        resolve();
      });
    });
  } catch {}

  const redirectUri = `http://localhost:${port}/oauth-callback`;
  const authUrlObj = new URL(OAUTH_AUTH_URL);
  authUrlObj.searchParams.set('client_id', client.id);
  authUrlObj.searchParams.set('redirect_uri', redirectUri);
  authUrlObj.searchParams.set('response_type', 'code');
  authUrlObj.searchParams.set('scope', OAUTH_SCOPES.join(' '));
  authUrlObj.searchParams.set('access_type', 'offline');
  authUrlObj.searchParams.set('prompt', 'consent select_account');
  authUrlObj.searchParams.set('include_granted_scopes', 'true');
  authUrlObj.searchParams.set('state', state);
  authUrlObj.searchParams.set('code_challenge', codeChallenge);
  authUrlObj.searchParams.set('code_challenge_method', 'S256');

  session.redirectUri = redirectUri;
  session.authUrl = authUrlObj.toString();

  session.timer = setTimeout(() => {
    if (session.status === 'pending') {
      session.status = 'expired';
      session.error = 'oauthExpired';
      closeSessionServers(session);
    }
  }, OAUTH_SESSION_TTL_MS);
  session.timer.unref?.();

  oauthSessions.set(sessionId, session);
  activeOAuthSessionId = sessionId;

  if (openBrowser) {
    openExternalOAuthUrl(session.authUrl);
  }

  return serializeSessionStatus(session);
}

export function getGoogleOAuthSessionStatus(sessionId) {
  const id = String(sessionId || activeOAuthSessionId || '').trim();
  const s = id ? oauthSessions.get(id) : null;
  return serializeSessionStatus(s);
}

export async function completeGoogleOAuthManual(sessionId, callbackInput = '') {
  const id = String(sessionId || activeOAuthSessionId || '').trim();
  let session = id ? oauthSessions.get(id) : null;
  const trimmed = String(callbackInput || '').trim();
  if (!trimmed) {
    if (session?.completingPromise) {
      await session.completingPromise.catch(() => null);
    }
    return serializeSessionStatus(session);
  }

  let code = '';
  let state = '';
  let errParam = '';
  let overrideRedirectUri = '';

  if (/^https?:\/\//i.test(trimmed)) {
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('oauthInvalidCallback');
    }
    code = parsed.searchParams.get('code') || '';
    state = parsed.searchParams.get('state') || '';
    errParam = parsed.searchParams.get('error') || '';
    overrideRedirectUri = `${parsed.origin}${parsed.pathname}`;
  } else {
    const cleaned = trimmed.replace(/^[?#]/, '');
    const sp = new URLSearchParams(cleaned);
    code = sp.get('code') || '';
    state = sp.get('state') || '';
    errParam = sp.get('error') || '';
    if (!code && /^4\/[\w.-]+$/.test(trimmed)) {
      code = trimmed;
    }
  }

  if (errParam) {
    throw new Error('oauthDenied');
  }
  if (!code) {
    throw new Error('oauthInvalidCallback');
  }

  if (state) {
    if (!session || session.state !== state) {
      const matched = Array.from(oauthSessions.values()).find((item) => item.state === state);
      if (matched) {
        session = matched;
      } else if (session) {
        throw new Error('oauthStateMismatch');
      }
    }
  }
  if (!session) {
    throw new Error('oauthExpired');
  }
  if (session.status === 'expired' || session.status === 'cancelled') {
    throw new Error('oauthExpired');
  }

  await completeSessionWithCode(session, code, overrideRedirectUri);
  return serializeSessionStatus(session);
}

export function cancelGoogleOAuthSession(sessionId) {
  const id = String(sessionId || activeOAuthSessionId || '').trim();
  const s = id ? oauthSessions.get(id) : null;
  if (s) {
    if (s.status === 'pending') {
      s.status = 'cancelled';
    }
    closeSessionServers(s);
    oauthSessions.delete(id);
  }
  if (activeOAuthSessionId === id) {
    activeOAuthSessionId = '';
  }
  return { ok: true, status: 'cancelled' };
}

export function openGoogleOAuthBrowser(sessionId) {
  const id = String(sessionId || activeOAuthSessionId || '').trim();
  const s = id ? oauthSessions.get(id) : null;
  if (!s || !s.authUrl) {
    return { ok: false, error: 'oauthExpired' };
  }
  openExternalOAuthUrl(s.authUrl);
  return { ok: true, authUrl: s.authUrl };
}
