/** Mode-specific panels for the Process Explorer (variants, rework, patterns, replay). */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DFG, Variant } from '../../contracts';
import type { EventWindow, ReplayFrame, ReplayIndex } from '../../v03-contracts';
import { callEngine, hasCapability } from '../../adapters/engineAdapter';
import { useAnalysis } from '../../state/analysis';
import { useStore, useWorkspace } from '../../state/store';
import { completionDefinitionKey, fromLocalInput, replayScopeIdentity, toLocalInput } from '../../lib/replayScope';
import { fmtInstant, fmtNumber, fmtShare, fmtValue, plural } from '../../lib/format';
import { kpiName } from '../../lib/kpiCatalog';
import { Icon } from '../../components/icons';
import { Badge, Button, EngineGate, InfoTip, Meter, Metric, SectionLabel, Segmented, Select, Unavailable, cx } from '../../components/ui';
import { REWORK_LABEL, festivalReworkKpiId, type ReworkView } from './summary';
import { CaseList, findingRule } from './inspector';
import { edgesHighlight, type Highlight } from './graphs';

/* ------------------------------ Variants ------------------------------ */

export function VariantList({ variants, selected, onSelect }: { variants: Variant[]; selected: string | null; onSelect: (id: string | null) => void }) {
  const sorted = useMemo(() => [...variants].sort((a, b) => b.count - a.count), [variants]);
  const max = sorted[0]?.count ?? 1;
  let cum = 0;
  return (
    <div className="pp-scroll flex w-64 shrink-0 flex-col overflow-auto border-r border-slate-100 bg-white">
      <div className="sticky top-0 z-[1] border-b border-slate-100 bg-white px-3 py-2">
        <div className="text-[12.5px] font-semibold text-slate-800">{plural(variants.length, 'variant')}</div>
        <div className="text-[11px] text-slate-500">Share of cases with at least one step</div>
      </div>
      <ul className="p-1.5">
        {sorted.map((v, i) => {
          cum += v.share;
          const isSel = v.id === selected;
          return (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => onSelect(isSel ? null : v.id)}
                aria-pressed={isSel}
                className={cx('mb-1 w-full rounded-lg border px-2.5 py-2 text-left transition', isSel ? 'border-brand-400 bg-brand-50' : 'border-transparent hover:bg-slate-50')}
              >
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-semibold text-slate-800">
                    {i === 0 ? 'Main path' : `Variant ${i + 1}`}
                  </span>
                  <span className="tabular text-slate-600">{fmtShare(v.share)}</span>
                </div>
                <Meter value={v.count} max={max} className="mt-1" tone={i === 0 ? 'brand' : 'slate'} />
                <div className="mt-1 text-[11px] text-slate-500 tabular">
                  {plural(v.count, 'case')} · {v.activities.length} steps · cumulative {fmtShare(Math.min(1, cum))}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">{v.activities.join(' → ')}</div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------ Rework ------------------------------ */

export function ReworkPanel({
  dfg,
  view,
  onView,
  onPick,
  onSelectActivity,
}: {
  dfg: DFG | null;
  view: ReworkView;
  onView: (v: ReworkView) => void;
  onPick: (k: string) => void;
  onSelectActivity: (a: string) => void;
}) {
  const { activityEvidence, findings, kpis, rework } = useAnalysis();
  const { state } = useStore();
  const loops = dfg?.edges.filter((e) => e.from === e.to) ?? [];
  const festivalKpiId = festivalReworkKpiId(!!state.dataset?.festival, state.view.processKey ?? '');
  const festivalKpi = festivalKpiId && kpis?.status === 'ok' ? kpis.data.find((m) => m.id === festivalKpiId) : undefined;
  const hasFestival = !!festivalKpi && festivalKpi.value !== null;
  const ruleActivities = rework ? [...rework.explicitActivities, ...rework.repeatedActivities] : [];
  const switcher = hasFestival && activityEvidence?.status === 'ok' && (
    <div className="space-y-2">
      <Segmented<ReworkView>
        size="sm"
        ariaLabel="Rework measure"
        value={view}
        onChange={onView}
        options={[
          { id: 'festival', label: 'Festival rule', title: festivalKpi ? kpiName(festivalKpi.id) : 'Festival rule' },
          { id: 'generic', label: 'Same-step repeat', title: REWORK_LABEL.generic },
        ]}
      />
      <p className="rounded-md bg-slate-50 px-2.5 py-2 text-[11.5px] leading-relaxed text-slate-600">
        <b className="text-slate-800">Why two numbers?</b> The Festival rule counts a case when it records{' '}
        {rework?.explicitActivities.length ? <span>a separate recheck step ({rework.explicitActivities.join(', ')})</span> : <span>a recheck step</span>}
        {rework?.repeatedActivities.length ? <span> or repeats {rework.repeatedActivities.join(', ')}</span> : null}
        <span>. The generic rate only counts the exact same activity name recorded twice in one case, so a separately named recheck step does not count there.</span>
      </p>
    </div>
  );
  const festivalBlock = hasFestival && festivalKpi && (
    <div className={cx('space-y-2 rounded-lg border px-3 py-2.5', view === 'festival' ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200 bg-white')}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-semibold uppercase tracking-[0.05em] text-amber-800">{kpiName(festivalKpi.id)} · Festival rule</span>
        <span className="text-lg font-semibold text-slate-900 tabular">{fmtValue(festivalKpi.value, festivalKpi.unit)}</span>
      </div>
      <div className="text-[13px] font-medium text-slate-800">{festivalKpi.caseKeys.length} of {festivalKpi.n} cases</div>
      <p className="text-[11.5px] leading-snug text-slate-600">{festivalKpi.definition}</p>
      {ruleActivities.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {ruleActivities.filter((a) => dfg?.nodes.some((n) => n.activity === a)).map((a) => (
            <button key={a} type="button" onClick={() => onSelectActivity(a)} className="rounded-md border border-amber-300 bg-white px-1.5 py-0.5 text-[11.5px] text-amber-900 hover:bg-amber-50">
              {a}
            </button>
          ))}
        </div>
      )}
      {view === 'festival' && <CaseList caseKeys={festivalKpi.caseKeys} onPick={onPick} limit={6} label="Cases under this rule" />}
    </div>
  );
  const reworkFinding = findings?.status === 'ok' ? findings.data.find((f) => findingRule(f) === 'rework') : undefined;
  if (activityEvidence?.status === 'ok') {
    const ae = activityEvidence.data;
    const rows = ae.activities.filter((x) => x.extraOccurrenceCount > 0).sort((a, b) => b.extraOccurrenceCount - a.extraOccurrenceCount);
    return (
      <div className="space-y-4">
        {switcher}
        {festivalBlock}
        <SectionLabel>{REWORK_LABEL.generic}</SectionLabel>
        <div className={cx('grid grid-cols-3 gap-3 rounded-lg px-3 py-2.5', hasFestival && view === 'generic' ? 'bg-amber-50/60 ring-1 ring-amber-300' : 'bg-slate-50')}>
          <Metric label="Cases repeating a step" value={ae.repeatRatePct === null ? 'N/A' : `${fmtNumber(ae.repeatRatePct, 1)}%`} sub={`${ae.repeatedCaseKeys.length} of ${ae.discoveredCases}`} />
          <Metric label="Extra repeats" value={ae.extraOccurrenceCount} sub="occurrences beyond the first" />
          <Metric label="Activities" value={rows.length} sub="with repeats" />
        </div>
        <p className="text-[11.5px] leading-relaxed text-slate-500">
          A repeat is the same activity recorded more than once in a case (adjacent or not). “Total” counts every occurrence; “extra” counts only the occurrences after the first. Repeats are not automatically errors.
        </p>
        {rows.length ? (
          <div>
            <SectionLabel>Repeated activities</SectionLabel>
            <ul className="space-y-1">
              {rows.map((x) => (
                <li key={x.activity}>
                  <button type="button" onClick={() => onSelectActivity(x.activity)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:border-amber-300 hover:bg-amber-50/40">
                    <div className="flex justify-between gap-2 text-[13px]">
                      <span className="font-medium text-slate-800">{x.activity}</span>
                      <Badge tone="amber">+{x.extraOccurrenceCount}</Badge>
                    </div>
                    <div className="text-[11px] text-slate-500 tabular">{plural(x.repeatedCaseKeys.length, 'case')} · {x.occurrenceCount} total · {x.extraOccurrenceCount} extra</div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-[13px] text-slate-500">No activity is repeated within a case in this scope.</p>
        )}
        {(!hasFestival || view === 'generic') && <CaseList caseKeys={ae.repeatedCaseKeys} onPick={onPick} label="Cases with a repeated step" />}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <EngineGate result={activityEvidence}>{() => null}</EngineGate>
      <div>
        <SectionLabel right={<InfoTip>Shown from the process map: an arrow from an activity back to itself means it was recorded twice in a row.</InfoTip>}>Immediate repeats on the map</SectionLabel>
        {loops.length ? (
          <ul className="space-y-1">
            {loops.map((e) => (
              <li key={e.from} className="rounded-lg border border-slate-200 px-2.5 py-2 text-[13px]">
                <div className="flex justify-between"><span>{e.from} → {e.from}</span><span className="tabular text-slate-500">{e.count}×</span></div>
                <div className="text-[11px] text-slate-500">{plural(e.caseKeys.length, 'case')}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-slate-500">No activity follows itself directly in this scope.</p>
        )}
      </div>
      {reworkFinding && (
        <div>
          <SectionLabel>Engine finding</SectionLabel>
          <p className="text-[13px] text-slate-700">{reworkFinding.text}</p>
          <div className="mt-2"><CaseList caseKeys={reworkFinding.caseKeys} onPick={onPick} /></div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Patterns ------------------------------ */

export function PatternsPanel({ onHighlight, onPick }: { onHighlight: (h: Highlight | null) => void; onPick: (k: string) => void }) {
  const { api, selectedTraces } = useAnalysis();
  const result = useMemo(() => callEngine(api, 'getPatternEvidence', selectedTraces), [api, selectedTraces]);
  const [active, setActive] = useState<string | null>(null);
  const [cases, setCases] = useState<string[] | null>(null);
  const pick = (key: string, h: Highlight, keys: string[]) => {
    if (active === key) {
      setActive(null);
      setCases(null);
      onHighlight(null);
      return;
    }
    setActive(key);
    setCases(keys);
    onHighlight(h);
  };
  return (
    <EngineGate result={result}>
      {(p) => (
        <div className="space-y-4">
          <p className="text-[11.5px] leading-relaxed text-slate-500">
            ICN-inspired evidence from the recorded order. Alternatives and overlaps are candidates: they do not prove an XOR/AND gateway or a dependency.
          </p>
          <PatternSection title="Candidate alternatives" hint="An activity followed by two or more different next steps." empty="No activity has more than one next step.">
            {p.divergences.map((d) => (
              <PatternItem key={`d:${d.from}`} active={active === `d:${d.from}`} onClick={() => pick(`d:${d.from}`, edgesHighlight(d.alternatives), d.caseKeys)}>
                <div className="font-medium">{d.from} → {d.alternatives.length} options</div>
                <div className="mt-0.5 flex flex-wrap gap-1">
                  {d.alternatives.map((x) => <Badge key={x.to}>{x.to} · {fmtShare(x.count / d.outgoingCount)}</Badge>)}
                </div>
              </PatternItem>
            ))}
          </PatternSection>
          <PatternSection title="Loops" hint="Self-loops (A→A) and short loops (A→B→A)." empty="No loops observed.">
            {p.selfLoops.map((e) => (
              <PatternItem key={`s:${e.from}`} active={active === `s:${e.from}`} onClick={() => pick(`s:${e.from}`, edgesHighlight([e]), e.caseKeys)}>
                <span className="font-medium">{e.from} → {e.from}</span> <span className="text-slate-500 tabular">{e.count}×</span>
              </PatternItem>
            ))}
            {p.shortLoops.map((l) => (
              <PatternItem key={`l:${l.outer}:${l.via}`} active={active === `l:${l.outer}:${l.via}`} onClick={() => pick(`l:${l.outer}:${l.via}`, edgesHighlight([{ from: l.outer, to: l.via }, { from: l.via, to: l.outer }]), l.caseKeys)}>
                <span className="font-medium">{l.outer} → {l.via} → {l.outer}</span> <span className="text-slate-500 tabular">{l.count}×</span>
              </PatternItem>
            ))}
          </PatternSection>
          <PatternSection title="Overlapping activities" hint={`Two different activities active at the same time in a case (matched start/complete). ${p.matchedPairs} matched, ${p.ambiguousPairs} ambiguous pairs.`} empty="No overlapping matched intervals.">
            {p.overlaps.map((o) => {
              const k = `o:${o.activities.join('|')}`;
              return (
                <PatternItem key={k} active={active === k} onClick={() => pick(k, edgesHighlight([], o.activities), o.cases.map((c) => c.caseKey))}>
                  <span className="font-medium">{o.activities[0]} ∥ {o.activities[1]}</span> <span className="text-slate-500 tabular">{o.count}× · {plural(o.cases.length, 'case')}</span>
                </PatternItem>
              );
            })}
          </PatternSection>
          <PatternSection title="Observed sequences" hint="Direct successions, most frequent first." empty="No sequences.">
            {[...p.sequences].sort((a, b) => b.count - a.count).slice(0, 12).map((e) => (
              <PatternItem key={`q:${e.from}>${e.to}`} active={active === `q:${e.from}>${e.to}`} onClick={() => pick(`q:${e.from}>${e.to}`, edgesHighlight([e]), e.caseKeys)}>
                <span>{e.from} → {e.to}</span> <span className="text-slate-500 tabular">{e.count}×</span>
              </PatternItem>
            ))}
          </PatternSection>
          {cases && <CaseList caseKeys={cases} onPick={onPick} />}
        </div>
      )}
    </EngineGate>
  );
}

function PatternSection({ title, hint, empty, children }: { title: string; hint: string; empty: string; children: React.ReactNode }) {
  const items = Array.isArray(children) ? children.flat().filter(Boolean) : children ? [children] : [];
  return (
    <div>
      <SectionLabel right={<InfoTip>{hint}</InfoTip>}>{title}</SectionLabel>
      {items.length ? <ul className="space-y-1">{children}</ul> : <p className="text-[12.5px] text-slate-500">{empty}</p>}
    </div>
  );
}

function PatternItem({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <li>
      <button type="button" onClick={onClick} aria-pressed={active} className={cx('w-full rounded-lg border px-2.5 py-1.5 text-left text-[12.5px] transition', active ? 'border-brand-400 bg-brand-50' : 'border-slate-200 hover:bg-slate-50')}>
        {children}
      </button>
    </li>
  );
}

/* ------------------------------ Replay ------------------------------ */

const SPEEDS = [
  { id: 1, label: '1 min/s' },
  { id: 10, label: '10 min/s' },
  { id: 60, label: '1 h/s' },
  { id: 360, label: '6 h/s' },
  { id: 1440, label: '1 day/s' },
];

/**
 * Replay control bar. The engine builds the index (once per scope), answers each
 * frame query and advances the cursor (advanceReplayCursor). The UI owns only
 * play/pause/speed/seek/window state, keyed by the V04 ReplayScopeIdentity so a
 * new dataset, filter, completion definition or index rebuild resets everything
 * at once (V04_CONTRACT §4).
 */
export function ReplayBar({ variants, onFrame }: { variants: Variant[]; onFrame: (f: ReplayFrame | null) => void }) {
  const { api, selectedTraces, scope, provider } = useAnalysis();
  const ws = useWorkspace();
  const labels = ws?.completionActivities?.length ? ws.completionActivities : null;
  const labelsKey = completionDefinitionKey(labels);
  const available = hasCapability(api, 'buildReplayIndex') && hasCapability(api, 'getReplayFrame');
  // indexRevision: increases every time the index is rebuilt in this session (never a stored timestamp).
  const revision = useRef(0);
  const built = useMemo(() => {
    if (!available) return null;
    revision.current += 1;
    const completion = labels ? { completionActivities: labels } : undefined;
    return { result: callEngine(api, 'buildReplayIndex', selectedTraces, completion), revision: revision.current };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, available, selectedTraces, labelsKey]);

  useEffect(() => () => onFrame(null), [onFrame]);

  if (!available) {
    return (
      <div className="border-t border-slate-100 p-3">
        <Unavailable fn="buildReplayIndex" title="Event Log Replay is not available in this build" />
      </div>
    );
  }
  if (!built || !scope) return null;
  if (built.result.status !== 'ok') return <div className="border-t border-slate-100 p-3"><EngineGate result={built.result}>{() => null}</EngineGate></div>;
  const identityKey = JSON.stringify(replayScopeIdentity(scope, provider, labels, built.revision));
  return <ReplayPlayer key={identityKey} identityKey={identityKey} idx={built.result.data} variants={variants} hasCompletion={!!labels} onFrame={onFrame} />;
}

function ReplayPlayer({
  identityKey, idx, variants, hasCompletion, onFrame,
}: {
  identityKey: string;
  idx: ReplayIndex;
  variants: Variant[];
  hasCompletion: boolean;
  onFrame: (f: ReplayFrame | null) => void;
}) {
  const { api } = useAnalysis();
  const obs = idx.observationWindow;
  const canAdvance = hasCapability(api, 'advanceReplayCursor');
  // One reset per identity: this component is remounted when identityKey changes.
  const [win, setWin] = useState<EventWindow | null>(obs);
  const [cursor, setCursor] = useState<number | null>(obs ? obs.startMs : null);
  const [playing, setPlaying] = useState(false);
  const [variant, setVariant] = useState<string>('all');
  const [speed, setSpeed] = useState(() => {
    if (!obs) return 10;
    // Default speed: the whole observation window plays in about a minute.
    const perSec = (obs.endMs - obs.startMs) / 60_000 / 60;
    return SPEEDS.reduce((best, s) => (Math.abs(Math.log(s.id / perSec)) < Math.abs(Math.log(best / perSec)) ? s.id : best), SPEEDS[0]!.id);
  });
  const [advanceError, setAdvanceError] = useState<string | null>(null);

  const variantIds = useMemo(() => new Set(idx.cases.map((c) => c.variantId).filter((v): v is string => v !== null)), [idx]);
  const variantOptions = useMemo(() => [...variants].filter((v) => variantIds.has(v.id)).sort((a, b) => b.count - a.count), [variants, variantIds]);

  const frame = useMemo(() => {
    if (!win || cursor === null) return null;
    return callEngine(api, 'getReplayFrame', idx, { window: win, cursorMs: cursor, variantIds: variant === 'all' ? undefined : [variant] });
  }, [api, idx, win, cursor, variant]);

  useEffect(() => {
    onFrame(frame?.status === 'ok' ? frame.data : null);
  }, [frame, onFrame]);
  useEffect(() => () => onFrame(null), [onFrame, identityKey]);

  // Playback: a fixed anchor + cumulative wall-clock time, advanced by the engine helper.
  // Re-anchored on start, resume, speed change and window change (this effect re-runs).
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;
  useEffect(() => {
    if (!playing || !win || cursorRef.current === null) return;
    const anchorMs = cursorRef.current;
    const wallStart = performance.now();
    const id = setInterval(() => {
      const r = callEngine(api, 'advanceReplayCursor', win, anchorMs, performance.now() - wallStart, speed);
      if (r.status !== 'ok') {
        setAdvanceError(r.message);
        setPlaying(false);
        return;
      }
      setCursor(r.data.cursorMs);
      if (r.data.ended) setPlaying(false);
    }, 100);
    return () => clearInterval(id);
  }, [playing, speed, win, api]);

  if (!obs || !win || cursor === null) {
    return <div className="border-t border-slate-100 p-3 text-[13px] text-slate-500">No recorded events to replay in this scope.</div>;
  }
  const lastMs = win.endMs - 1;
  const atEnd = cursor >= lastMs;
  const seek = (ms: number) => {
    setPlaying(false);
    setCursor(Math.min(Math.max(Math.trunc(ms), win.startMs), lastMs));
  };
  const setWindowPart = (part: 'startMs' | 'endMs', value: string) => {
    const ms = fromLocalInput(value);
    if (ms === null) return;
    const next = { ...win, [part]: ms };
    if (next.endMs <= next.startMs) return;
    // Window changes pause first, then clamp the cursor into [start, end).
    setPlaying(false);
    setWin(next);
    setCursor((c) => Math.min(Math.max(c ?? next.startMs, next.startMs), next.endMs - 1));
  };
  const counts = frame?.status === 'ok' ? frame.data.counts : null;
  return (
    <div className="space-y-2 border-t border-slate-100 bg-white px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          icon={playing ? 'pause' : 'play'}
          disabled={!canAdvance}
          title={canAdvance ? undefined : 'Playback needs advanceReplayCursor, which this engine build does not provide. Use the time slider.'}
          onClick={() => {
            setAdvanceError(null);
            if (!playing && atEnd) setCursor(win.startMs);
            setPlaying((p) => !p);
          }}
        >
          {playing ? 'Pause' : atEnd ? 'Restart' : cursor > win.startMs ? 'Resume' : 'Play'}
        </Button>
        <Button size="sm" variant="ghost" icon="rewind" onClick={() => seek(win.startMs)} aria-label="Back to start" />
        <input
          type="range"
          min={win.startMs}
          max={lastMs}
          step={1}
          value={cursor}
          onChange={(e) => seek(Number(e.target.value))}
          className="min-w-[200px] flex-1 accent-brand-600"
          aria-label="Replay time"
        />
        <span className="min-w-[180px] text-right text-[12.5px] font-semibold text-slate-800 tabular"><span>{fmtInstant(cursor)}</span>{atEnd && <span className="ml-1 text-slate-500">· end</span>}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
        <label className="flex items-center gap-1.5">Speed
          <Select className="!w-auto !py-0.5 text-xs" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Replay speed">
            {SPEEDS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
        </label>
        <label className="flex items-center gap-1.5">Variant
          <Select className="!w-auto max-w-[200px] !py-0.5 text-xs" value={variant} onChange={(e) => setVariant(e.target.value)} aria-label="Replay variant">
            <option value="all">All cases</option>
            {variantOptions.map((v, i) => <option key={v.id} value={v.id}>{i === 0 ? 'Main path' : `Variant ${i + 1}`} ({v.count})</option>)}
          </Select>
        </label>
        <label className="flex items-center gap-1.5">From
          <input type="datetime-local" step="0.001" className="rounded-md border border-slate-300 px-1.5 py-0.5" value={toLocalInput(win.startMs)} onChange={(e) => setWindowPart('startMs', e.target.value)} aria-label="Replay window start" />
        </label>
        <label className="flex items-center gap-1.5" title="The window end is exclusive: events at exactly this instant are outside.">until
          <input type="datetime-local" step="0.001" className="rounded-md border border-slate-300 px-1.5 py-0.5" value={toLocalInput(win.endMs)} onChange={(e) => setWindowPart('endMs', e.target.value)} aria-label="Replay window end (exclusive)" />
        </label>
        {(win.startMs !== obs.startMs || win.endMs !== obs.endMs) && (
          <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => { setPlaying(false); setWin(obs); setCursor(obs.startMs); }}>Full window</button>
        )}
        {counts && (
          <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 tabular">
            <TokenKey tone="active" label={`${counts.active} in a recorded activity`} />
            <TokenKey tone="here" label={`${counts.latest_observation + counts.last_observation} after a recorded step`} />
            <TokenKey tone="done" label={`${counts.completed} completed`} />
            <span className="text-slate-400">{counts.not_yet_observed} not started</span>
          </span>
        )}
      </div>
      {!hasCompletion && <p className="text-[11px] text-slate-400">“Completed” needs a completion activity (set it in Monitor). Without it, cases stay at their last recorded step.</p>}
      {!canAdvance && <p className="text-[11px] text-amber-700">Automatic playback is not available in this engine build (advanceReplayCursor). The time slider still shows engine frames.</p>}
      {advanceError && <p className="text-[11px] text-red-700">Playback stopped: {advanceError}</p>}
      {frame && frame.status !== 'ok' && <EngineGate result={frame}>{() => null}</EngineGate>}
    </div>
  );
}

export const TOKEN_TONE = {
  active: 'bg-brand-600',
  here: 'bg-slate-400',
  done: 'bg-emerald-500',
} as const;

function TokenKey({ tone, label }: { tone: keyof typeof TOKEN_TONE; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cx('inline-block h-2 w-2 rounded-full', TOKEN_TONE[tone])} aria-hidden />
      <span>{label}</span>
    </span>
  );
}
