import { useState } from 'react';
import type { EngineResult } from '../adapters/engineAdapter';
import { UI_FIXTURE_CSV } from '../adapters/fixtures/uiFixture';
import { useAnalysis, type Analysis } from '../state/analysis';
import { useStore, useWorkspace } from '../state/store';
import type { AppState, PageId, ProcessWorkspace } from '../state/types';
import { downloadCSV, downloadJSON, downloadText, slug } from '../lib/files';
import { VIEWER_TIMEZONE, processLabel } from '../lib/format';
import { RequireData } from '../components/layout';
import { Badge, Button, Card, KeyValue, Notice, PageHeader } from '../components/ui';
import { planExport } from './ImplementationPage';
import { WorkspaceHistory } from '../components/WorkspaceHistory';
import { APP_VERSION } from '../lib/version';
import { buildV04Evidence } from '../lib/evidenceV04';


function section<T>(r: EngineResult<T> | null) {
  if (!r) return { status: 'not_computed' };
  return r.status === 'ok' ? { status: 'ok', data: r.data } : { status: r.status, fn: r.fn, message: r.message };
}

export function buildEvidence(a: Analysis, state: AppState, ws: ProcessWorkspace | null) {
  const d = state.dataset!;
  const v = a.validation?.status === 'ok' ? a.validation.data : null;
  return {
    generator: { app: 'ProcessPilot', version: APP_VERSION, generatedAt: new Date().toISOString(), viewerTimezone: VIEWER_TIMEZONE },
    provider: a.provider,
    providerDescription: a.provider === 'ui_fixture' ? 'UI FIXTURE — hand-authored values, not engine output' : 'src/engine',
    dataset: {
      id: d.id,
      sourceName: d.sourceName,
      sourceKind: d.sourceKind,
      contentFingerprint: d.contentFingerprint,
      fileDataRows: d.fileRowCount,
      rowsSentToValidation: d.rows.length,
      malformedRowsExcludedWithConsent: d.malformedRows,
      rowNumbering: 'Issue rows and sourceOrder are mapped to zero-based data rows of the original file.',
      headers: d.headers,
      mapping: d.mapping,
      missingResources: d.missingResources,
      fixedOffset: d.fixedOffset ?? null,
      acceptExclusions: d.acceptExclusions,
      requireProcessType: d.requireProcessType,
      festivalAdapters: d.festival,
      sourceFormat: d.format ?? 'csv',
      festivalValidation: d.festival,
      festivalSettings: d.festival ? d.festivalSettings ?? null : null,
      metadata: d.metadata ?? null,
      manifest: d.manifest
        ? { dataset_id: d.manifest.dataset_id ?? null, csv: d.manifest.csv, generator: d.manifest.generator ?? null, bpmn: d.manifest.bpmn ?? null, bpmn_to_be: d.manifest.bpmn_to_be ?? null }
        : null,
    },
    workspace: ws ? { provider: ws.meta.provider, scope: ws.meta.scope, filter: ws.meta.filter } : null,
    scope: a.scope,
    filter: {
      processKey: state.view.processKey,
      caseStartFrom: state.view.dateFrom || null,
      caseStartTo: state.view.dateTo || null,
      rule: 'Whole cases selected by first accepted event; traces never truncated.',
      selectedCases: a.selectedTraces.length,
      processCases: a.processTraces.length,
      throughputBucketMinutes: state.view.throughputBucketMin,
    },
    validation: v
      ? {
          rawCount: v.rawCount,
          acceptedEvents: v.events.length,
          excludedCount: v.excludedCount,
          canAnalyze: v.canAnalyze,
          issues: v.issues.map((i) => ({ ...i, fileRow: i.row < 0 ? null : d.rowMap[i.row] ?? i.row })),
        }
      : section(a.validation),
    metricFamilies: {
      inter_event: 'Consecutive discovery-event timestamps within a case (minutes).',
      matched_gap: 'Next valid paired start minus preceding completion; overlaps excluded (minutes).',
      service: 'Matched complete − start of the same activity instance (minutes).',
      elapsed: 'First-to-last accepted event per case (calendar minutes).',
    },
    kpis: section(a.kpis),
    targets: ws?.targets ?? [],
    targetEvaluations: section(a.evaluations),
    dfg: section(a.dfg),
    variants: section(a.variants),
    caseDurations: section(a.durations),
    performance: section(a.performance),
    resources: section(a.resources),
    findings: section(a.findings),
    designs: ws?.designs ?? [],
    scenarioParams: ws ? { ...ws.scenarioParams, revision: ws.paramsRevision } : null,
    scenarios: ws?.scenarios ?? [],
    selectedScenarioId: ws?.selectedScenarioId ?? null,
    plans: ws?.plans ?? [],
    // v0.3 additive sections (absent on older exports).
    activityEvidence: section(a.activityEvidence),
    completionDefinition: ws?.completionActivities?.length ? { completionActivities: ws.completionActivities } : null,
    automationCandidates: ws?.automation ?? [],
    genericQueueParams: ws?.genericQueueParams ? { ...ws.genericQueueParams, revision: ws.genericParamsRevision ?? 0 } : null,
    genericScenarios: ws?.genericScenarios ?? [],
    bpmnRevisions: ws?.bpmnRevisions ?? [],
    bpmnMappingOverrides: ws?.bpmnOverrides ?? [],
    displayFilters: 'Minimum arrow counts, resource focus, replay cursor and highlights are display-only and never change these results.',
  };
}

export function ExportPage({ navigate }: { navigate: (p: PageId) => void }) {
  const { state } = useStore();
  const a = useAnalysis();
  const ws = useWorkspace();
  const d = state.dataset;
  const [v04Check, setV04Check] = useState<{ valid: boolean; issues: string[] } | null>(null);
  const base = `processpilot-${d?.id ?? 'none'}-${state.view.processKey ?? 'none'}`;
  const scopeCols = () => ({ dataset_id: d?.id, process: state.view.processKey, filter: a.scope?.analysisFilterFingerprint, provider: a.provider });
  // Appended (not prefixed) so the leading scope columns keep their order.
  const filterCols = () => ({ case_start_from: state.view.dateFrom || '', case_start_to: state.view.dateTo || '', selected_cases: a.selectedTraces.length });

  const csvButtons: { label: string; disabled: boolean; run: () => void }[] = [
    {
      label: 'KPIs + targets',
      disabled: a.kpis?.status !== 'ok',
      run: () => {
        if (a.kpis?.status !== 'ok') return;
        const ev = new Map((a.evaluations?.status === 'ok' ? a.evaluations.data : []).map((e) => [e.metricId, e.status]));
        downloadCSV(`${base}-kpis.csv`, a.kpis.data.map((m) => {
          const t = ws?.targets.find((x) => x.metricId === m.id);
          return { ...scopeCols(), metric_id: m.id, value: m.value ?? 'N/A', unit: m.unit, n: m.n, eligible: m.eligible, definition: m.definition, reason: m.reason ?? '', target: t?.value ?? '', direction: t?.direction ?? '', status: t ? ev.get(m.id) ?? '' : '', case_keys: m.caseKeys, ...filterCols() };
        }));
      },
    },
    {
      label: 'DFG edges',
      disabled: a.dfg?.status !== 'ok',
      run: () => a.dfg?.status === 'ok' && downloadCSV(`${base}-dfg-edges.csv`, a.dfg.data.edges.map((e) => ({ ...scopeCols(), from: e.from, to: e.to, count: e.count, cases: e.caseKeys.length, case_keys: e.caseKeys, ...filterCols() }))),
    },
    {
      label: 'Variants',
      disabled: a.variants?.status !== 'ok',
      run: () => a.variants?.status === 'ok' && downloadCSV(`${base}-variants.csv`, a.variants.data.map((v) => ({ ...scopeCols(), variant_id: v.id, count: v.count, share: v.share, share_scale: 'fraction 0-1', avg_elapsed_min: v.avgElapsedMin, activities: v.activities.join(' > '), case_keys: v.caseKeys, ...filterCols() }))),
    },
    {
      label: 'Performance gaps',
      disabled: a.performance?.status !== 'ok',
      run: () => a.performance?.status === 'ok' && downloadCSV(`${base}-performance.csv`, a.performance.data.gaps.map((g) => ({ ...scopeCols(), metric_type: g.metricType, from: g.from, to: g.to ?? '', mean_min: g.meanMin, n: g.n, cases: g.caseKeys.length, case_keys: g.caseKeys, ...filterCols() }))),
    },
    {
      label: 'Resource workload',
      disabled: a.resources?.status !== 'ok',
      run: () => a.resources?.status === 'ok' && downloadCSV(`${base}-resources.csv`, a.resources.data.resources.map((r) => ({ ...scopeCols(), resource: r.resource, roles: r.roles.join('|'), raw_events: r.rawEvents, instances: r.instances, distinct_cases: r.distinctCases, active_min: r.activeMin ?? 'N/A', utilization: 'N/A (no validated shifts)', activity_counts: r.activityCounts, case_keys: r.caseKeys, ...filterCols() }))),
    },
    {
      label: 'Resource handoffs',
      disabled: a.resources?.status !== 'ok',
      run: () => a.resources?.status === 'ok' && downloadCSV(`${base}-handoffs.csv`, a.resources.data.handoffs.map((h) => ({ ...scopeCols(), from: h.from, to: h.to, count: h.count, cases: h.caseKeys.length, case_keys: h.caseKeys, ...filterCols() }))),
    },
    {
      label: 'Findings',
      disabled: a.findings?.status !== 'ok',
      run: () => a.findings?.status === 'ok' && downloadCSV(`${base}-findings.csv`, a.findings.data.map((f) => ({ ...scopeCols(), finding_id: f.id, metric_id: f.metricId, value: f.value, unit: f.unit, n: f.n, eligible: f.eligible ?? '', support: f.support ?? '', edge: f.edge ? `${f.edge.from} > ${f.edge.to}` : '', text: f.text, proposal: f.proposal, case_keys: f.caseKeys, ...filterCols(), rule: f.rule ?? '', definition: f.definition ?? '', evidence_kind: f.evidenceKind ?? '', target_direction: f.target?.direction ?? '', target_value: f.target?.value ?? '', target_unit: f.target?.unit ?? '' }))),
    },
    {
      label: 'Performance statistics (v0.4)',
      disabled: a.performanceInterpretation?.status !== 'ok',
      run: () => {
        if (a.performanceInterpretation?.status !== 'ok') return;
        const pi = a.performanceInterpretation.data;
        const rank = new Map(Object.values(pi.rankings).flatMap((ids) => ids.map((id, i) => [id, i + 1] as const)));
        downloadCSV(`${base}-performance-statistics.csv`, pi.measurements.map((m) => ({
          ...scopeCols(), metric_type: m.metricType, from: m.from, to: m.to ?? '', meaning: m.meaning, definition: m.definition, unit: m.statistics.unit,
          n: m.statistics.n, distinct_cases: m.statistics.distinctCaseCount, mean_min: m.statistics.meanMin ?? 'N/A', median_min: m.statistics.medianMin ?? 'N/A', p95_min: m.statistics.p95Min ?? 'N/A', max_min: m.statistics.maxMin ?? 'N/A',
          support: m.support, eligible: m.coverage.eligible, measured: m.coverage.measured, overlaps: m.coverage.overlapCount, missing: m.coverage.missingCount,
          investigation_eligible: m.investigation.eligible, investigation_reason: m.investigation.reason, rank_in_metric_type: rank.get(m.id) ?? '', domain: pi.domain.kind, rule_version: pi.ruleVersion, case_keys: m.caseKeys, ...filterCols(),
        })));
      },
    },
    {
      label: 'Scenario days (modeled)',
      disabled: !ws?.scenarios.some((x) => x.audience),
      run: () => ws && downloadCSV(`${base}-scenario-days.csv`, ws.scenarios.flatMap((x) => (x.audience ? [x.audience] : [])).map((sn) => ({
        dataset_id: sn.scope.datasetId, process: sn.scope.processKey, filter: sn.scope.analysisFilterFingerprint, provider: sn.provider, snapshot_id: sn.id, revision: sn.revision, created_at: new Date(sn.createdAt).toISOString(),
        day: sn.options.day?.date ?? 'all selected cases', time_zone: sn.timeZone, service: sn.options.service.mode === 'observed' ? `observed ${sn.options.service.serviceActivity}` : `assumed ${sn.options.service.serviceSec} s`,
        baseline_gates: sn.options.baselineGates, candidate_gates: sn.options.candidateGates, assumption: 'one qualified worker per gate', inputs: sn.result.selection.inputs.length, excluded: sn.result.selection.exclusions.length,
        observed_mean_wait_min: sn.result.observedWait.meanWaitMin ?? 'N/A', observed_n: sn.result.observedWait.n,
        modeled_baseline_mean_wait_min: sn.result.comparison?.baseline.meanWaitMin ?? 'N/A', modeled_candidate_mean_wait_min: sn.result.comparison?.candidate.meanWaitMin ?? 'N/A',
        modeled_baseline_p95_min: sn.result.comparison?.baseline.p95WaitMin ?? 'N/A', modeled_candidate_p95_min: sn.result.comparison?.candidate.p95WaitMin ?? 'N/A', input_fingerprint: sn.inputFingerprint,
      }))),
    },
    {
      label: 'Design evaluations',
      disabled: !ws?.evaluationSnapshots?.length,
      run: () => ws && downloadCSV(`${base}-design-evaluations.csv`, (ws.evaluationSnapshots ?? []).map((e) => ({
        dataset_id: e.binding.scope.datasetId, process: e.binding.scope.processKey, filter: e.binding.scope.analysisFilterFingerprint, provider: e.binding.provider,
        evaluation_id: e.id, binding_revision: e.binding.revision, design_id: e.binding.design.designId, design_revision: e.binding.design.revision, design_hash: e.binding.design.contentHash,
        bpmn: e.binding.bpmn ? `${e.binding.bpmn.docRef}@${e.binding.bpmn.xmlHash}` : '', model: e.binding.model.kind,
        baseline_servers: e.result.kind === 'proposal_only' ? '' : e.result.kind === 'festival_gate' ? e.result.result.comparison?.baseline.serverCount ?? '' : e.result.result.baseline.serverCount,
        candidate_servers: e.result.kind === 'proposal_only' ? '' : e.result.kind === 'festival_gate' ? e.result.result.comparison?.candidate.serverCount ?? '' : e.result.result.candidate.serverCount,
        modeled_baseline_mean_wait_min: e.result.kind === 'proposal_only' ? 'N/A' : e.result.kind === 'festival_gate' ? e.result.result.comparison?.baseline.meanWaitMin ?? 'N/A' : e.result.result.baseline.meanWaitMin,
        modeled_candidate_mean_wait_min: e.result.kind === 'proposal_only' ? 'N/A' : e.result.kind === 'festival_gate' ? e.result.result.comparison?.candidate.meanWaitMin ?? 'N/A' : e.result.result.candidate.meanWaitMin,
        assumptions: e.binding.assumptions.join(' | '), target: e.binding.target ? `${e.binding.target.metricId} ${e.binding.target.direction} ${e.binding.target.value} ${e.binding.target.unit}` : '',
        input_fingerprint: e.inputFingerprint ?? '', parameter_fingerprint: e.parameterFingerprint, engine_version: e.engineVersion, created_at: new Date(e.createdAt).toISOString(),
      }))),
    },
    {
      label: 'Validation issues',
      disabled: a.validation?.status !== 'ok',
      run: () =>
        a.validation?.status === 'ok' &&
        downloadCSV(`${base}-issues.csv`, a.validation.data.issues.map((i) => ({ dataset_id: d?.id, provider: a.provider, file_row: i.row < 0 ? 'import' : d?.rowMap[i.row] ?? i.row, ...i }))),
    },
    {
      label: 'Action plans (all revisions)',
      disabled: !ws?.plans.length,
      run: () => ws && downloadCSV(`${base}-plans.csv`, ws.plans.flatMap(planExport)),
    },
  ];

  return (
    <div>
      <PageHeader
        phase="Evidence"
        title="Evidence Export"
        subtitle="Download the results behind every screen — process map, KPIs, findings, cases, designs, scenarios and plans — with their definitions and data source."
      />
      <RequireData navigate={navigate}>
        {a.provider === 'ui_fixture' && (
          <div className="mb-4">
            <Notice tone="fixture">
              Results come from the UI fixture provider. The evidence JSON and every analysis/plan CSV carry <code>provider=ui_fixture</code>. Do not use them as analysis evidence.
            </Notice>
          </div>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Full evidence bundle (JSON)" subtitle="Everything in one file: data source, column mapping, case scope, data check, metric definitions, all results, targets, designs, scenarios and plans.">
            <Button
              variant="primary"
              onClick={async () => {
                const v04 = await buildV04Evidence(a, state, ws);
                // Engine consistency check of the v0.4 payload (V04 §16); it never edits the snapshot.
                setV04Check(v04 && typeof a.api.validateV04EvidenceSnapshot === 'function' ? a.api.validateV04EvidenceSnapshot(v04) : null);
                downloadJSON(`${base}-evidence.json`, { ...buildEvidence(a, state, ws), v04 });
              }}
            >
              Download evidence JSON
            </Button>
            {v04Check && (
              <Notice tone={v04Check.valid ? 'success' : 'warning'} className="mt-2" title={v04Check.valid ? 'v0.4 payload passed the engine consistency check' : 'The engine consistency check reported issues'}>
                {v04Check.valid ? 'Sections, scope, statuses and recorded checks are consistent.' : v04Check.issues.slice(0, 6).join(' · ')}
              </Notice>
            )}
            <p className="mt-2 text-xs text-slate-500">Analyses that are not available for this data are recorded with their status instead of values. The <code>v04</code> section adds the case filter, display thresholds, performance statistics, daily scenarios, readiness, BPMN source hashes, To-be drafts and design evaluations; each part says whether it was computed, not computed, not provided by the engine, or unavailable.</p>
          </Card>
          <Card title="Tables (CSV)" subtitle="Open in a spreadsheet. Each row records which data, process and case scope it comes from.">
            <div className="flex flex-wrap gap-2">
              {csvButtons.map((b) => (
                <Button key={b.label} size="sm" disabled={b.disabled} onClick={b.run} title={b.disabled ? 'Not available for the current scope' : undefined}>
                  {b.label}
                </Button>
              ))}
            </div>
          </Card>
        </div>
        {d && (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card title="What is exported">
              <KeyValue
                items={[
                  ['Data', <span>{d.metadata?.name ?? d.sourceName} {d.sourceKind === 'user_upload' ? <Badge tone="blue">your data</Badge> : <Badge tone="violet">synthetic</Badge>}</span>],
                  ['Process', processLabel(state.view.processKey ?? '', d.festival)],
                  ['Cases in scope', `${a.selectedTraces.length} of ${a.processTraces.length}${state.view.dateFrom || state.view.dateTo ? ' (case-start filter on)' : ''}`],
                ]}
              />
              <details className="mt-3 text-xs text-slate-500">
                <summary className="cursor-pointer font-medium text-slate-600">Technical identifiers (also inside every file)</summary>
                <div className="mt-1 space-y-0.5 font-mono">
                  <div>dataset: {d.id}</div>
                  <div>scope: {a.scope?.analysisFilterFingerprint ?? '—'}</div>
                  <div>source: {d.sourceName} ({d.sourceKind})</div>
                </div>
              </details>
            </Card>
            <Card title="Models">
              {Object.keys(state.bpmnDocs).length ? (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(state.bpmnDocs).map(([name, xml]) => {
                    // To-be revisions are stored under an internal key (tobe:<model>:r<n>); show and save
                    // them by revision, never with characters a file name cannot hold.
                    const rev = Object.values(state.workspaces).flatMap((w) => w.bpmnRevisions ?? []).find((r) => r.docName === name);
                    const label = rev ? `To-be r${rev.revision} · ${rev.scope.processKey}` : name;
                    const file = rev ? `${slug(`to-be-${rev.scope.processKey}-${rev.modelId}`)}-r${rev.revision}.bpmn` : name.endsWith('.bpmn') ? name : `${slug(name)}.bpmn`;
                    return <Button key={name} size="sm" icon="download" title={name} onClick={() => downloadText(file, xml, 'application/xml')}>{label}</Button>;
                  })}
                </div>
              ) : (
                <p className="text-[13px] text-slate-500">No BPMN model is loaded. Open Model to load or create one.</p>
              )}
              <p className="mt-2 text-xs text-slate-500">To-be revisions are downloaded from the To-be editor in Model.</p>
            </Card>
          </div>
        )}
      </RequireData>
      <details className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[13px] text-slate-600">
        <summary className="cursor-pointer font-medium text-slate-700">For developers</summary>
        <p className="mt-2 text-xs">A 20-row hand-authored interface test log (not analysis evidence).</p>
        <Button size="sm" className="mt-2" onClick={() => downloadText('processpilot-ui-fixture.csv', UI_FIXTURE_CSV, 'text/csv')}>Interface test CSV</Button>
      </details>
      <div className="mt-4">
        <WorkspaceHistory />
      </div>
    </div>
  );
}
