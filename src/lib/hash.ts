/**
 * Content identities for v0.4 records (V04_CONTRACT §10–11): lowercase SHA-256
 * of exact UTF-8 bytes (BPMN XML) or of canonical JSON (design content,
 * parameters). Distinct from the 32-bit screen fingerprint in lib/files.
 */
import type { DesignRecord } from '../state/types';

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** JSON with object keys sorted recursively (arrays keep their order). */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) out[k] = sortKeys(x);
    }
    return out;
  }
  return v;
}

const setOf = (xs: readonly string[] | undefined) => [...new Set(xs ?? [])].sort();

/**
 * Design content that defines a design revision. IDs, timestamps and UI selection state are
 * excluded; activity/resource sets are sorted and de-duplicated; user text is kept verbatim.
 */
export function designContent(d: DesignRecord) {
  return {
    title: d.title,
    problem: d.problem ?? null,
    lever: d.lever ?? null,
    affectedActivities: setOf(d.affectedActivities),
    affectedResources: setOf(d.affectedResources),
    targetMetricId: d.targetMetricId,
    changeNote: d.changeNote,
    rationale: d.rationale ?? null,
    assumptions: d.assumptions ?? null,
    evaluation: d.evaluation ?? null,
    status: d.status,
  };
}

export function designCanonical(d: DesignRecord): string {
  return canonicalJson(designContent(d));
}

export function designContentHash(d: DesignRecord): Promise<string> {
  return sha256Hex(designCanonical(d));
}

/** Legacy records without a revision read as revision 0. */
export function designRevision(d: DesignRecord): number {
  return d.revision ?? 0;
}
