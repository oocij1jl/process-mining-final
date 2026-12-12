/**
 * To-be draft support on the UI side (V04_CONTRACT §10):
 *  - `describeBpmn`: full BPMN XML parse (bpmn-moddle, the model layer of
 *    bpmn-js) → BpmnDraftModel safety descriptor for the engine planner.
 *  - `applyDraftOperations`: applies the planner's *planned* operations to a
 *    separate copy of the XML through the same object model (never text or
 *    regular-expression edits), including diagram interchange (DI).
 *  - `validateDraftPreview`: preview-phase validation with every required
 *    DraftValidation code, re-checked against the original XML.
 * Nothing here plans operations or decides what to change: targets, lanes and
 * new IDs are explicit user selections carried by the operations.
 */
import * as moddleModule from 'bpmn-moddle';
import type {
  BpmnDraftModel,
  BpmnDraftTaskType,
  BpmnSourceIdentity,
  DraftValidation,
  DraftValidationCode,
  ToBeDraftRequest,
  ToBeOperation,
} from '../v04-contracts';
import { sha256Hex } from './hash';

/* ------------------------------ moddle access ------------------------------ */

// bpmn-moddle objects are dynamic; this file confines the untyped access.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Mo = any;
interface ModdleInstance {
  fromXML(xml: string, type?: string): Promise<{ rootElement: Mo; elementsById: Record<string, Mo>; warnings: { message: string }[]; references: unknown[] }>;
  toXML(root: Mo, opts?: { format?: boolean }): Promise<{ xml: string }>;
  create(type: string, attrs?: Record<string, unknown>): Mo;
  getElementDescriptor(el: Mo): { properties: { name: string; isReference?: boolean; isMany?: boolean; isAttr?: boolean }[] };
}
const ModdleCtor = (moddleModule as unknown as { BpmnModdle: new () => ModdleInstance }).BpmnModdle;

export function newModdle(): ModdleInstance {
  return new ModdleCtor();
}

const TASK_TYPES = new Set<BpmnDraftTaskType>([
  'bpmn:Task', 'bpmn:UserTask', 'bpmn:ServiceTask', 'bpmn:ManualTask', 'bpmn:ScriptTask',
  'bpmn:BusinessRuleTask', 'bpmn:SendTask', 'bpmn:ReceiveTask',
]);
const isFlowNode = (el: Mo) =>
  !!el && typeof el.$instanceOf === 'function' && el.$instanceOf('bpmn:FlowNode');

export const DRAFT_VALIDATION_CODES: readonly DraftValidationCode[] = [
  'unique_ids', 'mapping_resolved', 'same_process', 'safe_flow', 'task_semantics', 'risk_review',
  'source_unchanged', 'references_resolved', 'start_end_reachable', 'gateway_exception_preserved',
  'di_shapes_complete', 'di_edges_complete', 'xml_roundtrip',
];

interface Parsed {
  root: Mo;
  byId: Record<string, Mo>;
  warnings: string[];
}

async function parse(xml: string): Promise<Parsed> {
  const r = await newModdle().fromXML(xml, 'bpmn:Definitions');
  return { root: r.rootElement, byId: r.elementsById, warnings: r.warnings.map((w) => w.message) };
}

function processes(root: Mo): Mo[] {
  return (root.rootElements ?? []).filter((e: Mo) => e.$type === 'bpmn:Process');
}

function collaborations(root: Mo): Mo[] {
  return (root.rootElements ?? []).filter((e: Mo) => e.$type === 'bpmn:Collaboration');
}

/** Every lane of a process, including nested child lane sets. */
function lanesOf(proc: Mo): Mo[] {
  const out: Mo[] = [];
  const walk = (sets: Mo[] | undefined) => {
    for (const set of sets ?? []) {
      for (const lane of set.lanes ?? []) {
        out.push(lane);
        if (lane.childLaneSet) walk([lane.childLaneSet]);
      }
    }
  };
  walk(proc.laneSets);
  return out;
}

/** Flow elements of a process, recursing into sub-processes (those children are reported as unsupported). */
function flowElementsDeep(container: Mo, nested = false, out: { el: Mo; nested: boolean }[] = []) {
  for (const el of container.flowElements ?? []) {
    out.push({ el, nested });
    if (el.flowElements) flowElementsDeep(el, true, out);
  }
  return out;
}

function hasExtensions(el: Mo): boolean {
  return !!el?.extensionElements && (el.extensionElements.values ?? []).length > 0;
}

/** Loop / multi-instance / compensation / IO / implementation / extension execution settings. */
function executionSemantics(el: Mo): boolean {
  return !!(
    el.loopCharacteristics ||
    el.isForCompensation ||
    el.ioSpecification ||
    hasExtensions(el) ||
    el.script ||
    el.scriptFormat ||
    el.operationRef ||
    el.messageRef ||
    (el.implementation && el.implementation !== '##unspecified' && el.implementation !== '##WebService') ||
    (el.resources ?? []).length
  );
}

/* ------------------------------ descriptor ------------------------------ */

export interface DescribeResult {
  descriptor: BpmnDraftModel;
  warnings: string[];
  /** Display names for flow nodes and lanes (for pickers). */
  names: Record<string, string>;
}

export async function describeBpmn(xml: string, source: Omit<BpmnSourceIdentity, 'xmlHash'>): Promise<DescribeResult> {
  const p = await parse(xml);
  const xmlHash = await sha256Hex(xml);
  return { descriptor: describeParsed(p, { ...source, xmlHash }), warnings: p.warnings, names: namesOf(p) };
}

function namesOf(p: Parsed): Record<string, string> {
  const names: Record<string, string> = {};
  for (const [id, el] of Object.entries(p.byId)) if (typeof el?.name === 'string') names[id] = el.name;
  return names;
}

function describeParsed(p: Parsed, source: BpmnSourceIdentity): BpmnDraftModel {
  const elementIds = Object.keys(p.byId).sort();
  const nodes: Mo[] = [];
  const flows: Mo[] = [];
  const lanes: { id: string; processId: string }[] = [];
  const messageFlows = collaborations(p.root).flatMap((c) => c.messageFlows ?? []);
  for (const proc of processes(p.root)) {
    const procLanes = lanesOf(proc);
    for (const l of procLanes) lanes.push({ id: l.id, processId: proc.id });
    const laneOf = (el: Mo) => procLanes.filter((l) => (l.flowNodeRef ?? []).includes(el)).map((l) => l.id);
    const all = flowElementsDeep(proc);
    const boundaries = all.map((x) => x.el).filter((e) => e.$type === 'bpmn:BoundaryEvent');
    const defaults = new Set(all.map((x) => x.el.default).filter(Boolean));
    for (const { el, nested } of all) {
      if (el.$type === 'bpmn:SequenceFlow') {
        flows.push({
          id: el.id,
          processId: proc.id,
          fromId: el.sourceRef?.id ?? '',
          toId: el.targetRef?.id ?? '',
          condition: el.conditionExpression ? String(el.conditionExpression.body ?? '') : null,
          isDefault: defaults.has(el),
          hasExtensions: hasExtensions(el),
        });
        continue;
      }
      if (!isFlowNode(el)) continue;
      let type: BpmnDraftModel['nodes'][number]['type'] = 'unsupported';
      const hasDefs = (el.eventDefinitions ?? []).length > 0;
      if (!nested) {
        if (TASK_TYPES.has(el.$type)) type = el.$type;
        else if (el.$type === 'bpmn:StartEvent' && !hasDefs) type = 'bpmn:StartEvent';
        else if (el.$type === 'bpmn:EndEvent' && !hasDefs) type = 'bpmn:EndEvent';
        else if (el.$type === 'bpmn:ExclusiveGateway') type = 'bpmn:ExclusiveGateway';
      }
      nodes.push({
        id: el.id,
        processId: proc.id,
        type,
        name: el.name ?? '',
        laneIds: laneOf(el),
        incomingFlowIds: (el.incoming ?? []).map((f: Mo) => f.id),
        outgoingFlowIds: (el.outgoing ?? []).map((f: Mo) => f.id),
        boundaryEventIds: boundaries.filter((b) => b.attachedToRef === el).map((b) => b.id),
        messageFlowIds: messageFlows.filter((m: Mo) => m.sourceRef === el || m.targetRef === el).map((m: Mo) => m.id),
        dataAssociationIds: [...(el.dataInputAssociations ?? []), ...(el.dataOutputAssociations ?? [])].map((d: Mo) => d.id),
        hasExecutionSemantics: executionSemantics(el),
      });
    }
  }
  return { source, elementIds, nodes, flows, lanes };
}

/* ------------------------------ DI helpers ------------------------------ */

type Bounds = { x: number; y: number; width: number; height: number };

function planeElements(root: Mo): Mo[] {
  return (root.diagrams ?? []).flatMap((d: Mo) => d.plane?.planeElement ?? []);
}

function shapeOf(root: Mo, el: Mo): Mo | undefined {
  return planeElements(root).find((d) => d.$type === 'bpmndi:BPMNShape' && d.bpmnElement === el);
}

function edgeOf(root: Mo, el: Mo): Mo | undefined {
  return planeElements(root).find((d) => d.$type === 'bpmndi:BPMNEdge' && d.bpmnElement === el);
}

function mid(b: Bounds) {
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Orthogonal route from the right side of `a` to the left side of `b` (or a straight line when aligned). */
function route(a: Bounds, b: Bounds): { x: number; y: number }[] {
  const ay = Math.round(mid(a).y);
  const by = Math.round(mid(b).y);
  const ax = a.x + a.width;
  const bx = b.x;
  if (ay === by) return [{ x: ax, y: ay }, { x: bx, y: by }];
  const mx = Math.round(ax + (bx - ax) / 2);
  return [{ x: ax, y: ay }, { x: mx, y: ay }, { x: mx, y: by }, { x: bx, y: by }];
}

function setWaypoints(moddle: ModdleInstance, edge: Mo, pts: { x: number; y: number }[]) {
  edge.waypoint = pts.map((pt) => moddle.create('dc:Point', { x: pt.x, y: pt.y }));
}

/** Shifts every DI element at or right of `fromX` by `dx`, and widens pools/lanes that span `fromX`. */
function makeHorizontalRoom(root: Mo, fromX: number, dx: number, keep: Set<Mo>) {
  for (const d of planeElements(root)) {
    if (keep.has(d)) continue;
    if (d.$type === 'bpmndi:BPMNShape' && d.bounds) {
      const b = d.bounds;
      const container = d.bpmnElement && (d.bpmnElement.$type === 'bpmn:Participant' || d.bpmnElement.$type === 'bpmn:Lane');
      if (container && b.x < fromX && b.x + b.width > fromX) b.width += dx;
      else if (b.x >= fromX) b.x += dx;
      if (d.label?.bounds && d.label.bounds.x >= fromX) d.label.bounds.x += dx;
    } else if (d.$type === 'bpmndi:BPMNEdge') {
      for (const wp of d.waypoint ?? []) if (wp.x >= fromX) wp.x += dx;
      if (d.label?.bounds && d.label.bounds.x >= fromX) d.label.bounds.x += dx;
    }
  }
}

/* ------------------------------ operations ------------------------------ */

export interface ApplyResult {
  xml: string;
  /** IDs created or changed by the operations (for highlighting and the semantic diff). */
  changedIds: string[];
  createdIds: string[];
}

export class DraftApplyError extends Error {
  constructor(public readonly operationId: string, message: string) {
    super(message);
    this.name = 'DraftApplyError';
  }
}

function requireEl(byId: Record<string, Mo>, id: string, opId: string, what: string): Mo {
  const el = byId[id];
  if (!el) throw new DraftApplyError(opId, `${what} “${id}” does not exist in the model.`);
  return el;
}

/** Replaces every reference to `from` with `to` in the whole document (attributes and reference lists). */
function replaceReferences(moddle: ModdleInstance, root: Mo, from: Mo, to: Mo) {
  const seen = new Set<Mo>();
  const visit = (el: Mo) => {
    if (!el || typeof el !== 'object' || seen.has(el)) return;
    seen.add(el);
    if (!el.$type) return;
    for (const prop of moddle.getElementDescriptor(el).properties) {
      const v = el[prop.name];
      if (v === undefined || v === null) continue;
      if (prop.isReference) {
        if (Array.isArray(v)) el[prop.name] = v.map((x: Mo) => (x === from ? to : x));
        else if (v === from) el[prop.name] = to;
      } else if (Array.isArray(v)) v.forEach(visit);
      else if (typeof v === 'object') visit(v);
    }
  };
  visit(root);
}

const TASK_W = 130;
const TASK_H = 80;
const GAP = 45;

/**
 * Applies operations in order to a fresh copy of `sourceXml`. Throws DraftApplyError when an
 * operation's own preconditions do not hold in the actual XML (the caller rolls back: nothing
 * is kept). Validation of the result is separate (validateDraftPreview).
 */
export async function applyDraftOperations(sourceXml: string, operations: readonly ToBeOperation[]): Promise<ApplyResult> {
  const moddle = newModdle();
  const parsed = await moddle.fromXML(sourceXml, 'bpmn:Definitions');
  const root = parsed.rootElement;
  const byId: Record<string, Mo> = { ...parsed.elementsById };
  const changed = new Set<string>();
  const created = new Set<string>();
  const freshId = (id: string, opId: string) => {
    if (!id || byId[id]) throw new DraftApplyError(opId, `The new ID “${id}” is empty or already used in the model.`);
  };

  for (const op of operations) {
    const proc = requireEl(byId, op.processId, op.id, 'Process');
    switch (op.kind) {
      case 'annotate_task': {
        const task = requireEl(byId, op.taskId, op.id, 'Task');
        freshId(op.annotationId, op.id);
        freshId(op.associationId, op.id);
        const note = moddle.create('bpmn:TextAnnotation', { id: op.annotationId, text: op.text });
        const assoc = moddle.create('bpmn:Association', { id: op.associationId, sourceRef: task, targetRef: note, associationDirection: 'None' });
        proc.artifacts = [...(proc.artifacts ?? []), note, assoc];
        byId[note.id] = note;
        byId[assoc.id] = assoc;
        const ts = shapeOf(root, task);
        if (ts) {
          const b = ts.bounds;
          const nb = { x: b.x, y: Math.max(0, b.y - 64), width: 180, height: 44 };
          const plane = root.diagrams[0].plane;
          const ns = moddle.create('bpmndi:BPMNShape', { id: `${note.id}_di`, bpmnElement: note, bounds: moddle.create('dc:Bounds', nb) });
          const ne = moddle.create('bpmndi:BPMNEdge', { id: `${assoc.id}_di`, bpmnElement: assoc });
          setWaypoints(moddle, ne, [{ x: Math.round(b.x + b.width / 2), y: b.y }, { x: Math.round(nb.x + nb.width / 2), y: nb.y + nb.height }]);
          plane.planeElement.push(ns, ne);
        }
        created.add(note.id).add(assoc.id);
        break;
      }
      case 'set_documentation': {
        const task = requireEl(byId, op.taskId, op.id, 'Task');
        // Append only: existing documentation entries are kept untouched.
        task.documentation = [...(task.documentation ?? []), moddle.create('bpmn:Documentation', { text: op.text })];
        changed.add(task.id);
        break;
      }
      case 'rename_task': {
        const task = requireEl(byId, op.taskId, op.id, 'Task');
        if (!op.name.trim()) throw new DraftApplyError(op.id, 'The new task name is blank.');
        task.name = op.name;
        changed.add(task.id);
        break;
      }
      case 'retype_task': {
        const task = requireEl(byId, op.taskId, op.id, 'Task');
        if (task.$type !== op.fromType) throw new DraftApplyError(op.id, `“${op.taskId}” is ${task.$type}, not ${op.fromType}.`);
        const next = moddle.create(op.toType, {});
        for (const prop of moddle.getElementDescriptor(task).properties) {
          const v = task[prop.name];
          if (v !== undefined && moddle.getElementDescriptor(next).properties.some((q) => q.name === prop.name)) next[prop.name] = v;
        }
        const list = proc.flowElements as Mo[];
        list[list.indexOf(task)] = next;
        replaceReferences(moddle, root, task, next);
        byId[next.id] = next;
        changed.add(next.id);
        break;
      }
      case 'move_to_existing_lane': {
        const task = requireEl(byId, op.taskId, op.id, 'Task');
        const from = requireEl(byId, op.fromLaneId, op.id, 'Lane');
        const to = requireEl(byId, op.toLaneId, op.id, 'Lane');
        if (!(from.flowNodeRef ?? []).includes(task)) throw new DraftApplyError(op.id, `“${op.taskId}” is not in lane “${op.fromLaneId}”.`);
        if (!lanesOf(proc).includes(to)) throw new DraftApplyError(op.id, `Lane “${op.toLaneId}” is not a lane of this process.`);
        from.flowNodeRef = from.flowNodeRef.filter((x: Mo) => x !== task);
        to.flowNodeRef = [...(to.flowNodeRef ?? []), task];
        const ts = shapeOf(root, task);
        const ls = shapeOf(root, to);
        if (ts && ls) {
          ts.bounds.y = Math.round(ls.bounds.y + (ls.bounds.height - ts.bounds.height) / 2);
          for (const f of [...(task.incoming ?? []), ...(task.outgoing ?? [])]) {
            const e = edgeOf(root, f);
            const ss = shapeOf(root, f.sourceRef);
            const tt = shapeOf(root, f.targetRef);
            if (e && ss && tt) setWaypoints(moddle, e, route(ss.bounds, tt.bounds));
            changed.add(f.id);
          }
        }
        changed.add(task.id).add(from.id).add(to.id);
        break;
      }
      case 'insert_task_on_safe_flow': {
        const flow = requireEl(byId, op.flowId, op.id, 'Sequence flow');
        const source = requireEl(byId, op.fromId, op.id, 'Source');
        const target = requireEl(byId, op.toId, op.id, 'Target');
        const lane = requireEl(byId, op.laneId, op.id, 'Lane');
        if (flow.sourceRef !== source || flow.targetRef !== target) throw new DraftApplyError(op.id, `Flow “${op.flowId}” does not connect “${op.fromId}” → “${op.toId}”.`);
        if (!lanesOf(proc).includes(lane)) throw new DraftApplyError(op.id, `Lane “${op.laneId}” is not a lane of this process.`);
        freshId(op.taskId, op.id);
        freshId(op.newFlowId, op.id);
        const task = moddle.create(op.taskType, { id: op.taskId, name: op.taskName });
        const newFlow = moddle.create('bpmn:SequenceFlow', { id: op.newFlowId, sourceRef: task, targetRef: target });
        // The existing flow keeps its ID and now ends at the new task.
        flow.targetRef = task;
        task.incoming = [flow];
        task.outgoing = [newFlow];
        target.incoming = (target.incoming ?? []).map((f: Mo) => (f === flow ? newFlow : f));
        const list = proc.flowElements as Mo[];
        list.splice(list.indexOf(target), 0, task);
        list.push(newFlow);
        lane.flowNodeRef = [...(lane.flowNodeRef ?? []), task];
        byId[task.id] = task;
        byId[newFlow.id] = newFlow;

        const plane = root.diagrams?.[0]?.plane;
        const tgtShape = shapeOf(root, target);
        const srcShape = shapeOf(root, source);
        const laneShape = shapeOf(root, lane);
        const oldEdge = edgeOf(root, flow);
        if (plane && tgtShape && laneShape) {
          const origTarget: Bounds = { ...tgtShape.bounds };
          const original = (oldEdge?.waypoint ?? []).map((w: Mo) => ({ x: w.x, y: w.y }));
          const dx = TASK_W + GAP;
          makeHorizontalRoom(root, origTarget.x, dx, new Set(oldEdge ? [oldEdge] : []));
          const lb = laneShape.bounds;
          const nb: Bounds = { x: origTarget.x, y: Math.round(lb.y + (lb.height - TASK_H) / 2), width: TASK_W, height: TASK_H };
          const ns = moddle.create('bpmndi:BPMNShape', { id: `${task.id}_di`, bpmnElement: task, bounds: moddle.create('dc:Bounds', nb) });
          plane.planeElement.push(ns);
          // Existing flow: keep its original route and dock the last point on the new task.
          if (oldEdge && original.length >= 2) {
            const pts = original.slice();
            const last = pts[pts.length - 1]!;
            const prev = pts[pts.length - 2]!;
            if (prev.y === last.y) pts[pts.length - 1] = { x: nb.x, y: Math.min(Math.max(last.y, nb.y), nb.y + nb.height) };
            else pts[pts.length - 1] = { x: Math.min(Math.max(last.x, nb.x), nb.x + nb.width), y: prev.y < last.y ? nb.y : nb.y + nb.height };
            if (pts.length >= 2 && pts[pts.length - 2]!.y !== pts[pts.length - 1]!.y && pts[pts.length - 2]!.x !== pts[pts.length - 1]!.x) {
              // Keep the route orthogonal after docking.
              pts[pts.length - 2] = { x: pts[pts.length - 2]!.x, y: pts[pts.length - 1]!.y };
            }
            setWaypoints(moddle, oldEdge, pts);
          } else if (oldEdge && srcShape) {
            setWaypoints(moddle, oldEdge, route(srcShape.bounds, nb));
          }
          const ne = moddle.create('bpmndi:BPMNEdge', { id: `${newFlow.id}_di`, bpmnElement: newFlow });
          setWaypoints(moddle, ne, route(nb, tgtShape.bounds));
          plane.planeElement.push(ne);
        }
        created.add(task.id).add(newFlow.id);
        changed.add(flow.id).add(target.id).add(lane.id);
        break;
      }
      default: {
        const never: never = op;
        throw new DraftApplyError((never as ToBeOperation).id, 'Unsupported operation.');
      }
    }
  }
  const { xml } = await moddle.toXML(root, { format: true });
  return { xml, changedIds: [...changed], createdIds: [...created] };
}

/* ------------------------------ validation ------------------------------ */

type Check = DraftValidation['checks'][number];

function sig(el: Mo): string {
  const ids = (xs: Mo[] | undefined) => (xs ?? []).map((x) => x?.id ?? '?');
  return JSON.stringify([
    el.$type,
    el.name ?? null,
    el.sourceRef?.id ?? null,
    el.targetRef?.id ?? null,
    el.conditionExpression ? String(el.conditionExpression.body ?? '') : null,
    el.default?.id ?? null,
    el.attachedToRef?.id ?? null,
    el.cancelActivity ?? null,
    ids(el.incoming),
    ids(el.outgoing),
    ids(el.flowNodeRef),
    (el.documentation ?? []).map((d: Mo) => d.text ?? ''),
    ids(el.eventDefinitions),
    hasExtensions(el),
    !!el.loopCharacteristics,
  ]);
}

function semanticElements(p: Parsed): Map<string, Mo> {
  const out = new Map<string, Mo>();
  for (const [id, el] of Object.entries(p.byId)) {
    if (!el?.$type || el.$type.startsWith('bpmndi:') || el.$type.startsWith('dc:')) continue;
    out.set(id, el);
  }
  return out;
}

/** Start→node and node→end reachability over sequence flows of one process. */
function reachability(proc: Mo): { fromStart: Set<string>; toEnd: Set<string>; nodes: string[] } {
  const els = (proc.flowElements ?? []) as Mo[];
  const nodes = els.filter(isFlowNode).filter((n) => n.$type !== 'bpmn:BoundaryEvent');
  const flows = els.filter((e) => e.$type === 'bpmn:SequenceFlow');
  const next = new Map<string, string[]>();
  const prev = new Map<string, string[]>();
  for (const f of flows) {
    const a = f.sourceRef?.id;
    const b = f.targetRef?.id;
    if (!a || !b) continue;
    next.set(a, [...(next.get(a) ?? []), b]);
    prev.set(b, [...(prev.get(b) ?? []), a]);
  }
  // Boundary events start alternative paths from their host.
  for (const b of els.filter((e) => e.$type === 'bpmn:BoundaryEvent')) {
    const host = b.attachedToRef?.id;
    if (host) next.set(host, [...(next.get(host) ?? []), b.id]);
  }
  const bfs = (seeds: string[], adj: Map<string, string[]>) => {
    const seen = new Set(seeds);
    const q = [...seeds];
    while (q.length) for (const n of adj.get(q.shift()!) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); }
    return seen;
  };
  const starts = nodes.filter((n) => n.$type === 'bpmn:StartEvent' || !(n.incoming ?? []).length).map((n) => n.id);
  const ends = els.filter((n) => isFlowNode(n) && (n.$type === 'bpmn:EndEvent' || !(n.outgoing ?? []).length)).map((n) => n.id);
  return { fromStart: bfs(starts, next), toEnd: bfs(ends, prev), nodes: nodes.map((n) => n.id) };
}

export interface PreviewInput {
  sourceXml: string;
  resultXml: string;
  descriptor: BpmnDraftModel;
  operations: readonly ToBeOperation[];
  mapping: ToBeDraftRequest['mapping'];
  safety: ToBeDraftRequest['safety'];
  createdIds: readonly string[];
  changedIds: readonly string[];
}

/** Preview-phase validation. Every required code is evaluated; non-applicable checks pass with an explicit N/A reason. */
export async function validateDraftPreview(input: PreviewInput): Promise<DraftValidation & { phase: 'preview' }> {
  const { descriptor: d, operations: ops } = input;
  const checks: Check[] = [];
  const add = (code: DraftValidationCode, ok: boolean, message: string, elementIds: string[] = []) =>
    checks.push({ code, status: ok ? 'pass' : 'fail', elementIds, message });
  const nodeById = new Map(d.nodes.map((n) => [n.id, n]));
  const flowById = new Map(d.flows.map((f) => [f.id, f]));
  const laneById = new Map(d.lanes.map((l) => [l.id, l]));

  let src: Parsed;
  let res: Parsed;
  try {
    src = await parse(input.sourceXml);
    res = await parse(input.resultXml);
  } catch (e) {
    for (const code of DRAFT_VALIDATION_CODES) {
      checks.push({ code, status: code === 'xml_roundtrip' ? 'fail' : 'not_checked', elementIds: [], message: code === 'xml_roundtrip' ? `The draft XML could not be parsed: ${e instanceof Error ? e.message : String(e)}` : 'Not checked: the draft XML could not be parsed.' });
    }
    return { phase: 'preview', checks, canAccept: false };
  }

  // unique_ids
  {
    const newIds = ops.flatMap((o) =>
      o.kind === 'annotate_task' ? [o.annotationId, o.associationId] : o.kind === 'insert_task_on_safe_flow' ? [o.taskId, o.newFlowId] : []);
    const clash = newIds.filter((id) => d.elementIds.includes(id));
    const dup = newIds.filter((id, i) => newIds.indexOf(id) !== i);
    const dupWarn = res.warnings.filter((w) => /duplicate id/i.test(w));
    add('unique_ids', !clash.length && !dup.length && !dupWarn.length,
      clash.length || dup.length || dupWarn.length ? `ID conflict: ${[...clash, ...dup].join(', ') || dupWarn.join('; ')}` : newIds.length ? `${newIds.length} new IDs are unique in the source model.` : 'N/A: no new IDs are created.',
      [...clash, ...dup]);
  }
  // mapping_resolved
  {
    const needs = ops.filter((o) => o.kind !== 'insert_task_on_safe_flow').map((o) => ('taskId' in o ? o.taskId : ''));
    const resolved = new Set(input.mapping.filter((m) => m.taskId && (m.status === 'exact' || m.status === 'mapped_by_user')).map((m) => m.taskId));
    const missing = needs.filter((t) => !resolved.has(t));
    add('mapping_resolved', !missing.length,
      missing.length ? `These target tasks are not mapped to a logged activity: ${missing.join(', ')}.` : needs.length ? 'Every target task is mapped to a logged activity.' : 'N/A: only flow insertions, which target model elements rather than mapped activities.',
      missing);
  }
  // same_process
  {
    const bad: string[] = [];
    for (const o of ops) {
      const ids = o.kind === 'insert_task_on_safe_flow' ? [o.fromId, o.toId] : [o.taskId];
      for (const id of ids) if (nodeById.get(id)?.processId !== o.processId) bad.push(id);
      if (o.kind === 'insert_task_on_safe_flow' && (flowById.get(o.flowId)?.processId !== o.processId || laneById.get(o.laneId)?.processId !== o.processId)) bad.push(o.flowId, o.laneId);
      if (o.kind === 'move_to_existing_lane' && (laneById.get(o.fromLaneId)?.processId !== o.processId || laneById.get(o.toLaneId)?.processId !== o.processId)) bad.push(o.fromLaneId, o.toLaneId);
    }
    add('same_process', !bad.length, bad.length ? `Elements outside the operation’s process: ${[...new Set(bad)].join(', ')}.` : 'Every referenced element belongs to the operation’s process.', [...new Set(bad)]);
  }
  // safe_flow
  {
    const ins = ops.filter((o): o is Extract<ToBeOperation, { kind: 'insert_task_on_safe_flow' }> => o.kind === 'insert_task_on_safe_flow');
    const problems: string[] = [];
    for (const o of ins) {
      const f = flowById.get(o.flowId);
      const s = nodeById.get(o.fromId);
      const t = nodeById.get(o.toId);
      if (!f || f.fromId !== o.fromId || f.toId !== o.toId) problems.push(`${o.flowId} does not connect ${o.fromId} → ${o.toId}`);
      else if (f.condition !== null || f.isDefault || f.hasExtensions) problems.push(`${o.flowId} has a condition, default role or extension`);
      if (!t || !TASK_TYPES.has(t.type as BpmnDraftTaskType) || t.incomingFlowIds.length !== 1) problems.push(`${o.toId} is not a supported task with exactly one incoming flow`);
      const plainTask = s && TASK_TYPES.has(s.type as BpmnDraftTaskType);
      const xorMerge = s && s.type === 'bpmn:ExclusiveGateway' && s.outgoingFlowIds.length === 1;
      if (!plainTask && !xorMerge) problems.push(`${o.fromId} is neither a task nor an exclusive merge with one outgoing flow`);
    }
    add('safe_flow', !problems.length, ins.length ? (problems.length ? problems.join('; ') : 'Each insertion is on a plain direct flow into a single-entry task.') : 'N/A: no task insertion.', ins.map((o) => o.flowId));
  }
  // task_semantics
  {
    const problems: string[] = [];
    const sensitive = (id: string) => {
      const n = nodeById.get(id);
      return !!n && (n.boundaryEventIds.length > 0 || n.messageFlowIds.length > 0 || n.dataAssociationIds.length > 0 || n.hasExecutionSemantics);
    };
    for (const o of ops) {
      if (o.kind === 'retype_task' && sensitive(o.taskId)) problems.push(`${o.taskId} has boundary, message, data or execution semantics`);
      if (o.kind === 'retype_task' && nodeById.get(o.taskId)?.type !== o.fromType) problems.push(`${o.taskId} is not ${o.fromType}`);
      if (o.kind === 'insert_task_on_safe_flow') {
        if (sensitive(o.toId)) problems.push(`${o.toId} has boundary, message, data or execution semantics`);
        if (TASK_TYPES.has(nodeById.get(o.fromId)?.type as BpmnDraftTaskType) && sensitive(o.fromId)) problems.push(`${o.fromId} has boundary, message, data or execution semantics`);
      }
      if (o.kind === 'move_to_existing_lane' && !nodeById.get(o.taskId)?.laneIds.includes(o.fromLaneId)) problems.push(`${o.taskId} is not in ${o.fromLaneId}`);
    }
    const relevant = ops.some((o) => o.kind === 'retype_task' || o.kind === 'insert_task_on_safe_flow' || o.kind === 'move_to_existing_lane');
    add('task_semantics', !problems.length, relevant ? (problems.length ? problems.join('; ') : 'Target and adjacent tasks carry no boundary, message, data or execution semantics.') : 'N/A: annotation, documentation or rename only.');
  }
  // risk_review
  {
    const retype = ops.some((o) => o.kind === 'retype_task');
    const ok = !retype || ((input.safety.risk === 'low' || input.safety.risk === 'medium') && input.safety.automationApproved);
    add('risk_review', ok, retype ? (ok ? `Automation risk ${input.safety.risk} and approved.` : 'Converting to a ServiceTask needs a low or medium risk rating and explicit automation approval.') : 'N/A: no task type change.');
  }
  // source_unchanged
  {
    const h = await sha256Hex(input.sourceXml);
    add('source_unchanged', h === d.source.xmlHash, h === d.source.xmlHash ? 'The source XML still matches the hash the draft was planned against.' : 'The source XML changed since the draft was planned (stale draft).');
  }
  // references_resolved
  {
    const unresolved = res.warnings.filter((w) => /unresolved reference/i.test(w));
    const broken: string[] = [];
    for (const el of semanticElements(res).values()) {
      if (el.$type === 'bpmn:SequenceFlow') {
        if (!el.sourceRef || !el.targetRef) broken.push(el.id);
        else if (!(el.sourceRef.outgoing ?? []).includes(el) || !(el.targetRef.incoming ?? []).includes(el)) broken.push(el.id);
      }
      if (isFlowNode(el)) {
        for (const f of el.incoming ?? []) if (f.targetRef !== el) broken.push(`${el.id}.incoming`);
        for (const f of el.outgoing ?? []) if (f.sourceRef !== el) broken.push(`${el.id}.outgoing`);
      }
    }
    for (const di of planeElements(res.root)) if (!di.bpmnElement) broken.push(di.id);
    add('references_resolved', !unresolved.length && !broken.length,
      unresolved.length || broken.length ? `Dangling references: ${[...broken, ...unresolved].slice(0, 8).join('; ')}` : 'All flow, lane and diagram references resolve.', broken);
  }
  // start_end_reachable
  {
    const procIds = [...new Set(ops.map((o) => o.processId))];
    const lost: string[] = [];
    for (const pid of procIds) {
      const before = src.byId[pid] ? reachability(src.byId[pid]) : null;
      const after = res.byId[pid] ? reachability(res.byId[pid]) : null;
      if (!before || !after) { lost.push(pid); continue; }
      for (const n of after.nodes) {
        const wasOk = !before.nodes.includes(n) || (before.fromStart.has(n) && before.toEnd.has(n));
        if (wasOk && !(after.fromStart.has(n) && after.toEnd.has(n))) lost.push(n);
      }
    }
    add('start_end_reachable', !lost.length, lost.length ? `No longer on a start → end path: ${lost.join(', ')}` : 'Every element that was on a start → end path still is, including new tasks.', lost);
  }
  // gateway_exception_preserved: semantic diff against the source, allowing only the operations’ own changes.
  {
    const allowed = new Set([...input.changedIds, ...input.createdIds]);
    const before = semanticElements(src);
    const after = semanticElements(res);
    const diff: string[] = [];
    for (const [id, el] of before) {
      if (allowed.has(id)) {
        const n = after.get(id);
        if (!n) diff.push(`${id} removed`);
        continue;
      }
      const n = after.get(id);
      if (!n) diff.push(`${id} removed`);
      else if (sig(n) !== sig(el)) diff.push(`${id} changed`);
    }
    // Changed flow nodes keep their boundary events, conditions and defaults.
    for (const id of allowed) {
      const a = before.get(id);
      const b = after.get(id);
      if (!a || !b) continue;
      if ((a.default?.id ?? null) !== (b.default?.id ?? null)) diff.push(`${id} default flow changed`);
      if ((a.conditionExpression?.body ?? null) !== (b.conditionExpression?.body ?? null)) diff.push(`${id} condition changed`);
    }
    add('gateway_exception_preserved', !diff.length,
      diff.length ? `Unexpected changes: ${diff.slice(0, 8).join('; ')}` : 'Gateways, conditions, defaults, exception and recheck paths, message flows and data associations are unchanged outside the operations.',
      diff.map((x) => x.split(' ')[0]!));
  }
  // di_shapes_complete / di_edges_complete
  {
    const shaped = new Set(planeElements(res.root).filter((x) => x.$type === 'bpmndi:BPMNShape').map((x) => x.bpmnElement?.id));
    const edged = new Map(planeElements(res.root).filter((x) => x.$type === 'bpmndi:BPMNEdge').map((x) => [x.bpmnElement?.id, (x.waypoint ?? []).length]));
    const srcShaped = new Set(planeElements(src.root).filter((x) => x.$type === 'bpmndi:BPMNShape').map((x) => x.bpmnElement?.id));
    const srcEdged = new Set(planeElements(src.root).filter((x) => x.$type === 'bpmndi:BPMNEdge').map((x) => x.bpmnElement?.id));
    const missingShapes: string[] = [];
    const missingEdges: string[] = [];
    for (const el of semanticElements(res).values()) {
      const needsShape = isFlowNode(el) || el.$type === 'bpmn:TextAnnotation' || el.$type === 'bpmn:Lane' || el.$type === 'bpmn:Participant' || el.$type === 'bpmn:DataObjectReference';
      const needsEdge = el.$type === 'bpmn:SequenceFlow' || el.$type === 'bpmn:MessageFlow' || el.$type === 'bpmn:Association';
      // Elements the source drew must stay drawn; new elements must be drawn.
      if (needsShape && (srcShaped.has(el.id) || input.createdIds.includes(el.id)) && !shaped.has(el.id)) missingShapes.push(el.id);
      if (needsEdge && (srcEdged.has(el.id) || input.createdIds.includes(el.id)) && !((edged.get(el.id) ?? 0) >= 2)) missingEdges.push(el.id);
    }
    add('di_shapes_complete', !missingShapes.length, missingShapes.length ? `No diagram shape: ${missingShapes.join(', ')}` : 'Every drawn element, including new ones, has a diagram shape.', missingShapes);
    add('di_edges_complete', !missingEdges.length, missingEdges.length ? `No diagram edge: ${missingEdges.join(', ')}` : 'Every drawn connection, including new ones, has a diagram edge with waypoints.', missingEdges);
  }
  // xml_roundtrip: import → save → re-import gives the same semantic content.
  {
    let ok = false;
    let message = '';
    try {
      const m = newModdle();
      const r1 = await m.fromXML(input.resultXml, 'bpmn:Definitions');
      const { xml: again } = await m.toXML(r1.rootElement, { format: true });
      const r2 = await parse(again);
      const a = semanticElements({ root: r1.rootElement, byId: r1.elementsById, warnings: [] });
      const b = semanticElements(r2);
      ok = a.size === b.size && [...a].every(([id, el]) => b.has(id) && sig(b.get(id)) === sig(el)) && again === input.resultXml;
      message = ok ? 'The draft imports, saves and re-imports without change.' : 'The draft changed when saved and re-imported.';
    } catch (e) {
      message = `Round trip failed: ${e instanceof Error ? e.message : String(e)}`;
    }
    add('xml_roundtrip', ok, message);
  }

  const ordered = DRAFT_VALIDATION_CODES.map((c) => checks.find((x) => x.code === c)!);
  return { phase: 'preview', checks: ordered, canAccept: ordered.every((c) => c.status === 'pass') };
}

const sensitiveNode = (n: BpmnDraftModel['nodes'][number]) =>
  n.boundaryEventIds.length > 0 || n.messageFlowIds.length > 0 || n.dataAssociationIds.length > 0 || n.hasExecutionSemantics;

/** Insert-able flows: plain direct flows into a single-entry task; tasks with boundary, message, data or execution semantics are left out (UI picker only). */
export function insertableFlows(d: BpmnDraftModel) {
  const nodes = new Map(d.nodes.map((n) => [n.id, n]));
  return d.flows.filter((f) => {
    const t = nodes.get(f.toId);
    const s = nodes.get(f.fromId);
    if (!t || !s || f.condition !== null || f.isDefault || f.hasExtensions) return false;
    if (!TASK_TYPES.has(t.type as BpmnDraftTaskType) || t.incomingFlowIds.length !== 1 || sensitiveNode(t)) return false;
    if (TASK_TYPES.has(s.type as BpmnDraftTaskType)) return !sensitiveNode(s);
    return s.type === 'bpmn:ExclusiveGateway' && s.outgoingFlowIds.length === 1;
  });
}

/** A readable, unused element ID derived from a name (e.g. "Standard Checklist" → Task_StandardChecklist). */
export function suggestId(prefix: string, name: string, used: readonly string[]): string {
  const base = `${prefix}_${name.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join('') || 'New'}`;
  const taken = new Set(used);
  if (!taken.has(base)) return base;
  for (let i = 2; ; i += 1) if (!taken.has(`${base}${i}`)) return `${base}${i}`;
}
