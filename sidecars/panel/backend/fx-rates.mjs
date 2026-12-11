/**
 * @fileoverview Multi-Currency Live FX Rates Engine (`fx-rates.mjs`).
 * Provides offline fallback rates for 10 major currencies, disk caching (12h TTL),
 * and non-blocking live refresh via Node fetch / plugin proxy.
 */

import { existsSync, readFileSync } from 'node:fs';
import * as http from 'node:http';
import * as https from 'node:https';
import * as net from 'node:net';
import * as tls from 'node:tls';
import { join } from 'node:path';
import { detectSystemHttpsProxy, openCcProxyTunnelSocket } from './cloudcode-proxy.mjs';
import { DATA_DIR, lsRuntimeEndpoint } from './config.mjs';
import { writeJsonAtomicSync } from './fs-atomic.mjs';
import {
  CURRENCY_META,
  DISPLAY_CURRENCIES,
  normalizeDisplayCurrency,
} from '../shared/settings-normalization.mjs';

const FX_CACHE_FILE = join(DATA_DIR, 'fx-rates-cache.json');
const FX_TTL_MS = 12 * 3600 * 1000;
const FX_MIN_RETRY_MS = 10 * 60 * 1000;
const FX_UPSTREAM_URL = 'https://open.er-api.com/v6/latest/USD';

const STATIC_FALLBACK_RATES = Object.freeze(
  Object.fromEntries(
    Object.entries(CURRENCY_META).map(([code, meta]) => [code, Number(meta.fallbackRate || 1)])
  )
);

let cachedState = {
  base: 'USD',
  rates: { ...STATIC_FALLBACK_RATES },
  source: 'fallback',
  updatedAtMs: 0,
  lastAttemptMs: 0,
};
let hydrated = false;
let inflightRefresh = null;

function sanitizeRatesMap(rawRates) {
  const out = { ...STATIC_FALLBACK_RATES };
  if (!rawRates || typeof rawRates !== 'object') return out;
  for (const code of Object.keys(STATIC_FALLBACK_RATES)) {
    const val = Number(rawRates[code]);
    if (Number.isFinite(val) && val > 0 && val < 1_000_000) {
      out[code] = +val.toFixed(6);
    }
  }
  out.USD = 1;
  return out;
}

function hydrateFxCache() {
  if (hydrated) return;
  hydrated = true;
  if (lsRuntimeEndpoint.addr === 'test.invalid') return;
  try {
    if (!existsSync(FX_CACHE_FILE)) return;
    const raw = JSON.parse(readFileSync(FX_CACHE_FILE, 'utf8'));
    if (raw && typeof raw === 'object' && raw.rates) {
      cachedState = {
        base: 'USD',
        rates: sanitizeRatesMap(raw.rates),
        source: raw.source === 'live' ? 'live' : 'fallback',
        updatedAtMs: Math.max(0, Number(raw.updatedAtMs || 0)),
        lastAttemptMs: Math.max(0, Number(raw.updatedAtMs || 0)),
      };
    }
  } catch {}
}

async function fetchFxViaSystemProxy(urlStr, options = {}) {
  const target = new URL(urlStr);
  const proxy = await detectSystemHttpsProxy(target.hostname).catch(() => null);
  if (!proxy || target.protocol !== 'https:') {
    return globalThis.fetch(urlStr, options);
  }
  const socket = await openCcProxyTunnelSocket(
    { http, https, net, tls },
    target.hostname,
    Number(target.port || 443),
    proxy,
    { timeoutMs: 4500 }
  );
  let consumed = false;
  const agent = new https.Agent({ keepAlive: false });
  agent.createConnection = () => {
    consumed = true;
    return socket;
  };
  return new Promise((resolve, reject) => {
    const req = https.request(
      target,
      { method: 'GET', headers: options.headers || {}, agent, signal: options.signal },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('error', reject);
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const status = Number(res.statusCode || 0);
          resolve({ ok: status >= 200 && status < 300, status, json: async () => JSON.parse(text) });
        });
      }
    );
    req.on('error', (err) => {
      if (!consumed) {
        try {
          socket.destroy();
        } catch {}
      }
      reject(err);
    });
    req.on('close', () => {
      try {
        agent.destroy();
      } catch {}
    });
    req.end();
  });
}

export async function refreshFxRates({ force = false, fetchFn = null } = {}) {
  hydrateFxCache();
  if (lsRuntimeEndpoint.addr === 'test.invalid' && !fetchFn) {
    return getFxRatesSnapshot({ triggerBackgroundRefresh: false });
  }
  const now = Date.now();
  if (
    !force &&
    cachedState.source === 'live' &&
    cachedState.updatedAtMs > 0 &&
    now - cachedState.updatedAtMs < FX_TTL_MS
  ) {
    return getFxRatesSnapshot({ triggerBackgroundRefresh: false });
  }
  if (!force && cachedState.lastAttemptMs > 0 && now - cachedState.lastAttemptMs < FX_MIN_RETRY_MS) {
    return getFxRatesSnapshot({ triggerBackgroundRefresh: false });
  }
  if (inflightRefresh) return inflightRefresh;

  cachedState.lastAttemptMs = now;
  const doFetch = fetchFn || fetchFxViaSystemProxy;
  if (!doFetch) {
    return getFxRatesSnapshot({ triggerBackgroundRefresh: false });
  }

  inflightRefresh = (async () => {
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
      try {
        const res = await doFetch(FX_UPSTREAM_URL, {
          headers: { Accept: 'application/json', 'User-Agent': 'KuroGravity/1.6' },
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (res && res.ok) {
          const body = await res.json();
          const rawRates = body?.rates || body?.conversion_rates || null;
          if (rawRates && typeof rawRates === 'object' && Number(rawRates.CNY) > 0) {
            cachedState = {
              base: 'USD',
              rates: sanitizeRatesMap(rawRates),
              source: 'live',
              updatedAtMs: Date.now(),
              lastAttemptMs: Date.now(),
            };
            if (lsRuntimeEndpoint.addr !== 'test.invalid') {
              try {
                writeJsonAtomicSync(FX_CACHE_FILE, cachedState);
              } catch {}
            }
          }
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // Offline or blocked: seamlessly keep cached or static fallback rates
    } finally {
      inflightRefresh = null;
    }
    return getFxRatesSnapshot({ triggerBackgroundRefresh: false });
  })();

  return inflightRefresh;
}

export function getFxRatesSnapshot({ triggerBackgroundRefresh = true } = {}) {
  hydrateFxCache();
  const now = Date.now();
  if (
    triggerBackgroundRefresh &&
    lsRuntimeEndpoint.addr !== 'test.invalid' &&
    (!cachedState.updatedAtMs || now - cachedState.updatedAtMs >= FX_TTL_MS) &&
    (!cachedState.lastAttemptMs || now - cachedState.lastAttemptMs >= FX_MIN_RETRY_MS)
  ) {
    void refreshFxRates({ force: false });
  }
  return {
    base: 'USD',
    source: cachedState.source,
    updatedAtMs: cachedState.updatedAtMs,
    rates: { ...cachedState.rates },
  };
}

export { CURRENCY_META, DISPLAY_CURRENCIES, STATIC_FALLBACK_RATES, normalizeDisplayCurrency };
