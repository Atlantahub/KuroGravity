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
  'modules/theme/kuromi-theme.js',
  'modules/effort/effort-slider.js',
  'modules/permission/force-turbo.js',
  'modules/workbench/workbench.js',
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

  assert.ok(
    !fs.existsSync(path.join(PLUGIN_ROOT, 'modules', 'i18n', 'zh-engine.js')) &&
      !fs.existsSync(path.join(PLUGIN_ROOT, 'modules', 'i18n', 'custom-dict.json')),
    '旧版 CDP 中文汉化模块 modules/i18n 已移除，不应继续存在'
  );

  const panelI18nSrc = readUtf8('sidecars/panel/src/i18n/index.js');
  assert.ok(
    panelI18nSrc.includes('document.documentElement.lang') &&
      panelI18nSrc.includes('getUILanguage') &&
      !panelI18nSrc.includes('__KUROMI_I18N_ENABLED__'),
    'panel i18n 必须跟随 Antigravity 原生界面语言而非旧版 __KUROMI_I18N_ENABLED__'
  );
  const workbenchSrc = readUtf8('modules/workbench/workbench.js');
  const workbenchMgrSrc = readUtf8('sidecars/panel/backend/workbench-manager.mjs');
  assert.ok(
    workbenchSrc.includes('isHostUiChinese') &&
      workbenchSrc.includes('getUILanguage') &&
      workbenchSrc.includes("'lang'"),
    'workbench.js 必须根据宿主原生语言实时切换中英文并监听 <html lang>'
  );
  assert.ok(
    !workbenchSrc.includes('if (item.forkParentConversationId) continue;') &&
      !workbenchMgrSrc.includes('if (item.forkParentConversationId) continue;') &&
      workbenchSrc.includes('CORTEX_TRAJECTORY_TYPE_SIDE_QUESTION') &&
      workbenchMgrSrc.includes('CORTEX_TRAJECTORY_TYPE_SIDE_QUESTION'),
    '工作台前后端不得误过滤用户 Fork 对话，同时仍应过滤旁路提问'
  );
  assert.ok(
    workbenchSrc.includes('z-index:45;') &&
      !workbenchSrc.includes('z-index:9990;') &&
      workbenchSrc.includes('syncSwitchThumb') &&
      workbenchSrc.includes('*, *::before, *::after { box-sizing:border-box; }'),
    '工作台宿主层级必须低于顶栏与原生菜单（z-index:45），且顶栏切换胶囊须采用动态测量滑块与 border-box'
  );
  assert.ok(
    effortSrc.includes('isHostUiChinese') &&
      effortSrc.includes('getUILanguage') &&
      effortSrc.includes("'lang'") &&
      !effortSrc.includes('function isUiChinese('),
    'effort-slider.js 必须使用 isHostUiChinese 跟随宿主语言并监听 <html lang>'
  );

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

  // 8.6 宿主 2.39.0+ 兼容、语言自动跟随与前端/后端静态不变量
  {
    const { normalizeHostUiLocaleTag, detectHostSystemLocale } = await import('../src/i18n/index.js');
    assert.equal(normalizeHostUiLocaleTag('zh-CN'), 'zh-CN');
    assert.equal(normalizeHostUiLocaleTag('zh-TW'), 'zh-CN');
    assert.equal(normalizeHostUiLocaleTag('zh'), 'zh-CN');
    assert.equal(normalizeHostUiLocaleTag('en'), 'en-US');
    assert.equal(normalizeHostUiLocaleTag('en-US'), 'en-US');
    assert.equal(normalizeHostUiLocaleTag('ja'), 'en-US');
    assert.equal(normalizeHostUiLocaleTag('auto'), '');
    assert.equal(detectHostSystemLocale('en'), 'en-US');
    assert.equal(detectHostSystemLocale('zh-CN'), 'zh-CN');

    const { buildNativeI18nUnlockScript } = await import('../backend/suite-manager.mjs');
    const unlockScript = buildNativeI18nUnlockScript();
    new Function(unlockScript);
    assert.ok(
      unlockScript.includes('i18nObj.setEnabled(true)') &&
        !unlockScript.includes('setLocale('),
      '官方多语言自解锁脚本必须仅调用 setEnabled(true)，绝不强锁指定语种'
    );
    const bridgeSrc = readUtf8('sidecars/panel/backend/window-bridge.mjs');
    assert.ok(
      bridgeSrc.includes('needsNativeI18nUnlock') &&
        bridgeSrc.includes('buildNativeI18nUnlockScript'),
      'window-bridge.mjs 必须探测并在重启后自动解锁宿主官方多语言'
    );

    const effortSrc = readUtf8('modules/effort/effort-slider.js');
    assert.ok(
      effortSrc.includes('data-model-base') &&
        effortSrc.includes('data-model-label') &&
        effortSrc.includes('highlighted]:hidden') &&
        effortSrc.includes('[data-base-ui-portal]'),
      'effort-slider 必须适配 2.39.0 模型行属性与 Base UI 弹层'
    );

    const { normalizeRunningEffect, normalizeSuiteConfig } = await import('../backend/suite-manager.mjs');
    assert.equal(normalizeRunningEffect('frosted-rays'), 'frosted-rays');
    assert.equal(normalizeRunningEffect('frosted-rays-v2'), 'frosted-rays');
    assert.equal(normalizeSuiteConfig({}).idleDitherBeamEnabled, false);
    assert.equal(normalizeSuiteConfig({ idleDitherBeamEnabled: true }).idleDitherBeamEnabled, true);

    const themeSrc = readUtf8('modules/theme/kuromi-theme.js');
    assert.ok(
      themeSrc.includes('[data-testid="right-cluster-fade"]') &&
        themeSrc.includes('[data-testid="legacy-window-controls-reserve"]') &&
        themeSrc.includes('customWindowControls') &&
        themeSrc.includes('[data-testid="settings-sidebar"]') &&
        themeSrc.includes('agy-kuromi-frosted-rays-canvas') &&
        themeSrc.includes('initOuterFrostedWebGL') &&
        !themeSrc.includes('FROSTED_RAYS_VARIANT') &&
        !themeSrc.includes('data-kuromi-outer-effect="frosted-rays-v2"') &&
        themeSrc.includes('agy-kuromi-idle-dither-canvas') &&
        themeSrc.includes('initIdleDitherWebGL') &&
        themeSrc.includes('bayer4') &&
        themeSrc.includes('roundedBoxPerimT') &&
        themeSrc.includes('u_exitProg') &&
        themeSrc.includes('u_moodCalm') &&
        themeSrc.includes('IDLE_DITHER_BEAM_ENABLED'),
      'kuromi-theme 必须保留磨砂光束并移除 V2，同时包含独立待机点阵光束与对话破碎 WebGL 引擎'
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

    const mockCid = '5d13f8be-c38c-4243-b97b-6a92faa3f04d';
    const toggleCleanSession = await setAgarmorProxyEnabled({
      conversationId: mockCid,
      cleanHistory: true,
      port: 50100,
      httpPostFn: async (_p, reqPath, payload) => {
        assert.equal(reqPath, '/__agarmor_toggle');
        assert.equal(payload.conversationId, mockCid);
        assert.equal(payload.cleanHistory, true);
        return {
          ok: true,
          status: 200,
          latencyMs: 1,
          error: null,
          bodyText: JSON.stringify({
            ok: true,
            enabled: false,
            cleanSessions: [mockCid],
            mode: 'passthrough',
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
          enabled: false,
          cleanSessions: [mockCid],
          mode: 'passthrough',
          configuredMode: 'inject',
        }),
      }),
    });
    assert.equal(toggleCleanSession.ok, true);
    assert.deepEqual(toggleCleanSession.status.cleanSessions, [mockCid]);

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

    // 回归校验：Antigravity 2.40+ 双槽位（unified vs legacy）凭据规范化、自动分类、抓取与自动备份切号
    const {
      handleAccountCredentialAction,
      normalizeAccountCredentialObject,
      serializeVaultCredential,
    } = await import('../backend/account-switch.mjs');
    const { resolveGoogleCredential } = await import('../backend/account-oauth.mjs');
    const legacyClientId = '111111111111-synthetic-legacy-client-000001.apps.googleusercontent.com';
    const unifiedClientId = '222222222222-synthetic-unified-client-00001.apps.googleusercontent.com';

    const normUnified = normalizeAccountCredentialObject(
      {
        client_id: unifiedClientId,
        token: { refresh_token: '1//unified-rt-sample-000001' },
        unified: true,
      },
      { allowedClientIds: [legacyClientId, unifiedClientId] }
    );
    assert.equal(normUnified?.unified, true, 'unified 凭据规范化必须保留 unified: true');
    assert.equal(
      JSON.parse(serializeVaultCredential(normUnified)).unified,
      true,
      'serializeVaultCredential 落盘最小化时必须保留 unified: true'
    );

    // 验证 resolveGoogleCredential 能自动识别 unified RT 并优先使用对应 client
    const refreshCalls = [];
    const resolvedUnified = await resolveGoogleCredential(
      { token: { refresh_token: '1//rt-unified-0001', access_token: '', expiry: '1970-01-01T00:00:00Z' } },
      {
        isUnifiedClient: (cid) => cid === unifiedClientId,
        getClients: async () => [
          { id: legacyClientId, secret: 'GOCSPX-SyntheticLegacy0000000001' },
          { id: unifiedClientId, secret: 'GOCSPX-SyntheticUnified000000001' },
        ],
        fetchFn: async (url, init) => {
          if (String(url).includes('/token')) {
            const body = new URLSearchParams(String(init?.body || ''));
            const cid = body.get('client_id');
            refreshCalls.push(cid);
            if (cid !== unifiedClientId) {
              return { ok: false, status: 400, json: async () => ({ error: 'unauthorized_client' }) };
            }
            return {
              ok: true,
              status: 200,
              json: async () => ({ access_token: 'ya29.uni', expires_in: 3600 }),
            };
          }
          return {
            ok: true,
            status: 200,
            json: async () => ({ email: 'native-uni@example.com', verified_email: true, name: 'Native' }),
          };
        },
      }
    );
    assert.deepEqual(refreshCalls, [legacyClientId, unifiedClientId]);
    assert.equal(resolvedUnified.credential.unified, true, '由 unified OAuth client 刷新的凭据必须自动标记 unified: true');

    // 验证：本地未入库 unified 账号在切号至 legacy 账号时自动备份，且 switch 正确传递 unified=false + writer_id
    const vaultMap = new Map([
      [
        'legacy@example.com',
        JSON.stringify({
          token: { refresh_token: '1//legacy-rt-000001', token_type: 'Bearer' },
          auth_method: 'consumer',
        }),
      ],
    ]);
    let lastSwitchReq = null;
    let hostActiveEmail = 'native-uni@example.com';
    const mockStore = async (req) => {
      if (req.action === 'list') {
        return { accounts: [...vaultMap.keys()], selectedEmail: '', quotas: {} };
      }
      if (req.action === 'read') {
        if (!vaultMap.has(req.email)) return { error: 'notFound' };
        return { credential: vaultMap.get(req.email) };
      }
      if (req.action === 'readCurrent') {
        return {
          slot: 'unified',
          credential: JSON.stringify({
            token: {
              access_token: 'ya29.live-uni',
              refresh_token: '1//live-uni-rt-000001',
              token_type: 'Bearer',
              expiry: '2099-01-01T00:00:00.000Z',
            },
            auth_method: 'consumer',
            unified: true,
            id_token_email: 'native-uni@example.com',
          }),
        };
      }
      if (req.action === 'save') {
        vaultMap.set(req.email, req.credential);
        return { accounts: [...vaultMap.keys()], selectedEmail: '', quotas: {} };
      }
      if (req.action === 'switch') {
        lastSwitchReq = req;
        hostActiveEmail = req.email;
        vaultMap.set(req.email, req.vaultCredential || vaultMap.get(req.email));
        return { accounts: [...vaultMap.keys()], selectedEmail: req.email, quotas: {} };
      }
      return { error: 'unsupported' };
    };
    const mockResolve = async (credObj) => {
      const rt = credObj?.token?.refresh_token || '';
      if (rt === '1//live-uni-rt-000001') {
        return {
          email: 'native-uni@example.com',
          name: 'Native',
          picture: '',
          credential: { ...credObj, unified: true, id_token_email: 'native-uni@example.com' },
        };
      }
      return {
        email: 'legacy@example.com',
        name: 'Legacy',
        picture: '',
        credential: {
          token: {
            access_token: 'ya29.legacy',
            refresh_token: '1//legacy-rt-000001',
            token_type: 'Bearer',
            expiry: '2099-01-01T00:00:00.000Z',
          },
          auth_method: 'consumer',
          id_token_email: 'legacy@example.com',
        },
      };
    };
    const mockRpc = async (method) => {
      if (method === 'GetUserStatus') return { userStatus: { email: hostActiveEmail } };
      return {};
    };
    // 故意不传 activeEmail，验证后端自动通过 GetUserStatus 备份当前本地 unified 账号
    const swToLegacy = await handleAccountCredentialAction(
      { action: 'switch', email: 'legacy@example.com' },
      { platform: 'win32', store: mockStore, rpc: mockRpc, resolveCredential: mockResolve }
    );
    assert.equal(swToLegacy.confirmed, true);
    assert.equal(vaultMap.has('native-uni@example.com'), true, '切离未入库的本地登录账号前必须自动备份至凭据库');
    assert.equal(JSON.parse(vaultMap.get('native-uni@example.com')).unified, true, '自动备份的本地 unified 账号必须保留 unified: true');
    assert.equal(lastSwitchReq?.unified, false, '切向 legacy 账号时必须显式传入 unified=false 以清理 unified 槽位与标志文件');
    const writtenLegacyObj = JSON.parse(lastSwitchReq.credential);
    assert.equal(Boolean(writtenLegacyObj.unified), false);
    assert.equal(typeof writtenLegacyObj.writer_id, 'string');
    assert.ok(writtenLegacyObj.writer_id.length >= 20, '切号写入宿主凭据必须附带新 writer_id');

    // 再切回刚刚自动备份的 native-uni@example.com，验证传入 unified=true 且 payload 带 unified: true
    const swBackUni = await handleAccountCredentialAction(
      { action: 'switch', email: 'native-uni@example.com' },
      { platform: 'win32', store: mockStore, rpc: mockRpc, resolveCredential: mockResolve }
    );
    assert.equal(swBackUni.confirmed, true);
    assert.equal(lastSwitchReq?.unified, true, '切回 unified 账号时必须传入 unified=true 写入 antigravity-unified 槽位');
    const writtenUniObj = JSON.parse(lastSwitchReq.credential);
    assert.equal(writtenUniObj.unified, true);
    assert.equal(writtenUniObj.aicode_scope_sign_out_attempted_at, undefined);

    // 回归校验：JSON 数组登录格式 [{"email":"...","refresh_token":"1//..."}]（含 BOM、尾逗号、数组、单条 save、userinfo 缺 scope 兜底）
    const { extractCredentialInputs, normalizeAccountCredential } = await import(
      '../backend/account-switch.mjs'
    );
    const sampleArrayJson = `\uFEFF[\n  {\n    "email": "demo-json@example.com",\n    "refresh_token": "1//0ex-SyntheticRefreshTokenSample000000001",\n  },\n]`;
    const extractedArr = extractCredentialInputs(sampleArrayJson);
    assert.equal(extractedArr.length, 1, 'JSON 数组（含 BOM 与尾逗号）必须解析出 1 条凭据');
    const parsedArrItem = JSON.parse(extractedArr[0]);
    assert.equal(parsedArrItem.token.refresh_token, '1//0ex-SyntheticRefreshTokenSample000000001');
    assert.equal(parsedArrItem.id_token_email, 'demo-json@example.com');
    const singleNorm = normalizeAccountCredential(sampleArrayJson);
    assert.ok(singleNorm, '单条 save 也必须兼容单元素 JSON 数组格式');
    assert.equal(JSON.parse(singleNorm).id_token_email, 'demo-json@example.com');

    // 验证当 refresh_token 校验通过但 userinfo 报 403 缺 scope 时，优先回退到 Google 返回的 id_token 或导入 JSON 的 email
    const scopeRestricted = await resolveGoogleCredential(parsedArrItem, {
      isUnifiedClient: (cid) => cid === unifiedClientId,
      getClients: async () => [{ id: legacyClientId, secret: 'GOCSPX-SyntheticLegacy0000000001' }],
      fetchFn: async (url) => {
        if (String(url).includes('/token')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ access_token: 'ya29.scoped', expires_in: 3600 }),
          };
        }
        return { ok: false, status: 403, json: async () => ({ error: 'insufficient_scope' }) };
      },
    });
    assert.equal(scopeRestricted.email, 'demo-json@example.com');

    // 回归校验：已移除「额度变化」趋势卡片（AccountQuotaTrendCard）
    const accSectionSrc = readUtf8('sidecars/panel/src/views/settings/AccountManagerSection.js');
    assert.equal(
      accSectionSrc.includes('AccountQuotaTrendCard'),
      false,
      'AccountManagerSection 不应再引用已移除的 AccountQuotaTrendCard'
    );

    // 回归校验：版本号热更新引擎（云端版本检测、ZIP 原子覆盖保留自定义词典、Git 脏工作区保护、无缝热重载触发）
    const {
      applyStagedPluginDirectory,
      performPluginUpdate,
      syncCloudCatalog,
    } = await import('../backend/plugin-updater.mjs');
    const {
      getCloudStatus: getHotCloudStatus,
      rebuildActiveCatalog: rebuildHotCatalog,
    } = await import('../backend/pricing-catalog.mjs');
    const { cloudSyncState } = await import('../backend/config.mjs');
    const osMod = await import('node:os');

    // 1) 验证云端 Release 版本高于本地时 updateAvailable 正确置为 true
    const prevRemoteRelVer = cloudSyncState.remoteReleaseVersion;
    const prevRelTag = cloudSyncState.releaseTag;
    const prevRelNotes = cloudSyncState.releaseNotes;
    try {
      cloudSyncState.remoteReleaseVersion = '9.9.9';
      cloudSyncState.releaseTag = 'v9.9.9';
      cloudSyncState.releaseNotes = 'Hot update test release';
      rebuildHotCatalog();
      const stUpd = getHotCloudStatus();
      assert.equal(stUpd.updateAvailable, true, '远端更高版本号必须触发 updateAvailable=true');
      assert.equal(stUpd.latestPluginVersion, '9.9.9');
      assert.equal(stUpd.releaseTag, 'v9.9.9');
      assert.equal(stUpd.releaseNotes, 'Hot update test release');
    } finally {
      cloudSyncState.remoteReleaseVersion = prevRemoteRelVer;
      cloudSyncState.releaseTag = prevRelTag;
      cloudSyncState.releaseNotes = prevRelNotes;
      rebuildHotCatalog();
    }

    // 2) 验证 ZIP 暂存目录原子覆写保留 .data 且拒绝缺文件包
    const hotSandbox = fs.mkdtempSync(path.join(osMod.tmpdir(), 'kuro-hot-upd-test-'));
    try {
      const targetRoot = path.join(hotSandbox, 'target');
      const stagedRoot = path.join(hotSandbox, 'staged');
      const badRoot = path.join(hotSandbox, 'bad');
      const seedTree = (root, ver, themeText) => {
        fs.mkdirSync(path.join(root, 'sidecars', 'panel'), { recursive: true });
        fs.mkdirSync(path.join(root, 'modules', 'theme'), { recursive: true });
        fs.mkdirSync(path.join(root, '.data'), { recursive: true });
        fs.writeFileSync(path.join(root, 'plugin.json'), JSON.stringify({ name: 'kurogravity', version: ver }));
        fs.writeFileSync(path.join(root, 'sidecars', 'panel', 'main.mjs'), '// main ' + ver);
        fs.writeFileSync(path.join(root, 'sidecars', 'panel', 'app.js'), '// app ' + ver);
        fs.writeFileSync(path.join(root, 'sidecars', 'panel', 'styles.css'), '/* css ' + ver + ' */');
        fs.writeFileSync(path.join(root, 'modules', 'theme', 'kuromi-theme.js'), themeText);
        fs.writeFileSync(path.join(root, '.data', 'keep.txt'), 'secret-user-data');
      };
      seedTree(targetRoot, '2.0.0', '// old theme');
      seedTree(stagedRoot, '2.1.0', '// new theme 2.1.0');

      const applied = applyStagedPluginDirectory(stagedRoot, targetRoot);
      assert.equal(applied.version, '2.1.0');
      assert.equal(
        JSON.parse(fs.readFileSync(path.join(targetRoot, 'plugin.json'), 'utf8')).version,
        '2.1.0'
      );
      assert.equal(
        fs.readFileSync(path.join(targetRoot, 'modules', 'theme', 'kuromi-theme.js'), 'utf8'),
        '// new theme 2.1.0'
      );
      assert.equal(
        fs.readFileSync(path.join(targetRoot, '.data', 'keep.txt'), 'utf8'),
        'secret-user-data',
        '热更新覆写必须保留 .data 用户数据目录'
      );

      // 缺少核心文件时必须直接拒绝
      fs.mkdirSync(badRoot, { recursive: true });
      fs.writeFileSync(path.join(badRoot, 'plugin.json'), JSON.stringify({ name: 'kurogravity', version: '2.2.0' }));
      assert.throws(() => applyStagedPluginDirectory(badRoot, targetRoot), /缺少核心文件/);

      // 3) 端到端模拟 performPluginUpdate（ZIP 模式）+ 触发无缝热重载回调
      let restartDelay = -1;
      const e2eRes = await performPluginUpdate({
        pluginRoot: targetRoot,
        syncFn: async () => ({
          currentPluginVersion: '2.2.0',
          latestPluginVersion: '9.9.0',
          updateAvailable: true,
          releaseTag: 'v9.9.0',
          downloadUrl: 'https://codeload.github.com/Atlantahub/KuroGravity/zip/refs/tags/v9.9.0',
        }),
        downloadBufferFn: async () => Buffer.alloc(256, 0x50),
        extractZipFn: async (_zipPath, destDir) => {
          seedTree(path.join(destDir, 'KuroGravity-9.9.0'), '9.9.0', '// new theme 9.9.0');
        },
        restartFn: (ms) => {
          restartDelay = ms;
        },
      });
      assert.equal(e2eRes.ok, true);
      assert.equal(e2eRes.updated, true);
      assert.equal(e2eRes.restarting, true);
      assert.equal(e2eRes.method, 'zip');
      assert.equal(restartDelay, 400, '热更新完成后必须调度 Worker 平滑热重载');
      assert.equal(
        JSON.parse(fs.readFileSync(path.join(targetRoot, 'plugin.json'), 'utf8')).version,
        '9.9.0'
      );

      // 4) Git 模式脏工作区保护验证
      fs.mkdirSync(path.join(targetRoot, '.git'), { recursive: true });
      const dirtyRes = await performPluginUpdate({
        pluginRoot: targetRoot,
        syncFn: async () => ({
          currentPluginVersion: '9.9.0',
          latestPluginVersion: '9.9.1',
          updateAvailable: true,
        }),
        gitUpdateFn: async () => ({
          ok: false,
          updated: false,
          dirtyWorktree: true,
          message: 'dirty worktree',
        }),
      });
      assert.equal(dirtyRes.ok, false);
      assert.equal(dirtyRes.dirtyWorktree, true);
      assert.equal(typeof syncCloudCatalog, 'function');
    } finally {
      fs.rmSync(hotSandbox, { recursive: true, force: true });
    }
  }
}

// 14. 上游高价值特性吸收与 Kuromi/Claude 双主题适配回归校验（v1.6.3-1.6.5 + main）
{
  // 14.1 最新模型价格表（Gemini Helium 16 变体 + GPT-6.2/6.3）
  const catalog = JSON.parse(readUtf8('pricing-catalog.json'));
  assert.ok(catalog.pricing['gemini-4-helium-max'], 'pricing-catalog 必须包含 gemini-4-helium-max');
  assert.ok(catalog.pricing['gemini-4-helium-xhigh'], 'pricing-catalog 必须包含 gemini-4-helium-xhigh');
  assert.ok(catalog.pricing['gemini-helium-low'], 'pricing-catalog 必须包含 gemini-helium-low');
  assert.ok(catalog.pricing['gpt-6.3-astra'], 'pricing-catalog 必须包含 gpt-6.3-astra');
  assert.ok(catalog.pricing['gpt-6.2-sol'], 'pricing-catalog 必须包含 gpt-6.2-sol');

  // 14.2 后端 P0 稳定性与准确性修复静态校验
  const lsRpcSrc = readUtf8('sidecars/panel/backend/ls-rpc.mjs');
  assert.ok(
    lsRpcSrc.includes('GetCascadeTrajectorySteps') &&
      lsRpcSrc.includes('GetCascadeTrajectoryGeneratorMetadata'),
    'ls-rpc 必须允许 GetCascadeTrajectorySteps / GetCascadeTrajectoryGeneratorMetadata'
  );
  assert.ok(
    readUtf8('sidecars/panel/backend/cli-sqlite-reader.mjs').includes('supersedesRunning'),
    'cli-sqlite-reader 必须包含 supersedesRunning 防止已完成 CLI 会话卡死在运行中'
  );
  assert.ok(
    readUtf8('sidecars/panel/backend/local-scanner.mjs').includes('GetCascadeTrajectorySteps'),
    'local-scanner 必须包含截断轨迹分页补拉逻辑'
  );
  assert.ok(
    readUtf8('sidecars/panel/backend/quota-reservation.mjs').includes('qrIsSingleWindowPostRefundBounce'),
    'quota-reservation 必须包含单窗退款反弹防抖与并发临时租约驱逐'
  );
  const wbSrc = readUtf8('sidecars/panel/backend/window-bridge.mjs');
  assert.ok(
    wbSrc.includes('recoverWindowsLiveCdpPorts') && wbSrc.includes('probeBrowserCdpVersion'),
    'window-bridge 必须包含 Windows 进程态 CDP 端口兜底与休眠唤醒自愈'
  );

  // 14.3 Token 计数单位与当前模型动态额度槽位
  const {
    TOPBAR_SLOT_KEYS,
    TOKEN_UNIT_MODES,
    normalizeTokenUnitMode,
  } = await import('../shared/settings-normalization.mjs');
  const {
    formatCompactTokens,
    resolveCurrentModelQuotaSlotSummary,
    resolveCapsuleQuotaSlotPct,
  } = await import('../shared/telemetry-display-rules.mjs');
  const { normalizeFullSettings } = await import('../backend/settings-schema.mjs');

  assert.deepEqual([...TOKEN_UNIT_MODES], ['compact', 'cjk', 'auto']);
  assert.equal(normalizeTokenUnitMode('cjk'), 'cjk');
  assert.equal(normalizeTokenUnitMode('auto'), 'auto');
  assert.equal(normalizeTokenUnitMode('weird'), 'compact');
  assert.equal(normalizeFullSettings({ tokenUnitMode: 'cjk' }).tokenUnitMode, 'cjk');
  assert.equal(TOPBAR_SLOT_KEYS.includes('current_model_quota'), true);

  assert.equal(formatCompactTokens(125_000, { tokenUnitMode: 'cjk' }), '12.5万');
  assert.equal(formatCompactTokens(230_000_000, { tokenUnitMode: 'cjk' }), '2.30亿');
  assert.equal(formatCompactTokens(8420, { tokenUnitMode: 'cjk' }), '8420');
  assert.equal(formatCompactTokens(125_000, { tokenUnitMode: 'compact' }), '125.0k');
  assert.equal(formatCompactTokens(125_000, { tokenUnitMode: 'auto', isZhLocale: true }), '12.5万');
  assert.equal(formatCompactTokens(125_000, { tokenUnitMode: 'auto', isZhLocale: false }), '125.0k');

  const mockQuotas = {
    activePool: { poolKey: 'Gemini', poolLabel: 'Gemini', remainingPct: 72, weeklyRemainingPct: 80 },
    pools: [
      { poolKey: 'Gemini', poolLabel: 'Gemini', remainingPct: 72, weeklyRemainingPct: 80 },
      { poolKey: 'Claude & GPT', poolLabel: 'Claude & GPT', remainingPct: 34, weeklyRemainingPct: 60 },
      { poolKey: 'Argon', poolLabel: 'Argon', weeklyRemainingPct: 55 },
    ],
  };
  const claudeDyn = resolveCurrentModelQuotaSlotSummary(mockQuotas, { model: 'Claude Opus 5.5' });
  assert.equal(claudeDyn?.roundedPct, 34);
  assert.equal(claudeDyn?.poolPrefix, 'C5h');
  const geminiDyn = resolveCurrentModelQuotaSlotSummary(mockQuotas, { model: 'Gemini 4 Helium Max' });
  assert.equal(geminiDyn?.roundedPct, 72);
  assert.equal(geminiDyn?.poolPrefix, 'G5h');
  assert.equal(resolveCapsuleQuotaSlotPct(mockQuotas, 'current_model_quota', { model: 'GPT-6.3 Astra' }), 34);

  // 14.4 缓存未命中归因（冷启动/纯稀释过滤 + 5 级优先级）与按轮折叠汇总
  const {
    annotateStepCacheMisses,
    buildTurnRollups,
    getStepSelectionKey,
  } = await import('../src/core/stepInspector.js');
  const t0 = 1_700_000_000_000;
  const diagSteps = [
    // Step 1: 冷启动，不应被误判
    { cascadeId: 'c1', stepIndex: 1, turnIndex: 1, turnPrompt: 'Init', modelKey: 'claude-opus-5-5', family: 'Claude', inputTokens: 12000, cacheReadTokens: 0, outputTokens: 400, contextTokens: 12400, costUsd: 0.08, createdAtMs: t0, totalDurationSec: 4 },
    // Step 2: 纯稀释（cacheRead 11000 >= 12000 * 0.85），不应误判
    { cascadeId: 'c1', stepIndex: 2, turnIndex: 1, turnPrompt: 'Init', modelKey: 'claude-opus-5-5', family: 'Claude', inputTokens: 15000, cacheReadTokens: 11000, outputTokens: 500, contextTokens: 26500, costUsd: 0.10, createdAtMs: t0 + 30_000, totalDurationSec: 5 },
    // Step 3: TTL 过期（间隔 420s > 300s，cacheRead = 0）
    { cascadeId: 'c1', stepIndex: 3, turnIndex: 2, turnPrompt: 'After idle', modelKey: 'claude-opus-5-5', family: 'Claude', inputTokens: 26000, cacheReadTokens: 0, outputTokens: 600, contextTokens: 26600, costUsd: 0.16, createdAtMs: t0 + 450_000, totalDurationSec: 6 },
    // Step 4: 切换模型（Claude -> Gemini）
    { cascadeId: 'c1', stepIndex: 4, turnIndex: 2, turnPrompt: 'After idle', modelKey: 'gemini-4-helium-max', family: 'Gemini', inputTokens: 26500, cacheReadTokens: 0, outputTokens: 500, contextTokens: 27000, costUsd: 0.05, createdAtMs: t0 + 470_000, totalDurationSec: 3 },
    // Step 5: 前缀变更（部分命中 10000 < 26500 * 0.85，同模型未超时）
    { cascadeId: 'c1', stepIndex: 5, turnIndex: 2, turnPrompt: 'After idle', modelKey: 'gemini-4-helium-max', family: 'Gemini', inputTokens: 17000, cacheReadTokens: 10000, outputTokens: 400, contextTokens: 27400, costUsd: 0.04, createdAtMs: t0 + 500_000, totalDurationSec: 3 },
  ];
  const missMap = annotateStepCacheMisses(diagSteps);
  assert.equal(missMap.has(getStepSelectionKey(diagSteps[0])), false, '冷启动首步不应报缓存未命中');
  assert.equal(missMap.has(getStepSelectionKey(diagSteps[1])), false, '纯输入稀释不应报缓存未命中');
  assert.equal(missMap.get(getStepSelectionKey(diagSteps[2]))?.reason, 'ttl_expired');
  assert.ok(missMap.get(getStepSelectionKey(diagSteps[2]))?.extraCostUsd > 0);
  assert.equal(missMap.get(getStepSelectionKey(diagSteps[3]))?.reason, 'model_switch');
  assert.equal(missMap.get(getStepSelectionKey(diagSteps[4]))?.reason, 'prefix_changed');

  const rollups = buildTurnRollups([...diagSteps].reverse(), { cacheMissMap: missMap });
  assert.equal(rollups.length, 2);
  assert.equal(rollups[0].turnOrder, 2);
  assert.equal(rollups[0].stepCount, 3);
  assert.equal(rollups[0].cacheMissCount, 3);
  assert.equal(rollups[1].turnOrder, 1);
  assert.equal(rollups[1].stepCount, 2);
  assert.equal(rollups[1].contextDeltaTokens, 26500 - 12400);

  // 14.5 模型拥堵雷达（16 时隙分模型健康度聚合）
  const { buildModelCongestionRadar } = await import('../backend/usage-aggregator.mjs');
  const radarStart = t0;
  const radarEnd = t0 + 16 * 60_000;
  const radar = buildModelCongestionRadar(
    [
      {
        tMs: radarStart + 30_000,
        mInfo: { key: 'gemini-4-helium-max', label: 'Gemini 4 Helium Max', shortName: 'Helium Max', family: 'Gemini' },
        ttftSec: 1.8,
        hasAnomaly: false,
        isDangerAnomaly: false,
        rawStep: { isComplete: true, outputTokens: 300, totalDurationSec: 5, nativeTtftSec: 1.8, nativeStreamSec: 3.2 },
      },
      {
        tMs: radarStart + 5 * 60_000 + 10_000,
        mInfo: { key: 'gemini-4-helium-max', label: 'Gemini 4 Helium Max', shortName: 'Helium Max', family: 'Gemini' },
        ttftSec: 16.5,
        hasAnomaly: true,
        isDangerAnomaly: true,
        rawStep: { isComplete: true, outputTokens: 100, totalDurationSec: 25, nativeTtftSec: 16.5, nativeStreamSec: 8.5 },
      },
    ],
    radarStart,
    radarEnd,
    radarEnd
  );
  assert.equal(radar.bucketCount, 16);
  assert.equal(radar.models.length, 1);
  assert.equal(radar.models[0].slots[0].level, 'smooth');
  assert.equal(radar.models[0].slots[1].level, 'idle');
  assert.equal(radar.models[0].slots[5].level, 'congested');

  // 14.6 Kuromi & Claude 双主题新组件样式覆盖校验
  const kuromiCss = readUtf8('sidecars/panel/src/styles/kuromi-theme.css');
  const claudeCss = readUtf8('sidecars/panel/src/styles/claude-preset.css');
  for (const token of ['.steps-turn-card', '.cons-radar-cell.is-smooth', '.cons-radar-tooltip', '.cons-expand-btn']) {
    assert.ok(kuromiCss.includes(token), `kuromi-theme.css 缺少 ${token} 适配`);
    assert.ok(claudeCss.includes(token), `claude-preset.css 缺少 ${token} 适配`);
  }

  // 14.7 强制极速模式（非极速权限感知与自动点击引擎）归一化与模块注入回归校验
  const {
    buildForceTurboInjectionScript,
    getSuiteModuleVersions,
    normalizeSuiteConfig,
  } = await import('../backend/suite-manager.mjs');
  assert.equal(normalizeSuiteConfig({}).forceTurboEnabled, false, 'forceTurboEnabled 默认应为关闭');
  assert.equal(normalizeSuiteConfig({ forceTurboEnabled: true }).forceTurboEnabled, true);
  assert.equal(normalizeSuiteConfig({ forceTurboEnabled: 'yes' }).forceTurboEnabled, false);
  const vOff = getSuiteModuleVersions(normalizeSuiteConfig({ forceTurboEnabled: false }));
  const vOn = getSuiteModuleVersions(normalizeSuiteConfig({ forceTurboEnabled: true }));
  assert.ok(vOff.forceTurboVer.endsWith(':0'));
  assert.ok(vOn.forceTurboVer.endsWith(':1'));
  assert.notEqual(vOff.forceTurboVer, vOn.forceTurboVer);
  const ftScript = buildForceTurboInjectionScript(true);
  assert.ok(ftScript.includes('__KUROMI_FORCE_TURBO_ENABLED__'));
  assert.ok(ftScript.includes('inline-permission-scope-5'));
  assert.ok(ftScript.includes('interaction-continue-button'));
  assert.ok(ftScript.includes('ask-question-option'));
  assert.ok(ftScript.includes('permissions-selector-trigger'));

  // 14.8 推理等级滑条防闪烁、焦点护盾、松手单次提交与防穿透拖拽回归校验
  {
    const effortSrc = readUtf8('modules/effort/effort-slider.js');
    assert.ok(
      effortSrc.includes('function isClosingModelSetter(') &&
        effortSrc.includes('nonClosingSetter'),
      'extractAntigravityContext 必须跳过会关闭菜单的 setSelectedModel 包装函数'
    );
    assert.ok(
      effortSrc.includes('cleanupActiveFocusShield') &&
        effortSrc.includes('shouldBlockFocusTarget') &&
        effortSrc.includes('var stillOpen = Boolean('),
      'runWithoutFocusSteal 必须具备异步 Lexical 焦点护盾且不重复调用 setIsOpen(true)'
    );
    assert.ok(
      effortSrc.includes("section.setAttribute('data-base-ui-swipe-ignore', '')") &&
        effortSrc.includes('armPostDragAbsorber') &&
        effortSrc.includes("window.addEventListener('pointermove', onWinPointerMove, true)") &&
        effortSrc.includes("window.addEventListener('mouseup', onWinMouseUp, true)") &&
        effortSrc.includes("window.addEventListener('pointerdown', onNextPointerDown, true)"),
      'effort-slider 必须具备 window capture 拖拽护盾、松手防穿透点击吸收与下次按下自动解除机制'
    );
    const moveFnMatch = effortSrc.match(/function onWinPointerMove\(e\)\s*\{[\s\S]*?\n\s{6}\}/);
    assert.ok(moveFnMatch, '应存在 onWinPointerMove 拖拽预览处理函数');
    assert.equal(
      moveFnMatch[0].includes('commitIdx(') || moveFnMatch[0].includes('commitOption('),
      false,
      'onWinPointerMove 拖拽过程中不得高频提交模型切换（必须延迟至松手单次提交以防闪烁）'
    );
    const pdMatch = effortSrc.match(/dragEl\.addEventListener\('pointerdown',\s*function\s*\(ev\)\s*\{[\s\S]*?var postAbsorbTimer/);
    assert.ok(pdMatch, '应存在 dragEl pointerdown 处理器');
    assert.ok(
      pdMatch[0].includes('ev.preventDefault()') &&
        pdMatch[0].includes('ev.stopPropagation()') &&
        !pdMatch[0].includes('commitIdx('),
      'dragEl pointerdown 必须阻止默认行为与冒泡，且不立即提交模型切换'
    );
    assert.ok(
      effortSrc.includes('cleanupActiveDrag();') &&
        effortSrc.includes('cleanupActiveFocusShield();'),
      'destroy 与面板卸载时必须彻底清理拖拽护盾与焦点护盾'
    );
  }

  // 14.9 模型选择面板底部多层 Ybe 包装器与残余分割线彻底折叠回归校验
  {
    const effortSrc = readUtf8('modules/effort/effort-slider.js');
    const themeSrc = readUtf8('modules/theme/kuromi-theme.js');
    for (const [name, src] of [
      ['effort-slider.js', effortSrc],
      ['kuromi-theme.js', themeSrc],
    ]) {
      assert.ok(
        src.includes('isPureUsageWrapper') &&
          src.includes('isSeparatorNode') &&
          src.includes('model-selector-plan-footer'),
        `${name} 必须支持递归折叠多层 Ybe 用量/套餐包装器及其残余分割线`
      );
    }
  }

  // 14.10 Antigravity 2.40.0 jetboxWriteState 瞬时 onboarding 抖动防跳新对话中间件回归校验
  {
    const effortSrc = readUtf8('modules/effort/effort-slider.js');
    assert.ok(
      effortSrc.includes("ONBOARDING_GUARD_MW_ID = 'kurogravity:onboarding-glitch-guard'") &&
        effortSrc.includes('findHostReduxStore') &&
        effortSrc.includes('createOnboardingGlitchGuardHandler') &&
        effortSrc.includes('markEffortModelCommit') &&
        effortSrc.includes('disableOnboardingGlitchGuard'),
      'effort-slider.js 必须具备 onboarding 瞬时抖动防跳护盾及其热重载安全挂载/卸载机制'
    );

    const fnMatch = effortSrc.match(
      /function createOnboardingGlitchGuardHandler\(guardState, clock\)\s*\{[\s\S]*?\n  \}/
    );
    assert.ok(fnMatch, '应可提取 createOnboardingGlitchGuardHandler 纯函数进行行为单测');
    const createHandler = new Function(`${fnMatch[0]}; return createOnboardingGlitchGuardHandler;`)();

    let fakeNow = 10000;
    let nextTimerId = 1;
    const timers = new Map();
    const fakeClock = {
      now: () => fakeNow,
      setTimeout: (fn, ms) => {
        const id = nextTimerId++;
        timers.set(id, { fn, due: fakeNow + ms });
        return id;
      },
      clearTimeout: (id) => {
        timers.delete(id);
      },
    };
    const advanceTime = (ms) => {
      fakeNow += ms;
      for (const [id, entry] of [...timers.entries()]) {
        if (entry.due <= fakeNow) {
          timers.delete(id);
          entry.fn();
        }
      }
    };

    const makeGuard = () => ({
      enabled: true,
      lastModelPickAt: 0,
      explicitResetAt: 0,
      pendingTimer: 0,
      pendingAction: null,
      pendingStartedAt: 0,
      suppressedCount: 0,
    });

    // 场景 A：拉动滑条触发 modelPicked 后 44ms 出现瞬时 2->1、50ms 后恢复 2，必须完全吞掉瞬时降级
    {
      const g = makeGuard();
      const handler = createHandler(g, fakeClock);
      let state = { onboarding: { agentOnboardingState: 2, initialized: true } };
      const passed = [];
      const api = { getState: () => state };
      const next = (a) => {
        passed.push(a);
        if (a.type === 'onboarding/onboardingHydrated') {
          state = { onboarding: { ...a.payload } };
        }
        return a;
      };

      handler(api, next, { type: 'modelSelection/modelPicked', payload: { model: 1532 } });
      advanceTime(44);
      // 模拟 A7e 同步触发两次 agentOnboardingState: 1
      handler(api, next, { type: 'onboarding/onboardingHydrated', payload: { agentOnboardingState: 1, initialized: true } });
      handler(api, next, { type: 'onboarding/onboardingHydrated', payload: { agentOnboardingState: 1, initialized: true } });
      assert.equal(state.onboarding.agentOnboardingState, 2, '瞬时 2->1 抖动期间 onboarding 状态不得跌落为 1');
      assert.equal(timers.size, 1, '应进入防抖挂起等待恢复');

      advanceTime(50);
      handler(api, next, { type: 'onboarding/onboardingHydrated', payload: { agentOnboardingState: 2, initialized: true } });
      assert.equal(state.onboarding.agentOnboardingState, 2, '恢复为 2 后状态保持稳定');
      assert.equal(timers.size, 0, '恢复为 2 后必须取消挂起定时器');
      assert.equal(g.suppressedCount, 1, '应准确计数已吞掉的瞬时抖动');
      assert.equal(
        passed.some((a) => a.type === 'onboarding/onboardingHydrated' && a.payload.agentOnboardingState !== 2),
        false,
        '瞬时抖动不得透传到 reducer'
      );
    }

    // 场景 B：真正的持续重置（超过防抖窗口仍未恢复为 2）必须正常放行
    {
      const g = makeGuard();
      const handler = createHandler(g, fakeClock);
      let state = { onboarding: { agentOnboardingState: 2, initialized: true } };
      const api = { getState: () => state };
      const next = (a) => {
        if (a.type === 'onboarding/onboardingHydrated') state = { onboarding: { ...a.payload } };
        return a;
      };
      handler(api, next, { type: 'onboarding/onboardingHydrated', payload: { agentOnboardingState: 1, initialized: true } });
      assert.equal(state.onboarding.agentOnboardingState, 2);
      advanceTime(650);
      assert.equal(state.onboarding.agentOnboardingState, 1, '超过防抖窗口未恢复的真实 onboarding 状态必须透传生效');
    }

    // 场景 C：显式 onboarding/updated (state: 1) 重置必须零延迟立即放行
    {
      const g = makeGuard();
      const handler = createHandler(g, fakeClock);
      let state = { onboarding: { agentOnboardingState: 2, initialized: true } };
      const api = { getState: () => state };
      const next = (a) => {
        if (a.type === 'onboarding/onboardingHydrated') state = { onboarding: { ...a.payload } };
        return a;
      };
      handler(api, next, { type: 'onboarding/updated', payload: { type: 'setAgentOnboardingState', state: 1 } });
      handler(api, next, { type: 'onboarding/onboardingHydrated', payload: { agentOnboardingState: 1, initialized: true } });
      assert.equal(state.onboarding.agentOnboardingState, 1, '显式重置 onboarding 必须零延迟生效');
    }

    // 场景 D：冷启动未初始化 (initialized: false) 不得拦截
    {
      const g = makeGuard();
      const handler = createHandler(g, fakeClock);
      let state = { onboarding: { agentOnboardingState: 2, initialized: true } };
      const api = { getState: () => state };
      const next = (a) => {
        if (a.type === 'onboarding/onboardingHydrated') state = { onboarding: { ...a.payload } };
        return a;
      };
      handler(api, next, { type: 'onboarding/onboardingHydrated', payload: { agentOnboardingState: 1, initialized: false } });
      assert.equal(state.onboarding.agentOnboardingState, 1);
      assert.equal(state.onboarding.initialized, false);
    }
  }

  // 14.11 KuroGravity 内置工作台（项目用量聚合、折甲楔自动路由与 Kuromi/Claude 双主题前端）回归校验
  {
    const {
      WORKBENCH_CONFIG_FILE,
      buildDivertProjectPoliciesMap,
      executeWorkbenchDeleteAction,
      loadWorkbenchConfig,
      normalizeWorkbenchConfig,
      normalizeWorkbenchProjectKey,
      resolveEffectiveSessionArmor,
      saveWorkbenchConfig,
    } = await import('../backend/workbench-manager.mjs');

    assert.equal(
      normalizeWorkbenchProjectKey('file:///d%3A/Workspace/KuroGravity/'),
      'd:/workspace/kurogravity'
    );
    assert.equal(
      normalizeWorkbenchProjectKey('D:\\Workspace\\DemoApp'),
      'd:/workspace/demoapp'
    );
    assert.equal(normalizeWorkbenchProjectKey('project:ABC-123'), 'project:abc-123');

    const wbCfg = normalizeWorkbenchConfig({
      autoRoute: true,
      autoHeal: true,
      defaultUsageWindow: '7d',
      projectPolicies: {
        'D:\\Workspace\\KuroGravity': { armorDefault: true, frame: 'home', probeGate: true, cleanOnBypass: true },
        'file:///d%3A/Workspace/DemoApp': { armorDefault: false, frame: 'neutral', probeGate: false, cleanOnBypass: true },
      },
      sessionOverrides: {
        'cid-override': { enabled: true },
      },
      hiddenProjects: {
        'D:\\Workspace\\DeletedProj\\': 1700000000000,
      },
      deletedConversations: {
        'CID-DELETED': 1700000000001,
      },
    });

    assert.equal(wbCfg.defaultUsageWindow, '7d');
    assert.equal(wbCfg.hiddenProjects['d:/workspace/deletedproj'], 1700000000000);
    assert.equal(wbCfg.deletedConversations['cid-deleted'], 1700000000001);
    const divertMap = buildDivertProjectPoliciesMap(wbCfg.projectPolicies);
    assert.equal(divertMap['d:/workspace/kurogravity'].enabled, true);
    assert.equal(divertMap['d:/workspace/demoapp'].enabled, false);

    assert.deepEqual(
      resolveEffectiveSessionArmor(wbCfg, true, { cascadeId: 'cid-a', projectKey: 'd:/workspace/demoapp' }),
      { enabled: false, source: 'project' }
    );
    assert.deepEqual(
      resolveEffectiveSessionArmor(wbCfg, true, { cascadeId: 'cid-override', projectKey: 'd:/workspace/demoapp' }),
      { enabled: true, source: 'session' }
    );
    assert.deepEqual(
      resolveEffectiveSessionArmor(wbCfg, true, { cascadeId: 'cid-sub', projectKey: 'd:/workspace/demoapp/crates/app' }),
      { enabled: false, source: 'project' }
    );

    // 删除对话与删除项目后端逻辑验证（备份并无损还原真实配置文件）
    const hadWbCfgFile = fs.existsSync(WORKBENCH_CONFIG_FILE);
    const prevWbCfgRaw = hadWbCfgFile ? fs.readFileSync(WORKBENCH_CONFIG_FILE, 'utf8') : null;
    try {
      saveWorkbenchConfig({
        autoRoute: true,
        autoHeal: true,
        defaultUsageWindow: 'today',
        projectPolicies: {
          'd:/workspace/tmp-del-proj': { armorDefault: false, frame: 'neutral', probeGate: false, cleanOnBypass: true },
        },
        sessionOverrides: {
          'cid-del-running': { enabled: false },
          'cid-del-in-proj': { enabled: true },
        },
      });
      const rpcCalls = [];
      const syncCalls = [];
      const mockRpc = async (method, body) => {
        rpcCalls.push({ method, body });
        return {};
      };
      const mockSync = async (patch) => {
        syncCalls.push(patch);
        return { ok: true, status: { alive: true } };
      };
      const delConvRes = await executeWorkbenchDeleteAction(
        { kind: 'conversation', cascadeId: 'CID-DEL-RUNNING', isRunning: true, hostDeleted: false },
        { callLsRpcFn: mockRpc, syncAgarmorFn: mockSync, clearMemoFn: () => {} }
      );
      assert.equal(delConvRes.ok, true);
      assert.equal(delConvRes.deletedVia, 'ls_rpc');
      assert.deepEqual(rpcCalls.map((c) => c.method), ['CancelCascadeInvocation', 'DeleteCascadeTrajectory']);
      assert.equal(loadWorkbenchConfig().sessionOverrides['cid-del-running'], undefined);
      assert.ok(loadWorkbenchConfig().deletedConversations['cid-del-running'] > 0);

      rpcCalls.length = 0;
      const delProjRes = await executeWorkbenchDeleteAction(
        {
          kind: 'project',
          projectKey: 'D:\\Workspace\\tmp-del-proj',
          hostProjectId: 'proj-uuid-1',
          conversationIds: ['cid-del-in-proj'],
          hostDeleted: false,
        },
        { callLsRpcFn: mockRpc, syncAgarmorFn: mockSync, clearMemoFn: () => {} }
      );
      assert.equal(delProjRes.ok, true);
      assert.equal(delProjRes.deletedVia, 'ls_rpc');
      assert.deepEqual(rpcCalls, [{ method: 'DeleteProject', body: { id: 'proj-uuid-1' } }]);
      const afterProjCfg = loadWorkbenchConfig();
      assert.equal(afterProjCfg.projectPolicies['d:/workspace/tmp-del-proj'], undefined);
      assert.ok(afterProjCfg.hiddenProjects['d:/workspace/tmp-del-proj'] > 0);
      assert.equal(afterProjCfg.sessionOverrides['cid-del-in-proj'], undefined);
      assert.ok(afterProjCfg.deletedConversations['cid-del-in-proj'] > 0);
      assert.ok(syncCalls.some((p) => p.replaceProjectPolicies === true));
    } finally {
      if (hadWbCfgFile && prevWbCfgRaw !== null) {
        fs.writeFileSync(WORKBENCH_CONFIG_FILE, prevWbCfgRaw, 'utf8');
      } else {
        fs.rmSync(WORKBENCH_CONFIG_FILE, { force: true });
      }
    }

    const { buildWorkbenchInjectionScript } = await import('../backend/suite-manager.mjs');
    assert.equal(normalizeSuiteConfig({}).workbenchEnabled, true, 'workbenchEnabled 默认应开启');
    assert.equal(normalizeSuiteConfig({ workbenchEnabled: false }).workbenchEnabled, false);
    const wbScript = buildWorkbenchInjectionScript(true);
    assert.ok(wbScript.includes('__KUROMI_WORKBENCH_ENABLED__'));
    assert.ok(wbScript.includes('__KUROMI_SUITE_WORKBENCH__'));
    assert.ok(wbScript.includes('/api/workbench/state'));
    assert.ok(wbScript.includes('/api/workbench/policy'));
    assert.ok(wbScript.includes('/api/workbench/sunder'));
    assert.ok(wbScript.includes('/api/workbench/delete'));
    assert.ok(wbScript.includes('ask-delete-conv'));
    assert.ok(wbScript.includes('ask-delete-project'));
    assert.ok(wbScript.includes('[data-theme="kuromi"][data-scheme="dark"]'));
    assert.ok(wbScript.includes('[data-theme="claude"][data-scheme="light"]'));
    assert.ok(wbScript.includes('data-kwb-split'));
  }
}

console.log('VERIFY_ALL_PASSED');
