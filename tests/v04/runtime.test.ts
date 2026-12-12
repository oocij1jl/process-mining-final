import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import * as e from '../../src/engine';
import type { ToBeDraftRequest, ToBeOperation, V04EngineApi, V04EvidenceSnapshot, DesignEvaluationSnapshot } from '../../src/v04-contracts';
import { pair, row, tracesOf, key } from '../engine-fixtures';
import { engineRows, parseCsv } from '../../src/lib/files';

const api: V04EngineApi = e;
const scope = { datasetId: 'test', processKey: 'default', analysisFilterFingerprint: 'all' };
test('all six checkpoint APIs are real runtime functions', () => {
  for (const name of ['getPerformanceInterpretation', 'selectCaseScope', 'getCaseAttributeCatalog', 'getFestivalPerformanceReadiness', 'getScheduleComparison', 'planToBeDraft'] as const) expect(typeof api[name]).toBe('function');
});
test('actual duration vectors supply zero, even median, maximum and nearest-rank p95', () => {
  const traces = tracesOf([0, 2, 4, 8].flatMap((v, i) => pair(String(i), 'Work', 0, v, { activity_instance_id: String(i) })));
  const result = api.getPerformanceInterpretation(traces, { scope, domain: { kind: 'generic' } });
  expect(result.measurements.find(m => m.from === 'Work' && m.metricType === 'service')?.statistics)
    .toEqual({ unit: 'min', n: 4, distinctCaseCount: 4, meanMin: 3.5, medianMin: 3, maxMin: 8, p95Min: 8 });
  expect(api.getPerformanceInterpretation([], { scope, domain: { kind: 'generic' } }).rankings.service).toEqual([]);
});
test('selected statistic changes common ranking and finding value, never re-labels a mean', () => {
  const traces = tracesOf([2, 2, 2].flatMap((v, i) => [row(`a${i}`, 'A', 0), row(`a${i}`, 'B', v)])
    .concat([0, 0, 9].flatMap((v, i) => [row(`b${i}`, 'C', 0), row(`b${i}`, 'D', v)])));
  for (const [statistic, from, value] of [['mean', 'C', 3], ['median', 'A', 2], ['max', 'C', 9], ['p95', 'C', 9]] as const) {
    const interpretation = api.getPerformanceInterpretation(traces, { scope, domain: { kind: 'generic' }, statistic });
    const findings = e.getFindings({ scope, traces, performanceInterpretation: interpretation, performance: e.getPerformance(traces), dfg: e.buildDFG(traces), resources: e.getResourceAnalysis(traces), metrics: [] }, []);
    expect(findings[0]).toMatchObject({ edge: { from }, value, performanceStatistic: statistic });
    expect(interpretation.heatmapScale?.inter_event.maxMin).toBe(value);
    expect(() => e.getFindings({ scope, traces, performanceInterpretation: { ...interpretation, scope: { ...scope, datasetId: 'other' } }, performance: e.getPerformance(traces), dfg: e.buildDFG(traces), resources: e.getResourceAnalysis(traces), metrics: [] }, [])).toThrow();
  }
});
test('KPI evidence shows preparation interval and contributors, not full performance span', () => {
  const traces = tracesOf([pair('S', 'Stage Handover', 0, 2, { process_type: 'stage' }), [row('S', 'Stage Ready', 10, { process_type: 'stage' }), row('S', 'Performance End', 60, { process_type: 'stage' })]].flat());
  const metric = e.getKPIs(traces, { processKey: 'stage', festival: {} }).find(m => m.id === 'stage_preparation_mean')!;
  expect(metric.value).toBe(10);
  expect(metric.evidence).toMatchObject({ primaryKind: 'metric_contributors', numeratorCaseKeys: null, problemCaseKeys: { min: null, max: null }, caseMeasurements: [{ value: 10, start: { timestampMs: 0 }, end: { timestampMs: 600000 } }] });
});
test('whole-case filters preserve intermediate activities and distinguish gate any/constant/all/missing', () => {
  const traces = tracesOf([row('1', 'A', 0, { gate: 'G1', ticket: 'vip' }), row('1', 'B', 1, { ticket: 'vip' }), row('1', 'C', 2, { gate: 'G2', ticket: 'vip' }), row('2', 'A', 0, { gate: 'G2' }), row('2', 'C', 1, { gate: 'G2' })]);
  const filter = (policy: 'any' | 'all' | 'constant') => ({ attributes: [{ field: 'gate', policy, match: { kind: 'values' as const, values: ['G1'] } }] });
  expect(api.selectCaseScope(traces, filter('any')).traces[0]).toBe(traces[0]);
  expect(api.selectCaseScope(traces, filter('constant')).selectedCaseKeys).toEqual([]);
  expect(api.selectCaseScope(traces, filter('all')).selectedCaseKeys).toEqual([]);
  expect(api.selectCaseScope(traces, { caseKeys: [] }).traces).toEqual([]);
  expect(api.selectCaseScope(traces, {}).selectedCaseKeys).toHaveLength(2);
  expect(api.getCaseAttributeCatalog(traces).attributes.find(a => a.field === 'gate')).toMatchObject({ constantCaseCount: 1, mixedCaseCount: 1, missingCaseCount: 0 });
  expect(api.selectCaseScope(traces, { firstEventWindow: { startMs: 0, endMs: 1 } }).traces).toHaveLength(2);
  expect(() => api.selectCaseScope([...traces, traces[0]], {})).toThrow();
});
test('schedule compares explicit plan instants, preserving early and unavailable observations', () => {
  const traces = tracesOf([row('1', 'Start', 5, { plan: '1970-01-01T00:00:00Z' }), row('2', 'Start', 3, { plan: '1970-01-01T00:05:00Z' }), row('3', 'Start', 5)]);
  const result = api.getScheduleComparison(traces, { measurements: [{ id: 'start', actualActivity: 'Start', actualLifecycle: 'complete_or_point', plannedAttribute: 'plan' }] });
  expect(result.measurements[0].cases.map(c => [c.deltaMin, c.reason])).toEqual([[5, null], [-2, null], [null, 'missing_plan']]);
});

const descriptor = (): ToBeDraftRequest => {
  const node = (id: string, incomingFlowIds: string[], outgoingFlowIds: string[]) => ({ id, processId: 'P', type: 'bpmn:UserTask' as const, name: id, laneIds: ['L'], incomingFlowIds, outgoingFlowIds, boundaryEventIds: [], messageFlowIds: [], dataAssociationIds: [], hasExecutionSemantics: false });
  return { id: 'draft', scope, provider: 'engine', design: { designId: 'D', revision: 1, contentHash: 'a'.repeat(64) }, lever: 'standardize', findingIds: [], affectedActivities: ['B'], changeNote: 'Use a checklist.', safety: { risk: 'low', automationApproved: true },
    mapping: [{ activity: 'B', taskId: 'B', status: 'exact' }], requestedOperations: [],
    model: { source: { docRef: 'source', modelId: null, revision: null, xmlHash: 'b'.repeat(64) }, elementIds: ['A', 'B', 'F', 'L', 'L2'], nodes: [node('A', [], ['F']), node('B', ['F'], [])], flows: [{ id: 'F', processId: 'P', fromId: 'A', toId: 'B', condition: null, isDefault: false, hasExtensions: false }], lanes: [{ id: 'L', processId: 'P' }, { id: 'L2', processId: 'P' }] } };
};
const insert: ToBeOperation = { id: 'op', kind: 'insert_task_on_safe_flow', processId: 'P', flowId: 'F', fromId: 'A', toId: 'B', taskId: 'New', taskName: 'Standard Checklist', taskType: 'bpmn:UserTask', laneId: 'L', newFlowId: 'NewFlow' };
test('planner supports checklist insertion without mutation and never approves a preview', () => {
  const input = descriptor(); input.requestedOperations = [insert];
  const before = JSON.stringify(input), result = api.planToBeDraft(input);
  expect(result.operations[0].status).toBe('planned'); expect(result.changeKind).toBe('structural_change');
  expect(result.validation.canAccept).toBe(false); expect(JSON.stringify(input)).toBe(before);
  expect(api.planToBeDraft(input)).toEqual(result);
});
test.each(['condition', 'default', 'collision', 'boundary', 'mapping', 'lane'] as const)('planner blocks unsafe checklist: %s', mode => {
  const input = descriptor(); input.requestedOperations = [insert];
  if (mode === 'condition') input.model.flows = [{ ...input.model.flows[0], condition: 'x' }];
  if (mode === 'default') input.model.flows = [{ ...input.model.flows[0], isDefault: true }];
  if (mode === 'collision') input.model.elementIds = [...input.model.elementIds, 'New'];
  if (mode === 'boundary') input.model.nodes = input.model.nodes.map(n => n.id === 'B' ? { ...n, boundaryEventIds: ['Boundary'] } : n);
  if (mode === 'mapping') input.mapping = [];
  if (mode === 'lane') input.requestedOperations = [{ ...insert, laneId: 'missing' } as ToBeOperation];
  expect(api.planToBeDraft(input).operations[0].status).toBe('blocked');
});
test.each([
  ['automate', { id: 'op', processId: 'P', kind: 'retype_task', taskId: 'B', fromType: 'bpmn:UserTask', toType: 'bpmn:ServiceTask' }],
  ['reallocate', { id: 'op', processId: 'P', kind: 'move_to_existing_lane', taskId: 'B', fromLaneId: 'L', toLaneId: 'L2' }],
  ['simplify', { id: 'op', processId: 'P', kind: 'rename_task', taskId: 'B', originalActivity: 'B', name: 'Simpler task' }],
] as const)('planner supports approved %s operation', (lever, operation) => {
  const input = descriptor(); input.lever = lever; input.requestedOperations = [operation];
  expect(api.planToBeDraft(input).operations[0].status).toBe('planned');
  if (lever === 'automate') { input.safety.risk = 'high'; expect(api.planToBeDraft(input).operations[0].status).toBe('manual_required'); }
});
test.each(['eliminate', 'parallelize', 'reorder'] as const)('planner retains documentation-only proposals for %s', lever => {
  const input = descriptor(); input.lever = lever; input.requestedOperations = [{ id: 'doc', processId: 'P', kind: 'set_documentation', taskId: 'B', text: 'Review dependencies.', mode: 'append' }];
  expect(api.planToBeDraft(input).changeKind).toBe('documentation_only');
});

function festival() {
  const bytes = readFileSync(new URL('../../public/datasets/demo_festival_operations_2026.csv', import.meta.url));
  const csv = parseCsv(bytes.toString());
  return e.groupCases(e.validateAndNormalize(engineRows(csv).rows, { mapping: Object.fromEntries(csv.headers.map(h => [h, h])) as { case_id: string; activity: string; timestamp: string }, missingResources: [], acceptExclusions: false, requireProcessType: true, festivalValidation: true }).events);
}
test('actual Festival performance statistics, domain exclusions, case KPI evidence and readiness cross-tab', () => {
  const all = festival(), stage = all.filter(t => t.processType === 'stage'), equipment = all.filter(t => t.processType === 'equipment');
  const interpretation = api.getPerformanceInterpretation(stage, { scope: { ...scope, processKey: 'stage' }, domain: { kind: 'festival_stage' } });
  expect(interpretation.measurements.find(m => m.from === 'Performance Start' && m.to === 'Performance End')?.statistics.meanMin).toBeCloseTo(32.1138047138, 9);
  expect(interpretation.rankings.inter_event[0]).toBe(JSON.stringify(['inter_event', 'Stage Handover', 'Stage Setup']));
  const readiness = api.getFestivalPerformanceReadiness(stage, { allStageTraces: stage, allEquipmentTraces: equipment, equipmentDeadline: 'required_ready_at' });
  expect(readiness.linkedRequestCount).toBe(143); expect(readiness.unresolvedLinks).toEqual([]);
  expect(readiness.crossTab.map(c => c.count)).toEqual([43, 29, 0, 2, 7, 0, 0, 0, 0, 6, 12, 0]);
  const metrics = e.getKPIs(stage, { processKey: 'stage', festival: {} });
  expect(metrics.find(m => m.id === 'stage_on_time_rate')?.evidence?.problemCaseKeys.min).toHaveLength(48);
  expect(metrics.find(m => m.id === 'stage_recheck_rate')?.evidence?.numeratorCaseKeys).toHaveLength(11);
  expect(metrics.find(m => m.id === 'rework_case_rate')?.evidence?.numeratorCaseKeys).toEqual([key('PERF-D2-CLUB-02', 'stage')]);
});
test('actual Audience days retain rejection/success counts and same-demand gate results', () => {
  const audience = festival().filter(t => t.processType === 'audience');
  expect(e.getAudienceDays(audience, 'Asia/Seoul').days.map(d => [d.attemptCount, d.completedCount, d.rejectedCount])).toEqual([[280,278,2],[320,309,11]]);
  const result = e.compareAudienceGates(audience, { day: { date: '2026-08-07', timeZone: 'Asia/Seoul' }, service: { mode: 'observed', serviceActivity: 'Ticket Verification' }, baselineGates: 3, candidateGates: 4, assumeOneQualifiedWorkerPerGate: true });
  expect(result.comparison?.baseline.meanWaitMin).toBeCloseTo(2.023452381, 8);
  expect(result.comparison?.candidate.meanWaitMin).toBeCloseTo(0.454107143, 8);
});

test('new Festival CSV/XES runtime APIs agree after mapping source provenance by event ID', () => {
  const csv = festival();
  const result = e.importXes(readFileSync(new URL('../../public/datasets/demo_festival_operations_2026.xes', import.meta.url)), { missingResources: [], acceptExclusions: false, requireProcessType: true, festivalValidation: true });
  expect(result.status).toBe('parsed');
  if (result.status !== 'parsed') throw new Error('Expected valid XES');
  const orders = new Map(csv.flatMap(t => t.events.map(event => [event.eventId, event.sourceOrder] as const)));
  const xes = e.groupCases(result.validation.events.map(event => ({ ...event, sourceOrder: orders.get(event.eventId)! })));
  for (const processKey of ['stage', 'audience', 'equipment']) {
    const select = (all: typeof csv) => all.filter(t => t.processType === processKey).sort((a, b) => a.caseKey < b.caseKey ? -1 : 1);
    const a = select(csv), b = select(xes), options = { scope: { ...scope, processKey }, domain: { kind: processKey === 'stage' ? 'festival_stage' as const : 'generic' as const } };
    expect(e.getPerformanceInterpretation(b, options)).toEqual(e.getPerformanceInterpretation(a, options));
    expect(e.getKPIs(b, { processKey, festival: {} })).toEqual(e.getKPIs(a, { processKey, festival: {} }));
    expect(e.selectCaseScope(b, { attributes: [{ field: 'festival_id', policy: 'constant', match: { kind: 'values', values: ['DFO26'] } }] }).selectedCaseKeys).toEqual(a.map(t => t.caseKey));
  }
});

test('BPMN observed transition evidence distinguishes allowed, forbidden and skipped', () => {
  const reference = { nodes: [{ id: 's', name: '', kind: 'start' as const }, { id: 'a', name: 'A', kind: 'task' as const }, { id: 'b', name: 'B', kind: 'task' as const }, { id: 'e', name: '', kind: 'end' as const }], flows: [{ fromId: 's', toId: 'a' }, { fromId: 'a', toId: 'b' }, { fromId: 'b', toId: 'e' }] };
  const traces = tracesOf([row('1', 'A', 0), row('1', 'B', 1), row('2', 'B', 0), row('2', 'A', 1), row('3', 'Z', 0), row('3', 'B', 1)]);
  expect(e.getBpmnComparison(traces, reference, []).observedTransitions?.map(t => t.status)).toEqual(['allowed', 'not_allowed', 'skipped']);
  const unsupported = { ...reference, nodes: reference.nodes.map(n => n.id === 'a' ? { ...n, kind: 'unsupported' as const } : n) };
  expect(e.getBpmnComparison(traces, unsupported, []).observedTransitions?.every(t => t.status === 'unsupported')).toBe(true);
});

test('readiness preserves unknown deadlines, no requests and filtered-out ambiguous stage keys', () => {
  const attrs = { process_type: 'stage', festival_id: 'F', performance_id: 'P' };
  const stage = tracesOf([row('S', 'Stage Ready', 1, attrs), row('No', 'Stage Ready', 1, { ...attrs, performance_id: 'Other' })]);
  const equipment = tracesOf([row('E', 'Equipment Ready', 1, { ...attrs, process_type: 'equipment' })]);
  const options = { allStageTraces: stage, allEquipmentTraces: equipment, equipmentDeadline: 'required_ready_at' as const };
  expect(e.getFestivalPerformanceReadiness(stage, options).performances.map(p => p.equipmentState)).toEqual(['unknown', 'no_linked_requests']);
  const duplicate = tracesOf([row('Duplicate', 'Stage Ready', 1, attrs)]);
  const ambiguous = e.getFestivalPerformanceReadiness(stage.slice(0, 1), { ...options, allStageTraces: [...stage, ...duplicate] });
  expect(ambiguous.performances[0].identityStatus).toBe('ambiguous_stage');
  expect(ambiguous.unresolvedLinks).toHaveLength(1);
});

function evidenceFixture(): V04EvidenceSnapshot {
  const absent = { status: 'not_computed' as const, reason: 'Not run.' };
  return { schemaVersion: 'processpilot-evidence-v04-1', generatedAt: '2026-12-12T00:00:00Z', appVersion: '0.4', engineVersion: 'test', commit: null,
    scope, provider: 'engine', filter: {}, filterKey: '', selectedCaseKeys: [], displayFilter: { minActivityCount: 1, minEdgeCount: 1 }, metricDefinitions: [],
    performance: absent, kpis: absent, findings: absent, resources: absent, audienceDays: absent, audienceScenarios: [], readiness: absent, bpmnComparison: absent,
    schedule: absent, drafts: [], draftAcceptances: [], evaluations: [], history: absent, throughput: absent, drift: absent, patterns: absent };
}
test('evidence validation retains not_computed and rejects fabricated values/approval', () => {
  const snapshot = evidenceFixture();
  expect(e.validateV04EvidenceSnapshot(snapshot)).toEqual({ valid: true, issues: [] });
  snapshot.selectedCaseKeys = ['x', 'x'];
  expect(e.validateV04EvidenceSnapshot(snapshot).valid).toBe(false);
  snapshot.selectedCaseKeys = [];
  snapshot.kpis = { status: 'ok', data: [{ id: 'mean', value: Infinity, unit: 'min', n: 1, eligible: 1, definition: 'Invalid', caseKeys: [] }] };
  expect(e.validateV04EvidenceSnapshot(snapshot).valid).toBe(false);
});
test('lifecycle validation binds design, scope, BPMN, parameters and inputs without overwriting snapshots', () => {
  const binding = { id: 'binding', revision: 1, design: { designId: 'D', revision: 1, contentHash: 'a'.repeat(64) }, bpmn: null, scope, provider: 'engine' as const,
    affectedActivities: ['A'], model: { kind: 'proposal_only' as const, reason: 'Manual' }, assumptions: [], target: null, benefitInput: null };
  const snapshot: DesignEvaluationSnapshot = { id: 'evaluation', scenarioRevision: 1, createdAt: 0, engineVersion: 'v04', binding, inputFingerprint: null,
    parameterFingerprint: 'params', result: { kind: 'proposal_only', reason: 'Manual' }, benefitResult: null };
  const current = { binding, inputFingerprint: null, parameterFingerprint: 'params', engineVersion: 'v04' };
  expect(e.getDesignEvaluationStaleReasons(snapshot, current)).toEqual([]);
  expect(e.getDesignEvaluationStaleReasons(snapshot, { ...current, binding: { ...binding, design: { ...binding.design, revision: 2 } } })).toEqual(['design_changed']);
  expect(e.getDesignEvaluationStaleReasons(snapshot, { ...current, inputFingerprint: 'different', engineVersion: 'next', parameterFingerprint: 'new' })).toEqual(['parameters_changed', 'inputs_changed', 'engine_changed']);
});
