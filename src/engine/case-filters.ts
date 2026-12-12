import type { Trace } from '../contracts';
import type { V04EngineApi, CaseAttributePredicate } from '../v04-contracts';
import { validateTraces, canonicalJson } from './v04-validation';
import { validateWindow } from './time';

const sort = (values: readonly string[]) => {
  if (!Array.isArray(values) || values.some(v => typeof v !== 'string')) throw new RangeError('Filter values must be strings.');
  return [...new Set(values)].sort();
};
function matches(trace: Trace, p: CaseAttributePredicate) {
  const values = trace.events.map(e => Object.hasOwn(e.attrs, p.field) ? e.attrs[p.field]?.trim() ?? '' : '');
  if (p.match.kind === 'missing') return p.policy === 'any' ? values.some(v => !v) : values.every(v => !v);
  const known = new Set(p.match.values);
  if (p.policy === 'any') return values.some(v => !!v && known.has(v));
  return values.every(v => !!v && known.has(v)) && (p.policy === 'all' || new Set(values).size === 1);
}
export const selectCaseScope: V04EngineApi['selectCaseScope'] = (traces, input) => {
  validateTraces(traces);
  if (input.firstEventWindow) validateWindow(input.firstEventWindow);
  const attributes = (input.attributes ?? []).map(p => {
    if (!p.field?.trim() || !['constant', 'any', 'all'].includes(p.policy) || !['values', 'missing'].includes(p.match.kind)) throw new RangeError('Invalid attribute predicate.');
    return { ...p, match: p.match.kind === 'values' ? { kind: 'values' as const, values: sort(p.match.values) } : { kind: 'missing' as const } };
  });
  const tuple = (p: CaseAttributePredicate) => [p.field, p.policy, p.match.kind, p.match.kind === 'values' ? p.match.values : []];
  const unique = [...new Map(attributes.map(p => [canonicalJson(tuple(p)), p])).entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, p]) => p);
  const filter = { ...input, ...(input.caseKeys ? { caseKeys: sort(input.caseKeys) } : {}),
    ...(input.caseIds ? { caseIds: sort(input.caseIds) } : {}), ...(input.variantIds ? { variantIds: sort(input.variantIds) } : {}), attributes: unique };
  const window = filter.firstEventWindow;
  const selected = traces.filter(t => (!filter.caseKeys || filter.caseKeys.includes(t.caseKey)) &&
    (!filter.caseIds || filter.caseIds.includes(t.events[0].caseId)) &&
    (!window || (t.events[0].timestampMs >= window.startMs && t.events[0].timestampMs < window.endMs)) &&
    (!filter.variantIds || (t.sequence.length > 0 && filter.variantIds.includes(JSON.stringify(t.sequence.map(e => e.activity))))) && unique.every(p => matches(t, p)));
  const keys = new Set(selected.map(t => t.caseKey));
  return { filter, filterKey: JSON.stringify(['v04-case-filter-1', filter.caseKeys ?? null, filter.caseIds ?? null,
    window ? [window.startMs, window.endMs] : null, filter.variantIds ?? null, unique.map(tuple)]), totalCases: traces.length,
    selectedCaseKeys: [...keys], excludedCaseKeys: traces.filter(t => !keys.has(t.caseKey)).map(t => t.caseKey), traces: selected };
};
export const getCaseAttributeCatalog: V04EngineApi['getCaseAttributeCatalog'] = traces => {
  validateTraces(traces);
  const fields = [...new Set(traces.flatMap(t => t.events.flatMap(e => Object.keys(e.attrs))))].sort();
  return { totalCases: traces.length, attributes: fields.map(field => {
    let constantCaseCount = 0, mixedCaseCount = 0, missingCaseCount = 0;
    const counts = new Map<string, number>();
    for (const trace of traces) {
      const values = trace.events.map(e => Object.hasOwn(e.attrs, field) ? e.attrs[field]?.trim() ?? '' : '');
      const known = new Set(values.filter(Boolean));
      if (!known.size) missingCaseCount++;
      else if (known.size === 1 && values.every(Boolean)) constantCaseCount++;
      else mixedCaseCount++;
      for (const value of known) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return { field, constantCaseCount, mixedCaseCount, missingCaseCount,
      values: [...counts].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([value, caseCount]) => ({ value, caseCount })) };
  }) };
};
