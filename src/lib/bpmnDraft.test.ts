import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { ToBeOperation } from '../v04-contracts';
import { applyDraftOperations, describeBpmn, insertableFlows, newModdle, validateDraftPreview } from './bpmnDraft';
import { sha256Hex } from './hash';

const stageXml = readFileSync(new URL('../../public/bpmn/stage_as_is.bpmn', import.meta.url), 'utf8');
const audienceXml = readFileSync(new URL('../../public/bpmn/audience_as_is.bpmn', import.meta.url), 'utf8');

const checklist = {
  id: 'insert-checklist', processId: 'Process_StageAsIs', kind: 'insert_task_on_safe_flow',
  flowId: 'Flow_S07', fromId: 'Gw_LineCheckMerge', toId: 'Task_TechnicalCheck',
  taskId: 'Task_StandardChecklist', taskName: 'Standard Checklist', taskType: 'bpmn:UserTask',
  laneId: 'Lane_FOH', newFlowId: 'Flow_ChecklistToTechnicalCheck',
} satisfies ToBeOperation;

const stageMapping = [
  'Stage Handover', 'Stage Setup', 'Line Check', 'Technical Check', 'Technical Troubleshooting',
  'Technical Recheck', 'Stage Ready', 'Performance Start', 'Performance End',
].map((activity) => ({ activity, taskId: `Task_${activity.replace(/ /g, '')}`, status: 'exact' as const }));

async function stageDescriptor() {
  return (await describeBpmn(stageXml, { docRef: 'stage_as_is.bpmn', modelId: null, revision: null })).descriptor;
}

describe('BPMN safety descriptor', () => {
  test('describes the Stage As-is model from the full XML, including DI and collaboration IDs', async () => {
    const d = await stageDescriptor();
    expect(d.source.xmlHash).toBe(await sha256Hex(stageXml));
    expect(d.source.xmlHash).toMatch(/^[0-9a-f]{64}$/);
    expect(d.elementIds).toEqual(expect.arrayContaining(['Collaboration_StageAsIs', 'Participant_Artist', 'Task_TechnicalCheck_di', 'Flow_S07_di', 'Note_LineCheck']));
    expect(d.lanes.map((l) => l.id)).toEqual(['Lane_StageManager', 'Lane_Backline', 'Lane_Monitor', 'Lane_FOH', 'Lane_IssueOwner']);
    const handover = d.nodes.find((n) => n.id === 'Task_StageHandover')!;
    expect(handover).toMatchObject({ type: 'bpmn:UserTask', laneIds: ['Lane_StageManager'], messageFlowIds: ['MsgFlow_ArtistArrives'] });
    expect(handover.dataAssociationIds).toEqual(['DIA_DataObject_RunOfShow_Task_StageHandover']);
    const merge = d.nodes.find((n) => n.id === 'Gw_LineCheckMerge')!;
    expect(merge).toMatchObject({ type: 'bpmn:ExclusiveGateway', incomingFlowIds: ['Flow_S05', 'Flow_S06'], outgoingFlowIds: ['Flow_S07'] });
    expect(d.flows.find((f) => f.id === 'Flow_S07')).toEqual({ id: 'Flow_S07', processId: 'Process_StageAsIs', fromId: 'Gw_LineCheckMerge', toId: 'Task_TechnicalCheck', condition: null, isDefault: false, hasExtensions: false });
    expect(insertableFlows(d).map((f) => f.id)).toContain('Flow_S07');
  });
});

describe('To-be draft application and preview validation', () => {
  test('inserts Standard Checklist before Technical Check and keeps every existing branch and loop', async () => {
    const d = await stageDescriptor();
    const applied = await applyDraftOperations(stageXml, [checklist]);
    const { elementsById: el } = await newModdle().fromXML(applied.xml, 'bpmn:Definitions');
    const task = el.Task_StandardChecklist;
    expect(task.$type).toBe('bpmn:UserTask');
    expect(task.name).toBe('Standard Checklist');
    expect(el.Flow_S07.sourceRef.id).toBe('Gw_LineCheckMerge');
    expect(el.Flow_S07.targetRef.id).toBe('Task_StandardChecklist');
    expect(el.Flow_ChecklistToTechnicalCheck.targetRef.id).toBe('Task_TechnicalCheck');
    expect(el.Task_TechnicalCheck.incoming.map((f: { id: string }) => f.id)).toEqual(['Flow_ChecklistToTechnicalCheck']);
    expect(el.Lane_FOH.flowNodeRef.map((n: { id: string }) => n.id)).toContain('Task_StandardChecklist');
    // Line check branch, troubleshooting/recheck loop and every original element are preserved.
    for (const id of ['Flow_S04', 'Flow_S05', 'Flow_S06', 'Flow_S10', 'Flow_S15', 'Task_TechnicalRecheck', 'Task_TechnicalTroubleshooting', 'Gw_RecheckPassed', 'MsgFlow_WalkOn']) {
      expect(el[id]).toBeDefined();
    }
    for (const id of d.elementIds) expect(el[id], id).toBeDefined();
    expect(el.Task_StandardChecklist_di.bounds).toMatchObject({ width: 130, height: 80 });

    const validation = await validateDraftPreview({
      sourceXml: stageXml, resultXml: applied.xml, descriptor: d, operations: [checklist], mapping: stageMapping,
      safety: { risk: null, automationApproved: false }, createdIds: applied.createdIds, changedIds: applied.changedIds,
    });
    expect(validation.checks.map((c) => c.code)).toEqual([
      'unique_ids', 'mapping_resolved', 'same_process', 'safe_flow', 'task_semantics', 'risk_review', 'source_unchanged',
      'references_resolved', 'start_end_reachable', 'gateway_exception_preserved', 'di_shapes_complete', 'di_edges_complete', 'xml_roundtrip',
    ]);
    expect(validation.checks.filter((c) => c.status !== 'pass')).toEqual([]);
    expect(validation.canAccept).toBe(true);
  });

  test('re-applying the same operations to the same source gives byte-identical XML', async () => {
    const a = await applyDraftOperations(stageXml, [checklist]);
    const b = await applyDraftOperations(stageXml, [checklist]);
    expect(await sha256Hex(a.xml)).toBe(await sha256Hex(b.xml));
  });

  test('blocks an insertion whose new ID already exists and never keeps a partial result', async () => {
    await expect(applyDraftOperations(stageXml, [{ ...checklist, taskId: 'Task_TechnicalRecheck' }])).rejects.toThrow(/already used/);
    await expect(applyDraftOperations(stageXml, [{ ...checklist, flowId: 'Flow_S08' }])).rejects.toThrow(/does not connect/);
  });

  test('a conditional or task-with-data target fails preview validation', async () => {
    const d = await stageDescriptor();
    // Flow_S02 → Task_StageSetup: target has a data input association and a message flow.
    const op: ToBeOperation = { ...checklist, id: 'bad', flowId: 'Flow_S02', fromId: 'Task_StageHandover', toId: 'Task_StageSetup', laneId: 'Lane_Backline', taskId: 'Task_X', newFlowId: 'Flow_X' };
    const applied = await applyDraftOperations(stageXml, [op]);
    const v = await validateDraftPreview({
      sourceXml: stageXml, resultXml: applied.xml, descriptor: d, operations: [op], mapping: stageMapping,
      safety: { risk: null, automationApproved: false }, createdIds: applied.createdIds, changedIds: applied.changedIds,
    });
    expect(v.canAccept).toBe(false);
    expect(v.checks.find((c) => c.code === 'task_semantics')?.status).toBe('fail');
  });

  test('annotation, documentation, rename, lane move and ServiceTask retype each validate and keep IDs', async () => {
    const d = await stageDescriptor();
    const ops: ToBeOperation[] = [
      { id: 'a', processId: 'Process_StageAsIs', kind: 'annotate_task', taskId: 'Task_TechnicalCheck', text: 'Use the standard checklist.', annotationId: 'Note_Draft1', associationId: 'Assoc_Draft1' },
      { id: 'b', processId: 'Process_StageAsIs', kind: 'set_documentation', taskId: 'Task_LineCheck', text: 'Checklist reference.', mode: 'append' },
      { id: 'c', processId: 'Process_StageAsIs', kind: 'rename_task', taskId: 'Task_StageReady', name: 'Stage Ready Confirmation', originalActivity: 'Stage Ready' },
      { id: 'd', processId: 'Process_StageAsIs', kind: 'move_to_existing_lane', taskId: 'Task_LineCheck', fromLaneId: 'Lane_Monitor', toLaneId: 'Lane_Backline' },
      { id: 'e', processId: 'Process_StageAsIs', kind: 'retype_task', taskId: 'Task_TechnicalRecheck', fromType: 'bpmn:UserTask', toType: 'bpmn:ServiceTask' },
    ];
    const applied = await applyDraftOperations(stageXml, ops);
    const { elementsById: el } = await newModdle().fromXML(applied.xml, 'bpmn:Definitions');
    expect(el.Note_Draft1.$type).toBe('bpmn:TextAnnotation');
    expect(el.Task_StageReady.name).toBe('Stage Ready Confirmation');
    expect(el.Task_TechnicalRecheck.$type).toBe('bpmn:ServiceTask');
    expect(el.Task_TechnicalRecheck.incoming[0].id).toBe('Flow_S12');
    expect(el.Flow_S12.targetRef.id).toBe('Task_TechnicalRecheck');
    expect(el.Lane_Backline.flowNodeRef.map((n: { id: string }) => n.id)).toContain('Task_LineCheck');
    const base = { sourceXml: stageXml, resultXml: applied.xml, descriptor: d, operations: ops, mapping: stageMapping, createdIds: applied.createdIds, changedIds: applied.changedIds };
    const unapproved = await validateDraftPreview({ ...base, safety: { risk: null, automationApproved: false } });
    expect(unapproved.checks.find((c) => c.code === 'risk_review')?.status).toBe('fail');
    const approved = await validateDraftPreview({ ...base, safety: { risk: 'low', automationApproved: true } });
    expect(approved.checks.filter((c) => c.status !== 'pass')).toEqual([]);
  });

  test('a changed source is reported as stale', async () => {
    const d = await stageDescriptor();
    const changedSource = stageXml.replace('Changeover slot begins', 'Changeover slot starts');
    const applied = await applyDraftOperations(changedSource, [checklist]);
    const v = await validateDraftPreview({
      sourceXml: changedSource, resultXml: applied.xml, descriptor: d, operations: [checklist], mapping: stageMapping,
      safety: { risk: null, automationApproved: false }, createdIds: applied.createdIds, changedIds: applied.changedIds,
    });
    expect(v.checks.find((c) => c.code === 'source_unchanged')?.status).toBe('fail');
    expect(v.canAccept).toBe(false);
  });

  test('other bundled models parse into descriptors', async () => {
    const d = (await describeBpmn(audienceXml, { docRef: 'audience_as_is.bpmn', modelId: null, revision: null })).descriptor;
    expect(d.nodes.length).toBeGreaterThan(5);
    expect(new Set(d.elementIds).size).toBe(d.elementIds.length);
  });
});
