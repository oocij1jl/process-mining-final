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
import { Icon } from '../../components/icons';
import type { GapType } from './graphs';

/** Festival rework KPIs (engine definitions) per process. */
const FESTIVAL_REWORK_KPI: Record<string, string> = {
  stage: 'stage_recheck_rate',
  equipment: 'equipment_inspection_rework_rate',
};

export function ModeSummary({
  mode,
  question,
  perfMetric,
  onPickEdge,
  onPickHandoff,
  onPickVariant,
}: {
  mode: AnalysisMode;
  question: string;
  perfMetric: GapType;
  onPickEdge: (from: string, to: string) => void;
  onPickHandoff: (from: string, to: string) => void;
  onPickVariant: (id: string) => void;
}) {
  const { dfg, performance, variants, activityEvidence, resources, kpis, selectedTraces } = useAnalysis();
  const { state } = useStore();
  const festival = !!state.dataset?.festival;
  const processKey = state.view.processKey ?? '';
  const metrics: readonly Metric[] = kpis?.status === 'ok' ? kpis.data : [];

  let result: ReactNode = null;
  if (mode === 'frequency' && dfg?.status === 'ok') {
    const top = [...dfg.data.edges].filter((e) => e.from !== e.to).sort((a, b) => b.count - a.count)[0];
    result = (
      <>
        {plural(selectedTraces.length, 'case')} · {plural(dfg.data.nodes.length, 'activity', 'activities')} · {plural(dfg.data.edges.length, 'transition')}.
        {top && (
          <>
            {' '}Most frequent transition{' '}
            <Link onClick={() => onPickEdge(top.from, top.to)}>{top.from} → {top.to}</Link> ({top.count.toLocaleString('en-US')}×).
          </>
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
        Longest average {perfMetric === 'matched_gap' ? 'waits before the next start' : 'times between steps'}:{' '}
        {top.map((g, i) => (
          <span key={`${g.from}>${g.to}`}>
            {i > 0 && ' · '}
            <Link onClick={() => onPickEdge(g.from, g.to!)}>{g.from} → {g.to}</Link> <b>{fmtMinutes(g.meanMin)}</b> <span className="text-slate-500">(n={g.n})</span>
          </span>
        ))}
        {!supported.length && ' (low support)'}. Places to investigate, not proven causes.
      </>
    ) : (
      <>No measured transition for this time measure in the current scope.</>
    );
  } else if (mode === 'variants' && variants?.status === 'ok') {
    const sorted = [...variants.data].sort((a, b) => b.count - a.count);
    const main = sorted[0];
    result = main ? (
      <>
        {plural(sorted.length, 'distinct path')}. The <Link onClick={() => onPickVariant(main.id)}>main path</Link> covers <b>{fmtShare(main.share)}</b> of cases ({plural(main.count, 'case')}, {main.activities.length} steps)
        {sorted.length > 1 && <>; the next one covers {fmtShare(sorted[1]!.share)}</>}.
      </>
    ) : (
      <>No variants in this scope.</>
    );
  } else if (mode === 'rework') {
    const kpiId = festival ? FESTIVAL_REWORK_KPI[processKey] : undefined;
    const kpi = kpiId ? metrics.find((m) => m.id === kpiId) : undefined;
    const ae = activityEvidence?.status === 'ok' ? activityEvidence.data : null;
    result = (
      <>
        {kpi && kpi.value !== null && (
          <>
            <b>{kpiName(kpi.id)}: {fmtValue(kpi.value, kpi.unit)}</b> ({kpi.caseKeys.length} of {kpi.n} cases; Festival rule — {kpi.definition.replace(/\.$/, '')}).{' '}
          </>
        )}
        {ae ? (
          <>
            {kpi ? 'Same activity recorded twice in one case: ' : 'Cases where the same activity is recorded more than once: '}
            <b>{ae.repeatRatePct === null ? 'N/A' : `${fmtNumber(ae.repeatRatePct, 1)}%`}</b> ({ae.repeatedCaseKeys.length} of {ae.discoveredCases}).
          </>
        ) : (
          !kpi && <>Repeated activities are highlighted in amber on the map.</>
        )}
      </>
    );
  } else if (mode === 'handover' && resources?.status === 'ok') {
    const ra = resources.data;
    const total = ra.handoffs.reduce((s, h) => s + h.count, 0);
    const top = [...ra.handoffs].sort((a, b) => b.count - a.count)[0];
    result = ra.resources.length ? (
      <>
        {total.toLocaleString('en-US')} hand-overs between {plural(ra.resources.length, 'resource')}.
        {top && (
          <>
            {' '}Most frequent: <Link onClick={() => onPickHandoff(top.from, top.to)}>{resourceLabel(top.from)} → {resourceLabel(top.to)}</Link> ({top.count}×).
          </>
        )}
      </>
    ) : (
      <>This log has no resource column, so hand-overs cannot be shown.</>
    );
  } else if (mode === 'patterns') {
    result = <>Alternative next steps, loops and overlaps found in the recorded sequences. Pick one on the right to highlight it.</>;
  } else if (mode === 'replay') {
    const first = selectedTraces.length ? Math.min(...selectedTraces.map((t) => t.events[0]?.timestampMs ?? Infinity)) : null;
    const last = selectedTraces.length ? Math.max(...selectedTraces.map((t) => t.events.at(-1)?.timestampMs ?? -Infinity)) : null;
    result = first !== null && last !== null && Number.isFinite(first) && Number.isFinite(last) ? (
      <>
        {plural(selectedTraces.length, 'case')} recorded from {fmtInstant(first)} to {fmtInstant(last)}. Press <b>Play</b> below; box badges show how many cases sit on each step.
      </>
    ) : null;
  }

  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-slate-100 bg-brand-50/40 px-3 py-2 text-[13px] leading-snug">
      <span className="font-semibold text-brand-800">{question}</span>
      {result && <span className="min-w-0 flex-1 text-slate-700">{result}</span>}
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

/** Help note in the corner of the graph; can be collapsed so it never hides the map. */
export function GraphHelp({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(() => sessionStorage.getItem('pp.graphHelp') !== 'closed');
  const toggle = (v: boolean) => {
    setOpen(v);
    try {
      sessionStorage.setItem('pp.graphHelp', v ? 'open' : 'closed');
    } catch {
      /* ignore */
    }
  };
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => toggle(true)}
        className="absolute right-3 top-3 z-10 grid h-7 w-7 place-items-center rounded-full bg-white text-slate-500 shadow-sm ring-1 ring-slate-200 hover:text-brand-700"
        aria-label="How to read this view"
        title="How to read this view"
      >
        <Icon name="info" className="h-4 w-4" />
      </button>
    );
  }
  return (
    <div className="absolute right-3 top-3 z-10 flex max-w-xs items-start gap-2 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11.5px] leading-snug text-slate-600 shadow-sm ring-1 ring-slate-200">
      <span>
        <b className="font-semibold text-slate-800">{label}.</b> {text}
      </span>
      <button type="button" onClick={() => toggle(false)} className="-mr-1 shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Hide help">
        <Icon name="x" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
