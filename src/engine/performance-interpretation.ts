import type { GapSummary, Trace } from '../contracts';
import type { PerformanceInterpretation, PerformanceMeasurement, PerformanceStatistic, V04EngineApi } from '../v04-contracts';
import { buildDFG } from './discovery';
import { getPerformance } from './performance';
import { durationStatistics, statisticFields } from './statistics';
import { validateTraces } from './v04-validation';

const types: GapSummary['metricType'][] = ['inter_event', 'matched_gap', 'service'];
const markers = new Set(['Performance Start', 'Performance End']);
export const getPerformanceInterpretation: V04EngineApi['getPerformanceInterpretation'] = (traces, options) => {
  const { scope, domain, statistic = 'mean' } = options;
  validateTraces(traces, scope.processKey);
  if (!['generic', 'festival_stage'].includes(domain.kind) || !Object.hasOwn(statisticFields, statistic) ||
      (domain.kind === 'festival_stage' && scope.processKey !== 'stage')) throw new RangeError('Choose an explicit compatible domain and statistic.');
  const raw = getPerformance(traces, { includeStatistics: true });
  const dfg = buildDFG(traces);
  const measurements: PerformanceMeasurement[] = [];
  function add(metricType: GapSummary['metricType'], from: string, to: string | null, eligible: number) {
    const gap = raw.gaps.find(g => g.metricType === metricType && g.from === from && (g.to ?? null) === to);
    const statistics = gap?.statistics ?? durationStatistics([], 0);
    const overlapCount = metricType === 'matched_gap' ? raw.transitionCoverage?.find(g => g.from === from && g.to === to)?.overlapCount ?? 0 : 0;
    const marker = domain.kind === 'festival_stage' && (markers.has(from) || (to !== null && markers.has(to)));
    const span = marker && metricType === 'inter_event' && from === 'Performance Start' && to === 'Performance End';
    const reason = !statistics.n ? 'no_observations' : span ? 'normal_performance_span' : marker ? 'performance_marker_context'
      : metricType === 'inter_event' ? 'recorded_interval_only' : metricType === 'matched_gap' ? 'matched_start_gap_candidate' : 'service_duration_review';
    measurements.push({ id: JSON.stringify([metricType, from, to]), metricType, from, to,
      meaning: span ? 'recorded_performance_span' : metricType === 'inter_event' ? 'inter_event_interval'
        : metricType === 'matched_gap' ? 'matched_start_gap' : 'matched_service_time',
      definition: span ? 'Recorded elapsed time between performance start and end markers; not a measured delay.'
        : metricType === 'inter_event' ? 'Time between consecutive discovery events; may include service, planned time and movement.'
        : metricType === 'matched_gap' ? 'Nonnegative time from preceding completion to the adjacent activity’s matched start; cause is unknown.'
        : 'Matched completion minus start of the same activity instance.',
      statistics, caseKeys: [...(gap?.caseKeys ?? [])], support: !statistics.n ? 'unavailable' : statistics.n < 3 ? 'low' : 'sufficient',
      coverage: { eligible, measured: statistics.n, overlapCount, missingCount: eligible - statistics.n - overlapCount },
      investigation: { eligible: statistics.n > 0 && !marker, reason } });
  }
  for (const edge of dfg.edges) for (const type of types.slice(0, 2)) add(type, edge.from, edge.to, edge.count);
  for (const node of dfg.nodes) add('service', node.activity, null, node.count);
  function ranking(stat: PerformanceStatistic) {
    return Object.fromEntries(types.map(type => [type, measurements.filter(m => m.metricType === type && m.investigation.eligible)
      .sort((a, b) => Number(b.support === 'sufficient') - Number(a.support === 'sufficient') ||
        b.statistics[statisticFields[stat]]! - a.statistics[statisticFields[stat]]! || b.statistics.n - a.statistics.n ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map(m => m.id)])) as PerformanceInterpretation['rankings'];
  }
  const rankingsByStatistic = Object.fromEntries((Object.keys(statisticFields) as PerformanceStatistic[]).map(stat => [stat, ranking(stat)])) as NonNullable<PerformanceInterpretation['rankingsByStatistic']>;
  const heatmapScale = Object.fromEntries(types.map(type => {
    const values = measurements.filter(m => m.metricType === type && m.investigation.eligible).map(m => m.statistics[statisticFields[statistic]]!);
    return [type, { minMin: values.length ? Math.min(...values) : null, maxMin: values.length ? Math.max(...values) : null }];
  })) as NonNullable<PerformanceInterpretation['heatmapScale']>;
  return { scope: { ...scope }, domain: { ...domain }, ruleVersion: 'v04-performance-1', raw, measurements,
    statistic, rankings: rankingsByStatistic[statistic], rankingsByStatistic, heatmapScale };
};
