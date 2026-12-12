import type { V04EngineApi, FestivalEquipmentState, FestivalPerformanceReadinessAnalysis } from '../v04-contracts';
import { getFestivalReadinessLinks, indexStageCases, measureStageReadiness } from './festival-readiness';
import { validateTraces, canonicalJson } from './v04-validation';

export const getFestivalPerformanceReadiness: V04EngineApi['getFestivalPerformanceReadiness'] = (selected, options) => {
  validateTraces(selected, 'stage'); validateTraces(options.allStageTraces, 'stage'); validateTraces(options.allEquipmentTraces, 'equipment');
  if (!['required_ready_at', 'linked_stage_setup_start'].includes(options.equipmentDeadline)) throw new RangeError('Specify the readiness deadline policy.');
  const all = new Map(options.allStageTraces.map(t => [t.caseKey, t]));
  if (selected.some(t => !all.has(t.caseKey) || canonicalJson(t) !== canonicalJson(all.get(t.caseKey)))) throw new RangeError('Selected stages must belong to the full dataset revision.');
  const index = indexStageCases(options.allStageTraces);
  const links = getFestivalReadinessLinks(options.allEquipmentTraces, { linkedStageTraces: options.allStageTraces, equipmentDeadline: options.equipmentDeadline }, 'equipment');
  const performances = selected.map(t => {
    const attr = (field: string) => { const values = new Set(t.events.map(e => e.attrs[field]?.trim()).filter(Boolean)); return values.size === 1 ? [...values][0]! : null; };
    const festivalId = attr('festival_id'), performanceId = attr('performance_id');
    const identityStatus = !festivalId || !performanceId ? 'missing_key' as const : index.get(JSON.stringify([festivalId, performanceId])) === null ? 'ambiguous_stage' as const : 'unique' as const;
    const requests = links.filter(l => l.stageCaseKey === t.caseKey);
    const onTimeRequestCount = requests.filter(l => l.equipmentOnTime === true).length;
    const lateRequestCount = requests.filter(l => l.equipmentOnTime === false).length;
    const unknownRequestCount = requests.length - onTimeRequestCount - lateRequestCount;
    const equipmentState: FestivalEquipmentState = identityStatus !== 'unique' ? 'unknown' : !requests.length ? 'no_linked_requests' : lateRequestCount ? 'late' : unknownRequestCount ? 'unknown' : 'all_on_time';
    return { stageCaseKey: t.caseKey, festivalId, performanceId, identityStatus, stageOnTime: measureStageReadiness(t).onTime ?? null,
      equipmentState, equipmentCaseKeys: requests.map(l => l.equipmentCaseKey), requestCount: requests.length,
      onTimeRequestCount, lateRequestCount, unknownRequestCount, links: requests };
  });
  const crossTab: FestivalPerformanceReadinessAnalysis['crossTab'] = [];
  for (const equipmentState of ['all_on_time', 'late', 'unknown', 'no_linked_requests'] as const) for (const stageState of ['on_time', 'late', 'unknown'] as const) {
    const rows = performances.filter(p => p.equipmentState === equipmentState && (p.stageOnTime === null ? 'unknown' : p.stageOnTime ? 'on_time' : 'late') === stageState);
    crossTab.push({ equipmentState, stageState, count: rows.length, stageCaseKeys: rows.map(p => p.stageCaseKey) });
  }
  return { performances, linkedRequestCount: performances.reduce((sum, p) => sum + p.requestCount, 0), crossTab,
    unresolvedLinks: links.filter(l => l.linkStatus !== 'linked') };
};
