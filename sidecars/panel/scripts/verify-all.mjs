/**
 * @fileoverview KuroGravity 自动化工程体检与回归校验脚本 (`verify-all.mjs`).
 * 用法：`node sidecars/panel/scripts/verify-all.mjs`
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PANEL_DIR = path.resolve(__dirname, '..');
const PLUGIN_ROOT = path.resolve(PANEL_DIR, '../..');

function readUtf8(relPath) {
  return fs.readFileSync(path.join(PLUGIN_ROOT, relPath), 'utf8');
}

// 1. 核心入口与模块语法预检 (`node --check`)
const syntaxTargets = [
  'installer/manage-suite.mjs',
  'modules/i18n/zh-engine.js',
  'modules/theme/kuromi-theme.js',
  'modules/effort/effort-slider.js',
  'sidecars/panel/main.mjs',
  'sidecars/panel/bridge-daemon.mjs',
  'sidecars/panel/cli-statusline.mjs',
  'sidecars/panel/mcp-entry.mjs',
  'sidecars/panel/app.js',
  'sidecars/panel/backend/plugin-updater.mjs',
  'sidecars/panel/backend/pricing-catalog.mjs',
  'sidecars/panel/backend/fx-rates.mjs',
  'sidecars/panel/backend/safety-audit.mjs',
  'sidecars/panel/backend/ls-rpc.mjs',
  'sidecars/panel/backend/ls-discovery.mjs',
  'sidecars/panel/backend/local-scanner.mjs',
  'sidecars/panel/backend/usage-aggregator.mjs',
  'sidecars/panel/backend/telemetry-builder.mjs',
  'sidecars/panel/backend/window-bridge.mjs',
  'sidecars/panel/backend/sidecar-worker.mjs',
  'sidecars/panel/backend/standalone-server.mjs',
  'sidecars/panel/backend/desktop-launcher-config.mjs',
  'sidecars/panel/backend/transcript-fallback.mjs',
  'sidecars/panel/backend/cloudcode-proxy.mjs',
  'sidecars/panel/backend/agarmor-status.mjs',
  'sidecars/panel/backend/agy-cli-quota.mjs',
  'sidecars/panel/backend/hot-switch-onboarding.mjs',
  'sidecars/panel/backend/account-oauth.mjs',
  'sidecars/panel/backend/account-switch.mjs',
  'sidecars/panel/backend/auto-switch.mjs',
  'sidecars/panel/backend/api-actions.mjs',
  'sidecars/panel/shared/settings-normalization.mjs',
  'sidecars/panel/backend/settings-schema.mjs',
];
for (const rel of syntaxTargets) {
  execFileSync(process.execPath, ['--check', path.join(PLUGIN_ROOT, rel)], {
    stdio: 'pipe',
  });
}

// 2. i18n 中英文键双向 100% 对齐校验
{
  const zh = readUtf8('sidecars/panel/src/i18n/zh-CN.js');
  const en = readUtf8('sidecars/panel/src/i18n/en-US.js');
  const extractKeys = (src) =>
    new Set(Array.from(src.matchAll(/^\s*'([^']+)'\s*:/gm)).map((m) => m[1]));
  const zhKeys = extractKeys(zh);
  const enKeys = extractKeys(en);
  const onlyZh = [...zhKeys].filter((k) => !enKeys.has(k));
  const onlyEn = [...enKeys].filter((k) => !zhKeys.has(k));
  assert.deepEqual(onlyZh, [], `zh-CN 多出未同步键: ${onlyZh.join(', ')}`);
  assert.deepEqual(onlyEn, [], `en-US 多出未同步键: ${onlyEn.join(', ')}`);
}

// 3. 检查所有源码文件不存在重复 @fileoverview 文件头注释
{
  const dupFiles = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'dist') continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (/\.(m?js)$/.test(ent.name)) {
        const rel = path.relative(PLUGIN_ROOT, full).replace(/\\/g, '/');
        if (rel === 'sidecars/panel/app.js') continue;
        const txt = fs.readFileSync(full, 'utf8');
        const m = txt.match(/^\s*\*\s*@fileoverview\b/gm);
        if (m && m.length > 1) dupFiles.push(rel);
      }
    }
  };
  walk(PLUGIN_ROOT);
  assert.deepEqual(dupFiles, [], `发现重复 @fileoverview 注释: ${dupFiles.join(', ')}`);
}

// 4. 安全防线与死代码清理静态断言
{
  const effortSrc = readUtf8('modules/effort/effort-slider.js');
  assert.ok(!effortSrc.includes("nm.innerHTML = '<span>' +"), 'effort-slider 不应使用字符串拼接 innerHTML');

  const lsRpcSrc = readUtf8('sidecars/panel/backend/ls-rpc.mjs');
  assert.ok(
    lsRpcSrc.includes('!isStrictLoopbackUrl(urlStr)'),
    'ls-rpc 必须对自签 HTTPS 请求强制校验 strict loopback'
  );

  const updaterSrc = readUtf8('sidecars/panel/backend/plugin-updater.mjs');
  assert.ok(
    !updaterSrc.includes('_disabledLegacyPerformPluginUpdate'),
    'plugin-updater 不应残留已禁用旧更新死代码'
  );

  const zhEngineSrc = readUtf8('modules/i18n/zh-engine.js');
  assert.ok(
    zhEngineSrc.includes("hid.startsWith('ag-usage-monitor-')") &&
      zhEngineSrc.includes('MERGED_DICT'),
    'zh-engine 应包含自有 ShadowRoot 白名单与词典'
  );
  const dictMatch = zhEngineSrc.match(/const MERGED_DICT = (\{[\s\S]*?\});\r?\n/);
  assert.ok(dictMatch, 'zh-engine MERGED_DICT 必须可解析');
  const parsedDict = JSON.parse(dictMatch[1]);
  assert.ok(Object.keys(parsedDict).length > 3500, 'zh-engine 词典条数异常偏低');

  const claudeCss = readUtf8('sidecars/panel/src/styles/claude-preset.css');
  assert.ok(
    claudeCss.includes('.progress-fill:not(.tone-warn):not(.tone-danger)') &&
      claudeCss.includes('.status-tag:not(.state-warn)'),
    'claude-preset.css 必须避让预警与告急色调规则'
  );

  const kuromiCss = readUtf8('sidecars/panel/src/styles/kuromi-theme.css');
  assert.ok(
    kuromiCss.includes('[data-kuromi-theme="on"][data-color-scheme="dark"] .progress-fill:not(.tone-warn):not(.tone-danger)'),
    'kuromi-theme.css 暗色普通进度条必须避让 .tone-warn/.tone-danger'
  );
}

// 5. 配置归一化与 Schema 单测（含 8 套 composer-bottom 样式及对齐方式）
{
  const {
    ACCOUNT_QUOTA_REFRESH_MINUTES,
    COMPOSER_BOTTOM_STYLE_KEYS,
    COMPOSER_BOTTOM_ALIGN_KEYS,
    DEFAULT_STEP_TABLE_COLUMNS,
    normalizeAccountQuotaRefreshMinutes,
    normalizeAgyCliPath,
    normalizeComposerBottomAlign,
    normalizeComposerBottomStyle,
    normalizeComposerQuotaBarStyle,
    normalizeDisplayCurrency,
    normalizeMetricStageRules,
    normalizeQuotaDisplayMode,
    normalizeQuotaPaceMarker,
    normalizeQuotaResetTimeFormat,
    normalizeQuotaVisualStyle,
    normalizeStructurePresets,
    normalizeThemeAccent,
    normalizeWindowMountMode,
  } = await import('../shared/settings-normalization.mjs');
  const { normalizeFullSettings } = await import('../backend/settings-schema.mjs');

  assert.equal(COMPOSER_BOTTOM_STYLE_KEYS.length, 8);
  assert.deepEqual([...COMPOSER_BOTTOM_ALIGN_KEYS], ['center', 'between']);
  assert.equal(ACCOUNT_QUOTA_REFRESH_MINUTES.includes(0), true);
  assert.equal(normalizeAccountQuotaRefreshMinutes(0), 0);
  assert.equal(DEFAULT_STEP_TABLE_COLUMNS.includes('time'), false, 'time column should remain opt-in');
  assert.equal(normalizeDisplayCurrency('cny'), 'CNY');
  assert.equal(normalizeQuotaDisplayMode('used'), 'used');
  assert.equal(normalizeQuotaVisualStyle('ring'), 'ring');
  assert.equal(normalizeQuotaResetTimeFormat('exact'), 'exact');
  assert.equal(normalizeQuotaPaceMarker('overpace'), 'overpace');
  assert.equal(normalizeThemeAccent('#a855f7'), '#a855f7');
  assert.equal(normalizeMetricStageRules({ speed: { good: 80, info: 45, warn: 25 } }).speed.good, 80);
  assert.equal(normalizeStructurePresets([{ id: 'p1', name: 'Work', patch: {} }]).length, 1);

  assert.equal(normalizeWindowMountMode('composer-bottom'), 'composer-bottom');
  assert.equal(normalizeWindowMountMode('composer-top'), 'composer-bottom');
  assert.equal(normalizeComposerQuotaBarStyle('tab'), 'tab');
  assert.equal(normalizeComposerQuotaBarStyle('unknown'), 'transparent');

  for (let i = 0; i < COMPOSER_BOTTOM_STYLE_KEYS.length; i += 1) {
    const k = COMPOSER_BOTTOM_STYLE_KEYS[i];
    assert.equal(normalizeComposerBottomStyle(k), k);
    assert.equal(normalizeComposerBottomStyle(`0${i + 1}`), k);
  }
  assert.equal(normalizeComposerBottomStyle('invalid-style'), 'dual-bar');
  assert.equal(normalizeComposerBottomAlign('between'), 'between');
  assert.equal(normalizeComposerBottomAlign('center'), 'center');
  assert.equal(normalizeComposerBottomAlign('weird'), 'center');

  const normalized = normalizeFullSettings({
    windowMountMode: 'composer-bottom',
    composerQuotaBarStyle: 'transparent',
    composerBottomStyle: 'spark-arc',
    composerBottomAlign: 'between',
    agyCliPath: '  "C:\\Users\\Demo\\AppData\\Local\\agy\\bin\\agy.exe"  ',
  });
  assert.equal(normalized.windowMountMode, 'composer-bottom');
  assert.equal(normalized.composerBottomStyle, 'spark-arc');
  assert.equal(normalized.composerBottomAlign, 'between');
  assert.equal(normalized.agyCliPath, 'C:\\Users\\Demo\\AppData\\Local\\agy\\bin\\agy.exe');
  assert.equal(normalizeAgyCliPath('bad\npath'), '');
  assert.equal(normalizeAgyCliPath('   '), '');
}

// 6. 原生 OAuth PE 提取器（RCX / RDX / R8 栈回退）与账号等级优先级回归校验
{
  const { extractNativeOAuthClients } = await import('../backend/account-oauth.mjs');
  const { resolveNormalizedTier } = await import('../backend/api-actions.mjs');

  const buildSyntheticPe = ({ textCode, rdataBytes }) => {
    const peOff = 0x80;
    const textStart = 0x200;
    const textSize = Math.max(0x200, Math.ceil(textCode.length / 0x200) * 0x200);
    const rdataStart = textStart + textSize;
    const rdataSize = Math.max(0x200, Math.ceil(rdataBytes.length / 0x200) * 0x200);
    const textRva = 0x1000;
    const rdataRva = 0x2000;
    const buf = Buffer.alloc(rdataStart + rdataSize, 0);
    buf.writeUInt16LE(0x5a4d, 0);
    buf.writeUInt32LE(peOff, 60);
    buf.writeUInt32LE(0x4550, peOff);
    buf.writeUInt16LE(0x8664, peOff + 4);
    buf.writeUInt16LE(2, peOff + 6);
    buf.writeUInt16LE(0xf0, peOff + 20);
    const secTable = peOff + 24 + 0xf0;
    const writeSec = (idx, name, rva, size, rawStart) => {
      const off = secTable + idx * 40;
      buf.write(name, off, 8, 'ascii');
      buf.writeUInt32LE(rva, off + 12);
      buf.writeUInt32LE(size, off + 16);
      buf.writeUInt32LE(rawStart, off + 20);
    };
    writeSec(0, '.text', textRva, textSize, textStart);
    writeSec(1, '.rdata', rdataRva, rdataSize, rdataStart);
    textCode.copy(buf, textStart);
    rdataBytes.copy(buf, rdataStart);
    return buf;
  };

  const fakeId1 = '111111111111-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.apps.googleusercontent.com';
  const fakeSec1 = 'GOCSPX-SyntheticSecretOne00000000001';
  const fakeId2 = '222222222222-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.apps.googleusercontent.com';
  const fakeSec2 = 'GOCSPX-SyntheticSecretTwo00000000002';
  // Go packs strings in .rdata without NUL separators; append trailing noise to verify exact length clipping.
  const rdataPacked = Buffer.from(
    `PREFIX${fakeId1}${fakeSec1}TRAILINGASCII${fakeId2}${fakeSec2}MORENOISE`,
    'ascii'
  );
  const offId1 = rdataPacked.indexOf(fakeId1);
  const offSec1 = rdataPacked.indexOf(fakeSec1);
  const offId2 = rdataPacked.indexOf(fakeId2);
  const offSec2 = rdataPacked.indexOf(fakeSec2);

  // Case A: Antigravity 2.39.0 style RDX register allocation (`lea rdx`, `mov [rax], rdx`)
  const codeRdx = Buffer.alloc(64, 0x90);
  let p = 0;
  codeRdx.set([0x48, 0xc7, 0x40, 0x08], p); codeRdx.writeUInt32LE(fakeId1.length, p + 4); p += 8;
  codeRdx.set([0x48, 0x8d, 0x15], p); codeRdx.writeInt32LE((0x2000 + offId1) - (0x1000 + p + 7), p + 3); p += 7;
  codeRdx.set([0x48, 0x89, 0x10], p); p += 3;
  codeRdx.set([0x48, 0xc7, 0x40, 0x18], p); codeRdx.writeUInt32LE(fakeSec1.length, p + 4); p += 8;
  codeRdx.set([0x48, 0x8d, 0x15], p); codeRdx.writeInt32LE((0x2000 + offSec1) - (0x1000 + p + 7), p + 3); p += 7;
  const extractedRdx = extractNativeOAuthClients(buildSyntheticPe({ textCode: codeRdx, rdataBytes: rdataPacked }));
  assert.deepEqual(extractedRdx, [{ id: fakeId1, secret: fakeSec1 }]);

  // Case B: Stack-slot R8/R9 init (bypasses struct pattern -> verifies .rdata/.text xref fallback & exact length)
  const codeStackFallback = Buffer.alloc(64, 0x90);
  p = 0;
  codeStackFallback.set([0x4c, 0x8d, 0x05], p); // lea r8, [rip+disp]
  codeStackFallback.writeInt32LE((0x2000 + offId2) - (0x1000 + p + 7), p + 3); p += 7;
  codeStackFallback.set([0x48, 0xc7, 0x44, 0x24, 0x20], p); // mov qword [rsp+0x20], secLen
  codeStackFallback.writeUInt32LE(fakeSec2.length, p + 5); p += 9;
  codeStackFallback.set([0x4c, 0x8d, 0x0d], p); // lea r9, [rip+disp]
  codeStackFallback.writeInt32LE((0x2000 + offSec2) - (0x1000 + p + 7), p + 3); p += 7;
  const extractedFallback = extractNativeOAuthClients(
    buildSyntheticPe({ textCode: codeStackFallback, rdataBytes: rdataPacked })
  );
  assert.deepEqual(extractedFallback, [{ id: fakeId2, secret: fakeSec2 }]);

  // Case C: Tier normalization strictly honors argument precedence (free-tier must not be overridden by Pro planName)
  assert.equal(resolveNormalizedTier('free-tier', 'Antigravity Starter Quota', 'Pro'), 'free');
  assert.equal(resolveNormalizedTier('g1-pro-tier', 'Google AI Pro', 'free-tier'), 'pro');
  assert.equal(resolveNormalizedTier('g1-ultra-tier', 'Google AI Ultra', 'Pro'), 'ultra');
  assert.equal(resolveNormalizedTier('', 'Antigravity Starter Quota', 'pro'), 'free');
}

// 7. 隔离沙箱 agy CLI 查额引擎（环境隔离、Token 回读、优先路由与降级回退）回归校验
{
  const os = await import('node:os');
  const {
    buildIsolatedAgyEnv,
    discoverAgyCliBinary,
    inspectAgyCliStatus,
    parseAgyUsageJsonOutput,
    queryQuotaViaAgyCli,
  } = await import('../backend/agy-cli-quota.mjs');
  const { retrieveCredentialQuota } = await import('../backend/account-oauth.mjs');

  // Verify manual path override, directory auto-completion, invalid manual fallback, and missing CLI CloudCode fallback
  {
    const fakeFiles = new Set([
      'D:\\CustomAgy\\bin\\agy.exe',
      'C:\\AutoAgy\\agy\\bin\\agy.exe',
    ]);
    const fakeExists = (p) => fakeFiles.has(p);
    const fakeStat = (p) => ({ isFile: () => fakeFiles.has(p) });
    const fakeEnv = { LOCALAPPDATA: 'C:\\AutoAgy', PATH: '' };

    assert.equal(
      discoverAgyCliBinary({
        configuredPath: 'D:\\CustomAgy\\bin\\agy.exe',
        env: fakeEnv,
        platform: 'win32',
        existsFn: fakeExists,
        statFn: fakeStat,
      }),
      'D:\\CustomAgy\\bin\\agy.exe'
    );
    // Pasting directory containing bin/agy.exe auto-resolves to executable
    assert.equal(
      discoverAgyCliBinary({
        configuredPath: 'D:\\CustomAgy',
        env: fakeEnv,
        platform: 'win32',
        existsFn: fakeExists,
        statFn: fakeStat,
      }),
      'D:\\CustomAgy\\bin\\agy.exe'
    );
    // Invalid manual path gracefully falls back to auto-detected path
    const stFallbackAuto = await inspectAgyCliStatus({
      pathInput: 'Z:\\Missing\\agy.exe',
      env: fakeEnv,
      platform: 'win32',
      existsFn: fakeExists,
      statFn: fakeStat,
      execFileFn: async () => ({ ok: true, code: 0, stdout: '1.5.28\n', stderr: '' }),
    });
    assert.equal(stFallbackAuto.manualInvalid, true);
    assert.equal(stFallbackAuto.available, true);
    assert.equal(stFallbackAuto.resolvedPath, 'C:\\AutoAgy\\agy\\bin\\agy.exe');
    assert.equal(stFallbackAuto.version, '1.5.28');
    assert.equal(stFallbackAuto.error, 'manualNotFoundFallbackAuto');

    // No agy installed anywhere -> fallbackActive = true (CloudCode API fallback)
    const stNoCli = await inspectAgyCliStatus({
      pathInput: '',
      env: { LOCALAPPDATA: 'Z:\\None', PATH: '' },
      platform: 'win32',
      existsFn: () => false,
      statFn: () => ({ isFile: () => false }),
    });
    assert.equal(stNoCli.available, false);
    assert.equal(stNoCli.fallbackActive, true);
    assert.equal(stNoCli.error, 'notFound');
  }

  const isoEnv = buildIsolatedAgyEnv('C:\\temp\\sandbox-1', {
    PATH: 'C:\\Windows\\System32',
    HTTPS_PROXY: 'http://127.0.0.1:7897',
    AGY_ADC_AUTH: '1',
    GEMINI_API_KEY: 'leak-key',
    CLOUD_CODE_URL: 'https://bad.example.com',
  });
  assert.equal(isoEnv.AGY_CLI_FORCE_FILE_TOKEN_STORAGE, '1');
  assert.equal(isoEnv.SSH_CONNECTION, '127.0.0.1 0 127.0.0.1 0');
  assert.equal(isoEnv.AGY_CLI_NONINTERACTIVE_HEADLESS, '1');
  assert.equal(isoEnv.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
  assert.equal(isoEnv.HOME, 'C:\\temp\\sandbox-1');
  assert.equal(isoEnv.USERPROFILE, 'C:\\temp\\sandbox-1');
  assert.equal(isoEnv.HTTPS_PROXY, 'http://127.0.0.1:7897');
  assert.equal(isoEnv.AGY_ADC_AUTH, undefined);
  assert.equal(isoEnv.GEMINI_API_KEY, undefined);
  assert.equal(isoEnv.CLOUD_CODE_URL, undefined);

  const sampleAgyStdout = `Warning: noisy prelude\n${JSON.stringify({
    status: 'SUCCESS',
    command: {
      name: 'usage',
      data: {
        groups: [
          {
            name: 'Gemini Models',
            buckets: [
              { id: 'gemini-5h', window: '5h', remaining_fraction: 0.81, reset_time: '2026-12-11T11:05:23Z' },
              { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 0.94, reset_time: '2026-12-18T06:05:23Z' },
            ],
          },
          {
            name: 'Claude and GPT models',
            buckets: [
              { id: '3p-5h', window: '5h', remaining_fraction: 1 },
              { id: '3p-weekly', window: 'weekly', remaining_fraction: 1 },
            ],
          },
        ],
      },
    },
  })}`;
  const parsedUsage = parseAgyUsageJsonOutput(sampleAgyStdout);
  assert.equal(parsedUsage?.groups?.length, 2);
  assert.equal(parsedUsage.groups[0].displayName, 'Gemini Models');
  assert.equal(parsedUsage.groups[0].buckets[0].remainingFraction, 0.81);

  const tmpInstallDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuro-agy-inst-test-'));
  let observedSandboxDir = '';
  let observedInstallId = '';
  try {
    const cliRes = await queryQuotaViaAgyCli({
      email: 'sandbox.user@example.com',
      agyBin: 'C:\\fake\\agy.exe',
      installationsDir: tmpInstallDir,
      credential: {
        token: {
          access_token: 'old-at',
          refresh_token: '1//old-rt',
          token_type: 'Bearer',
          expiry: '2020-01-01T00:00:00Z',
        },
        auth_method: 'consumer',
      },
      execFileFn: async (bin, args, opts) => {
        assert.equal(bin, 'C:\\fake\\agy.exe');
        assert.deepEqual(args, ['usage', '--json']);
        assert.equal(opts.env.AGY_CLI_FORCE_FILE_TOKEN_STORAGE, '1');
        observedSandboxDir = opts.env.HOME;
        const tokFile = path.join(observedSandboxDir, '.gemini', 'antigravity-cli', 'antigravity-oauth-token');
        const idFile = path.join(observedSandboxDir, '.gemini', 'installation_id');
        assert.equal(fs.existsSync(tokFile), true);
        observedInstallId = fs.readFileSync(idFile, 'utf8').trim();
        assert.match(observedInstallId, /^[0-9a-f-]{36}$/i);
        // Simulate agy.exe refreshing the token inside the isolated sandbox
        const written = JSON.parse(fs.readFileSync(tokFile, 'utf8'));
        written.token.access_token = 'new-at-from-agy';
        written.token.refresh_token = '1//rotated-rt';
        written.token.expiry = '2030-01-01T00:00:00Z';
        fs.writeFileSync(tokFile, JSON.stringify(written), 'utf8');
        return { ok: true, code: 0, stdout: sampleAgyStdout, stderr: '' };
      },
    });
    assert.equal(cliRes.ok, true);
    assert.equal(cliRes.pools.length, 2);
    assert.equal(cliRes.pools[0].remainingPct, 81);
    assert.equal(cliRes.pools[0].weeklyRemainingPct, 94);
    assert.equal(cliRes.refreshedCredential?.token?.access_token, 'new-at-from-agy');
    assert.equal(cliRes.refreshedCredential?.token?.refresh_token, '1//rotated-rt');
    // Sandbox must be completely removed after invocation
    assert.equal(fs.existsSync(observedSandboxDir), false);

    // Retrieve quota with preferAgyCli merges agy pools + loadCodeAssist tierInfo without calling retrieveUserQuotaSummary
    let calledSummaryEndpoint = false;
    const mergedPools = await retrieveCredentialQuota('at-token', {
      email: 'sandbox.user@example.com',
      credential: { token: { access_token: 'at-token', refresh_token: '1//rt', expiry: '2030-01-01T00:00:00Z' } },
      queryAgyCliFn: async () => cliRes,
      fetchFn: async (url) => {
        if (String(url).includes('retrieveUserQuotaSummary')) {
          calledSummaryEndpoint = true;
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ currentTier: { id: 'g1-pro-tier', name: 'Google AI Pro' } }),
        };
      },
    });
    assert.equal(calledSummaryEndpoint, false, 'agy-cli primary path should skip CloudCode retrieveUserQuotaSummary');
    assert.equal(mergedPools.length, 2);
    assert.equal(mergedPools.source, 'agy-cli');
    assert.equal(mergedPools.tier, 'pro');
    assert.equal(mergedPools.tierId, 'g1-pro-tier');
  } finally {
    fs.rmSync(tmpInstallDir, { recursive: true, force: true });
  }
}

// 8. Antigravity 2.39.0 兼容、安全边界与核心缺陷回归校验
{
  const {
    buildIsolatedAgyEnv,
    discoverAgyCliBinary,
  } = await import('../backend/agy-cli-quota.mjs');
  const { inspectWindowsLnkBuffer } = await import('../backend/desktop-launcher-config.mjs');
  const { synthesizeTranscriptModelStep } = await import('../backend/transcript-fallback.mjs');
  const { normalizeMetricStageRules } = await import('../shared/settings-normalization.mjs');
  const { getCloudStatus } = await import('../backend/pricing-catalog.mjs');

  // 8.1 agy-cli 二进制白名单校验（拒绝 cmd.exe / calc.exe 等非 agy 可执行文件）
  {
    const fakeFiles = new Set(['C:\\Windows\\System32\\cmd.exe', 'D:\\Tools\\calc.exe']);
    const existsFn = (p) => fakeFiles.has(p);
    const statFn = (p) => ({ isFile: () => fakeFiles.has(p) });
    assert.equal(
      discoverAgyCliBinary({
        configuredPath: 'C:\\Windows\\System32\\cmd.exe',
        env: { PATH: '' },
        platform: 'win32',
        existsFn,
        statFn,
      }),
      '',
      'discoverAgyCliBinary 必须拒绝非 agy/antigravity-cli 可执行文件'
    );
    assert.equal(
      discoverAgyCliBinary({
        configuredPath: 'D:\\Tools\\calc.exe',
        env: { PATH: '' },
        platform: 'win32',
        existsFn,
        statFn,
      }),
      ''
    );
  }

  // 8.2 Windows 环境变量大小写无关清理（杜绝 userprofile / agy_adc_auth 残留）
  {
    const envCase = buildIsolatedAgyEnv('C:\\temp\\sandbox-case', {
      userprofile: 'C:\\Users\\RealUser',
      home: 'C:\\Users\\RealUser',
      agy_adc_auth: '1',
      gemini_api_key: 'secret-leak',
      cloud_code_url: 'https://bad.example.com',
      Path: 'C:\\Windows\\System32',
    });
    assert.equal(envCase.userprofile, undefined);
    assert.equal(envCase.home, undefined);
    assert.equal(envCase.agy_adc_auth, undefined);
    assert.equal(envCase.gemini_api_key, undefined);
    assert.equal(envCase.cloud_code_url, undefined);
    assert.equal(envCase.USERPROFILE, 'C:\\temp\\sandbox-case');
    assert.equal(envCase.HOME, 'C:\\temp\\sandbox-case');
  }

  // 8.3 normalizeMetricStageRules 单调阈值不变量（禁止 info < warn / danger < warn）
  {
    const rules = normalizeMetricStageRules({
      speed: { warn: 40 },
      cache: { warn: 70 },
      ttft: { warn: 50 },
    });
    assert.ok(rules.speed.warn < rules.speed.info && rules.speed.info < rules.speed.good);
    assert.ok(rules.cache.warn < rules.cache.info && rules.cache.info < rules.cache.good);
    assert.ok(rules.ttft.warn < rules.ttft.danger);
  }

  // 8.4 Windows .lnk 奇数偏移 UTF-16LE 字节扫描回归
  {
    const oddBuf = Buffer.alloc(256, 0);
    const targetU16 = Buffer.from('\\Antigravity.exe --remote-debugging-port=0', 'utf16le');
    targetU16.copy(oddBuf, 33);
    assert.deepEqual(inspectWindowsLnkBuffer(oddBuf), { matched: true, hasDebugPort: true });
    const ideOddBuf = Buffer.alloc(256, 0);
    Buffer.from('\\Antigravity IDE.exe --remote-debugging-port=0', 'utf16le').copy(ideOddBuf, 33);
    assert.deepEqual(inspectWindowsLnkBuffer(ideOddBuf), { matched: false, hasDebugPort: false });
  }

  // 8.5 transcript-fallback 非终态步骤状态保留
  {
    assert.equal(
      synthesizeTranscriptModelStep({ type: 'MODEL', status: 'RUNNING' }).status,
      'CORTEX_STEP_STATUS_RUNNING'
    );
    assert.equal(
      synthesizeTranscriptModelStep({ type: 'MODEL', status: 'WAITING' }).status,
      'CORTEX_STEP_STATUS_WAITING'
    );
    assert.equal(
      synthesizeTranscriptModelStep({ type: 'MODEL', status: 'PENDING' }).status,
      'CORTEX_STEP_STATUS_PENDING'
    );
  }

  // 8.6 宿主 2.39.0 兼容与前端/后端静态不变量
  {
    const zhSrc = readUtf8('modules/i18n/zh-engine.js');
    assert.ok(
      zhSrc.includes('[data-lexical-editor="true"]') &&
        zhSrc.includes('[data-base-ui-portal]') &&
        !zhSrc.includes('getThemePalette('),
      'zh-engine 必须保护 Lexical 编辑器、支持 Base UI 弹层且无 getThemePalette 未定义调用'
    );
    assert.ok(
      !/relCompactMatch\s*=\s*s\.match\(\/[^/]+\/i\)/.test(zhSrc),
      'zh-engine relCompactMatch 不应开启 /i 标志以免将 1M 误译为 1分钟前'
    );

    const effortSrc = readUtf8('modules/effort/effort-slider.js');
    assert.ok(
      effortSrc.includes('data-model-base') &&
        effortSrc.includes('data-model-label') &&
        effortSrc.includes('highlighted]:hidden') &&
        effortSrc.includes('[data-base-ui-portal]'),
      'effort-slider 必须适配 2.39.0 模型行属性与 Base UI 弹层'
    );

    const { normalizeRunningEffect } = await import('../backend/suite-manager.mjs');
    assert.equal(normalizeRunningEffect('frosted-rays'), 'frosted-rays');
    assert.equal(normalizeRunningEffect('frosted-rays-v2'), 'frosted-rays-v2');

    const themeSrc = readUtf8('modules/theme/kuromi-theme.js');
    assert.ok(
      themeSrc.includes('[data-testid="right-cluster-fade"]') &&
        themeSrc.includes('[data-testid="legacy-window-controls-reserve"]') &&
        themeSrc.includes('customWindowControls') &&
        themeSrc.includes('[data-testid="settings-sidebar"]') &&
        themeSrc.includes('agy-kuromi-frosted-rays-canvas') &&
        themeSrc.includes('initOuterFrostedWebGL') &&
        themeSrc.includes('frosted-rays-v2'),
      'kuromi-theme 必须适配 2.39.0 标题栏与设置侧栏选择器并包含磨砂光束 V1/V2 WebGL 着色器'
    );

    const oauthSrc = readUtf8('sidecars/panel/backend/account-oauth.mjs');
    assert.ok(
      oauthSrc.includes('deferServerClose') && oauthSrc.includes("res.once('finish'"),
      'account-oauth 必须在回调 HTML 响应写完后再关闭本地服务器'
    );

    const standaloneSrc = readUtf8('sidecars/panel/backend/standalone-server.mjs');
    assert.ok(
      standaloneSrc.includes("pathname === '/api/agy-cli/detect'") &&
        standaloneSrc.includes("Object.prototype.hasOwnProperty.call(data, 'agyCliPath')"),
      'standalone-server 必须阻断远端 agyCliPath 探测与篡改'
    );

    const overlaySrc = readUtf8('sidecars/panel/src/components/layout/WindowOverlayShell.js');
    const styleBlockMatch = overlaySrc.match(/sidebarAccountStyleEl\.textContent\s*=\s*`([\s\S]*?)`;/);
    assert.ok(styleBlockMatch, 'WindowOverlayShell 内联样式块应存在');
    const openBraces = (styleBlockMatch[1].match(/\{/g) || []).length;
    const closeBraces = (styleBlockMatch[1].match(/\}/g) || []).length;
    assert.equal(openBraces, closeBraces, 'WindowOverlayShell 内联 CSS 花括号必须成对平衡');

    const storeSrc = readUtf8('sidecars/panel/src/store/telemetryStore.js');
    for (const sym of [
      'normalizeAgyCliPath',
      'normalizeAutoSwitchEnabled',
      'normalizeAutoSwitchThresholdPct',
      'normalizeAutoSwitchPromptText',
      'normalizeAutoSwitchStrategy',
      'normalizeAutoSwitchTierPolicy',
      'normalizeAutoSwitchAccountPriorities',
    ]) {
      assert.ok(storeSrc.includes(sym), `telemetryStore.js 缺少必需归一化符号: ${sym}`);
    }

    const appearanceSrc = readUtf8('sidecars/panel/src/core/appearance.js');
    assert.ok(
      appearanceSrc.includes("subagent: '--ctx-subagent-msg'"),
      'appearance.js subagent 通道必须映射至 --ctx-subagent-msg'
    );

    const promptCacheCfgSrc = readUtf8('sidecars/panel/src/components/settings/PromptCacheAlertConfig.js');
    assert.ok(
      !promptCacheCfgSrc.includes("icon: 'sparkles'"),
      'PromptCacheAlertConfig 不应引用未注册的 sparkles 图标'
    );

    const claudeCss = readUtf8('sidecars/panel/src/styles/claude-preset.css');
    const kuromiCss = readUtf8('sidecars/panel/src/styles/kuromi-theme.css');
    assert.ok(claudeCss.includes('.wm-account-quota-fill:not(.is-warn):not(.is-danger)'));
    assert.ok(kuromiCss.includes('.wm-account-quota-fill:not(.is-warn):not(.is-danger)'));
    assert.ok(!claudeCss.includes('.acc-add-card'));

    const builtCss = readUtf8('sidecars/panel/styles.css');
    let cssOpen = 0;
    let cssClose = 0;
    let cssStr = '';
    for (let i = 0; i < builtCss.length; i += 1) {
      const ch = builtCss[i];
      if (cssStr) {
        if (ch === '\\') {
          i += 1;
          continue;
        }
        if (ch === cssStr) cssStr = '';
        continue;
      }
      if (ch === '"' || ch === "'") {
        cssStr = ch;
        continue;
      }
      if (ch === '{') cssOpen += 1;
      else if (ch === '}') cssClose += 1;
    }
    assert.equal(cssOpen, cssClose, `styles.css 花括号不平衡: open=${cssOpen}, close=${cssClose}`);

    const cloudStatus = getCloudStatus();
    assert.equal(
      String(cloudStatus.downloadUrl || '').includes('yuhuan-dev'),
      false,
      'KuroGravity cloudStatus.downloadUrl 不应指向上游 yuhuan-dev 下载包'
    );

    const {
      probeAgarmorDivertOnce,
      resolveAgarmorDivertPort,
      setAgarmorProxyEnabled,
    } = await import('../backend/agarmor-status.mjs');
    assert.equal(
      resolveAgarmorDivertPort({
        env: { AGARMOR_DIVERT_PORT: '50188' },
        existsFn: () => false,
      }),
      50188
    );
    const mockOnline = await probeAgarmorDivertOnce({
      port: 50100,
      httpGetFn: async (_p, reqPath) =>
        reqPath === '/__agarmor_health'
          ? {
              ok: true,
              status: 200,
              latencyMs: 1,
              error: null,
              bodyText: JSON.stringify({
                ok: true,
                mode: 'inject',
                egress: 'http://127.0.0.1:7897',
                frame: 'home',
                probeGate: true,
                uptimeSec: 120,
                requests: 15,
                shaped: 9,
                sysCacheHits: 7,
              }),
            }
          : { ok: false, status: 404, latencyMs: 1, error: null, bodyText: '' },
    });
    assert.equal(mockOnline.alive, true);
    assert.equal(mockOnline.mode, 'inject');
    assert.equal(mockOnline.requests, 15);
    assert.equal(mockOnline.shaped, 9);

    const mockOffline = await probeAgarmorDivertOnce({
      port: 50100,
      httpGetFn: async () => ({
        ok: false,
        status: 0,
        latencyMs: null,
        error: 'ECONNREFUSED',
        bodyText: '',
      }),
    });
    assert.equal(mockOffline.alive, false);
    assert.equal(mockOffline.error, 'ECONNREFUSED');

    let mockArmorEnabled = true;
    const toggleToUnload = await setAgarmorProxyEnabled({
      enabled: false,
      port: 50100,
      httpPostFn: async (_p, reqPath, payload) => {
        assert.equal(reqPath, '/__agarmor_toggle');
        mockArmorEnabled = Boolean(payload?.enabled);
        return {
          ok: true,
          status: 200,
          latencyMs: 1,
          error: null,
          bodyText: JSON.stringify({
            ok: true,
            enabled: mockArmorEnabled,
            mode: mockArmorEnabled ? 'inject' : 'passthrough',
            configuredMode: 'inject',
          }),
        };
      },
      httpGetFn: async () => ({
        ok: true,
        status: 200,
        latencyMs: 1,
        error: null,
        bodyText: JSON.stringify({
          ok: true,
          enabled: mockArmorEnabled,
          mode: mockArmorEnabled ? 'inject' : 'passthrough',
          configuredMode: 'inject',
          bypassed: 3,
          requests: 18,
          shaped: 9,
        }),
      }),
    });
    assert.equal(toggleToUnload.ok, true);
    assert.equal(toggleToUnload.status.enabled, false);
    assert.equal(toggleToUnload.status.mode, 'passthrough');
    assert.equal(toggleToUnload.status.bypassed, 3);

    const { isAllowedBridgeOrigin, isAntigravityMainPageTarget } = await import(
      '../backend/window-bridge.mjs'
    );
    assert.equal(
      isAntigravityMainPageTarget({
        type: 'page',
        url: 'http://127.0.0.1:25051/c/18fe2a6c-dbf9-442b-8f5e-9f52dffcfdc0',
        webSocketDebuggerUrl: 'ws://127.0.0.1:25048/devtools/page/DEMO',
      }),
      true,
      'Antigravity 2.40.0+ http://127.0.0.1 主窗口必须被识别为桌面主页面'
    );
    assert.equal(
      isAntigravityMainPageTarget({
        type: 'page',
        url: 'http://127.0.0.1:41362/c/18fe2a6c-dbf9-442b-8f5e-9f52dffcfdc0?extensionView=true',
        webSocketDebuggerUrl: 'ws://127.0.0.1:25048/devtools/page/EXT',
      }),
      false,
      '带 extensionView=true 的 IDE 扩展聊天子视图不得误判为桌面主页面'
    );
    assert.equal(isAllowedBridgeOrigin('http://127.0.0.1:25051'), true);
    assert.equal(isAllowedBridgeOrigin('https://127.0.0.1:25051'), true);

    const { createQuotaReservationTracker } = await import('../backend/quota-reservation.mjs');
    // 回归校验：同池从低倍率模型（Hydrogen 1.38 %/USD）切到高倍率模型（Carbon 10.0 %/USD）不得堆积假并发预占
    let persistedPayload = {
      version: 2,
      buckets: {
        'local::demo@gmail.com::Gemini::5h': {
          resetTimeMs: 1800000000000,
          lastQuotaTs: 1797060000000,
          lastOfficialUsedPct: 92.3,
          lastCycleCostUsd: 9.23,
          lastCycleCalls: 70,
          lastPricedTokens: 15600000,
          lastModelCostsUsd: { 'Gemini 4 Carbon': 9.23 },
          lastUnpricedCalls: 0,
          ratePctPerUsd: 1.3826,
          rateSamples: 1,
          rateWindow: [1.3826],
          modelRates: {
            'Gemini 4 Hydrogen': {
              ratePctPerUsd: 1.3826,
              rateSamples: 1,
              rateWindow: [1.3826],
              lastSeenMs: 1796800000000,
            },
          },
          activeLeases: [
            { amountPct: 37.3, remainingPct: 37.3, createdAtMs: 1797059000000, sessionCount: 1, confirmed: false },
            { amountPct: 33.8, remainingPct: 33.8, createdAtMs: 1797059500000, sessionCount: 1, confirmed: false },
          ],
          hasExternalUsage: true,
          externalUsedPct: 0.635,
          externalEvents: 1,
        },
      },
    };
    const qrTracker = createQuotaReservationTracker({
      loadState: () => persistedPayload,
      saveState: (next) => {
        persistedPayload = next;
      },
    });
    const healedOut = qrTracker.observeBucket({
      bucketKey: 'local::demo@gmail.com::Gemini::5h',
      poolKey: 'Gemini',
      win: '5h',
      officialUsedPct: 94.3,
      resetTimeMs: 1800000000000,
      quotaFetchedAtMs: 1797060030000,
      cycleCostUsd: 9.43,
      cycleCalls: 71,
      pricedTokens: 15900000,
      modelCostsUsd: { 'Gemini 4 Carbon': 9.43 },
      activeSessionCount10m: 1,
      recent10mCostUsd: 1.2,
      hasRunningLocalSession: true,
      nowMs: 1797060030000,
    });
    assert.equal(healedOut.reservedPct, 0, '跨倍率模型正常实扣不得残留 71% 虚假并发预占');
    assert.equal(healedOut.reservedLeaseCount, 0);

    const { buildHotSwitchOnboardingSuppressionExpr } = await import(
      '../backend/hot-switch-onboarding.mjs'
    );
    const onboardingExpr = buildHotSwitchOnboardingSuppressionExpr('demo@example.com');
    assert.equal(
      onboardingExpr.includes("storage.store('agy.onboarding.lastLoginUsername', targetEmail)"),
      false,
      '热切号守卫不得在前端 rB.email 尚未更新前提前覆写 lastLoginUsername 触发旧号回写竞态'
    );
    assert.equal(
      onboardingExpr.includes('isTargetEmailSettledInStorage()'),
      true,
      '热切号守卫必须确认 storageService 已收敛为目标邮箱后才能卸载观察器'
    );
  }
}

console.log('VERIFY_ALL_PASSED');
