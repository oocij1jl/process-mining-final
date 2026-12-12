import type { DesignEvaluationSnapshot, EvaluationStaleReason, DesignEvaluationBinding, V04EvidenceSnapshot } from '../v04-contracts';
import { canonicalJson } from './v04-validation';

export function getDesignEvaluationStaleReasons(snapshot: DesignEvaluationSnapshot, current: {
  binding: DesignEvaluationBinding; inputFingerprint: string | null; parameterFingerprint: string; engineVersion: string;
}): EvaluationStaleReason[] {
  const reasons: EvaluationStaleReason[] = [];
  const old = snapshot.binding, next = current.binding;
  if (canonicalJson(old.scope) !== canonicalJson(next.scope)) reasons.push('scope_changed');
  if (old.provider !== next.provider) reasons.push('provider_changed');
  if (canonicalJson(old.design) !== canonicalJson(next.design)) reasons.push('design_changed');
  if (canonicalJson(old.bpmn) !== canonicalJson(next.bpmn)) reasons.push('bpmn_changed');
  if (snapshot.parameterFingerprint !== current.parameterFingerprint || canonicalJson([old.model, old.assumptions, old.target, old.benefitInput]) !== canonicalJson([next.model, next.assumptions, next.target, next.benefitInput])) reasons.push('parameters_changed');
  if (snapshot.inputFingerprint !== current.inputFingerprint) reasons.push('inputs_changed');
  if (snapshot.engineVersion !== current.engineVersion) reasons.push('engine_changed');
  return reasons;
}

/** Validates computed evidence consistency, not an untrusted JSON schema/import format. */
export function validateV04EvidenceSnapshot(snapshot: V04EvidenceSnapshot): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  try { canonicalJson(snapshot); } catch { issues.push('Nonfinite JSON numeric evidence.'); }
  if (snapshot.schemaVersion !== 'processpilot-evidence-v04-1') issues.push('Unknown evidence schema.');
  if (new Set(snapshot.selectedCaseKeys).size !== snapshot.selectedCaseKeys.length) issues.push('Duplicate selected cases.');
  for (const name of ['performance', 'kpis', 'findings', 'resources', 'audienceDays', 'readiness', 'bpmnComparison', 'schedule', 'history', 'throughput', 'drift', 'patterns'] as const) {
    const section = snapshot[name];
    if (!section || !['ok', 'not_computed', 'not_implemented', 'unavailable', 'error'].includes(section.status)) issues.push(`${name}: missing section status.`);
    else if (section.status === 'ok' ? !Object.hasOwn(section, 'data') : !section.reason) issues.push(`${name}: missing result or reason.`);
  }
  if (snapshot.performance?.status === 'ok' && canonicalJson(snapshot.performance.data.scope) !== canonicalJson(snapshot.scope)) issues.push('Performance scope mismatch.');
  if (snapshot.findings?.status === 'ok' && snapshot.findings.data.some(f => canonicalJson(f.scope) !== canonicalJson(snapshot.scope))) issues.push('Finding scope mismatch.');
  if (snapshot.kpis?.status === 'ok') for (const metric of snapshot.kpis.data) {
    if (metric.value !== null && !Number.isFinite(metric.value)) issues.push(`${metric.id}: invalid value.`);
    if (metric.evidence?.primaryKind === 'metric_contributors' && metric.id.endsWith('_mean') &&
      (metric.evidence.problemCaseKeys.min !== null || metric.evidence.problemCaseKeys.max !== null)) issues.push(`${metric.id}: aggregate mean cannot assign problem cases.`);
  }
  for (const e of snapshot.evaluations) {
    if (e.binding.model.kind !== e.result.kind || (e.result.kind === 'proposal_only' ? e.inputFingerprint !== null : !e.inputFingerprint)) issues.push(`${e.id}: evaluation model/input mismatch.`);
  }
  for (const acceptance of snapshot.draftAcceptances) {
    const proposal = snapshot.drafts.find(p => p.id === acceptance.proposalId);
    const required = ['unique_ids', 'mapping_resolved', 'same_process', 'safe_flow', 'task_semantics', 'risk_review', 'source_unchanged', 'references_resolved', 'start_end_reachable', 'gateway_exception_preserved', 'di_shapes_complete', 'di_edges_complete', 'xml_roundtrip'];
    if (!proposal || canonicalJson(proposal.source) !== canonicalJson(acceptance.source) || canonicalJson(proposal.design) !== canonicalJson(acceptance.design) ||
      acceptance.validation.phase !== 'preview' || !acceptance.validation.canAccept || acceptance.validation.checks.some(c => c.status !== 'pass') ||
      required.some(code => !acceptance.validation.checks.some(c => c.code === code && c.status === 'pass')) ||
      !/^[a-f0-9]{64}$/.test(acceptance.resultXmlHash) || !acceptance.acceptedOperationIds.length ||
      new Set(acceptance.acceptedOperationIds).size !== acceptance.acceptedOperationIds.length ||
      acceptance.acceptedOperationIds.some(id => !proposal.operations.some(o => o.operation.id === id && o.status === 'planned'))) issues.push(`${acceptance.proposalId}: invalid preview acceptance.`);
  }
  return { valid: !issues.length, issues };
}
