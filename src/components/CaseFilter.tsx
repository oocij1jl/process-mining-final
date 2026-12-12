/**
 * v0.4 whole-case filter (V04_CONTRACT §5.1). The UI only composes a
 * WholeCaseFilter from explicit user choices; the engine's selectCaseScope
 * selects whole traces and returns the canonical filterKey that becomes part of
 * the analysis scope. When the engine build lacks selectCaseScope or
 * getCaseAttributeCatalog, the controls stay disabled: nothing is filtered or
 * estimated in the UI.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { callEngine, hasAll, V04_PENDING_MESSAGE } from '../adapters/engineAdapter';
import { useAnalysis } from '../state/analysis';
import { useStore } from '../state/store';
import type { CaseAttributePredicate, WholeCaseFilter } from '../v04-contracts';
import { plural } from '../lib/format';
import { Icon } from './icons';
import { Badge, Button, Notice, Select, cx } from './ui';

type DraftPredicate = { field: string; policy: CaseAttributePredicate['policy']; values: string[]; missing: boolean };

const POLICY_TEXT: Record<CaseAttributePredicate['policy'], string> = {
  constant: 'same value on every row of the case',
  any: 'at least one row of the case',
  all: 'every row of the case',
};

export function describeCaseFilter(f: WholeCaseFilter | null | undefined): string[] {
  if (!f) return [];
  const out: string[] = [];
  for (const p of f.attributes ?? []) {
    out.push(`${p.field} (${p.policy}) = ${p.match.kind === 'missing' ? 'missing' : p.match.values.join(' or ')}`);
  }
  if (f.variantIds) out.push(plural(f.variantIds.length, 'variant'));
  if (f.caseIds) out.push(plural(f.caseIds.length, 'case ID'));
  if (f.caseKeys) out.push(plural(f.caseKeys.length, 'case key'));
  return out;
}

function toFilter(preds: DraftPredicate[], variantIds: string[] | null, caseIds: string[] | null): WholeCaseFilter {
  const filter: WholeCaseFilter = {};
  // One predicate per chosen match; values and missing are separate clauses (AND), so pick exactly one.
  const attributes: CaseAttributePredicate[] = preds
    .filter((p) => p.field && (p.missing || p.values.length))
    .map((p) => ({ field: p.field, policy: p.policy, match: p.missing ? { kind: 'missing' as const } : { kind: 'values' as const, values: p.values } }));
  if (attributes.length) filter.attributes = attributes;
  if (variantIds) filter.variantIds = variantIds;
  if (caseIds) filter.caseIds = caseIds;
  return filter;
}

export function CaseFilterButton() {
  const { state, dispatch } = useStore();
  const a = useAnalysis();
  const { api, legacySelectedTraces, caseScope } = a;
  const active = state.view.caseFilter ?? null;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const available = hasAll(api, ['selectCaseScope', 'getCaseAttributeCatalog']);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const chips = describeCaseFilter(active);
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        disabled={!legacySelectedTraces.length && !active}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cx(
          'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[13px] disabled:opacity-50',
          active ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-slate-300 text-slate-700 hover:bg-slate-50',
        )}
        title="Select whole cases by attribute, variant or case ID (engine selectCaseScope)."
      >
        <Icon name="filter" className="h-4 w-4 opacity-70" />
        <span>{active ? `Case filter · ${chips.length}` : 'Case filter'}</span>
        <Icon name="chevronDown" className="h-3.5 w-3.5 opacity-60" />
      </button>
      {open && (
        <div className="absolute left-0 top-10 z-40 w-[420px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
          {available ? (
            <CaseFilterEditor
              key={JSON.stringify(active)}
              initial={active}
              onApply={(filter) => {
                const r = callEngine(api, 'selectCaseScope', legacySelectedTraces, filter);
                if (r.status !== 'ok') {
                  dispatch({ type: 'TOAST', tone: 'error', message: `Case filter not applied: ${r.message}` });
                  return;
                }
                dispatch({ type: 'SET_VIEW', view: { caseFilter: filter, caseFilterKey: r.data.filterKey, selectedCaseKey: null } });
                dispatch({ type: 'TOAST', tone: 'info', message: `Case filter applied: ${r.data.selectedCaseKeys.length} of ${r.data.totalCases} cases.` });
                setOpen(false);
              }}
              onClear={() => {
                dispatch({ type: 'SET_VIEW', view: { caseFilter: null, caseFilterKey: null } });
                setOpen(false);
              }}
            />
          ) : (
            <div className="space-y-2">
              <div className="text-[13px] font-semibold text-slate-800">Case filter (attributes, variants, case IDs)</div>
              <Notice tone="info">{V04_PENDING_MESSAGE} Needed: selectCaseScope and getCaseAttributeCatalog.</Notice>
              <p className="text-xs text-slate-500">The date filter next to this button keeps working. Graph display filters on the Analysis page only hide boxes and arrows; they never change results.</p>
              {active && <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'SET_VIEW', view: { caseFilter: null, caseFilterKey: null } })}>Remove the saved case filter</Button>}
            </div>
          )}
          {caseScope && caseScope.status !== 'ok' && <Notice tone="warning" className="mt-2">The case filter could not be applied: {caseScope.message}</Notice>}
        </div>
      )}
    </div>
  );
}

function CaseFilterEditor({ initial, onApply, onClear }: { initial: WholeCaseFilter | null; onApply: (f: WholeCaseFilter) => void; onClear: () => void }) {
  const { api, legacySelectedTraces } = useAnalysis();
  const catalog = useMemo(() => callEngine(api, 'getCaseAttributeCatalog', legacySelectedTraces), [api, legacySelectedTraces]);
  const variants = useMemo(() => callEngine(api, 'getVariants', legacySelectedTraces), [api, legacySelectedTraces]);
  const [preds, setPreds] = useState<DraftPredicate[]>(() =>
    (initial?.attributes ?? []).map((p) => ({ field: p.field, policy: p.policy, values: p.match.kind === 'values' ? [...p.match.values] : [], missing: p.match.kind === 'missing' })),
  );
  const [variantIds, setVariantIds] = useState<string[] | null>(initial?.variantIds ? [...initial.variantIds] : null);
  const [caseIdText, setCaseIdText] = useState(initial?.caseIds ? initial.caseIds.join('\n') : '');

  if (catalog.status !== 'ok') return <Notice tone="warning">Attribute catalog unavailable: {catalog.message}</Notice>;
  const fields = catalog.data.attributes;
  const vs = variants.status === 'ok' ? [...variants.data].sort((x, y) => y.count - x.count) : [];
  // Case IDs are compared exactly (case and leading zeros preserved); one per line or comma.
  const caseIds = caseIdText.trim() ? [...new Set(caseIdText.split(/[\n,]/).map((x) => x.trim()).filter(Boolean))] : null;
  const filter = toFilter(preds, variantIds, caseIds);
  const empty = !filter.attributes && !filter.variantIds && !filter.caseIds;
  const setPred = (i: number, patch: Partial<DraftPredicate>) => setPreds((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  return (
    <div className="space-y-3 text-[12.5px]">
      <div>
        <div className="text-[13px] font-semibold text-slate-800">Case filter</div>
        <p className="text-xs text-slate-500">Whole cases only: a matching case keeps all of its steps. Clauses combine with AND; values within a clause with OR. Applies on top of the date filter.</p>
      </div>
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-600">Attributes ({plural(fields.length, 'field')} in {plural(catalog.data.totalCases, 'case')})</div>
        {preds.map((p, i) => {
          const info = fields.find((f) => f.field === p.field);
          return (
            <div key={i} className="space-y-1.5 rounded-lg border border-slate-200 p-2">
              <div className="flex items-center gap-1.5">
                <Select className="!py-1 text-xs" value={p.field} onChange={(e) => {
                  const f = fields.find((x) => x.field === e.target.value);
                  setPred(i, { field: e.target.value, values: [], missing: false, policy: f && f.mixedCaseCount === 0 ? 'constant' : 'any' });
                }} aria-label="Attribute field">
                  <option value="">Choose a field…</option>
                  {fields.map((f) => <option key={f.field} value={f.field}>{f.field}</option>)}
                </Select>
                <Select className="!w-auto !py-1 text-xs" value={p.policy} onChange={(e) => setPred(i, { policy: e.target.value as DraftPredicate['policy'] })} aria-label="Match policy">
                  <option value="constant">constant</option>
                  <option value="any">any row</option>
                  <option value="all">all rows</option>
                </Select>
                <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => setPreds((ps) => ps.filter((_, j) => j !== i))} aria-label="Remove clause"><Icon name="x" className="h-4 w-4" /></button>
              </div>
              {info && (
                <>
                  <div className="text-[11px] text-slate-500">
                    {info.constantCaseCount} constant · {info.mixedCaseCount} mixed · {info.missingCaseCount} missing. Policy “{p.policy}”: {POLICY_TEXT[p.policy]}.
                    {info.mixedCaseCount > 0 && p.policy === 'constant' && <span className="text-amber-700"> This field varies within some cases; “constant” excludes them. Use “any row” for fields recorded on only some steps.</span>}
                  </div>
                  <div className="pp-scroll flex max-h-28 flex-wrap gap-1 overflow-auto">
                    {info.values.map((v) => {
                      const on = p.values.includes(v.value);
                      return (
                        <button key={v.value} type="button" aria-pressed={on} disabled={p.missing}
                          onClick={() => setPred(i, { values: on ? p.values.filter((x) => x !== v.value) : [...p.values, v.value] })}
                          className={cx('rounded-full border px-2 py-0.5 text-[11.5px] disabled:opacity-40', on ? 'border-brand-400 bg-brand-50 text-brand-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50')}>
                          {v.value} <span className="text-slate-400">{v.caseCount}</span>
                        </button>
                      );
                    })}
                    <button type="button" aria-pressed={p.missing} onClick={() => setPred(i, { missing: !p.missing, values: [] })}
                      className={cx('rounded-full border px-2 py-0.5 text-[11.5px]', p.missing ? 'border-brand-400 bg-brand-50 text-brand-800' : 'border-dashed border-slate-300 text-slate-500')}>
                      missing (blank)
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
        <Button size="sm" variant="ghost" icon="plus" onClick={() => setPreds((ps) => [...ps, { field: '', policy: 'any', values: [], missing: false }])} disabled={!fields.length}>
          Add attribute clause
        </Button>
        {!fields.length && <p className="text-[11px] text-slate-500">This log has no extra attribute columns.</p>}
      </div>
      <div className="space-y-1">
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <input type="checkbox" checked={variantIds !== null} onChange={(e) => setVariantIds(e.target.checked ? [] : null)} /> Only these variants
        </label>
        {variantIds !== null && (
          <div className="pp-scroll max-h-28 space-y-0.5 overflow-auto rounded-lg border border-slate-200 p-1.5">
            {vs.map((v, i) => (
              <label key={v.id} className="flex items-center gap-1.5 text-[11.5px]">
                <input type="checkbox" checked={variantIds.includes(v.id)} onChange={(e) => setVariantIds(e.target.checked ? [...variantIds, v.id] : variantIds.filter((x) => x !== v.id))} />
                <span className="truncate" title={v.activities.join(' → ')}>{i === 0 ? 'Main path' : `Variant ${i + 1}`} · {v.count} cases · {v.activities.length} steps</span>
              </label>
            ))}
            {!variantIds.length && <p className="text-[11px] text-amber-700">No variant ticked: this clause selects no case.</p>}
          </div>
        )}
      </div>
      <label className="block space-y-1">
        <span className="text-xs font-semibold text-slate-600">Case IDs (exact, one per line)</span>
        <textarea value={caseIdText} onChange={(e) => setCaseIdText(e.target.value)} rows={2} className="w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-[11.5px]" aria-label="Case IDs" />
      </label>
      <div className="flex items-center justify-between gap-2">
        <span className="flex flex-wrap gap-1">{describeCaseFilter(filter).map((c) => <Badge key={c} tone="brand">{c}</Badge>)}</span>
        <div className="flex shrink-0 gap-1">
          {initial && <Button size="sm" variant="ghost" onClick={onClear}>Clear</Button>}
          <Button size="sm" variant="primary" disabled={empty} onClick={() => onApply(filter)}>Apply</Button>
        </div>
      </div>
    </div>
  );
}
