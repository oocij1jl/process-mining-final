import type { CaseKey, Trace } from '../contracts';
import type { AudienceDay, AudienceDayAnalysis, AudienceGateComparison, AudienceGateOptions } from '../v03-contracts';
import { audienceTimeline, getGateInputs } from './audience';
import { compareQueues } from './generic-queue';
import { assertProcessScope, firstOccurrence, MINUTE_MS } from './traces';

function localClock(timeZone: string) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) throw new RangeError('Choose the dataset time zone.');
  const clock = new Intl.DateTimeFormat('en-CA', {
    timeZone, calendar: 'iso8601', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  });
  return (ms: number) => {
    const parts = clock.formatToParts(ms);
    const value = (kind: string) => parts.find(part => part.type === kind)!.value;
    return { date: `${value('year').padStart(4, '0')}-${value('month')}-${value('day')}`, hour: Number(value('hour')) };
  };
}

export function getAudienceDays(traces: readonly Trace[], timeZone: string): AudienceDayAnalysis {
  assertProcessScope(traces, 'audience');
  const local = localClock(timeZone);
  const days = new Map<string, {
    firstMs: number;
    lastMs: number;
    firstHour: number;
    lastHour: number;
    attempts: CaseKey[];
    completions: CaseKey[];
    rejections: CaseKey[];
    completionHours: Map<number, CaseKey[]>;
  }>();
  const missingArrivalCaseKeys: CaseKey[] = [];
  for (const trace of traces) {
    const { arrival, outcome, invalidEvents } = audienceTimeline(trace);
    if (!arrival) missingArrivalCaseKeys.push(trace.caseKey);
    for (const event of trace.events) {
      if (invalidEvents.has(event)) continue;
      const ms = event.timestampMs;
      const { date, hour } = local(ms);
      let day = days.get(date);
      if (!day) {
        day = { firstMs: ms, lastMs: ms, firstHour: hour, lastHour: hour, attempts: [], completions: [], rejections: [], completionHours: new Map() };
        days.set(date, day);
      }
      day.firstMs = Math.min(day.firstMs, ms);
      day.lastMs = Math.max(day.lastMs, ms);
      day.firstHour = Math.min(day.firstHour, hour);
      day.lastHour = Math.max(day.lastHour, hour);
      if (arrival === event) day.attempts.push(trace.caseKey);
      if (outcome?.type === 'rejected' && outcome.event === event) day.rejections.push(trace.caseKey);
      if (outcome?.type === 'completed' && outcome.event === event) {
        day.completions.push(trace.caseKey);
        const cases = day.completionHours.get(hour) ?? [];
        cases.push(trace.caseKey);
        day.completionHours.set(hour, cases);
      }
    }
  }
  return {
    timeZone, missingArrivalCaseKeys,
    days: [...days.keys()].sort().map((date): AudienceDay => {
      const day = days.get(date)!;
      const completionHours = Array.from({ length: day.lastHour - day.firstHour + 1 }, (_, index) => {
        const hour = day.firstHour + index;
        const caseKeys = day.completionHours.get(hour) ?? [];
        return { hour, count: caseKeys.length, caseKeys };
      });
      return {
        date, observationWindow: { startMs: day.firstMs, endMs: day.lastMs + 1 },
        attemptCount: day.attempts.length, attemptCaseKeys: day.attempts,
        completedCount: day.completions.length, completedCaseKeys: day.completions,
        rejectedCount: day.rejections.length, rejectedCaseKeys: day.rejections,
        completionHours, peakHourlyCompletedCount: Math.max(...completionHours.map(({ count }) => count)),
      };
    }),
  };
}

export function compareAudienceGates(traces: readonly Trace[], options: AudienceGateOptions): AudienceGateComparison {
  assertProcessScope(traces, 'audience');
  const { day, service, baselineGates, candidateGates, assumeOneQualifiedWorkerPerGate } = options;
  if ([baselineGates, candidateGates].some(gates => !Number.isSafeInteger(gates) || gates <= 0) ||
      typeof assumeOneQualifiedWorkerPerGate !== 'boolean') {
    throw new RangeError('Choose positive integer gate counts and specify the staffing assumption.');
  }
  let selected = traces;
  if (day) {
    const dateMs = Date.parse(`${day.date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isFinite(dateMs) || new Date(dateMs).toISOString().slice(0, 10) !== day.date) {
      throw new RangeError('Choose a calendar date in YYYY-MM-DD format.');
    }
    const local = localClock(day.timeZone);
    selected = traces.filter(trace => {
      const arrival = firstOccurrence(trace, 'Join Entry Queue');
      return arrival && local(arrival.timestampMs).date === day.date;
    });
  }
  const selection = getGateInputs(selected, service);
  const inputCases = new Set(selection.inputs.map(input => input.caseKey));
  const waitsMs: number[] = [];
  const caseKeys: CaseKey[] = [];
  for (const trace of selected) {
    if (!inputCases.has(trace.caseKey)) continue;
    const { arrival, verificationStart } = audienceTimeline(trace);
    if (!arrival || !verificationStart) continue;
    waitsMs.push(verificationStart.timestampMs - arrival.timestampMs);
    caseKeys.push(trace.caseKey);
  }
  waitsMs.sort((a, b) => a - b);
  const n = waitsMs.length;
  return {
    day: day ? { ...day } : null,
    selection,
    observedWait: {
      definition: 'Time from Join Entry Queue to the first valid Ticket Verification start for modeled cases with both timestamps.',
      n, caseKeys,
      meanWaitMin: n ? waitsMs.reduce((sum, ms) => sum + ms, 0) / n / MINUTE_MS : null,
      p95WaitMin: n ? waitsMs[Math.ceil(n * 0.95) - 1] / MINUTE_MS : null,
      maxWaitMin: n ? waitsMs[n - 1] / MINUTE_MS : null,
    },
    comparison: selection.inputs.length ? compareQueues(selection.inputs, {
      baselineServers: baselineGates, candidateServers: candidateGates,
      assumeOneQualifiedWorkerPerServer: assumeOneQualifiedWorkerPerGate,
    }) : null,
  };
}
