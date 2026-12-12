/**
 * Festival cross-process overview. Each process keeps its own traces and
 * engine KPIs; this page only places them side by side. Stage ↔ Equipment
 * evidence is a lookup of recorded festival_id + performance_id values (no
 * merged traces, no causal claims, no audience-to-performer matching).
 */
import { ReadinessCrossTab } from './festival/Readiness';
import { useMemo, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Metric, ThroughputBucket, Trace } from '../contracts';
import type { FestivalReadinessLink } from '../v03-contracts';
import { callEngine } from '../adapters/engineAdapter';
import { useAnalysis } from '../state/analysis';
import { currentWorkspaceKey, useStore } from '../state/store';
import type { AnalysisMode, PageId } from '../state/types';
import { FESTIVAL_PROCESS_INFO, THROUGHPUT_METRIC_ID } from '../festival/adapter';
import { caseLabel, fmtInstant, fmtTime, fmtValue, plural, processLabel, VIEWER_TIMEZONE } from '../lib/format';
import { kpiName } from '../lib/kpiCatalog';
import { RequireData } from '../components/layout';
import { Badge, Button, Card, EmptyState, EngineGate, InfoTip, Input, Notice, PageHeader, cx } from '../components/ui';

const PROCESSES = ['stage', 'audience', 'equipment'] as const;

export function FestivalPage({ navigate }: { navigate: (p: PageId) => void }) {
  const { state } = useStore();
  return (
    <div>
      <PageHeader
        phase="Featured case study · synthetic data"
        title="Festival Operations Overview"
        subtitle="Stage, Audience and Equipment of a fictional festival. Each process is analysed separately; Stage ↔ Equipment links come only from recorded festival and performance IDs."
      />
      <RequireData navigate={navigate}>
        {!state.dataset?.festival ? (
          <EmptyState icon="music" title="This overview is for the Festival case study" action={<Button variant="primary" onClick={() => navigate('overview')}>Choose the Festival sample</Button>}>
            Load the Festival sample (or turn Festival rules on for a log with stage, audience and equipment processes).
          </EmptyState>
        ) : (
          <Content navigate={navigate} />
        )}
      </RequireData>
    </div>
  );
}

/** The three headline KPIs, one per process (engine IDs). */
const HEADLINE: { process: string; id: string; evidence: 'min' | 'all'; evidenceLabel: string }[] = [
  { process: 'stage', id: 'stage_on_time_rate', evidence: 'min', evidenceLabel: 'not ready on time' },
  { process: 'audience', id: 'audience_queue_wait_mean', evidence: 'all', evidenceLabel: 'measured entries' },
  { process: 'equipment', id: 'equipment_on_time_rate', evidence: 'min', evidenceLabel: 'not ready on time' },
];
/** Supporting KPIs shown below the headline (engine IDs). */
const SUPPORTING: { process: string; id: string }[] = [
  { process: 'stage', id: 'stage_recheck_rate' },
  { process: 'stage', id: 'stage_preparation_mean' },
  { process: 'audience', id: 'audience_entry_elapsed_mean' },
  { process: 'audience', id: 'audience_manual_verification_rate' },
  { process: 'equipment', id: 'equipment_lead_time_mean' },
  { process: 'equipment', id: 'equipment_substitution_rate' },
  { process: 'equipment', id: 'equipment_inspection_rework_rate' },
];

type Go = (process: string, page: PageId, mode?: AnalysisMode, findingRule?: string) => void;

function Content({ navigate }: { navigate: (p: PageId) => void }) {
  const { api, allTraces, kpiContextFor } = useAnalysis();
  const { state, dispatch } = useStore();
  const byProcess = useMemo(() => {
    const m = new Map<string, Trace[]>();
    for (const t of allTraces) m.set(t.processType, [...(m.get(t.processType) ?? []), t]);
    return m;
  }, [allTraces]);
  const kpisFor = useMemo(() => {
    const out = new Map<string, ReturnType<typeof callEngine<'getKPIs'>>>();
    for (const p of PROCESSES) {
      const traces = byProcess.get(p);
      if (traces?.length) out.set(p, callEngine(api, 'getKPIs', traces, kpiContextFor(p, traces)));
    }
    return out;
  }, [api, byProcess, kpiContextFor]);
  const metric = (p: string, id: string): Metric | undefined => {
    const r = kpisFor.get(p);
    return r?.status === 'ok' ? r.data.find((m) => m.id === id) : undefined;
  };
  // Targets saved in Design/Monitor for each whole-process workspace (no date filter). Only these are judged.
  const targetStatus = (p: string, id: string): 'met' | 'breached' | 'unknown' | null => {
    const key = currentWorkspaceKey(state.dataset, { ...state.view, processKey: p, dateFrom: '', dateTo: '' });
    const targets = key ? state.workspaces[key]?.targets.filter((t) => t.metricId === id) ?? [] : [];
    const r = kpisFor.get(p);
    if (!targets.length || r?.status !== 'ok') return null;
    const ev = callEngine(api, 'evaluateTargets', r.data, targets);
    return ev.status === 'ok' ? ev.data.find((e) => e.metricId === id)?.status ?? null : null;
  };
  const go: Go = (p, page, mode, findingRule) => {
    dispatch({
      type: 'SET_VIEW',
      view: { processKey: p, dateFrom: '', dateTo: '', ...(mode ? { analysisMode: mode } : {}), ...(mode && findingRule ? { analysisFocus: { mode, findingRule } } : {}) },
    });
    navigate(page);
  };
  const audienceKpis = kpisFor.get('audience');
  const throughput = audienceKpis?.status === 'ok' ? audienceKpis.data.find((m) => m.id === THROUGHPUT_METRIC_ID) : undefined;

  return (
    <div className="space-y-5">
      <section>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-[17px] font-semibold tracking-tight text-slate-900">What are the main operational problems?</h2>
          <span className="text-xs text-slate-500">All cases of each process · synthetic data · values computed by the analysis engine</span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {HEADLINE.map((h) => (
            <HeadlineKpi key={h.id} spec={h} m={metric(h.process, h.id)} target={targetStatus(h.process, h.id)} go={go} />
          ))}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <KeyFindings metric={metric} go={go} />
        <Card title="Supporting measures" subtitle="Context for the headline numbers. No target is set unless shown.">
          <ul className="divide-y divide-slate-100">
            {SUPPORTING.map(({ process, id }) => {
              const m = metric(process, id);
              if (!m) return null;
              return (
                <li key={id} className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
                  <span className="min-w-0">
                    <span className="text-slate-700">{kpiName(id)}</span>
                    <span className="ml-1.5 text-[11px] text-slate-400">{processLabel(process, true).split(' ')[0]}</span>
                  </span>
                  <span className="shrink-0 font-semibold tabular text-slate-900" title={m.definition}>
                    {fmtValue(m.value, m.unit)}
                    <span className="ml-1 text-[11px] font-normal text-slate-400">n={m.n}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Card
        title="Audience entries completed over time"
        subtitle={throughput ? `Per day of recording (${throughput.definition.split('.')[0]}). Days are shown separately; nights without recording are not counted as zero throughput.` : 'From the engine’s Festival audience throughput KPI'}
      >
        {throughput?.buckets?.length ? <ThroughputByDay buckets={throughput.buckets} /> : (
          <p className="text-[13px] text-slate-500">N/A — no audience throughput series for the loaded data{throughput?.reason ? `: ${throughput.reason}` : '.'}</p>
        )}
      </Card>

      <LinkExplorer stage={byProcess.get('stage') ?? []} equipment={byProcess.get('equipment') ?? []} />
      <ReadinessCrossTab allStage={byProcess.get('stage') ?? []} allEquipment={byProcess.get('equipment') ?? []} />

      <div className="grid gap-4 lg:grid-cols-3">
        {PROCESSES.map((p) => {
          const traces = byProcess.get(p) ?? [];
          const info = FESTIVAL_PROCESS_INFO[p]!;
          return (
            <Card key={p} title={processLabel(p, true)} subtitle={`One case = ${info.caseMeaning}`} actions={traces.length ? <Button size="sm" variant="subtle" iconRight="arrowRight" onClick={() => go(p, 'analysis', 'frequency')}>Process map</Button> : undefined}>
              <div className="text-[12.5px] text-slate-500">{plural(traces.length, 'case')} · {info.boundary}</div>
              <p className="mt-1 text-[11.5px] leading-snug text-slate-500">{info.question}</p>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function HeadlineKpi({ spec, m, target, go }: { spec: (typeof HEADLINE)[number]; m: Metric | undefined; target: 'met' | 'breached' | 'unknown' | null; go: Go }) {
  const { dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const evidence = spec.evidence === 'min' ? m?.problemCaseKeys?.min ?? null : m?.caseKeys ?? null;
  const rate = m?.unit === '%';
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-start justify-between gap-2">
        <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-500">{kpiName(spec.id)}</div>
        {target === 'met' ? <Badge tone="green">target met</Badge> : target === 'breached' ? <Badge tone="red">target missed</Badge> : target === 'unknown' ? <Badge>target N/A</Badge> : <span className="text-[11px] text-slate-400">no target set</span>}
      </div>
      <div className="mt-1 text-[32px] font-semibold leading-tight tracking-tight text-slate-900 tabular">{m ? fmtValue(m.value, m.unit) : 'N/A'}</div>
      <div className="text-[12.5px] text-slate-600">
        {!m ? 'Not returned for the loaded data.' : rate ? (
          <>{m.caseKeys.length} of {plural(m.n, spec.process === 'stage' ? 'performance' : 'request')} · {processLabel(spec.process, true)}</>
        ) : (
          <>mean over {plural(m.n, 'entry', 'entries')} · {processLabel(spec.process, true)}</>
        )}
      </div>
      {m && <p className="mt-1 text-[11.5px] leading-snug text-slate-400">{m.definition}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
        {evidence && evidence.length > 0 && (
          <Button size="sm" variant="secondary" icon="table" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? 'Hide cases' : `${evidence.length} ${spec.evidenceLabel}`}
          </Button>
        )}
        <Button size="sm" variant="ghost" iconRight="arrowRight" onClick={() => go(spec.process, 'analysis', 'performance')}>Performance map</Button>
      </div>
      {open && evidence && (
        <div className="pp-scroll mt-2 flex max-h-32 flex-wrap gap-1 overflow-auto">
          {evidence.map((k) => (
            <button key={k} type="button" onClick={() => dispatch({ type: 'SET_VIEW', view: { selectedCaseKey: k } })} className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[11px] text-brand-700 hover:bg-brand-50">
              {caseLabel(k)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Key findings: observed facts stated from the engine KPIs, each with the question
 * to investigate and a direct link to the view that holds the evidence. Wording is
 * observational — no cause is claimed and no target is assumed.
 */
function KeyFindings({ metric, go }: { metric: (p: string, id: string) => Metric | undefined; go: Go }) {
  const stage = metric('stage', 'stage_on_time_rate');
  const recheck = metric('stage', 'stage_recheck_rate');
  const wait = metric('audience', 'audience_queue_wait_mean');
  const equip = metric('equipment', 'equipment_on_time_rate');
  const items: { key: string; tone: 'red' | 'amber' | 'brand' | 'green'; fact: ReactNode; ask: string; link: string; onClick: () => void }[] = [];
  if (stage?.value != null) {
    const late = stage.problemCaseKeys?.min?.length ?? stage.n - stage.caseKeys.length;
    items.push({
      key: 'stage', tone: 'red',
      fact: <><b>{fmtValue(stage.value, '%')}</b> of performances were ready by their scheduled start — {late} of {stage.n} were not.</>,
      ask: 'Which preparation steps take longest before Stage Ready?',
      link: 'Stage readiness evidence', onClick: () => go('stage', 'analysis', 'performance', 'stage_readiness'),
    });
  }
  if (recheck?.value != null) {
    items.push({
      key: 'recheck', tone: 'amber',
      fact: <><b>{fmtValue(recheck.value, '%')}</b> of performances ({recheck.caseKeys.length} of {recheck.n}) needed a technical recheck or a repeated check.</>,
      ask: 'Where does the check → troubleshooting → recheck loop occur?',
      link: 'Stage rework', onClick: () => go('stage', 'analysis', 'rework', 'rework'),
    });
  }
  if (wait?.value != null) {
    items.push({
      key: 'wait', tone: 'brand',
      fact: <>Visitors waited <b>{fmtValue(wait.value, wait.unit)}</b> on average in the entry queue ({plural(wait.n, 'entry', 'entries')}).</>,
      ask: 'Would a 4th ticket lane shorten the queue on each day? (modeled, not observed)',
      link: 'What-if: gates 3 → 4', onClick: () => go('audience', 'refine'),
    });
  }
  if (equip?.value != null) {
    const late = equip.problemCaseKeys?.min?.length ?? equip.n - equip.caseKeys.length;
    items.push({
      key: 'equip', tone: 'green',
      fact: <><b>{fmtValue(equip.value, '%')}</b> of equipment requests were ready by the deadline; {late} of {equip.n} were late.</>,
      ask: 'Do late requests share a type, a substitution or a late request time?',
      link: 'Equipment delays', onClick: () => go('equipment', 'analysis', 'performance', 'slow_transition'),
    });
  }
  return (
    <Card title="Key findings" subtitle="Observed in the synthetic log. Each finding is a place to investigate, not a proven cause.">
      {items.length ? (
        <ol className="space-y-2">
          {items.map((it, i) => (
            <li key={it.key} className="flex gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
              <span className={cx('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold text-white', it.tone === 'red' ? 'bg-red-500' : it.tone === 'amber' ? 'bg-amber-500' : it.tone === 'green' ? 'bg-emerald-600' : 'bg-brand-600')}>{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] leading-snug text-slate-800">{it.fact}</p>
                <p className="mt-0.5 text-[12px] text-slate-500"><span className="font-medium">Investigate:</span> {it.ask}</p>
              </div>
              <Button size="sm" variant="subtle" iconRight="arrowRight" className="self-center" onClick={it.onClick}>{it.link}</Button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[13px] text-slate-500">No Festival KPIs were returned for the loaded data.</p>
      )}
    </Card>
  );
}

const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });

/** One small chart per recorded day; the empty span between days is not drawn. */
function ThroughputByDay({ buckets }: { buckets: ThroughputBucket[] }) {
  const days = useMemo(() => {
    const by = new Map<string, ThroughputBucket[]>();
    for (const b of buckets) {
      const k = dayKeyFmt.format(new Date(b.startMs));
      by.set(k, [...(by.get(k) ?? []), b]);
    }
    // Trim leading/trailing empty buckets of each day (outside the recorded period of that day).
    return [...by.entries()]
      .map(([k, bs]) => {
        const first = bs.findIndex((b) => b.count > 0);
        const last = bs.length - 1 - [...bs].reverse().findIndex((b) => b.count > 0);
        return { key: k, buckets: first === -1 ? [] : bs.slice(first, last + 1) };
      })
      .filter((d) => d.buckets.length);
  }, [buckets]);
  const max = Math.max(1, ...buckets.map((b) => b.count));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {days.map((d) => {
        const total = d.buckets.reduce((s, b) => s + b.count, 0);
        return (
          <div key={d.key} className="min-w-0">
            <div className="mb-1 flex items-baseline justify-between text-[12.5px]">
              <span className="font-semibold text-slate-800">{dayFmt.format(new Date(d.buckets[0]!.startMs))}</span>
              <span className="text-slate-500 tabular">{fmtTime(d.buckets[0]!.startMs)}–{fmtTime(d.buckets.at(-1)!.endMs)} · {plural(total, 'entry', 'entries')} completed</span>
            </div>
            <div className="h-44">
              <ResponsiveContainer>
                <BarChart data={d.buckets} margin={{ left: -16, right: 8, top: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="startMs" tickFormatter={(v: number) => fmtTime(v)} tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} domain={[0, max]} tick={{ fontSize: 11 }} />
                  <Tooltip labelFormatter={(v) => `${fmtInstant(Number(v))} (bucket start)`} formatter={(v) => [v, 'Completed entries']} />
                  <Bar dataKey="count" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      })}
      <p className="text-[11px] text-slate-500 md:col-span-2">Times in your browser timezone ({VIEWER_TIMEZONE}). Each bar = entries completed in that time bucket at the recorded gate.</p>
    </div>
  );
}

const LINK_STATUS: Record<FestivalReadinessLink['linkStatus'], string> = {
  linked: 'linked',
  missing_key: 'no festival/performance ID',
  missing_stage: 'no matching performance',
  ambiguous_stage: 'performance ID not unique',
  stage_scope_unavailable: 'stage cases unavailable',
};

/** Stage ↔ Equipment readiness evidence from the engine (V03_CONTRACT §3B). */
function LinkExplorer({ stage, equipment }: { stage: Trace[]; equipment: Trace[] }) {
  const { api, kpiContextFor, traceByKey } = useAnalysis();
  const { dispatch } = useStore();
  const [q, setQ] = useState('');
  const [selRaw, setSel] = useState<string | null>(null);
  const config = useMemo(() => (equipment.length ? kpiContextFor('equipment', equipment).festival : undefined), [equipment, kpiContextFor]);
  const result = useMemo(
    () => (config && equipment.length ? callEngine(api, 'getFestivalReadinessLinks', equipment, config, 'equipment') : null),
    [api, config, equipment],
  );
  if (!stage.length || !equipment.length || !result) {
    return (
      <Card title="Stage ↔ Equipment readiness">
        <p className="text-[13px] text-slate-500">N/A — the log needs both stage and equipment cases to compare readiness.</p>
      </Card>
    );
  }
  return (
    <Card
      title="Stage ↔ Equipment readiness"
      subtitle="Equipment requests paired with their performance by festival_id + performance_id (engine linkage; ambiguous IDs are not paired). Shown side by side — no cause is implied."
      actions={<Input className="!w-48 !py-1 text-xs" placeholder="Search performance" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search performance" />}
    >
      <EngineGate result={result}>
        {(links) => {
          const groups = new Map<string, FestivalReadinessLink[]>();
          for (const l of links) {
            const k = l.linkStatus === 'linked' && l.stageCaseKey ? l.stageCaseKey : `__${l.linkStatus}`;
            groups.set(k, [...(groups.get(k) ?? []), l]);
          }
          const statusCounts = links.reduce<Record<string, number>>((acc, l) => ({ ...acc, [l.linkStatus]: (acc[l.linkStatus] ?? 0) + 1 }), {});
          const perfs = [...groups.entries()].filter(([k]) => !k.startsWith('__'));
          const shown = perfs.filter(([k, ls]) => !q || (ls[0]!.performanceId ?? caseLabel(k)).toLowerCase().includes(q.toLowerCase())).slice(0, 80);
          // Preselect a performance with late equipment so the comparison is visible at once.
          const sel = selRaw ?? perfs.find(([, ls]) => ls.some((l) => l.equipmentOnTime === false))?.[0] ?? perfs[0]?.[0] ?? null;
          const cur = sel ? groups.get(sel) ?? null : null;
          const stageTrace = sel && !sel.startsWith('__') ? traceByKey.get(sel) : undefined;
          const traces = cur ? [...(stageTrace ? [stageTrace] : []), ...cur.map((l) => traceByKey.get(l.equipmentCaseKey)).filter((t): t is Trace => !!t)] : [];
          const marks = cur ? cur.flatMap((l) => [l.stageDeadlineMs, l.equipmentDeadlineMs].filter((v): v is number => v !== null)) : [];
          const lo = traces.length ? Math.min(...traces.map((t) => t.events[0]!.timestampMs), ...marks) : 0;
          const hi = traces.length ? Math.max(...traces.map((t) => t.events.at(-1)!.timestampMs), ...marks) : 1;
          const pos = (ms: number) => `${((ms - lo) / Math.max(1, hi - lo)) * 100}%`;
          const onTime = (v: boolean | null) => (v === null ? <Badge>N/A</Badge> : v ? <Badge tone="green">on time</Badge> : <Badge tone="red">late</Badge>);
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5 text-xs">
                <span className="text-slate-500">{plural(links.length, 'equipment request')}:</span>
                {Object.entries(statusCounts).map(([k, n]) => (
                  <button key={k} type="button" onClick={() => k !== 'linked' && setSel(`__${k}`)} className="cursor-pointer">
                    <Badge tone={k === 'linked' ? 'green' : 'amber'}>{n} {LINK_STATUS[k as FestivalReadinessLink['linkStatus']]}</Badge>
                  </button>
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
                <ul className="pp-scroll max-h-96 space-y-1 overflow-auto">
                  {shown.map(([k, ls]) => (
                    <li key={k}>
                      <button type="button" onClick={() => setSel(k)} className={cx('flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[13px]', sel === k ? 'border-brand-400 bg-brand-50' : 'border-slate-200 hover:bg-slate-50')}>
                        <span className="font-mono">{ls[0]!.performanceId ?? caseLabel(k)}</span>
                        <span className="flex gap-1">
                          <Badge tone="violet">{ls.length} eq.</Badge>
                          {ls.some((l) => l.equipmentOnTime === false) && <Badge tone="red">late eq.</Badge>}
                          {ls[0]!.stageOnTime === false && <Badge tone="amber">stage late</Badge>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div>
                  {!cur ? (
                    <p className="text-[13px] text-slate-500">Choose a performance to compare its stage readiness with its equipment readiness.</p>
                  ) : sel!.startsWith('__') ? (
                    <div className="space-y-2">
                      <div className="text-[13px] font-semibold text-slate-800">{plural(cur.length, 'request')}: {LINK_STATUS[cur[0]!.linkStatus]}</div>
                      <p className="text-[12px] text-slate-500">These requests are not paired with a stage performance, so no stage comparison is shown (N/A, not zero).</p>
                      <ul className="pp-scroll max-h-72 space-y-1 overflow-auto">
                        {cur.map((l) => (
                          <li key={l.equipmentCaseKey}>
                            <button type="button" className="flex w-full justify-between rounded-md border border-slate-200 px-2.5 py-1 text-left text-[12.5px] hover:bg-slate-50" onClick={() => dispatch({ type: 'SET_VIEW', view: { selectedCaseKey: l.equipmentCaseKey } })}>
                              <span className="font-mono">{caseLabel(l.equipmentCaseKey)}</span>
                              <span className="text-slate-500">performance {l.performanceId ?? '—'}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-[13px]">
                        <b>{cur[0]!.performanceId}</b>
                        <span className="text-slate-500">festival {cur[0]!.festivalId ?? 'N/A'}</span>
                        <span className="text-slate-500">· stage ready</span>
                        {onTime(cur[0]!.stageOnTime)}
                        <InfoTip>Stage deadline = scheduled_start. Equipment deadline = {cur[0]!.equipmentDeadlineSource === 'required_ready_at' ? 'required_ready_at' : 'linked Stage Setup start'}. On time = ready at or before the deadline.</InfoTip>
                      </div>
                      {traces.map((t) => {
                        const l = cur.find((x) => x.equipmentCaseKey === t.caseKey);
                        const deadline = l ? l.equipmentDeadlineMs : cur[0]!.stageDeadlineMs;
                        const ready = l ? l.equipmentReady : cur[0]!.stageReady;
                        return (
                          <div key={t.caseKey}>
                            <div className="mb-0.5 flex items-center justify-between gap-2 text-[12px]">
                              <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => dispatch({ type: 'SET_VIEW', view: { selectedCaseKey: t.caseKey } })}>
                                {processLabel(t.processType, true)} · {caseLabel(t.caseKey)}
                              </button>
                              <span className="flex items-center gap-1.5 text-slate-500 tabular">
                                ready {ready ? fmtTime(ready.timestampMs) : 'N/A'}
                                {deadline !== null && <> · deadline {fmtTime(deadline)}</>}
                                {l && onTime(l.equipmentOnTime)}
                              </span>
                            </div>
                            <div className="relative h-6 rounded bg-slate-100">
                              <div className={cx('absolute top-1 h-4 rounded', t.processType === 'stage' ? 'bg-brand-400' : 'bg-violet-400')} style={{ left: pos(t.events[0]!.timestampMs), width: `calc(${pos(t.events.at(-1)!.timestampMs)} - ${pos(t.events[0]!.timestampMs)} + 2px)` }} />
                              {ready && <span title={`Ready ${fmtInstant(ready.timestampMs)}`} className="absolute top-0 h-6 w-1 rounded bg-emerald-600" style={{ left: pos(ready.timestampMs) }} />}
                              {deadline !== null && <span title={`Deadline ${fmtInstant(deadline)}`} className="absolute -top-0.5 h-7 w-0.5 bg-red-500" style={{ left: pos(deadline) }} />}
                            </div>
                          </div>
                        );
                      })}
                      <div className="flex justify-between text-[11px] text-slate-500 tabular"><span>{fmtInstant(lo)}</span><span className="flex items-center gap-2"><span className="inline-block h-2 w-1 bg-emerald-600" /> ready <span className="inline-block h-2 w-0.5 bg-red-500" /> deadline</span><span>{fmtInstant(hi)}</span></div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        }}
      </EngineGate>
    </Card>
  );
}
