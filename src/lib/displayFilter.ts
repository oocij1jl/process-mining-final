/**
 * Activity display filter (V04_CONTRACT §5.2, Claude-owned SelectActivityDisplay).
 * Rendering only: it never changes selected cases, statistics, rankings, KPIs,
 * scope fingerprints or exported analysis values, and it never draws a new edge
 * across a hidden activity.
 */
import type { DFG } from '../contracts';
import type { ActivityDisplayFilter, ActivityDisplaySelection, SelectActivityDisplay } from '../v04-contracts';

function positiveInt(v: number, name: string): number {
  if (!Number.isSafeInteger(v) || v < 1) throw new RangeError(`${name} must be a positive integer.`);
  return v;
}

export const selectActivityDisplay: SelectActivityDisplay = (dfg: DFG, filter: ActivityDisplayFilter): ActivityDisplaySelection => {
  const minA = positiveInt(filter.minActivityCount, 'minActivityCount');
  const minE = positiveInt(filter.minEdgeCount, 'minEdgeCount');
  const visibleActivities = dfg.nodes.filter((n) => n.count >= minA).map((n) => n.activity);
  const shown = new Set(visibleActivities);
  const visibleEdges = dfg.edges
    .filter((e) => e.count >= minE && shown.has(e.from) && shown.has(e.to))
    .map((e) => ({ from: e.from, to: e.to }));
  return {
    visibleActivities,
    visibleEdges,
    hiddenActivityCount: dfg.nodes.length - visibleActivities.length,
    hiddenEdgeCount: dfg.edges.length - visibleEdges.length,
  };
};

/** Start/End connectors of visible activities, counted separately from process transitions. */
export function visibleTerminals(dfg: DFG, visibleActivities: readonly string[], minEdgeCount: number) {
  const shown = new Set(visibleActivities);
  const starts = Object.entries(dfg.starts).filter(([a, c]) => shown.has(a) && c >= minEdgeCount);
  const ends = Object.entries(dfg.ends).filter(([a, c]) => shown.has(a) && c >= minEdgeCount);
  return { starts, ends, total: Object.keys(dfg.starts).length + Object.keys(dfg.ends).length };
}
