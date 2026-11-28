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
  'modules/i18n/zh-engine.js',
  'modules/theme/kuromi-theme.js',
  'modules/effort/effort-slider.js',
  'sidecars/panel/main.mjs',
  'sidecars/panel/bridge-daemon.mjs',
  'sidecars/panel/mcp-entry.mjs',
  'sidecars/panel/app.js',
  'sidecars/panel/backend/plugin-updater.mjs',
  'sidecars/panel/backend/ls-rpc.mjs',
  'sidecars/panel/backend/window-bridge.mjs',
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
    COMPOSER_BOTTOM_STYLE_KEYS,
    COMPOSER_BOTTOM_ALIGN_KEYS,
    normalizeWindowMountMode,
    normalizeComposerQuotaBarStyle,
    normalizeComposerBottomStyle,
    normalizeComposerBottomAlign,
  } = await import('../shared/settings-normalization.mjs');
  const { normalizeFullSettings } = await import('../backend/settings-schema.mjs');

  assert.equal(COMPOSER_BOTTOM_STYLE_KEYS.length, 8);
  assert.deepEqual([...COMPOSER_BOTTOM_ALIGN_KEYS], ['center', 'between']);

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
  });
  assert.equal(normalized.windowMountMode, 'composer-bottom');
  assert.equal(normalized.composerBottomStyle, 'spark-arc');
  assert.equal(normalized.composerBottomAlign, 'between');
}

console.log('VERIFY_ALL_PASSED');
