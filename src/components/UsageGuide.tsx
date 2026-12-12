/**
 * Six-step usage guide (Analysis → Design → Model → Implementation → Monitor → Refine).
 * Static help text; each step links to its page.
 */
import type { PageId } from '../state/types';
import { Icon } from './icons';

const STEPS: { page: PageId; n: number; title: string; what: string; keep: string }[] = [
  { page: 'analysis', n: 1, title: 'Analysis — see how work actually flows', what: 'Read the process map by frequency, performance (mean, median, P95 or max), rework, hand-overs and replay. Narrow the cases in the top bar (dates, case attributes, variants, case IDs); hide rare steps with the display slider.', keep: 'The display slider only hides steps; the case filter changes every result and is part of the scope.' },
  { page: 'design', n: 2, title: 'Design — turn a finding into a change', what: 'Pick a finding, choose one lever (simplify, automate, reallocate, standardize, eliminate, parallelize, reorder), name the affected steps and a measurable target.', keep: 'Each saved edit makes a new design revision; results computed for an older revision stay as history.' },
  { page: 'model', n: 3, title: 'Model — compare plan and reality, draft the To-be', what: 'Check the As-is BPMN against the log (Plan vs reality), then “Draft from design”: choose model changes, let the planner check them, preview with validation and accept a new To-be revision.', keep: 'The As-is model is never edited; a draft is a separate copy, and a model revision is documentation, not execution.' },
  { page: 'implementation', n: 4, title: 'Implementation — decide and plan the rollout', what: 'Score automation candidates with your own cost inputs, then turn a design or scenario into a rollout plan with owners, dates and status.', keep: 'Wait reduction is not labour or cash saving unless you enter those costs.' },
  { page: 'monitor', n: 5, title: 'Monitor — check targets on observed data', what: 'Set targets on observed KPIs, drill into problem or contributing cases, and follow trends, throughput and drift.', keep: 'A finished plan task is not evidence that a KPI changed.' },
  { page: 'refine', n: 6, title: 'Refine — model what-if scenarios', what: 'Compare a baseline and a candidate on the same arrivals (gates, servers, assumed service factor), per scenario day when the data has a timezone, and send a current result to a plan.', keep: 'The scenario day is separate from the top-bar filter. Modeled values are not measured savings.' },
];

export function UsageGuide({ navigate, open = false }: { navigate: (p: PageId) => void; open?: boolean }) {
  return (
    <details className="group rounded-xl border border-slate-200 bg-white px-4 py-3" open={open}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-[14px] font-semibold text-slate-800">
        <Icon name="help" className="h-4 w-4 text-brand-600" />
        How to use ProcessPilot in six steps
        <Icon name="chevronDown" className="ml-auto h-4 w-4 text-slate-400 transition group-open:rotate-180" />
      </summary>
      <ol className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {STEPS.map((s) => (
          <li key={s.n} className="rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2">
            <button type="button" className="text-left text-[13px] font-semibold text-brand-700 hover:underline" onClick={() => navigate(s.page)}>
              {s.n}. {s.title}
            </button>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-600">{s.what}</p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">{s.keep}</p>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[11.5px] text-slate-500">Evidence Export downloads every result with its scope, definitions and status. Uploaded logs and models stay in this browser tab unless you export them.</p>
    </details>
  );
}
