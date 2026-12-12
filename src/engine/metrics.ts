import type { CaseKey, Finding, Metric, Target, Trace } from '../contracts';
import { hasRepeatedActivity } from './traces';
import type { CaseMeasurement, MetricEvidence } from '../v04-contracts';

interface Observation {
  caseKey: CaseKey;
  value: number;
}

type Observe = (trace: Trace) => number | undefined;
type CaseMetricKind = 'mean' | 'count' | 'rate';

export function targetEvidence(metric: Metric, direction: Target['direction']): Pick<Finding, 'caseKeys' | 'evidenceKind'> {
  const problemCases = metric.problemCaseKeys?.[direction];
  if (problemCases != null) return { caseKeys: problemCases, evidenceKind: 'problem_cases' };
  return { caseKeys: metric.caseKeys, evidenceKind: metric.caseKeys.length ? 'metric_contributors' : 'unavailable' };
}

export function compareMeasured(measured: number, target: number): number {
  const difference = measured - target;
  // Use relative machine precision, with no absolute tolerance around zero.
  const tolerance = Number.EPSILON * Math.max(Math.abs(measured), Math.abs(target));
  return Math.abs(difference) <= tolerance ? 0 : Math.sign(difference);
}

export function caseMetric(
  id: string,
  unit: string,
  definition: string,
  reason: string,
  traces: readonly Trace[],
  kind: CaseMetricKind,
  observe: Observe,
  details?: (trace: Trace) => Partial<Omit<CaseMeasurement, 'caseKey' | 'value' | 'unit' | 'definition'>>,
): Metric {
  const observations: Observation[] = [];
  for (const trace of traces) {
    const value = observe(trace);
    if (value !== undefined) observations.push({ caseKey: trace.caseKey, value });
  }
  const n = observations.length;
  const sum = observations.reduce((total, observation) => total + observation.value, 0);
  const caseKeys = observations.filter(observation => kind === 'mean' || observation.value > 0)
    .map(observation => observation.caseKey);
  const problemCaseKeys = n && kind !== 'mean'
    ? { min: observations.filter(item => item.value === 0).map(item => item.caseKey), max: caseKeys }
    : { min: null, max: null };
  const values = new Map(observations.map(item => [item.caseKey, item.value]));
  const caseMeasurements: CaseMeasurement[] = traces.map(trace => {
    const value = values.get(trace.caseKey) ?? null;
    const extra = details?.(trace);
    return { caseKey: trace.caseKey, value, unit: kind === 'mean' ? unit : 'indicator', definition,
      start: null, end: null, deadlineMs: null, ...extra,
      unavailableReason: value === null ? extra?.unavailableReason ?? 'missing_valid_observation' : null };
  });
  const evidence: MetricEvidence = {
    primaryKind: kind === 'mean' ? 'metric_contributors' : 'numerator_cases',
    eligibleCaseKeys: traces.map(t => t.caseKey), contributorCaseKeys: observations.map(o => o.caseKey),
    numeratorCaseKeys: kind === 'mean' ? null : [...caseKeys], problemCaseKeys,
    missingCases: caseMeasurements.filter(m => m.value === null).map(m => ({ caseKey: m.caseKey, reason: m.unavailableReason! })),
    caseMeasurements, measurementAvailability: 'available',
  };
  return {
    id, unit, definition, n, eligible: traces.length,
    value: n ? (kind === 'count' ? sum : (sum * (kind === 'rate' ? 100 : 1)) / n) : null,
    caseKeys,
    problemCaseKeys, evidence,
    ...(n ? {} : { reason }),
  };
}

/** Aggregate evidence must not invent per-case times or resource-level denominators. */
export function aggregateEvidence(metric: Metric, eligibleCaseKeys: string[] | null = null): MetricEvidence {
  return { primaryKind: metric.caseKeys.length ? 'metric_contributors' : 'unavailable', eligibleCaseKeys,
    contributorCaseKeys: [...metric.caseKeys], numeratorCaseKeys: null,
    problemCaseKeys: metric.problemCaseKeys ?? { min: null, max: null }, missingCases: [], caseMeasurements: [],
    measurementAvailability: 'not_case_attributable' };
}

export function repeatedActivityMetric(traces: readonly Trace[]): Metric {
  return caseMetric(
    'rework_case_rate', '%',
    'Share of cases with a nonempty discovery sequence that record the same activity more than once, including nonadjacent repeats.',
    'No cases have a discovery sequence.', traces, 'rate',
    trace => trace.sequence.length ? Number(hasRepeatedActivity(trace)) : undefined,
  );
}
