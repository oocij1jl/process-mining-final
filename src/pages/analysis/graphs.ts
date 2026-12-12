/**
 * Graph specs built from engine DTOs (presentation only). Counts, means and
 * case keys are the engine's values; the minimum edge count is a DISPLAY
 * filter that never changes analysis, findings or exports (V03_CONTRACT §2).
 */
import type { DFG, Edge, GapSummary, ResourceAnalysis } from '../../contracts';
import type { GraphEdgeSpec, GraphNodeSpec } from '../../components/graph/FlowGraph';
import { fmtMinutes, plural, resourceLabel } from '../../lib/format';
import { selectActivityDisplay, visibleTerminals } from '../../lib/displayFilter';

export const START = '__start__';
export const END = '__end__';
export const nodeId = (activity: string) => `a:${activity}`;
export const edgeId = (from: string, to: string) => `e:${JSON.stringify([from, to])}`;
export const startEdgeId = (a: string) => `s:${a}`;
export const endEdgeId = (a: string) => `t:${a}`;
export const rNode = (r: string) => `r:${r}`;
export const hEdge = (from: string, to: string) => `h:${JSON.stringify([from, to])}`;

export function parseEdgeId(id: string): [string, string] | null {
  if (!id.startsWith('e:') && !id.startsWith('h:')) return null;
  try {
    const v = JSON.parse(id.slice(2)) as unknown;
    return Array.isArray(v) && v.length === 2 ? [String(v[0]), String(v[1])] : null;
  } catch {
    return null;
  }
}

export interface Highlight {
  nodes: Set<string>;
  edges: Set<string>;
}

export interface DisplayStats {
  shownEdges: number;
  totalEdges: number;
  shownTerminal: number;
  totalTerminal: number;
  hiddenNodes?: number;
  /** Activities hidden by the activity-frequency display filter. */
  hiddenActivities?: number;
  totalActivities?: number;
}

export interface DfgGraphOptions {
  /** Minimum transition count (also applied to Start/End connectors). */
  minCount: number;
  /** Minimum activity occurrence count (display only). Default 1. */
  minActivityCount?: number;
  edgeLabel?: (e: Edge) => string | undefined;
  edgeColor?: (e: Edge) => string | undefined;
  edgeNoData?: (e: Edge) => boolean;
  nodeText?: (n: DFG['nodes'][number]) => Pick<GraphNodeSpec, 'primary' | 'secondary' | 'accent' | 'badge' | 'badgeTone' | 'tokens'>;
  highlight?: Highlight | null;
}

export function dfgGraph(dfg: DFG, o: DfgGraphOptions): { nodes: GraphNodeSpec[]; edges: GraphEdgeSpec[]; stats: DisplayStats } {
  const hl = o.highlight && (o.highlight.nodes.size || o.highlight.edges.size) ? o.highlight : null;
  const sel = selectActivityDisplay(dfg, { minActivityCount: o.minActivityCount ?? 1, minEdgeCount: o.minCount });
  const shownActs = new Set(sel.visibleActivities);
  const nodes: GraphNodeSpec[] = [
    { id: START, label: 'Start', kind: 'start', dim: !!hl && !hl.nodes.has(START) },
    ...dfg.nodes.filter((n) => shownActs.has(n.activity)).map((n) => ({
      id: nodeId(n.activity),
      label: n.activity,
      kind: 'activity' as const,
      primary: n.count.toLocaleString('en-US'),
      secondary: plural(n.caseKeys.length, 'case'),
      ...(o.nodeText ? o.nodeText(n) : {}),
      dim: !!hl && !hl.nodes.has(nodeId(n.activity)),
      highlight: !!hl && hl.nodes.has(nodeId(n.activity)),
    })),
    { id: END, label: 'End', kind: 'end', dim: !!hl && !hl.nodes.has(END) },
  ];
  const term = visibleTerminals(dfg, sel.visibleActivities, o.minCount);
  const visibleKeys = new Set(sel.visibleEdges.map((e) => `${e.from}\u0000${e.to}`));
  const visible = dfg.edges.filter((e) => visibleKeys.has(`${e.from}\u0000${e.to}`));
  const flag = (id: string) => ({ dim: !!hl && !hl.edges.has(id), highlight: !!hl && hl.edges.has(id) });
  const edges: GraphEdgeSpec[] = [
    ...term.starts.map(([a, c]) => ({ id: startEdgeId(a), source: START, target: nodeId(a), count: c, terminal: true, ...flag(startEdgeId(a)) })),
    ...visible.map((e) => {
      const id = edgeId(e.from, e.to);
      return {
        id,
        source: nodeId(e.from),
        target: nodeId(e.to),
        count: e.count,
        label: o.edgeLabel?.(e),
        color: o.edgeColor?.(e),
        noData: o.edgeNoData?.(e),
        ...flag(id),
      };
    }),
    ...term.ends.map(([a, c]) => ({ id: endEdgeId(a), source: nodeId(a), target: END, count: c, terminal: true, ...flag(endEdgeId(a)) })),
  ];
  return {
    nodes,
    edges,
    stats: {
      shownEdges: visible.length,
      totalEdges: dfg.edges.length,
      shownTerminal: term.starts.length + term.ends.length,
      totalTerminal: term.total,
      hiddenActivities: sel.hiddenActivityCount,
      totalActivities: dfg.nodes.length,
    },
  };
}

/** Highlight for one ordered activity sequence (a variant or a case path). */
export function pathHighlight(activities: readonly string[]): Highlight {
  const nodes = new Set<string>();
  const edges = new Set<string>();
  if (!activities.length) return { nodes, edges };
  nodes.add(START);
  nodes.add(END);
  edges.add(startEdgeId(activities[0]!));
  edges.add(endEdgeId(activities[activities.length - 1]!));
  activities.forEach((a, i) => {
    nodes.add(nodeId(a));
    if (i > 0) edges.add(edgeId(activities[i - 1]!, a));
  });
  return { nodes, edges };
}

export function edgesHighlight(pairs: readonly { from: string; to: string }[], extraNodes: readonly string[] = []): Highlight {
  const nodes = new Set<string>(extraNodes.map(nodeId));
  const edges = new Set<string>();
  for (const p of pairs) {
    nodes.add(nodeId(p.from));
    nodes.add(nodeId(p.to));
    edges.add(edgeId(p.from, p.to));
  }
  return { nodes, edges };
}

/** Sequential warm scale for performance display (presentation of engine means). */
export function heatColor(t: number): string {
  const stops: [number, [number, number, number]][] = [
    [0, [148, 163, 184]],
    [0.5, [245, 158, 11]],
    [1, [220, 38, 38]],
  ];
  const x = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i++) {
    const [t1, c1] = stops[i]!;
    const [t0, c0] = stops[i - 1]!;
    if (x <= t1) {
      const k = (x - t0) / (t1 - t0 || 1);
      const c = c0.map((v, j) => Math.round(v + (c1[j]! - v) * k));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return 'rgb(220,38,38)';
}

export type GapType = 'inter_event' | 'matched_gap';

export function gapFor(gaps: readonly GapSummary[] | null, type: GapSummary['metricType'], from: string, to?: string): GapSummary | undefined {
  return gaps?.find((g) => g.metricType === type && g.from === from && (to === undefined ? g.to === undefined : g.to === to));
}

export function serviceFor(gaps: readonly GapSummary[] | null, activity: string): GapSummary | undefined {
  return gaps?.find((g) => g.metricType === 'service' && g.from === activity);
}

export const fmtGap = (g: GapSummary | undefined) => (g ? fmtMinutes(g.meanMin) : '—');

/**
 * Hand-over network spec. `focus` and `minCount` are DISPLAY filters only:
 * counts are the engine's values for the whole analysis scope.
 */
/** Stable display colours for resource roles (presentation only). */
const ROLE_PALETTE = ['#0ea5e9', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444', '#6366f1', '#ec4899', '#14b8a6', '#84cc16', '#f97316', '#64748b', '#a855f7'];
export function roleColors(ra: ResourceAnalysis): Map<string, string> {
  const roles = [...new Set(ra.resources.flatMap((r) => r.roles))].sort();
  return new Map(roles.map((r, i) => [r, ROLE_PALETTE[i % ROLE_PALETTE.length]!]));
}
const ROLE_ACRONYMS = new Set(['foh', 'qa', 'it', 'id', 'av', 'led', 'pa', 'hr', 'vip']);
export function roleLabel(role: string): string {
  const words = role.replace(/[_-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return role;
  return words
    .map((w, i) => (ROLE_ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : i === 0 ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function handoffGraph(ra: ResourceAnalysis, focus: ReadonlySet<string>, minCount: number, highlight?: Highlight | null) {
  const colors = roleColors(ra);
  const connected = new Set(ra.handoffs.flatMap((h) => [h.from, h.to]));
  const byFocus = focus.size ? ra.handoffs.filter((h) => focus.has(h.from) || focus.has(h.to)) : ra.handoffs;
  const edgesShown = byFocus.filter((h) => h.count >= minCount);
  // With a focus or an active display threshold, only resources that still have a visible arrow are drawn.
  const visible = focus.size || minCount > 1 ? new Set([...focus, ...edgesShown.flatMap((h) => [h.from, h.to])]) : null;
  const hl = highlight && (highlight.nodes.size || highlight.edges.size) ? highlight : null;
  const nodes: GraphNodeSpec[] = ra.resources
    .filter((r) => !visible || visible.has(r.resource))
    .map((r) => ({
      id: rNode(r.resource),
      label: resourceLabel(r.resource),
      kind: 'resource',
      primary: `${r.instances} steps`,
      secondary: `${plural(r.distinctCases, 'case')}${r.roles.length ? ` · ${r.roles.map(roleLabel).join(', ')}` : ''}`,
      accent: r.roles.length === 1 ? colors.get(r.roles[0]!) : undefined,
      isolated: !connected.has(r.resource),
      dim: !!hl && !hl.nodes.has(rNode(r.resource)),
      highlight: !!hl && hl.nodes.has(rNode(r.resource)),
    }));
  const edges: GraphEdgeSpec[] = edgesShown.map((h) => {
    const id = hEdge(h.from, h.to);
    return { id, source: rNode(h.from), target: rNode(h.to), count: h.count, dim: !!hl && !hl.edges.has(id), highlight: !!hl && hl.edges.has(id) };
  });
  const stats: DisplayStats = { shownEdges: edgesShown.length, totalEdges: ra.handoffs.length, shownTerminal: 0, totalTerminal: 0, hiddenNodes: ra.resources.length - nodes.length };
  return { nodes, edges, stats };
}

/** Display threshold that keeps roughly the `keep` most frequent hand-over pairs (presentation only). */
export function readableHandoffThreshold(ra: ResourceAnalysis, keep = 24): number {
  if (ra.handoffs.length <= keep + 6) return 1;
  const counts = ra.handoffs.map((h) => h.count).sort((a, b) => b - a);
  return Math.max(1, counts[keep - 1] ?? 1);
}

/* ------------------------------ Role hand-overs ------------------------------ */

export const gNode = (role: string) => `g:${role}`;
export const gEdge = (from: string, to: string) => `rh:${JSON.stringify([from, to])}`;

export function parseRoleEdgeId(id: string): [string, string] | null {
  if (!id.startsWith('rh:')) return null;
  try {
    const v = JSON.parse(id.slice(3)) as unknown;
    return Array.isArray(v) && v.length === 2 ? [String(v[0]), String(v[1])] : null;
  } catch {
    return null;
  }
}

/**
 * Role-level hand-over network straight from the engine's
 * ResourceAnalysis.roleHandoffs (counts and kinds are engine values).
 * `minCount` is a display filter only.
 */
export function roleHandoffGraph(ra: ResourceAnalysis, minCount: number, highlight?: Highlight | null) {
  const rh = ra.roleHandoffs;
  if (!rh) return null;
  const colors = roleColors(ra);
  const shown = rh.handoffs.filter((h) => h.count >= minCount);
  const hl = highlight && (highlight.nodes.size || highlight.edges.size) ? highlight : null;
  const members = (role: string) => ra.resources.filter((r) => r.roles.includes(role)).length;
  const outCount = (role: string) => rh.handoffs.filter((h) => h.from === role).reduce((s, h) => s + h.count, 0);
  const nodes: GraphNodeSpec[] = [...rh.roles].sort().map((role) => ({
    id: gNode(role),
    label: roleLabel(role),
    kind: 'resource',
    primary: plural(members(role), 'resource'),
    secondary: `${outCount(role).toLocaleString('en-US')} hand-overs out`,
    accent: colors.get(role),
    isolated: !shown.some((h) => h.from === role || h.to === role),
    dim: !!hl && !hl.nodes.has(gNode(role)),
    highlight: !!hl && hl.nodes.has(gNode(role)),
  }));
  const edges: GraphEdgeSpec[] = shown.map((h) => {
    const id = gEdge(h.from, h.to);
    return {
      id,
      source: gNode(h.from),
      target: gNode(h.to),
      count: h.count,
      label: h.kind === 'within_role' ? `${h.count.toLocaleString('en-US')} · within` : undefined,
      dim: !!hl && !hl.edges.has(id),
      highlight: !!hl && hl.edges.has(id),
    };
  });
  return { nodes, edges, stats: { shownEdges: shown.length, totalEdges: rh.handoffs.length, shownTerminal: 0, totalTerminal: 0, hiddenNodes: 0 } as DisplayStats };
}
