import type { GapSummary, PerformanceAnalysis, Trace } from '../contracts';
import type { TransitionPerformanceCoverage } from '../v03-contracts';
import { assertProcessScope, matchLifecycle, MINUTE_MS } from './traces';
import { durationStatistics } from './statistics';

export function getPerformance(traces: readonly Trace[], options?: { includeStatistics?: boolean }): PerformanceAnalysis {
  assertProcessScope(traces);
  const summaries = new Map<string, {
    metricType: GapSummary['metricType'];
    from: string;
    to?: string;
    totalMs: number;
    n: number;
    cases: Set<string>;
    values: number[];
  }>();
  const coverage = new Map<string, TransitionPerformanceCoverage>();
  let matchedPairs = 0;
  let ambiguousPairs = 0;
  let overlaps = 0;

  function record(
    metricType: GapSummary['metricType'], from: string, to: string | undefined, ms: number, caseKey: string,
  ) {
    const key = JSON.stringify([metricType, from, to]);
    const summary = summaries.get(key) ?? {
      metricType, from, ...(to === undefined ? {} : { to }), totalMs: 0, n: 0, cases: new Set<string>(), values: [],
    };
    summary.totalMs += ms;
    summary.n++;
    summary.cases.add(caseKey);
    if (options?.includeStatistics) summary.values.push(ms);
    summaries.set(key, summary);
  }

  for (const trace of traces) {
    const { pairs, ambiguousPairs: ambiguous } = matchLifecycle(trace);
    matchedPairs += pairs.length;
    ambiguousPairs += ambiguous;
    const pairedStarts = new Map(pairs.map(({ start, complete }) => [complete, start]));
    for (const { start, complete } of pairs) {
      record('service', complete.activity, undefined, complete.timestampMs - start.timestampMs, trace.caseKey);
    }

    for (let index = 1; index < trace.sequence.length; index++) {
      const previous = trace.sequence[index - 1];
      const current = trace.sequence[index];
      record('inter_event', previous.activity, current.activity, current.timestampMs - previous.timestampMs, trace.caseKey);
      const key = JSON.stringify([previous.activity, current.activity]);
      const transition = coverage.get(key) ?? {
        from: previous.activity, to: current.activity, transitionCount: 0, matchedGapCount: 0, overlapCount: 0,
      };
      transition.transitionCount++;
      coverage.set(key, transition);
      const start = pairedStarts.get(current);
      if (!start || previous.lifecycle !== 'complete') continue;
      const gap = start.timestampMs - previous.timestampMs;
      if (gap < 0) {
        overlaps++;
        transition.overlapCount++;
      } else {
        transition.matchedGapCount++;
        record('matched_gap', previous.activity, current.activity, gap, trace.caseKey);
      }
    }
  }

  return {
    gaps: Array.from(summaries.values(), ({ totalMs, cases, values, ...summary }) => ({
      ...summary, meanMin: totalMs / summary.n / MINUTE_MS, caseKeys: [...cases],
      ...(options?.includeStatistics ? { statistics: durationStatistics(values, cases.size) } : {}),
    })),
    overlaps,
    matchedPairs,
    ambiguousPairs,
    transitionCoverage: [...coverage.values()],
  };
}
