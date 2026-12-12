/**
 * Performance-level Stage × Equipment readiness (V04_CONTRACT, getFestivalPerformanceReadiness).
 * One row per stage case; equipment state and stage punctuality are shown side
 * by side as a cross-tab. No causal link is implied.
 */
import { useMemo, useState } from 'react';
import type { Trace } from '../../contracts';
import type { FestivalEquipmentState } from '../../v04-contracts';
import { callEngine, hasCapability, V04_PENDING_MESSAGE } from '../../adapters/engineAdapter';
import { useAnalysis } from '../../state/analysis';
import { useStore } from '../../state/store';
import { caseLabel, plural } from '../../lib/format';
import { Card, EngineGate, Notice, Segmented, Table, Td, Th } from '../../components/ui';

const EQ_LABEL: Record<FestivalEquipmentState, string> = {
  all_on_time: 'All equipment on time',
  late: 'Some equipment late',
  unknown: 'Equipment timing unknown',
  no_linked_requests: 'No linked equipment requests',
};
const STAGE_COLS = ['on_time', 'late', 'unknown'] as const;

export function ReadinessCrossTab({ allStage, allEquipment }: { allStage: Trace[]; allEquipment: Trace[] }) {
  const { api, selectedTraces, scope } = useAnalysis();
  const { state, dispatch } = useStore();
  const [drill, setDrill] = useState<{ keys: string[]; title: string } | null>(null);
  const deadline = state.view.readinessDeadline ?? null;
  const onStage = scope?.processKey === 'stage';
  // The selected stage cases when the stage process is in scope; otherwise every stage case.
  const selected = onStage ? selectedTraces : allStage;
  const available = hasCapability(api, 'getFestivalPerformanceReadiness');
  const result = useMemo(
    () => (available && deadline ? callEngine(api, 'getFestivalPerformanceReadiness', selected, { allStageTraces: allStage, allEquipmentTraces: allEquipment, equipmentDeadline: deadline }) : null),
    [api, available, deadline, selected, allStage, allEquipment],
  );
  return (
    <Card
      title="Performance readiness: equipment × stage start"
      subtitle={`${onStage ? 'Stage cases selected in the top bar' : `All ${plural(allStage.length, 'stage case')} (select the stage process to filter)`} · each performance once. Side by side only; no cause is implied.`}
    >
      {!available ? (
        <Notice tone="info">{V04_PENDING_MESSAGE} Needed: getFestivalPerformanceReadiness.</Notice>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="font-medium text-slate-700">Equipment counts as on time when ready by</span>
            <Segmented<'required_ready_at' | 'linked_stage_setup_start'>
              size="sm"
              value={deadline as 'required_ready_at'}
              onChange={(v) => {
                setDrill(null);
                dispatch({ type: 'SET_VIEW', view: { readinessDeadline: v } });
              }}
              ariaLabel="Equipment deadline"
              options={[
                { id: 'required_ready_at', label: 'its required_ready_at' },
                { id: 'linked_stage_setup_start', label: 'the linked Stage Setup start' },
              ]}
            />
          </div>
          {!deadline && <p className="text-[12.5px] text-slate-500">Choose the equipment deadline to compute the table.</p>}
          {result && (
            <EngineGate result={result}>
              {(r) => {
                const cell = (eq: FestivalEquipmentState, st: (typeof STAGE_COLS)[number]) => r.crossTab.find((c) => c.equipmentState === eq && c.stageState === st);
                const eqRows = (Object.keys(EQ_LABEL) as FestivalEquipmentState[]).filter((eq) => r.crossTab.some((c) => c.equipmentState === eq));
                const identity = r.performances.filter((p) => p.identityStatus !== 'unique').length;
                return (
                  <>
                    <Table>
                      <thead>
                        <tr>
                          <Th>Equipment</Th>
                          <Th align="right">Stage on time</Th>
                          <Th align="right">Stage late</Th>
                          <Th align="right">Stage timing unknown</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {eqRows.map((eq) => (
                          <tr key={eq}>
                            <Td className="font-medium">{EQ_LABEL[eq]}</Td>
                            {STAGE_COLS.map((st) => {
                              const c = cell(eq, st);
                              return (
                                <Td key={st} align="right" className="tabular">
                                  {c && c.count > 0 ? (
                                    <button type="button" className="font-medium text-brand-600 hover:underline" onClick={() => setDrill({ keys: c.stageCaseKeys, title: `${EQ_LABEL[eq]} · stage ${st.replace('_', ' ')}` })}>{c.count}</button>
                                  ) : '0'}
                                </Td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                    <p className="text-[11.5px] text-slate-500">
                      {plural(r.performances.length, 'performance')} · {plural(r.linkedRequestCount, 'linked equipment request')}
                      {r.unresolvedLinks.length ? ` · ${plural(r.unresolvedLinks.length, 'request')} not resolved to one performance (reported separately, never counted twice)` : ''}
                      {identity ? ` · ${plural(identity, 'stage case')} with a missing or ambiguous performance ID` : ''}
                    </p>
                    {drill && (
                      <div className="rounded-lg border border-slate-200 px-3 py-2">
                        <div className="mb-1 text-[12.5px] font-medium text-slate-700">{drill.title} · {plural(drill.keys.length, 'stage case')}</div>
                        <div className="flex flex-wrap gap-1">
                          {drill.keys.map((k) => (
                            <button key={k} type="button" onClick={() => dispatch({ type: 'SET_VIEW', view: { selectedCaseKey: k } })} title={k} className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[11px] text-brand-700 hover:bg-brand-50">{caseLabel(k)}</button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              }}
            </EngineGate>
          )}
        </div>
      )}
    </Card>
  );
}
