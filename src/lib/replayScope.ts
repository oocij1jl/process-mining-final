/**
 * Replay scope identity and time-input helpers (V04_CONTRACT §4). Pure UI helpers:
 * they never compute replay states; the engine does (buildReplayIndex,
 * getReplayFrame, advanceReplayCursor).
 */
import type { AnalysisScope } from '../contracts';
import type { AnalysisProvider, ReplayScopeIdentity } from '../v04-contracts';

/** JSON of the sorted unique completion labels; 'null' when no completion is defined. */
export function completionDefinitionKey(labels: readonly string[] | null | undefined): string {
  if (!labels || !labels.length) return 'null';
  return JSON.stringify([...new Set(labels)].sort());
}

export function replayScopeIdentity(
  scope: AnalysisScope,
  provider: AnalysisProvider,
  completionLabels: readonly string[] | null | undefined,
  indexRevision: number,
): ReplayScopeIdentity {
  if (!Number.isSafeInteger(indexRevision) || indexRevision < 1) throw new RangeError('indexRevision must be a positive safe integer.');
  return [scope.datasetId, provider, scope.processKey, scope.analysisFilterFingerprint, completionDefinitionKey(completionLabels), indexRevision];
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Local `datetime-local` value with seconds and milliseconds, so range edits keep full precision. */
export function toLocalInput(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** Parses a `datetime-local` value (minutes, seconds or milliseconds) as local time; null when invalid. */
export function fromLocalInput(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value);
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '0', frac = '0'] = m;
  const ms = Number(frac.padEnd(3, '0'));
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s), ms);
  const t = date.getTime();
  // Reject rolled-over dates (e.g. 31 June) instead of silently moving them.
  if (!Number.isSafeInteger(t) || date.getMonth() !== Number(mo) - 1 || date.getDate() !== Number(d)) return null;
  return t;
}
