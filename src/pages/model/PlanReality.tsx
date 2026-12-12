/**
 * Plan vs Reality (V04_CONTRACT §8). Two separate, explicitly configured
 * comparisons:
 *  1. Reference model vs observed transitions — the engine's getBpmnComparison
 *     (observedTransitions / allowedTaskRelations are v0.4 additive fields).
 *  2. Planned timestamps vs recorded markers — the engine's getScheduleComparison,
 *     only for attribute/activity pairs the user names. Nothing is guessed from
 *     attribute names, BPMN DI coordinates or first/last events.
 * The UI only selects, counts rows and formats engine values.
 */
import { Fragment, useMemo, useState } from 'react';
import type { Lifecycle } from '../../contracts';
import type { BpmnComparison } from '../../v03-contracts';
import type { BpmnObservedTransition, ScheduleComparison, ScheduleComparisonOptions } from '../../v04-contracts';
import { callEngine, hasCapability, V04_PENDING_MESSAGE, type EngineResult } from '../../adapters/engineAdapter';
import { useAnalysis } from '../../state/analysis';
import { useStore, useWorkspace } from '../../state/store';
import type { ParsedBpmnProcess } from '../../lib/bpmn';
import { downloadCSV } from '../../lib/files';
import { caseLabel, fmtInstant, fmtNumber, plural } from '../../lib/format';
import { Badge, Button, Card, EngineGate, Notice, Segmented, Select, Table, Td, Th, Unavailable, cx } from '../../components/ui';
import { CaseKeyList } from '../../components/cases';

/** A model the observed transitions can be compared with (As-is reference, To-be revision or reference To-be). */
export interface ComparableModel { id: string; label: string; name: string | null; proc: ParsedBpmnProcess | null; toBe: boolean }

const STATUS_LABEL: Record<BpmnObservedTransition['status'], { label: string; tone: 'green' | 'amber' | 'neutral' | 'violet' }> = {
  allowed: { label: 'allowed by the model', tone: 'green' },
  not_allowed: { label: 'not allowed directly', tone: 'amber' },
  skipped: { label: 'not checked (unmapped)', tone: 'neutral' },
  unsupported: { label: 'not checked (model structure)', tone: 'violet' },
};

const REASON_LABEL: Record<NonNullable<BpmnObservedTransition['reason']>, string> = {
  unmapped_source: 'source activity has no task',
  unmapped_destination: 'target activity has no task',
  unmapped_both: 'neither activity has a task',
  unsupported_elements: 'model uses elements outside the checked subset',
  unsupported_structure: 'model structure outside the checked subset',
};

export function PlanReality({ models, onOpenMapping }: { models: ComparableModel[]; onOpenMapping: () => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const current = models.find((m) => m.id === pick) ?? models[0] ?? null;
  return (
    <div className="space-y-3">
      <Notice tone="neutral">
        Two separate checks: <b>model vs log</b> compares directly observed transitions with the reference model’s direct task relations, and <b>plan vs actual</b> compares planned timestamps you choose with recorded steps. Neither is a conformance fitness score, a violation verdict or an effect estimate.
      </Notice>
      {models.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-slate-600">
          <span>Compare the log with</span>
          <Segmented size="sm" value={current?.id ?? ''} onChange={setPick} ariaLabel="Model to compare" options={models.map((m) => ({ id: m.id, label: m.label }))} />
        </div>
      )}
      {current?.toBe && (
        <Notice tone="info">
          This is a To-be model. Transitions it does not allow describe how past behaviour differs from the new design; they are not violations and say nothing about the effect of the change.
        </Notice>
      )}
      <ModelVsLog key={current?.id ?? 'none'} proc={current?.proc ?? null} modelName={current?.name ?? null} onOpenMapping={onOpenMapping} />
      <ScheduleCheck />
    </div>
  );
}

function ModelVsLog({ proc, modelName, onOpenMapping }: { proc: ParsedBpmnProcess | null; modelName: string | null; onOpenMapping: () => void }) {
  const { api, selectedTraces } = useAnalysis();
  const ws = useWorkspace();
  const [filter, setFilter] = useState<BpmnObservedTransition['status'] | 'all'>('all');
  const taskIds = useMemo(() => new Set(proc?.reference.nodes.filter((n) => n.kind === 'task').map((n) => n.id) ?? []), [proc]);
  const overrides = (ws?.bpmnOverrides ?? []).filter((o) => o.taskId === null || taskIds.has(o.taskId));
  const available = hasCapability(api, 'getBpmnComparison');
  const res = useMemo(
    () => (proc && available ? callEngine(api, 'getBpmnComparison', selectedTraces, proc.reference, overrides) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, available, proc, selectedTraces, JSON.stringify(overrides)],
  );
  if (!proc) return <Card title="Model vs log"><p className="text-[13px] text-slate-500">Load a reference model (and pick its process in Activity mapping when it has several pools).</p></Card>;
  if (!available) return <Unavailable fn="getBpmnComparison" title="Model comparison is not available in this build" />;
  if (!res) return null;
  if (res.status !== 'ok') return <EngineGate result={res}>{() => null}</EngineGate>;
  const cmp = res.data;
  const taskName = (id: string | null) => (id ? proc.reference.nodes.find((n) => n.id === id)?.name || id : '—');
  return (
    <Card
      title="Model vs log: observed transitions"
      subtitle={`${modelName ?? 'Reference'}${proc.name ? ` · ${proc.name}` : ''} · ${cmp.mappedActivityCount} of ${cmp.discoveredActivityCount} activities mapped`}
      actions={<button type="button" className="text-xs font-medium text-brand-700 hover:underline" onClick={onOpenMapping}>Activity mapping →</button>}
      bodyClassName="p-0"
    >
      {cmp.observedTransitions ? (
        <ObservedTable cmp={cmp} rows={cmp.observedTransitions} filter={filter} onFilter={setFilter} taskName={taskName} />
      ) : (
        <div className="space-y-2 p-4">
          <Notice tone="info">
            The per-transition status table (allowed / not allowed / not checked for every observed transition) comes with the v0.4 comparison fields, which this engine build does not return yet. The existing check is shown below.
          </Notice>
          <LegacyDeviations cmp={cmp} />
        </div>
      )}
      {cmp.allowedTaskRelations && <AllowedRelations cmp={cmp} taskName={taskName} />}
    </Card>
  );
}

function ObservedTable({
  cmp, rows, filter, onFilter, taskName,
}: {
  cmp: BpmnComparison;
  rows: BpmnObservedTransition[];
  filter: BpmnObservedTransition['status'] | 'all';
  onFilter: (f: BpmnObservedTransition['status'] | 'all') => void;
  taskName: (id: string | null) => string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const by = (s: BpmnObservedTransition['status']) => rows.filter((r) => r.status === s);
  const shown = filter === 'all' ? rows : by(filter);
  const sum = (rs: BpmnObservedTransition[]) => rs.reduce((n, r) => n + r.count, 0);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5 text-[12.5px]">
        <FilterChip on={filter === 'all'} onClick={() => onFilter('all')}>All {rows.length} transitions · {sum(rows).toLocaleString('en-US')}×</FilterChip>
        {(['allowed', 'not_allowed', 'skipped', 'unsupported'] as const).map((s) => by(s).length > 0 && (
          <FilterChip key={s} on={filter === s} onClick={() => onFilter(s)}>
            {STATUS_LABEL[s].label}: {by(s).length} · {sum(by(s)).toLocaleString('en-US')}×
          </FilterChip>
        ))}
        <Button size="sm" variant="ghost" icon="download" className="ml-auto" onClick={() => downloadCSV('observed-transitions.csv', rows.map((r) => ({
          from: r.from, to: r.to, count: r.count, cases: r.caseKeys.length, from_task: r.fromTaskId ?? '', to_task: r.toTaskId ?? '', status: r.status, reason: r.reason ?? '',
        })))}>CSV</Button>
      </div>
      {cmp.adjacency.status === 'unsupported' && <Notice tone="neutral" className="m-3">This model is outside the checked subset, so no transition is judged. The mapping still applies.</Notice>}
      <div className="pp-scroll max-h-[420px] overflow-auto">
        <Table className="rounded-none border-0">
          <thead><tr><Th>Observed transition</Th><Th align="right">Times</Th><Th align="right">Cases</Th><Th>Model tasks</Th><Th>Status</Th></tr></thead>
          <tbody>
            {[...shown].sort((a, b) => b.count - a.count).map((r) => {
              const key = `${r.from}\u0000${r.to}`;
              return (
              <Fragment key={key}>
              <tr>
                <Td className="font-medium">{r.from} → {r.to}</Td>
                <Td align="right">{r.count.toLocaleString('en-US')}</Td>
                <Td align="right">
                  <button type="button" aria-expanded={open === key} className="font-medium text-brand-700 hover:underline" onClick={() => setOpen(open === key ? null : key)} title="Show the evidence cases">
                    {r.caseKeys.length}
                  </button>
                </Td>
                <Td className="text-xs text-slate-600">{taskName(r.fromTaskId)} → {taskName(r.toTaskId)}</Td>
                <Td>
                  <Badge tone={STATUS_LABEL[r.status].tone}>{STATUS_LABEL[r.status].label}</Badge>
                  {r.reason && <div className="mt-0.5 text-[11px] text-slate-500">{REASON_LABEL[r.reason]}</div>}
                </Td>
              </tr>
              {open === key && (
                <tr><td colSpan={5} className="bg-slate-50/60 px-4 py-2"><CaseKeyList caseKeys={r.caseKeys} /></td></tr>
              )}
              </Fragment>
              );
            })}
          </tbody>
        </Table>
      </div>
      <p className="border-t border-slate-100 px-4 py-2 text-[11.5px] text-slate-500">
        “Not allowed directly” means the model has no direct task-to-task relation for this pair (silent exclusive gateways and plain start/end are passed through). For a To-be model it describes the difference between past behaviour and the new design, not a violation or an effect.
      </p>
    </div>
  );
}

function AllowedRelations({ cmp, taskName }: { cmp: BpmnComparison; taskName: (id: string | null) => string }) {
  const rel = cmp.allowedTaskRelations ?? [];
  const seen = new Set((cmp.observedTransitions ?? []).filter((r) => r.fromTaskId && r.toTaskId).map((r) => `${r.fromTaskId}\u0000${r.toTaskId}`));
  const unseen = rel.filter((r) => !seen.has(`${r.fromTaskId}\u0000${r.toTaskId}`));
  return (
    <div className="border-t border-slate-100 px-4 py-3 text-[12.5px]">
      <div className="font-medium text-slate-700">The model allows {plural(rel.length, 'direct task relation')}; {unseen.length} never observed in this scope</div>
      {unseen.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {unseen.slice(0, 40).map((r) => <Badge key={`${r.fromTaskId}>${r.toTaskId}`}>{taskName(r.fromTaskId)} → {taskName(r.toTaskId)}</Badge>)}
          {unseen.length > 40 && <span className="text-xs text-slate-500">+{unseen.length - 40} more</span>}
        </div>
      )}
    </div>
  );
}

function LegacyDeviations({ cmp }: { cmp: BpmnComparison }) {
  const adj = cmp.adjacency;
  if (adj.status === 'unsupported') return <p className="text-[12.5px] text-slate-600">Not checked: the model is outside the simple sequential/XOR subset.</p>;
  return (
    <div className="text-[12.5px]">
      <div className="mb-1 text-slate-600 tabular">{adj.checkedTransitionCount} transitions checked · {adj.skippedTransitionCount} skipped · {adj.deviations.length} not allowed directly</div>
      <ul className="space-y-1">
        {adj.deviations.map((d) => (
          <li key={`${d.from}>${d.to}`} className="flex justify-between rounded-md border border-amber-200 bg-amber-50/50 px-2 py-1"><span>{d.from} → {d.to}</span><span className="tabular">{d.count}× · {plural(d.caseKeys.length, 'case')}</span></li>
        ))}
      </ul>
    </div>
  );
}

function FilterChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cx('rounded-full border px-2.5 py-0.5', on ? 'border-brand-400 bg-brand-50 text-brand-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50')}>
      {children}
    </button>
  );
}

/* ------------------------------ Plan vs actual (schedule) ------------------------------ */

type DraftMeasurement = ScheduleComparisonOptions['measurements'][number];
const LIFECYCLES: { id: DraftMeasurement['actualLifecycle']; label: string }[] = [
  { id: 'start', label: 'start event' },
  { id: 'complete_or_point', label: 'complete (or point) event' },
  { id: 'complete', label: 'complete event only' },
  { id: 'point' as Lifecycle, label: 'point event only' },
];

const REASON_TEXT: Record<NonNullable<ScheduleComparison['measurements'][number]['cases'][number]['reason']>, string> = {
  missing_plan: 'no planned value',
  invalid_plan: 'planned value is not a valid timestamp',
  conflicting_plan: 'planned values disagree within the case',
  missing_actual: 'step not recorded',
};

function ScheduleCheck() {
  const { api, selectedTraces, dfg } = useAnalysis();
  const { state } = useStore();
  const available = hasCapability(api, 'getScheduleComparison');
  // Attribute keys actually present in the selected cases (names only; values are read by the engine).
  const attrKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const t of selectedTraces) for (const e of t.events) for (const k of Object.keys(e.attrs)) keys.add(k);
    return [...keys].sort();
  }, [selectedTraces]);
  const activities = dfg?.status === 'ok' ? dfg.data.nodes.map((n) => n.activity) : [];
  const [rows, setRows] = useState<DraftMeasurement[]>([]);
  const [ran, setRan] = useState<{ options: ScheduleComparisonOptions; result: EngineResult<ScheduleComparison> } | null>(null);
  const [nextId, setNextId] = useState(1);
  const festivalPreset = state.dataset?.festival && state.view.processKey === 'stage' && attrKeys.includes('scheduled_start') && activities.includes('Performance Start');

  const add = (m?: Omit<DraftMeasurement, 'id'>) => {
    setRows((rs) => [...rs, { id: `m${nextId}`, plannedAttribute: m?.plannedAttribute ?? '', actualActivity: m?.actualActivity ?? '', actualLifecycle: m?.actualLifecycle ?? 'start' }]);
    setNextId((n) => n + 1);
  };
  const valid = rows.length > 0 && rows.every((r) => r.plannedAttribute && r.actualActivity);
  const run = () => {
    const options: ScheduleComparisonOptions = { measurements: rows.map((r) => ({ ...r })) };
    setRan({ options, result: callEngine(api, 'getScheduleComparison', selectedTraces, options) });
  };

  return (
    <Card title="Plan vs actual: scheduled times" subtitle="Compare a planned timestamp column with the first recorded step you name. Positive = later than planned, negative = earlier.">
      {!available && <Notice tone="info" className="mb-3">{V04_PENDING_MESSAGE} Needed: getScheduleComparison. You can prepare the comparison below; it runs once the engine provides it.</Notice>}
      {!attrKeys.length ? (
        <p className="text-[13px] text-slate-500">The selected cases have no extra attribute columns, so there is no planned timestamp to compare.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={r.id} className="grid items-center gap-2 rounded-lg border border-slate-200 p-2 text-[12.5px] md:grid-cols-[1fr_1fr_1fr_auto]">
              <label className="space-y-0.5"><span className="text-[11px] text-slate-500">Planned timestamp column</span>
                <Select className="!py-1 text-xs" value={r.plannedAttribute} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, plannedAttribute: e.target.value } : x)))} aria-label="Planned attribute">
                  <option value="">Choose…</option>
                  {attrKeys.map((k) => <option key={k} value={k}>{k}</option>)}
                </Select>
              </label>
              <label className="space-y-0.5"><span className="text-[11px] text-slate-500">Recorded step</span>
                <Select className="!py-1 text-xs" value={r.actualActivity} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, actualActivity: e.target.value } : x)))} aria-label="Actual activity">
                  <option value="">Choose…</option>
                  {activities.map((k) => <option key={k} value={k}>{k}</option>)}
                </Select>
              </label>
              <label className="space-y-0.5"><span className="text-[11px] text-slate-500">Use its</span>
                <Select className="!py-1 text-xs" value={r.actualLifecycle} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, actualLifecycle: e.target.value as DraftMeasurement['actualLifecycle'] } : x)))} aria-label="Actual lifecycle">
                  {LIFECYCLES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </Select>
              </label>
              <button type="button" className="justify-self-end text-xs text-slate-500 hover:text-red-600" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" icon="plus" onClick={() => add()}>Add comparison</Button>
            {festivalPreset && !rows.some((r) => r.plannedAttribute === 'scheduled_start' && r.actualActivity === 'Performance Start') && (
              <Button size="sm" variant="ghost" onClick={() => add({ plannedAttribute: 'scheduled_start', actualActivity: 'Performance Start', actualLifecycle: 'complete_or_point' })}>
                Add: scheduled_start vs Performance Start (recorded event)
              </Button>
            )}
            <Button size="sm" variant="primary" className="ml-auto" disabled={!valid || !available} onClick={run}>Compare</Button>
          </div>
        </div>
      )}
      {ran && (
        <div className="mt-3">
          <EngineGate result={ran.result}>{(r) => <ScheduleResult result={r} options={ran.options} />}</EngineGate>
        </div>
      )}
    </Card>
  );
}

function ScheduleResult({ result, options }: { result: ScheduleComparison; options: ScheduleComparisonOptions }) {
  return (
    <div className="space-y-3">
      {result.measurements.map((m) => {
        const opt = options.measurements.find((o) => o.id === m.id);
        const measured = m.cases.filter((c) => c.deltaMin !== null);
        const late = measured.filter((c) => c.deltaMin! > 0).length;
        const early = measured.filter((c) => c.deltaMin! < 0).length;
        const exact = measured.length - late - early;
        const reasons = new Map<string, number>();
        for (const c of m.cases) if (c.reason) reasons.set(c.reason, (reasons.get(c.reason) ?? 0) + 1);
        const verb = opt?.actualLifecycle === 'start' ? 'started' : 'completed';
        return (
          <div key={m.id} className="rounded-lg border border-slate-200">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-slate-100 px-3 py-2 text-[12.5px]">
              <b className="text-slate-800">{opt ? `${opt.actualActivity} ${verb} vs ${opt.plannedAttribute}` : m.id}</b>
              <span className="text-slate-500">{m.definition}</span>
            </div>
            <div className="flex flex-wrap gap-2 px-3 py-2 text-[12.5px] tabular">
              <Badge tone="amber">{late} later than planned</Badge>
              <Badge tone="green">{exact} exactly on plan</Badge>
              <Badge tone="blue">{early} earlier than planned</Badge>
              {[...reasons].map(([r, n]) => <Badge key={r}>{n} {REASON_TEXT[r as keyof typeof REASON_TEXT]}</Badge>)}
            </div>
            <div className="pp-scroll max-h-64 overflow-auto">
              <Table className="rounded-none border-0">
                <thead><tr><Th>Case</Th><Th>Planned</Th><Th>Recorded</Th><Th align="right">Difference</Th></tr></thead>
                <tbody>
                  {[...m.cases].sort((a, b) => (b.deltaMin ?? -Infinity) - (a.deltaMin ?? -Infinity)).map((c) => (
                    <tr key={c.caseKey}>
                      <Td>{caseLabel(c.caseKey)}</Td>
                      <Td className="tabular">{c.plannedMs === null ? '—' : fmtInstant(c.plannedMs)}</Td>
                      <Td className="tabular">{c.actual ? fmtInstant(c.actual.timestampMs) : '—'}</Td>
                      <Td align="right" className="tabular">{c.deltaMin === null ? <span className="text-xs text-slate-500">{c.reason ? REASON_TEXT[c.reason] : 'N/A'}</span> : `${c.deltaMin > 0 ? '+' : ''}${fmtNumber(c.deltaMin, 1)} min`}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </div>
        );
      })}
      <p className="text-[11.5px] text-slate-500">Counts only. A difference is an observation about recorded times, not a cause or a compliance verdict.</p>
    </div>
  );
}
