/**
 * @fileoverview Standalone decoupled Metric Matrix Widget (`MetricMatrixWidget.js`).
 * Renders 1..4 user-selected telemetry cells dynamically via `metricRegistry.js`.
 */

import { defineComponent } from '../../core/component.js';
import {
  h,
  patchAttr,
  patchClasses,
  patchKeyedList,
  patchStyleVar,
  patchText,
} from '../../core/domPatch.js';
import { createSvgIcon, patchSvgIcon } from '../../icons/SvgIcon.js';
import { formatMsCompact } from '../../core/formatters.js';
import { getEffectiveLocale, t } from '../../i18n/index.js';
import { resolveOverviewMetricCell } from '../../registries/metricRegistry.js';
import {
  normalizeClientOverviewMetrics,
  resolveScopedConversation,
} from '../../store/telemetryStore.js';
import { uiStore } from '../../store/uiStore.js';

export const MetricMatrixWidget = defineComponent({
  name: 'MetricMatrixWidget',
  setup({ props }) {
    const getCtxAgentId =
      typeof props?.getCtxAgentId === 'function'
        ? props.getCtxAgentId
        : () => uiStore.getState().ctxInspectorAgentId;
    const matrixEl = h('section', {
      className: 'telemetry-matrix',
      'aria-label': t('module.metrics'),
      'data-cols': '4',
    });
    patchStyleVar(matrixEl, '--matrix-cols', '4');

    const wfTitleEl = h('span', { className: 'wm-gw-wf-title', text: '' });
    const wfMetaEl = h('span', { className: 'wm-gw-wf-meta text-mono', text: '' });
    const segPlugin = h('div', { className: 'wm-gw-seg seg-plugin' });
    const segProxy = h('div', { className: 'wm-gw-seg seg-proxy' });
    const segUpstream = h('div', { className: 'wm-gw-seg seg-upstream' });
    const segThink = h('div', { className: 'wm-gw-seg seg-think' });
    const segStream = h('div', { className: 'wm-gw-seg seg-stream' });
    const wfItemsEl = h('div', { className: 'wm-gw-wf-items' });
    const waterfallCardEl = h(
      'div',
      { className: 'wm-gw-waterfall-card', hidden: true },
      [
        h('div', { className: 'wm-gw-wf-head' }, [wfTitleEl, wfMetaEl]),
        h('div', { className: 'wm-gw-wf-bar' }, [
          segPlugin,
          segProxy,
          segUpstream,
          segThink,
          segStream,
        ]),
        wfItemsEl,
      ]
    );
    const rootWrapEl = h('div', { className: 'telemetry-matrix-wrap' }, [
      matrixEl,
      waterfallCardEl,
    ]);
    let lastWfSig = '';

    function createMetricCellNode() {
      const labelSpan = h('span', { text: '—' });
      const iconSvg = createSvgIcon('pulse', { size: 11 });
      const valueEl = h('strong', { className: 'cell-value', text: '—' });
      const subEl = h('span', { className: 'cell-sub', text: '—' });
      const el = h('div', { className: 'matrix-cell' }, [
        h('div', { className: 'cell-label' }, [labelSpan, iconSvg]),
        valueEl,
        subEl,
      ]);
      return {
        el,
        refs: { labelSpan, iconSvg, valueEl, subEl },
      };
    }

    function update({ data } = {}) {
      patchAttr(matrixEl, 'aria-label', t('module.metrics'));
      const metricKeys = normalizeClientOverviewMetrics(data?.settings?.overviewMetrics);
      const colCount = Math.max(1, Math.min(4, metricKeys.length));
      patchAttr(matrixEl, 'data-cols', String(colCount));
      patchStyleVar(matrixEl, '--matrix-cols', String(colCount));

      const { hasSubagents, scopedConv, ctxAgent } = resolveScopedConversation(
        data,
        'all',
        getCtxAgentId()
      );
      const active = scopedConv || data?.activeConversation || {};
      const ctx = ctxAgent?.context || active.context || {};
      const quotas = data?.quotas || {};
      const settings = data?.settings || {};
      const locale = getEffectiveLocale();

      const cells = metricKeys.map((key) =>
        resolveOverviewMetricCell(key, {
          active,
          ctx,
          quotas,
          settings,
          hasSubagents,
        })
      );

      patchKeyedList(matrixEl, cells, {
        keyFn: (cell) => cell.key,
        sigFn: (cell) =>
          `${locale}:${cell.key}:${cell.label}:${cell.icon}:${cell.isPulsing}:${cell.valueClass}:${cell.valueText}:${cell.subClass}:${cell.subText}`,
        createRow: createMetricCellNode,
        updateRow: (refs, cell) => {
          patchText(refs.labelSpan, cell.label);
          patchSvgIcon(refs.iconSvg, cell.icon);
          refs.iconSvg.setAttribute('width', String(cell.iconSize));
          refs.iconSvg.setAttribute('height', String(cell.iconSize));
          patchClasses(refs.iconSvg, { 'is-pulsing': Boolean(cell.isPulsing) });
          patchAttr(refs.valueEl, 'class', cell.valueClass);
          patchText(refs.valueEl, cell.valueText);
          patchAttr(refs.subEl, 'class', cell.subClass);
          patchText(refs.subEl, cell.subText);
        },
      });

      // 渲染最近一轮折甲楔 + 代理 + 上游 + 思考 + 流式 5 段耗时归因卡片
      const ag = data?.agarmorProxy;
      const perf = ag?.perf;
      let latestMatchedStep = null;
      const stepList = Array.isArray(active?.recentSteps) ? active.recentSteps : [];
      for (let i = stepList.length - 1; i >= 0; i--) {
        if (stepList[i]?.gwTiming) {
          latestMatchedStep = stepList[i];
          break;
        }
      }
      const turn = latestMatchedStep?.gwTiming || perf?.lastTurn || null;
      if (!ag?.alive || !turn || !(Number(turn.totalMs) > 0)) {
        patchAttr(waterfallCardEl, 'hidden', true);
        lastWfSig = '';
      } else {
        const pluginMs = Math.max(0, Number(turn.pluginOverheadMs || 0));
        const proxyMs = Math.max(0, Number(turn.proxyConnectMs || 0));
        const upMs = Math.max(0, Number(turn.upstreamTtfbMs || 0));
        const thinkMs = Math.max(0, Number(turn.thinkingMs || 0));
        const streamMs = Math.max(0, Number(turn.streamMs || 0));
        const outTok = Math.max(0, Number(latestMatchedStep?.outputTokens || 0));
        const wfSig = `${locale}:${turn.at || 0}:${pluginMs}:${proxyMs}:${upMs}:${thinkMs}:${streamMs}:${outTok}:${perf?.keepAliveHitPct ?? ''}`;
        patchAttr(waterfallCardEl, 'hidden', false);
        if (wfSig !== lastWfSig) {
          lastWfSig = wfSig;
          const sumMs = Math.max(1, pluginMs + proxyMs + upMs + thinkMs + streamMs);
          const pct = (v) => `${Math.max(v > 0 ? 1.5 : 0, (v / sumMs) * 100).toFixed(1)}%`;
          segPlugin.style.width = pct(pluginMs);
          segProxy.style.width = pct(proxyMs);
          segUpstream.style.width = pct(upMs);
          segThink.style.width = pct(thinkMs);
          segStream.style.width = pct(streamMs);

          const pluginPct = Math.round((pluginMs / sumMs) * 100);
          const reuseTag =
            perf?.samples > 0
              ? ` · ${t('armor.perfReuseRate', { pct: perf.keepAliveHitPct ?? 0 })}`
              : '';
          patchText(
            wfTitleEl,
            latestMatchedStep
              ? `#${latestMatchedStep.stepIndex ?? ''} ${t('armor.perfTitle')}`
              : t('armor.perfTitle')
          );
          patchText(
            wfMetaEl,
            `${t('armor.perfPlugin')} ${formatMsCompact(pluginMs)} (${pluginPct}%)${reuseTag}`
          );

          const shapeMs = Math.max(0, Number(turn.shapeMs || 0));
          const gateMs = Math.max(0, Number(turn.gateBufferMs || 0));
          const pluginSub =
            turn.lane === 'inject-fast-tool' || turn.lane === 'native-bypass'
              ? `${formatMsCompact(pluginMs)} (直通)`
              : `${formatMsCompact(pluginMs)} (整${shapeMs}ms/门${formatMsCompact(gateMs)})`;
          const proxySub = turn.reusedSocket
            ? '0ms (复用)'
            : `${formatMsCompact(proxyMs)}`;
          const trueTpsText =
            outTok >= 8 && streamMs >= 150
              ? ` · 实速 ${(outTok / (streamMs / 1000)).toFixed(0)}t/s`
              : '';

          const makeChip = (dotCls, label, val) =>
            h('span', { className: 'wm-gw-wf-chip' }, [
              h('span', { className: `wm-gw-dot ${dotCls}` }),
              h('span', { className: 'wm-gw-chip-k', text: label }),
              h('strong', { className: 'wm-gw-chip-v text-mono', text: val }),
            ]);

          wfItemsEl.replaceChildren(
            makeChip('seg-plugin', '折甲楔', pluginSub),
            makeChip('seg-proxy', '代理', proxySub),
            makeChip('seg-upstream', '预填', formatMsCompact(upMs)),
            makeChip('seg-think', '思考', formatMsCompact(thinkMs)),
            makeChip('seg-stream', '流式', `${formatMsCompact(streamMs)}${trueTpsText}`)
          );
        }
      }
    }

    // Initialize default 4-cell skeleton so hover/overview has zero initial height jump
    update({ data: null });

    return {
      el: rootWrapEl,
      refs: { update },
    };
  },
});
