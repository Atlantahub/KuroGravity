/**
 * @fileoverview KuroGravity 版本号热更新引擎、云端价格与 Release 检测及安全热重载调度模块。
 *
 * 能力边界：
 * 1. 自动继承 Windows/POSIX 系统 HTTPS 代理，同步 GitHub `pricing-catalog.json` 与 Latest Release 元数据；
 * 2. 支持双模式热更新：
 *    - Git 模式：检测干净工作区后经系统代理执行 `git fetch --tags && git pull --ff-only`，绝不覆盖未提交本地改动；
 *    - 发行包 ZIP 模式：严格限制可信 GitHub HTTPS 域名与重定向白名单，临时目录解包校验核心结构后带备份原子覆写，
 *      保留用户自定义词典（`modules/i18n/custom-dict.json`）与数据目录，任何异常全量自动回滚；
 * 3. 更新完成后刷新运行时代码版本与模块缓存并调度 `main.mjs` Worker Isolate 平滑热替换，无需重启 Antigravity。
 */

import { execFile } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import * as http from 'node:http';
import * as https from 'node:https';
import * as net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import * as tls from 'node:tls';
import { detectSystemHttpsProxy, openCcProxyTunnelSocket } from './cloudcode-proxy.mjs';
import {
  CLOUD_CATALOG_URLS,
  CLOUD_SYNC_RETRY_COOLDOWN_MS,
  CLOUD_SYNC_TTL_MS,
  LEGACY_GITHUB_REPOS,
  LS_ADDR,
  OFFICIAL_GITHUB_REPO,
  PLUGIN_ROOT,
  REMOTE_CATALOG_CACHE_FILE,
  cloudSyncState,
  detectCustomGitForkRepo,
  invalidateRuntimeCodeVersionCache,
  loadSettings,
  lsRuntimeEndpoint,
  pluginUpdateState,
  saveJson,
} from './config.mjs';
import {
  compareSemver,
  getCloudStatus,
  isValidSemver,
  readInstalledPluginVersion,
  rebuildActiveCatalog,
  sanitizeCatalogPayload,
} from './pricing-catalog.mjs';
import { invalidateSuiteMemo } from './suite-manager.mjs';

const UPDATER_USER_AGENT = 'KuroGravity-HotUpdater/2.0';
const MAX_JSON_RESPONSE_BYTES = 4 * 1024 * 1024;
const MAX_ZIP_RESPONSE_BYTES = 50 * 1024 * 1024;
const MAX_REDIRECT_HOPS = 5;

const TRUSTED_DOWNLOAD_HOSTS = Object.freeze(
  new Set([
    'github.com',
    'api.github.com',
    'raw.githubusercontent.com',
    'codeload.github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'github-releases.githubusercontent.com',
  ])
);

const REQUIRED_PLUGIN_ENTRIES = Object.freeze([
  'plugin.json',
  'sidecars/panel/main.mjs',
  'sidecars/panel/app.js',
  'sidecars/panel/styles.css',
  'modules/theme/kuromi-theme.js',
]);

const DEFAULT_PRESERVED_REL_PATHS = Object.freeze([
  '.git',
  '.data',
  'node_modules',
  'modules/i18n/custom-dict.json',
  'sidecars/panel/data',
]);

let customSidecarRestartHandler = null;

/**
 * 注册自定义运行时热重载回调（例如 `main.mjs` 的 `Worker` 热替换或 `bridge-daemon.mjs` 的平滑退出），
 * 避免直接调用 `process.exit(0)` 导致宿主 `SidecarApp` 固定端口失联。
 *
 * @param {(() => void)|null} handler
 */
export function setSidecarRestartHandler(handler) {
  customSidecarRestartHandler = typeof handler === 'function' ? handler : null;
}

/**
 * 更新完成后调度 Sidecar 运行时热重载（若未注册自定义处理器，则回退平滑退出供父监督器拉起）。
 * 在单元测试环境（`!LS_ADDR || LS_ADDR === 'test.invalid'`）下自动跳过。
 *
 * @param {number} [delayMs=350] 延迟毫秒数，确保当前 HTTP 响应先发回前端
 */
export function scheduleSidecarRestart(delayMs = 350) {
  const activeAddr = lsRuntimeEndpoint.addr || LS_ADDR;
  if (!activeAddr || activeAddr === 'test.invalid') return;
  if (typeof customSidecarRestartHandler === 'function') {
    const fn = customSidecarRestartHandler;
    setTimeout(() => {
      try {
        fn();
      } catch {
        // 忽略自定义热重载回调异常
      }
    }, delayMs);
    return;
  }
  if (typeof process?.exit !== 'function') return;
  setTimeout(() => {
    try {
      process.exit(0);
    } catch {
      // 忽略退出异常
    }
  }, delayMs);
}

/**
 * 若本地 Git 仓库的 `origin` 仍指向已迁移的旧官方仓库地址，返回同协议的新官方仓库地址；
 * 对于非旧官方仓库（如已是新地址或用户自建 Fork）返回空字符串，不做改动。
 *
 * @param {string} rawUrl
 * @returns {string}
 */
export function resolveMigratedGitRemoteUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  for (const legacyRepo of LEGACY_GITHUB_REPOS) {
    const escaped = legacyRepo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`^https://github\\.com/${escaped}(?:\\.git)?/?$`, 'i').test(trimmed)) {
      return `https://github.com/${OFFICIAL_GITHUB_REPO}.git`;
    }
    if (new RegExp(`^git@github\\.com:${escaped}(?:\\.git)?/?$`, 'i').test(trimmed)) {
      return `git@github.com:${OFFICIAL_GITHUB_REPO}.git`;
    }
    if (new RegExp(`^ssh://git@github\\.com/${escaped}(?:\\.git)?/?$`, 'i').test(trimmed)) {
      return `ssh://git@github.com/${OFFICIAL_GITHUB_REPO}.git`;
    }
  }
  return '';
}

function getTargetGithubRepo() {
  return detectCustomGitForkRepo() || OFFICIAL_GITHUB_REPO;
}

function isTrustedGithubHttpsUrl(rawUrl, { allowAssetCdn = false } = {}) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (!TRUSTED_DOWNLOAD_HOSTS.has(host)) return false;
    if (
      allowAssetCdn &&
      (host === 'objects.githubusercontent.com' ||
        host === 'release-assets.githubusercontent.com' ||
        host === 'github-releases.githubusercontent.com')
    ) {
      return true;
    }
    const repoLower = getTargetGithubRepo().toLowerCase();
    const officialLower = OFFICIAL_GITHUB_REPO.toLowerCase();
    const p = u.pathname.toLowerCase();
    if (host === 'api.github.com') {
      return p.startsWith(`/repos/${repoLower}/`) || p.startsWith(`/repos/${officialLower}/`);
    }
    return (
      p === `/${repoLower}` ||
      p.startsWith(`/${repoLower}/`) ||
      p === `/${officialLower}` ||
      p.startsWith(`/${officialLower}/`)
    );
  } catch {
    return false;
  }
}

async function httpsGetBufferProxyAware(
  rawUrl,
  {
    timeoutMs = 8000,
    maxBytes = MAX_JSON_RESPONSE_BYTES,
    accept = 'application/json',
    allowAssetCdn = false,
    hop = 0,
  } = {}
) {
  if (hop > MAX_REDIRECT_HOPS) {
    throw new Error('Too many redirects');
  }
  if (!isTrustedGithubHttpsUrl(rawUrl, { allowAssetCdn: allowAssetCdn || hop > 0 })) {
    throw new Error('Untrusted update URL');
  }
  const target = new URL(rawUrl);
  const proxy = await detectSystemHttpsProxy(target.hostname).catch(() => null);
  const socket = proxy
    ? await openCcProxyTunnelSocket({ http, https, net, tls }, target.hostname, 443, proxy, {
        timeoutMs: Math.min(timeoutMs, 6000),
      })
    : null;
  let socketConsumed = false;
  const agent = socket ? new https.Agent({ keepAlive: false }) : null;
  if (agent) {
    agent.createConnection = () => {
      socketConsumed = true;
      return socket;
    };
  }

  return new Promise((resolvePromise, rejectPromise) => {
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!socketConsumed) {
        try {
          socket?.destroy();
        } catch {}
      }
      try {
        agent?.destroy();
      } catch {}
      if (err) rejectPromise(err);
      else resolvePromise(val);
    };

    const req = https.request(
      target,
      {
        method: 'GET',
        headers: {
          Accept: accept,
          'Cache-Control': 'no-cache',
          'User-Agent': UPDATER_USER_AGENT,
        },
        ...(agent ? { agent } : {}),
      },
      (res) => {
        const status = Number(res.statusCode || 0);
        const location = res.headers?.location ? String(res.headers.location).trim() : '';
        if ([301, 302, 303, 307, 308].includes(status) && location) {
          res.resume();
          let nextUrl = '';
          try {
            nextUrl = new URL(location, target).toString();
          } catch {
            finish(new Error('Invalid redirect URL'));
            return;
          }
          clearTimeout(timer);
          if (!socketConsumed) {
            try {
              socket?.destroy();
            } catch {}
          }
          try {
            agent?.destroy();
          } catch {}
          settled = true;
          httpsGetBufferProxyAware(nextUrl, {
            timeoutMs,
            maxBytes,
            accept,
            allowAssetCdn: true,
            hop: hop + 1,
          }).then(resolvePromise, rejectPromise);
          return;
        }
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            req.destroy(new Error('Response exceeds size limit'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('error', (err) => finish(err));
        res.on('end', () => {
          if (status < 200 || status >= 300) {
            finish(new Error(`HTTP ${status}`));
            return;
          }
          finish(null, Buffer.concat(chunks));
        });
      }
    );

    const timer = setTimeout(() => {
      try {
        req.destroy(new Error('Request timeout'));
      } catch {}
      finish(new Error('Request timeout'));
    }, timeoutMs);
    timer.unref?.();

    req.on('error', (err) => finish(err));
    req.end();
  });
}

async function defaultFetchGithubJson(url, timeoutMs = 7000) {
  const buf = await httpsGetBufferProxyAware(url, {
    timeoutMs,
    maxBytes: MAX_JSON_RESPONSE_BYTES,
    accept: 'application/vnd.github+json, application/json;q=0.9',
  });
  return JSON.parse(buf.toString('utf8'));
}

/**
 * 查询 GitHub Releases 最新稳定版本元数据。
 *
 * @param {{ repo?: string, fetchJsonFn?: (url: string, timeoutMs?: number) => Promise<any> }} [options]
 */
export async function fetchLatestGithubRelease({
  repo = getTargetGithubRepo(),
  fetchJsonFn = defaultFetchGithubJson,
} = {}) {
  const cleanRepo = String(repo || OFFICIAL_GITHUB_REPO).trim();
  const apiUrl = `https://api.github.com/repos/${cleanRepo}/releases/latest`;
  const raw = await fetchJsonFn(apiUrl, 7000);
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid GitHub release payload');
  }
  const tagName = String(raw.tag_name || '').trim();
  const cleanVer = tagName.replace(/^v/i, '');
  if (!isValidSemver(cleanVer)) {
    throw new Error('Invalid release version tag');
  }
  const assets = Array.isArray(raw.assets) ? raw.assets : [];
  const zipAsset = assets.find(
    (a) =>
      typeof a?.browser_download_url === 'string' &&
      /\.zip$/i.test(String(a?.name || a.browser_download_url)) &&
      isTrustedGithubHttpsUrl(a.browser_download_url, { allowAssetCdn: true })
  );
  const tagZipUrl = `https://codeload.github.com/${cleanRepo}/zip/refs/tags/${encodeURIComponent(tagName)}`;
  const rawBody = typeof raw.body === 'string' ? raw.body.trim() : '';
  return {
    version: cleanVer,
    tagName,
    htmlUrl:
      typeof raw.html_url === 'string' && isTrustedGithubHttpsUrl(raw.html_url)
        ? raw.html_url
        : `https://github.com/${cleanRepo}/releases/tag/${encodeURIComponent(tagName)}`,
    zipUrl: zipAsset?.browser_download_url || tagZipUrl,
    tagZipUrl,
    notes: rawBody.length > 1600 ? `${rawBody.slice(0, 1600)}…` : rawBody,
  };
}

function execFileAsync(bin, args, opts = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(bin, args, { windowsHide: true, encoding: 'utf8', ...opts }, (err, stdout, stderr) => {
      if (err) {
        const msg = String(stderr || stdout || err.message || 'Command failed').trim();
        rejectPromise(new Error(msg));
        return;
      }
      resolvePromise({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function normalizeRelPosix(relPath) {
  return String(relPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');
}

function isPreservedPath(relPosix, preservedSet) {
  for (const keep of preservedSet) {
    if (relPosix === keep || relPosix.startsWith(`${keep}/`)) {
      return true;
    }
  }
  return false;
}

function locateExtractedPluginRoot(extractDir) {
  if (existsSync(join(extractDir, 'plugin.json'))) {
    return extractDir;
  }
  const entries = readdirSync(extractDir, { withFileTypes: true }).filter((e) => e.isDirectory());
  for (const ent of entries) {
    const candidate = join(extractDir, ent.name);
    if (existsSync(join(candidate, 'plugin.json'))) {
      return candidate;
    }
  }
  return '';
}

function collectStagedFiles(rootDir, currentDir = rootDir, out = []) {
  for (const ent of readdirSync(currentDir, { withFileTypes: true })) {
    const full = join(currentDir, ent.name);
    const stat = lstatSync(full);
    if (stat.isSymbolicLink()) {
      throw new Error(`Unsafe symlink in update package: ${ent.name}`);
    }
    const rel = normalizeRelPosix(relative(rootDir, full));
    if (!rel || rel.startsWith('..') || rel.includes('/../')) {
      throw new Error(`Unsafe path in update package: ${rel}`);
    }
    if (stat.isDirectory()) {
      collectStagedFiles(rootDir, full, out);
    } else if (stat.isFile()) {
      out.push({ full, rel });
    }
  }
  return out;
}

/**
 * 校验临时解包目录并带备份原子覆写至目标插件目录（保留用户词典与数据，任一步失败自动全量回滚）。
 *
 * @param {string} stagedRoot
 * @param {string} targetRoot
 * @param {{ preservedRelPaths?: readonly string[] }} [options]
 */
export function applyStagedPluginDirectory(
  stagedRoot,
  targetRoot,
  { preservedRelPaths = DEFAULT_PRESERVED_REL_PATHS } = {}
) {
  const absStaged = resolve(stagedRoot);
  const absTarget = resolve(targetRoot);
  for (const reqRel of REQUIRED_PLUGIN_ENTRIES) {
    if (!existsSync(join(absStaged, reqRel))) {
      throw new Error(`更新包缺少核心文件: ${reqRel}`);
    }
  }
  const stagedManifest = JSON.parse(readFileSync(join(absStaged, 'plugin.json'), 'utf8'));
  const stagedVer = String(stagedManifest?.version || '').trim();
  if (!isValidSemver(stagedVer)) {
    throw new Error('更新包 plugin.json 版本号无效');
  }

  const preservedSet = new Set(preservedRelPaths.map(normalizeRelPosix).filter(Boolean));
  const stagedFiles = collectStagedFiles(absStaged).filter(
    (item) => !isPreservedPath(item.rel, preservedSet)
  );
  if (!stagedFiles.length) {
    throw new Error('更新包内容为空');
  }

  const backupDir = mkdtempSync(join(tmpdir(), 'kuro-hot-backup-'));
  const overwritten = [];
  const created = [];
  try {
    for (const item of stagedFiles) {
      const destPath = resolve(absTarget, item.rel);
      const destRel = normalizeRelPosix(relative(absTarget, destPath));
      if (!destRel || destRel.startsWith('..')) {
        throw new Error(`目标路径越界: ${item.rel}`);
      }
      mkdirSync(dirname(destPath), { recursive: true });
      if (existsSync(destPath)) {
        const backupPath = join(backupDir, item.rel);
        mkdirSync(dirname(backupPath), { recursive: true });
        copyFileSync(destPath, backupPath);
        overwritten.push({ destPath, backupPath });
      } else {
        created.push(destPath);
      }
      copyFileSync(item.full, destPath);
    }
    return {
      version: stagedVer.replace(/^v/i, ''),
      filesApplied: stagedFiles.length,
    };
  } catch (applyErr) {
    for (const { destPath, backupPath } of overwritten.reverse()) {
      try {
        copyFileSync(backupPath, destPath);
      } catch {
        // 尽力恢复所有被覆盖文件
      }
    }
    for (const destPath of created.reverse()) {
      try {
        if (existsSync(destPath)) unlinkSync(destPath);
      } catch {
        // 忽略清理异常
      }
    }
    throw applyErr;
  } finally {
    try {
      rmSync(backupDir, { recursive: true, force: true });
    } catch {
      // 忽略临时备份目录清理异常
    }
  }
}

async function extractZipArchive(zipPath, extractDir) {
  if (process.platform === 'win32') {
    const shell = join(
      process.env.SystemRoot || 'C:/Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    );
    await execFileAsync(
      shell,
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Expand-Archive -LiteralPath $env:KURO_UPD_ZIP -DestinationPath $env:KURO_UPD_DEST -Force',
      ],
      {
        timeout: 45_000,
        env: { ...process.env, KURO_UPD_ZIP: zipPath, KURO_UPD_DEST: extractDir },
      }
    );
    return;
  }
  try {
    await execFileAsync('unzip', ['-q', '-o', zipPath, '-d', extractDir], { timeout: 45_000 });
  } catch {
    await execFileAsync('tar', ['-xf', zipPath, '-C', extractDir], { timeout: 45_000 });
  }
}

async function performGitFastForwardUpdate(pluginRoot) {
  const statusRes = await execFileAsync('git', ['status', '--porcelain'], {
    cwd: pluginRoot,
    timeout: 8000,
  });
  if (statusRes.stdout.trim()) {
    return {
      ok: false,
      updated: false,
      dirtyWorktree: true,
      message: '检测到本地 Git 仓库有未提交改动，已暂停自动拉取以保护本地修改。',
    };
  }

  const proxy = await detectSystemHttpsProxy('github.com').catch(() => null);
  const proxyUrl = proxy ? `${proxy.protocol || 'http'}://${proxy.host}:${proxy.port}` : '';
  const gitEnv = proxyUrl
    ? { ...process.env, HTTPS_PROXY: proxyUrl, HTTP_PROXY: proxyUrl }
    : { ...process.env };
  const proxyArgs = proxyUrl ? ['-c', `http.proxy=${proxyUrl}`] : [];

  await execFileAsync('git', [...proxyArgs, 'fetch', 'origin', '--tags'], {
    cwd: pluginRoot,
    env: gitEnv,
    timeout: 35_000,
  });
  await execFileAsync('git', [...proxyArgs, 'pull', '--ff-only', 'origin', 'main'], {
    cwd: pluginRoot,
    env: gitEnv,
    timeout: 35_000,
  });
  return { ok: true, updated: true, method: 'git' };
}

/**
 * 执行插件版本号热更新（Git 快进拉取或可信 GitHub ZIP 带备份原子覆盖）并无缝热重载 Worker 与宿主模块。
 *
 * @param {{
 *   isAuto?: boolean,
 *   force?: boolean,
 *   pluginRoot?: string,
 *   syncFn?: Function,
 *   downloadBufferFn?: (url: string, opts?: object) => Promise<Buffer>,
 *   extractZipFn?: (zipPath: string, extractDir: string) => Promise<void>,
 *   gitUpdateFn?: (pluginRoot: string) => Promise<object>,
 *   restartFn?: (delayMs?: number) => void,
 * }} [options]
 * @returns {Promise<object>} 更新结果对象
 */
export async function performPluginUpdate({
  isAuto = false,
  force = false,
  pluginRoot = PLUGIN_ROOT,
  syncFn = syncCloudCatalog,
  downloadBufferFn = httpsGetBufferProxyAware,
  extractZipFn = extractZipArchive,
  gitUpdateFn = performGitFastForwardUpdate,
  restartFn = scheduleSidecarRestart,
} = {}) {
  if (pluginUpdateState.inFlight) {
    return pluginUpdateState.inFlight;
  }

  pluginUpdateState.inFlight = (async () => {
    pluginUpdateState.isUpdating = true;
    pluginUpdateState.inFlightIsAuto = Boolean(isAuto);
    pluginUpdateState.lastError = null;
    const fromVersion = readInstalledPluginVersion();

    try {
      const status = await syncFn({ force: true, skipAutoUpdate: true });
      const latestVersion = status?.latestPluginVersion || fromVersion;
      if (!force && compareSemver(latestVersion, fromVersion) <= 0) {
        const res = {
          ok: true,
          updated: false,
          isAuto: Boolean(isAuto),
          fromVersion,
          toVersion: fromVersion,
          latestVersion,
          message: `当前已是最新版本 (v${fromVersion})`,
        };
        pluginUpdateState.lastResult = { ...res, atMs: Date.now() };
        return res;
      }

      const isGitInstall = existsSync(join(pluginRoot, '.git'));
      let method = 'zip';
      let filesApplied = 0;

      if (isGitInstall) {
        const gitRes = await gitUpdateFn(pluginRoot);
        if (!gitRes?.ok) {
          const failRes = {
            ok: false,
            updated: false,
            isAuto: Boolean(isAuto),
            dirtyWorktree: Boolean(gitRes?.dirtyWorktree),
            fromVersion,
            latestVersion,
            message: gitRes?.message || 'Git 热更新失败',
          };
          pluginUpdateState.lastError = failRes.message;
          pluginUpdateState.lastResult = { ...failRes, atMs: Date.now() };
          return failRes;
        }
        method = 'git';
      } else {
        const repo = getTargetGithubRepo();
        const tag = status?.releaseTag || (latestVersion ? `v${latestVersion}` : '');
        const candidateUrls = Array.from(
          new Set(
            [
              status?.downloadUrl,
              tag ? `https://codeload.github.com/${repo}/zip/refs/tags/${encodeURIComponent(tag)}` : '',
              status?.archiveFallbackUrl,
              `https://codeload.github.com/${repo}/zip/refs/heads/main`,
            ].filter((u) => typeof u === 'string' && u.trim())
          )
        );
        const workDir = mkdtempSync(join(tmpdir(), 'kuro-hot-update-'));
        try {
          let zipBuf = null;
          let lastDlErr = null;
          for (const candidateUrl of candidateUrls) {
            try {
              zipBuf = await downloadBufferFn(candidateUrl, {
                timeoutMs: 45_000,
                maxBytes: MAX_ZIP_RESPONSE_BYTES,
                accept: 'application/zip, application/octet-stream, */*;q=0.8',
                allowAssetCdn: true,
              });
              if (zipBuf && zipBuf.length > 100) break;
            } catch (err) {
              lastDlErr = err;
            }
          }
          if (!zipBuf || zipBuf.length <= 100) {
            throw lastDlErr || new Error('下载更新包失败');
          }
          const zipFile = join(workDir, 'update.zip');
          const extractDir = join(workDir, 'extracted');
          mkdirSync(extractDir, { recursive: true });
          writeFileSync(zipFile, zipBuf);
          await extractZipFn(zipFile, extractDir);

          const stagedRoot = locateExtractedPluginRoot(extractDir);
          if (!stagedRoot) {
            throw new Error('更新包中未找到 plugin.json');
          }
          const applied = applyStagedPluginDirectory(stagedRoot, pluginRoot);
          filesApplied = applied.filesApplied;
          method = 'zip';
        } finally {
          try {
            rmSync(workDir, { recursive: true, force: true });
          } catch {
            // 忽略临时目录清理异常
          }
        }
      }

      invalidateRuntimeCodeVersionCache();
      invalidateSuiteMemo();
      rebuildActiveCatalog();
      const toVersion = readInstalledPluginVersion();

      const okRes = {
        ok: true,
        updated: true,
        restarting: true,
        isAuto: Boolean(isAuto),
        method,
        filesApplied,
        fromVersion,
        toVersion,
        latestVersion: toVersion,
        message: `已热更新至 v${toVersion}，正在无缝重载模块…`,
      };
      pluginUpdateState.lastResult = { ...okRes, atMs: Date.now() };
      pluginUpdateState.lastError = null;
      restartFn(400);
      return okRes;
    } catch (err) {
      const msg = String(err?.message || '热更新失败').trim();
      const failRes = {
        ok: false,
        updated: false,
        isAuto: Boolean(isAuto),
        fromVersion,
        message: msg,
      };
      pluginUpdateState.lastError = msg;
      pluginUpdateState.lastResult = { ...failRes, atMs: Date.now() };
      return failRes;
    } finally {
      pluginUpdateState.isUpdating = false;
      pluginUpdateState.inFlightIsAuto = false;
      pluginUpdateState.inFlight = null;
    }
  })();

  return pluginUpdateState.inFlight;
}

/**
 * 同步云端 `pricing-catalog.json` 目录与 GitHub Latest Release 版本信息，并热更新内存价格字典。
 *
 * @param {{
 *   force?: boolean,
 *   urls?: string[],
 *   skipAutoUpdate?: boolean,
 *   fetchJsonFn?: (url: string, timeoutMs?: number) => Promise<any>,
 *   fetchReleaseFn?: (opts?: object) => Promise<any>,
 * }} [options]
 * @returns {Promise<ReturnType<typeof getCloudStatus>>}
 */
export async function syncCloudCatalog({
  force = false,
  urls = null,
  skipAutoUpdate = false,
  fetchJsonFn = defaultFetchGithubJson,
  fetchReleaseFn = fetchLatestGithubRelease,
} = {}) {
  if (cloudSyncState.inFlight) return cloudSyncState.inFlight;
  const now = Date.now();
  if (!force) {
    if (cloudSyncState.fetchedAtMs > 0 && now - cloudSyncState.fetchedAtMs < CLOUD_SYNC_TTL_MS) {
      return getCloudStatus();
    }
    if (
      cloudSyncState.lastAttemptMs > 0 &&
      now - cloudSyncState.lastAttemptMs < CLOUD_SYNC_RETRY_COOLDOWN_MS
    ) {
      return getCloudStatus();
    }
  }

  const targetRepo = getTargetGithubRepo();
  const catalogUrls = Array.isArray(urls) && urls.length
    ? urls
    : Array.from(
        new Set([
          `https://raw.githubusercontent.com/${targetRepo}/main/pricing-catalog.json`,
          ...CLOUD_CATALOG_URLS,
        ])
      );

  cloudSyncState.inFlight = (async () => {
    cloudSyncState.isSyncing = true;
    cloudSyncState.lastAttemptMs = Date.now();
    let catalogOk = false;
    let releaseOk = false;
    let lastErr = null;
    try {
      const releasePromise = fetchReleaseFn({ repo: targetRepo, fetchJsonFn })
        .then((rel) => {
          if (rel?.version && isValidSemver(rel.version)) {
            cloudSyncState.remoteReleaseVersion = rel.version;
            cloudSyncState.releaseTag = rel.tagName || `v${rel.version}`;
            cloudSyncState.releaseNotes = rel.notes || '';
            cloudSyncState.remoteReleaseUrl = rel.htmlUrl || '';
            cloudSyncState.remoteReleaseZipUrl = rel.zipUrl || '';
            releaseOk = true;
          }
        })
        .catch((err) => {
          if (!lastErr) lastErr = err;
        });

      for (const url of catalogUrls) {
        try {
          const sep = url.includes('?') ? '&' : '?';
          const reqUrl = force ? `${url}${sep}_t=${Date.now()}` : url;
          const raw = await fetchJsonFn(reqUrl, 6000);
          const sanitized = sanitizeCatalogPayload(raw);
          if (!sanitized) {
            throw new Error('Invalid cloud catalog schema');
          }
          const persisted = {
            ...sanitized,
            fetchedAtMs: Date.now(),
            sourceUrl: url,
          };
          saveJson(REMOTE_CATALOG_CACHE_FILE, persisted);
          cloudSyncState.fetchedAtMs = persisted.fetchedAtMs;
          cloudSyncState.sourceUrl = url;
          catalogOk = true;
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      await releasePromise;

      if (catalogOk || releaseOk) {
        if (!catalogOk) {
          cloudSyncState.fetchedAtMs = Date.now();
        }
        cloudSyncState.lastError = null;
        rebuildActiveCatalog();
      } else {
        cloudSyncState.lastError = lastErr?.message || '云端版本与价格表同步失败';
      }

      const status = getCloudStatus();
      if (
        !skipAutoUpdate &&
        status.updateAvailable &&
        !pluginUpdateState.isUpdating &&
        pluginUpdateState.lastAutoAttemptVersion !== status.latestPluginVersion
      ) {
        const curSettings = loadSettings();
        if (curSettings?.pluginUpdateMode === 'auto') {
          pluginUpdateState.lastAutoAttemptVersion = status.latestPluginVersion;
          setTimeout(() => {
            void performPluginUpdate({ isAuto: true }).catch(() => {});
          }, 500).unref?.();
        }
      }
      return status;
    } finally {
      cloudSyncState.isSyncing = false;
      cloudSyncState.inFlight = null;
    }
  })();

  return cloudSyncState.inFlight;
}
