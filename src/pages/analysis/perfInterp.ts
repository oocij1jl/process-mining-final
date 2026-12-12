/**
 * Read-only helpers for the engine's shared PerformanceInterpretation
 * (V04_CONTRACT §3). Nothing here classifies or ranks raw gaps: eligibility,
 * reasons and rankings come from the engine DTO; the UI only looks rows up,
 * picks the statistic the user chose and maps it to a colour domain built from
 * the whole scope (never from a display filter).
 */
import type { GapSummary } from '../../contracts';
import type { DurationStatistics, PerformanceInterpretation, PerformanceMeasurement, PerformanceStatistic } from '../../v04-contracts';

export type PerfStat = 'meanMin' | 'medianMin' | 'p95Min' | 'maxMin';

/** Contract statistic ↔ DurationStatistics field. */
export const STAT_KEY: Record<PerformanceStatistic, PerfStat> = { mean: 'meanMin', median: 'medianMin', p95: 'p95Min', max: 'maxMin' };
export const STAT_OF_KEY: Record<PerfStat, PerformanceStatistic> = { meanMin: 'mean', medianMin: 'median', p95Min: 'p95', maxMin: 'max' };

export const STAT_LABEL: Record<PerfStat, string> = {
  meanMin: 'Mean',
  medianMin: 'Median',
  p95Min: 'P95',
  maxMin: 'Max',
};

export const STAT_HELP: Record<PerfStat, string> = {
  meanMin: 'Average of all observations (sum / n).',
  medianMin: 'Middle observation; for an even n, the mean of the two middle values.',
  p95Min: '95th percentile, nearest-rank: the value at position ceil(0.95 × n) in sorted order.',
  maxMin: 'Longest single observation.',
};

/** Neutral colour for measurements the engine marks as not eligible for investigation (e.g. a normal performance span). */
export const NEUTRAL_COLOR = '#a78bfa';

export const REASON_TEXT: Record<PerformanceMeasurement['investigation']['reason'], string> = {
  recorded_interval_only: 'Long recorded interval — a place to look, not a confirmed wait or cause.',
  matched_start_gap_candidate: 'Gap from a completion to the next recorded start — a candidate, not a proven wait cause.',
  service_duration_review: 'Start → complete duration of one activity, listed for review.',
  normal_performance_span: 'Recorded performance span: normal work, shown in neutral colour and excluded from delay rankings. It is not a schedule check.',
  performance_marker_context: 'Involves a performance start/end marker: kept as context and excluded from delay rankings.',
  no_observations: 'No observation in this scope (n = 0), which is different from 0 minutes.',
};

export const MEANING_TEXT: Record<PerformanceMeasurement['meaning'], string> = {
  inter_event_interval: 'Time between consecutive recorded steps',
  matched_start_gap: 'Wait before the next recorded start',
  matched_service_time: 'Service time (start → complete)',
  recorded_performance_span: 'Recorded performance span',
};

export const SUPPORT_TEXT: Record<PerformanceMeasurement['support'], string> = {
  sufficient: 'n ≥ 3',
  low: 'low support (n = 1–2)',
  unavailable: 'no observations',
};

/** Matches by the DTO's own fields; the id is treated as opaque. */
export function findMeasurement(
  interp: PerformanceInterpretation,
  metricType: GapSummary['metricType'],
  from: string,
  to: string | null,
): PerformanceMeasurement | undefined {
  return interp.measurements.find((m) => m.metricType === metricType && m.from === from && m.to === to);
}

export function statOf(stats: DurationStatistics, stat: PerfStat): number | null {
  return stats[stat];
}

/** Engine ranking ids → measurements, in the engine's order. */
export function rankedMeasurements(interp: PerformanceInterpretation, metricType: GapSummary['metricType']): PerformanceMeasurement[] {
  const byId = new Map(interp.measurements.map((m) => [m.id, m]));
  return (interp.rankings[metricType] ?? []).map((id) => byId.get(id)).filter((m): m is PerformanceMeasurement => !!m);
}

/**
 * Colour domain for one metric family and statistic: every eligible measurement with n > 0
 * in the whole scope. Display filters never change it. `single` when only one distinct value.
 */
export function heatDomain(
  interp: PerformanceInterpretation,
  metricType: GapSummary['metricType'],
  stat: PerfStat,
): { min: number; max: number; any: boolean } {
  let min = Infinity;
  let max = -Infinity;
  for (const m of interp.measurements) {
    if (m.metricType !== metricType || !m.investigation.eligible || m.statistics.n === 0) continue;
    const v = statOf(m.statistics, stat);
    if (v === null) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return Number.isFinite(min) ? { min, max, any: true } : { min: 0, max: 0, any: false };
}

/** 0..1 position in the domain; a single-value domain maps to the middle colour. */
export function heatPosition(value: number, domain: { min: number; max: number }): number {
  const span = domain.max - domain.min;
  return span > 0 ? (value - domain.min) / span : 0.5;
}
