import type { Finding, FindingAnalysis, FindingRule, Target } from '../contracts';
import { audienceQueueEvidence } from './audience';
import { evaluateTargets } from './kpis';
import { caseMetric, repeatedActivityMetric, targetEvidence } from './metrics';
import { resourceKeyForTrace } from './resource-identity';
import { assertProcessScope, hasRework } from './traces';

const performanceMarkers = new Set(['Performance Start', 'Performance End']);

export function getFindings(analysis: FindingAnalysis, targets: readonly Target[]): Finding[] {
  const { scope, traces, performance, resources, rework, metrics } = analysis;
  assertProcessScope(traces, scope.processKey);
  const byId = new Map(metrics.map(metric => [metric.id, metric]));
  // These Stage KPIs are only emitted by the engine with Festival rules enabled.
  const festivalStage = scope.processKey === 'stage' && (byId.has('stage_on_time_rate') || byId.has('stage_recheck_rate'));
  const findings: Finding[] = [];
  function record(rule: FindingRule, evidence: Omit<Finding, 'id' | 'scope' | 'rule' | 'definition'> & { definition: string }) {
    const edge = evidence.edge ? [evidence.edge.from, evidence.edge.to] : null;
    const id = JSON.stringify([scope.datasetId, scope.processKey, scope.analysisFilterFingerprint, rule, evidence.metricId, edge]);
    findings.push({ id, scope, rule, ...evidence });
  }

  if (festivalStage) {
    const readiness = byId.get('stage_on_time_rate');
    if (readiness && readiness.value !== null && readiness.n > 0) {
      const lateCases = readiness.problemCaseKeys?.min;
      record('stage_readiness', {
        metricId: readiness.id, value: readiness.value, unit: readiness.unit, n: readiness.n, eligible: readiness.eligible,
        definition: readiness.definition,
        caseKeys: lateCases?.length ? lateCases : readiness.caseKeys,
        evidenceKind: lateCases?.length ? 'problem_cases' : 'metric_contributors',
        text: 'Stage on-time readiness compares recorded readiness with the scheduled start.',
        proposal: 'Review the linked cases alongside preparation and equipment readiness evidence.',
      });
    }
    const recheck = byId.get('stage_recheck_rate');
    if (recheck && recheck.value !== null && recheck.caseKeys.length) {
      record('rework', {
        metricId: recheck.id, value: recheck.value, unit: recheck.unit, n: recheck.n, eligible: recheck.eligible,
        caseKeys: recheck.caseKeys, definition: recheck.definition, evidenceKind: 'metric_contributors',
        text: 'Stage cases record technical rechecks or repeat the configured technical check.',
        proposal: 'Inspect the linked cases for the activities and conditions preceding each recheck.',
      });
    }
  }

  for (const metricType of ['inter_event', 'matched_gap'] as const) {
    const gap = performance.gaps.filter(gap => gap.metricType === metricType && gap.to !== undefined && gap.n > 0 &&
      (!festivalStage || (!performanceMarkers.has(gap.from) && !performanceMarkers.has(gap.to))))
      .sort((a, b) => b.meanMin - a.meanMin || b.n - a.n)[0];
    if (!gap || gap.to === undefined) continue;
    const label = metricType === 'matched_gap' ? 'matched wait gap' : 'inter-event gap';
    record('slow_transition', {
      metricId: metricType, value: gap.meanMin, unit: 'min', n: gap.n, caseKeys: gap.caseKeys,
      edge: { from: gap.from, to: gap.to },
      definition: metricType === 'matched_gap'
        ? 'Mean nonnegative gap from completion to the next adjacent discovered event’s matched start, for this transition.'
        : 'Mean time between consecutive discovery events for this transition.',
      ...(gap.n < 3 ? { support: 'low' } : {}),
      text: `${gap.from} → ${gap.to} has the largest mean ${label} among ${festivalStage ? 'the selected preparation transitions' : 'the selected transitions'}.`,
      proposal: 'Review the contributing timestamps and case context to investigate what the interval includes.',
    });
  }

  const genericRepeat = byId.get('rework_case_rate') ?? repeatedActivityMetric(traces);
  if (genericRepeat.value !== null && genericRepeat.caseKeys.length) {
    record('rework', {
      metricId: genericRepeat.id, value: genericRepeat.value, unit: genericRepeat.unit, n: genericRepeat.n,
      eligible: genericRepeat.eligible, caseKeys: genericRepeat.caseKeys, definition: genericRepeat.definition,
      text: 'Cases record the same activity more than once.',
      proposal: 'Inspect repeated activity evidence and determine whether the repeats are expected.',
    });
  }

  if (rework && !festivalStage) {
    const explicit = new Set(rework.explicitActivities);
    const repeated = new Set(rework.repeatedActivities);
    const metric = caseMetric(
      'configured_rework_case_rate', '%', 'Share of discovered cases with a configured rework activity or a repeated configured check.',
      'No cases have a discovery sequence.', traces, 'rate',
      trace => trace.sequence.length ? Number(hasRework(trace, explicit, repeated)) : undefined,
    );
    if (metric.value !== null && metric.caseKeys.length) {
      record('rework', {
        metricId: metric.id, value: metric.value, unit: metric.unit, n: metric.n, eligible: metric.eligible,
        caseKeys: metric.caseKeys, definition: metric.definition,
        text: 'Cases record a configured rework activity or repeat a configured check.',
        proposal: 'Review the linked activities and the configured rework definition.',
      });
    }
  }

  const useInstances = resources.knownInstances > 0;
  const ranked = resources.resources.map(resource => ({
    resource, count: useInstances ? resource.instances : resource.rawEvents,
  })).sort((a, b) => b.count - a.count);
  const top = ranked[0];
  if (top?.count > 0) {
    const label = useInstances ? 'discovered instances' : 'raw events';
    const role = top.resource.roles.length ? ` (${top.resource.roles.join(', ')})` : '';
    const known = useInstances ? resources.knownInstances : resources.knownRawEvents;
    const total = useInstances ? resources.totalInstances : resources.totalRawEvents;
    const caseKeys = useInstances ? traces.filter(trace => {
      const resourceKey = resourceKeyForTrace(trace);
      return trace.sequence.some(event => resourceKey(event) === top.resource.resource);
    }).map(trace => trace.caseKey) : top.resource.caseKeys;
    record('workload', {
      metricId: useInstances ? 'resource_instance_count' : 'resource_raw_event_count',
      value: top.count, unit: useInstances ? 'instances' : 'events', n: known, eligible: total,
      caseKeys,
      definition: `Highest count of ${label} assigned to a known resource in the selected cases.`,
      text: `${top.resource.resource}${role} has the most ${label} among known resources. Resource coverage is ${known} of ${total}.`,
      proposal: 'Review activity mix, role requirements and shift capacity before changing assignments.',
    });
  }

  const audienceEvidence = audienceQueueEvidence(metrics);
  if (audienceEvidence) record('audience_queue', audienceEvidence);

  const evaluations = evaluateTargets(metrics, targets);
  for (const [index, target] of targets.entries()) {
    if (evaluations[index].status !== 'breached') continue;
    const metric = byId.get(target.metricId);
    if (!metric || metric.value === null) continue;
    record(`target_${target.direction}`, {
      metricId: metric.id, value: metric.value, unit: metric.unit, n: metric.n, eligible: metric.eligible,
      definition: metric.definition,
      ...targetEvidence(metric, target.direction),
      target: { direction: target.direction, value: target.value, unit: target.unit },
      text: target.direction === 'max' ? 'The measurement exceeds the configured maximum.' : 'The measurement falls below the configured minimum.',
      proposal: 'Review the linked evidence and coverage for this aggregate target.',
    });
  }

  return findings;
}
