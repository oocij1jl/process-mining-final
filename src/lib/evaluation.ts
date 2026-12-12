/**
 * DesignEvaluationBinding identities and stale reasons (V04_CONTRACT §11).
 * Stale state is always derived by comparing stored identities with the
 * current ones; no boolean is persisted.
 */
import type { GateInput } from '../contracts';
import type { DesignEvaluationBinding, DesignEvaluationSnapshot, DesignRevisionIdentity, EvaluationStaleReason, BpmnSourceIdentity, V04ValidationApi } from '../v04-contracts';
import type { AnalysisScope } from '../contracts';
import { canonicalJson, sha256Hex } from './hash';

/** SHA-256 of the canonical JSON of the sorted [caseKey, arrivalMs, serviceSec, sourceOrder] vectors. */
export function queueInputFingerprint(inputs: readonly GateInput[]): Promise<string> {
  const rows = inputs.map((i) => [i.caseKey, i.arrivalMs, i.serviceSec, i.sourceOrder] as const);
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1] || a[2] - b[2] || a[3] - b[3]));
  return sha256Hex(canonicalJson(rows));
}

/** SHA-256 of the key-sorted canonical JSON of model + assumptions + target + benefitInput. */
export function parameterFingerprint(b: Pick<DesignEvaluationBinding, 'model' | 'assumptions' | 'target' | 'benefitInput'>): Promise<string> {
  return sha256Hex(canonicalJson({ model: b.model, assumptions: b.assumptions, target: b.target, benefitInput: b.benefitInput }));
}

export interface CurrentEvaluationContext {
  scope: AnalysisScope | null;
  provider: string;
  design: DesignRevisionIdentity | null;
  bpmn: BpmnSourceIdentity | null;
  parameterFingerprint: string | null;
  inputFingerprint: string | null;
  engineVersion: string;
}

const sameScope = (a: AnalysisScope, b: AnalysisScope | null) =>
  !!b && a.datasetId === b.datasetId && a.processKey === b.processKey && a.analysisFilterFingerprint === b.analysisFilterFingerprint;

/** Every reason why a stored evaluation no longer matches the current state (empty = current). */
export function evaluationStaleReasons(s: DesignEvaluationSnapshot, now: CurrentEvaluationContext): EvaluationStaleReason[] {
  const out: EvaluationStaleReason[] = [];
  const b = s.binding;
  if (!sameScope(b.scope, now.scope)) out.push('scope_changed');
  if (b.provider !== now.provider) out.push('provider_changed');
  if (!now.design || now.design.designId !== b.design.designId || now.design.revision !== b.design.revision || now.design.contentHash !== b.design.contentHash) out.push('design_changed');
  if ((b.bpmn?.xmlHash ?? null) !== (now.bpmn?.xmlHash ?? null)) out.push('bpmn_changed');
  if (now.parameterFingerprint !== null && now.parameterFingerprint !== s.parameterFingerprint) out.push('parameters_changed');
  if (s.inputFingerprint !== null && now.inputFingerprint !== null && now.inputFingerprint !== s.inputFingerprint) out.push('inputs_changed');
  if (s.engineVersion !== now.engineVersion) out.push('engine_changed');
  return out;
}

export const STALE_TEXT: Record<EvaluationStaleReason, string> = {
  scope_changed: 'The dataset, process or case filter changed.',
  provider_changed: 'A different analysis provider computed it.',
  design_changed: 'The design was edited after this evaluation (new design revision).',
  bpmn_changed: 'The linked BPMN revision changed.',
  parameters_changed: 'The model parameters, assumptions, target or benefit inputs changed.',
  inputs_changed: 'The queue inputs (arrivals or service times) are different now.',
  engine_changed: 'A different engine build computed it.',
};

/**
 * Stale reasons through the engine's getDesignEvaluationStaleReasons (V04 §16) when the provider
 * exports it; otherwise the same comparison locally. The stored snapshot is never modified.
 */
export function staleReasonsVia(
  api: Partial<V04ValidationApi>,
  s: DesignEvaluationSnapshot,
  now: CurrentEvaluationContext,
): EvaluationStaleReason[] {
  if (typeof api.getDesignEvaluationStaleReasons === 'function' && now.scope && now.design) {
    const binding: DesignEvaluationBinding = { ...s.binding, scope: now.scope, provider: now.provider as DesignEvaluationBinding['provider'], design: now.design, bpmn: now.bpmn };
    return api.getDesignEvaluationStaleReasons(s, {
      binding,
      inputFingerprint: now.inputFingerprint ?? s.inputFingerprint,
      parameterFingerprint: now.parameterFingerprint ?? s.parameterFingerprint,
      engineVersion: now.engineVersion,
    });
  }
  return evaluationStaleReasons(s, now);
}
