/**
 * Design → Model → Evaluation → Plan → Monitor trail for one design
 * (V04_CONTRACT §11). Stale reasons are derived on display from stored
 * identities; stale evaluations stay visible as history.
 */
import { useEffect, useState } from 'react';
import type { DesignEvaluationSnapshot, EvaluationStaleReason } from '../v04-contracts';
import type { DesignRecord, PageId } from '../state/types';
import { useAnalysis } from '../state/analysis';
import { useStore, useWorkspace } from '../state/store';
import { bpmnIdentity, useDesignIdentity } from '../state/evaluations';
import { evaluationStaleReasons, parameterFingerprint, STALE_TEXT } from '../lib/evaluation';
import { ENGINE_VERSION } from '../lib/version';
import { fmtInstant, fmtMinutes } from '../lib/format';
import { Badge, Card } from './ui';

function summary(s: DesignEvaluationSnapshot): string {
  if (s.result.kind === 'proposal_only') return `Proposal only: ${s.result.reason}`;
  if (s.result.kind === 'festival_gate') {
    const c = s.result.result.comparison;
    const day = s.result.result.day ? ` · ${s.result.result.day.date} (${s.result.result.day.timeZone})` : ' · all selected cases';
    return c ? `Gates ${c.baseline.serverCount} → ${c.candidate.serverCount}: mean wait ${fmtMinutes(c.baseline.meanWaitMin)} → ${fmtMinutes(c.candidate.meanWaitMin)} (modeled)${day}` : `No model inputs${day}`;
  }
  const c = s.result.result;
  return `Servers ${c.baseline.serverCount} → ${c.candidate.serverCount}, service × ${c.candidateServiceMultiplier}: mean wait ${fmtMinutes(c.baseline.meanWaitMin)} → ${fmtMinutes(c.candidate.meanWaitMin)} (modeled)`;
}

export function LifecycleTrail({ design, navigate }: { design: DesignRecord; navigate: (p: PageId) => void }) {
  const ws = useWorkspace();
  const { dispatch } = useStore();
  const { scope, provider } = useAnalysis();
  const current = useDesignIdentity(design);
  const evaluations = (ws?.evaluationSnapshots ?? []).filter((e) => e.binding.design.designId === design.id);
  const [params, setParams] = useState<Record<string, string>>({});
  const target = design.targetMetricId ? ws?.targets.find((t) => t.metricId === design.targetMetricId) ?? null : null;
  useEffect(() => {
    let cancelled = false;
    void Promise.all(evaluations.map(async (e) => [e.id, await parameterFingerprint({ ...e.binding, target })] as const)).then((xs) => !cancelled && setParams(Object.fromEntries(xs)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evaluations.length, target?.value, target?.direction, target?.metricId]);
  if (!ws) return null;
  const rev = design.toBeBpmnRef ? (ws.bpmnRevisions ?? []).find((r) => r.docName === design.toBeBpmnRef) : undefined;
  const plans = ws.plans.filter((p) => p.designId === design.id);
  const reasonsOf = (e: DesignEvaluationSnapshot): EvaluationStaleReason[] =>
    current
      ? evaluationStaleReasons(e, { scope, provider, design: current, bpmn: bpmnIdentity(design, ws), parameterFingerprint: params[e.id] ?? null, inputFingerprint: null, engineVersion: ENGINE_VERSION })
      : [];
  const link = (p: PageId, label: string) => (
    <button type="button" className="font-medium text-brand-600 hover:underline" onClick={() => { dispatch({ type: 'SET_ACTIVE_DESIGN', id: design.id }); navigate(p); }}>{label}</button>
  );
  return (
    <Card title="Design trail" subtitle="Design → To-be model → evaluation → rollout plan → monitoring. Older or changed evaluations stay as history and cannot start a new plan.">
      <ol className="space-y-2 text-[12.5px]">
        <li className="flex flex-wrap items-center gap-2">
          <Badge tone="violet">Design</Badge>
          <span><b>{design.title}</b> · revision r{design.revision ?? 0}{current ? <span className="font-mono text-[10.5px] text-slate-400"> · {current.contentHash.slice(0, 10)}</span> : null}</span>
          {link('design', 'Open')}
        </li>
        <li className="flex flex-wrap items-center gap-2">
          <Badge tone="blue">To-be model</Badge>
          {rev ? (
            <span>
              r{rev.revision} {rev.draftAcceptance ? `· accepted draft (${rev.draftAcceptance.acceptedOperationIds.length} changes, design r${rev.draftAcceptance.design.revision})` : '· drawn or imported'}
              {rev.xmlHash ? <span className="font-mono text-[10.5px] text-slate-400"> · {rev.xmlHash.slice(0, 10)}</span> : <span className="text-slate-500"> · no content hash (older revision)</span>}
              {rev.draftAcceptance && rev.draftAcceptance.design.contentHash !== current?.contentHash && <Badge tone="amber" className="ml-1">design changed since</Badge>}
            </span>
          ) : <span className="text-slate-500">none linked</span>}
          {link('model', rev ? 'Open' : 'Create')}
          <span className="text-[11px] text-slate-500">A model revision documents the change; it is not executed.</span>
        </li>
        <li>
          <div className="flex flex-wrap items-center gap-2"><Badge tone="amber">Evaluation</Badge>{!evaluations.length && <span className="text-slate-500">none yet</span>}{link('refine', 'Open Refine')}</div>
          {evaluations.length > 0 && (
            <ul className="ml-2 mt-1 space-y-1 border-l border-slate-200 pl-3">
              {[...evaluations].reverse().map((e) => {
                const reasons = reasonsOf(e);
                return (
                  <li key={e.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={reasons.length ? 'neutral' : 'green'}>{reasons.length ? 'history' : 'current'}</Badge>
                      <span>binding r{e.binding.revision} · {e.binding.model.kind.replace('_', ' ')} · {fmtInstant(e.createdAt)}</span>
                    </div>
                    <div className="text-slate-600">{summary(e)}</div>
                    {reasons.length > 0 && <div className="text-[11.5px] text-amber-700">{reasons.map((r) => STALE_TEXT[r]).join(' ')}</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </li>
        <li className="flex flex-wrap items-center gap-2">
          <Badge tone="green">Plan</Badge>
          {plans.length ? <span>{plans.map((p) => `rev ${p.revision} (${p.state}, ${p.tasks.filter((t) => t.status === 'done').length}/${p.tasks.length} done)`).join(' · ')}</span> : <span className="text-slate-500">none</span>}
          {link('implementation', 'Open')}
        </li>
        <li className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">Monitor</Badge>
          <span>{target ? `Target ${target.metricId} ${target.direction === 'max' ? '≤' : '≥'} ${target.value} ${target.unit} on the observed metric definition` : 'No target set for this design’s metric'}</span>
          {link('monitor', 'Open')}
        </li>
      </ol>
    </Card>
  );
}
