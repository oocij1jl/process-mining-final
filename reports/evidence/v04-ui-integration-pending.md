# ProcessPilot v0.4 UI — interim status before the final engine merge

Status: **waiting for integration.** This is not the final report. `reports/evidence/v04-ui-final.md` will be written only after Codex's v0.4 engine runtime is merged and the full Production Preview acceptance test has run.

- Branch: `feat/v04-ui` (base 5c11133). Nothing is committed: commits, merges and pushes are left to the student.
- Contract read: `docs/V04_CONTRACT.md` and `src/v04-contracts.ts`. Neither file was modified, and no file under `src/engine/` was modified.
- The 6 new V04 APIs are absent from this engine build. When an API is absent, the adapter returns `not_implemented` and the UI shows "waiting for engine". No result is estimated in their place.

## Checks run (2026-12-12)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 18 files, 170 tests pass |
| `npm run build` | pass (main chunk 1.43 MB, size warning only; the draft tools are split into their own chunk) |
| `git diff --check` | pass |
| Production Preview (`npm run preview`, port 4191) | partial, see below |

## What was implemented and how it was verified

| # | Item | State | Evidence |
|---|---|---|---|
| 1 | Contract adapter (`Partial<V04EngineApi>`, `V04_FUNCTIONS`, capability list in Data details) | done | tsc; build |
| 2 | Replay: identity-keyed reset, `advanceReplayCursor` playback, token dots | code done | **NOT TESTED** in the browser this phase |
| 3 | Performance statistic selector (Mean/Median/P95/Max) and interpretation consumption | UI done; median/P95/max **wait for** `getPerformanceInterpretation` | `int-03-performance-stat-pending.jpg`: only Mean is enabled, with the "Engine interpretation pending" note |
| 4 | Activity frequency display filter; whole-case attribute/variant/case-ID filter | display filter done (unit-tested); case filter **waits for** `selectCaseScope` + `getCaseAttributeCatalog` | `src/lib/v04ui.test.ts`; case filter **NOT TESTED** |
| 5 | Plan vs reality (observed transitions, allowed relations, schedule comparison) | UI done; **waits for** the optional comparison fields + `getScheduleComparison` | **NOT TESTED** in the browser |
| 6 | BPMN safety descriptor (bpmn-moddle, full XML incl. DI) | done | `src/lib/bpmnDraft.test.ts` on `public/bpmn/stage_as_is.bpmn` |
| 7 | To-be operations (all 6 kinds), preview validation (all 13 codes), accept → revision, restore | transformer and validator done and unit-tested; UI planner step **waits for** `planToBeDraft` | Unit test: Standard Checklist inserted on Flow_S07 (Gw_LineCheckMerge → **Task_StandardChecklist** → Task_TechnicalCheck, lane FOH). All source IDs, the line-check branch, troubleshooting/recheck loop and message flows are preserved; all 13 checks pass; output is byte-identical on re-apply; stale source, ID clash and data-bearing target are each refused. Browser: `int-01-tobe-draft-pending-planner.jpg` (preset produces the contract IDs; planner pending). Preview, accept and restore are **NOT TESTED** in the browser. |
| 8 | Design → Model → Evaluation → Plan → Monitor trail | done | Shown on Design (`Design trail` card); Monitor consumes `Metric.evidence` when present, labelled "measurement evidence" otherwise (**NOT TESTED**: this engine emits no `evidence`) |
| 9 | DesignEvaluationBinding / Snapshot, derived stale reasons | done | Unit tests (stale reasons, fingerprints, design hash). Browser run with a linked design **NOT TESTED** |
| — | Refine scenario day separated from the global filter | done | `int-02-refine-local-day-d1.jpg`: Fri 07 Aug run gives 2.02 min → 27.2 s (contract D1: 2.023452381 → 0.454107143); top bar stays "All cases: 600"; switching to Sat 08 Aug marks the run "Out of date — kept as history" |
| 10 | Evidence export `v04` payload, Findings CSV columns, new CSVs; 6-step guide | done | Evidence JSON read in the browser: old envelope kept; `v04.schemaVersion = processpilot-evidence-v04-1`; days 280/278 and 320/309; the D1 snapshot is kept with its day and timezone; `performance` = not_implemented, `schedule`/`drift`/`readiness` = not_computed with reasons. CSV files **NOT TESTED** (not downloaded) |

Checkpoint 1 work (role hand-over, rework UI, per-day comparison, DOM-error handling) is kept. The console showed `removeChild` errors only from an earlier page load with a different bundle (`index-BPwMs3C1.js`); none came from the current build.

## Waiting for the engine merge

`getPerformanceInterpretation`, `selectCaseScope`, `getCaseAttributeCatalog`, `getScheduleComparison`, `planToBeDraft`, `getFestivalPerformanceReadiness`, and the optional `BpmnComparison` / `Metric.evidence` / `AudienceDay.rejectedCount` fields.

After the merge, the acceptance pass will cover:
- To-be: planner → preview → accept → reload → restore.
- Replay.
- The case filter.
- Performance statistics.
- Plan vs reality and the schedule comparison.
- Readiness.
- Evaluation stale after a design edit.
- The Monitor evidence drill.
- Downloaded CSV files.
