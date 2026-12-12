import { expect, expectTypeOf, test } from 'vitest';
import { readFileSync } from 'node:fs';
import * as engine from '../../src/engine';
import { callEngine, realEngine } from '../../src/adapters/engineAdapter';
import type { FindingAnalysis, GapSummary, Metric } from '../../src/contracts';
import type { AudienceDay, BpmnComparison, V03EngineApi } from '../../src/v03-contracts';
import type { RedesignLever } from '../../src/state/types';
import type {
  AdvanceReplayCursor, DesignEvaluationBinding, EvidenceSection, RedesignLeverV04,
  ReplayScopeIdentity, ToBeOperation, V04EngineApi, WholeCaseFilter,
} from '../../src/v04-contracts';

test('existing replay export matches the public contract and can be called through the adapter', () => {
  expectTypeOf(engine.advanceReplayCursor).toEqualTypeOf<AdvanceReplayCursor>();
  expectTypeOf<V03EngineApi['advanceReplayCursor']>().toEqualTypeOf<AdvanceReplayCursor>();
  const result = callEngine(realEngine, 'advanceReplayCursor',
    { startMs: 0, endMs: 100_001 }, 0, 100.001, 10);
  expect(result).toEqual({ status: 'ok', fn: 'advanceReplayCursor', data: { cursorMs: 60_000, ended: false } });
  expect(callEngine(realEngine, 'advanceReplayCursor',
    { startMs: 0, endMs: 100_001 }, 0, 1000, 10)).toMatchObject({ data: { cursorMs: 100_000, ended: true } });
  const oldProvider = { ...realEngine, advanceReplayCursor: undefined };
  expect(callEngine(oldProvider, 'advanceReplayCursor', { startMs: 0, endMs: 1 }, 0, 0, 1))
    .toMatchObject({ status: 'not_implemented' });
});

test('legacy DTOs remain valid without any v0.4 extension', () => {
  const metric: Metric = {
    id: 'case_elapsed_mean', value: 20, unit: 'min', n: 2, eligible: 2,
    definition: 'Observed case span.', caseKeys: ['C1', 'C2'],
  };
  const gap: GapSummary = { metricType: 'inter_event', from: 'A', to: 'B', meanMin: 3, n: 1, caseKeys: ['C1'] };
  const day: AudienceDay = {
    date: '2026-08-07', observationWindow: { startMs: 0, endMs: 1 },
    attemptCount: 1, attemptCaseKeys: ['C1'], completedCount: 0, completedCaseKeys: [],
    completionHours: [{ hour: 12, count: 0, caseKeys: [] }], peakHourlyCompletedCount: 0,
  };
  const comparison: BpmnComparison = {
    mapping: [], referenceOnlyTaskIds: [], mappedActivityCount: 0, discoveredActivityCount: 0,
    mappedOccurrenceCount: 0, discoveredOccurrenceCount: 0,
    adjacency: { status: 'supported', reason: null, checkedTransitionCount: 0, skippedTransitionCount: 0, deviations: [] },
  };
  expectTypeOf<FindingAnalysis['performanceInterpretation']>().toEqualTypeOf<
    ReturnType<V04EngineApi['getPerformanceInterpretation']> | undefined
  >();
  expect(metric.evidence).toBeUndefined();
  expect(gap.statistics).toBeUndefined();
  expect(day.rejectedCount).toBeUndefined();
  expect(comparison.observedTransitions).toBeUndefined();
});

test('contract identities preserve absent/empty filters, provider, completion and index revision', () => {
  const unrestricted: WholeCaseFilter = {};
  const empty: WholeCaseFilter = { caseKeys: [] };
  const identity: ReplayScopeIdentity = ['dataset-a', 'engine', 'stage', 'all', 'null', 1];
  const next: ReplayScopeIdentity = ['dataset-b', 'engine', 'stage', 'all', 'null', 1];
  expect(JSON.stringify(identity)).not.toBe(JSON.stringify(next));
  expect(JSON.stringify(unrestricted)).not.toBe(JSON.stringify(empty));
  const missing: EvidenceSection<number> = { status: 'not_computed', reason: 'Not run.' };
  const zero: EvidenceSection<number> = { status: 'ok', data: 0 };
  expect(JSON.parse(JSON.stringify([missing, zero]))).toEqual([missing, zero]);
});

test('shared To-be operation vocabulary matches UI levers and supports the explicit checklist fixture', () => {
  expectTypeOf<RedesignLeverV04>().toEqualTypeOf<RedesignLever>();
  const insertion = {
    id: 'insert-checklist', processId: 'Process_StageAsIs', kind: 'insert_task_on_safe_flow',
    flowId: 'Flow_S07', fromId: 'Gw_LineCheckMerge', toId: 'Task_TechnicalCheck',
    taskId: 'Task_StandardChecklist', taskName: 'Standard Checklist', taskType: 'bpmn:UserTask',
    laneId: 'Lane_FOH', newFlowId: 'Flow_ChecklistToTechnicalCheck',
  } satisfies ToBeOperation;
  expect(JSON.parse(JSON.stringify(insertion))).toEqual(insertion);
  const xml = readFileSync(new URL('../../public/bpmn/stage_as_is.bpmn', import.meta.url), 'utf8');
  expect(xml).toContain(`id="${insertion.processId}"`);
  expect(xml).toContain(`id="${insertion.laneId}"`);
  expect(xml).toContain(`id="${insertion.flowId}" sourceRef="${insertion.fromId}" targetRef="${insertion.toId}"`);
  expect(xml).not.toContain(`id="${insertion.taskId}"`);
  expect(xml).not.toContain(`id="${insertion.newFlowId}"`);
  // This is a type/serialization fixture, not a planner or XML application test.
});

// These non-executed examples are checked by tsc. They prevent unsafe vocabulary
// and invented runtime methods from silently entering the shared boundary.
function negativeTypeExamples() {
  // @ts-expect-error Delete/rewire is deliberately outside the automatic operations.
  const removal: ToBeOperation = { id: 'x', processId: 'P', kind: 'remove_task', taskId: 'A' };
  // @ts-expect-error A successful evidence section requires the actual result.
  const fabricated: EvidenceSection<Metric> = { status: 'ok' };
  // @ts-expect-error A queue binding cannot omit explicit input and comparison parameters.
  const unconfigured: DesignEvaluationBinding['model'] = { kind: 'generic_queue' };
  // @ts-expect-error A single-station contract does not expose full BPMN simulation.
  type UnsupportedSimulation = V04EngineApi['simulateBpmn'];
  void [removal, fabricated, unconfigured];
}
void negativeTypeExamples;
