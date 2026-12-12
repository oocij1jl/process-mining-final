/**
 * Builds DesignEvaluationSnapshots (V04_CONTRACT §11) from a finished run and
 * derives the current identities used for stale checks. The result inside a
 * snapshot is the engine output as computed; nothing is relabelled later.
 */
import { useEffect, useState } from 'react';
import type { AnalysisScope, GateInput } from '../contracts';
import type { AudienceGateComparison, QueueComparison, QueueInputSelection } from '../v03-contracts';
import type { BpmnSourceIdentity, DesignEvaluationBinding, DesignEvaluationModel, DesignEvaluationSnapshot, DesignRevisionIdentity } from '../v04-contracts';
import { designContentHash, designRevision } from '../lib/hash';
import { parameterFingerprint, queueInputFingerprint } from '../lib/evaluation';
import { ENGINE_VERSION } from '../lib/version';
import type { DesignRecord, ProcessWorkspace, ProviderKind } from './types';
import { uid } from './store';

export async function designIdentity(d: DesignRecord): Promise<DesignRevisionIdentity> {
  return { designId: d.id, revision: designRevision(d), contentHash: await designContentHash(d) };
}

/** The design's linked To-be revision, when its exact XML hash is recorded. */
export function bpmnIdentity(d: DesignRecord, ws: ProcessWorkspace): BpmnSourceIdentity | null {
  const ref = d.toBeBpmnRef ? (ws.bpmnRevisions ?? []).find((r) => r.docName === d.toBeBpmnRef) : undefined;
  return ref?.xmlHash ? { docRef: ref.docName, modelId: ref.modelId, revision: ref.revision, xmlHash: ref.xmlHash } : null;
}

/** Current design identity (async hash), null while computing or with no design. */
export function useDesignIdentity(d: DesignRecord | null): DesignRevisionIdentity | null {
  const [id, setId] = useState<DesignRevisionIdentity | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!d) {
      setId(null);
      return;
    }
    void designIdentity(d).then((x) => !cancelled && setId(x));
    return () => {
      cancelled = true;
    };
  }, [d]);
  return id;
}

/** Current identities of several designs (async hashes), keyed by design id. */
export function useDesignIdentities(designs: readonly DesignRecord[]): ReadonlyMap<string, DesignRevisionIdentity> {
  const [ids, setIds] = useState<ReadonlyMap<string, DesignRevisionIdentity>>(new Map());
  useEffect(() => {
    let cancelled = false;
    void Promise.all(designs.map((d) => designIdentity(d))).then((xs) => !cancelled && setIds(new Map(xs.map((x) => [x.designId, x]))));
    return () => {
      cancelled = true;
    };
  }, [designs]);
  return ids;
}

type Common = { design: DesignRecord; ws: ProcessWorkspace; scope: AnalysisScope; provider: ProviderKind; assumptions: string[] };

async function binding(c: Common, model: DesignEvaluationModel): Promise<DesignEvaluationBinding> {
  return {
    id: uid('bind'),
    revision: (c.ws.evaluationSnapshots ?? []).filter((s) => s.binding.design.designId === c.design.id).length + 1,
    design: await designIdentity(c.design),
    bpmn: bpmnIdentity(c.design, c.ws),
    scope: c.scope,
    provider: c.provider,
    affectedActivities: [...new Set(c.design.affectedActivities)].sort(),
    model,
    assumptions: c.assumptions,
    target: c.design.targetMetricId ? c.ws.targets.find((t) => t.metricId === c.design.targetMetricId) ?? null : null,
    benefitInput: null,
  };
}

function base(scenarioRevision: number) {
  return { id: uid('eval'), scenarioRevision, createdAt: Date.now(), engineVersion: ENGINE_VERSION, benefitResult: null };
}

export async function festivalGateEvaluation(
  c: Common & { scenarioRevision: number; model: Extract<DesignEvaluationModel, { kind: 'festival_gate' }>; result: AudienceGateComparison },
): Promise<DesignEvaluationSnapshot> {
  const b = (await binding(c, c.model)) as DesignEvaluationBinding & { model: typeof c.model };
  return {
    ...base(c.scenarioRevision),
    binding: b,
    parameterFingerprint: await parameterFingerprint(b),
    inputFingerprint: await queueInputFingerprint(c.result.selection.inputs),
    result: { kind: 'festival_gate', result: c.result },
  };
}

export async function genericQueueEvaluation(
  c: Common & { scenarioRevision: number; model: Extract<DesignEvaluationModel, { kind: 'generic_queue' }>; selection: QueueInputSelection; result: QueueComparison },
): Promise<DesignEvaluationSnapshot> {
  const b = (await binding(c, c.model)) as DesignEvaluationBinding & { model: typeof c.model };
  return {
    ...base(c.scenarioRevision),
    binding: b,
    parameterFingerprint: await parameterFingerprint(b),
    inputFingerprint: await queueInputFingerprint(c.selection.inputs),
    result: { kind: 'generic_queue', selection: c.selection, result: c.result },
  };
}

export async function proposalOnlyEvaluation(c: Common & { reason: string }): Promise<DesignEvaluationSnapshot> {
  const model = { kind: 'proposal_only', reason: c.reason } as const;
  const b = (await binding(c, model)) as DesignEvaluationBinding & { model: typeof model };
  return {
    ...base(0),
    binding: b,
    parameterFingerprint: await parameterFingerprint(b),
    inputFingerprint: null,
    result: { kind: 'proposal_only', reason: c.reason },
  };
}

export const inputFingerprintOf = (inputs: readonly GateInput[]) => queueInputFingerprint(inputs);
