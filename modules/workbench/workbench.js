(function () {
  'use strict';

  var VERSION =
    typeof window.__KUROMI_PLUGIN_VERSION__ === 'string' && window.__KUROMI_PLUGIN_VERSION__.trim()
      ? window.__KUROMI_PLUGIN_VERSION__.trim()
      : '2.4.0';
  var GLOBAL_KEY = '__KUROMI_SUITE_WORKBENCH__';
  var TOPBAR_HOST_ID = 'kurogravity-workbench-topbar-switch';
  var SHELL_HOST_ID = 'kurogravity-workbench-shell';
  var SPLIT_STYLE_ID = 'kurogravity-workbench-split-host-style';
  var STORAGE_KEY = 'kurogravity.workbench.ui.v1';

  if (window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].destroy === 'function') {
    try { window[GLOBAL_KEY].destroy(); } catch (_) {}
  }

  var ENABLED = window.__KUROMI_WORKBENCH_ENABLED__ !== false;
  if (!ENABLED) {
    window[GLOBAL_KEY] = { version: VERSION, enabled: false, destroy: function () {} };
    return;
  }

  var ACCENT_PALETTE = ['#7c4ddb', '#3b82f6', '#10b981', '#d97757', '#ec4899', '#eab308', '#06b6d4', '#8b5cf6'];
  function isHostUiChinese() {
    try {
      var htmlLang = String((document.documentElement && document.documentElement.lang) || '').trim();
      if (htmlLang) return /^zh/i.test(htmlLang);
    } catch (_) {}
    try {
      if (window.chrome && window.chrome.i18n && typeof window.chrome.i18n.getUILanguage === 'function') {
        var uiLang = String(window.chrome.i18n.getUILanguage() || '').trim();
        if (uiLang) return /^zh/i.test(uiLang);
      }
    } catch (_) {}
    try {
      var navLang = String((navigator && navigator.language) || '').trim();
      if (navLang) return /^zh/i.test(navLang);
    } catch (_) {}
    return false;
  }
  function tr(zh, en) {
    return isHostUiChinese() ? zh : en;
  }
  var USAGE_WINDOWS = [
    { key: 'today', label: '今日', labelEn: 'Today' },
    { key: '7d', label: '7天', labelEn: '7d' },
    { key: '30d', label: '30天', labelEn: '30d' },
    { key: 'all', label: '累计', labelEn: 'All' },
  ];
  var FRAME_OPTIONS = [
    { key: 'inherit', label: '跟随全局 (home)', labelEn: 'Follow Global (home)' },
    { key: 'home', label: 'home · 完整楔入帧', labelEn: 'home · Full Wedge Frame' },
    { key: 'neutral', label: 'neutral · 中性契约帧', labelEn: 'neutral · Neutral Contract Frame' },
    { key: 'gemini4', label: 'gemini4 · 极简工程帧', labelEn: 'gemini4 · Minimal Engineering Frame' },
  ];
  function winLabel(w) { return isHostUiChinese() ? w.label : (w.labelEn || w.label); }
  function frameLabel(o) { return isHostUiChinese() ? o.label : (o.labelEn || o.label); }

  var isDestroyed = false;
  var pollTimer = 0;
  var mountTimer = 0;
  var toastTimer = 0;
  var closeAnimTimer = 0;
  var isFetchingState = false;
  var pendingRefreshOpts = null;
  var activeResizeCleanup = null;
  var switchResizeObserver = null;

  function loadUiPrefs() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveUiPrefs(patch) {
    try {
      var next = Object.assign(loadUiPrefs(), patch || {});
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  var savedPrefs = loadUiPrefs();

  var state = {
    open: false,
    splitMode: false,
    splitWidthPx: Math.max(300, Math.min(600, Number(savedPrefs.splitWidthPx) || 396)),
    activeCascadeId: '',
    projectFilter: 'all',
    statusFilter: 'all',
    usageWindow: USAGE_WINDOWS.some(function (w) { return w.key === savedPrefs.usageWindow; })
      ? savedPrefs.usageWindow
      : 'today',
    viewMode: savedPrefs.viewMode === 'board' ? 'board' : 'list',
    showAllProjects: savedPrefs.showAllProjects === true,
    search: '',
    loading: false,
    editingProjectKey: null,
    editingConvId: null,
    sunderModalOpen: false,
    sunderActionBusy: false,
    pendingDelete: null,
    deleteBusy: false,
    localDeletedConvs: {},
    localDeletedProjects: {},
    toastText: '',
    backend: {
      config: { autoRoute: true, autoHeal: true, defaultUsageWindow: 'today', projectPolicies: {}, sessionOverrides: {} },
      currency: { code: 'USD', fxRates: null },
      projects: [],
      conversations: [],
      sunder: { cliInstalled: false, proxy: null, layers: null },
    },
    host: {
      hasStore: false,
      hasSidebarProjects: false,
      hasSummaries: false,
      projects: [],
      conversations: [],
      activeCascadeId: '',
    },
  };

  function normalizeProjectKey(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    if (/^project:/i.test(s)) return 'project:' + s.slice(8).trim().toLowerCase();
    if (/^file:\/\//i.test(s)) {
      try { s = decodeURIComponent(s.replace(/^file:\/\//i, '')); }
      catch (_) { s = s.replace(/^file:\/\//i, ''); }
      if (/^\/[a-zA-Z]:/.test(s)) s = s.slice(1);
    }
    return s.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '').toLowerCase();
  }

  function hashColor(str) {
    var h = 0;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return ACCENT_PALETTE[Math.abs(h) % ACCENT_PALETTE.length];
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtTok(n) {
    var num = Number(n || 0);
    if (num >= 1e6) return (num / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M';
    if (num >= 1e3) return (num / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(Math.round(num));
  }

  function fmtCost(usd) {
    var val = Number(usd || 0);
    var cur = state.backend.currency || {};
    var code = String(cur.code || 'USD').toUpperCase();
    var rates = cur.fxRates && cur.fxRates.rates ? cur.fxRates.rates : null;
    var rate = code !== 'USD' && rates && Number(rates[code]) > 0 ? Number(rates[code]) : 1;
    var symMap = { USD: '$', CNY: '¥', EUR: '€', GBP: '£', JPY: '¥', HKD: 'HK$', TWD: 'NT$', KRW: '₩' };
    var sym = symMap[code] || (rate !== 1 ? code + ' ' : '$');
    var converted = val * rate;
    var digits = code === 'JPY' || code === 'KRW' ? 0 : converted >= 100 ? 1 : 2;
    return sym + converted.toFixed(digits);
  }

  function fmtRelativeTime(ms) {
    var t = Number(ms || 0);
    if (!t) return '-';
    var diff = Math.max(0, Date.now() - t);
    if (diff < 60000) return tr('刚刚', 'Just now');
    if (diff < 3600000) return Math.floor(diff / 60000) + tr('分钟前', 'm ago');
    if (diff < 86400000) return Math.floor(diff / 3600000) + tr('小时前', 'h ago');
    if (diff < 86400000 * 7) return Math.floor(diff / 86400000) + tr('天前', 'd ago');
    var d = new Date(t);
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  function detectThemeContext() {
    var root = document.documentElement;
    var body = document.body;
    var preset =
      (root && root.getAttribute('data-kuromi-theme-preset')) ||
      (body && body.getAttribute('data-kuromi-theme-preset')) ||
      window.__KUROMI_THEME_PRESET__ ||
      'kuromi';
    var themeOn = window.__KUROMI_THEME_ENABLED__ !== false;
    var theme = themeOn ? (String(preset).toLowerCase() === 'claude' ? 'claude' : 'kuromi') : 'native';
    var isDark = false;
    var rootCls = (root ? String(root.className || '') : '') + ' ' + (body ? String(body.className || '') : '');
    var csAttr = (root && root.getAttribute('data-color-scheme')) || (body && body.getAttribute('data-color-scheme')) || '';
    if (csAttr === 'dark') isDark = true;
    else if (csAttr === 'light') isDark = false;
    else if (/\bdark\b/.test(rootCls)) isDark = true;
    else if (/\blight\b/.test(rootCls)) isDark = false;
    else {
      try {
        var bg = window.getComputedStyle(document.body || root).backgroundColor || '';
        var m = bg.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
        if (m) {
          var lum = (0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])) / 255;
          isDark = lum < 0.5;
        }
      } catch (_) {}
    }
    return { theme: theme, scheme: isDark ? 'dark' : 'light' };
  }

  function findHostStoreAndRouter() {
    var store = null;
    var router = null;
    try {
      var root = document.getElementById('root') || (document.body && document.body.firstElementChild);
      if (root) {
        var rKeys = Object.keys(root);
        for (var i = 0; i < rKeys.length; i++) {
          if ((rKeys[i].indexOf('__reactContainer$') === 0 || rKeys[i].indexOf('__reactFiber$') === 0) && root[rKeys[i]]) {
            var q = [root[rKeys[i]]];
            var seen = 0;
            while (q.length > 0 && seen < 350) {
              var n = q.shift();
              seen++;
              var p = n && n.memoizedProps;
              if (!store && p && p.store && typeof p.store.getState === 'function') store = p.store;
              if (!store && p && p.value && p.value.store && typeof p.value.store.getState === 'function') store = p.value.store;
              if (!router && p && p.router && typeof p.router.navigate === 'function') router = p.router;
              if (store && router) break;
              if (n && n.child) q.push(n.child);
              if (n && n.sibling) q.push(n.sibling);
            }
            break;
          }
        }
      }
    } catch (_) {}
    if (!router && window.__TSR_ROUTER__ && typeof window.__TSR_ROUTER__.navigate === 'function') {
      router = window.__TSR_ROUTER__;
    }
    return { store: store, router: router };
  }

  function findHostDeleteServices() {
    var cascadeService = null;
    var projectService = null;
    try {
      var root = document.getElementById('root') || (document.body && document.body.firstElementChild);
      if (root) {
        var rKeys = Object.keys(root);
        for (var i = 0; i < rKeys.length; i++) {
          if ((rKeys[i].indexOf('__reactContainer$') === 0 || rKeys[i].indexOf('__reactFiber$') === 0) && root[rKeys[i]]) {
            var q = [root[rKeys[i]]];
            var visited = new Set();
            var count = 0;
            while (q.length > 0 && count < 4000 && (!cascadeService || !projectService)) {
              var n = q.shift();
              if (!n || visited.has(n)) continue;
              visited.add(n);
              count++;
              var val = n.memoizedProps && n.memoizedProps.value;
              if (val && typeof val === 'object') {
                if (!cascadeService && typeof val.deleteCascadeTrajectory === 'function') {
                  cascadeService = val;
                }
                if (
                  !projectService &&
                  val.core &&
                  val.core.projectManagementService &&
                  typeof val.core.projectManagementService.deleteProject === 'function'
                ) {
                  projectService = val.core.projectManagementService;
                } else if (!projectService && typeof val.deleteProject === 'function') {
                  projectService = val;
                }
              }
              if (n.child) q.push(n.child);
              if (n.sibling) q.push(n.sibling);
            }
            break;
          }
        }
      }
    } catch (_) {}
    return { cascadeService: cascadeService, projectService: projectService };
  }

  function parseTimestampMs(raw) {
    if (!raw) return 0;
    if (typeof raw === 'number') return raw > 1e12 ? raw : raw * 1000;
    if (typeof raw === 'string') {
      var t = Date.parse(raw);
      return Number.isFinite(t) ? t : 0;
    }
    if (typeof raw === 'object' && raw.seconds != null) {
      return Number(raw.seconds) * 1000 + Math.floor(Number(raw.nanos || 0) / 1e6);
    }
    return 0;
  }

  function readHostSnapshot() {
    var hr = findHostStoreAndRouter();
    var projects = [];
    var conversations = [];
    var activeCascadeId = '';
    var hasStore = Boolean(hr.store);
    var hasSidebarProjects = false;
    var hasSummaries = false;

    try {
      var locHref = (hr.router && hr.router.state && hr.router.state.location && hr.router.state.location.href) || location.href || '';
      var cm = String(locHref).match(/\/c\/([0-9a-f-]{8,})/i);
      if (cm) activeCascadeId = cm[1].toLowerCase();
    } catch (_) {}

    if (hr.store) {
      try {
        var st = hr.store.getState() || {};
        if (st.sidebarProjects && Array.isArray(st.sidebarProjects.projects)) {
          hasSidebarProjects = true;
          var rawProjs = st.sidebarProjects.projects;
          var INTERNAL_SIDEBAR_NOISE_RE = /^(?:context-donut|usage-monitor|tab-suggest|wsl-terminal|kurogravity\/panel|swarm\/swarm_board|quota-pill|outside of project|cli project)/i;
          for (var i = 0; i < rawProjs.length; i++) {
            var rp = rawProjs[i];
            if (!rp || !rp.id) continue;
            if (String(rp.id).toLowerCase() === 'outside-of-project') continue;
            var folderUri = Array.isArray(rp.folderUris) && rp.folderUris.length ? String(rp.folderUris[0] || '') : '';
            var labelText = String(rp.name || '').trim();
            if (!folderUri && INTERNAL_SIDEBAR_NOISE_RE.test(labelText)) continue;
            var pk = normalizeProjectKey(folderUri || ('project:' + rp.id));
            if (!pk) continue;
            projects.push({
              hostProjectId: String(rp.id),
              projectKey: pk,
              label: String(labelText || pk.split('/').pop() || rp.id),
              workspacePath: folderUri ? normalizeProjectKey(folderUri) : '',
              folderUri: folderUri,
            });
          }
        }

        var sumObj = st.trajectorySummaries && (st.trajectorySummaries.summaries || st.trajectorySummaries.entities);
        if (sumObj && typeof sumObj === 'object') {
          hasSummaries = true;
          var sumEntries = Object.entries(sumObj);
          var sideQuestionIds = new Set();
          var ephemeralForkIds = new Set();
          if (st.ephemeralFork && st.ephemeralFork.forks && typeof st.ephemeralFork.forks === 'object') {
            Object.keys(st.ephemeralFork.forks).forEach(function (efId) {
              if (efId) ephemeralForkIds.add(String(efId).trim().toLowerCase());
            });
          }
          for (var sqIdx = 0; sqIdx < sumEntries.length; sqIdx++) {
            var sqItem = sumEntries[sqIdx][1];
            var sqList = sqItem && sqItem.annotations && sqItem.annotations.sideQuestionCascadeIds;
            if (Array.isArray(sqList)) {
              for (var s = 0; s < sqList.length; s++) {
                sideQuestionIds.add(String(sqList[s] || '').trim().toLowerCase());
              }
            }
          }

          for (var j = 0; j < sumEntries.length; j++) {
            var cid = String(sumEntries[j][0] || '').trim().toLowerCase();
            var item = sumEntries[j][1];
            if (!cid || !item || typeof item !== 'object') continue;
            if (item.deleted === true || item.isDeleted === true) continue;
            if (item.annotations && (item.annotations.archived === true || item.annotations.deleted === true)) continue;
            if (sideQuestionIds.has(cid) || ephemeralForkIds.has(cid)) continue;
            if (
              item.isSideQuestion === true ||
              Number(item.trajectoryType) === 22 ||
              item.trajectoryType === 'CORTEX_TRAJECTORY_TYPE_SIDE_QUESTION'
            ) {
              continue;
            }

            var meta = item.trajectoryMetadata && typeof item.trajectoryMetadata === 'object' ? item.trajectoryMetadata : null;
            if (meta) {
              if (meta.parentConversationId || meta.subagentSpec || Number(meta.nestingDepth || 0) > 0) continue;
              if (meta.isBattleModeFork === true) continue;
            }

            var forkParentId = String(item.forkParentConversationId || '').trim().toLowerCase();
            var forkParentObj = forkParentId ? (sumObj[item.forkParentConversationId] || sumObj[forkParentId]) : null;
            var forkParentTitle = forkParentObj
              ? String((forkParentObj.annotations && forkParentObj.annotations.title) || forkParentObj.summary || '').trim()
              : '';

            var wsUri = '';
            var branch = '';
            var wsArr =
              Array.isArray(item.workspaces) && item.workspaces.length > 0
                ? item.workspaces
                : meta && Array.isArray(meta.workspaces) && meta.workspaces.length > 0
                  ? meta.workspaces
                  : [];
            if (wsArr.length > 0 && wsArr[0]) {
              wsUri = String(wsArr[0].workspaceFolderAbsoluteUri || '');
              branch = String(wsArr[0].branchName || '');
            }
            var projId = String(
              (meta && meta.projectId) || (item.annotations && item.annotations.projectId) || item.projectId || ''
            );
            var pk2 = normalizeProjectKey(wsUri || (projId ? 'project:' + projId : ''));
            var rawStatus = item.status;
            var waitingCount = Array.isArray(item.waitingSteps) ? item.waitingSteps.length : Number(item.waitingSteps || 0);
            var isWaiting = waitingCount > 0 || rawStatus === 3 || rawStatus === 'CASCADE_RUN_STATUS_WAITING_FOR_USER';
            var isRunning = Boolean(
              !isWaiting &&
              (rawStatus === 2 || rawStatus === 'CASCADE_RUN_STATUS_RUNNING' || item.hasRunningSubagents || item.hasActiveChildren)
            );
            var isError = Boolean(item.interrupted || /ERROR|FAILED/i.test(String(item.latestExecutorTerminationReason || '')));
            var title = String((item.annotations && item.annotations.title) || item.summary || '').trim();
            var updatedMs = parseTimestampMs(item.lastModifiedTime) || parseTimestampMs(item.createdTime);
            conversations.push({
              cascadeId: cid,
              title: title,
              forkParentId: forkParentId,
              forkParentTitle: forkParentTitle,
              hostProjectId: projId,
              workspaceKey: pk2,
              workspaceUri: wsUri,
              branch: branch,
              status: isWaiting ? 'waiting' : isRunning ? 'running' : isError ? 'error' : 'done',
              isRunning: isRunning,
              isWaiting: isWaiting,
              stepCount: Number(item.stepCount || 0),
              hasSubagents: Boolean(item.hasRunningSubagents || item.hasActiveChildren),
              pinned: Boolean(item.annotations && item.annotations.pinned),
              updatedAtMs: updatedMs,
            });
          }
        }
      } catch (_) {}
    }

    state.host = {
      hasStore: hasStore,
      hasSidebarProjects: hasSidebarProjects,
      hasSummaries: hasSummaries,
      projects: projects,
      conversations: conversations,
      activeCascadeId: activeCascadeId,
    };
    if (activeCascadeId && !state.activeCascadeId) {
      state.activeCascadeId = activeCascadeId;
    }
  }

  async function bridgeApiRequest(path, method, bodyObj) {
    var b = window.__AGUsageMonitorBridge;
    if (!b || !b.port || !b.token) {
      throw new Error(tr('KuroGravity 桥接服务尚未就绪', 'KuroGravity bridge service is not ready'));
    }
    var url = 'http://127.0.0.1:' + b.port + path;
    var headers = {
      'X-Usage-Monitor-Token': b.token,
      'X-Usage-Monitor-Endpoint': b.endpointId || 'local',
    };
    var init = { method: method || 'GET', headers: headers };
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(bodyObj || {});
    }
    var resp = await fetch(url, init);
    var text = await resp.text();
    var json = {};
    try { json = text ? JSON.parse(text) : {}; } catch (_) {}
    if (!resp.ok) {
      throw new Error(json.error || ('HTTP ' + resp.status));
    }
    return json;
  }

  async function refreshWorkbenchData(opts) {
    if (isDestroyed) return;
    var o = opts || {};
    if (isFetchingState) {
      pendingRefreshOpts = {
        force: Boolean((pendingRefreshOpts && pendingRefreshOpts.force) || o.force),
        includeLayers: Boolean((pendingRefreshOpts && pendingRefreshOpts.includeLayers) || o.includeLayers),
        showLoading: Boolean((pendingRefreshOpts && pendingRefreshOpts.showLoading) || o.showLoading),
      };
      return;
    }
    isFetchingState = true;
    if (o.showLoading) {
      state.loading = true;
      renderAll();
    }
    readHostSnapshot();
    try {
      var qs = [];
      if (o.force) qs.push('force=1');
      if (o.includeLayers || state.sunderModalOpen) qs.push('includeLayers=1');
      var path = '/api/workbench/state' + (qs.length ? '?' + qs.join('&') : '');
      var data = await bridgeApiRequest(path, 'GET');
      if (data && data.ok) {
        var prevLayers = state.backend.sunder && state.backend.sunder.layers;
        var nextSunder = data.sunder || state.backend.sunder;
        if (nextSunder && !nextSunder.layers && prevLayers) {
          nextSunder = Object.assign({}, nextSunder, { layers: prevLayers });
        }
        state.backend = {
          config: data.config || state.backend.config,
          currency: data.currency || state.backend.currency,
          projects: Array.isArray(data.projects) ? data.projects : [],
          conversations: Array.isArray(data.conversations) ? data.conversations : [],
          sunder: nextSunder,
        };
      }
    } catch (_) {
      // 桥接未就绪时仍可使用宿主 Redux 数据降级渲染
    } finally {
      isFetchingState = false;
      state.loading = false;
      renderAll();
      if (pendingRefreshOpts && !isDestroyed) {
        var nextOpts = pendingRefreshOpts;
        pendingRefreshOpts = null;
        void refreshWorkbenchData(nextOpts);
      }
    }
  }

  function showToast(msg) {
    state.toastText = String(msg || '');
    renderToast();
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastTimer = 0;
      state.toastText = '';
      renderToast();
    }, 2400);
  }

  function resolveMergedModel() {
    var cfg = state.backend.config || {};
    var proxy = state.backend.sunder && state.backend.sunder.proxy;
    var globalArmorOn = proxy ? proxy.enabled !== false : true;
    var projMap = new Map();
    var hostIdToKey = new Map();

    function ensureProj(pk, patch) {
      var key = normalizeProjectKey(pk);
      if (!key) return null;
      var p = projMap.get(key);
      if (!p) {
        var saved = (cfg.projectPolicies && cfg.projectPolicies[key]) || null;
        p = {
          projectKey: key,
          hostProjectId: patch.hostProjectId || '',
          label: patch.label || (saved && saved.label) || key.split('/').pop() || key,
          workspacePath: patch.workspacePath || '',
          branch: patch.branch || '',
          accent: hashColor(key),
          policy: saved
            ? Object.assign({}, saved)
            : {
                armorMode: 'inherit',
                armorDefault: null,
                frame: 'inherit',
                probeGate: true,
                cleanOnBypass: false,
                defaultModel: '',
                defaultEffort: '',
                label: patch.label || key.split('/').pop() || key,
                isImplicitDefault: true,
              },
          usage: { today: null, '7d': null, '30d': null, all: null },
          sessionCount: 0,
          runningCount: 0,
          waitingCount: 0,
          lastActiveMs: 0,
        };
        projMap.set(key, p);
      }
      if (patch.hostProjectId && !p.hostProjectId) p.hostProjectId = patch.hostProjectId;
      if (patch.workspacePath && !p.workspacePath) p.workspacePath = patch.workspacePath;
      if (patch.branch && !p.branch) p.branch = patch.branch;
      if (patch.label && (p.label === p.projectKey || p.label.length > 32)) p.label = patch.label;
      if (patch.usage) {
        for (var uk in patch.usage) {
          if (patch.usage[uk]) p.usage[uk] = patch.usage[uk];
        }
      }
      if (patch.lastActiveMs && patch.lastActiveMs > p.lastActiveMs) p.lastActiveMs = patch.lastActiveMs;
      if (p.hostProjectId) hostIdToKey.set(p.hostProjectId, key);
      return p;
    }

    var hiddenProjs = cfg.hiddenProjects || {};
    var deletedConvs = cfg.deletedConversations || {};
    var hostProjectsAuthoritative = Boolean(state.host.hasStore && state.host.hasSidebarProjects);
    var hostConvsAuthoritative = Boolean(state.host.hasStore && state.host.hasSummaries);

    // 1. 宿主真实项目（宿主在线时作为唯一权威来源，避免已删项目借历史用量复活）
    for (var i = 0; i < state.host.projects.length; i++) {
      var hp = state.host.projects[i];
      if (state.localDeletedProjects[hp.projectKey]) continue;
      ensureProj(hp.projectKey, hp);
    }
    // 2. 用量面板与策略项目：宿主在线时仅给存活项目叠加用量与路径，离线降级时才回退建卡
    var backendProjByKey = new Map();
    for (var j = 0; j < state.backend.projects.length; j++) {
      var bp = state.backend.projects[j];
      if (!bp || !bp.projectKey) continue;
      backendProjByKey.set(bp.projectKey, bp);
      if (state.localDeletedProjects[bp.projectKey]) continue;
      if (hostProjectsAuthoritative) {
        if (projMap.has(bp.projectKey)) {
          ensureProj(bp.projectKey, bp);
        }
      } else {
        if (hiddenProjs[bp.projectKey] && !projMap.has(bp.projectKey)) continue;
        ensureProj(bp.projectKey, bp);
      }
    }

    // 3. 融合会话（宿主在线时仅展示宿主真实存活主对话，后端数据仅用于补全费用/Token/模型）
    var backendConvById = new Map();
    for (var k = 0; k < state.backend.conversations.length; k++) {
      var bc = state.backend.conversations[k];
      if (bc && bc.cascadeId) {
        var bcId = bc.cascadeId.toLowerCase();
        if (!state.localDeletedConvs[bcId] && !deletedConvs[bcId]) {
          backendConvById.set(bcId, bc);
        }
      }
    }

    var convMap = new Map();
    var proxyCleanSet = new Set(
      state.backend.sunder &&
        state.backend.sunder.proxy &&
        Array.isArray(state.backend.sunder.proxy.cleanSessions)
        ? state.backend.sunder.proxy.cleanSessions.map(function (x) { return String(x || '').trim().toLowerCase(); })
        : []
    );
    function getProjMode(pol) {
      if (!pol) return 'inherit';
      if (pol.armorMode === 'on' || pol.armorMode === 'off' || pol.armorMode === 'inherit') return pol.armorMode;
      if (pol.armorDefault === true) return 'on';
      if (pol.armorDefault === false && !pol.isImplicitDefault) return 'off';
      return 'inherit';
    }

    function resolveArmor(cid, pk) {
      var ov = cfg.sessionOverrides && cfg.sessionOverrides[cid];
      var pol = pk && cfg.projectPolicies && cfg.projectPolicies[pk];
      var pMode = getProjMode(pol);
      var enabled = globalArmorOn;
      var source = 'global';
      if (cfg.autoRoute !== false) {
        if (ov && typeof ov.enabled === 'boolean') { enabled = ov.enabled; source = 'session'; }
        else if (pMode === 'on') { enabled = true; source = 'project'; }
        else if (pMode === 'off') { enabled = false; source = 'project'; }
      }
      var frame = (ov && ov.frame) ? ov.frame : ((pol && pol.frame && pol.frame !== 'inherit') ? pol.frame : 'inherit');
      var probeGate = (ov && typeof ov.probeGate === 'boolean') ? ov.probeGate : ((pol && typeof pol.probeGate === 'boolean') ? pol.probeGate : true);
      var cleanHistory = (ov && typeof ov.cleanHistory === 'boolean') ? ov.cleanHistory : proxyCleanSet.has(cid);
      return {
        enabled: enabled,
        source: source,
        hasOverride: Boolean(ov),
        enabledOverride: ov && typeof ov.enabled === 'boolean' ? ov.enabled : null,
        frame: frame,
        ovFrame: (ov && ov.frame) || 'inherit',
        probeGate: probeGate,
        ovProbeGate: ov && typeof ov.probeGate === 'boolean' ? ov.probeGate : null,
        cleanHistory: cleanHistory,
      };
    }

    for (var h = 0; h < state.host.conversations.length; h++) {
      var hc = state.host.conversations[h];
      var cid = hc.cascadeId;
      if (!cid || state.localDeletedConvs[cid] || deletedConvs[cid]) continue;
      var bcMatch = backendConvById.get(cid);
      var pk =
        (hc.hostProjectId && hostIdToKey.get(hc.hostProjectId)) ||
        hc.workspaceKey ||
        (bcMatch && bcMatch.workspaceKey) ||
        '';
      if (pk && state.localDeletedProjects[pk]) continue;
      if (pk && (!hostProjectsAuthoritative || projMap.has(pk))) {
        var bpMeta = backendProjByKey.get(pk);
        ensureProj(pk, {
          hostProjectId: hc.hostProjectId,
          branch: hc.branch,
          workspacePath: (bcMatch && bcMatch.workspacePath) || (bpMeta && bpMeta.workspacePath) || '',
          usage: bpMeta ? bpMeta.usage : null,
        });
      }
      var arm = resolveArmor(cid, pk);
      convMap.set(cid, {
        cascadeId: cid,
        title: hc.title || (bcMatch && bcMatch.title) || tr('未命名对话', 'Untitled Conversation'),
        forkParentId: hc.forkParentId || '',
        forkParentTitle: hc.forkParentTitle || '',
        projectKey: pk,
        hostProjectId: hc.hostProjectId || (pk && projMap.get(pk) ? projMap.get(pk).hostProjectId : ''),
        branch: hc.branch || '',
        status: hc.status,
        isRunning: hc.isRunning,
        isWaiting: hc.isWaiting,
        pinned: hc.pinned,
        model: (bcMatch && bcMatch.model) || '',
        totalTokens: (bcMatch && bcMatch.totalTokens) || 0,
        costUsd: (bcMatch && bcMatch.costUsd) || 0,
        stepCount: Math.max(hc.stepCount || 0, (bcMatch && bcMatch.stepCount) || 0),
        subagentCount: (bcMatch && bcMatch.subagentCount) || (hc.hasSubagents ? 1 : 0),
        updatedAtMs: Math.max(hc.updatedAtMs || 0, (bcMatch && bcMatch.updatedAtMs) || 0),
        armorEnabled: arm.enabled,
        armorSource: arm.source,
        sessionPolicy: arm,
      });
    }

    // 仅在宿主 Redux 尚未挂载时，才回退展示后端会话列表（避免将已删历史缓存对话复活）
    if (!hostConvsAuthoritative) {
      for (var bIdx = 0; bIdx < state.backend.conversations.length; bIdx++) {
        var bItem = state.backend.conversations[bIdx];
        var bCid = String(bItem.cascadeId || '').toLowerCase();
        if (!bCid || convMap.has(bCid) || state.localDeletedConvs[bCid] || deletedConvs[bCid]) continue;
        var bPk = normalizeProjectKey(bItem.workspaceKey || bItem.workspacePath);
        if (bPk && state.localDeletedProjects[bPk]) continue;
        if (bPk && (!hiddenProjs[bPk] || projMap.has(bPk))) {
          ensureProj(bPk, { label: bItem.workspaceName, workspacePath: bItem.workspacePath });
        }
        var bArm = resolveArmor(bCid, bPk);
        convMap.set(bCid, {
          cascadeId: bCid,
          title: bItem.title || tr('未命名对话', 'Untitled Conversation'),
          projectKey: bPk,
          hostProjectId: (bPk && projMap.get(bPk) ? projMap.get(bPk).hostProjectId : ''),
          branch: '',
          status: bItem.status || 'done',
          isRunning: Boolean(bItem.isRunning),
          isWaiting: Boolean(bItem.isWaiting),
          pinned: false,
          model: bItem.model || '',
          totalTokens: Number(bItem.totalTokens || 0),
          costUsd: Number(bItem.costUsd || 0),
          stepCount: Number(bItem.stepCount || 0),
          subagentCount: Number(bItem.subagentCount || 0),
          updatedAtMs: Number(bItem.updatedAtMs || 0),
          armorEnabled: bArm.enabled,
          armorSource: bArm.source,
          sessionPolicy: bArm,
        });
      }
    }

    var conversations = Array.from(convMap.values()).sort(function (a, b) {
      if (a.isWaiting !== b.isWaiting) return a.isWaiting ? -1 : 1;
      if (a.isRunning !== b.isRunning) return a.isRunning ? -1 : 1;
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
    });

    // 重算每个项目的实时会话计数
    projMap.forEach(function (p) {
      p.sessionCount = 0;
      p.runningCount = 0;
      p.waitingCount = 0;
    });
    for (var cIdx = 0; cIdx < conversations.length; cIdx++) {
      var cv = conversations[cIdx];
      var owner = cv.projectKey ? projMap.get(cv.projectKey) : null;
      if (owner) {
        owner.sessionCount += 1;
        if (cv.isRunning) owner.runningCount += 1;
        if (cv.isWaiting) owner.waitingCount += 1;
        if (cv.updatedAtMs > owner.lastActiveMs) owner.lastActiveMs = cv.updatedAtMs;
        if (cv.branch && !owner.branch) owner.branch = cv.branch;
      }
    }

    var winKey = state.usageWindow;
    var projects = Array.from(projMap.values()).sort(function (a, b) {
      var actDiff = (b.runningCount + b.waitingCount) - (a.runningCount + a.waitingCount);
      if (actDiff !== 0) return actDiff;
      var costA = Number(a.usage[winKey] ? a.usage[winKey].costUsd : 0);
      var costB = Number(b.usage[winKey] ? b.usage[winKey].costUsd : 0);
      if (costB !== costA) return costB - costA;
      return (b.lastActiveMs || 0) - (a.lastActiveMs || 0);
    });

    return { projects: projects, projMap: projMap, conversations: conversations };
  }

  // ==================== 宿主原生分屏布局联动（原地替换原生侧栏，零双侧栏、零推顶栏） ====================
  var patchedSidebarEl = null;
  var patchedSplitHostEl = null;

  function findNativeSidebarRoot() {
    try {
      var splitRoot = document.querySelector('[data-testid="sidebar-split"]');
      if (splitRoot) {
        var listInSplit = splitRoot.querySelector('[data-testid="conversation-list-sidebar"]');
        if (listInSplit) {
          var directChild = listInSplit;
          while (directChild && directChild.parentElement !== splitRoot) {
            directChild = directChild.parentElement;
          }
          if (directChild && directChild.parentElement === splitRoot) {
            return directChild;
          }
        }
        var first = splitRoot.firstElementChild;
        if (first && first.classList && first.classList.contains('flex')) {
          var fr = first.getBoundingClientRect();
          if (fr && fr.left <= 12 && fr.width <= 540 && fr.height >= Math.max(400, window.innerHeight - 120)) {
            return first;
          }
        }
      }
      var listEl = document.querySelector('[data-testid="conversation-list-sidebar"]');
      if (listEl) {
        var cur = listEl;
        while (cur && cur.parentElement && cur.parentElement !== document.body) {
          var r = cur.getBoundingClientRect();
          if (
            r &&
            r.left <= 12 &&
            r.top <= 60 &&
            r.height >= Math.max(400, window.innerHeight - 120) &&
            r.width >= 160 &&
            r.width <= 540 &&
            cur.parentElement.classList &&
            cur.parentElement.classList.contains('relative') &&
            cur.parentElement.classList.contains('flex') &&
            cur.parentElement.classList.contains('w-full')
          ) {
            return cur;
          }
          cur = cur.parentElement;
        }
      }
    } catch (_) {}
    return null;
  }

  function clearSplitHostStyle() {
    var st = document.getElementById(SPLIT_STYLE_ID);
    if (st) st.remove();
    if (patchedSidebarEl) {
      try { patchedSidebarEl.removeAttribute('data-kwb-native-sidebar'); } catch (_) {}
      patchedSidebarEl = null;
    }
    if (patchedSplitHostEl) {
      try { patchedSplitHostEl.removeAttribute('data-kwb-split-host'); } catch (_) {}
      patchedSplitHostEl = null;
    }
    document.querySelectorAll('[data-kwb-native-sidebar]').forEach(function (n) {
      n.removeAttribute('data-kwb-native-sidebar');
    });
    document.querySelectorAll('[data-kwb-split-host]').forEach(function (n) {
      n.removeAttribute('data-kwb-split-host');
    });
    document.documentElement.removeAttribute('data-kwb-split');
    document.documentElement.removeAttribute('data-kwb-split-fallback');
    document.documentElement.removeAttribute('data-kwb-panoramic');
    document.documentElement.style.removeProperty('--kwb-split-left');
  }

  function ensureSplitHostStyle() {
    if (!state.open) {
      clearSplitHostStyle();
      return;
    }

    var st = document.getElementById(SPLIT_STYLE_ID);
    if (!st) {
      st = document.createElement('style');
      st.id = SPLIT_STYLE_ID;
      document.head.appendChild(st);
    }

    if (!state.splitMode) {
      if (patchedSidebarEl) {
        try { patchedSidebarEl.removeAttribute('data-kwb-native-sidebar'); } catch (_) {}
        patchedSidebarEl = null;
      }
      if (patchedSplitHostEl) {
        try { patchedSplitHostEl.removeAttribute('data-kwb-split-host'); } catch (_) {}
        patchedSplitHostEl = null;
      }
      document.documentElement.removeAttribute('data-kwb-split');
      document.documentElement.removeAttribute('data-kwb-split-fallback');
      document.documentElement.setAttribute('data-kwb-panoramic', '1');
      st.textContent = [
        'html[data-kwb-panoramic="1"] #ag-usage-monitor-capsule[data-dock="composer"],',
        'html[data-kwb-panoramic="1"] #ag-usage-monitor-capsule[data-dock="composer-bottom"],',
        'html[data-kwb-panoramic="1"] #ag-usage-monitor-composer-quota {',
        '  visibility: hidden !important;',
        '  pointer-events: none !important;',
        '}',
      ].join('\n');
      return;
    }

    document.documentElement.removeAttribute('data-kwb-panoramic');
    var w = Math.max(300, Math.min(Math.floor(window.innerWidth * 0.52), state.splitWidthPx));
    document.documentElement.setAttribute('data-kwb-split', '1');
    document.documentElement.style.setProperty('--kwb-split-left', w + 'px');

    var sidebar = findNativeSidebarRoot();
    if (patchedSidebarEl && patchedSidebarEl !== sidebar) {
      try { patchedSidebarEl.removeAttribute('data-kwb-native-sidebar'); } catch (_) {}
    }
    patchedSidebarEl = sidebar;
    if (patchedSplitHostEl) {
      try { patchedSplitHostEl.removeAttribute('data-kwb-split-host'); } catch (_) {}
      patchedSplitHostEl = null;
    }

    if (sidebar) {
      sidebar.setAttribute('data-kwb-native-sidebar', '1');
      document.documentElement.removeAttribute('data-kwb-split-fallback');
    } else {
      var splitHost = document.querySelector('[data-testid="sidebar-split"]');
      if (splitHost) {
        patchedSplitHostEl = splitHost;
        splitHost.setAttribute('data-kwb-split-host', '1');
        document.documentElement.removeAttribute('data-kwb-split-fallback');
      } else {
        document.documentElement.setAttribute('data-kwb-split-fallback', '1');
      }
    }

    st.textContent = [
      'html[data-kwb-split="1"] [data-kwb-native-sidebar="1"] {',
      '  width: var(--kwb-split-left, 396px) !important;',
      '  min-width: var(--kwb-split-left, 396px) !important;',
      '  max-width: var(--kwb-split-left, 396px) !important;',
      '  flex: 0 0 var(--kwb-split-left, 396px) !important;',
      '  visibility: hidden !important;',
      '  pointer-events: none !important;',
      '  transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1), min-width 220ms cubic-bezier(0.22, 1, 0.36, 1), max-width 220ms cubic-bezier(0.22, 1, 0.36, 1), flex-basis 220ms cubic-bezier(0.22, 1, 0.36, 1) !important;',
      '}',
      'html[data-kwb-split="1"][data-kwb-resizing="1"] [data-kwb-native-sidebar="1"] {',
      '  transition: none !important;',
      '}',
      'html[data-kwb-split="1"] [data-kwb-split-host="1"] {',
      '  padding-left: var(--kwb-split-left, 396px) !important;',
      '  box-sizing: border-box !important;',
      '}',
      'html[data-kwb-split-fallback="1"] #root {',
      '  padding-left: var(--kwb-split-left, 396px) !important;',
      '  box-sizing: border-box !important;',
      '}',
    ].join('\n');
  }

  function getTitlebarHeight() {
    try {
      var inset = document.querySelector('.agy-inset-shell');
      if (inset) {
        var cs = getComputedStyle(inset);
        var sashTop = parseFloat(cs.getPropertyValue('--sash-line-top') || cs.getPropertyValue('--titlebar-row-height') || '');
        if (Number.isFinite(sashTop) && sashTop >= 36 && sashTop <= 72) return Math.round(sashTop);
      }
      var tl = findTopLeftControlsAnchor();
      if (tl) {
        var tr = tl.getBoundingClientRect();
        if (tr && tr.bottom >= 34 && tr.bottom <= 64) return Math.round(tr.bottom);
      }
      var tb = document.querySelector('[class*="@container/titlebar"]');
      if (tb) {
        var r = tb.getBoundingClientRect();
        if (r && r.bottom > 24 && r.bottom < 80) return Math.round(r.bottom);
      }
    } catch (_) {}
    return 46;
  }

  function findTopLeftControlsAnchor() {
    try {
      var nodes = document.querySelectorAll('div');
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        var cls = String(el.className || '');
        if (cls.indexOf('absolute') !== -1 && cls.indexOf('left-0') !== -1 && cls.indexOf('top-0') !== -1 && cls.indexOf('z-50') !== -1) {
          var r = el.getBoundingClientRect();
          if (r && r.top <= 8 && r.left <= 8 && r.height >= 30 && r.height <= 60) {
            return el.firstElementChild || el;
          }
        }
      }
    } catch (_) {}
    return null;
  }

  function navigateToHostConversation(cascadeId, hostProjectId) {
    if (!cascadeId) return false;
    var hr = findHostStoreAndRouter();
    try {
      if (hr.router && typeof hr.router.navigate === 'function') {
        hr.router.navigate({
          to: '/c/$cascadeId',
          params: { cascadeId: cascadeId },
          search: function (prev) {
            var next = Object.assign({}, prev || {});
            if (hostProjectId) next.project = hostProjectId;
            return next;
          },
        });
        return true;
      }
    } catch (_) {}
    try {
      var target = '/c/' + encodeURIComponent(cascadeId) + (hostProjectId ? '?project=' + encodeURIComponent(hostProjectId) : '');
      window.history.pushState({}, '', target);
      window.dispatchEvent(new PopStateEvent('popstate'));
      return true;
    } catch (_) {
      return false;
    }
  }

  function navigateToNewConversation(hostProjectId) {
    var hr = findHostStoreAndRouter();
    try {
      if (hr.router && typeof hr.router.navigate === 'function') {
        hr.router.navigate({
          to: '/',
          search: function (prev) {
            var next = Object.assign({}, prev || {});
            if (hostProjectId) next.project = hostProjectId;
            return next;
          },
        });
        return true;
      }
    } catch (_) {}
    return false;
  }

  async function openConversationInSplit(conv) {
    if (!conv || !conv.cascadeId) return;
    state.activeCascadeId = conv.cascadeId;
    state.splitMode = true;
    ensureSplitHostStyle();
    navigateToHostConversation(conv.cascadeId, conv.hostProjectId);
    renderAll();

    // 自动路由绑定：把该会话所属项目静默同步至折甲楔 :50100
    if (conv.projectKey) {
      bridgeApiRequest('/api/workbench/policy', 'POST', {
        action: 'bindSessions',
        conversationId: conv.cascadeId,
        projectKey: conv.projectKey,
      }).catch(function () {});
    }
  }

  function resolvePolicyMode(pol) {
    if (!pol) return 'inherit';
    if (pol.armorMode === 'on' || pol.armorMode === 'off' || pol.armorMode === 'inherit') return pol.armorMode;
    if (pol.armorDefault === true) return 'on';
    if (pol.armorDefault === false && !pol.isImplicitDefault) return 'off';
    return 'inherit';
  }

  function openNewConversationForProject(project) {
    state.splitMode = true;
    ensureSplitHostStyle();
    navigateToNewConversation(project && project.hostProjectId ? project.hostProjectId : '');
    renderAll();
    var pMode = project ? resolvePolicyMode(project.policy) : 'inherit';
    var modeHint =
      pMode === 'on'
        ? tr('项目默认折甲楔', 'Project default: SunderWedge')
        : pMode === 'off'
          ? tr('项目强制直通', 'Project default: Direct')
          : tr('跟随全局开关', 'Follow global');
    showToast(
      project
        ? tr(
            '已在右侧为「' + project.label + '」开启新对话（' + modeHint + '）',
            'Started new chat for "' + project.label + '" (' + modeHint + ')'
          )
        : tr('已在右侧开启新对话', 'Started new conversation')
    );
  }

  function setWorkbenchOpen(nextOpen, keepSplit) {
    var targetOpen = Boolean(nextOpen);
    var targetSplit = targetOpen ? (keepSplit === false ? false : state.splitMode) : false;
    if (state.open === targetOpen && state.splitMode === targetSplit && !closeAnimTimer) {
      return;
    }
    if (closeAnimTimer) {
      clearTimeout(closeAnimTimer);
      closeAnimTimer = 0;
    }
    var wasSplit = state.splitMode;
    state.open = targetOpen;
    if (!state.open) {
      state.splitMode = false;
      state.editingProjectKey = null;
      state.editingConvId = null;
      state.sunderModalOpen = false;
      state.pendingDelete = null;
      ensureSplitHostStyle();
      var runningNow = state.host.conversations.filter(function (c) { return c.isRunning; }).length;
      renderTopbarSwitch(runningNow);
      var existingRoot = shellShadow.querySelector('.kwb-root');
      if (existingRoot) {
        existingRoot.classList.remove('is-entering');
        existingRoot.classList.toggle('is-leaving-split', Boolean(wasSplit));
        existingRoot.classList.add('is-leaving');
        closeAnimTimer = setTimeout(function () {
          closeAnimTimer = 0;
          if (!state.open && !isDestroyed) {
            shellContainer.innerHTML = '';
          }
        }, 165);
      } else {
        shellContainer.innerHTML = '';
      }
      return;
    }
    state.splitMode = targetSplit;
    var activeRoot = shellShadow.querySelector('.kwb-root');
    if (activeRoot) {
      activeRoot.classList.remove('is-leaving', 'is-leaving-split');
    }
    ensureSplitHostStyle();
    renderAll();
    void refreshWorkbenchData({ force: false });
  }

  // ==================== Shadow DOM 宿主创建 ====================
  var topbarHost = document.createElement('div');
  topbarHost.id = TOPBAR_HOST_ID;
  topbarHost.setAttribute('data-agy-zh-guard', '1');
  topbarHost.style.cssText = 'display:inline-flex;align-items:center;margin-left:6px;-webkit-app-region:no-drag;flex-shrink:0;z-index:20;';
  topbarHost.addEventListener('mousedown', function (e) { e.stopPropagation(); });
  topbarHost.addEventListener('click', function (e) { e.stopPropagation(); });
  var topbarShadow = topbarHost.attachShadow({ mode: 'open' });

  var shellHost = document.createElement('div');
  shellHost.id = SHELL_HOST_ID;
  shellHost.setAttribute('data-agy-zh-guard', '1');
  // 严格保持 z-index < 50（高于页面内容 z<=30，低于顶栏 z-50、搜索 z-5050、应用菜单 z-6000、Toast z-7000）
  shellHost.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:45;';
  var shellShadow = shellHost.attachShadow({ mode: 'open' });

  var TOPBAR_CSS = [
    '*, *::before, *::after { box-sizing:border-box; }',
    ':host { display:inline-flex; align-items:center; font-family:"Google Sans Flex","Google Sans",system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif; -webkit-font-smoothing:antialiased; }',
    '.kwb-switch {',
    '  position:relative; display:inline-flex; align-items:center; gap:2px;',
    '  padding:2px; border-radius:999px; background:var(--sw-track); border:1px solid var(--sw-border);',
    '  height:28px; user-select:none; overflow:hidden;',
    '}',
    '.kwb-sw-thumb {',
    '  position:absolute; top:2px; left:0; bottom:2px; width:var(--sw-w, 54px);',
    '  border-radius:999px; background:var(--sw-active-bg); border:1px solid var(--sw-active-border);',
    '  box-shadow:var(--sw-active-shadow); pointer-events:none; will-change:transform, width;',
    '  transform:translate3d(var(--sw-x, 2px), 0, 0);',
    '}',
    '.kwb-switch[data-ready="1"] .kwb-sw-thumb {',
    '  transition:transform 240ms cubic-bezier(0.22, 1, 0.36, 1), width 240ms cubic-bezier(0.22, 1, 0.36, 1), background 160ms ease, border-color 160ms ease;',
    '}',
    '.kwb-sw-btn {',
    '  position:relative; z-index:1; appearance:none; border:0; background:transparent; color:var(--sw-muted);',
    '  display:inline-flex; align-items:center; justify-content:center; gap:5px; padding:0 10px; height:22px;',
    '  border-radius:999px; font-size:12px; font-weight:500; letter-spacing:-0.01em; cursor:pointer;',
    '  transition:color 160ms ease, transform 120ms ease, background 140ms ease; white-space:nowrap;',
    '}',
    '.kwb-sw-btn:hover { color:var(--sw-fg); }',
    '.kwb-sw-btn[data-active="false"]:hover { background:var(--sw-hover); }',
    '.kwb-sw-btn:active { transform:scale(0.97); }',
    '.kwb-sw-btn:focus-visible { outline:1.5px solid var(--sw-accent); outline-offset:-1px; }',
    '.kwb-sw-btn[data-active="true"] { color:var(--sw-active-fg); font-weight:600; }',
    '.kwb-sw-btn svg { flex-shrink:0; opacity:0.82; transition:opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1); }',
    '.kwb-sw-btn[data-active="true"] svg { opacity:1; }',
    '@keyframes kwbSwPulse { 0%,100%{opacity:1;transform:scale(1);} 50%{opacity:0.45;transform:scale(0.8);} }',
    '.kwb-sw-dot {',
    '  width:5px; height:5px; border-radius:999px; background:var(--sw-accent); flex-shrink:0; margin-left:1px;',
    '  animation:kwbSwPulse 2s ease-in-out infinite;',
    '}',
    /* Kuromi Light */
    ':host([data-theme="kuromi"][data-scheme="light"]) {',
    '  --sw-track: rgba(124,77,219,0.075); --sw-border: rgba(98,70,168,0.14); --sw-hover: rgba(124,77,219,0.06);',
    '  --sw-fg: #2b2140; --sw-muted: #6c5d87; --sw-accent: #6f52be;',
    '  --sw-active-bg: rgba(255,255,255,0.96); --sw-active-border: rgba(98,70,168,0.13);',
    '  --sw-active-fg: #362266; --sw-active-shadow: 0 1px 2.5px rgba(74,46,138,0.12), 0 0 0 0.5px rgba(255,255,255,0.7) inset;',
    '}',
    /* Kuromi Dark */
    ':host([data-theme="kuromi"][data-scheme="dark"]) {',
    '  --sw-track: rgba(28,24,38,0.84); --sw-border: rgba(179,136,255,0.15); --sw-hover: rgba(179,136,255,0.08);',
    '  --sw-fg: #f3eeff; --sw-muted: #a699c4; --sw-accent: #a98ef0;',
    '  --sw-active-bg: rgba(124,77,219,0.30); --sw-active-border: rgba(179,136,255,0.24);',
    '  --sw-active-fg: #f8f5ff; --sw-active-shadow: 0 1px 3px rgba(0,0,0,0.30);',
    '}',
    /* Claude Light */
    ':host([data-theme="claude"][data-scheme="light"]) {',
    '  --sw-track: #e6decf; --sw-border: rgba(54,38,22,0.12); --sw-hover: rgba(54,38,22,0.045);',
    '  --sw-fg: #201a14; --sw-muted: #6c6052; --sw-accent: #b8502b;',
    '  --sw-active-bg: #f8f3ea; --sw-active-border: rgba(54,38,22,0.12);',
    '  --sw-active-fg: #201a14; --sw-active-shadow: 0 1px 2px rgba(54,38,22,0.10);',
    '}',
    ':host([data-theme="claude"]) .kwb-switch { border-radius:8px; }',
    ':host([data-theme="claude"]) .kwb-sw-thumb, :host([data-theme="claude"]) .kwb-sw-btn { border-radius:6px; }',
    /* Claude Dark */
    ':host([data-theme="claude"][data-scheme="dark"]) {',
    '  --sw-track: #141312; --sw-border: rgba(245,240,230,0.10); --sw-hover: rgba(245,240,230,0.05);',
    '  --sw-fg: #f2efe9; --sw-muted: #989186; --sw-accent: #d97757;',
    '  --sw-active-bg: #25221f; --sw-active-border: rgba(245,240,230,0.11);',
    '  --sw-active-fg: #f2efe9; --sw-active-shadow: 0 1px 2px rgba(0,0,0,0.34);',
    '}',
    /* Native Fallback */
    ':host([data-theme="native"][data-scheme="light"]) {',
    '  --sw-track: rgba(0,0,0,0.05); --sw-border: rgba(0,0,0,0.09); --sw-hover: rgba(0,0,0,0.035);',
    '  --sw-fg: #18181b; --sw-muted: #64646c; --sw-accent: #2f71e3;',
    '  --sw-active-bg: #ffffff; --sw-active-border: rgba(0,0,0,0.08);',
    '  --sw-active-fg: #111113; --sw-active-shadow: 0 1px 2px rgba(0,0,0,0.08);',
    '}',
    ':host([data-theme="native"][data-scheme="dark"]) {',
    '  --sw-track: rgba(255,255,255,0.06); --sw-border: rgba(255,255,255,0.10); --sw-hover: rgba(255,255,255,0.05);',
    '  --sw-fg: #f4f4f5; --sw-muted: #9e9fa8; --sw-accent: #2f71e3;',
    '  --sw-active-bg: rgba(255,255,255,0.13); --sw-active-border: rgba(255,255,255,0.12);',
    '  --sw-active-fg: #ffffff; --sw-active-shadow: 0 1px 3px rgba(0,0,0,0.28);',
    '}',
  ].join('\n');

  var SHELL_CSS = [
    '* { box-sizing:border-box; }',
    ':host { font-family:"Google Sans Flex","Google Sans",system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif; font-size:13px; line-height:1.45; color:var(--fg); -webkit-font-smoothing:antialiased; }',
    '::selection { background:var(--primary-soft); color:var(--fg); }',
    /* 主题变量：与 Antigravity 原生容器 --shell-canvas / --sidebar / --background / --card / --border 无缝统一 */
    ':host([data-theme="kuromi"][data-scheme="light"]) {',
    '  --bg: linear-gradient(180deg, #f6f1fc 0%, #faf8fe 100%); --sidebar-bg: #f3ecfb;',
    '  --panel: rgba(255,255,255,0.88); --panel-solid: #fcfaff; --subtle: rgba(111,82,190,0.06); --hover: rgba(111,82,190,0.08); --selected: rgba(111,82,190,0.12);',
    '  --border: rgba(98,70,168,0.13); --border-strong: rgba(98,70,168,0.28);',
    '  --fg: #261c3a; --muted: #6b5c86; --placeholder: #9689ae;',
    '  --primary: #6f52be; --primary-fg: #ffffff; --primary-soft: rgba(111,82,190,0.12); --primary-border: rgba(111,82,190,0.32);',
    '  --success: #15803d; --warning: #b45309; --error: #be123c;',
    '  --radius: 12px; --radius-sm: 8px; --card-shadow: none;',
    '  --bar-in: #3b82f6; --bar-cache: #7c4ddb; --bar-out: #10b981;',
    '}',
    ':host([data-theme="kuromi"][data-scheme="dark"]) {',
    '  --bg: #171420; --sidebar-bg: #14111c;',
    '  --panel: #1f1b2b; --panel-solid: #211d2e; --subtle: rgba(169,142,240,0.07); --hover: rgba(169,142,240,0.10); --selected: rgba(169,142,240,0.16);',
    '  --border: rgba(179,136,255,0.12); --border-strong: rgba(179,136,255,0.26);',
    '  --fg: #f2edff; --muted: #a69bc2; --placeholder: #786d94;',
    '  --primary: #a98ef0; --primary-fg: #171420; --primary-soft: rgba(169,142,240,0.15); --primary-border: rgba(179,136,255,0.32);',
    '  --success: #4ade80; --warning: #fbbf24; --error: #fb7185;',
    '  --radius: 12px; --radius-sm: 8px; --card-shadow: none;',
    '  --bar-in: #60a5fa; --bar-cache: #a98ef0; --bar-out: #34d399;',
    '}',
    ':host([data-theme="claude"][data-scheme="light"]) {',
    '  --bg: #f1ebe0; --sidebar-bg: #ebe3d5;',
    '  --panel: #f7f2e8; --panel-solid: #f7f2e8; --subtle: #e5dccb; --hover: rgba(54,38,22,0.055); --selected: rgba(184,80,43,0.11);',
    '  --border: rgba(54,38,22,0.11); --border-strong: rgba(54,38,22,0.24);',
    '  --fg: #201a14; --muted: #685c4e; --placeholder: #8f8273;',
    '  --primary: #b8502b; --primary-fg: #fffaf5; --primary-soft: rgba(184,80,43,0.11); --primary-border: rgba(184,80,43,0.30);',
    '  --success: #166534; --warning: #b45309; --error: #b91c1c;',
    '  --radius: 8px; --radius-sm: 6px; --card-shadow: none;',
    '  --bar-in: #2563eb; --bar-cache: #b8502b; --bar-out: #059669;',
    '}',
    ':host([data-theme="claude"][data-scheme="dark"]) {',
    '  --bg: #141413; --sidebar-bg: #10100f;',
    '  --panel: #1b1a18; --panel-solid: #1b1a18; --subtle: #22201d; --hover: rgba(245,240,230,0.055); --selected: rgba(245,240,230,0.09);',
    '  --border: rgba(245,240,230,0.085); --border-strong: rgba(245,240,230,0.18);',
    '  --fg: #f2efe9; --muted: #a39e93; --placeholder: #787369;',
    '  --primary: #c25934; --primary-fg: #fdf9f2; --primary-soft: rgba(194,89,52,0.15); --primary-border: rgba(217,119,87,0.34);',
    '  --success: #4ade80; --warning: #fbbf24; --error: #f87171;',
    '  --radius: 8px; --radius-sm: 6px; --card-shadow: none;',
    '  --bar-in: #60a5fa; --bar-cache: #d97757; --bar-out: #34d399;',
    '}',
    ':host([data-theme="native"][data-scheme="light"]) {',
    '  --bg: #f6f6f7; --sidebar-bg: #f0f0f3;',
    '  --panel: #ffffff; --panel-solid: #ffffff; --subtle: #ececf0; --hover: rgba(0,0,0,0.045); --selected: rgba(47,113,227,0.10);',
    '  --border: rgba(0,0,0,0.09); --border-strong: rgba(0,0,0,0.20);',
    '  --fg: #18181b; --muted: #64646c; --placeholder: #909099;',
    '  --primary: #2f71e3; --primary-fg: #ffffff; --primary-soft: rgba(47,113,227,0.11); --primary-border: rgba(47,113,227,0.30);',
    '  --success: #15803d; --warning: #b45309; --error: #be123c;',
    '  --radius: 10px; --radius-sm: 7px; --card-shadow: none;',
    '  --bar-in: #3b82f6; --bar-cache: #6366f1; --bar-out: #10b981;',
    '}',
    ':host([data-theme="native"][data-scheme="dark"]) {',
    '  --bg: #050507; --sidebar-bg: #121216;',
    '  --panel: #17171c; --panel-solid: #17171c; --subtle: rgba(255,255,255,0.068); --hover: rgba(255,255,255,0.06); --selected: rgba(255,255,255,0.11);',
    '  --border: rgba(255,255,255,0.095); --border-strong: rgba(255,255,255,0.20);',
    '  --fg: #f4f4f5; --muted: #a8a9b2; --placeholder: #71717a;',
    '  --primary: #2f71e3; --primary-fg: #ffffff; --primary-soft: rgba(47,113,227,0.18); --primary-border: rgba(47,113,227,0.38);',
    '  --success: #4ade80; --warning: #fbbf24; --error: #fb7185;',
    '  --radius: 10px; --radius-sm: 7px; --card-shadow: none;',
    '  --bar-in: #60a5fa; --bar-cache: #818cf8; --bar-out: #34d399;',
    '}',

    /* 主容器（挂载后常驻，按 class 丝滑过渡全景 ↔ 分栏宽度与进出场） */
    '@keyframes kwbEnter { from { opacity:0; transform:translateY(6px) scale(0.996); } to { opacity:1; transform:translateY(0) scale(1); } }',
    '@keyframes kwbEnterSplit { from { opacity:0; transform:translateX(-12px); } to { opacity:1; transform:translateX(0); } }',
    '.kwb-root {',
    '  position:fixed; left:0; bottom:0; top:var(--tb-h, 46px); width:100vw;',
    '  background:var(--bg); color:var(--fg); display:flex; flex-direction:column;',
    '  pointer-events:auto; overflow:hidden; border-top:1px solid var(--border);',
    '  will-change:width, opacity, transform;',
    '  transition:width 230ms cubic-bezier(0.22, 1, 0.36, 1), background 180ms ease, opacity 155ms ease, transform 165ms cubic-bezier(0.4, 0, 1, 1);',
    '}',
    '.kwb-root.is-entering { animation:kwbEnter 190ms cubic-bezier(0.22, 1, 0.36, 1) both; }',
    '.kwb-root.is-entering.is-split { animation:kwbEnterSplit 190ms cubic-bezier(0.22, 1, 0.36, 1) both; }',
    '.kwb-root.is-leaving { opacity:0; transform:translateY(5px) scale(0.996); pointer-events:none; }',
    '.kwb-root.is-leaving.is-leaving-split { transform:translateX(-12px); }',
    '.kwb-root.is-resizing { transition:none !important; }',
    '.kwb-root.is-split {',
    '  width:var(--split-w, 396px); background:var(--sidebar-bg); border-top:0;',
    '  border-right:1px solid var(--border);',
    '}',
    '.kwb-resizer {',
    '  position:absolute; top:0; right:-3px; width:7px; height:100%; cursor:col-resize; z-index:20;',
    '}',
    '.kwb-resizer:hover::after, .kwb-root.is-resizing .kwb-resizer::after {',
    '  content:""; position:absolute; top:0; bottom:0; left:3px; width:2px; background:var(--primary); opacity:0.65;',
    '}',

    /* 顶栏（全景单行精简；分栏高度对齐原生侧栏） */
    '.kwb-topbar {',
    '  flex-shrink:0; display:flex; align-items:center; justify-content:space-between; gap:10px;',
    '  height:44px; padding:0 20px; border-bottom:1px solid var(--border); background:var(--sidebar-bg);',
    '}',
    '.kwb-split-hd {',
    '  flex-shrink:0; display:flex; align-items:center; justify-content:space-between; gap:6px;',
    '  height:38px; padding:0 10px 0 12px; border-bottom:1px solid var(--border);',
    '}',
    '.kwb-split-status {',
    '  flex-shrink:0; display:flex; align-items:center; justify-content:space-between; gap:6px;',
    '  padding:6px 10px 6px 12px; border-bottom:1px solid var(--border); font-size:11.5px; color:var(--muted);',
    '}',
    '.kwb-split-stat-txt { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
    '.kwb-split-status .kwb-seg { flex-shrink:0; }',
    '.kwb-row { display:flex; align-items:center; gap:6px; min-width:0; }',
    '.kwb-row-wrap { display:flex; align-items:center; gap:6px; min-width:0; flex-wrap:wrap; }',

    /* 滚动区 */
    '.kwb-scroll { flex:1; min-height:0; overflow-y:auto; padding:20px 24px 32px; }',
    '.kwb-scroll::-webkit-scrollbar { width:6px; height:6px; }',
    '.kwb-scroll::-webkit-scrollbar-track { background:transparent; }',
    '.kwb-scroll::-webkit-scrollbar-thumb { background:var(--border); border-radius:999px; }',
    '.kwb-scroll::-webkit-scrollbar-thumb:hover { background:var(--border-strong); }',
    '.kwb-inner { max-width:1280px; margin:0 auto; display:flex; flex-direction:column; gap:24px; }',
    '.kwb-root.is-split .kwb-scroll { padding:10px 10px 18px; }',
    '.kwb-root.is-split .kwb-inner { max-width:none; gap:10px; }',
    '.kwb-split-foot {',
    '  flex-shrink:0; display:flex; align-items:center; justify-content:space-between; gap:8px;',
    '  padding:7px 10px; border-top:1px solid var(--border); background:var(--sidebar-bg);',
    '}',

    /* 排版 */
    '.kwb-title { font-size:13.5px; font-weight:600; letter-spacing:-0.01em; margin:0; color:var(--fg); }',
    '.kwb-sec-hdr { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:10px; }',
    '.kwb-muted { color:var(--muted); font-size:12px; }',
    '.kwb-tabnum { font-variant-numeric:tabular-nums; }',
    '.kwb-mono { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; }',
    '.kwb-sep-dot { color:var(--border-strong); font-size:10px; user-select:none; }',

    /* 原生幽灵按钮与分段控件 */
    '.kwb-btn {',
    '  appearance:none; border:1px solid transparent; background:transparent; color:var(--muted);',
    '  border-radius:var(--radius-sm); height:26px; padding:0 8px; font-size:12px; font-weight:500;',
    '  display:inline-flex; align-items:center; gap:5px; cursor:pointer;',
    '  transition:background 130ms ease, color 130ms ease, border-color 130ms ease; white-space:nowrap;',
    '}',
    '.kwb-btn:hover { background:var(--hover); color:var(--fg); }',
    '.kwb-btn:disabled, .kwb-btn.is-disabled { opacity:0.44; cursor:not-allowed; background:transparent !important; color:var(--muted) !important; border-color:transparent !important; }',
    '.kwb-btn:focus-visible { outline:1.5px solid var(--primary); outline-offset:1px; }',
    '.kwb-btn.is-surface { border-color:var(--border); background:var(--panel); color:var(--fg); }',
    '.kwb-btn.is-surface:hover { background:var(--hover); border-color:var(--border-strong); }',
    '.kwb-btn.is-primary { background:var(--primary); color:var(--primary-fg); border-color:transparent; font-weight:500; }',
    '.kwb-btn.is-primary:hover { filter:brightness(1.06); color:var(--primary-fg); }',
    '.kwb-btn.is-active { background:var(--selected); border-color:var(--border); color:var(--fg); font-weight:600; }',
    '.kwb-btn.is-icon { width:26px; height:26px; padding:0; justify-content:center; }',
    '.kwb-btn.is-sm { height:23px; padding:0 8px; font-size:11.5px; }',
    '.kwb-btn.is-danger { background:var(--error); border-color:var(--error); color:#ffffff; font-weight:500; }',
    '.kwb-btn.is-danger:hover { filter:brightness(1.06); color:#ffffff; }',
    '.kwb-btn.is-danger-ghost { color:var(--error); border-color:transparent; }',
    '.kwb-btn.is-danger-ghost:hover { background:color-mix(in srgb,var(--error) 12%, transparent); color:var(--error); }',

    '.kwb-seg {',
    '  display:inline-flex; align-items:center; padding:2px; gap:1px; border-radius:var(--radius-sm);',
    '  background:var(--subtle); border:1px solid var(--border);',
    '}',
    '.kwb-seg button {',
    '  appearance:none; border:0; background:transparent; color:var(--muted); height:20px; padding:0 8px;',
    '  border-radius:calc(var(--radius-sm) - 2px); font-size:11.5px; font-weight:500; cursor:pointer;',
    '  white-space:nowrap; transition:background 130ms ease, color 130ms ease;',
    '}',
    '.kwb-seg button:hover { color:var(--fg); }',
    '.kwb-seg button[data-active="true"] { background:var(--panel-solid); color:var(--fg); font-weight:600; }',
    '.kwb-root.is-split .kwb-seg button { padding:0 6px; font-size:11px; height:19px; }',

    /* 分栏搜索与筛选（独立边界控制区） */
    '.kwb-search-wrap { position:relative; display:flex; align-items:center; width:100%; }',
    '.kwb-search-ic { position:absolute; left:9px; color:var(--placeholder); pointer-events:none; display:inline-flex; }',
    '.kwb-input {',
    '  background:var(--subtle); border:1px solid var(--border); border-radius:var(--radius-sm);',
    '  color:var(--fg); height:28px; padding:0 10px 0 28px; font-size:12px; outline:none; width:210px;',
    '  transition:border-color 130ms ease, background 130ms ease;',
    '}',
    '.kwb-root.is-split .kwb-input { width:100%; height:30px; background:var(--panel); }',
    '.kwb-input:focus { border-color:var(--border-strong); background:var(--panel); }',
    '.kwb-input::placeholder { color:var(--placeholder); }',
    '.kwb-filter-bar { display:flex; align-items:center; gap:3px; overflow-x:auto; scrollbar-width:none; }',
    '.kwb-filter-bar::-webkit-scrollbar { display:none; }',
    '.kwb-split-controls {',
    '  display:flex; flex-direction:column; gap:7px; padding-bottom:10px; border-bottom:1px solid var(--border);',
    '}',

    /* 项目卡片（全景） */
    '.kwb-grid-proj { display:grid; grid-template-columns:repeat(auto-fill, minmax(276px, 1fr)); gap:10px; }',
    '.kwb-pcard {',
    '  background:var(--panel); border:1px solid var(--border); border-radius:var(--radius);',
    '  padding:12px 14px; display:flex; flex-direction:column; gap:10px;',
    '  cursor:pointer; transition:border-color 140ms ease, background 140ms ease;',
    '}',
    '.kwb-pcard:hover { border-color:var(--border-strong); }',
    '.kwb-pcard[data-selected="true"] { border-color:var(--primary-border); background:var(--selected); }',
    '.kwb-pcard-top { display:flex; align-items:flex-start; justify-content:space-between; gap:8px; }',
    '.kwb-pname { font-size:13.5px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
    '.kwb-ppath { font-size:11.5px; color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; margin-top:2px; }',
    '.kwb-pcard-acts { display:flex; align-items:center; gap:2px; opacity:0; transition:opacity 130ms ease; }',
    '.kwb-pcard:hover .kwb-pcard-acts, .kwb-pcard[data-selected="true"] .kwb-pcard-acts, .kwb-pcard:focus-within .kwb-pcard-acts { opacity:1; }',
    '.kwb-usage-row { display:flex; align-items:baseline; justify-content:space-between; gap:8px; font-variant-numeric:tabular-nums; }',
    '.kwb-cost { font-size:13px; font-weight:600; color:var(--fg); }',
    '.kwb-bar { width:100%; height:3px; border-radius:999px; overflow:hidden; display:flex; background:var(--subtle); }',
    '.kwb-pcard-foot {',
    '  padding-top:9px; border-top:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; gap:8px;',
    '}',

    /* 分栏项目条（边界清晰的标签行） */
    '.kwb-split-proj-row { display:flex; align-items:center; gap:4px; overflow-x:auto; scrollbar-width:none; padding:1px 0; }',
    '.kwb-split-proj-row::-webkit-scrollbar { display:none; }',
    '.kwb-proj-pill {',
    '  appearance:none; border:1px solid var(--border); background:var(--panel); color:var(--muted);',
    '  border-radius:var(--radius-sm); height:25px; padding:0 8px; font-size:11.5px; font-weight:500;',
    '  display:inline-flex; align-items:center; gap:5px; cursor:pointer; white-space:nowrap; flex-shrink:0;',
    '  transition:background 120ms ease, color 120ms ease, border-color 120ms ease;',
    '}',
    '.kwb-proj-pill:hover { background:var(--hover); color:var(--fg); border-color:var(--border-strong); }',
    '.kwb-proj-pill[data-active="true"] { background:var(--selected); border-color:var(--border-strong); color:var(--fg); font-weight:600; }',
    '.kwb-split-pbar {',
    '  background:var(--panel); border:1px solid var(--border); border-radius:var(--radius-sm);',
    '  padding:9px 10px; display:flex; flex-direction:column; gap:7px;',
    '}',

    /* 状态点与开关 */
    '.kwb-dot { width:7px; height:7px; border-radius:999px; flex-shrink:0; display:inline-block; }',
    '.kwb-dot-sm { width:6px; height:6px; border-radius:999px; flex-shrink:0; display:inline-block; }',
    '@keyframes kwbPulse { 0%,100%{opacity:1;transform:scale(1);} 50%{opacity:0.4;transform:scale(0.82);} }',
    '.is-pulse { animation:kwbPulse 1.8s ease-in-out infinite; }',
    '.kwb-toggle-btn {',
    '  appearance:none; border:0; background:transparent; padding:0; display:inline-flex; align-items:center; gap:6px;',
    '  cursor:pointer; color:var(--fg); font-size:11.5px; font-weight:500;',
    '}',
    '.kwb-track { width:26px; height:15px; border-radius:999px; background:var(--border-strong); position:relative; transition:background 150ms ease; flex-shrink:0; }',
    '.kwb-track[data-on="true"] { background:var(--primary); }',
    '.kwb-thumb { width:11px; height:11px; border-radius:999px; background:#fff; position:absolute; top:2px; left:2px; transition:transform 150ms ease; box-shadow:0 1px 2px rgba(0,0,0,0.22); }',
    '.kwb-track[data-on="true"] .kwb-thumb { transform:translateX(11px); }',
    '.kwb-chip {',
    '  display:inline-flex; align-items:center; gap:4px; padding:1px 6px; border-radius:5px;',
    '  font-size:11px; font-weight:500; white-space:nowrap; flex-shrink:0;',
    '}',
    '.kwb-armor-tag {',
    '  appearance:none; border:1px solid var(--border); background:transparent; padding:0 5px; height:18px; border-radius:4px;',
    '  font-size:10.5px; font-weight:500; cursor:pointer; color:var(--muted);',
    '  display:inline-flex; align-items:center; gap:4px; transition:background 120ms ease, color 120ms ease, border-color 120ms ease;',
    '}',
    '.kwb-armor-tag:hover { background:var(--hover); color:var(--fg); border-color:var(--border-strong); }',
    '.kwb-armor-tag[data-on="true"] { color:var(--primary); background:var(--primary-soft); border-color:var(--primary-border); }',
    '.kwb-armor-group { display:inline-flex; align-items:center; gap:3px; flex-shrink:0; }',
    '.kwb-armor-cfg {',
    '  appearance:none; border:1px solid var(--border); background:transparent; padding:0 5px; height:18px; border-radius:4px;',
    '  font-size:10px; font-weight:500; cursor:pointer; color:var(--muted);',
    '  display:inline-flex; align-items:center; gap:3px; transition:background 120ms ease, color 120ms ease, border-color 120ms ease;',
    '}',
    '.kwb-armor-cfg:hover { background:var(--hover); color:var(--fg); border-color:var(--border-strong); }',
    '.kwb-armor-cfg[data-custom="true"] { color:var(--fg); border-color:var(--border-strong); background:var(--subtle); }',

    /* 详情条（全景选中单项目时） */
    '.kwb-detail-strip {',
    '  background:var(--panel); border:1px solid var(--border); border-radius:var(--radius);',
    '  padding:11px 14px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;',
    '}',

    /* 对话列表：边界感清晰的分组容器与单条细线分隔 */
    '.kwb-list {',
    '  background:var(--panel); border:1px solid var(--border); border-radius:var(--radius); overflow:hidden;',
    '}',
    '.kwb-split-groups { display:flex; flex-direction:column; gap:10px; }',
    '.kwb-group {',
    '  background:var(--panel); border:1px solid var(--border); border-radius:var(--radius-sm); overflow:hidden;',
    '}',
    '.kwb-group-hd {',
    '  display:flex; align-items:center; justify-content:space-between; gap:8px;',
    '  padding:6px 10px; border-bottom:1px solid var(--border); background:var(--subtle);',
    '  font-size:11.5px; font-weight:600; color:var(--muted); cursor:pointer;',
    '  transition:color 120ms ease, background 120ms ease;',
    '}',
    '.kwb-group-hd:hover { color:var(--fg); }',
    '.kwb-root.is-split .kwb-list {',
    '  background:var(--panel); border:1px solid var(--border); border-radius:var(--radius-sm); overflow:hidden;',
    '  display:flex; flex-direction:column; gap:0;',
    '}',
    '.kwb-crow {',
    '  position:relative; padding:9px 14px; display:flex; align-items:center; justify-content:space-between; gap:12px;',
    '  cursor:pointer; border-bottom:1px solid var(--border); transition:background 130ms ease;',
    '}',
    '.kwb-crow:last-child { border-bottom:0; }',
    '.kwb-crow:hover { background:var(--hover); }',
    '.kwb-crow[data-selected="true"] {',
    '  background:var(--selected);',
    '  box-shadow:inset 0 0 0 1px var(--primary-border);',
    '}',
    '.kwb-root.is-split .kwb-crow {',
    '  padding:8px 10px; gap:8px;',
    '}',
    '.kwb-ctitle { font-size:12.5px; font-weight:500; color:var(--fg); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
    '.kwb-crow[data-selected="true"] .kwb-ctitle { font-weight:600; }',
    '.kwb-cmeta { display:flex; align-items:center; gap:6px; font-size:11px; color:var(--muted); min-width:0; }',
    '.kwb-cright { display:flex; align-items:center; gap:6px; flex-shrink:0; position:relative; }',
    '.kwb-root.is-split .kwb-crow .kwb-del-btn {',
    '  position:absolute; right:0; top:50%; transform:translateY(-50%); width:22px; height:22px;',
    '  background:var(--panel); box-shadow:-8px 0 10px var(--panel); pointer-events:none;',
    '}',
    '.kwb-root.is-split .kwb-crow:hover .kwb-del-btn {',
    '  background:color-mix(in srgb,var(--panel) 88%, var(--fg) 12%);',
    '  box-shadow:-8px 0 10px color-mix(in srgb,var(--panel) 88%, var(--fg) 12%);',
    '  pointer-events:auto;',
    '}',
    '.kwb-root.is-split .kwb-crow[data-selected="true"] .kwb-del-btn {',
    '  background:var(--selected); box-shadow:-8px 0 10px var(--selected);',
    '}',
    '.kwb-root.is-split .kwb-crow:focus-within .kwb-del-btn { pointer-events:auto; }',
    '.kwb-root.is-split .kwb-crow:hover .kwb-ctime { opacity:0; }',

    /* 悬停显露删除/次要动作（平时静默隐藏，完全原生感） */
    '.kwb-del-btn {',
    '  width:24px; height:24px; padding:0; border-radius:var(--radius-sm); border:0;',
    '  background:transparent; color:var(--muted); display:inline-flex; align-items:center; justify-content:center;',
    '  cursor:pointer; flex-shrink:0; opacity:0; transition:opacity 120ms ease, color 120ms ease, background 120ms ease;',
    '}',
    '.kwb-pcard:hover .kwb-del-btn, .kwb-pcard[data-selected="true"] .kwb-del-btn,',
    '.kwb-crow:hover .kwb-del-btn, .kwb-crow:focus-within .kwb-del-btn,',
    '.kwb-bcard:hover .kwb-del-btn, .kwb-split-pbar .kwb-del-btn { opacity:0.78; }',
    '.kwb-del-btn:hover { opacity:1 !important; color:var(--error); background:color-mix(in srgb,var(--error) 12%, transparent); }',

    /* 看板视图 */
    '.kwb-board { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:10px; align-items:start; }',
    '@media (max-width: 960px) { .kwb-board { grid-template-columns:1fr; } }',
    '.kwb-bcol { background:var(--sidebar-bg); border:1px solid var(--border); border-radius:var(--radius); padding:10px; display:flex; flex-direction:column; gap:8px; }',
    '.kwb-bcard { background:var(--panel); border:1px solid var(--border); border-radius:var(--radius-sm); padding:10px 11px; cursor:pointer; display:flex; flex-direction:column; gap:7px; transition:border-color 120ms ease; }',
    '.kwb-bcard:hover { border-color:var(--border-strong); }',

    /* 弹窗 */
    '.kwb-modal-bg {',
    '  position:fixed; inset:0; z-index:40; background:rgba(8,8,12,0.52); backdrop-filter:blur(5px);',
    '  display:flex; align-items:center; justify-content:center; padding:16px; pointer-events:auto;',
    '}',
    '.kwb-modal {',
    '  width:100%; max-width:460px; background:var(--panel-solid); border:1px solid var(--border-strong);',
    '  border-radius:var(--radius); box-shadow:0 20px 50px -16px rgba(0,0,0,0.48); overflow:hidden;',
    '}',
    '.kwb-modal-hd { padding:13px 16px; border-bottom:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; }',
    '.kwb-modal-bd { padding:15px 16px; display:flex; flex-direction:column; gap:13px; font-size:12.5px; }',
    '.kwb-modal-ft { padding:11px 16px; border-top:1px solid var(--border); background:var(--subtle); display:flex; justify-content:flex-end; gap:8px; }',
    '.kwb-field { display:flex; flex-direction:column; gap:5px; }',
    '.kwb-check { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; cursor:pointer; }',
    '.kwb-select { width:100%; padding:7px 10px; border-radius:var(--radius-sm); background:var(--subtle); border:1px solid var(--border); color:var(--fg); font-size:12px; }',
    '.kwb-layers { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:8px; }',
    '.kwb-layer { padding:8px 10px; border-radius:var(--radius-sm); background:var(--subtle); border:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; gap:8px; }',
    '.kwb-toast {',
    '  position:fixed; bottom:18px; left:50%; transform:translateX(-50%); z-index:60;',
    '  padding:7px 13px; border-radius:var(--radius-sm); background:var(--panel-solid);',
    '  border:1px solid var(--border-strong); box-shadow:0 10px 28px -10px rgba(0,0,0,0.38);',
    '  font-size:12px; color:var(--fg); pointer-events:none; display:flex; align-items:center; gap:7px;',
    '}',
    '.kwb-empty { padding:30px 16px; text-align:center; color:var(--muted); font-size:12px; }',
    '.kwb-warn-box {',
    '  padding:10px 12px; border-radius:var(--radius-sm);',
    '  border:1px solid color-mix(in srgb,var(--error) 34%, transparent);',
    '  background:color-mix(in srgb,var(--error) 9%, transparent);',
    '  color:var(--fg); font-size:12px; line-height:1.5;',
    '}',
    '.kwb-note-box {',
    '  padding:9px 11px; border-radius:var(--radius-sm);',
    '  border:1px solid var(--border); background:var(--subtle);',
    '  color:var(--muted); font-size:11.5px; line-height:1.45;',
    '}',
  ].join('\n');

  var topbarStyleEl = document.createElement('style');
  topbarStyleEl.textContent = TOPBAR_CSS;
  var topbarContainer = document.createElement('div');
  topbarShadow.appendChild(topbarStyleEl);
  topbarShadow.appendChild(topbarContainer);

  var shellStyleEl = document.createElement('style');
  shellStyleEl.textContent = SHELL_CSS;
  var shellContainer = document.createElement('div');
  var toastContainer = document.createElement('div');
  shellShadow.appendChild(shellStyleEl);
  shellShadow.appendChild(shellContainer);
  shellShadow.appendChild(toastContainer);

  function syncThemeAttrs() {
    var ctx = detectThemeContext();
    topbarHost.setAttribute('data-theme', ctx.theme);
    topbarHost.setAttribute('data-scheme', ctx.scheme);
    shellHost.setAttribute('data-theme', ctx.theme);
    shellHost.setAttribute('data-scheme', ctx.scheme);
  }

  function renderToast() {
    if (!state.toastText) {
      toastContainer.innerHTML = '';
      return;
    }
    toastContainer.innerHTML =
      '<div class="kwb-toast"><span class="kwb-dot-sm" style="background:var(--primary)"></span><span>' +
      esc(state.toastText) +
      '</span></div>';
  }

  function syncSwitchThumb(immediate) {
    var sw = topbarContainer.querySelector('.kwb-switch');
    if (!sw) return;
    var activeBtn = sw.querySelector(state.open ? '[data-act="mode-wb"]' : '[data-act="mode-chat"]');
    if (!activeBtn) return;
    var x = activeBtn.offsetLeft;
    var w = activeBtn.offsetWidth;
    if (w <= 0) return;
    if (immediate) sw.setAttribute('data-ready', '0');
    sw.style.setProperty('--sw-x', x + 'px');
    sw.style.setProperty('--sw-w', w + 'px');
    if (immediate || sw.getAttribute('data-ready') !== '1') {
      requestAnimationFrame(function () {
        if (!isDestroyed && sw.isConnected) sw.setAttribute('data-ready', '1');
      });
    }
  }

  function renderTopbarSwitch(runningCount) {
    var existing = topbarContainer.querySelector('.kwb-switch');
    var mode = state.open ? 'workbench' : 'chat';
    var switchAria = tr('对话与工作台模式切换', 'Switch between Chat and Workbench');
    var chatTitle = tr('返回原生对话模式 (Alt+W)', 'Return to native Chat (Alt+W)');
    var chatLabel = tr('对话', 'Chat');
    var wbTitle = tr('切换项目与对话工作台 (Alt+W)', 'Open Project & Conversation Workbench (Alt+W)');
    var wbLabel = tr('工作台', 'Workbench');
    var runTip = tr(runningCount + ' 个运行中任务', runningCount + ' running task' + (runningCount === 1 ? '' : 's'));
    if (!existing) {
      topbarContainer.innerHTML =
        '<div class="kwb-switch" role="tablist" aria-label="' + esc(switchAria) + '" data-mode="' + mode + '" data-ready="0">' +
        '  <span class="kwb-sw-thumb" aria-hidden="true"></span>' +
        '  <button type="button" class="kwb-sw-btn" role="tab" aria-selected="' + String(!state.open) + '" data-act="mode-chat" data-active="' + String(!state.open) + '" title="' + esc(chatTitle) + '">' +
        '    <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' +
        '    <span data-role="chat-label">' + esc(chatLabel) + '</span>' +
        '  </button>' +
        '  <button type="button" class="kwb-sw-btn" role="tab" aria-selected="' + String(state.open) + '" data-act="mode-wb" data-active="' + String(state.open) + '" title="' + esc(wbTitle) + '">' +
        '    <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/></svg>' +
        '    <span data-role="wb-label">' + esc(wbLabel) + '</span>' +
        '    <span class="kwb-sw-dot" data-role="run-dot" style="display:' + (runningCount > 0 ? 'inline-block' : 'none') + '" title="' + esc(runTip) + '"></span>' +
        '  </button>' +
        '</div>';
      var swEl = topbarContainer.querySelector('.kwb-switch');
      if (typeof ResizeObserver === 'function' && swEl) {
        if (switchResizeObserver) {
          try { switchResizeObserver.disconnect(); } catch (_) {}
        }
        switchResizeObserver = new ResizeObserver(function () {
          syncSwitchThumb(false);
        });
        switchResizeObserver.observe(swEl);
      }
      requestAnimationFrame(function () { syncSwitchThumb(true); });
      return;
    }
    existing.setAttribute('data-mode', mode);
    existing.setAttribute('aria-label', switchAria);
    var chatBtn = existing.querySelector('[data-act="mode-chat"]');
    var wbBtn = existing.querySelector('[data-act="mode-wb"]');
    var chatLblEl = existing.querySelector('[data-role="chat-label"]');
    var wbLblEl = existing.querySelector('[data-role="wb-label"]');
    var dot = existing.querySelector('[data-role="run-dot"]');
    if (chatBtn) {
      chatBtn.setAttribute('data-active', String(!state.open));
      chatBtn.setAttribute('aria-selected', String(!state.open));
      chatBtn.title = chatTitle;
    }
    if (wbBtn) {
      wbBtn.setAttribute('data-active', String(state.open));
      wbBtn.setAttribute('aria-selected', String(state.open));
      wbBtn.title = wbTitle;
    }
    if (chatLblEl && chatLblEl.textContent !== chatLabel) chatLblEl.textContent = chatLabel;
    if (wbLblEl && wbLblEl.textContent !== wbLabel) wbLblEl.textContent = wbLabel;
    if (dot) {
      dot.style.display = runningCount > 0 ? 'inline-block' : 'none';
      dot.title = runTip;
    }
    syncSwitchThumb(false);
  }

  var SEARCH_ICON_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>' +
    '</svg>';
  var REFRESH_ICON_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>' +
    '</svg>';
  var EXPAND_ICON_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>' +
    '</svg>';
  var PLUS_ICON_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>' +
    '</svg>';
  var SHIELD_ICON_SVG =
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>' +
    '</svg>';
  var SLIDERS_ICON_SVG =
    '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
    '<line x1="4" y1="6" x2="20" y2="6"/><circle cx="9" cy="6" r="2.5" fill="currentColor"/>' +
    '<line x1="4" y1="18" x2="20" y2="18"/><circle cx="15" cy="18" r="2.5" fill="currentColor"/>' +
    '</svg>';
  var FORK_ICON_SVG =
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/>' +
    '<path d="M6 8.5v1a4 4 0 0 0 4 4h4a4 4 0 0 0 4-4v-1"/><path d="M12 13.5v2"/>' +
    '</svg>';

  function forkBadgeHtml(c) {
    if (!c || !c.forkParentId) return '';
    var tip = c.forkParentTitle
      ? tr('分叉自：' + c.forkParentTitle, 'Forked from: ' + c.forkParentTitle)
      : tr('分叉对话', 'Forked conversation');
    return (
      '<span style="display:inline-flex;align-items:center;color:var(--muted);flex-shrink:0;opacity:0.82" title="' +
      esc(tip) +
      '">' +
      FORK_ICON_SVG +
      '</span>'
    );
  }

  function statusDotHtml(st, showLabel) {
    if (st === 'running') {
      var runLbl = tr('运行中', 'Running');
      return showLabel
        ? '<span class="kwb-chip" style="background:color-mix(in srgb,var(--success) 13%, transparent);color:var(--success);"><span class="kwb-dot-sm is-pulse" style="background:var(--success)"></span><span>' + runLbl + '</span></span>'
        : '<span class="kwb-dot-sm is-pulse" style="background:var(--success)" title="' + runLbl + '"></span>';
    }
    if (st === 'waiting') {
      var waitLbl = tr('待确认', 'Waiting');
      return showLabel
        ? '<span class="kwb-chip" style="background:color-mix(in srgb,var(--warning) 14%, transparent);color:var(--warning);"><span class="kwb-dot-sm" style="background:var(--warning)"></span><span>' + waitLbl + '</span></span>'
        : '<span class="kwb-dot-sm" style="background:var(--warning)" title="' + waitLbl + '"></span>';
    }
    if (st === 'error') {
      var errLbl = tr('异常', 'Error');
      return showLabel
        ? '<span class="kwb-chip" style="background:color-mix(in srgb,var(--error) 14%, transparent);color:var(--error);"><span class="kwb-dot-sm" style="background:var(--error)"></span><span>' + errLbl + '</span></span>'
        : '<span class="kwb-dot-sm" style="background:var(--error)" title="' + errLbl + '"></span>';
    }
    return '';
  }

  function usageBarHtml(u) {
    if (!u || !u.totalTokens) {
      return '<div class="kwb-bar"><div style="width:100%;background:var(--subtle)"></div></div>';
    }
    var tot = Math.max(1, u.inputTokens + u.cacheReadTokens + u.outputTokens);
    var pIn = ((u.inputTokens / tot) * 100).toFixed(1);
    var pCache = ((u.cacheReadTokens / tot) * 100).toFixed(1);
    var pOut = Math.max(2, 100 - Number(pIn) - Number(pCache)).toFixed(1);
    var tip =
      tr('输入 ', 'In ') +
      fmtTok(u.inputTokens) +
      tr(' · 缓存读 ', ' · Cache ') +
      fmtTok(u.cacheReadTokens) +
      tr(' · 输出 ', ' · Out ') +
      fmtTok(u.outputTokens);
    return (
      '<div class="kwb-bar" title="' + esc(tip) + '">' +
      '<div style="width:' + pIn + '%;background:var(--bar-in)"></div>' +
      '<div style="width:' + pCache + '%;background:var(--bar-cache)"></div>' +
      '<div style="width:' + pOut + '%;background:var(--bar-out)"></div>' +
      '</div>'
    );
  }

  function shortPolicyText(pol) {
    var m = resolvePolicyMode(pol);
    if (m === 'off') {
      return tr('强制直通', 'Direct') + (pol && pol.cleanOnBypass === true ? tr(' · 去头', ' · Clean') : '');
    }
    if (m === 'inherit') {
      var hasFrame = pol && pol.frame && pol.frame !== 'inherit';
      return hasFrame ? (tr('跟随 · ', 'Inherit · ') + pol.frame) : tr('策略配置', 'Policy');
    }
    var f = !pol.frame || pol.frame === 'inherit' ? 'home' : pol.frame;
    return f + (pol.probeGate !== false ? tr(' · 门卫', ' · Gate') : '') + (pol.cleanOnBypass === true ? tr(' · 去头', ' · Clean') : '');
  }

  function shortConvPolicyBadge(c) {
    var sp = c.sessionPolicy || {};
    if (c.armorEnabled) {
      var parts = [];
      if (sp.ovFrame && sp.ovFrame !== 'inherit') parts.push(sp.ovFrame);
      if (sp.ovProbeGate === false) parts.push(tr('无门卫', 'No Gate'));
      return parts.length ? parts.join('·') : '';
    }
    return sp.cleanHistory ? tr('去头', 'Clean') : '';
  }

  function renderConvArmorControlHtml(c, isBoard) {
    var badge = shortConvPolicyBadge(c);
    var hasCustom = Boolean(badge);
    var mainLabel = c.armorEnabled ? tr('折甲楔', 'Wedge') : (isBoard ? tr('原生直通', 'Direct') : tr('直通', 'Direct'));
    if (c.armorSource === 'session') mainLabel += tr('·独设', '·Custom');
    return (
      '<span class="kwb-armor-group">' +
      '  <button type="button" class="kwb-armor-tag" data-act="cycle-conv-armor" data-cid="' + esc(c.cascadeId) + '" data-on="' + String(c.armorEnabled) + '" title="' + esc(tr('点击切换本会话：折甲楔 / 原生直通', 'Click to toggle session: SunderWedge / Direct')) + '">' +
      esc(mainLabel) +
      '  </button>' +
      '  <button type="button" class="kwb-armor-cfg" data-act="edit-conv-policy" data-cid="' + esc(c.cascadeId) + '" data-custom="' + String(hasCustom) + '" title="' + esc(tr('独立配置本会话的折甲楔开关、帧模板、门卫与直通去头', 'Configure session SunderWedge mode, frame, probeGate & header strip')) + '">' +
      SLIDERS_ICON_SVG +
      (badge ? '<span>' + esc(badge) + '</span>' : '') +
      '  </button>' +
      '</span>'
    );
  }

  function renderSessionPolicyModalHtml(merged) {
    if (!state.editingConvId) return '';
    var c = merged.conversations.find(function (x) { return x.cascadeId === state.editingConvId; });
    if (!c) return '';
    var proj = c.projectKey ? merged.projMap.get(c.projectKey) : null;
    var projMode = proj ? resolvePolicyMode(proj.policy) : 'inherit';
    var globalOn = state.backend.sunder && state.backend.sunder.proxy ? state.backend.sunder.proxy.enabled !== false : true;
    var inheritedOn = projMode === 'on' ? true : (projMode === 'off' ? false : globalOn);
    var sp = c.sessionPolicy || {};
    var curMode = sp.enabledOverride === true ? 'on' : (sp.enabledOverride === false ? 'off' : 'inherit');
    var curFrame = sp.ovFrame || 'inherit';
    var curGate = sp.ovProbeGate !== null && sp.ovProbeGate !== undefined ? sp.ovProbeGate : (sp.probeGate !== false);
    var curClean = Boolean(sp.cleanHistory);
    var parentDesc =
      projMode === 'on'
        ? tr('项目默认开启折甲楔', 'Project default: SunderWedge')
        : projMode === 'off'
          ? tr('项目默认原生直通', 'Project default: Direct')
          : tr(
              '跟随全局 · 当前' + (inheritedOn ? '进楔' : '直通'),
              'Follow global · Currently ' + (inheritedOn ? 'Wedge' : 'Direct')
            );

    return (
      '<div class="kwb-modal-bg" data-act="close-conv-policy-modal">' +
      '  <form class="kwb-modal" data-form="conv-policy" data-cid="' + esc(c.cascadeId) + '">' +
      '    <div class="kwb-modal-hd">' +
      '      <div class="kwb-row" style="min-width:0"><span class="kwb-dot" style="background:' + (proj ? proj.accent : 'var(--primary)') + '"></span><strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(c.title) + '</strong><span class="kwb-muted kwb-mono" style="font-size:11px;flex-shrink:0">#' + esc(c.cascadeId.slice(0, 6)) + '</span></div>' +
      '      <button type="button" class="kwb-btn" data-act="close-conv-policy-modal">' + tr('关闭', 'Close') + '</button>' +
      '    </div>' +
      '    <div class="kwb-modal-bd">' +
      '      <div class="kwb-field">' +
      '        <label style="font-weight:600">' + tr('本会话路由模式', 'Session Routing Mode') + (proj ? tr('（所属项目：' + esc(proj.label) + ' · ' + esc(parentDesc) + '）', ' (Project: ' + esc(proj.label) + ' · ' + esc(parentDesc) + ')') : '') + '</label>' +
      '        <select name="convMode" class="kwb-select">' +
      '          <option value="inherit"' + (curMode === 'inherit' ? ' selected' : '') + '>' + tr('跟随上级默认（' + esc(parentDesc) + '）', 'Inherit parent default (' + esc(parentDesc) + ')') + '</option>' +
      '          <option value="on"' + (curMode === 'on' ? ' selected' : '') + '>' + tr('独立开启「折甲楔 · SunderWedge」（进楔）', 'Override On: SunderWedge (Shaped)') + '</option>' +
      '          <option value="off"' + (curMode === 'off' ? ' selected' : '') + '>' + tr('独立使用「原生直通」（退楔）', 'Override Off: Native Direct (Bypass)') + '</option>' +
      '        </select>' +
      '      </div>' +
      '      <div class="kwb-field">' +
      '        <label style="font-weight:600">' + tr('本会话楔入帧模板（进楔时生效）', 'Session Wedge Frame Template (when enabled)') + '</label>' +
      '        <select name="frame" class="kwb-select">' +
      FRAME_OPTIONS.map(function (o) {
        return '<option value="' + o.key + '"' + (curFrame === o.key ? ' selected' : '') + '>' + esc(frameLabel(o)) + '</option>';
      }).join('') +
      '        </select>' +
      '      </div>' +
      '      <label class="kwb-check">' +
      '        <div><div style="font-weight:600">' + tr('首包门卫与反向降噪重试（probeGate）', 'First-Packet Probe Gate & Denoise Retry (probeGate)') + '</div><div class="kwb-muted" style="margin-top:2px">' + tr('本会话进楔时启用双端锚点秒放行门卫与自动降噪重试。', 'Enable fast anchor gate and automatic denoise retry when SunderWedge is active.') + '</div></div>' +
      '        <input type="checkbox" name="probeGate" ' + (curGate ? 'checked' : '') + ' style="accent-color:var(--primary);width:16px;height:16px;margin-top:2px;flex-shrink:0" />' +
      '      </label>' +
      '      <label class="kwb-check">' +
      '        <div><div style="font-weight:600">' + tr('本会话直通/退楔时剥离历史标记头（去头）', 'Strip Legacy Marker Headers on Direct/Bypass') + '</div><div class="kwb-muted" style="margin-top:2px">' + tr('仅对当前单会话生效（与顶栏旧会话去头开关实时互通），不影响其他会话缓存。', 'Applies only to this session without invalidating other session caches.') + '</div></div>' +
      '        <input type="checkbox" name="cleanHistory" ' + (curClean ? 'checked' : '') + ' style="accent-color:var(--primary);width:16px;height:16px;margin-top:2px;flex-shrink:0" />' +
      '      </label>' +
      '    </div>' +
      '    <div class="kwb-modal-ft" style="justify-content:space-between">' +
      '      <button type="button" class="kwb-btn" data-act="reset-conv-policy" data-cid="' + esc(c.cascadeId) + '">' + tr('恢复默认', 'Reset Default') + '</button>' +
      '      <div class="kwb-row" style="gap:8px">' +
      '        <button type="button" class="kwb-btn" data-act="close-conv-policy-modal">' + tr('取消', 'Cancel') + '</button>' +
      '        <button type="submit" class="kwb-btn is-primary">' + tr('保存本会话设置', 'Save Session Policy') + '</button>' +
      '      </div>' +
      '    </div>' +
      '  </form>' +
      '</div>'
    );
  }

  function renderPolicyModalHtml(projMap) {
    if (!state.editingProjectKey) return '';
    var p = projMap.get(state.editingProjectKey);
    if (!p) return '';
    var pol = p.policy || {};
    var curProjMode = resolvePolicyMode(pol);
    return (
      '<div class="kwb-modal-bg" data-act="close-policy-modal">' +
      '  <form class="kwb-modal" data-form="policy" data-pk="' + esc(p.projectKey) + '">' +
      '    <div class="kwb-modal-hd">' +
      '      <div class="kwb-row"><span class="kwb-dot" style="background:' + p.accent + '"></span><strong>' + esc(p.label) + tr(' · 折甲楔默认路由策略', ' · SunderWedge Routing Policy') + '</strong></div>' +
      '      <button type="button" class="kwb-btn" data-act="close-policy-modal">' + tr('关闭', 'Close') + '</button>' +
      '    </div>' +
      '    <div class="kwb-modal-bd">' +
      '      <div class="kwb-field">' +
      '        <label style="font-weight:600">' + tr('此项目默认路由模式（三态继承）', 'Default Project Routing Mode (Tri-State)') + '</label>' +
      '        <select name="projMode" class="kwb-select">' +
      '          <option value="inherit"' + (curProjMode === 'inherit' ? ' selected' : '') + '>' + tr('跟随全局开关 / 按会话独立判断（默认推荐）', 'Follow Global Switch / Per-Session Override (Recommended)') + '</option>' +
      '          <option value="on"' + (curProjMode === 'on' ? ' selected' : '') + '>' + tr('项目默认开启「折甲楔 · SunderWedge」（进楔）', 'Project Default On: SunderWedge (Shaped)') + '</option>' +
      '          <option value="off"' + (curProjMode === 'off' ? ' selected' : '') + '>' + tr('项目默认强制「原生直通」（退楔）', 'Project Default Off: Native Direct (Bypass)') + '</option>' +
      '        </select>' +
      '        <div class="kwb-muted" style="margin-top:4px;font-size:11px">' + tr('选「跟随全局开关」时不会写死项目级开关，全局开启即生效；单个对话随时可在对话行右侧独立覆写。', 'When following global, no project lock is enforced; individual conversations can always override on the right.') + '</div>' +
      '      </div>' +
      '      <div class="kwb-field">' +
      '        <label style="font-weight:600">' + tr('楔入帧模板（SunderWedge Frame）', 'SunderWedge Frame Template') + '</label>' +
      '        <select name="frame" class="kwb-select">' +
      FRAME_OPTIONS.map(function (o) {
        return '<option value="' + o.key + '"' + ((pol.frame || 'inherit') === o.key ? ' selected' : '') + '>' + esc(frameLabel(o)) + '</option>';
      }).join('') +
      '        </select>' +
      '      </div>' +
      '      <label class="kwb-check">' +
      '        <div><div style="font-weight:600">' + tr('首包门卫与反向降噪重试（probeGate）', 'First-Packet Probe Gate & Denoise Retry (probeGate)') + '</div><div class="kwb-muted" style="margin-top:2px">' + tr('仅对可见正文判分，异常拦截时自动降噪重试。', 'Evaluates visible response text only and auto-retries with denoise on abnormal blocks.') + '</div></div>' +
      '        <input type="checkbox" name="probeGate" ' + (pol.probeGate !== false ? 'checked' : '') + ' style="accent-color:var(--primary);width:16px;height:16px;margin-top:2px;flex-shrink:0" />' +
      '      </label>' +
      '      <label class="kwb-check">' +
      '        <div><div style="font-weight:600">' + tr('单会话临时退楔时自动去头', 'Auto-Strip Headers on Session Bypass') + '</div><div class="kwb-muted" style="margin-top:2px">' + tr('默认关闭（由各会话独立去头开关控制，保护缓存前缀）；仅在需全项目退楔自动去头时勾选。', 'Off by default to protect prompt cache prefixes; enable only if every bypassed session in this project should strip headers.') + '</div></div>' +
      '        <input type="checkbox" name="cleanOnBypass" ' + (pol.cleanOnBypass === true ? 'checked' : '') + ' style="accent-color:var(--primary);width:16px;height:16px;margin-top:2px;flex-shrink:0" />' +
      '      </label>' +
      '    </div>' +
      '    <div class="kwb-modal-ft">' +
      '      <button type="button" class="kwb-btn" data-act="close-policy-modal">' + tr('取消', 'Cancel') + '</button>' +
      '      <button type="submit" class="kwb-btn is-primary">' + tr('保存并同步至折甲楔', 'Save & Sync to SunderWedge') + '</button>' +
      '    </div>' +
      '  </form>' +
      '</div>'
    );
  }

  function renderSunderModalHtml() {
    if (!state.sunderModalOpen) return '';
    var sw = state.backend.sunder || {};
    var proxy = sw.proxy || {};
    var layers = sw.layers && Array.isArray(sw.layers.layers) ? sw.layers.layers : [];
    var cfg = state.backend.config || {};
    var online = Boolean(proxy.alive);
    var dotCol = online ? 'var(--success)' : 'var(--error)';
    var perf = proxy.perf || {};
    var kaPct = Number(perf.keepAliveHitPct || 0);
    var avgTtfb = Number(perf.avgUpstreamTtfbMs || 0);
    var staleRetries = Number(proxy.staleRetries || 0);
    var probeExts = Number(proxy.probeExtensions || 0);
    var portNum = proxy.port || 50100;

    return (
      '<div class="kwb-modal-bg" data-act="close-sunder-modal">' +
      '  <div class="kwb-modal" style="max-width:540px">' +
      '    <div class="kwb-modal-hd">' +
      '      <div class="kwb-row"><span class="kwb-dot' + (online ? ' is-pulse' : '') + '" style="background:' + dotCol + '"></span><strong>' + tr('折甲楔本地代理（127.0.0.1:' + portNum + '）与 7 层集成', 'SunderWedge Local Proxy (127.0.0.1:' + portNum + ') & 7-Layer Stack') + '</strong></div>' +
      '      <button type="button" class="kwb-btn" data-act="close-sunder-modal">' + tr('关闭', 'Close') + '</button>' +
      '    </div>' +
      '    <div class="kwb-modal-bd">' +
      '      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px" class="kwb-tabnum">' +
      '        <div class="kwb-layer" style="flex-direction:column;align-items:flex-start"><span class="kwb-muted">' + tr('代理状态', 'Proxy Status') + '</span><strong style="color:' + dotCol + '">' + (online ? tr('在线 · ', 'Online · ') + (proxy.latencyMs != null ? proxy.latencyMs + 'ms' : '-') : tr('已离线', 'Offline')) + '</strong></div>' +
      '        <div class="kwb-layer" style="flex-direction:column;align-items:flex-start"><span class="kwb-muted">' + tr('实时分流', 'Traffic Split') + '</span><strong>' + Number(proxy.shaped || 0) + tr(' 楔 / ', ' Wedge / ') + Number(proxy.bypassed || 0) + tr(' 直', ' Direct') + '</strong></div>' +
      '        <div class="kwb-layer" style="flex-direction:column;align-items:flex-start"><span class="kwb-muted">' + tr('宿主画像', 'Host Build') + '</span><strong class="kwb-mono">' + esc((sw.layers && sw.layers.hostVersion) || tr('检测中', 'Detecting')) + '</strong></div>' +
      '      </div>' +
      (online
        ? '      <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px" class="kwb-tabnum">' +
          '        <div class="kwb-layer" style="flex-direction:column;align-items:flex-start;padding:6px 8px"><span class="kwb-muted" style="font-size:10.5px">' + tr('热连接复用', 'Keep-Alive') + '</span><strong style="font-size:12px">' + kaPct + '%</strong></div>' +
          '        <div class="kwb-layer" style="flex-direction:column;align-items:flex-start;padding:6px 8px"><span class="kwb-muted" style="font-size:10.5px">' + tr('平均首包 TTFB', 'Avg TTFB') + '</span><strong style="font-size:12px">' + (avgTtfb > 0 ? avgTtfb + 'ms' : '-') + '</strong></div>' +
          '        <div class="kwb-layer" style="flex-direction:column;align-items:flex-start;padding:6px 8px"><span class="kwb-muted" style="font-size:10.5px">' + tr('断连 0ms 自愈', '0ms Retries') + '</span><strong style="font-size:12px">' + staleRetries + tr(' 次', '') + '</strong></div>' +
          '        <div class="kwb-layer" style="flex-direction:column;align-items:flex-start;padding:6px 8px"><span class="kwb-muted" style="font-size:10.5px">' + tr('长思考续期', 'Think Extends') + '</span><strong style="font-size:12px">' + probeExts + tr(' 次', '') + '</strong></div>' +
          '      </div>'
        : '') +
      '      <div>' +
      '        <div class="kwb-muted" style="margin-bottom:6px;font-weight:600">' + tr('SunderWedge 各层体检状态', 'SunderWedge Layer Health') + '</div>' +
      (layers.length > 0
        ? '<div class="kwb-layers">' +
          layers.map(function (l) {
            return (
              '<div class="kwb-layer">' +
              '<div style="min-width:0"><div style="font-weight:600"><span class="kwb-mono kwb-muted" style="margin-right:4px">' + esc(l.code) + '</span>' + esc(l.name) + '</div><div class="kwb-muted" style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(l.detail) + '</div></div>' +
              '<span class="kwb-dot" style="background:' + (l.ok ? 'var(--success)' : 'var(--error)') + '"></span>' +
              '</div>'
            );
          }).join('') +
          '</div>'
        : '<div class="kwb-muted" style="padding:10px;background:var(--subtle);border-radius:var(--radius-sm)">' + (sw.cliInstalled ? tr('正在读取 7 层状态，点击下方「刷新体检」获取最新报告。', 'Loading 7-layer status. Click "Inspect 7 Layers" below to refresh.') : tr('未在本机检测到 SunderWedge CLI（agarmor.mjs），仅展示基础代理状态。', 'SunderWedge CLI (agarmor.mjs) not detected locally; showing basic proxy status only.')) + '</div>') +
      '      </div>' +
      '      <label class="kwb-check">' +
      '        <span>' + tr('工作台自动路由（按项目策略同步 <code class="kwb-mono">projectPolicies</code> 至 :' + portNum + '）', 'Workbench Auto-Routing (sync <code class="kwb-mono">projectPolicies</code> to :' + portNum + ')') + '</span>' +
      '        <input type="checkbox" data-act="toggle-auto-route" ' + (cfg.autoRoute !== false ? 'checked' : '') + ' style="accent-color:var(--primary);width:16px;height:16px" />' +
      '      </label>' +
      '      <label class="kwb-check">' +
      '        <span>' + tr('代理离线时自动静默执行 <code class="kwb-mono">divert ensure</code> 自愈拉起', 'Silently run <code class="kwb-mono">divert ensure</code> when proxy is offline') + '</span>' +
      '        <input type="checkbox" data-act="toggle-auto-heal" ' + (cfg.autoHeal !== false ? 'checked' : '') + ' style="accent-color:var(--primary);width:16px;height:16px" />' +
      '      </label>' +
      '      <div class="kwb-row" style="padding-top:4px">' +
      '        <button type="button" class="kwb-btn" style="flex:1;justify-content:center" data-act="sunder-inspect" ' + (state.sunderActionBusy ? 'disabled' : '') + '>' + tr('刷新 7 层体检', 'Inspect 7 Layers') + '</button>' +
      '        <button type="button" class="kwb-btn" style="flex:1;justify-content:center" data-act="sunder-sync-all" ' + (state.sunderActionBusy ? 'disabled' : '') + '>' + tr('全量同步策略', 'Sync All Policies') + '</button>' +
      '        <button type="button" class="kwb-btn is-primary" style="flex:1;justify-content:center" data-act="sunder-ensure" ' + (state.sunderActionBusy ? 'disabled' : '') + '>' + (state.sunderActionBusy ? tr('执行中…', 'Running…') : tr('全层自愈 (ensure)', 'Auto-Heal (ensure)')) + '</button>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</div>'
    );
  }

  var TRASH_ICON_SVG =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    '<polyline points="3 6 5 6 21 6"/>' +
    '<path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>' +
    '<path d="M10 11v6"/><path d="M14 11v6"/>' +
    '<path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>' +
    '</svg>';

  function renderDeleteModalHtml() {
    var d = state.pendingDelete;
    if (!d) return '';
    var isProj = d.kind === 'project';
    var titleText = isProj ? tr('删除项目工作区', 'Delete Project Workspace') : tr('删除对话', 'Delete Conversation');
    var bodyHtml = '';

    if (isProj) {
      var hasHost = Boolean(d.hostProjectId);
      bodyHtml =
        '      <div style="display:flex;flex-direction:column;gap:4px">' +
        '        <div style="font-size:13.5px;font-weight:700">' + esc(d.label) + '</div>' +
        (d.workspacePath ? '<div class="kwb-muted kwb-mono" style="font-size:11px;word-break:break-all">' + esc(d.workspacePath) + '</div>' : '') +
        '      </div>' +
        (hasHost
          ? '      <div class="kwb-warn-box">' +
            tr(
              '将从 Antigravity 永久删除该项目' +
                (d.sessionCount > 0 ? '及其归属的 <strong>' + d.sessionCount + '</strong> 条对话记录' : '') +
                (d.runningCount > 0 ? '（其中 <strong>' + d.runningCount + '</strong> 个运行中任务将被中止）' : '') +
                '，同时清除该项目的折甲楔路由策略。此操作不可撤销。',
              'This will permanently remove the project' +
                (d.sessionCount > 0 ? ' and its <strong>' + d.sessionCount + '</strong> conversation(s)' : '') +
                (d.runningCount > 0 ? ' (<strong>' + d.runningCount + '</strong> active task(s) will be aborted)' : '') +
                ' from Antigravity and clear its SunderWedge routing policy. This cannot be undone.'
            ) +
            '      </div>'
          : '      <div class="kwb-warn-box">' +
            tr(
              '该项目已不在 Antigravity 侧栏列表中，确认后将从工作台移除其卡片并清除已保存的折甲楔路由策略。',
              'This project is no longer in the Antigravity sidebar. Confirming will remove its card from Workbench and clear its saved SunderWedge policy.'
            ) +
            '      </div>') +
        '      <div class="kwb-note-box">' +
        tr(
          '仅删除 Antigravity 工作区与对话记录，<strong>不会删除你本地磁盘上的源码目录和文件</strong>。',
          'Only removes the Antigravity workspace entry and chats — <strong>your local source directory and files on disk are untouched</strong>.'
        ) +
        '</div>';
    } else {
      bodyHtml =
        '      <div style="display:flex;flex-direction:column;gap:4px">' +
        '        <div style="font-size:13.5px;font-weight:700;line-height:1.4">' + esc(d.title) + '</div>' +
        '        <div class="kwb-muted" style="font-size:11.5px">' + tr('所属项目：', 'Project: ') + esc(d.projectLabel || tr('独立会话', 'Standalone')) + '</div>' +
        '      </div>' +
        '      <div class="kwb-warn-box">' +
        (d.isRunning || d.isWaiting
          ? tr(
              '该对话当前处于<strong>运行/待确认</strong>状态，删除前将自动中止执行。',
              'This conversation is currently <strong>running or waiting</strong> and will be cancelled before deletion. '
            )
          : '') +
        tr(
          '确定永久删除这条对话吗？此操作不可撤销，并会同步清除该会话的折甲楔临时覆写。',
          'Permanently delete this conversation? This cannot be undone and will also clear its session SunderWedge override.'
        ) +
        '      </div>';
    }

    return (
      '<div class="kwb-modal-bg" data-act="close-delete-modal">' +
      '  <div class="kwb-modal" style="max-width:440px">' +
      '    <div class="kwb-modal-hd">' +
      '      <div class="kwb-row"><span class="kwb-dot" style="background:var(--error)"></span><strong>' + titleText + '</strong></div>' +
      '      <button type="button" class="kwb-btn" data-act="close-delete-modal" ' + (state.deleteBusy ? 'disabled' : '') + '>' + tr('关闭', 'Close') + '</button>' +
      '    </div>' +
      '    <div class="kwb-modal-bd">' +
      bodyHtml +
      '    </div>' +
      '    <div class="kwb-modal-ft">' +
      '      <button type="button" class="kwb-btn" data-act="close-delete-modal" ' + (state.deleteBusy ? 'disabled' : '') + '>' + tr('取消', 'Cancel') + '</button>' +
      '      <button type="button" class="kwb-btn is-danger" data-act="confirm-delete" ' + (state.deleteBusy ? 'disabled' : '') + '>' +
      (state.deleteBusy ? tr('正在删除…', 'Deleting…') : (isProj ? tr('确认删除项目', 'Delete Project') : tr('确认删除对话', 'Delete Conversation'))) +
      '      </button>' +
      '    </div>' +
      '  </div>' +
      '</div>'
    );
  }

  async function executePendingDelete() {
    var d = state.pendingDelete;
    if (!d || state.deleteBusy) return;
    state.deleteBusy = true;
    renderAll();

    var services = findHostDeleteServices();
    var hr = findHostStoreAndRouter();

    try {
      if (d.kind === 'conversation') {
        var cid = String(d.cascadeId || '').trim();
        var cidLower = cid.toLowerCase();
        var hostDeleted = false;

        if (services.cascadeService) {
          if ((d.isRunning || d.isWaiting) && typeof services.cascadeService.cancelCascadeInvocation === 'function') {
            try { await services.cascadeService.cancelCascadeInvocation({ cascadeId: cid }); } catch (_) {}
          }
          await services.cascadeService.deleteCascadeTrajectory(cid);
          hostDeleted = true;
        }

        var resp = await bridgeApiRequest('/api/workbench/delete', 'POST', {
          kind: 'conversation',
          cascadeId: cid,
          projectKey: d.projectKey || '',
          isRunning: Boolean(d.isRunning),
          isWaiting: Boolean(d.isWaiting),
          hostDeleted: hostDeleted,
        });
        if (!resp || !resp.ok) {
          throw new Error((resp && resp.error) || tr('删除对话失败', 'Failed to delete conversation'));
        }

        state.localDeletedConvs[cidLower] = Date.now();
        state.host.conversations = state.host.conversations.filter(function (c) { return c.cascadeId !== cidLower; });
        state.backend.conversations = state.backend.conversations.filter(function (c) {
          return String(c.cascadeId || '').toLowerCase() !== cidLower;
        });

        var curPathHit = String(location.pathname || '').toLowerCase().indexOf('/c/' + cidLower) >= 0;
        if (state.activeCascadeId === cidLower || curPathHit) {
          state.activeCascadeId = '';
          if (state.splitMode) {
            state.splitMode = false;
            ensureSplitHostStyle();
          }
          if (hr.router && typeof hr.router.navigate === 'function') {
            try { void hr.router.navigate({ to: '/' }); } catch (_) {}
          }
        }

        state.pendingDelete = null;
        showToast(tr('已删除对话：', 'Deleted conversation: ') + d.title);
        void refreshWorkbenchData({ force: true });
      } else if (d.kind === 'project') {
        var pk = normalizeProjectKey(d.projectKey);
        var hostProjectId = String(d.hostProjectId || '').trim();
        var convIds = Array.isArray(d.conversationIds) ? d.conversationIds : [];
        var projHostDeleted = false;

        if (hostProjectId && services.projectService) {
          await services.projectService.deleteProject(hostProjectId);
          projHostDeleted = true;
        }

        var pResp = await bridgeApiRequest('/api/workbench/delete', 'POST', {
          kind: 'project',
          projectKey: pk,
          hostProjectId: hostProjectId,
          conversationIds: convIds,
          hostDeleted: projHostDeleted,
        });
        if (!pResp || !pResp.ok) {
          throw new Error((pResp && pResp.error) || tr('删除项目失败', 'Failed to delete project'));
        }

        if (pk) state.localDeletedProjects[pk] = Date.now();
        var convSet = new Set(convIds.map(function (x) { return String(x || '').toLowerCase(); }));
        convSet.forEach(function (id) { state.localDeletedConvs[id] = Date.now(); });
        state.host.projects = state.host.projects.filter(function (p) {
          return p.projectKey !== pk && (!hostProjectId || p.hostProjectId !== hostProjectId);
        });
        state.backend.projects = state.backend.projects.filter(function (p) { return p.projectKey !== pk; });
        state.host.conversations = state.host.conversations.filter(function (c) {
          return !convSet.has(c.cascadeId) && c.workspaceKey !== pk;
        });
        state.backend.conversations = state.backend.conversations.filter(function (c) {
          var id = String(c.cascadeId || '').toLowerCase();
          return !convSet.has(id) && normalizeProjectKey(c.workspaceKey || c.workspacePath) !== pk;
        });

        if (state.projectFilter === pk) state.projectFilter = 'all';
        if (state.editingProjectKey === pk) state.editingProjectKey = null;

        var activeInDeletedProj =
          (state.activeCascadeId && convSet.has(state.activeCascadeId)) ||
          Array.from(convSet).some(function (id) {
            return String(location.pathname || '').toLowerCase().indexOf('/c/' + id) >= 0;
          });
        if (activeInDeletedProj) {
          state.activeCascadeId = '';
          if (state.splitMode) {
            state.splitMode = false;
            ensureSplitHostStyle();
          }
          if (hr.router && typeof hr.router.navigate === 'function') {
            try { void hr.router.navigate({ to: '/' }); } catch (_) {}
          }
        }

        state.pendingDelete = null;
        showToast(tr('已删除项目：' + d.label + '（本地源码文件保留）', 'Deleted project: ' + d.label + ' (local files kept)'));
        void refreshWorkbenchData({ force: true });
      }
    } catch (err) {
      showToast(tr('删除失败：', 'Delete failed: ') + (err && err.message ? err.message : String(err || tr('未知错误', 'Unknown error'))));
    } finally {
      state.deleteBusy = false;
      renderAll();
    }
  }

  function renderAll() {
    if (isDestroyed) return;
    syncThemeAttrs();
    var merged = resolveMergedModel();
    var runningCount = merged.conversations.filter(function (c) { return c.isRunning; }).length;
    var waitingCount = merged.conversations.filter(function (c) { return c.isWaiting; }).length;

    renderTopbarSwitch(runningCount);

    if (!state.open) {
      if (!closeAnimTimer) shellContainer.innerHTML = '';
      return;
    }

    var tbH = getTitlebarHeight();
    var winKey = state.usageWindow;
    var winObj = USAGE_WINDOWS.find(function (w) { return w.key === winKey; }) || USAGE_WINDOWS[0];
    var curWinLbl = winLabel(winObj);
    var proxy = state.backend.sunder && state.backend.sunder.proxy;
    var proxyOnline = Boolean(proxy && proxy.alive);
    var armorProjCount = merged.projects.filter(function (p) { return resolvePolicyMode(p.policy) === 'on'; }).length;
    var totalWinCost = merged.projects.reduce(function (s, p) { return s + Number(p.usage[winKey] ? p.usage[winKey].costUsd : 0); }, 0);
    var totalWinTok = merged.projects.reduce(function (s, p) { return s + Number(p.usage[winKey] ? p.usage[winKey].totalTokens : 0); }, 0);

    var q = state.search.trim().toLowerCase();
    var filteredConvs = merged.conversations.filter(function (c) {
      if (state.projectFilter !== 'all' && c.projectKey !== state.projectFilter) return false;
      if (state.statusFilter === 'running' && !c.isRunning) return false;
      if (state.statusFilter === 'waiting' && !c.isWaiting) return false;
      if (state.statusFilter === 'armor' && !c.armorEnabled) return false;
      if (q) {
        var pObj = merged.projMap.get(c.projectKey);
        var hay = (c.title + ' ' + c.model + ' ' + (pObj ? pObj.label : '')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var selectedProj = state.projectFilter !== 'all' ? merged.projMap.get(state.projectFilter) : null;
    var selectedProjUsage = selectedProj && selectedProj.usage[winKey] ? selectedProj.usage[winKey] : null;

    var INTERNAL_NOISE_RE = /^(?:context-donut|usage-monitor|tab-suggest|wsl-terminal|kurogravity\/panel|swarm\/swarm_board|quota-pill|outside of project|cli project)/i;
    var activeProjects = merged.projects.filter(function (p) {
      if (p.projectKey === state.projectFilter) return true;
      var hasUsage = Boolean(p.usage.all && (p.usage.all.costUsd > 0 || p.usage.all.totalTokens > 0));
      var hasExplicitPolicy = Boolean(p.policy && !p.policy.isImplicitDefault);
      var isInternalNoise = INTERNAL_NOISE_RE.test(p.label) && !hasUsage && p.sessionCount === 0;
      if (isInternalNoise) return false;
      return p.sessionCount > 0 || hasUsage || hasExplicitPolicy;
    });
    var visibleProjects = state.showAllProjects || activeProjects.length === 0 ? merged.projects : activeProjects;
    var hiddenProjectCount = Math.max(0, merged.projects.length - activeProjects.length);

    var topbarHtml = state.splitMode
      ? '<div class="kwb-split-hd">' +
        '  <div class="kwb-row" style="overflow:hidden">' +
        '    <button type="button" class="kwb-btn" data-act="open-sunder-modal" style="padding:0 6px" title="' + esc(tr('查看折甲楔 :50100 本地代理与 7 层集成状态', 'Inspect SunderWedge :50100 local proxy & 7-layer stack')) + '">' +
        '      <span class="kwb-dot-sm' + (proxyOnline ? ' is-pulse' : '') + '" style="background:' + (proxyOnline ? 'var(--success)' : 'var(--error)') + '"></span>' +
        '      <span style="color:var(--fg);font-weight:600">' + tr('工作台', 'Workbench') + '</span>' +
        '      <span class="kwb-muted kwb-tabnum" style="font-size:11px">' + (proxyOnline ? armorProjCount + '/' + merged.projects.length + tr(' 楔', ' W') : tr('离线', 'Offline')) + '</span>' +
        '    </button>' +
        '  </div>' +
        '  <div class="kwb-row" style="gap:2px;flex-shrink:0">' +
        '    <button type="button" class="kwb-btn is-icon" data-act="new-conv-global" title="' + esc(tr('新建对话', 'New Conversation')) + '">' + PLUS_ICON_SVG + '</button>' +
        '    <button type="button" class="kwb-btn is-icon" data-act="refresh-all" title="' + esc(tr('刷新项目用量与会话状态', 'Refresh project usage & conversation states')) + '">' + REFRESH_ICON_SVG + '</button>' +
        '    <button type="button" class="kwb-btn is-icon" data-act="expand-panoramic" title="' + esc(tr('展开全景工作台 (Esc)', 'Expand Full Workbench (Esc)')) + '">' + EXPAND_ICON_SVG + '</button>' +
        '  </div>' +
        '</div>' +
        '<div class="kwb-split-status kwb-tabnum">' +
        '  <span class="kwb-split-stat-txt" title="' + esc((runningCount ? runningCount + tr(' 运行 · ', ' running · ') : '') + (waitingCount ? waitingCount + tr(' 待确认 · ', ' waiting · ') : '') + curWinLbl + ' ' + fmtCost(totalWinCost) + (totalWinTok ? ' · ' + fmtTok(totalWinTok) : '')) + '">' +
        (runningCount ? '<strong style="color:var(--success)">' + runningCount + '</strong>' + tr(' 运行 · ', ' running · ') : '') +
        (waitingCount ? '<strong style="color:var(--warning)">' + waitingCount + '</strong>' + tr(' 待确认 · ', ' waiting · ') : '') +
        '<strong style="color:var(--fg)">' + fmtCost(totalWinCost) + '</strong>' +
        (totalWinTok ? ' · ' + fmtTok(totalWinTok) : '') +
        '  </span>' +
        '  <div class="kwb-seg" title="' + esc(tr('用量统计周期', 'Usage window')) + '">' +
        USAGE_WINDOWS.map(function (w) {
          return '<button type="button" data-act="set-window" data-win="' + w.key + '" data-active="' + String(state.usageWindow === w.key) + '">' + esc(winLabel(w)) + '</button>';
        }).join('') +
        '  </div>' +
        '</div>'
      : '<div class="kwb-topbar">' +
        '  <div class="kwb-row" style="gap:10px">' +
        '    <button type="button" class="kwb-btn is-surface" data-act="open-sunder-modal" title="' + esc(tr('查看折甲楔本地代理与 7 层集成状态', 'Inspect SunderWedge local proxy & 7-layer stack')) + '">' +
        '      <span class="kwb-dot-sm' + (proxyOnline ? ' is-pulse' : '') + '" style="background:' + (proxyOnline ? 'var(--success)' : 'var(--error)') + '"></span>' +
        '      <span>' + tr('折甲楔 :', 'SunderWedge :') + (proxy && proxy.port ? proxy.port : 50100) + '</span>' +
        '      <span class="kwb-muted kwb-tabnum">' + (proxyOnline ? armorProjCount + '/' + merged.projects.length + tr(' 项目楔入', ' wedged') : tr('离线 · 自愈', 'Offline · Heal')) + '</span>' +
        '    </button>' +
        '    <span class="kwb-muted kwb-tabnum">' +
        (runningCount ? '<strong style="color:var(--success)">' + runningCount + '</strong>' + tr(' 运行 · ', ' running · ') : '') +
        (waitingCount ? '<strong style="color:var(--warning)">' + waitingCount + '</strong>' + tr(' 待确认 · ', ' waiting · ') : '') +
        esc(curWinLbl) + ' <strong style="color:var(--fg)">' + fmtCost(totalWinCost) + '</strong>' +
        (totalWinTok ? ' (' + fmtTok(totalWinTok) + ')' : '') +
        '    </span>' +
        '  </div>' +
        '  <div class="kwb-row">' +
        '    <button type="button" class="kwb-btn" data-act="refresh-all" title="' + esc(tr('刷新项目用量与会话状态', 'Refresh project usage & conversation states')) + '">' + REFRESH_ICON_SVG + '<span>' + (state.loading ? tr('刷新中…', 'Refreshing…') : tr('刷新', 'Refresh')) + '</span></button>' +
        '    <button type="button" class="kwb-btn is-primary" data-act="new-conv-global">' + PLUS_ICON_SVG + '<span>' + tr('新建对话', 'New Chat') + '</span></button>' +
        '  </div>' +
        '</div>';

    var projCardsHtml = visibleProjects.length
      ? visibleProjects.map(function (p) {
          var u = p.usage[winKey];
          var sel = state.projectFilter === p.projectKey;
          var pol = p.policy || {};
          return (
            '<article class="kwb-pcard" data-act="select-project" data-pk="' + esc(p.projectKey) + '" data-selected="' + String(sel) + '">' +
            '  <div class="kwb-pcard-top">' +
            '    <div style="min-width:0;flex:1">' +
            '      <div class="kwb-row" style="gap:6px">' +
            '        <span class="kwb-dot" style="background:' + p.accent + '"></span>' +
            '        <span class="kwb-pname">' + esc(p.label) + '</span>' +
            (p.runningCount ? '<span class="kwb-dot-sm is-pulse" style="background:var(--success)" title="' + p.runningCount + tr(' 运行中', ' running') + '"></span>' : '') +
            (p.waitingCount ? '<span class="kwb-dot-sm" style="background:var(--warning)" title="' + p.waitingCount + tr(' 待确认', ' waiting') + '"></span>' : '') +
            '      </div>' +
            '      <div class="kwb-ppath kwb-mono">' + esc((p.branch ? p.branch + ' · ' : '') + p.sessionCount + tr(' 会话', p.sessionCount === 1 ? ' chat' : ' chats')) + '</div>' +
            '    </div>' +
            '    <div class="kwb-pcard-acts">' +
            '      <button type="button" class="kwb-btn is-icon" data-act="new-conv-proj" data-pk="' + esc(p.projectKey) + '" title="' + esc(tr('按此项目策略在右侧新建对话', 'Start new chat in this project')) + '">' + PLUS_ICON_SVG + '</button>' +
            '      <button type="button" class="kwb-del-btn" data-act="ask-delete-project" data-pk="' + esc(p.projectKey) + '" title="' + esc(tr('删除该项目工作区（不删本地源码）', 'Delete project workspace (keeps local files)')) + '">' + TRASH_ICON_SVG + '</button>' +
            '    </div>' +
            '  </div>' +
            '  <div style="display:flex;flex-direction:column;gap:5px">' +
            '    <div class="kwb-usage-row">' +
            '      <div><span class="kwb-cost">' + fmtCost(u ? u.costUsd : 0) + '</span> <span class="kwb-muted">' + fmtTok(u ? u.totalTokens : 0) + '</span></div>' +
            '      <span class="kwb-muted" style="font-size:11px">' + (u && u.calls ? tr('缓存 ' + u.cacheHitPct + '% · ' + u.calls + '步', 'Cache ' + u.cacheHitPct + '% · ' + u.calls + ' calls') : tr('本窗口无消耗', 'No usage in window')) + '</span>' +
            '    </div>' +
            usageBarHtml(u) +
            '  </div>' +
            '  <div class="kwb-pcard-foot">' +
            (function () {
              var pm = resolvePolicyMode(pol);
              var isOn = pm === 'on';
              var isOff = pm === 'off';
              var toggleLabel = isOn ? tr('全局折甲楔', 'Project Wedge') : isOff ? tr('项目直通', 'Project Direct') : tr('跟随全局', 'Follow Global');
              var toggleTip = isOn
                ? tr('已开启此项目全局折甲楔；点击恢复为跟随全局开关 / 按会话判断', 'Project-wide SunderWedge enabled; click to revert to Follow Global')
                : isOff
                  ? tr('已设为此项目强制原生直通；点击切换为项目全局折甲楔', 'Project forced to Direct; click to enable Project SunderWedge')
                  : tr('当前跟随全局开关并支持按会话独立设置；点击开启此项目全局折甲楔', 'Following global switch; click to enable Project SunderWedge');
              return (
                '    <button type="button" class="kwb-toggle-btn" data-act="toggle-proj-armor" data-pk="' + esc(p.projectKey) + '" title="' + esc(toggleTip) + '">' +
                '      <span class="kwb-track" data-on="' + String(isOn) + '"><span class="kwb-thumb"></span></span>' +
                '      <span style="color:' + (isOn ? 'var(--fg)' : 'var(--muted)') + '">' + toggleLabel + '</span>' +
                '    </button>' +
                '    <button type="button" class="kwb-btn is-sm" data-act="edit-proj-policy" data-pk="' + esc(p.projectKey) + '" title="' + esc(tr('配置此项目路由三态（跟随全局 / 全局进楔 / 强制直通）、帧模板与门卫', 'Configure project routing mode, frame template & probeGate')) + '">' +
                SHIELD_ICON_SVG +
                '      <span>' + esc(shortPolicyText(pol)) + '</span>' +
                '    </button>'
              );
            })() +
            '  </div>' +
            '</article>'
          );
        }).join('')
      : '<div class="kwb-empty">' + tr('暂无检测到的项目工作区，请先在 Antigravity 中打开任意项目。', 'No project workspaces detected yet. Open a project in Antigravity first.') + '</div>';

    var splitProjectStripHtml =
      '<div style="display:flex;flex-direction:column;gap:6px">' +
      '  <div class="kwb-split-proj-row">' +
      '    <button type="button" class="kwb-proj-pill" data-act="select-project" data-pk="all" data-active="' + String(state.projectFilter === 'all') + '">' + tr('全部', 'All') + ' <span class="kwb-muted kwb-tabnum" style="font-size:11px">' + merged.conversations.length + '</span></button>' +
      visibleProjects.map(function (p) {
        var sel = state.projectFilter === p.projectKey;
        return (
          '<button type="button" class="kwb-proj-pill" data-act="select-project" data-pk="' + esc(p.projectKey) + '" data-active="' + String(sel) + '">' +
          '<span class="kwb-dot-sm" style="background:' + p.accent + '"></span>' +
          '<span>' + esc(p.label) + '</span>' +
          (p.runningCount ? '<span class="kwb-dot-sm is-pulse" style="background:var(--success)"></span>' : '') +
          '</button>'
        );
      }).join('') +
      '  </div>' +
      (selectedProj
        ? (function () {
            var sp = selectedProj;
            var su = sp.usage[winKey];
            var spol = sp.policy || {};
            return (
              '<div class="kwb-split-pbar">' +
              '  <div class="kwb-usage-row">' +
              '    <div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
              '      <strong style="font-size:12px">' + esc(sp.label) + '</strong>' +
              '      <span class="kwb-muted" style="font-size:11.5px"> · ' + fmtCost(su ? su.costUsd : 0) + (su && su.totalTokens ? ' · ' + fmtTok(su.totalTokens) : '') + '</span>' +
              '    </div>' +
              '    <div class="kwb-row" style="gap:2px;flex-shrink:0">' +
              '      <button type="button" class="kwb-btn is-icon" style="width:22px;height:22px" data-act="new-conv-proj" data-pk="' + esc(sp.projectKey) + '" title="' + esc(tr('在此项目下新建对话', 'New chat in this project')) + '">' + PLUS_ICON_SVG + '</button>' +
              '      <button type="button" class="kwb-del-btn" data-act="ask-delete-project" data-pk="' + esc(sp.projectKey) + '" title="' + esc(tr('删除该项目工作区（不删本地源码）', 'Delete project workspace (keeps local files)')) + '">' + TRASH_ICON_SVG + '</button>' +
              '    </div>' +
              '  </div>' +
              usageBarHtml(su) +
              '  <div class="kwb-row" style="justify-content:space-between">' +
              (function () {
                var spm = resolvePolicyMode(spol);
                var spOn = spm === 'on';
                var spOff = spm === 'off';
                var spLabel = spOn ? tr('全局折甲楔', 'Project Wedge') : spOff ? tr('项目直通', 'Project Direct') : tr('跟随全局', 'Follow Global');
                return (
                  '    <button type="button" class="kwb-toggle-btn" data-act="toggle-proj-armor" data-pk="' + esc(sp.projectKey) + '" title="' + esc(spOn ? tr('已开启此项目全局折甲楔；点击恢复跟随全局', 'Project SunderWedge enabled; click to follow global') : tr('点击开启此项目全局折甲楔', 'Click to enable project SunderWedge')) + '">' +
                  '      <span class="kwb-track" data-on="' + String(spOn) + '"><span class="kwb-thumb"></span></span>' +
                  '      <span style="color:' + (spOn ? 'var(--fg)' : 'var(--muted)') + '">' + spLabel + '</span>' +
                  '    </button>' +
                  '    <button type="button" class="kwb-btn is-sm" data-act="edit-proj-policy" data-pk="' + esc(sp.projectKey) + '" title="' + esc(tr('配置此项目路由三态与帧策略', 'Configure project routing & frame policy')) + '">' + SHIELD_ICON_SVG + '<span>' + esc(shortPolicyText(spol)) + '</span></button>'
                );
              })() +
              '  </div>' +
              '</div>'
            );
          })()
        : '') +
      '</div>';

    var detailStripHtml = selectedProj
      ? '<div class="kwb-detail-strip">' +
        '  <div style="min-width:0">' +
        '    <div class="kwb-row" style="gap:6px"><span class="kwb-dot" style="background:' + selectedProj.accent + '"></span><strong>' + esc(selectedProj.label) + tr(' · ' + curWinLbl + '用量明细', ' · ' + curWinLbl + ' Usage') + '</strong></div>' +
        (selectedProjUsage
          ? '<div class="kwb-muted kwb-tabnum" style="margin-top:4px">' +
            tr(
              '费用 <strong style="color:var(--fg)">' + fmtCost(selectedProjUsage.costUsd) + '</strong> · 总计 <strong style="color:var(--fg)">' + fmtTok(selectedProjUsage.totalTokens) + '</strong> · 输入 ' + fmtTok(selectedProjUsage.inputTokens) + ' · 缓存读 ' + fmtTok(selectedProjUsage.cacheReadTokens) + '（命中 <strong style="color:var(--fg)">' + selectedProjUsage.cacheHitPct + '%</strong>） · 输出 ' + fmtTok(selectedProjUsage.outputTokens) + ' · ' + selectedProjUsage.calls + ' 次调用',
              'Cost <strong style="color:var(--fg)">' + fmtCost(selectedProjUsage.costUsd) + '</strong> · Total <strong style="color:var(--fg)">' + fmtTok(selectedProjUsage.totalTokens) + '</strong> · In ' + fmtTok(selectedProjUsage.inputTokens) + ' · Cache ' + fmtTok(selectedProjUsage.cacheReadTokens) + ' (<strong style="color:var(--fg)">' + selectedProjUsage.cacheHitPct + '%</strong> hit) · Out ' + fmtTok(selectedProjUsage.outputTokens) + ' · ' + selectedProjUsage.calls + ' calls'
            ) +
            '</div>'
          : '<div class="kwb-muted" style="margin-top:4px">' + tr('当前时间窗口下暂无该项目消耗记录，可切换至 7天 / 30天 / 累计查看。', 'No usage recorded for this project in the selected window. Try 7d / 30d / All.') + '</div>') +
        '  </div>' +
        '  <div class="kwb-row-wrap">' +
        (selectedProjUsage && selectedProjUsage.models
          ? selectedProjUsage.models.map(function (m) {
              return '<span class="kwb-chip" style="background:var(--subtle);color:var(--fg)">' + esc(m.name) + ' · ' + fmtCost(m.costUsd) + '</span>';
            }).join('')
          : '') +
        '    <button type="button" class="kwb-btn is-danger-ghost" data-act="ask-delete-project" data-pk="' + esc(selectedProj.projectKey) + '" title="' + esc(tr('删除该项目工作区（不删本地源码）', 'Delete project workspace (keeps local files)')) + '">' + TRASH_ICON_SVG + '<span>' + tr('删除项目', 'Delete Project') + '</span></button>' +
        '  </div>' +
        '</div>'
      : '';

    var convSectionBody = '';
    var renderConvRowHtml = function (c, hideProjLabel) {
      var p = merged.projMap.get(c.projectKey);
      var isSel = state.splitMode && state.activeCascadeId === c.cascadeId;
      return (
        '<div class="kwb-crow" data-act="open-conv" data-cid="' + esc(c.cascadeId) + '" data-selected="' + String(isSel) + '">' +
        '  <div style="min-width:0;flex:1;display:flex;flex-direction:column;gap:4px">' +
        '    <div class="kwb-row" style="gap:6px">' +
        statusDotHtml(c.status, !state.splitMode) +
        forkBadgeHtml(c) +
        '      <span class="kwb-ctitle">' + esc(c.title) + '</span>' +
        '    </div>' +
        '    <div class="kwb-cmeta">' +
        (!hideProjLabel
          ? (p
            ? '<span class="kwb-row" style="gap:4px;color:var(--muted)"><span class="kwb-dot-sm" style="background:' + p.accent + '"></span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:96px">' + esc(p.label) + '</span></span>'
            : '<span>' + tr('独立', 'Standalone') + '</span>')
          : '') +
        renderConvArmorControlHtml(c, false) +
        (c.model && !state.splitMode ? '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(c.model) + '</span>' : '') +
        (state.splitMode && c.costUsd ? '<span class="kwb-sep-dot">·</span><span class="kwb-tabnum">' + fmtCost(c.costUsd) + '</span>' : '') +
        '    </div>' +
        '  </div>' +
        '  <div class="kwb-cright">' +
        (state.splitMode
          ? '<span class="kwb-muted kwb-tabnum kwb-ctime" style="font-size:11px;white-space:nowrap;transition:opacity 120ms ease">' + fmtRelativeTime(c.updatedAtMs) + '</span>'
          : '<div style="text-align:right;flex-shrink:0" class="kwb-tabnum">' +
            '  <div style="font-size:12px;font-weight:500;color:var(--fg)">' + (c.costUsd ? fmtCost(c.costUsd) : '-') + '</div>' +
            '  <div class="kwb-muted" style="font-size:11px">' + (c.totalTokens ? fmtTok(c.totalTokens) + ' · ' : '') + fmtRelativeTime(c.updatedAtMs) + '</div>' +
            '</div>') +
        '    <button type="button" class="kwb-del-btn" data-act="ask-delete-conv" data-cid="' + esc(c.cascadeId) + '" title="' + esc(tr('删除此对话', 'Delete conversation')) + '">' + TRASH_ICON_SVG + '</button>' +
        '  </div>' +
        '</div>'
      );
    };

    if (!state.splitMode && state.viewMode === 'board') {
      var cols = [
        { title: tr('运行中与待确认', 'Running & Waiting'), dot: 'var(--success)', list: filteredConvs.filter(function (c) { return c.isRunning || c.isWaiting; }) },
        { title: tr('最近活跃', 'Recent'), dot: 'var(--primary)', list: filteredConvs.filter(function (c) { return !c.isRunning && !c.isWaiting && c.status !== 'error'; }) },
        { title: tr('异常待排查', 'Needs Attention'), dot: 'var(--error)', list: filteredConvs.filter(function (c) { return c.status === 'error'; }) },
      ];
      convSectionBody =
        '<div class="kwb-board">' +
        cols.map(function (col) {
          return (
            '<div class="kwb-bcol">' +
            '  <div class="kwb-row" style="justify-content:space-between;padding:0 2px"><span class="kwb-row" style="gap:6px"><span class="kwb-dot-sm" style="background:' + col.dot + '"></span><strong>' + col.title + '</strong></span><span class="kwb-muted kwb-tabnum">' + col.list.length + '</span></div>' +
            (col.list.length
              ? col.list.slice(0, 30).map(function (c) {
                  var p = merged.projMap.get(c.projectKey);
                  return (
                    '<div class="kwb-bcard" data-act="open-conv" data-cid="' + esc(c.cascadeId) + '">' +
                    '  <div class="kwb-row" style="justify-content:space-between"><span class="kwb-muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(p ? p.label : tr('独立会话', 'Standalone')) + '</span><div class="kwb-row" style="gap:4px;flex-shrink:0">' + statusDotHtml(c.status, true) + '<button type="button" class="kwb-del-btn" data-act="ask-delete-conv" data-cid="' + esc(c.cascadeId) + '" title="' + esc(tr('删除此对话', 'Delete conversation')) + '">' + TRASH_ICON_SVG + '</button></div></div>' +
                    '  <div class="kwb-row" style="gap:5px;font-weight:500;line-height:1.38">' + forkBadgeHtml(c) + '<span style="min-width:0;overflow:hidden;text-overflow:ellipsis">' + esc(c.title) + '</span></div>' +
                    '  <div class="kwb-row" style="justify-content:space-between;padding-top:6px;border-top:1px solid var(--border)">' +
                    renderConvArmorControlHtml(c, true) +
                    '    <span class="kwb-muted kwb-tabnum" style="font-size:11px">' + (c.costUsd ? fmtCost(c.costUsd) + ' · ' : '') + fmtRelativeTime(c.updatedAtMs) + '</span>' +
                    '  </div>' +
                    '</div>'
                  );
                }).join('')
              : '<div class="kwb-empty" style="padding:20px 8px">' + tr('暂无会话', 'No conversations') + '</div>') +
            '</div>'
          );
        }).join('') +
        '</div>';
    } else if (state.splitMode && state.projectFilter === 'all' && !q) {
      // 分栏「全部」视图下，按项目分组装箱，兼具原生侧栏层级感与清晰边界
      var groupedMap = new Map();
      var groupOrder = [];
      for (var gi = 0; gi < filteredConvs.length && gi < 80; gi++) {
        var gc = filteredConvs[gi];
        var gKey = gc.projectKey || '__standalone__';
        if (!groupedMap.has(gKey)) {
          groupedMap.set(gKey, []);
          groupOrder.push(gKey);
        }
        groupedMap.get(gKey).push(gc);
      }
      convSectionBody = groupOrder.length
        ? '<div class="kwb-split-groups">' +
          groupOrder.map(function (gKey) {
            var list = groupedMap.get(gKey);
            var gp = gKey !== '__standalone__' ? merged.projMap.get(gKey) : null;
            var gLabel = gp ? gp.label : tr('独立会话', 'Standalone');
            var gUsage = gp && gp.usage[winKey] ? gp.usage[winKey] : null;
            return (
              '<div class="kwb-group">' +
              '  <div class="kwb-group-hd" data-act="select-project" data-pk="' + esc(gp ? gp.projectKey : 'all') + '" title="' + esc(tr('点击聚焦此项目', 'Click to filter this project')) + '">' +
              '    <span class="kwb-row" style="gap:6px;min-width:0">' +
              '      <span class="kwb-dot-sm" style="background:' + (gp ? gp.accent : 'var(--muted)') + '"></span>' +
              '      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(gLabel) + '</span>' +
              '    </span>' +
              '    <span class="kwb-muted kwb-tabnum" style="font-size:11px;flex-shrink:0">' +
              (gUsage && gUsage.costUsd > 0 ? fmtCost(gUsage.costUsd) + ' · ' : '') +
              list.length +
              '    </span>' +
              '  </div>' +
              list.map(function (c) { return renderConvRowHtml(c, true); }).join('') +
              '</div>'
            );
          }).join('') +
          '</div>'
        : '<div class="kwb-list"><div class="kwb-empty">' + tr('当前筛选条件下没有匹配的对话', 'No matching conversations') + '</div></div>';
    } else {
      convSectionBody =
        '<div class="kwb-list">' +
        (filteredConvs.length
          ? filteredConvs.slice(0, 80).map(function (c) {
              return renderConvRowHtml(c, state.splitMode && state.projectFilter !== 'all');
            }).join('')
          : '<div class="kwb-empty">' + tr('当前筛选条件下没有匹配的对话', 'No matching conversations') + '</div>') +
        '</div>';
    }

    var searchFocused = shellShadow.activeElement && shellShadow.activeElement.id === 'kwb-search-input';
    var searchSelStart = searchFocused ? shellShadow.activeElement.selectionStart : null;

    var mainBodyHtml = state.splitMode
      ? '<div class="kwb-scroll">' +
        '  <div class="kwb-inner">' +
        '    <div class="kwb-split-controls">' +
        splitProjectStripHtml +
        '      <div class="kwb-search-wrap">' +
        '        <span class="kwb-search-ic">' + SEARCH_ICON_SVG + '</span>' +
        '        <input id="kwb-search-input" class="kwb-input" type="text" value="' + esc(state.search) + '" placeholder="' + esc(tr('搜索对话…', 'Search conversations…')) + '" />' +
        '      </div>' +
        '      <div class="kwb-filter-bar">' +
        '        <button type="button" class="kwb-btn is-sm' + (state.statusFilter === 'all' ? ' is-active' : '') + '" data-act="set-status" data-st="all">' + tr('全部', 'All') + '</button>' +
        '        <button type="button" class="kwb-btn is-sm' + (state.statusFilter === 'running' ? ' is-active' : '') + '" data-act="set-status" data-st="running">' + tr('运行中', 'Running') + '</button>' +
        '        <button type="button" class="kwb-btn is-sm' + (state.statusFilter === 'waiting' ? ' is-active' : '') + '" data-act="set-status" data-st="waiting">' + tr('待确认', 'Waiting') + '</button>' +
        '        <button type="button" class="kwb-btn is-sm' + (state.statusFilter === 'armor' ? ' is-active' : '') + '" data-act="set-status" data-st="armor">' + tr('已启折甲楔', 'SunderWedge') + '</button>' +
        '      </div>' +
        '    </div>' +
        convSectionBody +
        '  </div>' +
        '</div>'
      : '<div class="kwb-scroll">' +
        '  <div class="kwb-inner">' +
        '    <section>' +
        '      <div class="kwb-sec-hdr">' +
        '        <div class="kwb-row">' +
        '          <h2 class="kwb-title">' + tr('项目工作区', 'Projects') + '</h2>' +
        '          <span class="kwb-muted kwb-tabnum">' + activeProjects.length + '</span>' +
        (hiddenProjectCount > 0
          ? '<button type="button" class="kwb-btn is-sm' + (state.showAllProjects ? ' is-active' : '') + '" data-act="toggle-all-projects">' + (state.showAllProjects ? tr('收起空项目', 'Hide empty') : tr('全部 (' + merged.projects.length + ')', 'All (' + merged.projects.length + ')')) + '</button>'
          : '') +
        '        </div>' +
        '        <div class="kwb-seg" title="' + esc(tr('项目卡片用量统计时间范围（与用量面板一致）', 'Project card usage window (synced with Usage Panel)')) + '">' +
        USAGE_WINDOWS.map(function (w) {
          return '<button type="button" data-act="set-window" data-win="' + w.key + '" data-active="' + String(state.usageWindow === w.key) + '">' + esc(winLabel(w)) + '</button>';
        }).join('') +
        '        </div>' +
        '      </div>' +
        '      <div class="kwb-grid-proj">' + projCardsHtml + '</div>' +
        '    </section>' +
        detailStripHtml +
        '    <section>' +
        '      <div class="kwb-sec-hdr">' +
        '        <div class="kwb-row-wrap">' +
        '          <h2 class="kwb-title">' + esc(selectedProj ? tr(selectedProj.label + ' 的对话', selectedProj.label + ' Conversations') : tr('全部对话', 'All Conversations')) + '</h2>' +
        '          <div class="kwb-row" style="gap:2px">' +
        '            <button type="button" class="kwb-btn is-sm' + (state.statusFilter === 'all' ? ' is-active' : '') + '" data-act="set-status" data-st="all">' + tr('全部', 'All') + '</button>' +
        '            <button type="button" class="kwb-btn is-sm' + (state.statusFilter === 'running' ? ' is-active' : '') + '" data-act="set-status" data-st="running">' + tr('运行中', 'Running') + '</button>' +
        '            <button type="button" class="kwb-btn is-sm' + (state.statusFilter === 'waiting' ? ' is-active' : '') + '" data-act="set-status" data-st="waiting">' + tr('待确认', 'Waiting') + '</button>' +
        '            <button type="button" class="kwb-btn is-sm' + (state.statusFilter === 'armor' ? ' is-active' : '') + '" data-act="set-status" data-st="armor">' + tr('已启折甲楔', 'SunderWedge') + '</button>' +
        '          </div>' +
        '        </div>' +
        '        <div class="kwb-row">' +
        '          <div class="kwb-search-wrap" style="width:auto">' +
        '            <span class="kwb-search-ic">' + SEARCH_ICON_SVG + '</span>' +
        '            <input id="kwb-search-input" class="kwb-input" type="text" value="' + esc(state.search) + '" placeholder="' + esc(tr('搜索对话、模型或项目…', 'Search chats, models or projects…')) + '" />' +
        '          </div>' +
        '          <div class="kwb-seg">' +
        '            <button type="button" data-act="set-view" data-view="list" data-active="' + String(state.viewMode === 'list') + '">' + tr('列表', 'List') + '</button>' +
        '            <button type="button" data-act="set-view" data-view="board" data-active="' + String(state.viewMode === 'board') + '">' + tr('看板', 'Board') + '</button>' +
        '          </div>' +
        '        </div>' +
        '      </div>' +
        convSectionBody +
        '    </section>' +
        '  </div>' +
        '</div>';

    var prevScrollEl = shellShadow.querySelector('.kwb-scroll');
    var prevScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;
    var rootEl = shellShadow.querySelector('.kwb-root');
    var resizerTitle = tr('拖动调整工作台宽度', 'Drag to resize workbench width');
    if (!rootEl) {
      shellContainer.innerHTML =
        '<div class="kwb-root is-entering' + (state.splitMode ? ' is-split' : '') + '" style="--tb-h:' + tbH + 'px;--split-w:' + state.splitWidthPx + 'px">' +
        '  <div class="kwb-resizer" data-act="resize-split" title="' + esc(resizerTitle) + '" style="display:' + (state.splitMode ? 'block' : 'none') + '"></div>' +
        '  <div class="kwb-slot-inner" style="display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden"></div>' +
        '</div>';
      rootEl = shellShadow.querySelector('.kwb-root');
      setTimeout(function () {
        if (rootEl) rootEl.classList.remove('is-entering');
      }, 180);
    } else {
      rootEl.classList.toggle('is-split', Boolean(state.splitMode));
      rootEl.style.setProperty('--tb-h', tbH + 'px');
      rootEl.style.setProperty('--split-w', state.splitWidthPx + 'px');
      var resizerEl = rootEl.querySelector('.kwb-resizer');
      if (resizerEl) {
        resizerEl.style.display = state.splitMode ? 'block' : 'none';
        resizerEl.title = resizerTitle;
      }
    }
    var splitFooterHtml = state.splitMode
      ? '<div class="kwb-split-foot">' +
        '  <button type="button" class="kwb-btn is-sm" data-act="expand-panoramic" title="' + esc(tr('返回全景项目工作台 (Esc)', 'Expand to Full Workbench (Esc)')) + '">' + EXPAND_ICON_SVG + '<span>' + tr('全景工作台', 'Full Workbench') + '</span></button>' +
        '  <button type="button" class="kwb-btn is-sm" data-act="mode-chat" title="' + esc(tr('切回原生侧边栏 (Alt+W)', 'Switch to Native Sidebar (Alt+W)')) + '"><span>' + tr('原生侧栏', 'Native Sidebar') + '</span></button>' +
        '</div>'
      : '';

    var innerSlot = rootEl.querySelector('.kwb-slot-inner');
    if (innerSlot) {
      innerSlot.innerHTML =
        topbarHtml +
        mainBodyHtml +
        splitFooterHtml +
        renderPolicyModalHtml(merged.projMap) +
        renderSessionPolicyModalHtml(merged) +
        renderSunderModalHtml() +
        renderDeleteModalHtml();
    }
    var nextScrollEl = shellShadow.querySelector('.kwb-scroll');
    if (nextScrollEl && prevScrollTop > 0) {
      nextScrollEl.scrollTop = prevScrollTop;
    }

    if (searchFocused) {
      var nextInput = shellShadow.getElementById('kwb-search-input');
      if (nextInput) {
        nextInput.focus();
        if (typeof searchSelStart === 'number') nextInput.setSelectionRange(searchSelStart, searchSelStart);
      }
    }
  }

  // ==================== 事件委派 ====================
  topbarShadow.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    if (act === 'mode-chat') setWorkbenchOpen(false);
    else if (act === 'mode-wb') setWorkbenchOpen(true, false);
  });

  shellShadow.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'kwb-search-input') {
      state.search = e.target.value || '';
      renderAll();
    }
  });

  shellShadow.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    var act = el.getAttribute('data-act');
    if (act === 'toggle-auto-route') {
      bridgeApiRequest('/api/workbench/policy', 'POST', { action: 'setGlobalOptions', autoRoute: Boolean(el.checked) })
        .then(function () { showToast(tr('已' + (el.checked ? '开启' : '关闭') + '工作台自动路由', 'Workbench auto-routing ' + (el.checked ? 'enabled' : 'disabled'))); return refreshWorkbenchData({ force: true }); })
        .catch(function (err) { showToast(tr('更新失败：', 'Update failed: ') + err.message); });
    } else if (act === 'toggle-auto-heal') {
      bridgeApiRequest('/api/workbench/policy', 'POST', { action: 'setGlobalOptions', autoHeal: Boolean(el.checked) })
        .then(function () { showToast(tr('已' + (el.checked ? '开启' : '关闭') + '代理离线自动自愈', 'Offline proxy auto-heal ' + (el.checked ? 'enabled' : 'disabled'))); return refreshWorkbenchData({ force: false }); })
        .catch(function (err) { showToast(tr('更新失败：', 'Update failed: ') + err.message); });
    }
  });

  shellShadow.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form) return;
    var formType = form.getAttribute('data-form');
    if (formType === 'conv-policy') {
      e.preventDefault();
      var cid = form.getAttribute('data-cid');
      var mergedForConv = resolveMergedModel();
      var convObj = mergedForConv.conversations.find(function (x) { return x.cascadeId === cid; });
      var modeVal = form.convMode ? form.convMode.value : 'on';
      var frameVal = form.frame ? form.frame.value : 'inherit';
      var gateVal = Boolean(form.probeGate && form.probeGate.checked);
      var cleanVal = Boolean(form.cleanHistory && form.cleanHistory.checked);
      var enabledVal = modeVal === 'inherit' ? null : (modeVal === 'on');
      state.editingConvId = null;
      renderAll();
      bridgeApiRequest('/api/workbench/policy', 'POST', {
        action: 'setSessionOverride',
        conversationId: cid,
        projectKey: convObj ? convObj.projectKey : '',
        replace: true,
        enabled: enabledVal,
        frame: frameVal,
        probeGate: gateVal,
        cleanHistory: cleanVal,
      })
        .then(function (res) {
          showToast(
            res.synced
              ? tr('已保存本会话独立设置并同步至 :50100', 'Saved session policy and synced to :50100')
              : tr('已保存本会话独立设置（待代理在线同步）', 'Saved session policy (pending proxy sync)')
          );
          return refreshWorkbenchData({ force: true });
        })
        .catch(function (err) { showToast(tr('保存失败：', 'Save failed: ') + err.message); });
      return;
    }
    if (formType !== 'policy') return;
    e.preventDefault();
    var pk = form.getAttribute('data-pk');
    var merged = resolveMergedModel();
    var p = merged.projMap.get(pk);
    var pModeVal = form.projMode ? form.projMode.value : 'inherit';
    var payload = {
      action: 'setProjectPolicy',
      projectKey: pk,
      policy: {
        armorMode: pModeVal,
        armorDefault: pModeVal === 'on' ? true : (pModeVal === 'off' ? false : null),
        frame: form.frame ? form.frame.value : 'inherit',
        probeGate: Boolean(form.probeGate && form.probeGate.checked),
        cleanOnBypass: Boolean(form.cleanOnBypass && form.cleanOnBypass.checked),
        label: p ? p.label : '',
      },
    };
    state.editingProjectKey = null;
    renderAll();
    bridgeApiRequest('/api/workbench/policy', 'POST', payload)
      .then(function (res) {
        showToast(
          res.synced
            ? tr('已保存并同步折甲楔路由策略至 :50100', 'Saved & synced SunderWedge policy to :50100')
            : tr('策略已保存（折甲楔代理离线，待恢复后同步）', 'Policy saved (proxy offline; will sync on recovery)')
        );
        return refreshWorkbenchData({ force: true });
      })
      .catch(function (err) { showToast(tr('保存失败：', 'Save failed: ') + err.message); });
  });

  shellShadow.addEventListener('mousedown', function (e) {
    var resizer = e.target && e.target.closest ? e.target.closest('[data-act="resize-split"]') : null;
    if (!resizer) return;
    e.preventDefault();
    var startX = e.clientX;
    var startW = state.splitWidthPx;
    var rootEl = shellShadow.querySelector('.kwb-root');
    if (rootEl) rootEl.classList.add('is-resizing');
    document.documentElement.setAttribute('data-kwb-resizing', '1');
    function onMove(ev) {
      var nextW = Math.max(300, Math.min(Math.floor(window.innerWidth * 0.52), startW + (ev.clientX - startX)));
      state.splitWidthPx = nextW;
      var rEl = shellShadow.querySelector('.kwb-root');
      if (rEl) rEl.style.setProperty('--split-w', nextW + 'px');
      document.documentElement.style.setProperty('--kwb-split-left', nextW + 'px');
    }
    function onUp() {
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', onUp, true);
      var rEl = shellShadow.querySelector('.kwb-root');
      if (rEl) rEl.classList.remove('is-resizing');
      document.documentElement.removeAttribute('data-kwb-resizing');
      activeResizeCleanup = null;
      saveUiPrefs({ splitWidthPx: state.splitWidthPx });
    }
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('mouseup', onUp, true);
    activeResizeCleanup = onUp;
  });

  shellShadow.addEventListener('click', function (e) {
    var target = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!target) return;
    if (target.classList.contains('kwb-modal-bg') && e.target !== target) return;
    var act = target.getAttribute('data-act');
    var merged = resolveMergedModel();

    if (act === 'mode-chat') { setWorkbenchOpen(false); return; }
    if (act === 'expand-panoramic') { state.splitMode = false; ensureSplitHostStyle(); renderAll(); return; }
    if (act === 'refresh-all') { void refreshWorkbenchData({ force: true, showLoading: true }); return; }
    if (act === 'set-window') {
      state.usageWindow = target.getAttribute('data-win') || 'today';
      saveUiPrefs({ usageWindow: state.usageWindow });
      renderAll();
      return;
    }
    if (act === 'set-status') { state.statusFilter = target.getAttribute('data-st') || 'all'; renderAll(); return; }
    if (act === 'set-view') {
      state.viewMode = target.getAttribute('data-view') === 'board' ? 'board' : 'list';
      saveUiPrefs({ viewMode: state.viewMode });
      renderAll();
      return;
    }
    if (act === 'select-project') {
      var pk = target.getAttribute('data-pk') || 'all';
      state.projectFilter = pk !== 'all' && state.projectFilter === pk ? 'all' : pk;
      renderAll();
      return;
    }
    if (act === 'toggle-all-projects') {
      state.showAllProjects = !state.showAllProjects;
      saveUiPrefs({ showAllProjects: state.showAllProjects });
      renderAll();
      return;
    }
    if (act === 'new-conv-global') {
      var selP = state.projectFilter !== 'all' ? merged.projMap.get(state.projectFilter) : null;
      openNewConversationForProject(selP);
      return;
    }
    if (act === 'new-conv-proj') {
      e.stopPropagation();
      openNewConversationForProject(merged.projMap.get(target.getAttribute('data-pk')));
      return;
    }
    if (act === 'toggle-proj-armor') {
      e.stopPropagation();
      var tPk = target.getAttribute('data-pk');
      var tProj = merged.projMap.get(tPk);
      if (!tProj) return;
      var curPMode = resolvePolicyMode(tProj.policy);
      var nextMode = curPMode === 'on' ? 'inherit' : 'on';
      var nextOn = nextMode === 'on';
      var bindMap = {};
      merged.conversations.forEach(function (cv) {
        if (cv.projectKey === tPk) bindMap[cv.cascadeId] = tPk;
      });
      var nextClean = nextOn ? Boolean(tProj.policy && tProj.policy.cleanOnBypass === true) : false;
      bridgeApiRequest('/api/workbench/policy', 'POST', {
        action: 'setProjectPolicy',
        projectKey: tPk,
        policy: Object.assign({}, tProj.policy, {
          armorMode: nextMode,
          armorDefault: nextOn ? true : null,
          cleanOnBypass: nextClean,
          label: tProj.label,
        }),
        sessionProjects: bindMap,
      })
        .then(function (res) {
          showToast(
            tProj.label +
              (nextOn
                ? tr(' 已开启项目全局折甲楔', ' project SunderWedge enabled')
                : tr(' 已恢复跟随全局开关（可按每个会话独立控制）', ' reverted to follow global switch')) +
              (res.synced ? '' : tr('（待代理在线同步）', ' (pending proxy sync)'))
          );
          return refreshWorkbenchData({ force: true });
        })
        .catch(function (err) { showToast(tr('切换失败：', 'Toggle failed: ') + err.message); });
      return;
    }
    if (act === 'edit-proj-policy') {
      e.stopPropagation();
      var epKey = target.getAttribute('data-pk');
      var epObj = merged.projMap.get(epKey);
      if (!epObj) return;
      state.editingProjectKey = epKey;
      renderAll();
      return;
    }
    if (act === 'close-policy-modal') { state.editingProjectKey = null; renderAll(); return; }
    if (act === 'edit-conv-policy') {
      e.stopPropagation();
      state.editingConvId = target.getAttribute('data-cid');
      renderAll();
      return;
    }
    if (act === 'close-conv-policy-modal') { state.editingConvId = null; renderAll(); return; }
    if (act === 'reset-conv-policy') {
      e.stopPropagation();
      var rCid = target.getAttribute('data-cid');
      var rConv = merged.conversations.find(function (x) { return x.cascadeId === rCid; });
      state.editingConvId = null;
      renderAll();
      bridgeApiRequest('/api/workbench/policy', 'POST', {
        action: 'setSessionOverride',
        conversationId: rCid,
        projectKey: rConv ? rConv.projectKey : '',
        clear: true,
        cleanHistory: false,
      })
        .then(function () {
          showToast(tr('本会话已恢复默认路由策略', 'Session routing policy reset to default'));
          return refreshWorkbenchData({ force: true });
        })
        .catch(function (err) { showToast(tr('重置失败：', 'Reset failed: ') + err.message); });
      return;
    }
    if (act === 'open-sunder-modal') {
      state.sunderModalOpen = true;
      renderAll();
      void refreshWorkbenchData({ force: true, includeLayers: true });
      return;
    }
    if (act === 'close-sunder-modal') { state.sunderModalOpen = false; renderAll(); return; }
    if (act === 'sunder-inspect' || act === 'sunder-ensure' || act === 'sunder-sync-all') {
      state.sunderActionBusy = true;
      renderAll();
      var sAct = act === 'sunder-ensure' ? 'ensure' : act === 'sunder-sync-all' ? 'syncAll' : 'inspect';
      var sBindings = {};
      merged.conversations.forEach(function (cv) { if (cv.projectKey) sBindings[cv.cascadeId] = cv.projectKey; });
      bridgeApiRequest('/api/workbench/sunder', 'POST', { action: sAct, force: true, sessionProjects: sBindings })
        .then(function (res) {
          if (res.proxy) state.backend.sunder.proxy = res.proxy;
          if (res.layers) state.backend.sunder.layers = res.layers;
          showToast(
            sAct === 'ensure'
              ? (res.ok ? tr('折甲楔全层巡检并自愈完成', 'SunderWedge stack inspection & heal complete') : tr('自愈未拉起，请检查本机折甲楔安装', 'Auto-heal did not start proxy; check SunderWedge installation'))
              : sAct === 'syncAll'
                ? tr('已全量同步项目策略至 :50100', 'Synced all project policies to :50100')
                : tr('7 层体检状态已更新', '7-layer health status refreshed')
          );
        })
        .catch(function (err) { showToast(tr('操作失败：', 'Action failed: ') + err.message); })
        .finally(function () { state.sunderActionBusy = false; renderAll(); });
      return;
    }
    if (act === 'cycle-conv-armor') {
      e.stopPropagation();
      var cId = target.getAttribute('data-cid');
      var conv = merged.conversations.find(function (x) { return x.cascadeId === cId; });
      if (!conv) return;
      var isOv = conv.armorSource === 'session';
      var nextVal = isOv ? null : !conv.armorEnabled;
      bridgeApiRequest('/api/workbench/policy', 'POST', {
        action: 'setSessionOverride',
        conversationId: cId,
        projectKey: conv.projectKey,
        enabled: nextVal,
        clear: nextVal === null && !(conv.sessionPolicy && (conv.sessionPolicy.ovFrame !== 'inherit' || conv.sessionPolicy.ovProbeGate === false || conv.sessionPolicy.cleanHistory)),
      })
        .then(function () {
          showToast(
            nextVal === null
              ? tr('已恢复跟随上级默认策略', 'Reverted to parent default policy')
              : tr('本会话已独立切换为：' + (nextVal ? '折甲楔' : '原生直通'), 'Session override set to: ' + (nextVal ? 'SunderWedge' : 'Direct'))
          );
          return refreshWorkbenchData({ force: true });
        })
        .catch(function (err) { showToast(tr('切换失败：', 'Toggle failed: ') + err.message); });
      return;
    }
    if (act === 'ask-delete-project') {
      e.stopPropagation();
      var dpKey = target.getAttribute('data-pk');
      var dpObj = merged.projMap.get(dpKey);
      if (!dpObj) return;
      var dpConvs = merged.conversations.filter(function (cv) { return cv.projectKey === dpKey; });
      state.pendingDelete = {
        kind: 'project',
        projectKey: dpObj.projectKey,
        hostProjectId: dpObj.hostProjectId || '',
        label: dpObj.label || dpObj.projectKey,
        workspacePath: dpObj.workspacePath || '',
        sessionCount: dpConvs.length,
        runningCount: dpConvs.filter(function (cv) { return cv.isRunning || cv.isWaiting; }).length,
        conversationIds: dpConvs.map(function (cv) { return cv.cascadeId; }),
      };
      renderAll();
      return;
    }
    if (act === 'ask-delete-conv') {
      e.stopPropagation();
      var dcId = target.getAttribute('data-cid');
      var dcObj = merged.conversations.find(function (x) { return x.cascadeId === dcId; });
      if (!dcObj) return;
      var dcProj = merged.projMap.get(dcObj.projectKey);
      state.pendingDelete = {
        kind: 'conversation',
        cascadeId: dcObj.cascadeId,
        title: dcObj.title || dcObj.cascadeId.slice(0, 8),
        projectKey: dcObj.projectKey || '',
        projectLabel: dcProj ? dcProj.label : tr('独立会话', 'Standalone'),
        isRunning: Boolean(dcObj.isRunning),
        isWaiting: Boolean(dcObj.isWaiting),
      };
      renderAll();
      return;
    }
    if (act === 'close-delete-modal') {
      if (!state.deleteBusy) {
        state.pendingDelete = null;
        renderAll();
      }
      return;
    }
    if (act === 'confirm-delete') {
      void executePendingDelete();
      return;
    }
    if (act === 'open-conv') {
      var openCid = target.getAttribute('data-cid');
      var openConv = merged.conversations.find(function (x) { return x.cascadeId === openCid; });
      if (openConv) void openConversationInSplit(openConv);
    }
  });

  // ==================== 顶栏与全局热键挂载 ====================
  function ensureMounted() {
    if (isDestroyed) return;
    if (document.body && !shellHost.isConnected) {
      document.body.appendChild(shellHost);
    }
    var topLeftAnchor = findTopLeftControlsAnchor();
    if (topLeftAnchor) {
      if (topbarHost.parentElement !== topLeftAnchor) {
        topbarHost.style.marginLeft = '6px';
        topLeftAnchor.appendChild(topbarHost);
      }
    } else {
      var tb = document.querySelector('[class*="@container/titlebar"]');
      if (tb && tb.firstElementChild && topbarHost.parentElement !== tb.firstElementChild) {
        topbarHost.style.marginLeft = '6px';
        tb.firstElementChild.appendChild(topbarHost);
      }
    }
    readHostSnapshot();
    renderAll();
    requestAnimationFrame(function () { syncSwitchThumb(true); });
  }

  function onKeyDown(e) {
    if (isDestroyed) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'w' || e.key === 'W')) {
      e.preventDefault();
      setWorkbenchOpen(!state.open, false);
    } else if (e.key === 'Escape' && state.open) {
      if (state.pendingDelete) {
        if (!state.deleteBusy) {
          state.pendingDelete = null;
          renderAll();
        }
      } else if (state.editingProjectKey) {
        state.editingProjectKey = null;
        renderAll();
      } else if (state.editingConvId) {
        state.editingConvId = null;
        renderAll();
      } else if (state.sunderModalOpen) {
        state.sunderModalOpen = false;
        renderAll();
      } else if (state.splitMode) {
        state.splitMode = false;
        ensureSplitHostStyle();
        renderAll();
      } else {
        setWorkbenchOpen(false);
      }
    }
  }

  function onThemeChange() {
    syncThemeAttrs();
  }

  function onWindowResize() {
    if (state.open && state.splitMode) ensureSplitHostStyle();
  }

  function onStageActivate(e) {
    if (isDestroyed || !state.open) return;
    if (e && e.detail && e.detail.source === 'kuromi-suite') {
      setWorkbenchOpen(false);
    }
  }

  function onHostDocClick(e) {
    if (isDestroyed || !state.open) return;
    var el = e.target && e.target.closest ? e.target.closest('[data-testid="sidebar-toggle"]') : null;
    if (el) {
      setWorkbenchOpen(false);
    }
  }

  function onHostRouteMaybeSettings() {
    if (isDestroyed || !state.open) return;
    if (String(location.search || '').indexOf('settingsOpen=true') >= 0) {
      setWorkbenchOpen(false);
    }
  }

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('kurogravity:theme-change', onThemeChange);
  window.addEventListener('resize', onWindowResize);
  window.addEventListener('agy:stage-activate', onStageActivate);
  window.addEventListener('popstate', onHostRouteMaybeSettings);
  document.addEventListener('click', onHostDocClick, true);
  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
    document.fonts.ready.then(function () { if (!isDestroyed) syncSwitchThumb(false); }).catch(function () {});
  }

  var domObserver = new MutationObserver(function () {
    if (isDestroyed) return;
    if (state.open && String(location.search || '').indexOf('settingsOpen=true') >= 0) {
      setWorkbenchOpen(false);
    }
    if (!topbarHost.isConnected || !shellHost.isConnected) {
      if (mountTimer) clearTimeout(mountTimer);
      mountTimer = setTimeout(ensureMounted, 120);
    }
  });
  if (document.body) domObserver.observe(document.body, { childList: true, subtree: true });

  var lastHostLang = isHostUiChinese() ? 'zh' : 'en';
  function onHostAttrChange() {
    syncThemeAttrs();
    var nextLang = isHostUiChinese() ? 'zh' : 'en';
    if (nextLang !== lastHostLang) {
      lastHostLang = nextLang;
      renderAll();
    }
  }
  var themeObserver = new MutationObserver(onHostAttrChange);
  if (document.documentElement) {
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['lang', 'class', 'data-kuromi-theme-preset', 'data-color-scheme'],
    });
  }

  ensureMounted();
  void refreshWorkbenchData({ force: false });
  pollTimer = setInterval(function () {
    if (isDestroyed || document.hidden) return;
    if (state.open) {
      void refreshWorkbenchData({ force: false });
    } else {
      readHostSnapshot();
      var running = state.host.conversations.filter(function (c) { return c.isRunning; }).length;
      syncThemeAttrs();
      renderTopbarSwitch(running);
    }
  }, 4500);

  window[GLOBAL_KEY] = {
    version: VERSION,
    enabled: true,
    isOpen: function () { return state.open; },
    openWorkbench: function () { setWorkbenchOpen(true, false); },
    closeWorkbench: function () { setWorkbenchOpen(false); },
    toggleWorkbench: function () { setWorkbenchOpen(!state.open, false); },
    refresh: function () { return refreshWorkbenchData({ force: true }); },
    destroy: function () {
      isDestroyed = true;
      if (pollTimer) clearInterval(pollTimer);
      if (mountTimer) clearTimeout(mountTimer);
      if (toastTimer) clearTimeout(toastTimer);
      if (closeAnimTimer) clearTimeout(closeAnimTimer);
      if (activeResizeCleanup) activeResizeCleanup();
      if (switchResizeObserver) {
        try { switchResizeObserver.disconnect(); } catch (_) {}
        switchResizeObserver = null;
      }
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('kurogravity:theme-change', onThemeChange);
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('agy:stage-activate', onStageActivate);
      window.removeEventListener('popstate', onHostRouteMaybeSettings);
      document.removeEventListener('click', onHostDocClick, true);
      domObserver.disconnect();
      themeObserver.disconnect();
      state.open = false;
      state.splitMode = false;
      ensureSplitHostStyle();
      if (topbarHost.isConnected) topbarHost.remove();
      if (shellHost.isConnected) shellHost.remove();
      delete window[GLOBAL_KEY];
    },
  };
})();
