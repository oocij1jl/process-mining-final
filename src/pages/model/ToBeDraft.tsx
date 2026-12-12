/**
 * Design → To-be draft (V04_CONTRACT §10). Steps:
 *  1. The UI parses the reference XML into a safety descriptor (lib/bpmnDraft).
 *  2. The user chooses operations explicitly (targets, lanes, names; new IDs are
 *     fixed before the call). Nothing is inferred from activity names.
 *  3. The engine planner (planToBeDraft) marks each operation planned /
 *     manual_required / blocked. Without the planner nothing is applied.
 *  4. Preview: the planned subset is applied to a separate copy and validated
 *     against the original XML. The existing revisions and the design stay unchanged.
 *  5. Acceptance (explicit): a new revision with a ToBeDraftAcceptance record.
 */
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import type { BpmnComparison, BpmnMappingOverride } from '../../v03-contracts';
import type {
  BpmnDraftModel,
  DraftValidation,
  RedesignLeverV04,
  ToBeDraftAcceptance,
  ToBeDraftProposal,
  ToBeDraftRequest,
  ToBeOperation,
} from '../../v04-contracts';
import { callEngine, hasCapability, V04_PENDING_MESSAGE, type EngineResult } from '../../adapters/engineAdapter';
import { useAnalysis } from '../../state/analysis';
import { uid, useStore, useWorkspace } from '../../state/store';
import type { BpmnRevisionRef, DesignRecord } from '../../state/types';
import { applyDraftOperations, describeBpmn, insertableFlows, suggestId, validateDraftPreview, type ApplyResult } from '../../lib/bpmnDraft';
import { designContentHash, sha256Hex } from '../../lib/hash';
import type { ParsedBpmnProcess } from '../../lib/bpmn';
import { plural } from '../../lib/format';
import { Badge, Button, Card, EmptyState, Field, Input, Notice, Select, cx } from '../../components/ui';
import { Icon } from '../../components/icons';

const BpmnViewer = lazy(() => import('../../components/BpmnViewer').then((m) => ({ default: m.BpmnViewer })));

type OpKind = ToBeOperation['kind'];
const OP_LABEL: Record<OpKind, string> = {
  annotate_task: 'Add a note to a task',
  set_documentation: 'Append documentation to a task',
  rename_task: 'Rename a task',
  retype_task: 'Mark a task as automated (ServiceTask)',
  move_to_existing_lane: 'Move a task to another existing lane',
  insert_task_on_safe_flow: 'Insert a new task on a plain flow',
};
/** Operations the contract supports for each lever; Eliminate / Parallelize / Reorder are note-only with manual instructions. */
const LEVER_OPS: Record<RedesignLeverV04, OpKind[]> = {
  simplify: ['rename_task', 'set_documentation', 'annotate_task'],
  automate: ['retype_task', 'annotate_task', 'set_documentation'],
  reallocate: ['move_to_existing_lane', 'annotate_task', 'set_documentation'],
  standardize: ['insert_task_on_safe_flow', 'set_documentation', 'annotate_task'],
  eliminate: ['annotate_task', 'set_documentation'],
  parallelize: ['annotate_task', 'set_documentation'],
  reorder: ['annotate_task', 'set_documentation'],
};
const STATUS_TONE = { planned: 'green', manual_required: 'amber', blocked: 'red' } as const;
const CHECK_TONE = { pass: 'green', fail: 'red', not_checked: 'neutral' } as const;

export interface DraftSource {
  name: string;
  xml: string;
  proc: ParsedBpmnProcess;
}

export function ToBeDraftPanel({
  design,
  source,
  revisions,
  onAccepted,
}: {
  design: DesignRecord | null;
  source: DraftSource | null;
  revisions: BpmnRevisionRef[];
  onAccepted: (ref: BpmnRevisionRef) => void;
}) {
  if (!design) {
    return <Card><EmptyState icon="edit" title="Choose a design first">A To-be draft is generated from one design (its lever, change note and affected activities). Select a design in the bar above.</EmptyState></Card>;
  }
  if (!source) {
    return <Card><EmptyState icon="shapes" title="No reference model to start from">Load or import the As-is BPMN for this process. The draft is always a separate copy; the reference model is never changed.</EmptyState></Card>;
  }
  if (!design.lever) {
    return <Card><EmptyState icon="edit" title="This design has no redesign lever">Pick a lever on the Design page. The lever decides which model changes the draft may contain.</EmptyState></Card>;
  }
  return <DraftWorkflow key={`${design.id}|${source.name}`} design={design} source={source} revisions={revisions} onAccepted={onAccepted} />;
}

function DraftWorkflow({ design, source, revisions, onAccepted }: { design: DesignRecord; source: DraftSource; revisions: BpmnRevisionRef[]; onAccepted: (ref: BpmnRevisionRef) => void }) {
  const { api, scope, provider, selectedTraces } = useAnalysis();
  const ws = useWorkspace();
  const { dispatch } = useStore();
  const lever = design.lever as RedesignLeverV04;
  const plannerAvailable = hasCapability(api, 'planToBeDraft');

  // 1. Safety descriptor from the full XML.
  const [desc, setDesc] = useState<{ d: BpmnDraftModel; names: Record<string, string>; warnings: string[] } | { error: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    describeBpmn(source.xml, { docRef: source.name, modelId: null, revision: null })
      .then((r) => !cancelled && setDesc({ d: r.descriptor, names: r.names, warnings: r.warnings }))
      .catch((e: unknown) => !cancelled && setDesc({ error: e instanceof Error ? e.message : String(e) }));
    return () => {
      cancelled = true;
    };
  }, [source.xml, source.name]);

  // Mapping from the engine's comparison (activities ↔ tasks), including the user's overrides.
  const taskIds = useMemo(() => new Set(source.proc.reference.nodes.filter((n) => n.kind === 'task').map((n) => n.id)), [source.proc]);
  const overrides = (ws?.bpmnOverrides ?? []).filter((o) => o.taskId === null || taskIds.has(o.taskId));
  const comparison = useMemo(
    () => (hasCapability(api, 'getBpmnComparison') ? callEngine(api, 'getBpmnComparison', selectedTraces, source.proc.reference, overrides) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, source.proc, selectedTraces, JSON.stringify(overrides)],
  );
  const mapping: BpmnComparison['mapping'] = comparison?.status === 'ok' ? comparison.data.mapping : [];

  const [ops, setOps] = useState<ToBeOperation[]>([]);
  const [risk, setRisk] = useState<ToBeDraftRequest['safety']['risk']>(null);
  const [approved, setApproved] = useState(false);
  const [plan, setPlan] = useState<{ request: ToBeDraftRequest; result: EngineResult<ToBeDraftProposal> } | null>(null);
  const [subset, setSubset] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<{ applied: ApplyResult; validation: DraftValidation & { phase: 'preview' }; operations: ToBeOperation[] } | { error: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!desc) return <Card><p className="text-[13px] text-slate-500">Reading the reference model…</p></Card>;
  if ('error' in desc) return <Notice tone="error" title="The reference model could not be read for drafting">{desc.error}</Notice>;
  const d = desc.d;
  const procId = source.proc.id;
  const procNodes = d.nodes.filter((n) => n.processId === procId);
  const tasks = procNodes.filter((n) => n.type !== 'unsupported' && n.type.endsWith('Task'));
  const lanes = d.lanes.filter((l) => l.processId === procId);
  const usedIds = [...d.elementIds, ...ops.flatMap(newIdsOf)];
  const label = (id: string) => desc.names[id] || id;
  const allowedKinds = LEVER_OPS[lever];

  const resetDownstream = () => {
    setPlan(null);
    setPreview(null);
  };
  const addOp = (op: ToBeOperation) => {
    setOps((xs) => [...xs, op]);
    resetDownstream();
  };
  const nextOpId = () => `op-${ops.length + 1}-${Date.now().toString(36)}`;

  const checklistPreset = (() => {
    // Explicit Standardize preset: the plain flow into the task mapped to “Technical Check”.
    if (lever !== 'standardize') return null;
    const target = mapping.find((m) => m.activity === 'Technical Check' && m.taskId)?.taskId;
    const flow = target ? insertableFlows(d).find((f) => f.toId === target && f.processId === procId) : undefined;
    const lane = target ? procNodes.find((n) => n.id === target)?.laneIds[0] : undefined;
    if (!flow || !lane) return null;
    return { flow, lane };
  })();

  const runPlanner = async () => {
    if (!scope) return;
    setBusy(true);
    try {
      const contentHash = await designContentHash(design);
      const request: ToBeDraftRequest = {
        id: uid('draftreq'),
        scope,
        provider,
        design: { designId: design.id, revision: design.revision ?? 0, contentHash },
        lever,
        findingIds: design.findingIds,
        affectedActivities: design.affectedActivities,
        model: d,
        mapping: mapping.map((m) => ({ activity: m.activity, taskId: m.taskId, status: m.status })),
        requestedOperations: ops,
        changeNote: design.changeNote,
        safety: { risk, automationApproved: approved },
      };
      const result = callEngine(api, 'planToBeDraft', request);
      setPlan({ request, result });
      setPreview(null);
      if (result.status === 'ok') setSubset(new Set(result.data.operations.filter((o) => o.status === 'planned').map((o) => o.operation.id)));
    } finally {
      setBusy(false);
    }
  };

  const proposal = plan?.result.status === 'ok' ? plan.result.data : null;

  const runPreview = async () => {
    if (!proposal || !plan) return;
    setBusy(true);
    try {
      // Re-check against the original XML right before applying (stale drafts are refused).
      const currentHash = await sha256Hex(source.xml);
      if (currentHash !== proposal.source.xmlHash) {
        setPreview({ error: 'The reference model changed after this draft was planned. Plan the draft again.' });
        return;
      }
      const chosen = proposal.operations.filter((o) => o.status === 'planned' && subset.has(o.operation.id)).map((o) => o.operation);
      const applied = await applyDraftOperations(source.xml, chosen);
      const validation = await validateDraftPreview({
        sourceXml: source.xml, resultXml: applied.xml, descriptor: d, operations: chosen,
        mapping: plan.request.mapping, safety: plan.request.safety, createdIds: applied.createdIds, changedIds: applied.changedIds,
      });
      setPreview({ applied, validation, operations: chosen });
      // The proposal is kept as a record once it is previewed (never transient planner output).
      dispatch({ type: 'UPSERT_TOBE_DRAFT', proposal });
    } catch (e) {
      setPreview({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const accept = async () => {
    if (!proposal || !preview || 'error' in preview || !preview.validation.canAccept || !scope) return;
    setBusy(true);
    try {
      const resultXmlHash = await sha256Hex(preview.applied.xml);
      const acceptance: ToBeDraftAcceptance = {
        proposalId: proposal.id,
        design: proposal.design,
        source: proposal.source,
        acceptedOperationIds: preview.operations.map((o) => o.id),
        approvedAt: Date.now(),
        resultXmlHash,
        validation: { ...preview.validation, phase: 'preview', canAccept: true },
      };
      const modelId = uid('model');
      const ref: BpmnRevisionRef = {
        modelId,
        revision: 1,
        docName: `tobe:${modelId}:r1`,
        sourceRef: source.name,
        designId: design.id,
        scope,
        createdAt: Date.now(),
        note: `Draft accepted: ${preview.operations.length} ${preview.operations.length === 1 ? 'change' : 'changes'} (${lever})`,
        parentRevision: null,
        draftAcceptance: acceptance,
        xmlHash: resultXmlHash,
      };
      dispatch({ type: 'ADD_BPMN_REVISION', revision: ref, xml: preview.applied.xml });
      // A rename keeps the log activity mapped to the same task.
      const renames = preview.operations.filter((o): o is Extract<ToBeOperation, { kind: 'rename_task' }> => o.kind === 'rename_task');
      if (renames.length) {
        const rest = (ws?.bpmnOverrides ?? []).filter((o) => !renames.some((r) => r.originalActivity === o.activity));
        const next: BpmnMappingOverride[] = [...rest, ...renames.map((r) => ({ activity: r.originalActivity, taskId: r.taskId }))];
        dispatch({ type: 'SET_BPMN_OVERRIDES', overrides: next });
      }
      dispatch({ type: 'UPSERT_DESIGN', design: { ...design, toBeDraftId: proposal.id, toBeBpmnRef: ref.docName, asIsBpmnRef: design.asIsBpmnRef ?? source.name, updatedAt: Date.now() } });
      dispatch({ type: 'TOAST', tone: 'success', message: `To-be revision created from the accepted draft (${plural(preview.operations.length, 'change')}).` });
      onAccepted(ref);
      setPreview(null);
      setPlan(null);
    } finally {
      setBusy(false);
    }
  };

  const accepted = revisions.filter((r) => r.draftAcceptance);

  return (
    <div className="space-y-3">
      <Notice tone="neutral">
        The draft is a separate copy of <b>{source.name}</b>{source.proc.name ? ` (${source.proc.name})` : ''}. You choose every change; the engine planner checks each one; you preview the result and accept it explicitly. Inserting, retyping or moving a task does not change simulation inputs and is not an effect estimate.
      </Notice>
      {desc.warnings.length > 0 && <Notice tone="warning">The model parser reported {plural(desc.warnings.length, 'warning')}: {desc.warnings.slice(0, 3).join('; ')}</Notice>}

      <Card title={`1 · Changes for “${design.title}”`} subtitle={`Lever: ${lever}. ${lever === 'eliminate' || lever === 'parallelize' || lever === 'reorder' ? 'This lever is documented with notes and manual instructions; tasks are never removed, parallelised or reordered automatically.' : 'Only the changes supported for this lever are offered.'}`}>
        <div className="space-y-2">
          {ops.map((op, i) => (
            <div key={op.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[12.5px]">
              <div className="min-w-0">
                <div className="font-medium text-slate-800">{i + 1}. {OP_LABEL[op.kind]}</div>
                <div className="text-slate-600">{describeOp(op, label)}</div>
                <div className="font-mono text-[10.5px] text-slate-400">{newIdsOf(op).length ? `new IDs: ${newIdsOf(op).join(', ')}` : `target: ${'taskId' in op ? op.taskId : ''}`}</div>
              </div>
              <button type="button" className="text-slate-400 hover:text-red-600" aria-label="Remove change" onClick={() => { setOps((xs) => xs.filter((x) => x.id !== op.id)); resetDownstream(); }}><Icon name="x" className="h-4 w-4" /></button>
            </div>
          ))}
          {!ops.length && <p className="text-[12.5px] text-slate-500">No change chosen yet.</p>}
          {checklistPreset && !ops.some((o) => o.kind === 'insert_task_on_safe_flow' && o.flowId === checklistPreset.flow.id) && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-brand-300 bg-brand-50/40 px-3 py-2 text-[12.5px]">
              <span className="flex-1">Standardize preset: insert <b>Standard Checklist</b> (user task) on {label(checklistPreset.flow.fromId) || checklistPreset.flow.fromId} → {label(checklistPreset.flow.toId)} in lane {label(checklistPreset.lane)}. Technical Check stays.</span>
              <Button size="sm" variant="subtle" onClick={() => addOp({
                id: nextOpId(), processId: procId, kind: 'insert_task_on_safe_flow', flowId: checklistPreset.flow.id,
                fromId: checklistPreset.flow.fromId, toId: checklistPreset.flow.toId,
                taskId: suggestId('Task', 'Standard Checklist', usedIds), taskName: 'Standard Checklist', taskType: 'bpmn:UserTask',
                laneId: checklistPreset.lane, newFlowId: suggestId('Flow', `Checklist To ${label(checklistPreset.flow.toId)}`, usedIds),
              })}>Add this change</Button>
            </div>
          )}
          <OperationBuilder
            kinds={allowedKinds}
            processId={procId}
            descriptor={d}
            tasks={tasks}
            lanes={lanes}
            label={label}
            usedIds={usedIds}
            mapping={mapping}
            changeNote={design.changeNote}
            nextId={nextOpId}
            onAdd={addOp}
          />
          {ops.some((o) => o.kind === 'retype_task') && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-amber-50/60 px-3 py-2 text-[12.5px]">
              <span className="font-medium text-amber-900">Automation safety</span>
              <label className="flex items-center gap-1.5">Risk
                <Select className="!w-auto !py-0.5 text-xs" value={risk ?? ''} onChange={(e) => { setRisk((e.target.value || null) as typeof risk); resetDownstream(); }} aria-label="Automation risk">
                  <option value="">not assessed</option><option value="low">low</option><option value="medium">medium</option><option value="high">high</option>
                </Select>
              </label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={approved} onChange={(e) => { setApproved(e.target.checked); resetDownstream(); }} /> Automation approved by the owner</label>
              <span className="text-[11.5px] text-amber-800">High or unassessed risk is left for manual change.</span>
            </div>
          )}
        </div>
      </Card>

      <Card title="2 · Engine check (planner)" subtitle="Each change is marked planned, manual or blocked. “Planned” is not applied yet.">
        {!plannerAvailable && (
          <Notice tone="info" className="mb-2">
            {V04_PENDING_MESSAGE} Needed: planToBeDraft. The changes you chose are kept on this screen; preview and acceptance open once the planner is available.
          </Notice>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={!plannerAvailable || busy || (!ops.length && !design.changeNote.trim())} onClick={runPlanner}>Check changes with the planner</Button>
          {!ops.length && <span className="text-xs text-slate-500">With no change chosen, the planner can still return the change note and manual instructions.</span>}
        </div>
        {plan && plan.result.status !== 'ok' && <Notice tone={plan.result.status === 'not_implemented' ? 'info' : 'error'} className="mt-2">{plan.result.message}</Notice>}
        {proposal && (
          <div className="mt-3 space-y-2 text-[12.5px]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={proposal.changeKind === 'structural_change' ? 'brand' : proposal.changeKind === 'documentation_only' ? 'blue' : 'amber'}>{proposal.changeKind.replace('_', ' ')}</Badge>
              <span className="text-slate-500">rule {proposal.ruleVersion} · source {proposal.source.xmlHash.slice(0, 12)}…</span>
            </div>
            <ul className="space-y-1">
              {proposal.operations.map((o) => (
                <li key={o.operation.id} className={cx('flex items-start gap-2 rounded-lg border px-2.5 py-1.5', o.status === 'planned' ? 'border-emerald-200' : o.status === 'blocked' ? 'border-red-200' : 'border-amber-200')}>
                  <input type="checkbox" className="mt-0.5" disabled={o.status !== 'planned'} checked={subset.has(o.operation.id)} aria-label={`Include ${OP_LABEL[o.operation.kind]}`}
                    onChange={(e) => { const next = new Set(subset); if (e.target.checked) next.add(o.operation.id); else next.delete(o.operation.id); setSubset(next); setPreview(null); }} />
                  <div className="min-w-0 flex-1">
                    <div><Badge tone={STATUS_TONE[o.status]}>{o.status.replace('_', ' ')}</Badge> <span className="font-medium">{OP_LABEL[o.operation.kind]}</span> · {describeOp(o.operation, label)}</div>
                    <div className="text-[11.5px] text-slate-500">{o.reason}</div>
                  </div>
                </li>
              ))}
            </ul>
            {proposal.manualInstructions.length > 0 && (
              <div>
                <div className="font-medium text-slate-700">Manual instructions</div>
                <ul className="ml-4 list-disc text-slate-600">{proposal.manualInstructions.map((m, i) => <li key={i}>{m}</li>)}</ul>
              </div>
            )}
            <ValidationList validation={proposal.validation} />
          </div>
        )}
      </Card>

      <Card title="3 · Preview and accept" subtitle="Applies the ticked planned changes to a copy and validates it against the original. Existing revisions stay unchanged until you accept.">
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={!proposal || busy || !proposal.operations.some((o) => o.status === 'planned' && subset.has(o.operation.id))} onClick={runPreview}>Build preview</Button>
          {preview && !('error' in preview) && (
            <>
              <Button variant="primary" icon="check" disabled={!preview.validation.canAccept || busy} onClick={accept}>Accept as new To-be revision</Button>
              <Button variant="ghost" onClick={() => setPreview(null)}>Discard preview</Button>
            </>
          )}
        </div>
        {preview && 'error' in preview && <Notice tone="error" className="mt-2" title="No preview: nothing was changed">{preview.error}</Notice>}
        {preview && !('error' in preview) && (
          <div className="mt-3 space-y-3">
            <ValidationList validation={preview.validation} />
            <div className="text-[12.5px] text-slate-600">
              New: {preview.applied.createdIds.map(label).join(', ') || 'none'} · Changed: {preview.applied.changedIds.map(label).join(', ') || 'none'} (green on the diagram)
            </div>
            <Suspense fallback={<p className="py-8 text-center text-sm text-slate-500">Loading preview…</p>}>
              <BpmnViewer xml={preview.applied.xml} height={460} highlight={[...preview.applied.createdIds, ...preview.applied.changedIds]} />
            </Suspense>
            <p className="text-[11.5px] text-slate-500">A new task such as a checklist never appears in past logs, so its transitions differ from history. That difference is not an improvement effect or an operational violation.</p>
          </div>
        )}
      </Card>

      {accepted.length > 0 && (
        <Card title="Accepted drafts for this design">
          <ul className="space-y-1 text-[12.5px]">
            {accepted.map((r) => (
              <li key={r.docName} className="flex flex-wrap items-center gap-2">
                <Badge tone="green">r{r.revision}</Badge>
                <span>{r.note}</span>
                <span className="text-slate-500">design r{r.draftAcceptance!.design.revision} · result {r.draftAcceptance!.resultXmlHash.slice(0, 12)}…</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function newIdsOf(op: ToBeOperation): string[] {
  if (op.kind === 'annotate_task') return [op.annotationId, op.associationId];
  if (op.kind === 'insert_task_on_safe_flow') return [op.taskId, op.newFlowId];
  return [];
}

function describeOp(op: ToBeOperation, label: (id: string) => string): string {
  switch (op.kind) {
    case 'annotate_task': return `“${label(op.taskId)}”: ${op.text}`;
    case 'set_documentation': return `“${label(op.taskId)}”: ${op.text}`;
    case 'rename_task': return `“${label(op.taskId)}” → “${op.name}” (log activity “${op.originalActivity}” stays mapped)`;
    case 'retype_task': return `“${label(op.taskId)}” ${op.fromType.replace('bpmn:', '')} → ServiceTask (modeling only; no system is connected)`;
    case 'move_to_existing_lane': return `“${label(op.taskId)}” from ${label(op.fromLaneId)} to ${label(op.toLaneId)}`;
    case 'insert_task_on_safe_flow': return `“${op.taskName}” (${op.taskType.replace('bpmn:', '')}) between ${label(op.fromId) || op.fromId} and ${label(op.toId)}, lane ${label(op.laneId)}`;
  }
}

function ValidationList({ validation }: { validation: DraftValidation }) {
  const failed = validation.checks.filter((c) => c.status === 'fail').length;
  return (
    <details className="rounded-lg border border-slate-200 px-3 py-2 text-[12px]" open={validation.phase === 'preview' && failed > 0}>
      <summary className="cursor-pointer font-medium text-slate-700">
        {validation.phase === 'preflight' ? 'Planner pre-check' : 'Preview validation'}: {validation.checks.filter((c) => c.status === 'pass').length} pass · {failed} fail · {validation.checks.filter((c) => c.status === 'not_checked').length} not checked
        {validation.phase === 'preview' && <Badge tone={validation.canAccept ? 'green' : 'red'} className="ml-2">{validation.canAccept ? 'can be accepted' : 'cannot be accepted'}</Badge>}
      </summary>
      <ul className="mt-1.5 space-y-0.5">
        {validation.checks.map((c) => (
          <li key={c.code} className="flex gap-2"><Badge tone={CHECK_TONE[c.status]}>{c.status.replace('_', ' ')}</Badge><code className="text-[11px] text-slate-500">{c.code}</code><span className="text-slate-600">{c.message}</span></li>
        ))}
      </ul>
      <p className="mt-1 text-[11px] text-slate-400">Structural checks, not a formal soundness proof.</p>
    </details>
  );
}

/* ------------------------------ operation builder ------------------------------ */

function OperationBuilder({
  kinds, processId, descriptor, tasks, lanes, label, usedIds, mapping, changeNote, nextId, onAdd,
}: {
  kinds: OpKind[];
  processId: string;
  descriptor: BpmnDraftModel;
  tasks: BpmnDraftModel['nodes'][number][];
  lanes: BpmnDraftModel['lanes'][number][];
  label: (id: string) => string;
  usedIds: string[];
  mapping: BpmnComparison['mapping'];
  changeNote: string;
  nextId: () => string;
  onAdd: (op: ToBeOperation) => void;
}) {
  const [kind, setKind] = useState<OpKind>(kinds[0]!);
  const [taskId, setTaskId] = useState('');
  const [text, setText] = useState(changeNote);
  const [name, setName] = useState('');
  const [lane, setLane] = useState('');
  const [flowId, setFlowId] = useState('');
  const [taskType, setTaskType] = useState<'bpmn:Task' | 'bpmn:UserTask'>('bpmn:UserTask');
  const task = tasks.find((t) => t.id === taskId);
  const flows = insertableFlows(descriptor).filter((f) => f.processId === processId);
  const flow = flows.find((f) => f.id === flowId);
  const mappedActivity = mapping.find((m) => m.taskId === taskId && (m.status === 'exact' || m.status === 'mapped_by_user'))?.activity;

  let op: ToBeOperation | null = null;
  const base = { id: nextId(), processId };
  if (kind === 'annotate_task' && task && text.trim()) op = { ...base, kind, taskId, text: text.trim(), annotationId: suggestId('Note', `Draft ${task.name}`, usedIds), associationId: suggestId('Association', `Draft ${task.name}`, usedIds) };
  if (kind === 'set_documentation' && task && text.trim()) op = { ...base, kind, taskId, text: text.trim(), mode: 'append' };
  if (kind === 'rename_task' && task && name.trim() && mappedActivity) op = { ...base, kind, taskId, name: name.trim(), originalActivity: mappedActivity };
  if (kind === 'retype_task' && task && (task.type === 'bpmn:Task' || task.type === 'bpmn:UserTask' || task.type === 'bpmn:ManualTask')) op = { ...base, kind, taskId, fromType: task.type, toType: 'bpmn:ServiceTask' };
  if (kind === 'move_to_existing_lane' && task && task.laneIds.length === 1 && lane && lane !== task.laneIds[0]) op = { ...base, kind, taskId, fromLaneId: task.laneIds[0]!, toLaneId: lane };
  if (kind === 'insert_task_on_safe_flow' && flow && name.trim() && lane) {
    op = { ...base, kind, flowId: flow.id, fromId: flow.fromId, toId: flow.toId, taskId: suggestId('Task', name, usedIds), taskName: name.trim(), taskType, laneId: lane, newFlowId: suggestId('Flow', `${name} To ${label(flow.toId)}`, usedIds) };
  }

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-[12.5px]">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Change">
          <Select className="!py-1 text-xs" value={kind} onChange={(e) => setKind(e.target.value as OpKind)} aria-label="Change type">
            {kinds.map((k) => <option key={k} value={k}>{OP_LABEL[k]}</option>)}
          </Select>
        </Field>
        {kind !== 'insert_task_on_safe_flow' && (
          <Field label="Task">
            <Select className="!py-1 text-xs" value={taskId} onChange={(e) => setTaskId(e.target.value)} aria-label="Target task">
              <option value="">Choose…</option>
              {tasks.map((t) => <option key={t.id} value={t.id}>{t.name || t.id} ({t.type.replace('bpmn:', '')})</option>)}
            </Select>
          </Field>
        )}
        {kind === 'insert_task_on_safe_flow' && (
          <Field label="Insert on flow">
            <Select className="!py-1 text-xs" value={flowId} onChange={(e) => { setFlowId(e.target.value); const f = flows.find((x) => x.id === e.target.value); const tl = f && descriptor.nodes.find((n) => n.id === f.toId)?.laneIds[0]; if (tl) setLane(tl); }} aria-label="Flow">
              <option value="">Choose…</option>
              {flows.map((f) => <option key={f.id} value={f.id}>{label(f.fromId) || f.fromId} → {label(f.toId)}</option>)}
            </Select>
          </Field>
        )}
        {(kind === 'insert_task_on_safe_flow' || kind === 'move_to_existing_lane') && (
          <Field label={kind === 'move_to_existing_lane' ? 'To lane' : 'Lane'}>
            <Select className="!py-1 text-xs" value={lane} onChange={(e) => setLane(e.target.value)} aria-label="Lane">
              <option value="">Choose…</option>
              {lanes.map((l) => <option key={l.id} value={l.id}>{label(l.id)}</option>)}
            </Select>
          </Field>
        )}
        {(kind === 'rename_task' || kind === 'insert_task_on_safe_flow') && (
          <Field label={kind === 'rename_task' ? 'New name' : 'New task name'}>
            <Input className="!py-1 text-xs" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
          </Field>
        )}
        {kind === 'insert_task_on_safe_flow' && (
          <Field label="Type">
            <Select className="!py-1 text-xs" value={taskType} onChange={(e) => setTaskType(e.target.value as typeof taskType)} aria-label="New task type">
              <option value="bpmn:UserTask">User task</option><option value="bpmn:Task">Task</option>
            </Select>
          </Field>
        )}
        <Button size="sm" icon="plus" disabled={!op} onClick={() => op && onAdd(op)}>Add change</Button>
      </div>
      {(kind === 'annotate_task' || kind === 'set_documentation') && (
        <Field label={kind === 'annotate_task' ? 'Note text' : 'Documentation text (appended)'}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs" aria-label="Text" />
        </Field>
      )}
      {kind === 'rename_task' && task && !mappedActivity && <p className="text-[11.5px] text-amber-700">This task is not mapped to a logged activity; map it first so the log keeps pointing to it after the rename.</p>}
      {kind === 'move_to_existing_lane' && task && task.laneIds.length !== 1 && <p className="text-[11.5px] text-amber-700">This task is not in exactly one lane.</p>}
      {kind === 'insert_task_on_safe_flow' && !flows.length && <p className="text-[11.5px] text-amber-700">No plain direct flow into a single-entry task in this process.</p>}
      {kind === 'insert_task_on_safe_flow' && <p className="text-[11.5px] text-slate-500">Only plain flows without a condition or default role, into a task with one incoming flow, are offered. Gateways, exception and recheck paths stay as they are.</p>}
    </div>
  );
}
