/**
 * @fileoverview Opt-in Safety Audit Monitoring & Attribution Engine (`safety-audit.mjs`).
 * Detects safety-flagged steps & local Antigravity safety-monitor log activity,
 * computes per-pool estimated safety quota share, and prevents safety audit consumption
 * from triggering false external/non-self quota usage alerts.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { lsRuntimeEndpoint } from './config.mjs';

const SONAR_EST_USD_PER_CALL = 0.012;
const FLASH_LITE_EST_USD_PER_CALL = 0.0008;
const SAFETY_LOG_SCAN_COOLDOWN_MS = 15_000;
const SAFETY_LOG_TAIL_BYTES = 128 * 1024;

let cachedLogSummary = null;
let lastLogScanMs = 0;

function getCandidateHostLogDirs() {
  const dirs = [];
  const home = homedir();
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || join(home, 'AppData', 'Roaming');
    dirs.push(join(appData, 'Antigravity', 'logs'), join(appData, 'Antigravity IDE', 'logs'));
  } else if (process.platform === 'darwin') {
    dirs.push(
      join(home, 'Library', 'Logs', 'Antigravity'),
      join(home, 'Library', 'Application Support', 'Antigravity', 'logs')
    );
  } else {
    dirs.push(join(home, '.config', 'Antigravity', 'logs'));
  }
  return dirs.filter((d) => {
    try {
      return existsSync(d);
    } catch {
      return false;
    }
  });
}

function scanRecentSafetyLogs(nowMs = Date.now()) {
  if (lsRuntimeEndpoint.addr === 'test.invalid') {
    return { heavyCalls: 0, lightCalls: 0, triggeredCount: 0, recentEvents: [] };
  }
  if (cachedLogSummary && nowMs - lastLogScanMs < SAFETY_LOG_SCAN_COOLDOWN_MS) {
    return cachedLogSummary;
  }
  lastLogScanMs = nowMs;
  let heavyCalls = 0;
  let lightCalls = 0;
  let triggeredCount = 0;
  const recentEvents = [];

  try {
    const logDirs = getCandidateHostLogDirs();
    const candidateFiles = [];
    for (const dir of logDirs) {
      let entries = [];
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      const subDirs = [];
      for (const ent of entries) {
        const full = join(dir, ent.name);
        if (ent.isFile() && /\.(?:log|txt)$/i.test(ent.name)) {
          try {
            const st = statSync(full);
            if (nowMs - st.mtimeMs <= 7 * 86400_000) {
              candidateFiles.push({ path: full, mtimeMs: st.mtimeMs, size: st.size });
            }
          } catch {}
        } else if (ent.isDirectory()) {
          try {
            const st = statSync(full);
            if (nowMs - st.mtimeMs <= 7 * 86400_000) {
              subDirs.push({ path: full, mtimeMs: st.mtimeMs });
            }
          } catch {}
        }
      }
      subDirs.sort((a, b) => b.mtimeMs - a.mtimeMs);
      for (const sub of subDirs.slice(0, 3)) {
        let subEntries = [];
        try {
          subEntries = readdirSync(sub.path, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const subEnt of subEntries) {
          if (!subEnt.isFile() || !/\.(?:log|txt)$/i.test(subEnt.name)) continue;
          const full = join(sub.path, subEnt.name);
          try {
            const st = statSync(full);
            if (nowMs - st.mtimeMs <= 7 * 86400_000) {
              candidateFiles.push({ path: full, mtimeMs: st.mtimeMs, size: st.size });
            }
          } catch {}
        }
      }
    }
    candidateFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const f of candidateFiles.slice(0, 6)) {
      let text = '';
      try {
        const buf = readFileSync(f.path);
        const slice = buf.length > SAFETY_LOG_TAIL_BYTES ? buf.subarray(buf.length - SAFETY_LOG_TAIL_BYTES) : buf;
        text = slice.toString('utf8');
      } catch {
        continue;
      }
      const lines = text.split(/\r?\n/);
      for (const line of lines) {
        if (!/safety|sonar|policy_check|monitor_verdict/i.test(line)) continue;
        const isHeavy = /sonar|heavy_safety|safety[-_]monitor/i.test(line);
        const isLight = !isHeavy && /flash[-_ ]?lite|light_safety|safety[-_]filter/i.test(line);
        const isTriggered = /triggered|blocked|verdict\s*[:=]\s*(?:block|deny|flag|unsafe)/i.test(line);
        if (!isHeavy && !isLight && !isTriggered) continue;
        if (isHeavy) heavyCalls += 1;
        else lightCalls += 1;
        if (isTriggered) triggeredCount += 1;
        if (recentEvents.length < 24) {
          recentEvents.push({
            tier: isHeavy ? 'heavy' : 'light',
            triggered: isTriggered,
            reason: line.trim().slice(0, 180),
          });
        }
      }
    }
  } catch {}

  cachedLogSummary = { heavyCalls, lightCalls, triggeredCount, recentEvents };
  return cachedLogSummary;
}

/**
 * Summarize opt-in safety audit telemetry across trajectory steps + optional host logs.
 *
 * @param {{
 *   enabled?: boolean,
 *   steps?: Array<object>,
 *   pools?: Array<object>,
 *   includeHostLogs?: boolean,
 *   nowMs?: number,
 * }} [options]
 */
export function buildSafetyAuditTelemetry({
  enabled = false,
  steps = [],
  pools = [],
  includeHostLogs = true,
  nowMs = Date.now(),
} = {}) {
  if (!enabled) {
    return {
      enabled: false,
      totalCalls: 0,
      heavyCalls: 0,
      lightCalls: 0,
      triggeredCount: 0,
      estCostUsd: 0,
      safetyPctByPool: {},
      recentEvents: [],
    };
  }

  let stepHeavyCalls = 0;
  let stepLightCalls = 0;
  let stepTriggeredCount = 0;
  const recentEvents = [];
  const list = Array.isArray(steps) ? steps : [];
  for (const st of list) {
    if (!st || typeof st !== 'object') continue;
    const isSafetyAnomaly =
      st.anomaly?.primaryKind === 'safety' ||
      Boolean(st.safetyReview) ||
      (Array.isArray(st.anomaly?.events) && st.anomaly.events.some((ev) => ev?.kind === 'safety'));
    if (!isSafetyAnomaly) continue;
    const isLightStep = typeof st.safetyReview === 'object' && st.safetyReview?.tier === 'light';
    const isTriggeredStep =
      typeof st.safetyReview === 'object' && st.safetyReview?.triggered === false ? false : true;
    if (isLightStep) stepLightCalls += 1;
    else stepHeavyCalls += 1;
    if (isTriggeredStep) stepTriggeredCount += 1;
    const reason =
      String(
        st.safetyReview?.reason ||
          st.anomaly?.events?.find((ev) => ev?.kind === 'safety')?.message ||
          st.errorMessage ||
          'Safety policy review triggered'
      ).trim();
    if (recentEvents.length < 24) {
      recentEvents.push({
        stepIndex: Number(st.stepIndex || 0),
        tier: isLightStep ? 'light' : 'heavy',
        triggered: isTriggeredStep,
        reason: reason.slice(0, 180),
        createdAtMs: Number(st.createdAtMs || 0),
      });
    }
  }

  const logSum = includeHostLogs
    ? scanRecentSafetyLogs(nowMs)
    : { heavyCalls: 0, lightCalls: 0, triggeredCount: 0, recentEvents: [] };

  const heavyCalls = stepHeavyCalls + logSum.heavyCalls;
  const lightCalls = stepLightCalls + logSum.lightCalls;
  const totalCalls = heavyCalls + lightCalls;
  const triggeredCount = stepTriggeredCount + logSum.triggeredCount;
  const estCostUsd = +(
    heavyCalls * SONAR_EST_USD_PER_CALL +
    lightCalls * FLASH_LITE_EST_USD_PER_CALL
  ).toFixed(4);

  // Estimate safety quota share per eligible Gemini pool using pool's calibrated ratePctPerUsd (fallback 0.8%/USD)
  const safetyPctByPool = {};
  if (estCostUsd > 0 && Array.isArray(pools)) {
    for (const p of pools) {
      if (!p || typeof p !== 'object') continue;
      const key = String(p.poolKey || p.family || '');
      if (!key || key === 'Claude & GPT') continue;
      const rate5h = Number(p.rateEstimate?.rate5hPctPerUsd || 0.8);
      const rateWk = Number(p.rateEstimate?.rateWeeklyPctPerUsd || 0.2);
      const used5h = Number(p.usedPct || 0);
      const usedWk = Number(p.weeklyUsedPct || 0);
      const pct5h = used5h > 0 ? +Math.min(used5h, estCostUsd * rate5h).toFixed(2) : 0;
      const pctWk = usedWk > 0 ? +Math.min(usedWk, estCostUsd * rateWk).toFixed(2) : 0;
      if (pct5h > 0 || pctWk > 0) {
        safetyPctByPool[key] = { pct5h, pctWk, estCostUsd };
      }
    }
  }

  return {
    enabled: true,
    totalCalls,
    heavyCalls,
    lightCalls,
    triggeredCount,
    estCostUsd,
    safetyPctByPool,
    recentEvents: [...recentEvents, ...logSum.recentEvents].slice(0, 24),
  };
}
