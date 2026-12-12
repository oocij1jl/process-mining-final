/**
 * v0.4 shared runtime contracts. See docs/V04_CONTRACT.md for implementation
 * status, optional provider capabilities and the Claude integration boundary.
 * This boundary never imports React, UI state, DOM, or a BPMN XML library.
 */
import type {
  AnalysisScope, CaseKey, DFG, Edge, Finding, GapSummary, Lifecycle,
  Metric, PerformanceAnalysis, ResourceAnalysis, Target, Trace,
} from './contracts';
import type {
  AudienceDayAnalysis, AudienceGateComparison, AudienceGateOptions, BenefitInput, BenefitResult,
  BpmnComparison, BpmnMappingOverride, BpmnReference, CaseThroughputMetric,
  CompletionDefinition, EventEvidenceRef, EventWindow, FestivalReadinessLink,
  HistoricalTrends, PatternAnalysis, QueueComparison, QueueComparisonOptions,
  QueueInputOptions, QueueInputSelection, ReplayPlaybackPosition, TransitionDrift,
} from './v03-contracts';

export type AnalysisProvider = 'engine' | 'ui_fixture';
export type SupportLevel = 'sufficient' | 'low' | 'unavailable';
export type PerformanceDomain = { kind: 'generic' } | { kind: 'festival_stage' };
export type PerformanceStatistic = 'mean' | 'median' | 'max' | 'p95';

/** Durations in decimal minutes; n=0 => four null statistics and distinctCases=0. */
export interface DurationStatistics {
  unit: 'min';
  n: number;
  distinctCaseCount: number;
  meanMin: number | null;
  medianMin: number | null;
  maxMin: number | null;
  p95Min: number | null;
}

export interface PerformanceMeasurement {
  /** Opaque, stable within scope: JSON.stringify([metricType, from, to ?? null]). */
  id: string;
  metricType: GapSummary['metricType'];
  from: string;
  to: string | null;
  meaning: 'inter_event_interval' | 'matched_start_gap' | 'matched_service_time' | 'recorded_performance_span';
  definition: string;
  statistics: DurationStatistics;
  caseKeys: CaseKey[];
  support: SupportLevel;
  coverage: {
    eligible: number;
    measured: number;
    overlapCount: number;
    missingCount: number;
  };
  investigation: {
    eligible: boolean;
    reason: 'recorded_interval_only' | 'matched_start_gap_candidate' | 'service_duration_review'
      | 'normal_performance_span' | 'performance_marker_context' | 'no_observations';
  };
}

export interface PerformanceInterpretation {
  scope: AnalysisScope;
  domain: PerformanceDomain;
  ruleVersion: 'v04-performance-1';
  /** Raw complete analysis remains available, including performance markers. */
  raw: PerformanceAnalysis;
  measurements: PerformanceMeasurement[];
  /** Each ranking is independent; never mix intervals, start gaps and service. */
  rankings: Record<GapSummary['metricType'], string[]>;
  /** v0.4 runtime additive: rankings refers to this selection, default mean. */
  statistic?: PerformanceStatistic;
  rankingsByStatistic?: Record<PerformanceStatistic, Record<GapSummary['metricType'], string[]>>;
  /** Entire scope, eligible measurements only; never rescale for a display filter. */
  heatmapScale?: Record<GapSummary['metricType'], { minMin: number | null; maxMin: number | null }>;
}

export interface CaseMeasurement {
  caseKey: CaseKey;
  value: number | null;
  /** Binary rate observations use unit indicator and values 0/1, never %. */
  unit: string;
  definition: string;
  start: EventEvidenceRef | null;
  end: EventEvidenceRef | null;
  deadlineMs: number | null;
  unavailableReason: string | null;
}

export interface MetricEvidence {
  /** A mean breach never turns contributors into per-case problem evidence. */
  primaryKind: 'metric_contributors' | 'numerator_cases' | 'unavailable';
  /** Null: this metric has no case-level population (e.g. resource utilization). */
  eligibleCaseKeys: CaseKey[] | null;
  contributorCaseKeys: CaseKey[];
  numeratorCaseKeys: CaseKey[] | null;
  problemCaseKeys: { min: CaseKey[] | null; max: CaseKey[] | null };
  missingCases: { caseKey: CaseKey; reason: string }[];
  caseMeasurements: CaseMeasurement[];
  measurementAvailability: 'available' | 'not_case_attributable';
}

export interface CaseAttributePredicate {
  /** Key in EventRow.attrs, preserved verbatim. */
  field: string;
  policy: 'constant' | 'any' | 'all';
  match: { kind: 'values'; values: readonly string[] } | { kind: 'missing' };
}

/** AND across clauses, OR within a value list. Absent is unrestricted, [] matches none. */
export interface WholeCaseFilter {
  caseKeys?: readonly CaseKey[];
  caseIds?: readonly string[];
  firstEventWindow?: EventWindow;
  variantIds?: readonly string[];
  attributes?: readonly CaseAttributePredicate[];
}

export interface CaseScopeSelection {
  filter: WholeCaseFilter;
  /** Canonical JSON, not a hash. UI combines it with existing scope identity. */
  filterKey: string;
  totalCases: number;
  selectedCaseKeys: CaseKey[];
  excludedCaseKeys: CaseKey[];
  /** In-memory references to whole traces; do not persist or embed in evidence. */
  traces: readonly Trace[];
}

export interface CaseAttributeCatalog {
  totalCases: number;
  attributes: {
    field: string;
    constantCaseCount: number;
    mixedCaseCount: number;
    missingCaseCount: number;
    values: { value: string; caseCount: number }[];
  }[];
}

/** Rendering only. Hidden nodes never induce a new edge across them. */
export interface ActivityDisplayFilter {
  minActivityCount: number;
  minEdgeCount: number;
}
export interface ActivityDisplaySelection {
  visibleActivities: string[];
  visibleEdges: Pick<Edge, 'from' | 'to'>[];
  hiddenActivityCount: number;
  hiddenEdgeCount: number;
}

/** UI uses JSON.stringify of this ordered tuple as the remount/reset identity. */
export type ReplayScopeIdentity = readonly [
  datasetId: string, provider: AnalysisProvider, processKey: string,
  analysisFilterFingerprint: string, completionDefinitionKey: string, indexRevision: number,
];

export interface AudienceGateSnapshot {
  id: string;
  revision: number;
  createdAt: number;
  scope: AnalysisScope;
  provider: AnalysisProvider;
  /** Independent of the global filter: options.day selects from this base scope. */
  options: AudienceGateOptions;
  timeZone: string;
  inputFingerprint: string;
  result: AudienceGateComparison;
}

export type FestivalEquipmentState = 'all_on_time' | 'late' | 'unknown' | 'no_linked_requests';
export interface FestivalPerformanceReadiness {
  stageCaseKey: CaseKey;
  festivalId: string | null;
  performanceId: string | null;
  identityStatus: 'unique' | 'missing_key' | 'ambiguous_stage';
  stageOnTime: boolean | null;
  equipmentState: FestivalEquipmentState;
  equipmentCaseKeys: CaseKey[];
  requestCount: number;
  onTimeRequestCount: number;
  lateRequestCount: number;
  unknownRequestCount: number;
  links: FestivalReadinessLink[];
}
export interface FestivalPerformanceReadinessOptions {
  /** Full same-dataset counterparts, so a filtered-out duplicate remains ambiguous. */
  allStageTraces: readonly Trace[];
  allEquipmentTraces: readonly Trace[];
  equipmentDeadline: 'required_ready_at' | 'linked_stage_setup_start';
}
export interface FestivalPerformanceReadinessAnalysis {
  performances: FestivalPerformanceReadiness[];
  linkedRequestCount: number;
  /** Full-dataset unresolved requests, reported separately, never assigned twice. */
  unresolvedLinks: FestivalReadinessLink[];
  crossTab: {
    equipmentState: FestivalEquipmentState;
    stageState: 'on_time' | 'late' | 'unknown';
    count: number;
    stageCaseKeys: CaseKey[];
  }[];
}

export interface BpmnObservedTransition extends Edge {
  fromTaskId: string | null;
  toTaskId: string | null;
  status: 'allowed' | 'not_allowed' | 'skipped' | 'unsupported';
  reason: 'unmapped_source' | 'unmapped_destination' | 'unmapped_both'
    | 'unsupported_elements' | 'unsupported_structure' | null;
}

export interface ScheduleComparisonOptions {
  /** No guessed attribute names, first/last event substitutes, or dates from BPMN DI. */
  measurements: readonly {
    id: string;
    plannedAttribute: string;
    actualActivity: string;
    actualLifecycle: Lifecycle | 'complete_or_point';
  }[];
}
export interface ScheduleComparison {
  measurements: {
    id: string;
    definition: string;
    cases: {
      caseKey: CaseKey;
      plannedMs: number | null;
      actual: EventEvidenceRef | null;
      /** Positive = late, negative = early. */
      deltaMin: number | null;
      reason: 'missing_plan' | 'conflicting_plan' | 'invalid_plan' | 'missing_actual' | null;
    }[];
  }[];
}

export type RedesignLeverV04 = 'eliminate' | 'simplify' | 'automate' | 'parallelize'
  | 'reallocate' | 'standardize' | 'reorder';
export interface DesignRevisionIdentity {
  designId: string;
  revision: number;
  contentHash: string;
}
export interface BpmnSourceIdentity {
  docRef: string;
  modelId: string | null;
  revision: number | null;
  /** Lowercase SHA-256 of the exact source XML bytes in UTF-8. */
  xmlHash: string;
}
export type BpmnDraftTaskType = 'bpmn:Task' | 'bpmn:UserTask' | 'bpmn:ServiceTask'
  | 'bpmn:ManualTask' | 'bpmn:ScriptTask' | 'bpmn:BusinessRuleTask'
  | 'bpmn:SendTask' | 'bpmn:ReceiveTask';

/** Produced by Claude's XML parser. It is a safety descriptor, not a replacement XML model. */
export interface BpmnDraftModel {
  source: BpmnSourceIdentity;
  /** All XML IDs, including DI, annotations, data objects and collaboration elements. */
  elementIds: readonly string[];
  nodes: readonly {
    id: string;
    processId: string;
    type: BpmnDraftTaskType | 'bpmn:StartEvent' | 'bpmn:EndEvent' | 'bpmn:ExclusiveGateway' | 'unsupported';
    name: string;
    laneIds: readonly string[];
    incomingFlowIds: readonly string[];
    outgoingFlowIds: readonly string[];
    boundaryEventIds: readonly string[];
    messageFlowIds: readonly string[];
    dataAssociationIds: readonly string[];
    hasExecutionSemantics: boolean;
  }[];
  flows: readonly {
    id: string;
    processId: string;
    fromId: string;
    toId: string;
    condition: string | null;
    isDefault: boolean;
    hasExtensions: boolean;
  }[];
  lanes: readonly { id: string; processId: string }[];
}

type DraftOperationBase = { id: string; processId: string };
export type ToBeOperation = DraftOperationBase & (
  | { kind: 'annotate_task'; taskId: string; text: string; annotationId: string; associationId: string }
  | { kind: 'set_documentation'; taskId: string; text: string; mode: 'append' }
  | { kind: 'rename_task'; taskId: string; name: string; originalActivity: string }
  | { kind: 'retype_task'; taskId: string;
      fromType: 'bpmn:Task' | 'bpmn:UserTask' | 'bpmn:ManualTask'; toType: 'bpmn:ServiceTask' }
  | { kind: 'move_to_existing_lane'; taskId: string; fromLaneId: string; toLaneId: string }
  | { kind: 'insert_task_on_safe_flow'; flowId: string; fromId: string; toId: string;
      taskId: string; taskName: string; taskType: 'bpmn:Task' | 'bpmn:UserTask';
      laneId: string; newFlowId: string }
);

export interface ToBeDraftRequest {
  id: string;
  scope: AnalysisScope;
  provider: AnalysisProvider;
  design: DesignRevisionIdentity;
  lever: RedesignLeverV04;
  findingIds: readonly string[];
  affectedActivities: readonly string[];
  model: BpmnDraftModel;
  mapping: readonly Pick<BpmnComparison['mapping'][number], 'activity' | 'taskId' | 'status'>[];
  /** Explicit user selections. Planner never invents a target flow or a lane. */
  requestedOperations: readonly ToBeOperation[];
  changeNote: string;
  safety: { risk: 'low' | 'medium' | 'high' | null; automationApproved: boolean };
}

export type DraftValidationCode = 'unique_ids' | 'mapping_resolved' | 'same_process'
  | 'safe_flow' | 'task_semantics' | 'risk_review' | 'source_unchanged'
  | 'references_resolved' | 'start_end_reachable' | 'gateway_exception_preserved'
  | 'di_shapes_complete' | 'di_edges_complete' | 'xml_roundtrip';
export interface DraftValidation {
  phase: 'preflight' | 'preview';
  checks: {
    code: DraftValidationCode;
    status: 'pass' | 'fail' | 'not_checked';
    elementIds: string[];
    message: string;
  }[];
  /** Preflight alone can never set true. */
  canAccept: boolean;
}
export interface ToBeDraftProposal {
  id: string;
  scope: AnalysisScope;
  provider: AnalysisProvider;
  design: DesignRevisionIdentity;
  source: BpmnSourceIdentity;
  lever: RedesignLeverV04;
  ruleVersion: 'v04-tobe-1';
  findingIds: string[];
  operations: {
    operation: ToBeOperation;
    status: 'planned' | 'manual_required' | 'blocked';
    reason: string;
  }[];
  manualInstructions: string[];
  changeKind: 'structural_change' | 'documentation_only' | 'manual_required';
  validation: DraftValidation & { phase: 'preflight'; canAccept: false };
}
/** Created by the UI only after local transform + validation + explicit preview acceptance. */
export interface ToBeDraftAcceptance {
  proposalId: string;
  design: DesignRevisionIdentity;
  source: BpmnSourceIdentity;
  acceptedOperationIds: string[];
  approvedAt: number;
  resultXmlHash: string;
  validation: DraftValidation & { phase: 'preview'; canAccept: true };
}

export type DesignEvaluationModel =
  | { kind: 'festival_gate'; options: AudienceGateOptions; timeZone: string }
  | { kind: 'generic_queue'; input: QueueInputOptions; comparison: QueueComparisonOptions }
  | { kind: 'proposal_only'; reason: string };
export interface DesignEvaluationBinding {
  id: string;
  revision: number;
  design: DesignRevisionIdentity;
  bpmn: BpmnSourceIdentity | null;
  scope: AnalysisScope;
  provider: AnalysisProvider;
  affectedActivities: string[];
  model: DesignEvaluationModel;
  assumptions: string[];
  target: Target | null;
  /** Same-period staffing/automation costs supplied by the user, never inferred from wait. */
  benefitInput: BenefitInput | null;
}
export type EvaluationResultSnapshot =
  | { kind: 'festival_gate'; result: AudienceGateComparison }
  | { kind: 'generic_queue'; selection: QueueInputSelection; result: QueueComparison }
  | { kind: 'proposal_only'; reason: string };
export type DesignEvaluationSnapshot = {
  id: string;
  scenarioRevision: number;
  createdAt: number;
  engineVersion: string;
  parameterFingerprint: string;
  benefitResult: BenefitResult | null;
} & (
  | { binding: DesignEvaluationBinding & { model: Extract<DesignEvaluationModel, { kind: 'festival_gate' }> };
      inputFingerprint: string; result: Extract<EvaluationResultSnapshot, { kind: 'festival_gate' }> }
  | { binding: DesignEvaluationBinding & { model: Extract<DesignEvaluationModel, { kind: 'generic_queue' }> };
      inputFingerprint: string; result: Extract<EvaluationResultSnapshot, { kind: 'generic_queue' }> }
  | { binding: DesignEvaluationBinding & { model: Extract<DesignEvaluationModel, { kind: 'proposal_only' }> };
      inputFingerprint: null; result: Extract<EvaluationResultSnapshot, { kind: 'proposal_only' }> }
);
export type EvaluationStaleReason = 'scope_changed' | 'provider_changed' | 'design_changed'
  | 'bpmn_changed' | 'parameters_changed' | 'inputs_changed' | 'engine_changed';

export type EvidenceSection<T> =
  | { status: 'ok'; data: T }
  | { status: 'not_computed' | 'not_implemented'; reason: string }
  | { status: 'unavailable' | 'error'; reason: string };
export interface V04EvidenceSnapshot {
  schemaVersion: 'processpilot-evidence-v04-1';
  generatedAt: string;
  appVersion: string;
  engineVersion: string;
  commit: string | null;
  scope: AnalysisScope;
  provider: AnalysisProvider;
  filter: WholeCaseFilter;
  filterKey: string;
  selectedCaseKeys: CaseKey[];
  displayFilter: ActivityDisplayFilter;
  metricDefinitions: Pick<Metric, 'id' | 'unit' | 'definition' | 'definitionKey'>[];
  performance: EvidenceSection<PerformanceInterpretation>;
  kpis: EvidenceSection<Metric[]>;
  findings: EvidenceSection<Finding[]>;
  resources: EvidenceSection<ResourceAnalysis>;
  audienceDays: EvidenceSection<{ timeZone: string; analysis: AudienceDayAnalysis }>;
  audienceScenarios: AudienceGateSnapshot[];
  readiness: EvidenceSection<FestivalPerformanceReadinessAnalysis>;
  bpmnComparison: EvidenceSection<{
    source: BpmnSourceIdentity; overrides: BpmnMappingOverride[]; result: BpmnComparison;
  }>;
  schedule: EvidenceSection<{ options: ScheduleComparisonOptions; result: ScheduleComparison }>;
  drafts: ToBeDraftProposal[];
  draftAcceptances: ToBeDraftAcceptance[];
  evaluations: DesignEvaluationSnapshot[];
  history: EvidenceSection<HistoricalTrends>;
  throughput: EvidenceSection<{ completion: CompletionDefinition | null; metric: CaseThroughputMetric }>;
  drift: EvidenceSection<TransitionDrift>;
  patterns: EvidenceSection<PatternAnalysis>;
}

/** Implemented pure functions exported by src/engine/index.ts. */
export interface V04EngineApi {
  getPerformanceInterpretation(
    traces: readonly Trace[], options: { scope: AnalysisScope; domain: PerformanceDomain; statistic?: PerformanceStatistic },
  ): PerformanceInterpretation;
  selectCaseScope(traces: readonly Trace[], filter: WholeCaseFilter): CaseScopeSelection;
  getCaseAttributeCatalog(traces: readonly Trace[]): CaseAttributeCatalog;
  getFestivalPerformanceReadiness(
    selectedStageTraces: readonly Trace[], options: FestivalPerformanceReadinessOptions,
  ): FestivalPerformanceReadinessAnalysis;
  getScheduleComparison(traces: readonly Trace[], options: ScheduleComparisonOptions): ScheduleComparison;
  planToBeDraft(request: ToBeDraftRequest): ToBeDraftProposal;
}

/** Structural compatibility target for the existing, implemented replay helper. */
export type AdvanceReplayCursor = (
  window: EventWindow, anchorMs: number, elapsedMs: number, speedMinutesPerSecond: number,
) => ReplayPlaybackPosition;

/** Shared UI rendering contract; presentation must not mutate the DFG. */
export type SelectActivityDisplay = (dfg: DFG, filter: ActivityDisplayFilter) => ActivityDisplaySelection;

/** Additional pure validators; snapshot creation, SHA-256 and XML preview stay with UI state. */
export interface V04ValidationApi {
  getDesignEvaluationStaleReasons(snapshot: DesignEvaluationSnapshot, current: {
    binding: DesignEvaluationBinding; inputFingerprint: string | null; parameterFingerprint: string; engineVersion: string;
  }): EvaluationStaleReason[];
  validateV04EvidenceSnapshot(snapshot: V04EvidenceSnapshot): { valid: boolean; issues: string[] };
}
