import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from 'vitest';
import type { ColumnMapping, Target, Trace } from '../../src/contracts';
import * as engine from '../../src/engine';
import { engineRows, parseCsv } from '../../src/lib/files';
import type { BpmnReference } from '../../src/v03-contracts';
import { key, row, tracesOf } from '../engine-fixtures';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url));
const parse = (path: string, festival = false) => {
  const parsed = parseCsv(read(path).toString('utf8'));
  const mapping = Object.fromEntries(parsed.headers.map(header => [header, header])) as ColumnMapping;
  const result = engine.validateAndNormalize(engineRows(parsed).rows, {
    mapping, missingResources: ['', 'NONE', 'NULL', '0;n/a'], acceptExclusions: false,
    requireProcessType: festival, festivalValidation: festival,
  });
  expect(result).toMatchObject({ canAnalyze: true, excludedCount: 0, issues: [] });
  return engine.groupCases(result.events);
};

const stage = () => parse('public/datasets/stage_operations.csv', true);
const audience = () => parse('public/datasets/audience_entry.csv', true);
const gateOptions = {
  service: { mode: 'observed' as const, serviceActivity: 'Ticket Verification' },
  baselineGates: 3, candidateGates: 4, assumeOneQualifiedWorkerPerGate: true,
};

function findStage(traces: Trace[], festival: boolean, targets: readonly Target[] = []) {
  const scope = { datasetId: 'festival-data', processKey: 'stage', analysisFilterFingerprint: 'all' };
  return engine.getFindings({
    scope, traces, dfg: engine.buildDFG(traces), performance: engine.getPerformance(traces),
    resources: engine.getResourceAnalysis(traces), metrics: engine.getKPIs(traces, { ...scope, festival: festival ? {} : undefined }),
  }, targets);
}

test('Replay passes integer cursors for external CSV and Festival, including the exclusive end and re-anchoring', () => {
  const external = parse('tests/fixtures/phase-0-event-log.csv');
  for (const traces of [stage(), external]) {
    const index = engine.buildReplayIndex(traces);
    const window = index.observationWindow!;
    const { startMs, endMs } = window;
    const elapsedMs = 100.001;
    const previousTimerCursor = Math.min(startMs + elapsedMs / 1000 * 10 * 60_000, endMs - 1);
    expect(Number.isSafeInteger(previousTimerCursor)).toBe(false);
    expect(() => engine.getReplayFrame(index, { window, cursorMs: previousTimerCursor }))
      .toThrow('The replay cursor must be inside the replay window.');

    const started = engine.advanceReplayCursor(window, startMs, elapsedMs, 10);
    expect(started).toEqual({ cursorMs: startMs + 60_000, ended: false });
    const pausedFrame = engine.getReplayFrame(index, { window, cursorMs: started.cursorMs });
    expect(engine.advanceReplayCursor(window, pausedFrame.cursorMs, 0, 10)).toEqual(started);
    const resumed = engine.advanceReplayCursor(window, pausedFrame.cursorMs, 10.001, 60);
    expect(resumed.cursorMs - pausedFrame.cursorMs).toBe(36_003);

    const shorter = { startMs: resumed.cursorMs, endMs: resumed.cursorMs + 101 };
    const ended = engine.advanceReplayCursor(shorter, shorter.startMs, 1_000_000.03, 1440);
    expect(ended).toEqual({ cursorMs: shorter.endMs - 1, ended: true });
    expect(engine.getReplayFrame(index, { window: shorter, cursorMs: ended.cursorMs }).cursorMs).toBe(shorter.endMs - 1);
    expect(engine.advanceReplayCursor(shorter, ended.cursorMs, 100, 1)).toEqual(ended);
    expect(engine.advanceReplayCursor(shorter, shorter.startMs, 0, 10)).toEqual({ cursorMs: shorter.startMs, ended: false });
    expect(() => engine.getReplayFrame(index, { window: shorter, cursorMs: shorter.endMs })).toThrow(RangeError);
  }
  const nextIndex = engine.buildReplayIndex(audience());
  const nextWindow = nextIndex.observationWindow!;
  const next = engine.advanceReplayCursor(nextWindow, nextWindow.startMs, 0, 1);
  expect(engine.getReplayFrame(nextIndex, { window: nextWindow, cursorMs: next.cursorMs }).selectedCases).toBe(600);
  expect(engine.advanceReplayCursor({ startMs: 0, endMs: 1 }, 0, 0, Number.MAX_VALUE)).toEqual({ cursorMs: 0, ended: true });
});

test('Stage measures the performance span, prioritizes readiness, and keeps both repeat definitions', () => {
  const traces = stage();
  const findings = findStage(traces, true);
  const generic = findStage(traces, false);
  expect(findings.slice(0, 2).map(({ metricId, n, caseKeys }) => [metricId, n, caseKeys.length])).toEqual([
    ['stage_on_time_rate', 99, 48], ['stage_recheck_rate', 99, 11],
  ]);
  const metrics = engine.getKPIs(traces, { processKey: 'stage', festival: {} });
  for (const [id, numerator] of [['stage_on_time_rate', 51], ['stage_recheck_rate', 11], ['rework_case_rate', 1]] as const) {
    const metric = metrics.find(metric => metric.id === id)!;
    expect(metric).toMatchObject({ value: numerator * 100 / 99, n: 99, eligible: 99 });
    expect(metric.caseKeys).toHaveLength(numerator);
    expect(findings.find(finding => finding.metricId === id)?.definition).toBe(metric.definition);
  }
  expect(findings.every(finding => finding.caseKeys.length && finding.definition && finding.target === undefined)).toBe(true);
  const target = { metricId: 'stage_recheck_rate', direction: 'max', unit: '%', value: 5 } as const;
  expect(findStage(traces, true, [target]).find(finding => finding.rule === 'target_max')).toMatchObject({
    metricId: target.metricId, value: 1100 / 99, target: { direction: 'max', unit: '%', value: 5 },
    caseKeys: findings[1].caseKeys, evidenceKind: 'problem_cases',
  });
  expect(generic[0]).toMatchObject({ metricId: 'inter_event', edge: { from: 'Performance Start', to: 'Performance End' }, value: 32.11380471380471 });
  expect(generic.some(finding => finding.metricId.startsWith('stage_'))).toBe(false);
  const { gaps } = engine.getPerformance(traces);
  const byType = (type: string, from: string, to?: string) => gaps.find(gap => gap.metricType === type && gap.from === from && gap.to === to);
  expect(byType('inter_event', 'Performance Start', 'Performance End')).toMatchObject({ n: 99, meanMin: 32.11380471380471 });
  expect(byType('inter_event', 'Stage Handover', 'Stage Setup')).toMatchObject({ n: 99, meanMin: 9.524410774410773 });
  expect(byType('matched_gap', 'Stage Handover', 'Stage Setup')).toMatchObject({ n: 99, meanMin: 0.6563973063973063 });
  expect(byType('service', 'Stage Setup')).toMatchObject({ n: 99, meanMin: 8.868013468013467 });
  expect(findings.find(finding => finding.metricId === 'inter_event')).toMatchObject({
    edge: { from: 'Stage Handover', to: 'Stage Setup' }, n: 99,
  });
  expect(findings.find(finding => finding.metricId === 'matched_gap')).toMatchObject({
    edge: { from: 'Technical Recheck', to: 'Technical Troubleshooting' }, n: 2, support: 'low',
  });
  const repeats = engine.getActivityEvidence(traces);
  expect(repeats).toMatchObject({ repeatedCaseKeys: [key('PERF-D2-CLUB-02', 'stage')], extraOccurrenceCount: 4 });
  expect(repeats.activities.find(activity => activity.activity === 'Technical Recheck')).toMatchObject({
    occurrenceCount: 13, extraOccurrenceCount: 2, repeatedCaseKeys: repeats.repeatedCaseKeys,
  });
});

test('role handoffs preserve resource evidence and classify only explicit adjacent endpoints', () => {
  const fixture = tracesOf([
    row('1', 'A', 0, { resource: 'One', resource_role: 'Crew' }),
    row('1', 'B', 1, { resource: 'Two', resource_role: 'Crew' }),
    row('1', 'C', 2, { resource: 'Three', resource_role: 'Operator' }),
    row('1', 'D', 3, { resource: 'One' }),
    row('1', 'E', 4, { resource: 'One', resource_role: 'Other' }),
    row('1', 'F', 5),
    row('1', 'G', 6, { resource: 'Four', resource_role: 'Operator' }),
  ]);
  const actual = engine.getResourceAnalysis(fixture);
  expect(actual.handoffs).toHaveLength(3);
  expect(actual.roleHandoffs).toMatchObject({ withinRoleCount: 1, crossRoleCount: 1, unclassifiedCount: 1 });
  expect(actual.roleHandoffs?.handoffs[0]).toMatchObject({ from: 'Crew', to: 'Crew', kind: 'within_role', count: 1,
    caseKeys: [key('1')], observations: [{
      from: { resourceKey: 'One', resourceLabel: 'One', activity: 'A', sourceOrder: 0 },
      to: { resourceKey: 'Two', resourceLabel: 'Two', activity: 'B', sourceOrder: 1 },
    }] });
  const rolesAbsent = tracesOf([row('2', 'A', 0, { resource: 'One' }), row('2', 'B', 1, { resource: 'Two' })]);
  expect(engine.getResourceAnalysis(rolesAbsent)).not.toHaveProperty('roleHandoffs');

  const festival = engine.getResourceAnalysis(stage());
  expect(festival.resources).toHaveLength(33);
  expect(festival.handoffs).toHaveLength(72);
  const roles = festival.roleHandoffs!;
  expect(roles).toMatchObject({ roles: Array.from({ length: 5 }, () => expect.any(String)),
    withinRoleCount: 2, crossRoleCount: 373, unclassifiedCount: 0 });
  expect(roles.handoffs).toHaveLength(10);
  expect(roles.handoffs.reduce((count, edge) => count + edge.observations.length, 0)).toBe(375);
  expect(roles.handoffs.flatMap(edge => edge.observations).every(({ from, to }) => from.caseKey === to.caseKey &&
    from.resourceId && to.resourceId && from.resourceKey !== to.resourceKey)).toBe(true);
});

test('Audience daily completions are assigned in the manifest time zone and queues share their demand vector', () => {
  const traces = audience();
  const manifest = JSON.parse(read('public/datasets/dataset_manifest.json').toString('utf8'));
  const { days, timeZone, missingArrivalCaseKeys } = engine.getAudienceDays(traces, manifest.timezone);
  expect(missingArrivalCaseKeys).toEqual([]);
  expect(days.map(day => [day.date, day.attemptCount, day.completedCount, day.peakHourlyCompletedCount])).toEqual([
    ['2026-08-07', 280, 278, 225], ['2026-08-08', 320, 309, 255],
  ]);
  for (const [day, baseline, candidate, observed] of [
    [days[0], 2.023452380952381, 0.4541071428571428, 2.1967857142857143],
    [days[1], 0.7194791666666666, 0.11046875, 0.8919270833333334],
  ] as const) {
    const result = engine.compareAudienceGates(traces, { ...gateOptions, day: { date: day.date, timeZone } });
    expect(result.selection.eligibleCases).toBe(day.attemptCount);
    expect(result.selection.exclusions).toEqual([]);
    expect(result.observedWait).toMatchObject({ n: day.attemptCount, meanWaitMin: observed });
    expect(result.comparison?.baseline.meanWaitMin).toBeCloseTo(baseline, 12);
    expect(result.comparison?.candidate.meanWaitMin).toBeCloseTo(candidate, 12);
    expect(result.comparison).toMatchObject({ candidateServiceMultiplier: 1, staffingDelta: 1 });
    expect(result.comparison?.baseline.count).toBe(result.comparison?.candidate.count);
    expect(day.completionHours.reduce((count, h) => count + h.count, 0)).toBe(day.completedCount);
  }
  const all = engine.compareAudienceGates(traces, gateOptions);
  expect(all.comparison?.baseline).toMatchObject({ count: 600, meanWaitMin: 1.328, finishElapsedMin: 1558.85 });
});

test('Audience retains zero-completion hours and attributes cross-midnight attempts and completions separately', () => {
  const a = (id: string, activity: string, timestamp: string) => row(id, activity, 0, { process_type: 'audience', timestamp });
  const traces = tracesOf([
    a('Overnight', 'Join Entry Queue', '2026-08-07T23:59:00+09:00'),
    a('Overnight', 'Entry Complete', '2026-08-08T00:01:00+09:00'),
    a('Late', 'Join Entry Queue', '2026-08-08T02:58:00+09:00'),
    a('Late', 'Entry Complete', '2026-08-08T03:00:00+09:00'),
  ]);
  const timeZone = 'Asia/Seoul';
  const { days } = engine.getAudienceDays(traces, timeZone);
  expect(days.map(day => [day.attemptCount, day.completedCount, day.completionHours.map(({ hour, count }) => [hour, count])])).toEqual([
    [1, 0, [[23, 0]]], [1, 2, [[0, 1], [1, 0], [2, 0], [3, 1]]],
  ]);
  expect(engine.compareAudienceGates(traces, {
    ...gateOptions, day: { date: days[0].date, timeZone },
    service: { ...gateOptions.service, mode: 'assumed', serviceSec: 30 },
  })).toMatchObject({ selection: { eligibleCases: 1, inputs: [{ caseKey: key('Overnight', 'audience') }] },
    observedWait: { n: 0, meanWaitMin: null }, comparison: { baseline: { count: 1 } } });
  expect(engine.compareAudienceGates(traces, { ...gateOptions, day: { date: '2026-08-09', timeZone } }).comparison).toBeNull();
  expect(() => engine.compareAudienceGates(traces, { ...gateOptions, day: { date: '2026-02-30', timeZone } })).toThrow(RangeError);
  expect(() => engine.getAudienceDays(traces, '')).toThrow(RangeError);
});

test('Festival Stage As-is catches an added forbidden transition between two mapped tasks', async () => {
  interface Element { $type: string; id: string; name?: string; sourceRef?: Element; targetRef?: Element; flowElements?: Element[] }
  const require = createRequire(import.meta.url);
  const { BpmnModdle } = require('bpmn-moddle') as { BpmnModdle: new () => {
    fromXML(xml: string): Promise<{ rootElement: { rootElements: Element[] }; warnings: unknown[] }>;
  } };
  const { rootElement, warnings } = await new BpmnModdle().fromXML(read('public/bpmn/stage_as_is.bpmn').toString('utf8'));
  expect(warnings).toEqual([]);
  const elements = rootElement.rootElements.find(element => element.$type === 'bpmn:Process')!.flowElements!;
  const reference: BpmnReference = {
    nodes: elements.flatMap(({ id, name = '', $type }) => {
      const kind = $type === 'bpmn:StartEvent' ? 'start' : $type === 'bpmn:EndEvent' ? 'end'
        : $type === 'bpmn:ExclusiveGateway' ? 'xor' : $type.endsWith('Task') ? 'task' : null;
      return kind ? [{ id, name, kind }] : [];
    }),
    flows: elements.filter(element => element.$type === 'bpmn:SequenceFlow')
      .map(({ sourceRef, targetRef }) => ({ fromId: sourceRef!.id, toId: targetRef!.id })),
  };
  const traces = stage();
  expect(engine.getBpmnComparison(traces, reference, []).adjacency).toMatchObject({
    status: 'supported', checkedTransitionCount: 571, skippedTransitionCount: 0, deviations: [],
  });
  const control = tracesOf([
    row('RC-CONTROL', 'Stage Handover', 0, { process_type: 'stage' }),
    row('RC-CONTROL', 'Performance End', 1, { process_type: 'stage' }),
  ]);
  expect(engine.getBpmnComparison([...traces, ...control], reference, []).adjacency).toMatchObject({
    status: 'supported', checkedTransitionCount: 572, skippedTransitionCount: 0,
    deviations: [{ from: 'Stage Handover', to: 'Performance End', count: 1, caseKeys: [key('RC-CONTROL', 'stage')] }],
  });
});
