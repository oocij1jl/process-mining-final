# ProcessPilot v0.4 Final — 엔진 구현 및 Claude 병합 handoff

2026-12-12 KST · `feat/v04-engine` · 시작 HEAD **`2a438c7`** (승인된 Checkpoint 1)

**엔진 병합 GO. 제품 최종 통합 승인은 Claude 연결 후 보류한다.** 확정한 runtime API 6개를 실제 구현했고, 기존 DTO 확장 및 Lifecycle/Evidence 검증 helper를 추가했다. TypeScript, **기존154개+신규26개=180개 테스트**, production build, 실제 Festival 추가 대조99개, 독립 Python23개 검증이 통과했다. 선언·고정값만 반환하는 신규 API는 없다.

작업은 Codex 소유 엔진·공통 타입·테스트·계약 문서 범위다. UI/adapter/state·Festival 원본 CSV/XES/As-is BPMN·생성 seed·package/config는 수정하지 않았다. commit/push/merge/배포를 수행하지 않았다. 실제 UI의 summary/map/Replay reset/XML 변환/승인/저장/다운로드 및 공개 URL은 이번 엔진 작업에서 검증한 것으로 주장하지 않는다.

## 1. 요구사항별 완료 상태

| 항목 | 엔진 상태 | 실제 구현 및 소비 조건 |
|---|---|---|
| Performance interpretation | 완료 | 명시 generic/festival_stage domain, raw 보존, 정상 공연 중립/조사 제외, metric별 coverage/support/근거, 전체 범위 ranking/색상 척도 |
| Mean/Median/Maximum/P95 | 완료 | 각 실제 관측 벡터에서 계산. 짝수 median=중앙 두 값 평균, p95 nearest-rank. UI 선택과 동일한 statistic의 ranking·Finding 반환 |
| Finding 연동 | 완료 | 전달한 해석의 scope/raw/statistic 검증, 통계별 값·문구·ID·measurement ref. 미전달 legacy mean 경로 보존 |
| KPI evidence | 완료 | case 후보/기여/분자/방향별 문제/결측 분리, 평균의 개별 문제 추정 금지. 준비/입장/장비 리드타임·기한의 실제 refs/measurement |
| Replay 계약 | 완료(기존 runtime 재사용) | advanceReplayCursor는 typed adapter 경유 가능. safe integer/half-open/carry-in·variant 회귀 유지. 새 process의 내부 variant 초기화는 Claude UI 책임 |
| Resource/role | 완료(기존 runtime 재사용) | 실제 endpoint identity와 roleHandoffs 사용. 개인/역할 합계 보존, UI의 표시명 key 재생성 금지 |
| Audience day | 완료 | 기존 API 재사용, dataset timezone/outcome 날짜의 거절수·근거 additive 제공. scenario-local day는 global case scope를 변경하지 않음 |
| Whole-case scope/속성 | 완료 | case ID/key, first-event window, variant, constant/any/all/missing attrs, canonical filter identity, 원본 whole trace 보존 |
| 활동 빈도 표시 필터 | 공통 계약 완료/UI 담당 | 숨긴 노드 전후 새 edge 생성 금지. 엔진 데이터·통계/순위·scope 변경 없음. 렌더링 helper 구현은 Claude 소유 |
| BPMN 비교 | 완료 | 기존 mapping/adjacency 유지, allowedTaskRelations 및 edge별 allowed/not_allowed/skipped/unsupported 근거 추가 |
| 명시 일정 비교 | 완료 | 지정 plan attribute와 첫 지정 실제 event만 사용. +지각/−조기, missing/invalid/conflicting plan 및 missing actual 구분 |
| 공연 readiness aggregate | 완료 | selected stage+전체 상대 후보, duplicate key 모호성 보존, all/late/unknown/no-linked 및 12cell 교차표 |
| To-be proposal planner | 완료 | 실제 descriptor 검사, 안전 operation별 planned/blocked/manual_required, 원본 불변·결정적 출력. XML 실행과 실제 승인 아님 |
| DesignEvaluationBinding | 엔진 검증 완료 | scope/provider/design/BPMN/가정/입력/engine 변경 사유 helper. 기존 queue/ROI로 계산한 snapshot의 생성·해시·저장은 Claude 담당 |
| Evidence | 엔진 검증 완료 | section 상태/유한 수치/scope/평균 근거/평가 모델/전체 preview check·승인 operation의 일관성 검사. 기존 CSV formula escaping/BOM 유지 |

## 2. 실제 export와 API 계약 변경

모든 신규 함수는 `src/engine/index.ts`에서 실제 export한다. 타입은 `src/v04-contracts.ts`, 상세 정의는 `docs/V04_CONTRACT.md`의 §16에 추가했다.

```ts
getPerformanceInterpretation(traces, { scope, domain, statistic? });
selectCaseScope(traces, filter);
getCaseAttributeCatalog(traces);
getScheduleComparison(traces, { measurements });
getFestivalPerformanceReadiness(selectedStageTraces, {
  allStageTraces, allEquipmentTraces, equipmentDeadline
});
planToBeDraft(request);
```

**통계 선택의 additive 변경:** `PerformanceStatistic='mean'|'median'|'max'|'p95'`. getPerformanceInterpretation 옵션에 statistic(default mean), 반환에 statistic/rankingsByStatistic/heatmapScale 추가. 기존 rankings는 **선택한 통계의 순위**다. Map/Summary/Inspector는 동일 measurement의 해당 통계 필드와 scope 전체 척도를 사용해야 한다. 표시필터로 순위/색상 분모를 바꾸지 않는다. Finding.performanceStatistic/performanceMeasurementId를 추가했고 통계가 다른 Finding의 ID도 구분한다. mean 기반 legacy Finding을 median/max 결과처럼 표시하면 안 된다.

**기존 getPerformance의 호환 옵션:** `getPerformance(traces,{includeStatistics:true})`일 때 GapSummary.statistics를 반환한다. 기존 기본 반환은 정확히 보존해 154개 테스트/소비자에 영향을 주지 않는다. 새 해석 API의 raw에는 항상 상세 통계가 있다.

**추가 helper 2개:** `V04ValidationApi`의 getDesignEvaluationStaleReasons 및 validateV04EvidenceSnapshot도 실제 export한다. 전자는 저장 결과를 변경하지 않고 stale 근거를 반환한다. 후자는 **이미 타입이 확인된 내부 계산 DTO**의 일관성 검사다. 외부 임의 JSON의 완전한 schema parser/서명 검증이 아니다.

### Claude 연결 목록

1. adapter EngineApi에 `Partial<V04EngineApi>` 및 helper 사용 시 `Partial<V04ValidationApi>` 추가, capability inventory에 실제 함수명을 추가한다. 현재 namespace spread에는 구현이 있으나 기존 type boundary/inventory에는 아직 새6개가 없다. absent provider는 not_implemented 유지.
2. state/analysis가 getPerformanceInterpretation을 scope/domain/statistic에 따라 호출하고 같은 결과를 getFindings에 전달한다. Performance 화면에서 stage_readiness Finding을 포함한다.
3. Summary의 raw-gap 재정렬과 map의 자체 min/max를 공통 ranking/heatmapScale로 교체한다. 정상 공연 span은 중립색으로 남긴다.
4. Monitor/Design evidence는 metric.evidence.caseMeasurements를 사용한다. 준비시간을 전체 case elapsed로 대체하지 않는다. 평균 breach의 기여사례를 problem cases로 부르지 않는다.
5. Replay identity tuple/index revision 변경 시 내부 variant/window/cursor/playing을 함께 reset하고 advance helper를 고정 anchor·누적 elapsed로 호출한다. 역할 그래프는 roleHandoffs 원본 resourceKey 사용.
6. Audience day는 manifest timezone·scenario-local options.day. getAudienceDays의 completed/rejected와 arrival-day attempts를 분리하고 global filter를 몰래 변경하지 않는다.
7. 필터는 selectCaseScope의 전체 traces를 모든 분석에 공통 전달한다. display-only activity threshold와 scope 필터를 구분한다.
8. To-be planner에 full XML parser의 실제 safety descriptor와 확정 mapping/사용자 대상 operation을 전달한다. planned operations만 복사본에 적용, XML·예외·DI shape/edge·roundtrip 검증 후 명시 preview 승인 → 새 revision. planner의 canAccept는 항상 false다.
9. Design/모델/parameter/input SHA-256 및 snapshot 생성·저장·stale 차단은 UI state에서 수행한다. hash ref만으로 full BPMN simulation을 주장하지 않는다. Evidence 확장은 old envelope에 v04 payload로 추가한다.

## 3. 독립 기대값 및 실제 결과

### Performance와 KPI

| 항목 | 실제 값 | 기대/판정 |
|---|---:|---|
| 독립 service vector [0,2,4,8]분 | mean3.5/median3/max8/p958, n4/cases4 | 일치 |
| 후보 A→B=[2,2,2], C→D=[0,0,9] | mean: C→D=3, median: A→B=2, max/p95: C→D=9 | rank·Finding·scale 일치 |
| Festival 공연 Start→End | 32.1138047138분, n99 | raw 보존/Festival 조사 순위 제외 |
| Handover 완료→Setup 완료 | 9.5244107744분 | inter_event |
| Handover 완료→Setup 시작 | 0.6563973064분 | matched start gap |
| Setup matched service | 8.8680134680분 | 다른 metric family |
| 정시 준비 | 51/99=51.5151515% / 문제48 | 일치 |
| 기술 재점검 / generic 반복 | 11/99 / 1/99 | 정의·분자 유지 |
| 준비 fixture Handover0→Ready10→공연종료60 | 준비10분, refs0/10 | 전체60분과 분리 |

일반 matched gap은 원인이 확인된 queue wait가 아니다. n≥3 후보를 먼저 정렬하고 low support를 뒤에 배치한다. 같은 사례에 여러 관측이 있으면 n과 distinctCaseCount가 다르므로 둘 다 표시한다. n0은 null 통계이며 0분 관측과 구분한다.

### Audience와 readiness

| 범위 | 기대/실제 |
|---|---|
| D1 (KST) attempts/completed/rejected | 280/278/2 |
| D2 | 320/309/11 |
| D1 gate3→4 평균분 / p95분 | 2.023452381→0.454107143 / 5.9→2.1 |
| D2 | 0.719479167→0.11046875 / 2.416666667→0.716666667 |
| 전체 attempts/success | 600/587, 서로 다른 분모 |
| Equipment 요청/연결공연/no-linked Stage | 143/81/18 |
| 모든 장비정시: Stage 정시/지각 | 43/29 |
| 지각장비 있음: Stage 정시/지각 | 2/7 |
| 장비요청 없음: Stage 정시/지각 | 6/12 |

12개 cell(unknown 포함)의 합은 선택 Stage99다. 요청10개가 늦었다는 것과 공연9개에 지각장비가 있었다는 것은 다른 집계다. unknown deadline, filtered-out duplicate Stage, no linked request를 별도 fixture로 확인했다. 연관성만 제공하고 인과·효과를 추론하지 않는다.

### BPMN과 일정

기존 Stage571/Audience1989/Equipment749 관측 전이와 As-is deviation0을 유지했다. Audience To-be는 2종/129회(Ticket Verification→Wristband121, Manual→Wristband8)로 이전 독립 결과와 일치한다. 신규 edge별 evidence의 allowed/not_allowed/skipped 및 unsupported 대조가 통과했다.

명시 schedule fixture는 plan0/actual5→+5분, plan5/actual3→−2분, plan 없음→null/missing_plan. 임의 first/last event나 BPMN 좌표를 계획값으로 사용하지 않는다.

## 4. To-be operation 실제 판정과 안전 경계

| 레버 | 실제 지원 | 확인한 차단/검토 |
|---|---|---|
| Standardize | insert_task_on_safe_flow + 주석/문서 | 조건부/default flow, 새ID 충돌, boundary, mapping 부재, 존재하지 않는 lane 차단 |
| Automate | 명시 승인+low/medium risk의 plain Task/UserTask/ManualTask→ServiceTask | high/미평가는 manual_required, execution/message/data/boundary semantics는 차단 |
| Reallocate | 같은 process의 기존 lane 이동 | 실제 source membership·대상 lane·process 검사, 자동 lane 생성 없음 |
| Simplify | rename_task + append documentation | originalActivity→task mapping 확인, nonblank 이름 |
| Eliminate/Parallelize/Reorder | annotation/documentation 및 manual instructions | 자동 삭제/재배선/AND 생성 operation 없음 |

planner는 동일 요청에 동일 결과를 반환하며 source/request를 변경하지 않는다. actual source descriptor의 duplicate/dangling refs는 RangeError, 사용자의 unsafe operation은 blocked/manual_required로 반환한다. 기존 XML ID 전부(DI 포함)와 새ID 충돌을 검사하고 생성 ID는 ASCII XML-safe 형식으로 제한한다. 최종 semantic 보존·reachability·DI·roundtrip·현재 source hash는 UI preview에서 다시 검증해야 한다.

실제 `public/bpmn/stage_as_is.bpmn`을 Python 표준 XML parser로 읽어 전체 process/task/flow/lane/message/data descriptor를 추출한 임시 호출도 수행했다. `Process_StageAsIs`, `Flow_S07: Gw_LineCheckMerge→Task_TechnicalCheck`, `Lane_FOH` 앞의 **Standard Checklist UserTask 삽입은 planned/structural_change**를 반환했고 canAccept=false였다. 새 task/flow ID가 원본에 없음을 contract test도 확인한다. 이는 실제 XML 변경·bpmn-js 편집·브라우저 승인까지 수행했다는 뜻이 아니다. Automate·Reallocate·Simplify는 독립 descriptor에서 planned를 확인했다.

## 5. 테스트·데이터 검증

### TypeScript

`npx tsc --noEmit`: **PASS**, src/tests 전체. 기존154개 tests/negative type examples 유지.

### npm test

`npm test`: **17 files / 180 tests PASS**. 신규 `tests/v04/runtime.test.ts` 26개. 실제 함수 호출·통계 선택에 따라 바뀌는 순위·Finding/coverage·case evidence·whole trace 및 attr 정책·schedule·planner 허용/차단·Festival 원본·CSV/XES·BPMN 관계·readiness unknown/ambiguous·lifecycle stale/Evidence 검사 포함. 기존 assertions를 삭제/완화하지 않았다.

### npm run build

**PASS**, Vite8.4.0/Node24.15.0. 1,111 modules, main JS1,361.64kB/gzip402.71kB. 기존500kB chunk 경고 유지. 신규 의존성/설정 변경 없음.

### 실제 Festival·CSV/XES·독립 Python

- Vitest에서 전체 실제 CSV/XES의 이벤트 provenance를 event_id로 대응한 뒤 세 process의 신규 Performance interpretation·KPI 측정근거·필터 결과를 정확 비교: PASS.
- Phase0의 임시 Node 검증 묶음을 현재 엔진으로 다시 번들링·실행: **99/99 PASS**. 기존 core/queue/BPMN/role/day/drift/수치 등 유지.
- 새 KPI evidence가 상대 process의 refs를 포함하므로 검증 harness의 단순 sourceOrder 일괄변환은 처음 2개 parity 비교에서 실패했다. full-dataset case+timestamp 대응(본 자산은 case 내 동률 없음)으로 상대 프로세스 출처까지 맞춰 재검증했다. 제품의 원본 행번호를 바꿔 통과시킨 것이 아니다. 동률의 sourceOrder 의미는 기존 fixture로 유지한다.
- `python3 scripts/festival/validate_festival_logs.py --root /private/tmp/processpilot-v04-audit/assets`: **23/23 PASS**, seed 재생성 포함. 보고서를 쓰는 validator는 임시 자산 사본에서 실행해 기존 증거/원본을 보존했다.
- 실제 Stage descriptor의 Checklist proposal: PASS. 원본 XML 변경 없음.

임시 파일은 `/private/tmp/processpilot-v04-audit/`에 있고 영구 저장을 전제하지 않는다. 핵심 runtime fixture와 원본 Festival 검증은 저장소 tests에 남겼다. 브라우저·배포·다운로드의 최종 검증은 Claude 통합 후 별도다.

## 6. 변경 파일

새 엔진: `performance-interpretation.ts`, `statistics.ts`, `v04-validation.ts`, `case-filters.ts`, `schedule.ts`, `performance-readiness.ts`, `tobe-planner.ts`, `lifecycle-validation.ts`.

확장 엔진: `performance.ts`, `findings.ts`, `metrics.ts`, `kpis.ts`, `festival-kpis.ts`, `history.ts`, `audience-days.ts`, `bpmn-comparison.ts`, `index.ts`.

공통 타입: `src/contracts.ts`, `src/v04-contracts.ts`. 계약: `docs/V04_CONTRACT.md` §16. 테스트: `tests/v04/runtime.test.ts`. 보고서: 본 파일. 기존 `src/v03-contracts.ts`의 Checkpoint 선언은 그대로 사용한다.

## 7. 병합 후 인수조건·남은 한계

엔진의 새6개 함수와 기존 확장 DTO는 병합 가능하다. **화면 전체 완료/최종 배포 GO는 아직 아니다.** Claude가 새 capability를 연결하고 같은 interpretation/statistic/scope를 Summary·Map·Finding·Inspector·Export에 소비해야 한다. Replay UI 내부 상태 초기화와 역할 그래프도 기존 API가 있다는 이유로 자동 완성되지 않는다.

To-be planner는 순수 operation 제안이며 XML 변환·native Modeler·preview 검사·명시 승인·revision 저장은 Claude 소유 범위다. validator는 UI가 보고한 checks와 identity를 비교할 뿐 실제 XML의 soundness나 서명을 보증하지 않는다. Event logs에서 자동화 효과·서비스 단축률·인력비·실현율을 추정하지 않는다.

Whole-case filter와 schedule은 정규화된 입력을 전제로 한다. CSV 파일 크기·대규모 그래프의 브라우저 성능은 별도 시험 대상이다. shift 파일의 UI import·실제 자원 이용률 연결은 여전히 별도 기능이며 본 엔진 결과를 전체 업무 활용률로 과장하지 않는다. full BPMN execution/Express network/Stage 일정 optimizer/formal conformance는 구현하지 않았다.

최종 인수: 승인 계약 및 §16 additive 사항을 Claude와 동기화 → 실제 scope/statistic 전환 → D1/D2 비교·프로세스 변경 Replay → checklist/retype/lane/rename preview·취소/승인·원본 hash·DI roundtrip → JSON/CSV 실제 파일 검사 → production preview → 학생 병합/배포 후 공개 URL 확인. 학생이 Git 작업과 배포를 담당한다.
