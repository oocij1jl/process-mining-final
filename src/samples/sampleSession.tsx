/**
 * Bundled samples (Festival and order processing) are public, synthetic files,
 * so after a page refresh they can be re-loaded automatically. Only the name of
 * the sample and the chosen process are remembered: never rows, never a user's
 * own upload (those stay in memory only and are not restored).
 */
import { useEffect, useRef, useState } from 'react';
import { parseManifest, type FestivalManifest } from '../festival/adapter';
import { useStore } from '../state/store';
import { datasetFromDraft, draftFromText, draftProblems, type Draft } from '../pages/overview/DataImport';
import { ORDER_SAMPLE_CSV, ORDER_SAMPLE_MAPPING, ORDER_SAMPLE_NAME } from './orderProcessing';

const KEY = 'processpilot.lastSample.v1';

interface LastSample {
  kind: 'festival' | 'order';
  processKey: string | null;
}

export function orderSampleDraft(): Draft {
  return draftFromText(ORDER_SAMPLE_CSV, 'order-processing-sample.csv', 'bundled_sample', {
    mapping: { ...ORDER_SAMPLE_MAPPING },
    metadata: {
      name: ORDER_SAMPLE_NAME,
      sourceType: 'synthetic',
      timezone: 'UTC',
      assumptions: ['Hand-authored illustrative orders; not observed company data.'],
    },
  });
}

export async function fetchFestivalDraft(m: FestivalManifest): Promise<Draft> {
  const res = await fetch(`${import.meta.env.BASE_URL}datasets/${m.csv}`);
  if (!res.ok) throw new Error(`Could not fetch datasets/${m.csv} (${res.status}).`);
  const text = await res.text();
  return draftFromText(text, m.name ?? m.csv, 'festival_sample', {
    requireProcessType: true,
    festival: true,
    manifest: m,
    ...(m.missing_resource_values ? { missingResources: m.missing_resource_values.map((v) => (v === '' ? '(blank)' : v)).join(', ') } : {}),
    metadata: {
      name: m.name ?? m.csv,
      sourceType: m.source_type ?? 'synthetic',
      timezone: m.timezone,
      sourceReferences: m.source_references,
      assumptions: m.assumptions,
      baselineGateCount: m.baseline_gate_count,
      serviceActivity: m.service_activity,
    },
  });
}

async function fetchManifest(): Promise<FestivalManifest | null> {
  const res = await fetch(`${import.meta.env.BASE_URL}datasets/dataset_manifest.json`, { cache: 'no-cache' });
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
  return parseManifest(await res.json()).manifest ?? null;
}

function readLast(): LastSample | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as LastSample | null;
    return v && (v.kind === 'festival' || v.kind === 'order') ? v : null;
  } catch {
    return null;
  }
}

/**
 * Mounted once in the app shell. On start it re-loads the last bundled sample;
 * afterwards it keeps the remembered sample in step with what is loaded.
 */
export function SampleSession() {
  const { state, dispatch } = useStore();
  const [settled, setSettled] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const last = readLast();
    if (state.dataset || !last) {
      setSettled(true);
      return;
    }
    (async () => {
      try {
        let draft: Draft | null = null;
        if (last.kind === 'order') draft = orderSampleDraft();
        else {
          const m = await fetchManifest();
          if (m) draft = await fetchFestivalDraft(m);
        }
        if (draft && !draftProblems(draft).blocked) {
          dispatch({ type: 'LOAD_DATASET', dataset: datasetFromDraft(draft) });
          if (last.processKey) dispatch({ type: 'SET_VIEW', view: { processKey: last.processKey } });
        }
      } catch {
        /* restore is best effort; the Overview page still offers the sample */
      } finally {
        setSettled(true);
      }
    })();
  }, [state.dataset, dispatch]);

  const d = state.dataset;
  const processKey = state.view.processKey ?? null;
  useEffect(() => {
    if (!settled) return;
    try {
      if (d?.sourceKind === 'festival_sample') localStorage.setItem(KEY, JSON.stringify({ kind: 'festival', processKey } satisfies LastSample));
      else if (d?.sourceKind === 'bundled_sample') localStorage.setItem(KEY, JSON.stringify({ kind: 'order', processKey } satisfies LastSample));
      else localStorage.removeItem(KEY);
    } catch {
      /* storage unavailable */
    }
  }, [settled, d, processKey]);

  return null;
}
