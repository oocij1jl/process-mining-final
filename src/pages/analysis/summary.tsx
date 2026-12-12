/**
 * Per-mode "question + key result" strip for the Process Explorer and the
 * collapsible graph help. Every number is read from an engine DTO; this file
 * only selects the most relevant one to show first.
 */
import { useState, type ReactNode } from 'react';
import type { Metric } from '../../contracts';
import { useAnalysis } from '../../state/analysis';
import { useStore } from '../../state/store';
import type { AnalysisMode } from '../../state/types';
import { fmtInstant, fmtMinutes, fmtNumber, fmtShare, fmtValue, plural, resourceLabel } from '../../lib/format';
import { kpiName } from '../../lib/kpiCatalog';
import { cx } from '../../components/ui';
import { roleLabel } from './graphs';
import { Icon } from '../../components/icons';
import type { GapType } from './graphs';
import { rankedMeasurements, type PerfStat } from './perfInterp';

const STAT_WORD: Record<PerfStat, string> = { meanMin: 'mean', medianMin: 'median', p95Min: 'P95', maxMin: 'maximum' };

/** Festival rework KPIs (engine definitions) per process. */
const FESTIVAL_REWORK_KPI: Record<string, string> = {
  stage: 'stage_recheck_rate',
  equipment: 'equipment_inspection_rework_rate',
};

export type ReworkView = 'festival' | 'generic';
export type HandoverView = 'roles' | 'resources';

/** Display names that keep the two rework measures apart (V04 audit A-3). */
export const REWORK_LABEL: Record<ReworkView, string> = {
  festival: 'Festival rework rule',
  generic: 'Same-step repeat rate (generic)',
};

export function festivalReworkKpiId(festival: boolean, processKey: string): string | undefined {
  return festival ? FESTIVAL_REWORK_KPI[processKey] : undefined;
}

export function ModeSummary({
  mode,
  question,
  guide,
  perfMetric,
  perfStat = 'meanMin',
  reworkView,
  handoverView,
  onPickEdge,
  onPickHandoff,
  onPickRoleHandoff,
  onPickVariant,
}: {
  mode: AnalysisMode;
  question: string;
  guide: { label: string; text: string };
  perfMetric: GapType;
  perfStat?: PerfStat;
  reworkView: ReworkView;
  handoverView: HandoverView;
  onPickEdge: (from: string, to: string) => void;
  onPickHandoff: (from: string, to: string) => void;
  onPickRoleHandoff: (from: string, to: string) => void;
  onPickVariant: (id: string) => void;
}) {
  const { dfg, performance, variants, activityEvidence, resources, kpis, selectedTraces, performanceInterpretation } = useAnalysis();
  const interp = performanceInterpretation?.status === 'ok' ? performanceInterpretation.data : null;
  const { state } = useStore();
  const festival = !!state.dataset?.festival;
  const processKey = state.view.processKey ?? '';
  const metrics: readonly Metric[] = kpis?.status === 'ok' ? kpis.data : [];

  let result: ReactNode = null;
  if (mode === 'frequency' && dfg?.status === 'ok') {
    const top = [...dfg.data.edges].filter((e) => e.from !== e.to).sort((a, b) => b.count - a.count)[0];
    result = (
      <>
        <span>{plural(selectedTraces.length, 'case')} · {plural(dfg.data.nodes.length, 'activity', 'activities')} · {plural(dfg.data.edges.length, 'transition')}.</span>
        {top && (
          <span>
            {' '}Most frequent transition{' '}
            <Link onClick={() => onPickEdge(top.from, top.to)}>{top.from} → {top.to}</Link>
            <span> ({top.count.toLocaleString('en-US')}×).</span>
          </span>
        )}
      </>
    );
  } else if (mode === 'performance' && interp) {
    // Engine ranking for the selected statistic (V04 §16): eligible measurements only, sufficient support first.
    const top = rankedMeasurements(interp, perfMetric).slice(0, 3);
    const service = rankedMeasurements(interp, 'service')[0];
    const spans = interp.measurements.filter((m) => m.metricType === perfMetric && m.investigation.reason === 'normal_performance_span' && m.statistics.n > 0);
    result = (
      <>
        {top.length ? (
          <>
            <span>Longest {STAT_WORD[perfStat]} {perfMetric === 'matched_gap' ? 'waits before the next start' : 'times between steps'}: </span>
            {top.map((m, i) => (
              <span key={m.id}>
                {i > 0 && <span> · </span>}
                <Link onClick={() => onPickEdge(m.from, m.to!)}>{m.from} → {m.to}</Link> <b>{fmtMinutes(m.statistics[perfStat])}</b>{' '}
                <span className="text-slate-500">(n={m.statistics.n}{m.support === 'low' ? ', low support' : ''})</span>
              </span>
            ))}
            <span>. Places to investigate, not proven causes.</span>
          </>
        ) : (
          <span>No eligible transition for this time measure in the current scope.</span>
        )}
        {service && (
          <span className="text-slate-600"> Service time to review: {service.from} <b>{fmtMinutes(service.statistics[perfStat])}</b> (n={service.statistics.n}).</span>
        )}
        {spans.length > 0 && (
          <span className="text-slate-500"> {spans.map((m) => `${m.from} → ${m.to}`).join(', ')} is the recorded performance itself: neutral colour, not ranked.</span>
        )}
      </>
    );
  } else if (mode === 'performance' && performance?.status === 'ok' && dfg?.status === 'ok') {
    const onMap = new Set(dfg.data.edges.map((e) => `${e.from}\u0000${e.to}`));
    const gaps = performance.data.gaps.filter((g) => g.metricType === perfMetric && g.to !== undefined && g.from !== g.to && onMap.has(`${g.from}\u0000${g.to}`));
    const supported = gaps.filter((g) => g.n >= 3);
    const top = [...(supported.length ? supported : gaps)].sort((a, b) => b.meanMin - a.meanMin).slice(0, 3);
    result = top.length ? (
      <>
        <span>Longest average {perfMetric === 'matched_gap' ? 'waits before the next start' : 'times between steps'}: </span>
        {top.map((g, i) => (
          <span key={`${g.from}>${g.to}`}>
            {i > 0 && <span> · </span>}
            <Link onClick={() => onPickEdge(g.from, g.to!)}>{g.from} → {g.to}</Link> <b>{fmtMinutes(g.meanMin)}</b> <span className="text-slate-500">(n={g.n})</span>
          </span>
        ))}
        {!supported.length && <span> (low support)</span>}
        <span>. Places to investigate, not proven causes.</span>
        <span className="text-slate-500"> Engine interpretation pending: this ranking still includes every transition.</span>
      </>
    ) : (
      <span>No measured transition for this time measure in the current scope.</span>
    );
  } else if (mode === 'variants' && variants?.status === 'ok') {
    const sorted = [...variants.data].sort((a, b) => b.count - a.count);
    const main = sorted[0];
    result = main ? (
      <>
        <span>{plural(sorted.length, 'distinct path')}. The </span>
        <Link onClick={() => onPickVariant(main.id)}>main path</Link>
        <span> covers <b>{fmtShare(main.share)}</b> of cases ({plural(main.count, 'case')}, {main.activities.length} steps)</span>
        {sorted.length > 1 && <span>; the next one covers {fmtShare(sorted[1]!.share)}</span>}
        <span>.</span>
      </>
    ) : (
      <span>No variants in this scope.</span>
    );
  } else if (mode === 'rework') {
    const kpiId = festivalReworkKpiId(festival, processKey);
    const kpi = kpiId ? metrics.find((m) => m.id === kpiId) : undefined;
    const ae = activityEvidence?.status === 'ok' ? activityEvidence.data : null;
    const festivalPart = kpi && kpi.value !== null && (
      <span className={cx(reworkView === 'festival' ? 'text-slate-900' : 'text-slate-500')}>
        {kpiName(kpi.id)} (Festival rule): <b>{fmtValue(kpi.value, kpi.unit)}</b> · {kpi.caseKeys.length} of {kpi.n} cases.
      </span>
    );
    const genericPart = ae && (
      <span className={cx(!festivalPart || reworkView === 'generic' ? 'text-slate-900' : 'text-slate-500')}>
        Same-step repeat rate (generic): <b>{ae.repeatRatePct === null ? 'N/A' : `${fmtNumber(ae.repeatRatePct, 1)}%`}</b> · {ae.repeatedCaseKeys.length} of {ae.discoveredCases} cases.
      </span>
    );
    result = (
      <>
        {festivalPart}
        {festivalPart && genericPart && <span> </span>}
        {genericPart}
        {!festivalPart && !genericPart && <span>Repeated activities are highlighted in amber on the map.</span>}
        {festivalPart && genericPart && <span className="text-slate-500"> The map highlights the measure chosen on the right.</span>}
      </>
    );
  } else if (mode === 'handover' && resources?.status === 'ok') {
    const ra = resources.data;
    const rh = ra.roleHandoffs;
    if (handoverView === 'roles' && rh) {
      const total = rh.withinRoleCount + rh.crossRoleCount;
      const top = [...rh.handoffs].filter((h) => h.kind === 'cross_role').sort((a, b) => b.count - a.count)[0];
      result = (
        <>
          <span>{total.toLocaleString('en-US')} hand-overs between roles: <b>{rh.crossRoleCount.toLocaleString('en-US')}</b> across roles, {rh.withinRoleCount.toLocaleString('en-US')} within a role{rh.unclassifiedCount ? `, ${rh.unclassifiedCount.toLocaleString('en-US')} more without a role` : ''}.</span>
          {top && (
            <span>
              {' '}Most frequent across roles:{' '}
              <Link onClick={() => onPickRoleHandoff(top.from, top.to)}>{roleLabel(top.from)} → {roleLabel(top.to)}</Link>
              <span> ({top.count.toLocaleString('en-US')}×).</span>
            </span>
          )}
        </>
      );
    } else {
      const total = ra.handoffs.reduce((s, h) => s + h.count, 0);
      const top = [...ra.handoffs].sort((a, b) => b.count - a.count)[0];
      result = ra.resources.length ? (
        <>
          <span>{total.toLocaleString('en-US')} hand-overs between {plural(ra.resources.length, 'resource')}.</span>
          {top && (
            <span>
              {' '}Most frequent:{' '}
              <Link onClick={() => onPickHandoff(top.from, top.to)}>{resourceLabel(top.from)} → {resourceLabel(top.to)}</Link>
              <span> ({top.count}×).</span>
            </span>
          )}
        </>
      ) : (
        <span>This log has no resource column, so hand-overs cannot be shown.</span>
      );
    }
  } else if (mode === 'patterns') {
    result = <span>Alternative next steps, loops and overlaps found in the recorded sequences. Pick one on the right to highlight it.</span>;
  } else if (mode === 'replay') {
    const first = selectedTraces.length ? Math.min(...selectedTraces.map((t) => t.events[0]?.timestampMs ?? Infinity)) : null;
    const last = selectedTraces.length ? Math.max(...selectedTraces.map((t) => t.events.at(-1)?.timestampMs ?? -Infinity)) : null;
    result = first !== null && last !== null && Number.isFinite(first) && Number.isFinite(last) ? (
      <span>
        {plural(selectedTraces.length, 'case')} recorded from {fmtInstant(first)} to {fmtInstant(last)}. Press <b>Play</b> below; box badges show how many cases sit on each step.
      </span>
    ) : null;
  }

  const [guideOpen, setGuideOpen] = useState(() => sessionStorage.getItem('pp.graphHelp') === 'open');
  const toggleGuide = () => {
    const v = !guideOpen;
    setGuideOpen(v);
    try {
      sessionStorage.setItem('pp.graphHelp', v ? 'open' : 'closed');
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="border-b border-slate-100 bg-brand-50/40 px-3 py-2 text-[13px] leading-snug">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-semibold text-brand-800">{question}</span>
        {/* Keyed per view: switching views replaces the whole subtree instead of patching text nodes,
            which browser translation tools may have rewritten. */}
        <span key={`${mode}|${perfMetric}|${perfStat}|${reworkView}|${handoverView}|${interp ? 'v04' : 'legacy'}`} className="min-w-0 flex-1 text-slate-700">{result}</span>
        <button
          type="button"
          onClick={toggleGuide}
          aria-expanded={guideOpen}
          className="inline-flex shrink-0 items-center gap-1 self-center rounded-md px-1.5 py-0.5 text-[12px] font-medium text-brand-700 hover:bg-brand-100/60"
        >
          <Icon name="info" className="h-3.5 w-3.5" />
          <span>{guideOpen ? 'Hide guide' : 'How to read'}</span>
        </button>
      </div>
      {guideOpen && (
        <p className="mt-1.5 rounded-md bg-white/80 px-2.5 py-1.5 text-[12px] leading-relaxed text-slate-600 ring-1 ring-slate-200">
          <b className="font-semibold text-slate-800">{guide.label}.</b> <span>{guide.text}</span>
        </p>
      )}
    </div>
  );
}

function Link({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="font-semibold text-brand-700 underline decoration-brand-300 underline-offset-2 hover:decoration-brand-600">
      {children}
    </button>
  );
}
