/**
 * The additive `v04` payload of the Evidence JSON (V04_CONTRACT §12). It is
 * attached to the existing envelope, which keeps its own shape.
 * Section status: the provider lacks the capability → not_implemented; the user
 * has not run or configured it → not_computed; valid configuration but not
 * enough evidence → unavailable; failures → error. Nothing is zero-filled.
 */
import type { CaseKey, Metric } from '../contracts';
import type { EngineApi, EngineResult } from '../adapters/engineAdapter';
import { callEngine, hasCapability } from '../adapters/engineAdapter';
import type { Analysis } from '../state/analysis';
import type { AppState, ProcessWorkspace } from '../state/types';
import type { EvidenceSection, V04EvidenceSnapshot, WholeCaseFilter } from '../v04-contracts';
import { mainProcessOf } from './bpmn';
import { sha256Hex } from './hash';
import { APP_VERSION, BUILD_COMMIT, ENGINE_VERSION } from './version';

export function toSection<T>(r: EngineResult<T> | null, notComputed: string): EvidenceSection<T> {
  if (!r) return { status: 'not_computed', reason: notComputed };
  if (r.status === 'ok') return { status: 'ok', data: r.data };
  if (r.status === 'not_implemented') return { status: 'not_implemented', reason: r.message };
  if (r.status === 'fixture_unavailable' || r.status === 'blocked') return { status: 'unavailable', reason: r.message };
  return { status: 'error', reason: r.message };
}

const notImpl = (fn: string): EvidenceSection<never> => ({ status: 'not_implemented', reason: `${fn} is not provided by this engine build.` });

export async function buildV04Evidence(a: Analysis, state: AppState, ws: ProcessWorkspace | null): Promise<V04EvidenceSnapshot | null> {
  const d = state.dataset;
  if (!d || !a.scope) return null;
  const api: EngineApi = a.api;
  const view = state.view;
  const sel = a.caseScope?.status === 'ok' ? a.caseScope.data : null;
  // The whole-case filter actually applied: the v0.4 filter when set, otherwise the legacy case-start window.
  const selectedCaseKeys: CaseKey[] = sel ? sel.selectedCaseKeys : a.selectedTraces.map((t) => t.caseKey);
  // A one-sided legacy window has no finite EventWindow, so it is recorded as the exact selected case keys.
  const filter: WholeCaseFilter = view.caseFilter
    ?? (view.dateFrom && view.dateTo ? { firstEventWindow: legacyWindow(view.dateFrom, view.dateTo) } : view.dateFrom || view.dateTo ? { caseKeys: selectedCaseKeys } : {});
  const metrics: Metric[] = a.kpis?.status === 'ok' ? a.kpis.data : [];
  const timeZone = d.metadata?.timezone ?? null;
  const isAudience = !!d.festival && view.processKey === 'audience';
  const isStage = !!d.festival && view.processKey === 'stage';

  const audienceDays: V04EvidenceSnapshot['audienceDays'] = !isAudience
    ? { status: 'not_computed', reason: 'Daily analysis applies to the Festival audience process.' }
    : !timeZone
      ? { status: 'unavailable', reason: 'The dataset has no IANA timezone; the browser timezone is not assumed.' }
      : !hasCapability(api, 'getAudienceDays')
        ? notImpl('getAudienceDays')
        : mapSection(toSection(callEngine(api, 'getAudienceDays', a.selectedTraces, timeZone), ''), (analysis) => ({ timeZone, analysis }));

  const readiness: V04EvidenceSnapshot['readiness'] = !isStage
    ? { status: 'not_computed', reason: 'Readiness applies to the Festival stage process.' }
    : !hasCapability(api, 'getFestivalPerformanceReadiness')
      ? notImpl('getFestivalPerformanceReadiness')
      : !view.readinessDeadline
        ? { status: 'not_computed', reason: 'No equipment deadline was chosen on the Festival page.' }
        : toSection(callEngine(api, 'getFestivalPerformanceReadiness', a.selectedTraces, {
          allStageTraces: a.allTraces.filter((t) => t.processType === 'stage'),
          allEquipmentTraces: a.allTraces.filter((t) => t.processType === 'equipment'),
          equipmentDeadline: view.readinessDeadline,
        }), '');

  // BPMN comparison against the reference model with its exact source hash and the user's overrides.
  let bpmnComparison: V04EvidenceSnapshot['bpmnComparison'] = { status: 'not_computed', reason: 'No reference BPMN is loaded for this process.' };
  const design = ws?.designs.find((x) => x.id === ws.activeDesignId) ?? null;
  const asIsName = design?.asIsBpmnRef ?? d.manifest?.bpmn?.[view.processKey ?? ''] ?? null;
  const asIsXml = asIsName ? state.bpmnDocs[asIsName] : undefined;
  const proc = mainProcessOf(asIsXml);
  if (asIsName && asIsXml && proc) {
    if (!hasCapability(api, 'getBpmnComparison')) bpmnComparison = notImpl('getBpmnComparison');
    else {
      const taskIds = new Set(proc.reference.nodes.filter((n) => n.kind === 'task').map((n) => n.id));
      const overrides = (ws?.bpmnOverrides ?? []).filter((o) => o.taskId === null || taskIds.has(o.taskId));
      const source = { docRef: asIsName, modelId: null, revision: null, xmlHash: await sha256Hex(asIsXml) };
      bpmnComparison = mapSection(toSection(callEngine(api, 'getBpmnComparison', a.selectedTraces, proc.reference, overrides), ''), (result) => ({ source, overrides, result }));
    }
  }

  const bucketMinutes = view.throughputBucketMin;
  const completion = ws?.completionActivities?.length ? { completionActivities: ws.completionActivities } : null;
  const throughput: V04EvidenceSnapshot['throughput'] = !hasCapability(api, 'getCaseThroughput')
    ? notImpl('getCaseThroughput')
    : mapSection(
      toSection(callEngine(api, 'getCaseThroughput', a.selectedTraces, { buckets: { bucketMinutes, anchorMs: 0 }, ...(completion ? { completion } : {}) }), ''),
      (metric) => ({ completion, metric }),
    );

  return {
    schemaVersion: 'processpilot-evidence-v04-1',
    generatedAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    engineVersion: ENGINE_VERSION,
    commit: BUILD_COMMIT,
    scope: a.scope,
    provider: a.provider,
    filter,
    filterKey: view.caseFilterKey ?? sel?.filterKey ?? JSON.stringify(filter),
    selectedCaseKeys,
    displayFilter: view.displayFilter ?? { minActivityCount: 1, minEdgeCount: 1 },
    metricDefinitions: metrics.map((m) => ({ id: m.id, unit: m.unit, definition: m.definition, ...(m.definitionKey ? { definitionKey: m.definitionKey } : {}) })),
    performance: toSection(a.performanceInterpretation, 'Not computed for this scope.'),
    kpis: toSection(a.kpis, 'Not computed.'),
    findings: toSection(a.findings, 'Not computed.'),
    resources: toSection(a.resources, 'Not computed.'),
    audienceDays,
    audienceScenarios: (ws?.scenarios ?? []).flatMap((s) => (s.audience ? [s.audience] : [])),
    readiness,
    bpmnComparison,
    schedule: { status: 'not_computed', reason: 'Schedule comparisons need explicit planned/actual references chosen on Model → Plan vs reality; that run is not stored.' },
    drafts: ws?.toBeDrafts ?? [],
    draftAcceptances: (ws?.bpmnRevisions ?? []).flatMap((r) => (r.draftAcceptance ? [r.draftAcceptance] : [])),
    evaluations: ws?.evaluationSnapshots ?? [],
    history: hasCapability(api, 'getHistoricalTrends')
      ? toSection(callEngine(api, 'getHistoricalTrends', a.selectedTraces, { bucketMinutes, anchorMs: 0 }), '')
      : notImpl('getHistoricalTrends'),
    throughput,
    drift: { status: 'not_computed', reason: 'Drift needs baseline and recent windows chosen in Monitor; none are stored.' },
    patterns: hasCapability(api, 'getPatternEvidence') ? toSection(callEngine(api, 'getPatternEvidence', a.selectedTraces), '') : notImpl('getPatternEvidence'),
  };
}

function mapSection<T, U>(s: EvidenceSection<T>, f: (t: T) => U): EvidenceSection<U> {
  return s.status === 'ok' ? { status: 'ok', data: f(s.data) } : s;
}

/** The legacy case-start inputs as an EventWindow: start inclusive; the inclusive end becomes an exclusive end + 1 ms. */
function legacyWindow(from: string, to: string) {
  return { startMs: new Date(from).getTime(), endMs: new Date(to).getTime() + 1 };
}
