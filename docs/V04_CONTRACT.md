# ProcessPilot v0.4 공통 계약 — Checkpoint 1

2026-12-12 KST · 기준 `a65e582318bb2d46727ae59826ef3043f3b5a9db` · `feat/v04-engine`

**이 문서는 엔진·Claude UI의 후속 구현 기준이다. Checkpoint는 타입·계약 확정 단계이며 신규 P0/P1 기능 구현 완료를 뜻하지 않는다.** 학생에게 보고 후 작업을 일시 중단한다. 학생의 commit 및 Claude worktree 병합 뒤 명시적 재개 지시에 따라 구현한다. Git commit/push/merge/배포는 학생 담당이다.

정의의 실제 TypeScript 원본은 [v04-contracts.ts](../src/v04-contracts.ts), 기존 additive 필드는 [contracts.ts](../src/contracts.ts), [v03-contracts.ts](../src/v03-contracts.ts)다. 기존 서명·필드·단위·계산 의미는 유지한다. 이 문서와 타입이 불일치하면 임의 구현하지 말고 계약을 정정한 뒤 양쪽이 같은 버전을 사용한다.

## 1. 요청·검수 자료 적용 범위와 소유권

최신 사용자 요청의 **“Checkpoint 보고 후 일시 중단”**을 첨부 개발 본문의 전체 구현 지시보다 우선한다. 첨부 본문의 P0/P1 전체 항목은 승인된 **후속 범위**로 유지하며 P2로 조용히 내리지 않는다. [엔진 감사](../reports/evidence/v04-engine-audit.md) 및 `/Users/minseo/Desktop/processpilot-v04-ui/reports/evidence/v04-ui-audit.md`는 관측 근거와 설계 제안이다. UI 감사의 자동 삭제/AND 생성/순서 교환 제안은 채택하지 않는다. 후속 개발 요청의 더 구체적인 최소 operation(주석·설명·안전한 task 삽입·ServiceTask 전환·기존 lane 이동·rename)을 계약으로 확정한다.

UI 감사에서 번역기와 유사한 DOM 변경을 모의했을 때 removeChild/insertBefore가 재현됐다는 증거를 추가로 확인했다. 실제 Chrome 자동번역은 미검증이다. 이는 Claude의 UI DOM/번역 대응 및 브라우저 회귀 항목이며 엔진 알고리즘 변경 사유가 아니다. 영어/한국어 전환, XML 영구 저장, 토스트/레이아웃 변경은 이 공통 계약 Checkpoint에서 구현하지 않는다.

| 소유 | 파일/작업 |
|---|---|
| Codex | `src/engine/`, `src/contracts.ts`, `src/v03-contracts.ts`, `src/v04-contracts.ts`, 엔진/계약 tests, 이 문서 |
| Claude | `src/adapters/engineAdapter.ts`, `src/state/`, React pages/components, XML 파싱·bpmn-js 변환·preview/승인·revision UI, snapshot 수집·Export UI, 브라우저 tests |
| 학생 | Checkpoint commit·Claude worktree 병합·재개, 최종 통합·배포 |

이번 Checkpoint에서는 Claude 소유 파일, 런타임 엔진, Festival CSV/XES/As-is BPMN/seed를 변경하지 않는다. 공통 타입의 추가는 런타임 동작을 바꾸지 않는다.

## 2. 런타임 가용성과 API 연결

### 2.1 현재 가용한 API

현재 엔진의 기존 12 core 및 v0.3 분석 API는 그대로 유지된다. `getResourceAnalysis().roleHandoffs`, `getAudienceDays`, `compareAudienceGates`, `getFestivalReadinessLinks`, `getBpmnComparison`, `extractQueueInputs/compareQueues`, `getHistoricalTrends/getCaseThroughput/getTransitionDrift`를 재사용한다.

`advanceReplayCursor`는 이미 `engine/index.ts`에서 export되고 기존 RC test도 있다. 이번에 **V03EngineApi에 기존 서명만 추가**했다. 현재 `EngineApi = CoreEngineApi & Partial<V03EngineApi>`와 `realEngine = {...engine}`를 통해 typed `callEngine` 호출이 가능하다. Claude는 후속에 `V03_FUNCTIONS` 목록에도 이름을 추가하고 timer에서 소비한다. Checkpoint에서는 adapter inventory/UI를 수정하지 않았다.

```ts
advanceReplayCursor(
  window: EventWindow,
  anchorMs: number,
  elapsedMs: number,
  speedMinutesPerSecond: number,
): ReplayPlaybackPosition; // { cursorMs, ended }
```

### 2.2 신규 타입 계약만 확정한 API

아래 **6개 함수는 이번에 runtime export/stub을 만들지 않는다.** 선언이 존재해도 capability가 존재하지 않는다. 구현·독립 fixture 검증·실제 export가 완료되는 시점에만 사용 가능해진다.

```ts
interface V04EngineApi {
  getPerformanceInterpretation(
    traces: readonly Trace[],
    options: { scope: AnalysisScope; domain: PerformanceDomain },
  ): PerformanceInterpretation;
  selectCaseScope(traces: readonly Trace[], filter: WholeCaseFilter): CaseScopeSelection;
  getCaseAttributeCatalog(traces: readonly Trace[]): CaseAttributeCatalog;
  getFestivalPerformanceReadiness(
    selectedStageTraces: readonly Trace[], options: FestivalPerformanceReadinessOptions,
  ): FestivalPerformanceReadinessAnalysis;
  getScheduleComparison(traces: readonly Trace[], options: ScheduleComparisonOptions): ScheduleComparison;
  planToBeDraft(request: ToBeDraftRequest): ToBeDraftProposal;
}
```

Claude 후속 연결: `EngineApi = CoreEngineApi & Partial<V03EngineApi> & Partial<V04EngineApi>`, `V04_FUNCTIONS: readonly (keyof V04EngineApi)[]`에 위 6개 이름을 넣는다. 기존 `callEngine`의 absent→`not_implemented`를 유지한다. `realEngine` spread는 실제 구현된 export만 포함한다. 타입 캐스팅·상수·임시 계산으로 available을 만들지 않는다. 기존 fixture provider는 새 함수를 생략할 수 있다.

### 2.3 기존 DTO의 additive 확장

| 기존 DTO | 이번에 선언한 optional 필드 | 후속 producer |
|---|---|---|
| `GapSummary` | `statistics?: DurationStatistics` | `getPerformance`의 해당 실제 관측 벡터 |
| `Metric` | `evidence?: MetricEvidence` | `getKPIs`와 case metric producer |
| `FindingAnalysis` | `performanceInterpretation?: PerformanceInterpretation` | caller가 §3 결과 전달, `getFindings`가 소비 |
| `AudienceDay` | `rejectedCount?: number`, `rejectedCaseKeys?: CaseKey[]` | 기존 `getAudienceDays`의 outcome 날짜 집계 |
| `BpmnComparison` | `observedTransitions?: BpmnObservedTransition[]`, `allowedTaskRelations?: {fromTaskId,toTaskId}[]` | 기존 `getBpmnComparison` |

이 필드들은 **현재 runtime에서는 아직 미제공**이다. absent를 0/성공으로 해석하지 않는다. 구현 시 원래 DTO 값은 유지하고 확장값을 추가한다. 기존 `getFindings` legacy 호출은 기존 정책을 유지한다. 새 해석 결과를 전달한 호출만 명시 domain·공통 ranking을 사용한다.

## 3. Performance interpretation 및 통계

### 3.1 입력·단위·통계

`PerformanceDomain = {kind:'generic'} | {kind:'festival_stage'}`. dataset의 명시 Festival flag와 선택 `stage`에 따라 caller가 선택한다. 파일명·activity 이름·KPI 존재로 **신규 해석 API의 domain을 추론하지 않는다**. `festival_stage`와 stage 이외 traces/scope 조합은 RangeError다.

`PerformanceInterpretation`은 `scope/domain/ruleVersion='v04-performance-1'/raw/measurements/rankings`를 반환한다. raw는 원본 `PerformanceAnalysis` 전체다. 원본 DFG나 공연시간을 삭제하지 않는다. `measurements`는 transition마다 inter_event/matched_gap 두 종류, 발견 activity마다 service 한 종류를 제공한다. 관측이 없는 종류도 n=0 row를 반환해 0분과 구분한다.

| measurement 필드 | 의미 |
|---|---|
| `id` | `JSON.stringify([metricType,from,to ?? null])`, scope 내 stable·UI에서 opaque 취급 |
| `metricType/from/to` | 기존 세 metric family, service의 `to`는 null |
| `meaning` | `inter_event_interval`, `matched_start_gap`, `matched_service_time`, `recorded_performance_span` |
| `definition` | 실제 관측 구간과 분모를 설명하는 원문 |
| `statistics` | `unit:'min'`, `n`, `distinctCaseCount`, `meanMin/medianMin/maxMin/p95Min` |
| `coverage` | `eligible/measured/overlapCount/missingCount`, 모두 발생 횟수 |
| `caseKeys` | 실제 측정값에 기여한 고유 사례, 처음 기여 순서 |
| `support` | n=0 unavailable, 1–2 low, ≥3 sufficient; 고유 case 수는 별도로 표시 |
| `investigation` | eligible boolean 및 아래 고정 reason |

통계는 **원래 metric의 관측 벡터**에서 계산한다. 정렬값 x(1)…x(n), mean=합/n, 홀수 median=가운데, 짝수 median=가운데 둘의 산술평균, max=x(n), **p95=x(ceil(0.95*n))**. n=0이면 네 통계 모두 null, distinctCaseCount=0, caseKeys=[]다. 0분 관측은 유효하며 n에 포함한다. 중간 반올림 없음. 원본 milliseconds 정밀도로 계산하고 마지막에 분으로 변환한다.

coverage: inter_event의 eligible=DFG edge count, measured=동일 count, overlap/missing=0. matched_gap의 eligible=DFG edge count, measured=비음수 유효 gap 수, overlap=유효 pair이지만 이전 completion보다 start가 이른 수, missing=eligible−measured−overlap. service의 eligible=해당 발견 activity occurrence 수, measured=valid paired interval 수, overlap=0, missing=eligible−measured. service interval은 다른 활동과 겹쳐도 측정 가능하다.

### 3.2 해석·순위·Map 일치

- generic inter_event는 `recorded_interval_only`, eligible=true인 **긴 관측 간격 후보**다. 확정 대기/원인/병목으로 표현하지 않는다.
- matched_gap은 `matched_start_gap_candidate`, service는 `service_duration_review`. 두 경우에도 실제 대기 원인/효과를 추론하지 않는다.
- Festival Stage의 정확한 `Performance Start→Performance End` inter_event는 `recorded_performance_span`, eligible=false, reason=`normal_performance_span`이다. “expected”는 정상 업무 의미이며 계획 공연시간 대비 준수 판정이라는 뜻이 아니다.
- 다른 Performance Start/End marker 관련 row도 eligible=false, `performance_marker_context`. raw/Inspector에서는 보존한다. `Stage Ready→Performance Start`를 자동 지연으로 부르지 않는다. 예정 시각 비교는 §8의 별도 schedule이다.
- n=0은 false/`no_observations`다.
- `rankings.inter_event/matched_gap/service`는 eligible이고 n>0인 measurement ID만 포함한다. sufficient 묶음 먼저, 그 안에서 mean 내림차순→n 내림차순→id 사전순; 이어 low 묶음 동일 정렬. 의미가 다른 세 ranking을 합치지 않는다. 각 순위는 **전체 scope**에서 계산하며 display filter로 바꾸지 않는다.
- Finding, Summary, Map, Inspector, Export는 동일 `PerformanceInterpretation`을 소비한다. raw gap을 UI에서 다시 순위화하지 않는다. heatmap은 선택 metric의 eligible measurement 전체 min/max를 사용하고 정상 공연은 중립색·별도 legend로 표시한다. display filter로 색상 분모를 바꾸지 않는다. 단일 값이면 중간색, 측정 없음은 no data다.
- 후속 `getFindings`는 받은 `performanceInterpretation.scope/raw/domain`과 실제 analysis의 일치 여부를 검사한다. 불일치는 RangeError. slow transition은 해당 ranking의 첫 후보를 사용하고 low support를 그대로 표시한다. service는 별도 검토 목록이며 기존 slow_transition edge 의미를 바꾸지 않는다.
- Performance Finding UI는 `stage_readiness`를 포함한다. readiness의 48개 problem cases와 평균 준비시간의 contributors를 혼동하지 않는다.

실제 Festival 독립 기대값(기존 검수 실행값, 신규 해석 runtime의 실행 결과 아님):

| measurement | meanMin | n/고유 사례 | 해석 |
|---|---:|---:|---|
| 공연 Start→End | 32.1138047138 | 99/99 | raw 보존, Festival ranking 제외 |
| Handover 완료→Setup 완료 | 9.5244107744 | 99/99 | inter_event |
| Handover 완료→Setup 시작 | 0.6563973064 | 99/99 | matched_gap |
| Setup 시작→완료 | 8.8680134680 | 99/99 | service |
| Recheck→Troubleshooting 시작 gap | 0.8416666667 | 2/1 | low, 지원된 후보 뒤 |

독립 신규 fixture: 값 `[0,2,4,8]`분은 n=4, mean=3.5, median=3, max=8, p95=8. `[2]`는 네 통계=2/low, `[]`는 모두 null/unavailable. 원래 서비스 1분/9분을 각각 n=1/9로 요약해 평균 5분으로 재평균하는 구현을 금지한다. 세 family에 대해 별도 벡터와 coverage fixture를 후속 추가한다.

분류 반환 예시(실측 통계는 위 표 참조; 전체 row의 일부):

```ts
const classification = {
  id: '["inter_event","Performance Start","Performance End"]',
  metricType: 'inter_event', from: 'Performance Start', to: 'Performance End',
  meaning: 'recorded_performance_span',
  investigation: { eligible:false, reason:'normal_performance_span' }
} satisfies Pick<PerformanceMeasurement, 'id' | 'metricType' | 'from' | 'to' | 'meaning' | 'investigation'>;
```

아직 실행하지 않은 Festival median/max/p95를 임의 값으로 채우지 않는다. 완전한 통계 fixture 예시는 위 `[0,2,4,8]`이다.

소비: `state/analysis.tsx`에서 scope별 계산·Finding 전달, `analysis/summary.tsx`, `AnalysisPage.tsx` map·필터, `analysis/inspector.tsx`, `ExportPage.tsx`.

## 4. Replay scope 및 상태 초기화

`ReplayScopeIdentity`는 순서 고정 tuple:

```ts
readonly [datasetId, provider, processKey, analysisFilterFingerprint,
          completionDefinitionKey, indexRevision]
```

`completionDefinitionKey = JSON.stringify([...uniqueCompletionLabels].sort())`, 미설정은 `'null'`. `indexRevision`은 UI 메모리에서 index 재생성마다 증가하는 양의 safe integer이며 저장된 timestamp를 대신 쓰지 않는다. dataset/filter/index가 다르면 관측 시작·끝이 같아도 다른 identity다. `JSON.stringify(identity)`가 바뀌면 내부 variant='all', win=새 observationWindow, cursor=start, playing=false, frame=null로 한 번에 초기화한다. 빈 index는 no events다. 기존 부모 `variantId`와 ReplayBar 내부 variant는 별개이므로 내부도 reset한다.

advance는 고정 `anchorMs` + `performance.now()-wallStart` 누적값으로 계산한다. speed 단위는 로그 분/실시간 초, elapsed는 wall-clock ms. 시작·resume·speed 변경·seek·window 변경에서 최근 cursor로 재앵커링한다. window 변경과 seek는 먼저 pause. cursor는 safe integer `[startMs,endMs)`, 종료는 `endMs-1`. helper가 종료 시각에서 `ended:true`를 반환하면 interval 정리/playing false. range 입력은 초·밀리초를 보존한다.

독립 예: window `[0,100001)`, anchor=0, elapsed=100.001ms, speed=10 → `{cursorMs:60000,ended:false}`. 충분한 elapsed면 `{cursorMs:100000,ended:true}`. frame의 실제 관측/active/completed/not-yet-observed 의미는 V03 유지. window 시작 전에 활성인 case도 포함한다. BPMN token 실행·임의 이동/대기 상태를 만들지 않는다.

후속 인수: play/pause/resume/speed/seek/range/end/restart, Stage variant 선택 후 Audience 전환, 동일 extent dataset 교체, filter/terminal 변경, rewind. 소비: `analysis/modes.tsx`, `AnalysisPage.tsx` scope key, adapter capability, Export에는 현재 replay scope/window/variant 설정이 필요하면 UI snapshot으로 기록하되 원본 replay index 전체는 저장하지 않는다.

## 5. 데이터 범위 필터와 표시 필터

### 5.1 WholeCaseFilter

`selectCaseScope`는 같은 dataset/process의 traces만 받는다. 입력을 변경하지 않고 **전체 Trace 객체**를 선택한다. 필드: `caseKeys`, `caseIds`, `firstEventWindow`, `variantIds`, `attributes`. clauses는 AND, 각 값 배열 내부는 OR. undefined=제한 없음, 빈 case/variant/value 목록=0선택. 빈 `attributes:[]`=추가 predicate 없음. caseId 대소문자/선행0을 유지하며 exact 비교한다. variant는 `JSON.stringify(trace.sequence.map(e=>e.activity))`, 빈 시퀀스는 지정 variant에 매치하지 않는다. date는 첫 accepted event의 **half-open UTC window**다.

기존 v0.3 전역 `dateFrom/dateTo`의 inclusive 의미는 바꾸지 않는다. Claude는 기존 controls를 별도 legacy scope로 유지하거나, v0.4로 전환할 때 원래 end instant+1ms로 adapter 변환하여 같은 사례를 보존한다. UI의 선택 일자 끝은 다음날 local midnight exclusive로 변환한다. `23:59:59` 문자열로 자르면 안 된다.

attribute는 실제 `EventRow.attrs[field]`다. 원문을 trim한 문자열을 비교하며 blank/키 부재는 missing, 값이나 속성을 추측·생성하지 않는다.

| policy | values 매치 | missing 매치 |
|---|---|---|
| constant | 모든 raw event에 nonblank 값이 있고 유일 값이 1개이며 목록에 있음 | 모든 raw event가 missing |
| any | 적어도 한 raw event의 nonblank 값이 목록에 있음 | 적어도 한 raw event가 missing |
| all | 모든 raw event가 nonblank이고 각 값이 목록에 있음 | 모든 raw event가 missing |

Gate ID처럼 검표 이벤트에만 있는 필드는 constant가 아니라 any 정책을 명시해 선택한다. A→B→C의 B만 숨기거나 속성 매치해도 trace 안 B를 삭제하여 A→C를 만들지 않는다.

`getCaseAttributeCatalog`의 fields는 사전순, values도 사전순이다. case는 constant(전 행 동일 nonblank), missing(전 행 blank), mixed(그 외) 중 하나. 세 count 합은 totalCases. `values.caseCount`는 해당 nonblank 값이 한 번이라도 있는 고유 사례 수라 합이 totalCases를 넘을 수 있다. UI는 mixed 필드를 case-constant로 표시하지 않는다.

반환 `CaseScopeSelection`의 traces는 ephemeral reference이며 selected/excludedCaseKeys는 원래 입력 순서다. `filterKey`는 정규화된 JSON, hash가 아니다. 고정 순서 `["v04-case-filter-1",caseKeys??null,caseIds??null,window??null,variantIds??null,attributes]`로 serialize한다. 집합 배열은 sort/deduplicate, attributes는 `[field,policy,kind,sortedValues]`를 직렬화한 값으로 정렬·중복 제거한다. 없는 window=null, window는 `[startMs,endMs]`. empty attributes와 absent는 []로 같게 한다. 나머지 absent와 []는 다른 의미다.

기존 filter만 있을 때는 기존 workspace fingerprint 유지. 추가 v0.4 clause가 있을 때만 `fingerprint(JSON.stringify(['v04-scope-1',legacyFilterFingerprint,filterKey]))`를 사용해 새 workspace로 분리한다. provider는 기존 workspace key에 별도 포함한다. 필터 제거 시 예전 workspace가 복원될 수 있으며 기존 records를 덮어쓰지 않는다. selected traces로 KPI/Finding/Replay/Model/Monitor/Export 전부 재계산한다.

fixture: C1 A→B→C, attrs gate=[G1,blank,G2], ticket=[vip,vip,vip]. C2 A→C, gate=[G2,G2], ticket=[general,general]. `gate any G1`은 C1 전체, `constant G2`는 C2만, `ticket vip`는 C1 전체, caseKeys=[]는 0개다. constant/mixed 판정과 결측 정책을 각각 검증한다.

### 5.2 ActivityDisplayFilter

`minActivityCount/minEdgeCount`는 양의 정수. `SelectActivityDisplay`는 **Claude 표시 helper의 공통 서명**이며 엔진 신규 capability가 아니다. n.count≥minActivityCount인 activity와 양끝 visible이고 edge.count≥minEdgeCount인 기존 edge만 표시한다. `hiddenActivityCount/hiddenEdgeCount`는 원본 전체 대비 차이, 새 연결선 없음. Start/End 보조선 수는 별도 UI label로 표시한다. 이 필터는 selected traces, stats, rank, KPI, scope fingerprint, Export 분석값을 바꾸지 않는다.

## 6. KPI evidence 및 Rework

`Metric.evidence?: MetricEvidence`는 기존 `caseKeys/problemCaseKeys/n/eligible/value`와 일치하는 확장이다. 평균형 KPI의 primaryKind는 `metric_contributors`, 이진 비율/건수는 `numerator_cases`. aggregate resource/throughput처럼 개별 measurement가 없는 경우 `measurementAvailability='not_case_attributable'`, `caseMeasurements=[]`이며 해당 사실을 명시한다. primaryKind는 실제 contributing case가 있으면 contributors, 없으면 unavailable이다.

| 필드 | 정책 |
|---|---|
| `eligibleCaseKeys` | 실제 해당 KPI 후보 모집단; case로 정의할 수 없는 resource 분모는 null |
| `contributorCaseKeys` | 유효한 관측에 기여한 사례(이진 0도 포함) |
| `numeratorCaseKeys` | 이진 positive 사례, 평균 등에는 null |
| `problemCaseKeys.min/max` | 기존 방향별 집합 그대로. 평균·일반 집계에는 null |
| `missingCases` | 후보 중 유효한 관측 없는 사례와 이유. case 분모일 때 contributors와 합쳐 eligible을 구성 |
| `caseMeasurements` | 관측 가능 KPI는 후보당 1행. `caseKey/value/unit/definition/start/end/deadlineMs/unavailableReason` |

case measurement의 start/end는 같은 측정의 원본 refs다. 준비시간에는 첫 Handover start와 Stage Ready, 전체 case 마지막 공연 종료를 넣지 않는다. 이진 비율의 case value는 `0/1`, unit=`indicator`, aggregate unit은 `%`. 관측 못한 case는 value=null + reason + 없는 ref=null. 원인이 다른 결측을 0으로 채우지 않는다. deadline이 있는 측정은 실제 deadlineMs, 없으면 null. mean target breach는 contributors이며 **case 값이 aggregate 목표보다 크다는 이유로 problem_cases를 만들지 않는다.** 개별 임계값 분석은 별도 명시한 기능이 필요하다.

예: C1 준비 10분, C2 30분, 목표 평균 ≤15 → metric=20분/off target, contributors=[C1,C2], numerator=null, problem min/max=null. evidence table은 각각 10/30 **준비분**이다. missing C3가 추가되면 eligible=3,n=2, missing=[C3]이며 0분으로 평균을 낮추지 않는다. Stage on_time은 value=51/99×100, numerator=정시51, problem.min=지각48. stage process에서 linked equipment KPI가 나올 때 eligibleCaseKeys는 장비143개이며 Stage99개로 라벨하지 않는다.

Rework 정의 유지: Stage 기술 재점검은 11/99(11.111111%), generic same activity repeat는 1/99(1.010101%). `occurrenceCount`는 전체 발생, `extraOccurrenceCount`는 각 case의 `max(0,count−1)` 합. Technical Recheck 13회 중 추가 반복 2회/1사례, Troubleshooting도 동일; 전체 추가 합 4. UI의 지도 규칙 선택은 표시 전용이며 서로 다른 KPI를 덮어쓰지 않는다.

소비: `getKPIs` producer, Monitor case drilldown, Design evidence/target, Finding `evidenceKind`, Rework 패널, Export. UI는 `targetEvidence`/Finding의 problem/contributors 구분을 우선하며 legacy evidence 부재 시 “측정 근거”로 중립 표기한다.

## 7. 기존 역할·Audience API 소비

### 7.1 역할별 Hand-over

신규 엔진 API 없음. `getResourceAnalysis(traces).roleHandoffs`의 `roles/handoffs/withinRoleCount/crossRoleCount/unclassifiedCount`를 그대로 소비한다. 각 역할 edge의 `observations`는 두 `HandoffEndpoint`를 가진다. `resourceKey`는 opaque engine key이고 `resourceLabel/resourceId`는 표시·원본 근거다. case path highlight도 표시명으로 key를 재생성하지 않는다.

Stage 기준 33개 개인/72방향쌍/375회, 역할5개/10방향쌍/동일역할2+교차373+미분류0=375. 양쪽 role이 known인 handoff만 role edges에 있고, 한쪽 unknown은 개인집계에 남으며 unclassifiedCount에만 포함된다. roleHandoffs가 없는 구버전/전체 역할 미상에서는 실제 role graph를 만들지 않는다. 자원 focus와 역할 aggregate는 별도 토글/legend다. 소비: `AnalysisPage`, `analysis/graphs`, Inspector, evidence.resources.

### 7.2 날짜별 Audience

기존 `getAudienceDays(traces,timeZone)` 및 `compareAudienceGates(traces,{day?,service,baselineGates,candidateGates,assumeOneQualifiedWorkerPerGate})`를 사용한다. `day={date:'YYYY-MM-DD',timeZone}`는 scenario-local 설정이다. 전역 case filter를 쓰거나 바꾸지 않고, **현재 global scope가 이미 선택한 audience traces의 부분집합**에서 arrival 날짜를 선택한다. 전체 dataset으로 reset해 global filter를 몰래 무시하지 않는다. 입력 scope와 day를 snapshot에 둘 다 저장한다.

timezone은 dataset metadata의 IANA 값, missing이면 사용자 지정 전 일별 분석 unavailable. browser timezone을 dataset timezone으로 가정하지 않는다. arrival 날짜의 attempt와 outcome 날짜의 completed/rejected는 별개다. 자정 crossing은 예: D1 23:59 arrival, D2 00:01 complete → D1 attempts1/completed0, D2 attempts0/completed1. D2 completion을 D1 성공으로 옮기지 않는다. outcome unknown이면 성공/거절 모두 세지 않는다.

`AudienceDay.rejectedCount/rejectedCaseKeys`는 후속 additive producer가 outcome 날짜에 채운다. 과거 DTO에서 누락이면 `attemptCount−completedCount`로 거절을 추측하지 않는다. 일별 관측 window 내 completed=0도 보존한다. 이벤트가 전혀 없는 날을 운영 중 0 처리량으로 생성하지 않는다. 기존 civil-hour DTO는 DST 반복 시간대를 하나의 현지 hour label로 합치므로 실제 elapsed-hour capacity로 해석하지 않는다.

| date (Asia/Seoul) | attempt/completed/rejected | 3→4 gate mean min | p95 min |
|---|---|---|---|
| 2026-08-07 | 280/278/2 | 2.023452381→0.454107143 | 5.9→2.1 |
| 2026-08-08 | 320/309/11 | 0.719479167→0.11046875 | 2.416666667→0.716666667 |

전체 600은 시도, 성공587/거절13이다. 전 기간 모델 mean 1.328→0.270833333분, finish1558.85분/throughput23.093947건/h에는 야간이 들어간다. 운영 capacity 비교는 일별 결과로 한다. 이 데이터에서 3/4의 finish/throughput은 같고 대기만 달라진다.

`AudienceGateSnapshot`에는 id/revision/createdAt, global scope/provider, **options/day/timeZone**, inputFingerprint, `result:AudienceGateComparison`을 보존한다. D1/D2를 같은 workspace에서 비교해도 원래 day/input/definition을 유지한다. 두 날짜의 결과를 동일 arrivals 실험처럼 부르지 않는다. options.day.timeZone과 snapshot.timeZone이 다르면 잘못된 snapshot이다. global filter/parameter/day 변경 후 기존 snapshot은 history로 남고 “현재 결과”는 stale다. 소비: `FestivalPage`, `RefinePage`, snapshot/state, Export.

## 8. Plan vs Reality 확장

### 8.1 BPMN mapping·인접 관계

기존 `getBpmnComparison`에 optional 결과만 추가한다. `mapping`의 exact/사용자 매핑/미매핑/중복/제외와 referenceOnlyTaskIds는 그대로다.

`observedTransitions`는 DFG edge마다 `{from,to,count,caseKeys,fromTaskId,toTaskId,status,reason}`. 지원 구조에서 양쪽 mapping이 있으면 allowed/not_allowed, 한쪽 미매핑이면 skipped 및 unmapped_source/destination/both. 구조 자체 unsupported이면 모든 row를 unsupported로 하고 기존 unsupported_elements/structure reason을 사용한다. mapping은 계속 표시한다. `allowedTaskRelations`는 지원 구조에서 silent XOR/start/end를 통과한 reference의 직접 task adjacency 전체, 순서 task ID 사전순, 미지원은 필드 absent. supported에서 없음은 []다.

실제 네 모델 기대: Stage 571/0, Audience As-is1989/0, Equipment749/0, Audience To-be1989/129(2종). To-be not_allowed는 TV→Wristband121 + Manual→Wristband8이며 과거 로그와 개선 모델의 차이이지 실제 위반·효과가 아니다. C1 A→B인 로그와 A→XOR→B/C reference는 allowed count1, 같은 reference의 B→A 대조는 not_allowed1, mapping 없는 Z→B는 skipped1. full fitness/precision/alignment/token conformance는 구현 범위에 없다.

### 8.2 명시 일정 비교

새 `getScheduleComparison(traces,{measurements:[{id,plannedAttribute,actualActivity,actualLifecycle}]})`만이 명시한 planned timestamp와 실제 marker를 비교한다. plannedAttribute는 case raw attrs의 nonblank 값들을 strict parseTimestamp로 파싱하여 **동일 instant 한 개**일 때 유효(다른 표현의 같은 instant는 같음). 전부 missing/상충/invalid를 구분한다. actual은 지정 활동과 lifecycle(또는 complete_or_point)의 첫 event by timestamp/sourceOrder다. guess·BPMN DI 좌표·case last 대체 없음.

row의 plannedMs/actual/deltaMin은 없는 쪽 null, reason 우선순위 missing_plan→invalid_plan→conflicting_plan→missing_actual. 양쪽 유효면 delta=(actual−planned)/60000, 양수 지각/음수 조기/동일0. ref가 start냐 complete냐에 따라 이름도 바꿔야 한다. 예: scheduled_start=12:00, Performance Start=12:05 → +5분, Stage Ready=11:58 비교를 별도 지정하면 −2분. 계획된 완료 속성이 없으면 완료 비교 N/A. 소비: Model/Monitor 계획 대비 표·case evidence·Export.schedule.

## 9. Stage–Equipment 공연 단위 집계

신규 `getFestivalPerformanceReadiness(selectedStageTraces, {allStageTraces,allEquipmentTraces,equipmentDeadline})`는 선택된 Stage 사례당 한 row를 반환한다. 모든 입력은 같은 dataset, allStage/Equipment는 각각 해당 process만. selected는 allStage의 caseKey/event revision과 동일해야 한다. 선택 Stage의 global scope만 줄이고 상대 후보는 전체 dataset에서 찾는다. 이는 기존 `getFestivalReadinessLinks`를 재사용하는 aggregate이며 raw traces를 합치지 않는다.

축제+공연 키는 case 내 유일한 두 nonblank 속성으로 정한다. allStage에 duplicate key가 있으면 선택 밖 duplicate도 ambiguous다. missing/ambiguous는 해당 row의 identityStatus와 equipmentState=unknown, 임의 할당 없음. unambiguous 요청별 link와 deadline 판정을 재사용한다.

유효 unique Stage row의 equipmentState: linked request0 → no_linked_requests; 하나라도 late → late(unknownCount도 별도 보존); late0이고 unknown>0 → unknown; 모든 요청 known onTime → all_on_time. `requestCount = onTimeRequestCount+lateRequestCount+unknownRequestCount`, `equipmentCaseKeys` unique, linkedRequestCount는 선택 공연에 유일 연결된 요청 합이다. full dataset의 missing/ambiguous/unavailable equipment link는 `unresolvedLinks`로 따로 보고하며 다른 공연에 중복 배정하지 않는다. 필터 밖 정상 linked 요청은 unresolved가 아니다.

`crossTab`은 equipmentState4×stageState(on_time/late/unknown)3의 12개 cell을 항상 반환한다. count는 stageCaseKeys 길이, cell 합=selected Stage 수. 장비 요청143건과 공연81건/전체99건 분모를 혼용하지 않는다. no linked는 정시나 실패가 아니다.

| equipmentState | Stage on_time | Stage late | Stage unknown |
|---|---:|---:|---:|
| all_on_time | 43 | 29 | 0 |
| late | 2 | 7 | 0 |
| unknown | 0 | 0 | 0 |
| no_linked_requests | 6 | 12 | 0 |

실제 selected Stage99, linkedRequestCount143, 유일 연결 공연81, no-linked18, unresolved0. 위 값은 explicit required_ready_at 정책이다. fallback linked_stage_setup_start 정책과 다르다. C1에 정시 요청1+지각1이면 late/n2, 기한 없는1만이면 unknown/n1, 요청0은 no_linked다. 장비 지각 공연9개와 지각 요청10개를 구분한다. 인과/효과 추정은 하지 않는다. 소비: Festival 공연 list/cross-tab/drilldown, Monitor 문맥, Export.readiness.

## 10. Design → To-be 결정적 proposal

### 10.1 입력·출력과 단계 분리

`RedesignLeverV04`는 기존 UI `RedesignLever`와 같은 7값이다. UI 상태 import를 엔진에 넣지 않는다. `ToBeDraftRequest`는 scope/provider/design identity/lever/findingIds/affectedActivities/model/mapping/requestedOperations/changeNote/safety를 갖는다. design identity는 id/revision/contentHash, source identity는 docRef/modelId/revision/xmlHash다. hash는 **UTF-8 exact XML 또는 정규화한 design 내용의 lowercase SHA-256**이며 기존 32-bit 화면 fingerprint와 다르다.

`BpmnDraftModel`은 Claude의 full XML parser가 만든 JSON safety descriptor다. all XML elementIds(DI·collaboration 포함), nodes의 실제 type/process/lane/incoming/outgoing/boundary/message/data/hasExecutionSemantics, flows의 condition/default/extension, 기존 lanes를 전달한다. nested subprocess·unsupported 요소는 지원한다고 숨기지 않는다. `hasExecutionSemantics`는 loop/multi-instance/compensation/execution properties/확장 실행 설정 하나라도 있으면 true다. planner는 descriptor 기준으로 검사하지만 UI는 적용 직전 **원본 XML과 다시 대조**한다. `parseBpmn()` 중립 adjacency graph만으로 안전 검사를 끝내지 않는다.

planner는 request 순서대로 결정적 결과를 반환한다. `requestedOperations`의 target/flow/lane/새 ID는 사용자가 고른 대상을 UI가 구체화한 값이며 planner가 추측하지 않는다. 이미 존재/중복된 새 ID, 모순 operation, 동일 target에 양립 불가능한 변경은 block. 같은 request의 모든 결과는 동일하며 planner에서 시간/랜덤 ID를 생성하지 않는다. request id/새 ID는 호출 전에 생성하여 고정한다.

`ToBeDraftProposal`의 operations는 원 operation + planned/manual_required/blocked + 이유, manualInstructions, changeKind, preflight validation을 포함한다. **planned는 적용됐다는 뜻이 아니다.** planned topology/typed/lane/rename 변경이 하나라도 있으면 structural_change(모델 속성 변경 포함), documentation만 있으면 documentation_only, 실행 가능한 planned operation이 없으면 manual_required다. 모든 레버는 최소한 changeNote와 검토 안내를 제공할 수 있다.

Claude가 별도 모델러 복사본에 planned subset을 적용 → XML roundtrip·semantic diff·DI 검증 → preview → 명시 승인 → `ToBeDraftAcceptance` + 새 revision 생성. preview/discard 단계에서는 기존 revision/design toBeRef를 변경하지 않는다. 원본 source SHA가 바뀌면 stale로 거부한다. subset이 바뀌면 validation을 다시 실행한다. 승인 결과 hash는 실제 생성 XML 기준이다.

### 10.2 최소 operation 및 안전 조건

| operation | typed params (공통 id/processId 제외) | 허용 조건 |
|---|---|---|
| annotate_task | taskId,text,annotationId,associationId | mapping 확정, 같은 process, 새 IDs 고유. 원본 task/flow 보존 |
| set_documentation | taskId,text,mode='append' | 기존 documentation을 삭제/덮어쓰지 않음. exact target 확인 |
| rename_task | taskId,name,originalActivity | 명시 입력, nonblank, flow/조건/예외 보존. 기존 원문 activity→같은 taskId override를 별도 생성 |
| retype_task | taskId,fromType(Task/UserTask/ManualTask),toType='bpmn:ServiceTask' | source type 정확히 일치, risk low/medium + automationApproved=true, boundary/message/data/execution semantics 없고 지원된 plain task. 높음/미평가는 manual_required |
| move_to_existing_lane | taskId,fromLaneId,toLaneId | 같은 process 기존 lane, 현재 lane membership 정확히 일치. lane/nested pool 생성 금지. control flow/예외·메시지 보존 가능한지 preview 검증 |
| insert_task_on_safe_flow | flowId,fromId,toId,taskId,taskName,taskType(Task/UserTask),laneId,newFlowId | 동일 process의 지정 direct flow, condition/default/extensions 없음; target은 incoming1개인 지원 task. source는 plain task 또는 outgoing1개인 plain XOR merge. 새 task/flow IDs 고유, 기존 lane, target/인접 task에 boundary/message/data/execution semantics 없음 |

삽입 시 기존 flow ID를 source→새 task로 유지하고 새 flow를 새 task→기존 target으로 만든다. target incoming reference 및 lane membership/DI를 갱신한다. 기존 gateway/default/condition/exception branch를 삭제하거나 새 경로로 우회하지 않는다. XOR merge 직후 plain flow는 지원해 **Standard Checklist 이전 삽입**이 가능한 범위를 확보한다. conditional branch 자체/AND/OR/subprocess/cross-pool flow는 block/manual이다.

Standardize 필수 fixture: Stage process `Process_StageAsIs`의 `Flow_S07: Gw_LineCheckMerge→Task_TechnicalCheck`에 `Task_StandardChecklist` 이름 `Standard Checklist`(UserTask), 현재 XML에 존재하는 `Lane_FOH`, `Flow_ChecklistToTechnicalCheck` 새 flow를 지정해 삽입한다. 기존 LineCheck 분기·Troubleshoot/Recheck loop·모든 예외와 task ID를 보존한다. 실제 기존 lane ID는 `Lane_StageManager`, `Lane_Backline`, `Lane_Monitor`, `Lane_FOH`, `Lane_IssueOwner`이며 다른 모델에서는 parser가 확인한 ID만 사용한다. **Technical Check/보안 점검을 삭제하지 않는다.** 새 checklist는 과거 로그에 없으므로 reference-only task이며 기존 직접 전이가 새 모델과 달라질 수 있다. 이 차이는 개선 효과나 운영 위반이 아니다.

Automate의 ServiceTask 전환은 모델링 초안일 뿐 실제 시스템 연결·실행·시간 단축을 의미하지 않는다. Simplify rename/documentation, Reallocate lane move/주석, Standardize safe insertion/documentation을 지원한다. Eliminate/Parallelize/Reorder는 annotation/documentation + manual instructions이며 **remove_task/insert_parallel/swap_order operation은 이 계약에 없다.** UI 감사안처럼 이름에 Check가 있는지 검사하는 blacklist만으로 삭제를 허용하지 않는다.

### 10.3 Validation·revision

`DraftValidation.checks`는 code/status(pass/fail/not_checked)/elementIds/message, phase(preflight/preview), canAccept다. preflight의 canAccept는 항상 false. preview에서 해당 operation에 필요한 모든 checks pass여야 canAccept=true다. 미실행 검증을 pass로 채우지 않는다. 필수 code: unique_ids, mapping_resolved, same_process, safe_flow, task_semantics, risk_review, source_unchanged, references_resolved, start_end_reachable, gateway_exception_preserved, di_shapes_complete, di_edges_complete, xml_roundtrip. 주석-only의 safe_flow/risk_review 등 비적용 항목은 메시지에 N/A 근거를 써서 pass(정책상 비적용 확인)로 기록한다.

이는 formal BPMN soundness 증명이 아니다. 기존 비대상 XML 요소·조건·default·boundary/message/data/extension을 semantic diff로 보존, dangling refs 없음, XML import/save/reimport, 관련 process의 start/end reachability, shape 및 edge DI 확인을 의미한다. unsupported 모델은 원본 읽기/수동 편집은 가능하며 자동 변경만 제한한다.

Claude UI state의 후속 additive 매핑: `DesignRecord.revision?:number`, `toBeDraftId?:string|null`, `BpmnRevisionRef.parentRevision?:number|null`, `draftAcceptance?:ToBeDraftAcceptance`, `ProcessWorkspace.toBeDrafts?:ToBeDraftProposal[]`. 기존 record revision 부재는 legacy0으로 읽고 contentHash를 계산, 관련 design 수정 때 단조 증가한다. XML persistence는 기존 메모리 정책을 바꾸지 않으며 저장을 추가할 경우 별도 사용자/크기 정책과 roundtrip을 구현한다. shared types를 복제해 다른 operation vocabulary를 만들지 않는다.

소비: Design Generate draft, Model preview·accept·native editor·revision, Export drafts/acceptances. checkpoint 후 Codex가 순수 planner, Claude가 XML 변환·검증·승인 UI를 구현한다.

## 11. DesignEvaluationBinding 및 Lifecycle

`DesignEvaluationBinding` 필드: id/revision, design(id/revision/contentHash), bpmn(source identity|null), scope/provider, affectedActivities, model, assumptions, target|null, benefitInput|null. `DesignEvaluationModel`의 union이 정량 평가 범위를 명시한다.

| model | 입력·효과 |
|---|---|
| festival_gate | 기존 AudienceGateOptions + dataset timeZone, local day, 두 gate 수. baseline/candidate 같은 arrivals/service |
| generic_queue | 기존 QueueInputOptions + QueueComparisonOptions. candidateServiceMultiplier를 사용자가 명시 |
| proposal_only | reason, 정량 결과/입력 fingerprint 없음 |

Reallocate는 동일 자격 station의 상수 서버수, Simplify/Automate/Standardize는 사용자 가정 service multiplier의 민감도만 평가한다. Eliminate/Parallelize/Reorder는 proposal/manual 평가다. 새 Task 삽입/ServiceTask 전환/기존 lane 이동만으로 queue parameter를 자동 추정하지 않는다. multiplier는 >0이며 task 제거를 service0으로 대체하지 않는다. shift별 인력·network/Express·Stage schedule·Equipment coupling 시뮬레이션은 없다.

`DesignEvaluationSnapshot`은 id/scenarioRevision/createdAt/engineVersion, binding 전체 snapshot, inputFingerprint, parameterFingerprint, result discriminated union, benefitResult를 보존한다. binding.model.kind와 result.kind가 반드시 같아야 한다. inputFingerprint는 queue일 때 정렬된 `[caseKey,arrivalMs,serviceSec,sourceOrder]` 벡터의 canonical JSON UTF-8 SHA-256. sourceOrder는 파일별이므로 포맷 변경도 다른 input identity다. generic candidate multiplier는 기준 벡터 fingerprint를 바꾸지 않고 parameters에 포함한다. proposal-only만 inputFingerprint=null이다.

parameterFingerprint는 binding.model + assumptions + target + benefitInput의 key 정렬 canonical JSON SHA-256. design hash는 title/problem/lever/affectedActivities/resources/targetMetricId/changeNote/rationale/assumptions/evaluation/status를 key 정렬해 hash하며 ID·createdAt·updatedAt·UI 선택 상태는 제외한다. 배열의 의미가 set인 activity/resource는 sort/dedupe, 사용자 서술은 원문 그대로다. 모델 XML hash는 canonicalization하지 않고 exact bytes를 쓴다.

stale는 `scope_changed/provider_changed/design_changed/bpmn_changed/parameters_changed/inputs_changed/engine_changed`의 근거를 비교해 표시한다. 단순 boolean만 영구 저장하지 않는다. 새 Design/원본/가정에 과거 result를 재라벨하지 않는다. stale 결과는 history로 보존하되 rollout 신규 적용은 block한다. 이미 편집한 plan의 owner/date/status를 자동 덮어쓰지 않는다.

Implementation은 binding의 별도 BenefitInput으로 기간·통화·초기/반복 비용·실현율을 평가한다. 서버+1은 명시 worker/server 가정일 때만 staffing+1, 대기 감소는 노동시간/현금 절감이 아니다. Monitor target은 관측 metric definition과 unit/scope에 바인딩한다. queue modeled wait 목표와 관측 wait의 보행 범위 차이를 함께 표시한다. BPMN revision은 변경안의 추적 근거이며 XML을 실행했다는 의미가 아니다.

예: D1 Audience Reallocate design r2 + BPMN r1 → gate options3→4/day D1 → result mean2.023452381→0.454107143, staffingDelta1. Design r3 수정 시 design_changed로 이전 결과 유지/현재 적용 block. Simplify multiplier0.8은 입력 가정이며 엔진 예측값으로 자동 생성하지 않는다.

## 12. Evidence Export 확장

기존 Evidence JSON envelope와 CSV 열 순서를 유지하고 `v04?:V04EvidenceSnapshot`를 additive로 붙인다. `schemaVersion='processpilot-evidence-v04-1'`은 **확장 payload 버전**이며 old envelope를 새 DTO로 잘라내지 않는다. appVersion/engineVersion/commit(모르면 null), generatedAt ISO UTC, scope/provider/filter/filterKey/selectedCaseKeys/displayFilter/metricDefinitions를 포함한다.

`EvidenceSection<T>`는 `ok/data`, `not_computed/reason`, `not_implemented/reason`, `unavailable/reason`, `error/reason`으로 구분한다. provider에 capability 없음은 not_implemented, 사용자가 안 계산함은 not_computed, 유효 config지만 evidence 부족은 unavailable. N/A를 0이나 빈 성공 DTO로 채우지 않는다. ok의 빈 배열은 실행된 0결과다.

확장 sections는 performance, kpis(evidence 포함), findings, resources(role 포함), audienceDays(시간대 포함), audienceScenarios(snapshot), readiness, bpmnComparison(source hash/override/result), schedule(options/result), drafts/acceptances, evaluations, history, throughput(terminal 정의), drift(기간), patterns. 기존 dataset provenance/validation/설계·계획·원래 시나리오는 old envelope에 남는다. 일별 snapshot과 binding 결과에는 실제 parameters·scope를 보존한다.

draft/acceptance/evaluation 배열은 저장된 기록만 내보내며 없으면 []다. transient not_computed 결과를 가짜 record로 만들지 않는다. history에는 observationWindow와 bucket bounds, drift에는 두 기간이 있고, throughput에는 definitionKey/buckets/terminal이 있으므로 현재 결과의 설정을 복구할 수 있다. XML 자체는 hash/ref와 별도 `.bpmn` export이며 없어도 재현 가능하다고 주장하지 않는다. raw traces/replay index 전체를 localStorage나 증거 JSON에 자동 추가하지 않는다.

Findings CSV에 기존 열 뒤 `rule,definition,evidence_kind,target_direction,target_value,target_unit` 추가. 새 통계/일별/role/readiness/평가 CSV도 기존 `downloadCSV→serializeCsv` 사용, 문자열·동적 헤더 formula escaping, BOM/숫자형 KPI 보존. 각 행에 scope/provider/metric definition/단위/n/유효 분모·가정 유지. 저장된 타 scope history를 묶을 때 각 record의 original provenance를 유지하고 current로 재라벨하지 않는다. 다운로드된 실제 파일 내용으로 인수시험한다.

## 13. 공통 불변 규칙·오류·호환성

- 시간은 safe-integer UTC epoch ms, window `[start,end)`, duration min, service input sec, benefit h, rate/score 0–100, ROI는 %로 음수/100초과 허용, eligibleShare/realization 0–1, multiplier는 양수(1초과 허용), variant.share0–1, drift pp. 끝이 Date 최댓값+1ms인 기존 window 예외는 유지한다.
- null=알 수 없거나 적용 불가, 0=유효한 관측/계산 0, absent=구버전/확장 미제공. IDs/활동/속성 key/원문은 번역·임의 parse로 바꾸지 않는다.
- 순수 엔진은 입력 mutation·DOM·React·XML 실행·네트워크·random/time 생성 없음. 새 API는 mixed process/invalid config/중복 caseKey/잘못된 숫자에 RangeError, 충분하지 않은 evidence는 DTO의 null/reason/empty로 반환한다. importer의 기존 ValidationResult 정책은 유지한다.
- To-be planner에서 사용자 operation의 안전 가드 실패·새 ID 충돌·선택한 target 부재는 throw 대신 blocked/manual_required로 보고한다. source descriptor 자체의 중복 IDs/해석 불가능한 refs/깨진 DTO는 RangeError. 생성 preview의 XML 오류는 Claude validation fail 및 rollback, 기존 revision 무변경.
- exact dictionary keys는 own-property-safe 처리, 사례/값/관측 수 구분. raw performance/CSV/XES 표준화/기존 findings/KPI/queue 알고리즘은 Checkpoint에서 변경하지 않는다.
- 신규 runtime 구현 전 optional 필드/함수 없이 기존 150 tests가 계속 동작해야 한다. legacy 기록은 읽기/역사 보존, 임의 clear나 자동 “현재” 승격 없음.

## 14. 후속 인수 fixture와 구현 순서

| 단계 | 독립 기준·확인 | 소비자 |
|---|---|---|
| P0 Performance | §3의 수치/3개 시간정의, on/off 명시 domain, 공연 중립/순위 제외, readiness51/99·지각48 | Finding/Summary/Map/Inspector/Export |
| P0 Replay | §4 helper 및 browser scope/variant/extent 동률 전환, 이전 fractional 오류 대조 | ReplayBar/adapter |
| P0 KPI·Rework | 평균20분/2contributors example, missing, rate 분자/문제집합, 준비시간 ref, 11/99 대1/99 | Monitor/Design/Export |
| P0 role/day |375=2+373+0, D1/D2 280/278·320/309, 자정/0완료/다른 viewer timezone | Analysis/Festival/Refine |
| P1 statistics/filter | `[0,2,4,8]`, zero/empty/even median/nearest p95, any/all/constant/missing/empty filter, whole traces | Analysis/scope |
| P1 plan-reality | 네 실제 BPMN, 명시 forbidden edge fixture, mapping unknown/unsupported, schedule±5/−2 | Model/Monitor |
| P1 readiness |143→81/99, 18no-linked 및 §9 교차표, missing deadline/duplicate stage | Festival |
| P1 To-be | checklist safe insertion, retype risk/missing/high, lane process, rename mapping, duplicate IDs, boundary/조건/예외 보존, preview 취소·승인·stale·roundtrip | Design/Model |
| P1 lifecycle | design/bpmn/input/parameter revision stale, proposal-only 불가 범위, ROI·대기 분리 | Refine/Implementation/Monitor |
| Evidence | 실제 JSON/CSV/BPMN 다운로드, not_computed 및 formula marker, 언어/표시필터에 분석값 불변 | Export |

**이번 정지 지점:** 공통 DTO/서명/정의/소비자·독립 기대값 및 compile 호환성 확정. 다음은 학생 commit·Claude 병합 후 재개 지시 → P0 안정화 → P1 전체 후속 구현 → 엔진 검증·handoff → 병합 후 실제 통합 교차 검증이다. Checkpoint 통과를 신규 API runtime 통과나 최종 통합 GO로 보고하지 않는다.

## 15. Checkpoint 검증 결과

**Checkpoint GO — 계약 전달 및 후속 구현 착수 기준. 최종 제품 통합 GO는 아니다.** 2026-12-12 KST, Node.js24.15.0/npm11.12.1에서 현재 작업 트리로 실행했다. 신규 계약 type fixture는 static shape/legacy 호환 및 기존 replay helper 연결만 검증하며 미구현 API를 계산한 것으로 간주하지 않는다.

### TypeScript

`npx tsc --noEmit`: **PASS**, exit0. src/tests 전체, legacy 필드 없는 DTO, unsafe operation 및 미지원 simulation 서명을 거부하는 negative type fixture 포함.

### npm test

`npm test`: **16 files / 154 tests PASS**, exit0, duration2.01초. 기존150개 보존 + `tests/v04/contract.test.ts`4개. 기존 advanceReplayCursor의 adapter 호출/absent provider, legacy DTO, identity/empty vs absent/증거0, 공유 lever 및 실제 Stage XML의 checklist 대상 refs를 확인했다. 신규 planner/통계/필터 runtime을 구현하거나 mock 반환으로 통과시킨 테스트가 아니다.

### npm run build

`npm run build`: **PASS**, exit0. TypeScript+Vite8.4.0, main JS1,339.01kB/gzip395.38kB, 기존500kB chunk 경고 유지. 이번 변경으로 새 의존성은 추가하지 않았다.

### 변경 경계 및 정지 상태

이번 신규/수정 파일은 `docs/V04_CONTRACT.md`, `src/v04-contracts.ts`, `src/contracts.ts`, `src/v03-contracts.ts`, `tests/v04/contract.test.ts`다. 시작 시 이미 untracked였던 `reports/evidence/v04-engine-audit.md`는 이번에 수정하지 않았다. UI/adapter/state/runtime 엔진/데이터/설정 diff 없음, `git diff --check` 통과.

기존99개 엔진 추가 대조 및23개 Python 데이터 검증은 Phase0 증거로 유지한다. 이번에는 런타임/데이터 변화가 없으므로 재실행하지 않았다. 신규 API runtime·UI 통합·공개 URL은 이번 단계 미구현/미실행이다.

**여기서 작업을 일시 중단한다.** 학생이 이 Checkpoint를 commit하고 Claude worktree에 병합한 후 재개를 지시하면 §14의 P0→P1 순서로 진행한다. `reports/evidence/v04-engine-final.md`는 전체 구현 후 작성할 산출물이며 이번 Checkpoint를 최종 완료로 기록하지 않는다.

## 16. 승인 후 runtime 구현 및 additive handoff (2026-12-12)

학생이 Checkpoint를 `2a438c7`로 커밋·Claude worktree 병합하고 재개를 지시했다. 위 Checkpoint의 “미구현/정지”는 당시 기록이며, 현재 §2.2의 **6개 API 모두 실제 `engine/index.ts` runtime export**다. 실제 결과·검증은 [최종 엔진 보고서](../reports/evidence/v04-engine-final.md)를 따른다.

### 통계 선택 보강 — Claude 필수 반영

`PerformanceStatistic='mean'|'median'|'max'|'p95'`, `getPerformanceInterpretation(traces,{scope,domain,statistic?})`는 mean을 기본으로 한다. 반환의 additive `statistic`, `rankingsByStatistic`, `heatmapScale`을 사용한다. 기존 `rankings`는 **선택된 statistic의 순위**다. Summary는 ranking ID, Map/Inspector는 해당 measurement의 `statistics.meanMin/medianMin/maxMin/p95Min`과 **동일 전체 scope의 `heatmapScale[metricType]`**를 사용한다. UI 표시 필터로 재정렬/재스케일하지 않는다.

해석 결과를 `getFindings`에 전달하면 `Finding.performanceStatistic/performanceMeasurementId`가 채워지고 value/text/definition도 선택 statistic을 사용한다. 통계 종류가 Finding ID의 추가 요소에 들어가 과거 mean Finding과 구분된다. 해석 결과 미전달 legacy 호출은 원래 mean 정책/ID를 유지한다. Dashboard에서 mean Finding을 표시한다면 “mean”을 명시하고 다른 통계 화면의 Finding으로 재라벨하지 않는다. engine은 scope·원본 관측·통계의 불일치/변조 해석을 거부한다.

원래 `getPerformance(traces)`의 정확한 DTO 호환을 위해 `GapSummary.statistics`는 **`getPerformance(traces,{includeStatistics:true})`에서 제공**한다. 새 해석 API의 raw에는 항상 해당 옵션이 적용된다. 기존 154개 테스트/호출은 변경 없이 보존된다. 이 옵션은 `typeof engine` 기반 core adapter에 additive로 추론되며 UI는 새 해석 API를 우선 소비한다.

### 추가 검증 helper — 새 시뮬레이터 아님

`V04ValidationApi`의 `getDesignEvaluationStaleReasons(snapshot,current)`와 `validateV04EvidenceSnapshot(snapshot)`도 실제 export다. Claude가 provider 경유로 사용하려면 `EngineApi`에 `Partial<V04ValidationApi>`를 추가하고 두 이름을 optional capability 목록에 넣는다. 전자는 scope/provider/design/BPMN/parameters/input/engine revision의 변경 사유를 반환한다. 후자는 **이미 타입이 확인된 계산 snapshot의 내부 일관성 검증**이며 임의 외부 JSON의 완전한 schema parser가 아니다. preview acceptance의 전체 필수 검증·원본/설계 identity·승인 operation·result hash도 확인한다.

SHA-256 계산·snapshot 생성/저장·XML preview의 실제 검증과 승인·UI stale 차단은 기존 소유권대로 Claude가 수행한다. 엔진 helper는 fingerprint를 새로 추정하거나 저장된 결과를 수정하지 않는다. 기존 queue/ROI 함수로 계산한 결과를 binding과 함께 저장한다. 최종 화면·XML roundtrip·다운로드는 병합 후 인수시험 대상이다.
