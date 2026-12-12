import type { DurationStatistics, PerformanceStatistic } from '../v04-contracts';

export function durationStatistics(valuesMs: readonly number[], distinctCaseCount: number): DurationStatistics {
  const sorted = [...valuesMs].sort((a, b) => a - b);
  if (sorted.some(value => !Number.isFinite(value) || value < 0)) throw new RangeError('Durations must be nonnegative and finite.');
  const n = sorted.length;
  const total = sorted.reduce((a, b) => a + b, 0);
  if (!Number.isFinite(total)) throw new RangeError('Duration sum exceeds the numeric range.');
  return { unit: 'min', n, distinctCaseCount,
    meanMin: n ? total / n / 60_000 : null,
    medianMin: n ? (n % 2 ? sorted[(n - 1) / 2] : sorted[n / 2 - 1] / 2 + sorted[n / 2] / 2) / 60_000 : null,
    maxMin: n ? sorted[n - 1] / 60_000 : null,
    p95Min: n ? sorted[Math.ceil(n * 0.95) - 1] / 60_000 : null };
}

export const statisticFields = { mean: 'meanMin', median: 'medianMin', max: 'maxMin', p95: 'p95Min' } as const satisfies Record<PerformanceStatistic, keyof DurationStatistics>;
