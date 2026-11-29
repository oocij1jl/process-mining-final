# ProcessPilot v0.3 — Release Candidate UI (UX & demo readiness)

2026-11-29 KST · branch `fix/rc-ui` · worktree `~/Desktop/processpilot-rc-ui` · base `91a10ff` · **uncommitted** (commit, push, merge and deploy are left to the student).

**Verdict: GO** for the 3-minute demo and submission, on the conditions in §8.

## 1. Scope and boundaries

- UI-only changes. Engine code (`src/engine/**`), shared contracts (`src/contracts.ts`, `src/v03-contracts.ts`), synthetic data (`public/**`), package and config files were **not edited**.
- Every number on screen comes from the existing engine APIs. New UI text picks, orders and formats engine values; it never computes a substitute value.
- Coordination with Codex: `fix/rc-engine` had **no commits** relative to `main` at the time of this work (`git log main..fix/rc-engine` empty). So no role-level hand-over API and no revised Finding or Rework definitions were available. The UI uses the current engine definitions (see §3 P0-C and P0-D). No role aggregate was invented.
- The CSV-injection fix (`serializeCsv`, `src/lib/files.ts`) is unchanged and its tests still pass.

## 2. Files

Modified (21): `src/App.tsx`, `src/components/{BpmnModeler,BpmnViewer,WorkspaceHistory,layout}.tsx`, `src/components/graph/FlowGraph.tsx`, `src/festival/adapter.test.ts` (one label expectation), `src/lib/{format,kpiCatalog}.ts`, `src/pages/{Analysis,Design,Export,Festival,Model,Monitor,Overview,Refine}Page.tsx`, `src/pages/analysis/{graphs.ts,inspector.tsx,modes.tsx}`, `src/pages/overview/DataDetails.tsx`.

New: `src/pages/analysis/summary.tsx` (per-mode question + key result, collapsible graph help), `src/lib/bpmnZoom.ts` (readable BPMN zoom), `src/lib/kpiCatalog.test.ts`, `.claude/launch.json` (local dev/preview launch config, not app code), `reports/evidence/release-candidate-ui/` (17 screenshots).

## 3. Changes by requirement

| ID | What changed |
|---|---|
| P0-A Landing | The primary CTA **Explore Festival Operations** loads the published Festival CSV and opens the **Festival Overview** in one click. The secondary CTA is **Upload your event log (CSV/XES)** and the tertiary link is **Try a simple Order Processing example**. A featured-case card replaces the decorative diagram. It shows manifest information (name, timezone, generator, seed, file) and a "Synthetic data" badge, with the three processes each loadable straight into their process map. In "Choose your data", Festival is listed first and Order Processing last. The sidebar shows the Festival Overview above the lifecycle steps when Festival data is loaded. |
| P0-B Festival Overview | The page opens with the question **"What are the main operational problems?"** and three headline KPIs from `getKPIs`: Stage on-time readiness 51.5% (51/99), Average entry queue wait 1.5 min (n=600) and Equipment ready on time 93% (133/143). Each shows its engine definition and an evidence button listing the late or measured cases, which open in the case drawer. A target badge appears only when a saved target exists, judged by `evaluateTargets`; otherwise the card says "no target set". **Key findings** gives observational sentences built from KPI values, each with an "Investigate" question and a direct link: readiness → Stage performance map, recheck 11.1% → Stage rework, queue → What-if 3→4 gates, equipment → Equipment performance map. Supporting measures are listed separately. The audience chart is drawn **one panel per recording day** (Fri 07 Aug, Sat 08 Aug) with the time range and entry count of each day, so the night gap is not shown as zero throughput. The Stage↔Equipment explorer is kept and preselects a performance with late equipment. |
| P0-C Analysis | **Readable fit:** the whole graph is shown only when labels stay legible (zoom ≥ 0.78). Otherwise the view fits the cross-axis and starts at the process start, and the user pans. New controls: "Fit whole graph" and "Aa" (readable size). The per-mode question and key result sit in a strip under the toolbar: Frequency *What actually happens?*, Performance *Where should we investigate delays?* (top 3 longest mean gaps with n), Variants (main-path share), Rework, Hand-overs, Patterns and Replay. Each named item is clickable. The graph help is collapsible (state remembered per session). Selecting something on the graph now always shows its result in the inspector (selection takes precedence over a selected variant) and scrolls the inspector to the top. **Findings are no longer repeated in full on every tab.** Frequency shows a compact list that expands per finding. Performance shows transition, target and queue findings. Hand-overs shows workload findings. Variants and Replay show none. Engine finding text is shown through a display-only formatter (metric ID → plain name, long decimals → two decimals). Stored and exported text is unchanged. **Rework:** the inspector and key result show the Festival rule KPI (`stage_recheck_rate` 11.1%, 11/99, with the engine definition and its 11 cases) next to the generic "same activity recorded twice" rate (1/99), each labelled with its own definition. Only the selected mode tab is highlighted, which was already the case. |
| P0-D Hand-over | No role-level API exists (see §1), so the default view is still per resource and no role aggregate is shown. Improvements: nodes are coloured by role and there are **role chips** that focus the map on a role's resources and their direct partners (display only). Large networks start with a labelled display threshold (≈24 most frequent pairs, "display filter · results unchanged") and hide resources without a visible arrow, with a count and a "Show all" link. Choosing a focus resets the threshold to 1×. Resource boxes are wider. Explicit `resource_id` keys are now shown without the "(shared ID)" suffix (display only; the test expectation was updated). |
| P0-D Replay | **Root cause found and fixed in the UI:** the play timer advanced the cursor by fractional milliseconds. The engine's `getReplayFrame` requires a safe-integer instant (`validInstant` in `src/engine/time.ts`), so autoplay failed at once with "The replay cursor must be inside the replay window." The cursor is now rounded at both the timer and the call. The engine is unchanged and its contract is correct; this cause should be shared with Codex for the record. The default speed is chosen so that the window plays in about a minute (Stage: 1 h/s). |
| P0-E Design | A one-click **"Use 'Stage technical recheck share' (now 11.1%)"** button appears when a Festival rework finding has a matching KPI. **Measured now (observed)** and **Your target (goal)** are shown side by side. The default direction is "at least" for on-time rates. The resource list is collapsed to 8 entries plus selected ones, with "Show all 33". The save state is explicit ("Saved <time>" with a check, or "Unsaved changes — press Save"). |
| P0-E Model | BPMN viewer and modeler open at a readable zoom from the start of the process, with "Fit all" and "Readable" buttons. The Compare tab has a summary line from `getBpmnComparison`: activities mapped 9/9 (100%), adjacent-transition check 571 transitions checked with 0 not allowed, and a badge reading **"limited check · not a fitness score"**. |
| P0-E Monitor | KPIs with targets come first (off-target first), then the Festival headline KPIs, then the rest. Measures the log cannot provide (N/A: resource utilization, work outside shifts) are in a collapsed secondary section. A Design target (≤ 8% recheck) appears at once as "off target" with 11 problem cases. |
| P0-F What-if | A new **Analysis day** selector (Fri 07 Aug (280) / Sat 08 Aug (320) / All days) sets the existing case-start filter contract to one local calendar day. A **"Preset: 3 → 4 gates (one more lane checker)"** button is added. The result shows the analysis date, cases in scope, simulated count and the **observed** mean wait (green badge) separately from the **modeled** tiles: baseline mean wait, candidate mean wait, waiting time reduction (absolute and %), p95, and additional staffing marked as an *assumption*. The comparison chart and table are kept. |
| P0-G Finish | Export no longer shows developer text (data-track note, fixture button, provider and fingerprint fields). Technical identifiers are in a collapsed section and stay inside the files. The fixture is under "For developers". Workspace-history copy is plain language and shows process names. Toasts appear at the top centre, are click-through (only × is clickable) and last 3 s. Pages have 6 rem of bottom padding so a hosting badge in the bottom-right corner cannot cover the last buttons. Changing data now says the new file replaces the log once column matching is confirmed and that cancelling keeps it; unloading is explained. For user uploads, a notice explains that the log lives only in this tab, and a `beforeunload` prompt warns before a refresh. An invalid CSV timestamp shows the rejected value and valid ISO examples (`2026-08-07T12:03:15+09:00`, `…Z`, or no offset only with the fixed-offset option). |

## 4. Tests and build

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npm test` | PASS **144/144** (14 files; +2 new display-formatter tests, 1 label expectation updated) |
| `npm run build` | PASS (existing >500 kB main-chunk warning only) |
| Production preview (`vite preview`) console | **No errors** across the full demo flow |

## 5. Browser verification (production preview)

### 3-minute demo script (1440×900)

| Time | Step | Clicks | Result |
|---|---|---|---|
| 0:00–0:15 | Landing → **Explore Festival Operations** | 1 | PASS — Festival Overview opens immediately (`01`, `02`) |
| 0:15–0:35 | Read the problem question, 3 KPIs and 4 Key findings | 0 | PASS — 51.5% / 1.5 min / 93%; recheck 11.1% in findings |
| 0:35–1:10 | Finding 1 → Stage **Performance**; **Variants**; **Rework** | 3 | PASS — top-3 gaps with n (`03`); main path 45.5% (`04`); recheck rule 11/99 + map highlight (`05`) |
| 1:10–1:35 | **Hand-overs** → role chip "Stage manager" → click hand-over; **Replay** → Play | 4–5 | PASS — 21 hand-overs with activity pairs and cases (`06`, `07`); replay advances, pause and seek work, no error (`08`) |
| 1:35–2:00 | **Design** → rework finding → Use KPI → target 8 → Save; **Model**; **Monitor** | 6 + typing | PASS — saved ≤ 8% (`09`); 9/9, 571 checked, 0 not allowed (`10`); Monitor "off target", 11 problem cases (`11`) |
| 2:00–2:40 | Festival Overview → **What-if: gates 3 → 4** → day → Preset → Run | 5 | PASS — D1 2.02 min → 27.2 s, p95 5.9 → 2.1 min (dev); D2 43.2 s → 6.6 s, p95 2.42 min → 43 s (`12`). Both match `phase-3-festival-integration.md` §3 |
| 2:40–2:55 | **Evidence Export** → Download evidence JSON | 2 | PASS for the click (no console error) (`13`) |

Every demo step is reachable in two or fewer clicks from the previous screen. Load time after the CTA is under 2 s locally. Toasts are click-through and do not block the mode tabs.

### Widths

| Width | Pages checked | Result |
|---|---|---|
| 1440×900 | all demo pages | PASS (screenshots 01–13) |
| 1280×800 | festival, analysis, design, model, monitor, refine, export, overview | PASS — no horizontal overflow, no control outside the viewport (`14`, `15`) |
| 800×700 | same 8 pages | PASS — no page overflow; sidebar becomes the menu button; inspector stacks below the graph (`16`, `17`). Export: the workspace-history table scrolls horizontally inside its own container (Details/JSON buttons reachable by scrolling) |

### Other checks

- Replay end of window (dev): stops at the last instant and returns to "Play". PASS.
- CSV date error (simulated file input with `07/08/2026 10:05` and `2026-08-07 10:10:00`): guidance with the rejected value and examples. PASS.
- Design target → Monitor reflection. PASS (dev and production).

## 6. NOT TESTED

- The live Netlify URL (not redeployed in this task). The Netlify badge itself was not observed; mitigation (bottom padding, toast moved) is layout-based.
- The contents of downloaded files (Evidence JSON/CSV): the browser pane does not expose downloads. Export code paths are unchanged apart from UI copy.
- The `beforeunload` prompt on refresh (the browser tool cannot confirm a native dialog). The handler is registered only for user uploads.
- XES upload, To-be editor round trip, Implementation page: unchanged in this task and not re-run.
- Mobile widths below 800 px (out of scope).

## 7. Unresolved issues and notes

1. **Role-level hand-over view**: needs a Codex API (for example role-aggregated `HandoffSummary`) or an agreed rule. The UI offers role colours and focus only.
2. Hand-over networks remain wide at a readable zoom; the user pans or presses "Fit whole graph".
3. The engine's slowest Stage gap is Performance Start → Performance End (the show itself). The UI lists the top 3 with n so delay candidates (Stage Handover → Stage Setup 9.52 min, Technical Check → Troubleshooting 7.33 min) are visible. Which one to present as a "delay" is the presenter's call.
4. Data-check row numbers keep the existing 0-based data-row numbering of the issue table.
5. The Replay "completed" state needs a completion activity set in Monitor; otherwise cases end at their last recorded step (honest default).
6. Main JS chunk is 1.33 MB (unchanged warning).

## 8. GO / NO-GO

**GO** for the release candidate and the 3-minute demo. Basis: all P0 flows work on the real engine with the published synthetic data. The Replay autoplay defect is fixed and verified. 144/144 tests, type check, build and production preview pass with no console errors.

Conditions: the student reviews, commits and deploys, then smoke-tests the public URL (landing CTA → Festival Overview, What-if D1/D2, Replay Play).
