import type { EventRow, Trace } from '../contracts';
import { assertProcessScope, compareEvents } from './traces';
import { validInstant } from './time';

export function validateTraces(traces: readonly Trace[], processKey?: string): void {
  assertProcessScope(traces, processKey);
  const keys = new Set<string>();
  for (const trace of traces) {
    if (!trace.caseKey || keys.has(trace.caseKey) || !trace.events.length) throw new RangeError('Use unique nonempty cases.');
    keys.add(trace.caseKey);
    for (let i = 0; i < trace.events.length; i++) {
      const event = trace.events[i];
      if (event.caseKey !== trace.caseKey || event.processType !== trace.processType || !validInstant(event.timestampMs) ||
          !Number.isSafeInteger(event.sourceOrder) || event.sourceOrder < 0 || (i && compareEvents(trace.events[i - 1], event) > 0)) {
        throw new RangeError('Use normalized events in timestamp and source order.');
      }
    }
    const sequence = trace.events.filter(event => event.lifecycle !== 'start');
    if (sequence.length !== trace.sequence.length || sequence.some((event, i) =>
      event.sourceOrder !== trace.sequence[i].sourceOrder || event.timestampMs !== trace.sequence[i].timestampMs ||
      event.activity !== trace.sequence[i].activity)) throw new RangeError('Discovery must retain complete/point observations.');
  }
}

export function eventEvidence(event: EventRow | undefined) {
  return event ? { caseKey: event.caseKey, timestampMs: event.timestampMs, sourceOrder: event.sourceOrder } : null;
}

/** Deterministic JSON for identity/equality, never a substitute for validating a DTO. */
export function canonicalJson(value: unknown): string {
  function normalize(item: unknown): unknown {
    if (typeof item === 'number' && !Number.isFinite(item)) throw new RangeError('JSON numbers must be finite.');
    if (Array.isArray(item)) return item.map(normalize);
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item)
      .filter(([, v]) => v !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, v]) => [key, normalize(v)]));
    return item;
  }
  return JSON.stringify(normalize(value));
}
