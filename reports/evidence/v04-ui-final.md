# ProcessPilot v0.4 Final — UI Integration & Acceptance Report

- Branch: `feat/v04-ui` (HEAD `039652b`, merging engine commit `7b897d2`) + uncommitted UI changes from this phase
- Date of test: 2026-12-12 · Production Preview (`vite preview`, port 4191) · English UI
- Ownership respected: no change under `src/engine/`, `src/contracts.ts`, `src/v03-contracts.ts`, `src/v04-contracts.ts`, engine tests or `docs/V04_CONTRACT.md` (`git status` shows only UI/adapter/state files).
- Commit, push, merge and Netlify deploy are left to the student.

Legend: **PASS** = verified in the browser on the production build (and by tests where noted) · **PARTIAL** = works, with a stated gap · **FAIL** · **NOT TESTED**.

---

## 1. Requirement status

### P0

| # | Requirement | Status | Evidence (browser, production build) |
|---|---|---|---|
| P0-1 | Stage normal performance span 32.11 min kept, not a delay candidate, neutral colour | PASS | Edge label `32.11 min · performance`; stroke `rgb(167,139,250)` (neutral violet) for both Performance edges; Summary: "recorded performance itself: neutral colour, not ranked"; JSON `meaning: recorded_performance_span`, `investigation.eligible:false, reason: normal_performance_span`, absent from every `rankingsByStatistic` list |
| P0-2 | Same meaning in Summary / Graph / Inspector / Finding / Export | PASS | Same text in all five; Export JSON and `performance-statistics.csv` carry `meaning`/`definition` |
| P0-3 | Three metric families kept apart (9.5244 / 0.6564 / 8.8680) | PASS | Inspector on Handover→Setup: time between steps **9.52 min**, wait before next start **39.4 s** (=0.6564 min), service of Stage Setup **8.87 min** (Summary "Service time to review") |
| P0-4 | Rank and colour consistent for Mean/Median/P95/Max | PASS | Switching all four: Summary ranking, edge labels, edge colours (heatmapScale), Finding badge and Finding value all change together (Mean 9.52 / Median 7.92 / P95 22.3 / Max 47.5 min for the leading edge; Findings `leading <stat> inter_event_interval`); the statistic is stored in view state and sent to `getPerformanceInterpretation({statistic})` |
| P0-5 | Stage readiness Finding: 48 late cases | PASS | Finding "Stage on-time readiness 51.5% · n = 99 of 99 · 48 cases"; Monitor "48 problem cases →"; JSON finding `caseKeys.length = 48` |
| P0-6 | Generic Order Processing keeps its analysis | PASS | 3 cases, no Festival rule, no performance-span label, all 4 statistics, generic repeat rate 0% |
| P0-7 | Replay Play/Pause/Resume/Restart, speed, seek, range | PASS | Cursor advances while playing, frozen while paused, Resume continues, reaches end → Restart; Restart restarts at window start (+24 s after 0.5 s at 1 min/s); speeds 1/10/60/360/1440; slider seek; window start change resets cursor to new start |
| P0-8 | Variant selection → process switch; data/filter change | PASS | After choosing a Stage variant and switching to Audience: variant `all`, cursor at the new window start, button `Play`, "600 cases recorded …" |
| P0-9 | Real token visualisation | PASS | Box badges and status counts from the engine (Active 1, At latest step 1, Last recorded 3, Completed 0, Not started 94 at the start cursor) |
| P0-10 | Individual case: original time, activity, resource, attributes, timeline, path highlight | PARTIAL | Selecting a case in the replay case list shows every row with timestamp, lifecycle, resource, `performance_id`, deltas, and highlights the path on the map. A click on a moving token on the canvas was **NOT TESTED** separately. |
| P0-11 | KPI: mean-type contributors not shown as violations; real per-case preparation | PASS | "Average stage preparation" off target (≤15 min) shows "contributing cases (99)", no "problem cases"; drill shows each case's own preparation time (PERF-D1-RIVER-01 **9.88 min** = 10:30:00→10:39:53, not the 90.13 min whole-case span). Rate KPI shows "48 problem cases →" |
| P0-12 | Rework definitions 11.1% and 1.0% kept | PASS | "Stage technical recheck share (Festival rule): 11.1% · 11 of 99. Same-step repeat rate (generic): 1% · 1 of 99" |
| P0-13 | Stage role hand-overs 375 = 373 + 2 + 0 | PASS | Hand-over summary + Inspector: across 373, within 2, no role 0; JSON `crossRoleCount 373, withinRoleCount 2, unclassifiedCount 0` |
| P0-14 | Audience D1/D2 with real completed / rejected | PASS (fixed) | Refine "Compare festival days": Fri 07 Aug **280 · 278 · 2**, Sat 08 Aug **320 · 309 · 11** (rejected column added this phase) |
| P0-15 | Refine day change keeps the global filter | PASS | Day D1↔D2 changes leave "All cases: 600" |
| P0-16 | 3→4 gates on the same arrivals and service | PASS | D1 2.02 min → 27.2 s, p95 5.9 → 2.1 min; D2 43.2 s → 6.6 s; "Both sides use the same 280 arrivals and service demand"; JSON baseline mean 2.023452381 (engine value) |
| P0-17 | Per-day scenario comparison with history | PASS | History keeps D1 and D2 runs; the run for the other day is labelled "out of date (other scenario day)" |
| P0-18 | Translation-like DOM mutation regression | PASS | Every text node in `<main>` wrapped in `<font><font>` (Google-Translate shape) before each of 7 analysis modes and 8 pages: 0 errors, page still renders |
| P0-19 | Console errors while switching pages and modes | PASS | `read_console_messages(onlyErrors)` empty after all flows at 1440×900 and 1024×768 |
| P0-20 | CSV/XES upload, data replacement, restoring the built-in sample | PASS | `stage_operations.xes` → 99 cases; `audience_entry.csv` (column matching) → 600; Order Processing sample; "Unload this log" → built-in Festival sample restored |

### P1

| # | Requirement | Status | Evidence |
|---|---|---|---|
| P1-1 | Display slider separate from the whole-case filter | PASS | Slider at 20× → "Showing 4 of 10 transitions", scope stays "Filtered: 24 of 99" |
| P1-2 | Real-attribute filter (case ID, variant, date, Stage/Gate, ticket type) | PASS | Case filter offers 15 real attribute fields (incl. `stage_id`, `gate_id`, `ticket_type`), variants, case IDs; `stage_id = MAIN` → 24 of 99 through `selectCaseScope`; Clear → 99 |
| P1-3 | Same scope in KPI, DFG, Finding, Replay, Model, Export | PASS | With the MAIN filter: Map 24 cases, Replay "24 cases recorded", Monitor n = 24 of 24 (on-time 70.8%), Model "24 cases", Export "24 of 99 · case filter" |
| P1-4 | As-is BPMN vs observed DFG with evidence cases | PASS (fixed) | Stage: 11 transitions / 571×, all allowed, 0 not allowed. A per-row case drill was added this phase (click Cases → case chips → case trace) |
| P1-5 | Audience To-be observed-transition difference 129 / 2 kinds | PASS (fixed) | Plan vs reality can now compare with the reference To-be: "not allowed directly: 2 · 129×" — Ticket Verification → Wristband Check 121, Manual Ticket Check → Wristband Check 8; total 1,989×. Before: only the As-is could be compared |
| P1-6 | Explicit schedule comparison | PASS (fixed) | `scheduled_start` vs Performance Start: 99 cases with deltas (e.g. +41.2 min). Before the fix, the preset asked for the `start` event, which the log does not record for Performance Start → 99 × "step not recorded" |
| P1-7 | Honest message for unsupported BPMN structures | PASS | Imported a test model with parallel gateways: "not checked (model structure): 11 · 571×", "This model is outside the checked subset, so no transition is judged" |
| P1-8 | To-be Generator full browser flow | PASS | See §5 |
| P1-9 | Automate (ServiceTask) with safety guards | PASS | See §5 |
| P1-10 | Reallocate (existing lane move) | PASS | See §5 |
| P1-11 | Simplify (rename + documentation) | PASS | See §5 |
| P1-12 | Eliminate / Parallelize / Reorder: documentation and manual only | PASS | Each offers only "Add a note" / "Append documentation"; text "tasks are never removed, parallelised or reordered automatically" |
| P1-13 | Festival readiness cross-analysis | PASS (fixed) | See §7; drill chips now show case labels (before: raw key JSON `["stage","PERF-…"]`) |

---

## 2. Real engine API consumption

| API (contract) | Consumed by | Status |
|---|---|---|
| `getPerformanceInterpretation` + §16 `statistic`, `rankingsByStatistic`, `heatmapScale` | `state/analysis.tsx` (passes `view.performanceStatistic`), AnalysisPage colour scale, summary, inspector, Export | ok — no more "interpretation pending" note; all 4 statistics enabled |
| `getFindings` with `performanceStatistic` / `performanceMeasurementId` | FindingCard + Design finding list badge, Export | ok (`["inter_event","Stage Handover","Stage Setup"]`, `mean`) |
| `selectCaseScope` | Case filter, all pages | ok |
| `getAudienceDays` | Refine day picker, day table, Export `audienceDays` | ok |
| `compareAudienceGates` (daily) | Refine gate scenario + evaluation snapshot | ok |
| `getFestivalPerformanceReadiness` | Festival cross-tab, Export `readiness` | ok |
| `getBpmnComparison` (`observedTransitions`, `allowedTaskRelations`) | Model → Plan vs reality, Export | ok |
| `getScheduleComparison` | Model → Plan vs actual | ok |
| `planToBeDraft` | Model → Draft from design | ok (planned / manual_required / blocked observed) |
| `getDesignEvaluationStaleReasons` (§16) | `staleReasonsVia` in LifecycleTrail, Refine card and Refine history rows | ok |
| `validateV04EvidenceSnapshot` (§16) | Export notice | ok — "v0.4 payload passed the engine consistency check" |

No "waiting for engine" / `not_implemented` remains for an implemented API (Overview → Data details lists all v0.4 functions + the 2 validation helpers as available; the Export has no `not_implemented` section). Sections not computed say why: `schedule` (no comparison stored), `drift` (no windows chosen), `readiness` (non-stage process or no deadline chosen), `audienceDays` (non-audience process).

---

## 3. Tests and build (final run, after all fixes)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS (no output) |
| `npm test` (vitest) | PASS — 19 files, **196 tests** (no test removed or weakened) |
| `npm run build` | PASS — main chunk 1,458 kB (gzip 428 kB), To-be draft tools lazy-loaded |
| `git diff --check` | PASS |
| ESLint | not run — the repository has no ESLint config |

---

## 4. Integration bugs fixed in this phase (before → after)

| # | Where | Before | After |
|---|---|---|---|
| 1 | Plan vs actual preset (`model/PlanReality.tsx`) | Preset compared `scheduled_start` with Performance Start **start** event; the Festival log records it as `complete` → 0 measured, 99 "step not recorded" | Preset uses `complete_or_point` ("recorded event"): 99 measured deltas |
| 2 | Plan vs reality model choice (`PlanReality.tsx`, `ModelPage.tsx`) | Only the As-is model could be compared → the Audience To-be 129×/2 difference was unreachable | Segmented "Compare the log with: As-is / To-be rN / Reference To-be", To-be notice, 2 · 129× shown |
| 3 | Plan vs reality evidence cases | Count only, no way to open the cases | Cases count expands to case chips → case trace drawer |
| 4 | Refine day table | Showed arrivals · completed only | Arrivals · completed · rejected (outcome day): 280·278·2 / 320·309·11 |
| 5 | Refine scenario day after navigation | Day picker reset to "All selected cases", so the latest run showed a day-mismatch reason instead of the real one | Day starts from the run on screen; only the real stale reason (design / BPMN) shows |
| 6 | Refine history "STATE" column | A run whose design or To-be changed still said "current" (card said out of date) | History rows use the same engine stale check (`getDesignEvaluationStaleReasons`); r4 "out of date — design edited", r5 "out of date — BPMN revision changed" |
| 7 | Readiness drill chips | Raw key JSON `["stage","PERF-D1-RIVER-06"]` | `PERF-D1-RIVER-06`, opens the case trace (works even when Audience is selected) |
| 8 | Revision restore message | Error for r3 ("not the exact file of r3") stayed visible after switching to r1 | Component keyed by revision; message resets |
| 9 | Export → Models | To-be files saved as `tobe:model-…:r1.bpmn` (colons are invalid in file names); label was the internal key | `to-be-stage-model-…-r1.bpmn`, label "To-be r1 · stage" |
| 10 | §16 wiring (start of phase) | Only Mean enabled, "interpretation pending", local colour domain, no statistic on Findings, local stale check only, no snapshot validation, KPI drill showed whole-case span | Statistic in view state → engine; `heatmapScale`; Finding badge; engine stale helper; engine snapshot validation notice; per-case `caseMeasurements` in the KPI drill |

---

## 5. To-be Generator browser acceptance (Stage, production build)

| Step | Result |
|---|---|
| Stage technical recheck Finding → Design → lever **Standardize** → affected **Technical Check** → Save | Design "Standardize: Stage technical recheck share" saved |
| **Generate To-be draft** | Opens Model → "Draft from design", source `stage_as_is.bpmn` |
| Standardize preset → Add this change → **Check changes with the planner** | `planned` — "Standard Checklist" (UserTask) between Gw_LineCheckMerge and Technical Check, lane FOH Engineer; rule `v04-tobe-1`, source `dd718b2b8589…` |
| **Build preview** | "Preview validation: 13 pass · 0 fail · 0 not checked — can be accepted"; New: `Task_StandardChecklist`, `Flow_ChecklistToTechnicalCheck`; Changed: `Flow_S07`, Technical Check, FOH Engineer; green highlight on the diagram (fin-06) |
| **Discard preview** (cancel test) | Preview and Accept button gone; To-be revision count unchanged (0) |
| Build preview again → **Accept as new To-be revision** | r1 "Draft accepted: 1 change (standardize)", 10 tasks, 18/18 shapes with DI, opens To-be editor |
| Edit in native bpmn-js Modeler (double-click → rename to "Standard Checklist v2") → **Save new revision** | r2 "Edited in ProcessPilot" |
| **Export BPMN 2.0** | `standardize-stage-technical-recheck-share-r2.bpmn`, contains `Task_StandardChecklist`, its DI shape and the new name |
| **Re-import edited file** | r3 "Imported from …-r2.bpmn" |
| Page refresh | Revisions listed; XML not kept by design ("Models are not stored in the browser by default") |
| Restore r1 → **Rebuild from the accepted draft** | Rebuilt from source hash + accepted operations, `Task_StandardChecklist` present |
| Restore r1 from its exported file (exact file) | Restored; wrong file → "wrong.bpmn is not the exact file of r3 (content differs)" |
| Preservation (As-is untouched, gateways, exception/recheck paths) | Guaranteed by the 13 preview checks (all pass) and the unit tests on the real `stage_as_is.bpmn`; the As-is reference is never modified |
| **Automate** (Technical Check UserTask → ServiceTask) | No approval / risk unassessed → `manual_required`; approved + high → `manual_required`; approved + low → `planned` → preview 13 pass → accepted; exported XML has `serviceTask` with 1 incoming / 1 outgoing |
| Automate guard on a task with data association (Stage Handover) | `blocked` — "Task semantics cannot be safely replaced." |
| Guard: task not in design's affected activities | `blocked` — "Resolve the affected activity mapping to this task." |
| **Reallocate** (Technical Check FOH Engineer → Monitor Engineer) | `planned` → 13 pass → accepted; exported XML: `flowNodeRef` in Monitor Engineer lane, shape y 475–555 inside lane bounds 440–590 |
| **Simplify** (rename Stage Setup → "Stage Setup (standard kit)") | `planned` ("log activity Stage Setup stays mapped") → 13 pass → accepted; Activity mapping shows Stage Setup "mapped by you" to the renamed task |
| **Eliminate / Parallelize / Reorder** | Notes and documentation only; no structural change offered |

---

## 6. Lifecycle scenarios

### Scenario A — Stage Standardization (Analysis → Design → To-be → Implementation → Monitor)

1. Analysis: recheck share 11.1% Finding.
2. Design: Standardize, Technical Check, target recheck share ≤ 5%; evaluation **qualitative** ("No modeled number is claimed").
3. To-be: Standard Checklist inserted (r1), edited (r2), re-imported (r3); trail shows "To-be model r3 · a985754e65".
4. Implementation: "Plan from design" → "Proposal-only plan … Qualitative plan: no modeled effect is claimed", 3 tasks.
5. Monitor: recheck share 11.1% "off target, target ≤ 5%"; rollout "0/3 done", kept separate from KPIs ("A finished task is not evidence that a KPI changed").
Result: **PASS**.

### Scenario B — Audience resource optimization (Analysis → Design → Model → Implementation → Monitor → Refine)

1. Design from "Average entry queue wait 1.5 min": Reallocate, affected Ticket Verification, target ≤ 1 min, evaluation "Quantitative — what-if model".
2. Model: Ticket Verification → Ticket Support Desk lane (planned, 13 pass, r1).
3. Refine: D1, linked design, 3 → 4 gates (+1 lane checker, one qualified worker per gate) → 2.02 min → 27.2 s, p95 5.9 → 2.1, target "off → on target" (modeled); evaluation binding r1.
4. Send to rollout plan → "Action plan … gate scenario", Gates 3 → 4, Staffing +1, 4 tasks.
5. Design edit (assumption text) → design r4 → evaluation binding r1 "history — The design was edited after this evaluation"; Send to rollout plan **disabled**.
6. Re-run (binding r2) → then To-be r2 imported → binding r2 "The linked BPMN revision changed"; Send disabled.
7. Re-run (binding r3, current) → Send → confirm "1 current scenario plan will be archived (kept, not deleted)" → plan rev 2 current, rev 1 archived; earlier evaluations keep their original values (not relabelled).
8. Monitor: target audience_queue_wait_mean ≤ 1 min on the observed definition.
Result: **PASS**, with two notes:
- The gate scenario models extra staffing as headcount (+1 per gate). A money cost is not part of the gate model (cost/benefit inputs exist only in Implementation's automation assessment) → additional staffing **cost**: **PARTIAL**.
- The browser pane cannot answer `confirm()`; for step 7 the confirm was accepted by a page-level override during the test only (no app code changed).

Lifecycle menus: every page header states its purpose; Design trail, Monitor and Refine say what is observed vs modeled and give the next action (Open Refine / Plan the rollout / Track in Monitor). **PASS**.

---

## 7. Real Festival numbers (as shown in the UI, engine-computed)

| Item | Value |
|---|---|
| Stage performance span | 32.11 min mean (n 99), neutral, not ranked; P95 56.93 min |
| Inter-event / matched gap / service (leading) | 9.52 min / 39.4 s (0.6564 min) / 8.87 min (Stage Setup) |
| Readiness | 51.5% on time, 48 late cases |
| Rework | 11.1% (11/99) Festival rule · 1% (1/99) generic |
| Role hand-overs | 375 = 373 across + 2 within + 0 no role |
| Audience days | D1 280 / 278 / 2 · D2 320 / 309 / 11 |
| Gates 3 → 4 | D1 mean 2.02 min → 27.2 s, p95 5.9 → 2.1 min · D2 mean 43.2 s → 6.6 s |
| Observed transitions | Stage 571 (0 not allowed vs As-is) · Audience 1,989 (vs To-be: 2 kinds / 129) |
| Equipment / readiness (deadline `required_ready_at`) | 99 performances, 143 requests, 81 linked, 18 without; all on time 43 / 29; some late 2 / 7; none 6 / 12; unknown 0 |
| Readiness with "linked Stage Setup start" deadline | 43 / 30, 2 / 6, 6 / 12 (other deadline, engine-computed) |

---

## 8. Evidence download verification (blobs captured in the page for inspection only)

- `processpilot-ee4327d3-stage-evidence.json` (2.65 MB): old envelope kept (`generator, provider, dataset, workspace, scope, filter, validation, metricFamilies, kpis, … bpmnRevisions, bpmnMappingOverrides, displayFilters`) + `v04` with `schemaVersion processpilot-evidence-v04-1`, `appVersion 0.4.0-ui`, `engineVersion bundled@0.4.0-ui`.
  - performance: `statistic`, `rankingsByStatistic{mean,median,max,p95}`, `heatmapScale{inter_event,matched_gap,service}`, span classified `recorded_performance_span`.
  - findings with `performanceStatistic` / `performanceMeasurementId`; readiness finding with 48 case keys.
  - roleHandoffs 373 / 2 / 0; bpmnComparison with source `stage_as_is.bpmn` SHA-256 `dd718b2b…`, 571 observed transitions.
  - drafts and draftAcceptances (accepted operation IDs, `resultXmlHash`, validation).
  - filter, scope, display thresholds, metric definitions.
- Audience JSON: days 280/278/2 and 320/309/11, audienceScenarios with day, options, input fingerprint and comparison (baseline 2.023452381), 3 evaluation snapshots (binding r1/r2/r3, design r3/r4/r4, BPMN r1/r1/r2, identical input/parameter fingerprints, assumptions).
- Stage JSON with a chosen deadline: readiness `ok`, 99 performances, 143 linked requests, cross-tab with stage case keys.
- `validateV04EvidenceSnapshot` → "v0.4 payload passed the engine consistency check".
- Not-computed parts carry `not_computed` + reason. No wrong `not_implemented`.
- CSV: raw bytes start `EF BB BF` (BOM). Live injection test (uploaded CSV with `=1+1`, `+SUM(A1)`, `-Start`, `@evil`, `=cmd`) → exported as `'+SUM(A1)`, `'-Start`, `'@evil`, `'=cmd`; unit tests in `src/lib/files.test.ts` cover the remaining prefixes.
- BPMN: `stage_as_is.bpmn` and `to-be-stage-…-r1.bpmn` downloaded; To-be XML has the inserted task with DI.

---

## 9. Screenshots (`reports/evidence/v04-ui-final/`)

| File | Shows |
|---|---|
| fin-01-stage-performance-mean.jpg | Stage Performance (Mean), neutral span, summary, Findings with statistic badge |
| fin-02-stage-role-handover-375.jpg | Role hand-overs 375 = 373 + 2 + 0 |
| fin-03-replay-stage-paused.jpg | Replay with engine counts, case list, controls |
| fin-04-monitor-kpi-evidence-prep.jpg | KPI targets, per-case preparation times |
| fin-05-audience-tobe-129-2.jpg | Plan vs reality against the Audience To-be: 2 · 129×, evidence cases |
| fin-06-tobe-preview-standard-checklist.jpg | To-be preview, 13 checks pass, Standard Checklist highlighted |
| fin-07-readiness-crosstab.jpg | Readiness cross-tab 43/29, 2/7, 6/12 + drill |
| fin-08-scenario-b-design-trail-stale.jpg | Scenario B design trail: current vs history evaluations with stale reasons, plan rev 2 |
| fin-09-1024x768-stage-performance.jpg | 1024×768 layout |
| cp1-*.jpg, int-*.jpg | Earlier checkpoints (int-01/int-03 show the pre-merge "pending" state, kept for history) |

---

## 10. 2–3 minute demo route

1. **Overview** (10 s): Festival sample, six-step guide.
2. **Analysis → Stage → Performance** (40 s): 32.11 min span neutral; Mean → P95 switch (ranking and colour follow); Inspector shows 9.52 min / 39.4 s / 8.87 min; Hand-overs 375 = 373 + 2 + 0.
3. **Festival Overview** (20 s): readiness cross-tab 43/29 · 2/7 · 6/12 → click 7 → case trace.
4. **Design → Model** (50 s): recheck Finding → Standardize → Technical Check → Generate To-be draft → planner `planned` → preview (13 pass) → Accept → To-be editor.
5. **Model → Plan vs reality → Audience** (15 s): reference To-be 2 · 129×.
6. **Refine → Audience** (30 s): D1 2.02 min → 27.2 s, D2 table with rejected; edit design → run marked out of date, Send disabled.
7. **Export** (15 s): Evidence JSON, "passed the engine consistency check".

---

## 11. Remaining limits

- Clicking a moving replay token on the canvas was not tested separately (case selection from the list was).
- Gate scenarios state extra staffing as headcount; no money cost is computed for them.
- To-be XML is kept only for the session (privacy default). After a refresh, r1 is rebuilt from the accepted draft; later revisions need their exported file. This is by design.
- Readiness and Plan-vs-actual results are included in the evidence only when chosen in the UI (deadline / comparison). Otherwise they are `not_computed` with a reason. The readiness deadline choice is not kept after a full page reload.
- The empty "Validation issues" CSV is a 0-byte file without a header (pre-existing behaviour).
- Native `<input type="date">` placeholders follow the browser locale (e.g. Korean on this machine). The rest of the UI is English.
- Bundle size: main chunk 1.46 MB (gzip 428 kB). Vite warns above 500 kB.
- No engine defect found that needs an engine change. All guard results (`blocked` / `manual_required`) matched `src/engine/tobe-planner.ts` rules.

---

## 12. Production Release decision

**GO**, with the conditions below:

- All P0 items pass, except one PARTIAL (P0-10): the token-canvas click is untested, while case-level detail is verified.
- All P1 items pass. The full To-be flow passes in the browser. Both lifecycle scenarios pass; Scenario B has one PARTIAL note on money cost.
- tsc, 196 tests and the production build pass, and the console is clean at 1440×900 and 1024×768.
- Condition: the student reviews and commits the uncommitted UI changes from this phase (18 files, +211 / −52) together with this report and the `fin-*` screenshots before deploying.
