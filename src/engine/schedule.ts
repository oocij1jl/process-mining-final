import type { V04EngineApi } from '../v04-contracts';
import { parseTimestamp } from './ingestion';
import { eventEvidence, validateTraces } from './v04-validation';

export const getScheduleComparison: V04EngineApi['getScheduleComparison'] = (traces, options) => {
  validateTraces(traces);
  const ids = new Set<string>();
  return { measurements: options.measurements.map(config => {
    if (!config.id.trim() || ids.has(config.id) || !config.plannedAttribute.trim() || !config.actualActivity.trim() ||
      !['start', 'complete', 'point', 'complete_or_point'].includes(config.actualLifecycle)) throw new RangeError('Specify unique schedule definitions.');
    ids.add(config.id);
    return { id: config.id, definition: `${config.actualActivity} (${config.actualLifecycle}) minus ${config.plannedAttribute}, in minutes; positive is late.`,
      cases: traces.map(t => {
        const values = t.events.map(e => Object.hasOwn(e.attrs, config.plannedAttribute) ? e.attrs[config.plannedAttribute]?.trim() : undefined).filter((v): v is string => !!v);
        const parsed = values.map(v => parseTimestamp(v));
        const actual = t.events.find(e => e.activity === config.actualActivity && (config.actualLifecycle === 'complete_or_point' ? e.lifecycle !== 'start' : e.lifecycle === config.actualLifecycle));
        const reason = !values.length ? 'missing_plan' : parsed.some(v => v === undefined) ? 'invalid_plan'
          : new Set(parsed).size > 1 ? 'conflicting_plan' : !actual ? 'missing_actual' : null;
        const plannedMs = values.length && !parsed.includes(undefined) && new Set(parsed).size === 1 ? parsed[0]! : null;
        return { caseKey: t.caseKey, plannedMs, actual: eventEvidence(actual), deltaMin: reason || plannedMs === null || !actual ? null : (actual.timestampMs - plannedMs) / 60_000, reason };
      }) };
  }) };
};
