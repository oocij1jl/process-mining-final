import type { ToBeOperation, V04EngineApi, DraftValidationCode } from '../v04-contracts';

/** Plans against a neutral descriptor. XML mutations and preview approval belong to the UI. */
export const planToBeDraft: V04EngineApi['planToBeDraft'] = request => {
  const { model, lever } = request;
  const hash = /^[a-f0-9]{64}$/;
  if (!request.id || !request.design.designId || !Number.isSafeInteger(request.design.revision) || request.design.revision < 0 ||
      !hash.test(model.source.xmlHash) || !hash.test(request.design.contentHash) ||
      !['eliminate', 'simplify', 'automate', 'parallelize', 'reallocate', 'standardize', 'reorder'].includes(lever)) throw new RangeError('Invalid proposal identity or lever.');
  const ids = new Set(model.elementIds);
  const nodes = new Map(model.nodes.map(n => [n.id, n]));
  const flows = new Map(model.flows.map(f => [f.id, f]));
  const lanes = new Map(model.lanes.map(l => [l.id, l]));
  const described = [...model.nodes, ...model.flows, ...model.lanes].map(e => e.id);
  if (ids.size !== model.elementIds.length || described.length !== new Set(described).size || described.some(id => !ids.has(id)) ||
    model.flows.some(f => !nodes.has(f.fromId) || !nodes.has(f.toId)) || model.nodes.some(n =>
      n.incomingFlowIds.some(id => flows.get(id)?.toId !== n.id) || n.outgoingFlowIds.some(id => flows.get(id)?.fromId !== n.id) ||
      model.flows.some(f => (f.fromId === n.id && !n.outgoingFlowIds.includes(f.id)) || (f.toId === n.id && !n.incomingFlowIds.includes(f.id))) ||
      n.laneIds.some(id => !lanes.has(id)))) throw new RangeError('Malformed BPMN descriptor IDs or references.');
  const opIds = new Set<string>();
  const reserved = new Map<string, number>();
  const touched = new Map<string, string[]>();
  for (const op of request.requestedOperations) {
    if (!op.id || opIds.has(op.id)) throw new RangeError('Operation IDs must be unique.');
    opIds.add(op.id);
    const fresh = op.kind === 'insert_task_on_safe_flow' ? [op.taskId, op.newFlowId] : op.kind === 'annotate_task' ? [op.annotationId, op.associationId] : [];
    fresh.forEach(id => reserved.set(id, (reserved.get(id) ?? 0) + 1));
    const target = op.kind === 'insert_task_on_safe_flow' ? op.flowId : op.taskId;
    touched.set(target, [...(touched.get(target) ?? []), op.kind]);
  }
  const safe = (n: (typeof model.nodes)[number]) => !n.hasExecutionSemantics && !n.boundaryEventIds.length && !n.messageFlowIds.length && !n.dataAssociationIds.length;
  const allowed: Record<string, readonly ToBeOperation['kind'][]> = {
    eliminate: [], parallelize: [], reorder: [], simplify: ['rename_task'],
    automate: ['retype_task'], reallocate: ['move_to_existing_lane'], standardize: ['insert_task_on_safe_flow'],
  };
  const operations = request.requestedOperations.map(operation => {
    const result = (status: 'planned' | 'manual_required' | 'blocked', reason: string) => ({ operation: structuredClone(operation), status, reason });
    const documentation = operation.kind === 'annotate_task' || operation.kind === 'set_documentation';
    if (!documentation && !allowed[lever].includes(operation.kind)) return result('manual_required', 'This lever requires manual modeling for this operation.');
    const targetId = operation.kind === 'insert_task_on_safe_flow' ? operation.toId : operation.taskId;
    const node = nodes.get(targetId);
    if (!node || !node.type.endsWith('Task') || node.processId !== operation.processId) return result('blocked', 'Select a task in the same process.');
    if (!request.mapping.some(m => m.taskId === targetId && (m.status === 'exact' || m.status === 'mapped_by_user') && request.affectedActivities.includes(m.activity))) return result('blocked', 'Resolve the affected activity mapping to this task.');
    const fresh = operation.kind === 'insert_task_on_safe_flow' ? [operation.taskId, operation.newFlowId] : operation.kind === 'annotate_task' ? [operation.annotationId, operation.associationId] : [];
    if (fresh.some(id => !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(id) || ids.has(id) || reserved.get(id)! > 1)) return result('blocked', 'New element IDs collide or are invalid.');
    const target = operation.kind === 'insert_task_on_safe_flow' ? operation.flowId : operation.taskId;
    const kinds = touched.get(target)!;
    if (kinds.filter(k => k === operation.kind).length > 1 || (kinds.includes('retype_task') && kinds.includes('move_to_existing_lane'))) return result('blocked', 'Conflicting operations target the same element.');
    if (documentation) {
      if (!operation.text.trim() || (operation.kind === 'set_documentation' && operation.mode !== 'append')) return result('blocked', 'Append nonblank documentation only.');
    } else if (operation.kind === 'rename_task') {
      if (!operation.name.trim() || !request.mapping.some(m => m.taskId === operation.taskId && m.activity === operation.originalActivity && ['exact', 'mapped_by_user'].includes(m.status))) return result('blocked', 'Keep the original mapped activity for an explicit rename override.');
    } else if (operation.kind === 'retype_task') {
      if (!request.safety.automationApproved || !['low', 'medium'].includes(request.safety.risk ?? '')) return result('manual_required', 'Explicit automation approval and low/medium risk assessment are required.');
      if (!['bpmn:Task', 'bpmn:UserTask', 'bpmn:ManualTask'].includes(operation.fromType) || node.type !== operation.fromType || operation.toType !== 'bpmn:ServiceTask' || !safe(node)) return result('blocked', 'Task semantics cannot be safely replaced.');
    } else if (operation.kind === 'move_to_existing_lane') {
      if (node.laneIds.length !== 1 || node.laneIds[0] !== operation.fromLaneId || lanes.get(operation.fromLaneId)?.processId !== operation.processId ||
        lanes.get(operation.toLaneId)?.processId !== operation.processId || operation.toLaneId === operation.fromLaneId) return result('blocked', 'Choose distinct existing lanes in this process with exact membership.');
    } else if (operation.kind === 'insert_task_on_safe_flow') {
      const flow = flows.get(operation.flowId), source = nodes.get(operation.fromId);
      const lane = lanes.get(operation.laneId);
      if (!flow || !source || flow.fromId !== operation.fromId || flow.toId !== operation.toId || flow.processId !== operation.processId || source.processId !== operation.processId ||
        lane?.processId !== operation.processId || flow.condition !== null || flow.isDefault || flow.hasExtensions || node.incomingFlowIds.length !== 1 || !safe(node) || !safe(source) ||
        !(source.type.endsWith('Task') || (source.type === 'bpmn:ExclusiveGateway' && source.outgoingFlowIds.length === 1)) ||
        !operation.taskName.trim() || !['bpmn:Task', 'bpmn:UserTask'].includes(operation.taskType)) return result('blocked', 'Insertion requires an unconditional safe flow, a plain task or XOR merge, and a single-incoming target.');
    } else return result('blocked', 'Unsupported operation.');
    return result('planned', 'Apply to a copy; validate XML, preserved semantics and DI before preview acceptance.');
  });
  const planned = operations.filter(o => o.status === 'planned');
  const codes: DraftValidationCode[] = ['unique_ids', 'mapping_resolved', 'same_process', 'safe_flow', 'task_semantics', 'risk_review', 'source_unchanged', 'references_resolved', 'start_end_reachable', 'gateway_exception_preserved', 'di_shapes_complete', 'di_edges_complete', 'xml_roundtrip'];
  return { id: request.id, scope: { ...request.scope }, provider: request.provider, design: { ...request.design }, source: { ...model.source }, lever,
    ruleVersion: 'v04-tobe-1', findingIds: [...request.findingIds], operations,
    manualInstructions: [request.changeNote, ...operations.filter(o => o.status !== 'planned').map(o => o.reason),
      ...(['eliminate', 'parallelize', 'reorder'].includes(lever) ? ['Review dependencies and exceptions with the process owner; edit topology manually.'] : [])].filter(Boolean),
    changeKind: !planned.length ? 'manual_required' : planned.every(o => ['annotate_task', 'set_documentation'].includes(o.operation.kind)) ? 'documentation_only' : 'structural_change',
    validation: { phase: 'preflight', canAccept: false, checks: codes.map(code => ({ code,
      status: ['unique_ids', 'references_resolved'].includes(code) ? 'pass' : 'not_checked', elementIds: [],
      message: ['unique_ids', 'references_resolved'].includes(code) ? 'Source descriptor checked; individual operation guards are listed above.' : 'UI must validate the generated copy against the unchanged source before acceptance.' })) } };
};
