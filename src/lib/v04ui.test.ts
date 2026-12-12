import { describe, expect, test } from 'vitest';
import type { DFG } from '../contracts';
import type { DesignRecord } from '../state/types';
import type { DesignEvaluationSnapshot } from '../v04-contracts';
import { completionDefinitionKey, fromLocalInput, replayScopeIdentity, toLocalInput } from './replayScope';
import { selectActivityDisplay, visibleTerminals } from './displayFilter';
import { designCanonical, designContentHash, sha256Hex } from './hash';
import { evaluationStaleReasons, parameterFingerprint, queueInputFingerprint } from './evaluation';

const scope = { datasetId: 'd1', processKey: 'audience', analysisFilterFingerprint: 'f1' };

describe('replay scope identity', () => {
  test('tuple order and completion key', () => {
    expect(completionDefinitionKey(null)).toBe('null');
    expect(completionDefinitionKey(['B', 'A', 'B'])).toBe('["A","B"]');
    expect(replayScopeIdentity(scope, 'engine', ['Done'], 3)).toEqual(['d1', 'engine', 'audience', 'f1', '["Done"]', 3]);
    expect(() => replayScopeIdentity(scope, 'engine', null, 0)).toThrow(RangeError);
  });
  test('datetime-local round trip keeps milliseconds and rejects rolled-over dates', () => {
    const ms = new Date(2026, 7, 7, 12, 3, 4, 56).getTime();
    expect(fromLocalInput(toLocalInput(ms))).toBe(ms);
    expect(fromLocalInput('2026-06-31T10:00')).toBeNull();
    expect(fromLocalInput('nonsense')).toBeNull();
  });
});

describe('activity display filter', () => {
  const dfg = {
    nodes: [{ activity: 'A', count: 10 }, { activity: 'B', count: 2 }, { activity: 'C', count: 9 }],
    edges: [{ from: 'A', to: 'B', count: 2 }, { from: 'B', to: 'C', count: 2 }, { from: 'A', to: 'C', count: 8 }],
    starts: { A: 10 },
    ends: { C: 9, B: 1 },
  } as unknown as DFG;
  test('hides rare activities without bridging new edges', () => {
    const r = selectActivityDisplay(dfg, { minActivityCount: 3, minEdgeCount: 1 });
    expect(r.visibleActivities).toEqual(['A', 'C']);
    expect(r.visibleEdges).toEqual([{ from: 'A', to: 'C' }]);
    expect(r).toMatchObject({ hiddenActivityCount: 1, hiddenEdgeCount: 2 });
    expect(visibleTerminals(dfg, r.visibleActivities, 1)).toMatchObject({ starts: [['A', 10]], ends: [['C', 9]], total: 3 });
  });
  test('rejects non-positive thresholds', () => {
    expect(() => selectActivityDisplay(dfg, { minActivityCount: 0, minEdgeCount: 1 })).toThrow(RangeError);
  });
});

const design = (over: Partial<DesignRecord> = {}): DesignRecord => ({
  id: 'des1', title: 'Add a lane checker', findingIds: [], kind: 'simulation', lever: 'reallocate', affectedActivities: ['Ticket Verification', 'Bag Check'],
  affectedResources: [], targetMetricId: null, changeNote: 'One more gate.', status: 'draft', createdAt: 1, updatedAt: 2, scope, evaluation: 'quantitative',
  ...over,
} as unknown as DesignRecord);

describe('content identities', () => {
  test('sha256 matches a known vector', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  test('design hash ignores ids, timestamps and activity order but not user text', async () => {
    const a = design();
    const b = design({ id: 'other', createdAt: 9, updatedAt: 99, affectedActivities: ['Bag Check', 'Ticket Verification', 'Bag Check'] });
    expect(designCanonical(a)).toBe(designCanonical(b));
    expect(await designContentHash(a)).not.toBe(await designContentHash(design({ changeNote: 'One more gate!' })));
  });
  test('queue input fingerprint is order independent and value sensitive', async () => {
    const x = [{ caseKey: 'b', arrivalMs: 2, serviceSec: 5, sourceOrder: 1 }, { caseKey: 'a', arrivalMs: 1, serviceSec: 4, sourceOrder: 0 }];
    expect(await queueInputFingerprint(x)).toBe(await queueInputFingerprint([...x].reverse()));
    expect(await queueInputFingerprint(x)).not.toBe(await queueInputFingerprint([{ ...x[0]!, serviceSec: 6 }, x[1]!]));
  });
});

describe('evaluation stale reasons', () => {
  test('derives each reason from stored identities', async () => {
    const model = { kind: 'proposal_only' as const, reason: 'Manual change' };
    const binding = {
      id: 'b1', revision: 1, design: { designId: 'des1', revision: 2, contentHash: 'h2' }, bpmn: null, scope, provider: 'engine' as const,
      affectedActivities: [], model, assumptions: [], target: null, benefitInput: null,
    };
    const pf = await parameterFingerprint(binding);
    const snap: DesignEvaluationSnapshot = { id: 'e1', scenarioRevision: 0, createdAt: 1, engineVersion: 'v1', parameterFingerprint: pf, benefitResult: null, binding, inputFingerprint: null, result: { kind: 'proposal_only', reason: 'Manual change' } };
    const now = { scope, provider: 'engine', design: binding.design, bpmn: null, parameterFingerprint: pf, inputFingerprint: null, engineVersion: 'v1' };
    expect(evaluationStaleReasons(snap, now)).toEqual([]);
    expect(evaluationStaleReasons(snap, { ...now, design: { ...binding.design, revision: 3, contentHash: 'h3' } })).toEqual(['design_changed']);
    expect(evaluationStaleReasons(snap, { ...now, scope: { ...scope, analysisFilterFingerprint: 'f2' }, engineVersion: 'v2' })).toEqual(['scope_changed', 'engine_changed']);
    expect(evaluationStaleReasons(snap, { ...now, bpmn: { docRef: 'x', modelId: null, revision: 1, xmlHash: 'abc' } })).toEqual(['bpmn_changed']);
  });
});
