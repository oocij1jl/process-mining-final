# ProcessPilot v0.4 Final — Phase 0 엔진·기술 전수 검수

검수일: **2026-12-12 KST** · 기준: **`a65e582318bb2d46727ae59826ef3043f3b5a9db`** · 브랜치: **`feat/v04-engine`**

**판정: 핵심 분석 엔진 계산은 검증됐으나, 현재 통합본의 최종 제출 승인은 보류한다.** TypeScript, 150개 기존 테스트, 프로덕션 빌드, 실제 Festival 데이터 추가 대조 99개, 독립 데이터 검증 23개가 통과했다. 정상 공연시간을 지연 후보처럼 강조하는 UI, RC API의 일부 미연결, Replay의 스코프 상태 잔존, Evidence Export의 누락이 남아 있다. 브라우저 도구 연결 실패로 이번 실행의 화면·DOM 안정성 및 공개 배포본은 검증하지 못했다. 과거 보고서의 브라우저 PASS를 이번 PASS로 옮기지 않았다.

이번 작업은 **검수 및 계획 수립만** 수행했다. 저장소의 새 산출물은 이 보고서 하나다. 제품 코드, 테스트, 공통 계약, UI, Festival 데이터·BPMN, 기존 보고서를 수정하지 않았다. Git commit/push/merge 및 배포를 수행하지 않았다. 제출 일정은 최신 사용자 지시인 **2026-12-14 09:00–11:00 KST**를 사용한다.

## 1. 현재 Git·소스 및 문서 상태

### 1.1 기준과 실행 환경

| 항목 | 확인 결과 |
|---|---|
| 시작 작업 트리 | `git status --short` 출력 없음, clean |
| 현재 HEAD/브랜치 | 위 SHA / `feat/v04-engine`, 요청 기준과 일치 |
| 통합 이력 | `e021425` 엔진 RC → `69dd193` UI RC → `a65e582` UI 병합 |
| CSV 보안 | `ee1ceed` 패치가 기준 이력에 포함됨 |
| 런타임 | Node.js 24.15.0, npm 11.12.1, 실행된 Vitest 4.1.12 / Vite 8.4.0 |
| 실제 코드 | `src/engine/`의 순수 분석 모듈, `src/contracts.ts`, `src/v03-contracts.ts`, 어댑터 및 화면 소비 경로 확인 |
| 버전 표기 | `package.json`은 0.2.1, Evidence JSON은 `0.3.0-ui`, README는 Phase 0 설명. 현재 구현과 문서의 버전 표기가 다름 |
| 쓰기 범위 | 임시 검증 코드·로그·데이터 사본은 `/private/tmp/processpilot-v04-audit/`; 빌드는 기존 무시 대상 `dist/` 생성 |

`README`, `docs/`의 요구사항·기능·데이터·엔진·테스트 문서, `V03_FINAL.md`, `ProcessPilot_v03_final.md`, `V03_CONTRACT.md`, 업무/생성/분석/출처 문서, handoff·AI 사용·KGU 검토 및 HTML 감사 자료를 대조했다. `reports/evidence/`의 Phase 0–3, 엔진/프론트 수정·리뷰·통합·기능차이·Festival·RC 보고서는 당시 범위와 미검증 항목을 확인하는 참고 자료로 사용했다. 현재 판정은 소스와 이번 실행에 근거한다. 출처 문서에 기록된 외부 Festival 운영 사실 자체를 이번에 다시 조사한 것은 아니다.

문서상의 과거 상태를 구분해야 한다.

- 초기 README/Phase 1의 “엔진 스텁”, Phase 2의 “XES/Modeler 미지원”은 현재 상태가 아니다.
- RC UI 보고서는 `91a10ff`에서 작업해 “역할 API 없음”이라고 기록했다. 현재 `e021425`의 역할 API는 병합됐지만, 해당 UI 소비 코드는 여전히 없다. **파일 병합과 기능 통합이 같지 않다.**
- RC 엔진 보고서의 Performance 요약 연결, Replay 스코프 초기화, 역할 그래프 및 일별 API 전달 지침은 현재 소스에서 일부 미반영이다.
- `FESTIVAL_ANALYSIS_PLAN.md`의 Audience To-be 전이 차이는 가설이었다. 실제 차이는 아래 §5.6과 같으며 해당 문서의 예상 전이와 다르다.
- 과거 제출일·테스트 개수·벤치마크·GO 판정은 당시 기록이다. 이번 150개 테스트가 브라우저 통합까지 보증하지 않는다.

### 1.2 데이터 고정 근거

합성 Festival DFO26, 생성기 v1.0.0, seed `20261127`을 그대로 사용했다.

| 원본 | bytes | SHA-256 |
|---|---:|---|
| `public/datasets/demo_festival_operations_2026.csv` | 1,254,134 | `4f62b7e5fa35e74a501208313b82eaf2a6a1d93effb09ab3d3abc5313a7d48a5` |
| 같은 이름의 `.xes` | 3,365,990 | `8026dacaae04b122751f3291d48dd85a0166de066aa41439a93042ace9b65843` |
| `public/datasets/resource_shifts.csv` | 30,442 | `638112426b513920758460f23faa9f2991f0e83045c43415e28b9151c4323f14` |

생성기를 원본 디렉터리에 실행하지 않았다. `validate_festival_logs.py`는 보고서를 쓰므로 `public/datasets`와 `public/bpmn`을 임시 root에 복사한 뒤 실행했다. 동일 seed 재생성의 바이트 동등성까지 통과했다.

## 2. 기능별 실제 구현 현황

상태 정의: **VERIFIED**는 명시한 범위의 현재 실행 결과를 확인함, **PARTIAL**은 구현/연결/의미 범위가 일부 부족함, **BUG**는 현재 코드·입력으로 결함을 확인함, **NOT IMPLEMENTED**는 구현 경로가 없음, **NOT TESTED**는 이번 실행으로 확인하지 못함을 뜻한다. 아래 엔진 VERIFIED는 화면 인수시험까지 포함하지 않는다.

| 기능 | 판정 | 계산·실제 구현 | 테스트 범위와 한계 |
|---|---|---|---|
| CSV import·검증 | VERIFIED | `lib/files.ts`의 PapaParse 문자열 파싱·열 수 검사 → `engine/ingestion.ts:29` 정규화. 필수값, 명시 시간대/고정 offset, 달력 날짜, lifecycle, 중복 ID, 제외 동의, 원본 행 매핑 | `engine-plan`, `engine-review-regression`, `integration/phase-2-integration`, `files.test`; 실제 Festival 제외/이슈 0. 대용량 CSV 브라우저 메모리 상한은 보장하지 않음 |
| XES import·보안 | VERIFIED | `xes.ts:49`, `xes-xml.ts`: UTF-8 trace 기반 subset, 동일 정규화기. DTD/entity 선언·XInclude·stylesheet 거부, 외부 해석 없음 | `v03/a1.test.ts`; 8 MiB/50,000 events/10,000 traces/500,000 elements/depth 32 경계. `.xes.gz`, 임의 XES 전 사양 지원 아님 |
| Discovery / DFG / Frequency | VERIFIED | `traces.ts:10`, `discovery.ts:12`: case별 시간+sourceOrder 정렬, complete/point만 시퀀스, 직접 인접 전이 발생 횟수·고유 사례·시작/끝 | T01/T02/T05/T06, A1 및 실제 3개 프로세스. start-only는 발견 분모에서 제외. Gateway 자동 발견은 NOT IMPLEMENTED |
| Performance 계산 | VERIFIED | `performance.ts:5`: inter-event, matched gap, matched service를 별도 계산; overlap·매칭 coverage 제공 | T04/T07, A1, RC 및 실제 값 분해. 일반 matched gap도 원인상 대기열 대기라는 증거는 아님 |
| Performance 해석·요약·색상 | BUG | 엔진 Festival Finding의 공연 제외 규칙과 UI top-3/heatmap 규칙이 다름 | §4.A. 수치는 맞지만 지연 후보로 읽히게 함. UI 렌더링 재실행은 NOT TESTED |
| Variants | VERIFIED | 정확한 activity 배열별 사례 수/비율/평균 관측 span, 빈 발견 시퀀스 분모 제외 | T01, 일반 fixture, 실제 5/11/5종. 확률적 경로·전체 BPMN 실행 의미 아님 |
| Rework | VERIFIED | `activity-evidence.ts:17`, `metrics.ts:54`, `festival-kpis.ts`: 같은 이름의 비인접 반복도 집계. Festival 기술 재점검 별도 규칙 | A1/RC, 실제 11/99 대 1/99 확인. 반복이 곧 낭비/오류는 아님 |
| Resource analysis / 개인 Hand-over | VERIFIED | `resources.ts:68`, `resource-identity.ts`: raw/instance/서비스 interval 합집합, 즉시 인접·known·서로 다른 자원만 handoff | T03/T15/T17 및 신원/결측 회귀. 기록 발생량으로 과부하 판정 불가. §4.C의 UI highlight 결함 별도 |
| 역할별 Hand-over | PARTIAL | 엔진 `roleHandoffs`는 VERIFIED. 해당 두 이벤트의 명시 역할로 집계, 동일/교차/미분류 및 원본 endpoint 보존 | RC 테스트와 실제 Stage 375회 확인. UI는 역할 색상/개인 focus만 구현; 역할 집계 그래프는 NOT IMPLEMENTED |
| Pattern analysis | VERIFIED | `patterns.ts:59`: DFG 순서, outgoing 대안, self-loop, A→B→A, 다른 활동의 양의 매칭 interval overlap | `v03/b.test.ts`, 실제 데이터. full ICN/ρ, AND/XOR 추론 및 conformance는 NOT IMPLEMENTED |
| Replay 프레임/advance | VERIFIED | `replay.ts`: 원본 이벤트 마지막 관측, 활성 interval, 선택 종료 정의, carry-in, variant별 정확한 상태 수; 정수 cursor | B/RC 및 현재 UI 산식 1,000 tick 직접 호출. 시각화이며 실행/대기 추정 엔진 아님 |
| Replay UI 안정성 | BUG / NOT TESTED | 옛 fractional cursor 원인은 보정됨. 이전 variant를 새 process/index에 전달할 수 있는 상태 초기화 누락은 남음 | §4.B. 오류 입력은 재현, 실제 브라우저 autoplay/프로세스 전환은 도구 실패로 NOT TESTED |
| BPMN activity mapping / 전이 비교 | VERIFIED | `bpmn-comparison.ts:97`: exact/사용자 override/중복 이름/미매핑. 지원되는 단순 task·start/end·XOR 통과 직접 task 인접 허용 관계만 검사 | A2/RC 및 실제 네 BPMN. 조건 평가, fitness, AND/OR token 실행 아님. AND/OR 등은 mapping 유지, adjacency unsupported |
| Improvement recommendations | PARTIAL | `findings.ts`, `DesignPage.tsx:22`: 관측에 따른 deterministic Finding 및 7개 레버 문구·목표·설계 저장 | 엔진 근거·목표 tests 있음. 구조 변화 및 효과 자동 검증은 없음. n<3도 최대이면 선택 후 low 표시 |
| Automation scoring | VERIFIED | `automation.ts:29`: 빈도/서비스 기회점수 + 사용자 적합성, 위험 검토 gate 별도 | A2의 독립 기대값. 서비스 미관측 시 빈도 proxy. 자동 학습/최적화/실제 자동화 실행 아님 |
| ROI | VERIFIED | `automation.ts:89`: 시간 절약→capacity value→실현율·독립 편익→기간 비용→ROI | A2: 음의 편익, 미입력, 비용 0 포함. 임금·효과·실현율은 사용자 가정, 대기 절감의 인건비 자동 환산 없음 |
| KPI / target | VERIFIED | `kpis.ts:78/92`, `festival-kpis.ts`: n/eligible/방향별 사례, 단위/definitionKey/equality 검증 | KPI 경계·직렬화·최소/최대 tests 및 Festival. UI 기본 context에는 shifts 없음 |
| Historical trends | VERIFIED | `history.ts:7`: 사례 첫 이벤트 버킷의 case count/elapsed mean/repeat rate; 분모 없으면 평균/비율 null | A2/B 및 CSV/XES 대조. cohort 추세이며 완료일별 cycle-time 추세가 아님 |
| Throughput | PARTIAL | 범용 `getCaseThroughput`은 선택 terminal의 첫 complete/point를 case당 1회. Festival `audience_throughput`은 성공만 집계 | 계산 VERIFIED. 기본 workspace completion은 빈 배열. 전체 관측 span의 야간 0버킷과 일별 운영율 구분 필요; §4.C |
| Drift | VERIFIED | `transition-drift.ts:30`: 목적지 이벤트 시각으로 두 비중복 기간 배정; outgoing 비율 Δpp, 평균 inter-event Δ분, 지원도 | B 및 실제 D1/D2 +27.0982pp. 유의성·원인·실시간 drift detection 아님 |
| Generic queue simulation | VERIFIED | `generic-queue.ts`: case당 유일 arrival/service 추출, 동일 arrivals + 서버 수/명시 service multiplier, 공통 FCFS | B/T09 및 소수 정밀도. 단일 동일 서버 pool, 다단계·shift·priority·BPMN 실행 없음 |
| Festival gate simulation | PARTIAL | 기존 `getGateInputs → simulateGateQueue` 화면 경로와 새 `compareAudienceGates` 모두 계산 VERIFIED | 실제 일별/전체 및 독립 FCFS 일치. 새 일별 API 미연결, 현 UI는 viewer timezone whole-case filter. 원본 가정에서 scope 차이는 작지만 일반 자정 입력에는 다름 |
| Stage–Equipment linkage | PARTIAL | `festival-readiness.ts:82`: 두 키로 요청별 연결·기한/시각/원본 근거. UI는 공연별 요청 묶음 조회 구현 | links/KPI tests 및 143→81 확인. 공연별 전체 준비율·지연 교차표를 내는 엔진 집계/API는 NOT IMPLEMENTED |
| Evidence Export | PARTIAL | `ExportPage.tsx:24`: 현재 주요 DTO·scope·설계·시나리오·가정·revision refs JSON, CSV | 기존 핵심 보존. 새 분석의 현재 history/drift/pattern/readiness/일별 결과 및 BPMN XML 일괄 증거는 미포함. 다운로드 재실행 NOT TESTED |
| CSV Formula Injection 방어 | VERIFIED | `files.ts:30–49` 공통 serializer가 헤더/문자열의 수식 접두어를 escape하고 BOM 유지 | `files.test.ts` 및 추가 악성 문자열 검사. 실제 Excel/다른 spreadsheet의 파일 열기 실행은 NOT TESTED |
| Design → 자동 To-be 변환 | NOT IMPLEMENTED | Model은 As-is/manifest/blank 복사 후 수동 편집·revision 저장 | UI 코드 확인. 이번에 새 기능 구현하지 않음. 안전한 제안은 §7 |
| Design → 전체 BPMN What-if | NOT IMPLEMENTED | 디자인 ID 연결은 있으나 XML을 시뮬레이션 입력으로 읽지 않음 | 단일 queue만 정량 평가. §8에서 레버별 지원 범위 구분 |
| Analysis removeChild 안정성 | NOT TESTED | 순수 엔진에는 DOM 조작 경로 없음. UI/library DOM lifecycle 조사 대상 | 과거 오류 stack·정확한 동작·배포 SHA가 없고 이번 browser 연결 실패. 원인 확정 불가 |

## 3. 테스트 및 빌드 결과

### 3.1 TypeScript 검사

`npx tsc --noEmit`: **PASS**, exit 0, 오류 출력 없음.

### 3.2 npm test

`npm test`: **15개 파일 / 150개 테스트 PASS**, exit 0. 실행 duration 2.86초. 기존 테스트/fixture를 수정하거나 skip하지 않았다. coverage 계측 및 새 대용량 벤치마크는 실행하지 않았다.

중요 검증 묶음은 `tests/engine-plan.test.ts`, `engine-review-regression.test.ts`, `engine-festival.test.ts`, `integration/phase-2-integration.test.ts`, `v03/{a1,a2,b,festival-links,release-candidate}.test.ts`, `src/lib/files.test.ts`, scope/adapter/KPI 표시 tests다. 이름에 integration이 있어도 대부분 Node 기반 계산/상태 테스트이며 DOM 통합 시험과 구분한다.

### 3.3 npm run build

`npm run build`: **PASS**, exit 0. TypeScript 및 Vite production bundle 생성. 1,103 modules 변환, Vite 출력상 번들링 465ms. main JS **1,339.01 kB / gzip 395.38 kB**, 기존 500 kB 초과 경고가 있다. 오류는 아니지만 저성능 기기 초기 로딩·그래프 렌더링을 별도로 확인해야 한다. 빌드 성공을 배포 확인으로 해석하지 않는다.

### 3.4 Festival 원본 데이터 및 독립 검증

```sh
python3 scripts/festival/validate_festival_logs.py \
  --root /private/tmp/processpilot-v04-audit/assets
```

**C01–C23 모두 PASS**, exit 0. seed 재생성, case/event 수, ID·열·시간대·lifecycle, 자원 중복/교대/자격, 공연·장비 연결, pooled FCFS, CSV/XES, BPMN XML/DI/도달성, manifest, case 상수 필드를 확인했다. 이 스크립트는 독립 Python 계산이며 엔진 실행이 아니다.

별도로 로컬 Rolldown으로 **현재** 엔진·파일 parser·Festival adapter를 `/private/tmp/processpilot-v04-audit/engine.mjs`에 번들링하여 Node에서 호출했다. `check.mjs`의 **99개 추가 대조가 모두 PASS**다.

- 전체 CSV/XES 및 세 개별 CSV/XES 쌍: DFG, Performance, resource/role evidence, KPI, variants, activity/rework, patterns, findings, history, throughput, 종료 replay frame 대조.
- CSV와 XES의 source order는 파일 직렬화 순서가 다르므로 `event_id`로 원본 위치를 대응시켰다. 사례 정렬 후 실수는 소수점 8자리 비교, 독립 수치 비교 허용 오차는 `1e-8`이었다. 파일 행번호까지 같다는 주장은 하지 않는다.
- 주요 KPI 10개·발견 수치·queue 3/4 결과는 이번에 재실행한 독립 Python 결과와 비교했다.
- 이전 replay fractional 오류, 현재 UI 산식의 정수 보정 1,000회, 다른 인덱스의 잔존 variant 오류, CSV 수식 escape, 실제 4개 BPMN mapping/adjacency, 성공/전체 종료 분모, 일별 완료 및 실제 drift를 확인했다.
- shift 주입과 공연별 교차표는 **임시 실험 결과**다. 이 기능이 앱에 연결됐다고 간주하지 않는다.

임시 로그: `typescript.log`, `tests.log`, `build.log`, `validator.log`, `results.json`; 독립 결과는 임시 `assets/reports/evidence/validation_results.json`. 임시 파일은 저장소 산출물이 아니며 영구 보존을 전제하지 않는다. 핵심 값·재현 절차는 이 보고서에 남긴다.

### 3.5 브라우저·공개 URL 검사

로컬 Vite `127.0.0.1:5194` 기동은 성공했다. CUA의 로컬 탭 생성은 `unknown or expired node_repl continuation` 오류로 실패했다. 따라서 **이번 dev/preview 화면 조작, autoplay, removeChild, BPMN 편집 roundtrip, 다운로드 파일, 반응형 화면은 NOT TESTED**다. web 도구도 [공개 URL](https://process-mining-pilot.netlify.app/)을 열지 못했다. 이는 사이트 장애가 확인됐다는 뜻이 아니다. 현재 공개 배포의 SHA와 로컬 HEAD 일치 여부도 미확인이다.

## 4. 기존 문제 재현 및 근본 원인

### A. 정상 공연시간의 병목 오분류

**수치 오류가 아니라 도메인 해석의 소비 경로 불일치다.** 현재 Festival-enabled 엔진 Finding 자체가 공연 32.11분을 첫 slow transition으로 내보내는 것은 재현되지 않는다. 반면 일반 import에서 Festival을 끄면 해당 Finding이 실제로 생성된다. Festival을 켠 경우에도 UI 상단 요약·heatmap의 계산은 공연을 계속 최상위로 올린다.

| 경로 | 정확한 현재 위치 | 확인된 동작 |
|---|---|---|
| raw 시간 계산 | `src/engine/performance.ts:37–58` | `Performance Start → Performance End` 32.1138047138분, n=99를 올바른 inter-event로 보존 |
| 도메인 활성화 | `src/pages/OverviewPage.tsx:86/103`, `src/state/analysis.tsx:184–211` | 번들 Festival 샘플은 true. `festivalKpiConfig`를 KPI context에 전달 |
| 일반 업로드 기본값 | `src/pages/overview/DataImport.tsx:88`, `OverviewPage.tsx:142` | CSV/XES 일반 업로드는 Festival false. 동일 파일이라도 toggle에 따라 KPI/Finding 의미가 달라짐 |
| 엔진 Finding | `src/engine/findings.ts:8–15,18–59` | `processKey==='stage'`이고 Stage KPI ID가 있으면 도메인 활성으로 간주. readiness/recheck 먼저, 공연 마커가 from/to인 모든 gap을 slow 순위에서 제외 |
| UI 전달 | `src/state/analysis.tsx:222–242` | 위 KPI·performance·resources를 실제 `getFindings`에 전달. `AnalysisPage.tsx:142`는 반환 목록을 사용 |
| UI 별도 요약 | `src/pages/analysis/summary.tsx:57–71` | Finding을 사용하지 않고 모든 DFG gap의 n≥3 후보 중 mean top 3. Stage 도메인 제외 규칙 없음. “Places to investigate” 문구 |
| UI 질문·색상 | `src/pages/AnalysisPage.tsx:50,182–190,214–230`, `analysis/graphs.ts:125` | “Where should we investigate delays?”, “Red = slower”. 표시 엣지 min/max로 상대 색상 계산. 최대 공연 구간은 빨강 `rgb(220,38,38)` |
| readiness 숨김 | `src/pages/AnalysisPage.tsx:581–588` | Performance Findings는 edge/target/audience_queue만 남김. 엔진이 맨 앞에 둔 `stage_readiness`는 빠짐 |

실제 Stage 결과:

| 관측 | 값 (분) | n | 해석 |
|---|---:|---:|---|
| Performance Start → Performance End | 32.113804714 | 99 | 정상 공연 마커 간 span. lifecycle service 측정이 아니며 지연/대기 근거도 아님 |
| Stage Handover 완료 → Stage Setup 완료 | 9.524410774 | 99 | inter-event: 두 완료 시각의 차이 |
| Stage Handover 완료 → Stage Setup 시작 | 0.656397306 | 99 | 매칭된 비음수 start gap |
| Stage Setup 시작 → 완료 | 8.868013468 | 99 | matched service |
| Technical Recheck 완료 → Troubleshooting 시작 | 0.841666667 | 2 | 가장 큰 Stage matched gap, 실제로는 1개 사례에 두 번; low support |

같은 99개 관측에서 **9.524410774 = 0.656397306 + 8.868013468**이다. 일반 로그에서는 metric마다 모집단이 달라 이 등식을 평균끼리 무조건 적용하면 안 된다.

엔진 Festival Finding 순서는 readiness 51.515%/문제 사례 48 → recheck 11.111%/11 → inter-event 9.5244 → matched gap 0.8417/low → generic repeat 1.0101% → workload다. generic 모드의 첫 Finding은 공연 32.1138분이다. UI top-3의 첫 값은 Festival 여부와 무관하게 공연 32.1138분이다.

**이전 RC 이후 남은 이유:** `e021425`는 엔진 순위만 고쳤고 raw Performance는 의도적으로 보존했다. `69dd193`의 요약은 별도 규칙으로 raw gap을 정렬한다. RC UI 보고서 역시 당시 “공연 구간이 slowest, 발표자가 해석”이라고 남겼다. `a65e582`에서 합쳐도 UI가 새 도메인 규칙을 자동으로 소비하지 않는다. readiness 필터와 색상까지 수정되지 않아 정상 공연이 여전히 지연 메시지의 중심에 남는다. 소스에서 확인되는 원인과 별개로, **11월 29일 특정 배포 화면의 ‘Slow transition’ 카드 자체가 32.11이었다면 당시 Festival flag·배포 SHA를 확보해야 한다. 현재 샘플 경로의 실제 Finding과 UI 요약을 혼동하여 과거 카드까지 재현했다고 단정하지 않는다.**

재현 절차:

1. Festival 샘플 → Stage → Performance → inter-event 기본 선택. 현재 소스의 요약 selector를 실행하면 공연 32.11분이 1위다. 표시 min-count=1에서 해당 엣지는 색상 최댓값이다.
2. 같은 traces에 `getKPIs(...,{processKey:'stage',festival:{}})`와 그 결과를 넣은 `getFindings`를 호출하면 공연 edge Finding은 없다. 이 검증은 이번에 실제 수행했다.
3. `festival` context를 생략하면 같은 공연 edge가 slow transition 1위로 나온다. 일반 업로드에서 Festival toggle을 끈 경로에 해당한다.
4. `findings` JSON과 상단 요약을 따로 확인한다. UI 필터가 `stage_readiness`를 제외하는지도 확인한다.

권장 수정: raw gap과 DFG는 보존하고 **측정 정의와 도메인 해석을 공통 DTO/selector로 분리**한다. 공연은 “Recorded performance duration” 중립 표시, 지연 후보 순위에서 제외한다. 준비 KPI와 충분한 지원도의 matched gap을 우선하고 서비스 시간은 별도 표시한다. `stage_readiness`를 Performance에 노출한다. general inter-event에도 “긴 관측 간격”을 기본으로 쓰며 확인된 대기로 단정하지 않는다. 모든 공연 마커 관련 edge를 일괄 숨기는 기존 heuristic도 개선 여지가 있다. Stage Ready→Performance Start의 예정 대기와 실제 지연은 `scheduled_start`에 대조해 별도 판단해야 한다.

### B. Replay 및 removeChild

#### B.1 기존 cursor 오류

`src/engine/time.ts:7`은 safe-integer epoch ms를 요구한다. `replay.ts:50–54`는 정수/범위 조건이 하나라도 틀리면 동일한 “The replay cursor must be inside the replay window.”를 던진다. 이전 timer의 `100.001ms × 10 min/s × 60`은 fractional ms를 만들어 **범위 안이어도** 오류가 났다. 실제 Festival Stage 입력으로 이 이전 산식의 오류를 재현했다.

현재 `analysis/modes.tsx:284`는 frame 요청 직전 floor+clamp, `:302`는 timer에서 round 및 `endMs-1` clamp를 수행한다. 이 산식으로 1,000 tick의 frame 요청을 모두 통과했다. 따라서 **옛 fractional 오류는 현재 산식에서 재현되지 않음**. 브라우저의 실제 autoplay 안정성 전체는 NOT TESTED다.

#### B.2 남은 상태 문제

- `analysis/modes.tsx:269–279`의 초기화 effect는 관측 시작/끝만 의존하며 `setVariant('all')`이 없다.
- `AnalysisPage.tsx:488`의 `ReplayBar`에 scope key가 없다. 부모의 `variantId` 초기화(`:97–104`)는 ReplayBar 내부 `variant`와 별개다.
- Stage variant ID를 선택한 상태로 Audience 인덱스를 전달하면 `replay.ts:74–76`에서 **`Choose variants from this replay index.`**를 던진다. 실제 양쪽 Festival 인덱스로 직접 재현했다. 이것은 옛 cursor 오류와 다른 잔존 결함이다. 같은 시간 범위의 dataset 교체 시에는 window/playing도 초기화되지 않을 수 있다.
- `advanceReplayCursor`는 엔진 export(`engine/index.ts:5`)에는 있으나 `V03EngineApi`와 어댑터 capability 목록에 없다. 현재 UI timer는 이를 호출하지 않는다. RC test의 helper PASS를 UI 채택 증거로 삼으면 안 된다.
- window 입력은 분까지만 표시(`modes.tsx:323–326`), slider step은 1,000ms(`:350`), window 변경 시 pause 없음(`:328–335`). 초·밀리초 원본과 편집 값이 다를 수 있다.

권장: dataset/process/filter/index를 하나의 playback scope identity로 묶어 초기화하고 variant·window·cursor·playing을 함께 reset한다. helper를 계약/adapter에 추가해 고정 anchor + 누적 elapsed를 사용하고 속도/seek/범위 변경에 재앵커링한다. frame API의 입력 검사는 유지한다. 재생·멈춤·resume·속도·종료·재시작·range 축소·variant 후 process 변경·같은 시간 범위의 dataset 교체를 브라우저 회귀에 포함한다.

#### B.3 removeChild DOM 오류

`src/engine/`는 DOM을 생성·제거하지 않는다. XES tokenizer도 DOM 삽입/외부 resolver가 없다. `removeChild`는 **UI 렌더링/DOM 소유권 영역**에서 조사할 오류이며, 그것만으로 엔진 계산 결함을 뜻하지 않는다. `App.tsx:62`의 page ErrorBoundary, `components/ui.tsx:451–476`의 error/componentStack 기록, `components/graph/FlowGraph.tsx`의 React Flow lifecycle, native BPMN viewer/modeler의 import/destroy(`BpmnViewer.tsx:16–41`, `BpmnModeler.tsx:35–72`)를 조사 지점으로 확인했다.

이번에는 발생 stack/직전 동작을 확보하지 못했다. React 관리 DOM과 제3자 canvas의 cleanup, 비동기 import 중 unmount, 외부 번역/확장 DOM 변경 등은 **가설**이며 확정 원인 아니다. 특히 Analysis에서 발생했다는 이유만으로 BPMN library 탓으로 단정할 수 없다. 원인 확인 전 `removeChild` monkey patch나 전역 예외 무시는 권하지 않는다.

후속 검증: 동일 SHA production preview, 새 브라우저 프로필에서 sample→Analysis 7개 mode 반복 전환→case/edge inspector 열기/닫기→process/filter 변경. `pageerror` stack·componentStack·발생 route·입력·브라우저 버전 기록. 개발 StrictMode와 production을 비교하고, 필요할 때만 React Flow/BPMN teardown으로 범위를 좁힌다. 현재 상태는 **NOT TESTED**, 재발하면 제출 차단 P0다.

### C. 분석 지표 및 연결 정확성

1. **기술 재점검 11.1% 대 동일 활동 반복 1.0%:** 전자는 Technical Recheck 등장 또는 설정 Technical Check 반복인 11/99. 후자는 이름이 같은 activity가 둘 이상인 1/99. 시작/완료 두 행은 반복 2회가 아니다. `PERF-D2-CLUB-02`에서 Troubleshooting와 Recheck가 각각 3회라 추가 발생 합 4회. 양쪽 계산과 현재 Rework 패널의 구분은 타당하다.
2. **일자와 야간:** `getAudienceDays`는 전달된 `Asia/Seoul`, arrival 날짜의 시도, outcome 날짜의 성공을 분리하고 관측된 시간 범위 내 0시간도 보존한다. 그러나 화면에는 호출이 없다. `FestivalPage.tsx:273–318`는 기존 dense throughput을 **브라우저 시간대**로 나눈 뒤 첫/마지막 양수 버킷 밖을 제거한다. 완료 0건인 관측일을 아예 숨기거나 관측 중 0구간을 비관측으로 오해할 수 있다. **BUG(표현/범위 판정), 새 API 연결은 PARTIAL**이다. 현재 Festival/KST의 완료 합계 자체는 278/309로 맞는다.
3. **Refine 날짜:** `RefinePage.tsx:353–390`는 case 첫 이벤트의 viewer-local 날짜, `state/analysis.tsx:156–164`는 inclusive 날짜 필터를 쓴다. 새 `compareAudienceGates`는 arrival의 dataset-local 날짜다. 실제 Festival에서는 case 시작=arrival이라 KST 결과가 같지만 일반 입력·다른 viewer timezone·자정에 두 정책을 동일시하면 안 된다. `23:59:59` 끝값은 해당 초의 fractional ms를 제외할 수도 있다.
4. **입장 시도/성공:** 실제 attempts 600, 성공 587, 거절 13. Queue count/throughput은 **검표 처리 시도**, `audience_throughput`은 **성공 입장**. Replay/general throughput의 완료 정의에 거절을 넣으면 600, 성공만 넣으면 587. 기본 `store.tsx:118`의 terminal 목록은 비어 있으므로 설정 전 일반 완료 처리량은 N/A이며 Replay는 last observation이다.
5. **역할 Hand-over:** 엔진 구현 완료. UI `AnalysisPage.tsx:923–958`의 RoleFilter는 개인 노드 focus이며 “engine provides no role-level aggregation” 주석도 오래됐다. 역할로 색칠한 개인 그래프를 역할별 집계라고 발표하면 안 된다.
6. **개인 handoff 경로 highlight:** `AnalysisPage.tsx:156–164`는 case path를 `event.resource` 표시명으로 만드나 `graphs.ts:171` 이후 실제 노드는 엔진의 scoped resource key다. Festival `resource_id` 키와 달라 case 선택의 노드/edge 강조가 맞지 않을 수 있다. 소스의 identity 불일치는 확인, 시각 재현은 미검증. 엔진 endpoint key를 재사용하도록 수정한다.
7. **공연 단위 Stage–Equipment:** 개별 요청 연결과 UI 공연 묶음 조회는 구현됐다. 그러나 `stage`에서 반환하는 `equipment_on_time_rate`도 **143 요청 분모**이며 81 공연의 모든 장비 정시 준비율이 아니다. 공연별 all/any/unknown 분모 집계 및 교차표는 임시 계산에서만 작성했다(§5.5). 없는 기능으로도, 완성된 공연 집계로도 표현하지 않는다.
8. **shifts:** `KPIContext.shifts`와 interval union/clip 계산은 있고 테스트도 통과한다. `state/analysis.tsx:195–204`에는 shifts 전달이 없고 파일 importer/identity mapping/근무 범위 UI도 없다. 파일이 있다는 것만으로 활용률이 작동하지 않는다. 앱 N/A는 정직한 결과다.
9. **CSV/XES:** 실제 전체/개별 쌍이 위 명시 범위에서 동등하다. 빈 CSV attrs와 XES 생략 속성, 문서 순서와 CSV 전역 순서, trace metadata까지 byte-for-byte 같은 DTO는 아니다. 실제 Festival에는 case 내 동률이 없으며 동률 order는 별도 fixture에서 검증한다.
10. **CSV 보안:** 공통 `downloadCSV → serializeCsv`가 사용자 문자열과 동적 헤더의 `= + - @`, 제어문자, 전각 접두어, 일부 공백/zero-width 앞 수식을 `'`로 보호한다. JSON 배열/객체는 문자열로 넣고 원본을 변경하지 않는다. 실제 숫자 `-12.5`는 숫자로 유지한다. 생성 KPI/DFG/variant/performance/resource/handoff/finding/issues/plans 경로와 개별 계획 export는 공통 함수를 사용한다. 정적 fixture/기존 원본 자산 다운로드와 JSON/XML은 별도 형식이다. CSV를 재import하면 보호용 apostrophe가 문자로 남을 수 있으며 이는 분석 원본 CSV와 목적이 다르다.

## 5. 실제 Festival 데이터 분석 결과

### 5.1 모집단·Discovery

| 항목 | Stage | Audience | Equipment |
|---|---:|---:|---:|
| 사례 | 99 | 600 | 143 |
| raw events | 1,043 | 3,978 | 1,498 |
| 발견 instances | 670 | 2,589 | 892 |
| 활동 / 전이 유형 | 9 / 11 | 8 / 13 | 8 / 9 |
| 전이 발생 합 | 571 | 1,989 | 749 |
| variants | 5 | 11 | 5 |
| 최빈 variant 사례 / share | 45 / 45.455% | 421 / 70.167% | 126 / 88.112% |
| 매칭 lifecycle pairs | 373 | 1,389 | 606 |
| 모호 pair / 관측 활동 overlap | 0 / 0 | 0 / 0 | 0 / 0 |
| 자원 / 개인 방향쌍 / handoff 발생 | 33 / 72 / 375 | 11 / 39 / 789 | 12 / 30 / 431 |
| 역할 / 역할 방향쌍 | 5 / 10 | 5 / 7 | 4 / 5 |
| 동일 역할 / 교차 역할 handoff | 2 / 373 | 0 / 789 | 2 / 429 |

합계 842사례/6,519이벤트, 정규화 제외·검증 이슈 0. 세 프로세스 traces를 섞어 하나의 DFG로 계산하지 않았다.

### 5.2 Stage

- 첫–마지막 case elapsed 평균 **62.163973분**. 공연을 포함한다.
- Handover 시작→Stage Ready 준비 평균 **23.249327분**, n=99.
- 정시 준비 **51/99 = 51.515152%**, 지각 근거 48사례.
- 기술 재점검 **11/99 = 11.111111%**, 동일 활동 반복 **1/99 = 1.010101%**.
- 공연 span 및 준비시간의 세 시간 정의는 §4.A 표와 같다. 정상 공연시간을 줄이는 것이 현재 지연 개선안이라는 결론은 나오지 않는다.

### 5.3 Audience 및 일별 Gate simulation

관측: 성공 **587/600 = 97.833333%**, 거절 **13/600 = 2.166667%**, 수동 검표 **37/600 = 6.166667%**, 성공 입장 경과 평균 **3.217973분**(n=587). 검표 서비스는 start/complete, 관측 queue wait는 Join→첫 검표 start다.

| KST 운영일 | 시도 | 성공 | 거절 | 12/13/14시 성공 완료 | 최대 시간당 완료 |
|---|---:|---:|---:|---|---:|
| 2026-08-07 | 280 | 278 | 2 | 225 / 49 / 4 | 225 |
| 2026-08-08 | 320 | 309 | 11 | 255 / 53 / 1 | 255 |

관측 이벤트 범위: D1 12:00:30–14:01:31, D2 12:00:04–14:00:50 KST. 마지막 하류 완료가 14시를 넘는 것은 정상이다.

| 범위 | 관측 평균 / p95 / 최대 대기 (분) | 3 gate 평균 / p95 / 최대 (분) | 4 gate 평균 / p95 / 최대 (분) | 모델 종료 경과 / 시도 처리량 |
|---|---|---|---|---|
| D1, n=280 | 2.196786 / 6.100000 / 6.916667 | 2.023452 / 5.900000 / 6.733333 | 0.454107 / 2.100000 / 2.600000 | 120.100000분 / 139.883430건/h |
| D2, n=320 | 0.891927 / 2.566667 / 3.366667 | 0.719479 / 2.416667 / 3.166667 | 0.110469 / 0.716667 / 1.016667 | 119.283333분 / 160.961297건/h |
| 연속 전체, n=600 | 1.500861 / 5.250000 / 6.916667 | 1.328000 / 5.083333 / 6.733333 | 0.270833 / 1.700000 / 2.600000 | 1,558.850000분 / 23.093947건/h |

각 범위에서 입력 제외 0, baseline/candidate에 동일 도착·서비스 벡터, 3→4 gate의 staffing +1은 자격 인력 1명/gate 가정이다. 이 데이터에서 종료 span과 throughput은 두 gate 수에서 같았다. 효과는 대기 감소이며 총 성공 입장 증가를 시뮬레이션한 것이 아니다. +1명은 전체 선택 기간의 상수 서버이며 “피크 1시간만 +1”의 교대 모델이 아니다.

야간 공백이 포함된 전체 throughput 23.09를 운영 중 capacity로 사용하면 안 된다. 관측 대기에는 lane까지 보행이 포함되고 FCFS 모델에는 없어서 평균 관측 1.500861와 모델 1.328이 다르다. 60분 UTC grid/anchor 0으로 계산한 성공 완료 KPI는 27개 버킷, 587/27=21.740741 cases/bucket이다. 야간 0도 분모에 들어가는 이 값은 일별 최대 225/255나 modeled cases/hour와 다른 지표다.

### 5.4 Equipment

- 요청→Ready 평균 **66.653846분**, n=143.
- 명시 `required_ready_at` 기준 정시 **133/143 = 93.006993%**, 지각 요청 10.
- 대체 탐색 **10/143 = 6.993007%**.
- 검사 재작업 **11/143 = 7.692308%**, 같은 활동 반복 11/143, 추가 발생 합 13.
- `linked_stage_setup_start`는 별도의 기한 정책이다. 명시 기한의 93.007%와 섞지 않는다.

### 5.5 공연 단위 교차 집계와 shifts 실험

143 요청 모두 unambiguous link, 연결 공연 **81개**, 장비 요청 없는 Stage **18개**, 미연결/모호 0. Stage 선택과 Equipment 선택의 원본 link 결과가 일치한다.

아래는 **보고서용 임시 집계**다. 각 공연에서 명시 기한을 넘긴 요청이 하나라도 있으면 “장비 지각 있음”으로 분류했다. 실제 모든 linked 요청에 기한/준비 관측이 있으므로 unknown은 0이다. 일반 데이터의 missing/unknown을 정시로 간주해서는 안 된다.

| 공연별 장비 상태 | Stage 정시 | Stage 지각 | 공연 합 | Stage 정시율 |
|---|---:|---:|---:|---:|
| 모든 연결 요청 정시 | 43 | 29 | 72 | 59.722222% |
| 지각 요청 하나 이상 | 2 | 7 | 9 | 22.222222% |
| 연결 요청 없음 | 6 | 12 | 18 | 33.333333% |

10 지각 요청이 9 공연에 연결된다. “장비 문제(대체/재작업)”로 나눈 기존 문서의 16/65 공연 비교와 위 **기한 지각** 분류는 다른 정의다. 이 표의 연관도 인과·개선 효과가 아니다. UI의 `FestivalPage.tsx:357–424`는 공연별 request list 및 배지를 보여주지만 위 분모·교차표를 계산하는 공식 API는 없다.

shift 파일 166행/59명에 대해 임시로 `resource = '@resource:' + JSON.stringify(['shared', resource_id])`를 만들어 `KPIContext.shifts`에 주입했다. 전체 shift와 **관측된 매칭 interval**만 사용한 엔진 결과는 다음과 같다.

| 프로세스 | 관측 busy/shift 활용률 | n/known resources | shift 밖 관측 분 |
|---|---:|---:|---:|
| Stage | 4.544329% | 33/33 | 0 |
| Audience | 13.284091% | 11/11 | 0 |
| Equipment | 33.672840% | 10/12 | 0 |

이는 현재 앱 출력이 아니다. Equipment의 marker-only Coordinator 2명은 측정 busy interval이 없어 분모에서 제외된다. 행사 준비·휴식·표본 밖 작업이 기록되지 않았고 Audience도 두 시간대 표본이므로 낮은 비율을 실제 유휴/감원 근거로 사용하면 안 된다. UI 연결 시 shift 범위와 case scope, 미관측 시간, 담당 활동/자격·identity 검증을 함께 정의해야 한다.

### 5.6 BPMN 및 drift

| 실제 BPMN | mapping | 검사 전이 발생 | skip | 허용 관계 밖 |
|---|---:|---:|---:|---|
| Stage As-is | 9/9 | 571 | 0 | 0 |
| Audience As-is | 8/8 | 1,989 | 0 | 0 |
| Equipment As-is | 8/8 | 749 | 0 | 0 |
| Audience To-be | 8/8 | 1,989 | 0 | 2종/129회 |

네 모델의 엔진 adjacency 상태는 supported다. XML에서 현재 UI parser와 같은 task/start/end/XOR/sequence-flow 중립 graph를 추출해 엔진에 넣었다. bpmn-js 렌더링이나 formal soundness 검증은 아니다. To-be의 차이는 **Ticket Verification→Wristband Check 121회**, **Manual Ticket Check→Wristband Check 8회**다. `Join Entry Queue→Ticket Verification`은 첫 입장 분기에 여전히 허용돼 차이로 잡히지 않는다. 조건부 재입장 routing을 평가한 결과가 아니다.

D1/D2 KST 자정 경계로 실제 drift를 계산했다. Ticket Verification→Wristband Check는 **16/280=5.714286% → 105/320=32.8125%, +27.098214pp**다. gap 평균 변화는 +0.001756분. share/gap support는 sufficient지만 통계적 유의성을 뜻하지 않는다. 재입장 비중 변화가 생성 가정에 포함돼 있다.

## 6. 분석 방법론의 한계

1. 모든 Festival 기록은 합성 데이터이며 실제 현장 최적화 효과를 검증하지 않는다. seed 고정과 일관성 검증은 현실 타당성의 보증이 아니다. 생성기의 분포·실패 확률·shift·수요 믹스가 결과에 반영된다.
2. DFG는 관측 직접 순서다. complete/point 정렬은 실제 동시 실행·gateway 구조를 복원하지 않는다. Pattern overlap 0도 실제 현장의 병렬 작업 부재를 증명하지 않는다.
3. elapsed는 first→last 관측, service는 matched lifecycle, matched gap은 인접 완료→다음 matched start다. 업무 원인상 대기, 자원 대기, 계획된 대기, 이동을 자동 구분할 수 없다. 병목은 단순 최대 평균 순위만으로 증명되지 않는다.
4. 평균은 긴 꼬리·case mix를 숨긴다. 현재 일반 performance 분포/신뢰구간/유의성 검정은 없다. n은 이벤트 관측 수, 고유 사례 수와 다를 수 있다. 최대 matched gap n=2가 같은 한 사례라는 점을 반드시 표시한다.
5. whole-case first-event 필터, replay/event window, completion bucket, drift destination window는 서로 다른 범위다. 임의로 같은 분모라고 비교하지 않는다. KPI targets도 정의·단위·기간이 같아야 한다.
6. case ID는 process로 구분되지만 같은 process 내 여러 축제의 동일 case_id를 합쳐 넣으면 별도 source namespace 정책이 필요하다. 현재 자산은 고유 ID라 해당 충돌이 없다. resource_id는 명시 shared identity로 취급한다.
7. Hand-over는 adjacent events의 담당자 변경이며 실제 통신·인계 품질·협업·역할 권한을 측정하지 않는다. event/instance count는 작업량 proxy이며 shift·업무 완전성이 없는 과부하 결론은 불가하다.
8. KPI rate의 n은 유효 관측 분모, eligible은 후보 사례. `caseKeys`는 rate의 분자이며 문제 사례와 다를 수 있다. `problemCaseKeys.min/max`를 사용해야 한다. 평균 목표 위반으로 모든 기여 사례를 개별 위반 사례라 부르면 안 된다.
9. 단일 FCFS queue는 fixed arrivals, 동일 서버, 비선점·상수 capacity·한 station이다. Security/Manual/Express 연계, 이동, 이탈, 우선순위, 재작업 network, shift, Stage 일정·장비 coupling을 실행하지 않는다. gate 추출은 첫 유효 arrival/service를 사용하고 generic extractor는 중복/모호 arrival/service를 제외하므로 서로 정책도 다르다.
10. Automation score는 상대적 빈도/서비스와 주관 입력의 휴리스틱이다. 다른 scope나 service coverage에서 점수를 무조건 비교하지 않는다. ROI는 사용자 가정의 산술 결과이며 예측/현금 절감 확정이 아니다.
11. BPMN adjacency 지원은 XML 유효성, 실행 가능성, token soundness, 조건 준수, 성능 개선의 증명이 아니다. 수동 변경 후 mapping이 깨지거나 unsupported가 될 수 있다.
12. Evidence JSON은 raw log·모든 UI-local 분석 설정·BPMN XML의 완전한 재생 패키지가 아니다. 향후 snapshot 저장·export 범위를 명시해야 한다.

## 7. Design → To-be BPMN 생성 구현 방안

### 7.1 현재 상태

`DesignPage.tsx:22–74`는 7개 레버 설명/주의/문구 template를 제공하고 `:470–474`의 Use는 `changeNote`에 문자열을 넣는다. BPMN 변경 명령은 생성하지 않는다. `ModelPage.tsx:119–145`는 As-is/manifest/blank XML을 그대로 복사해 `ADD_BPMN_REVISION`으로 저장한다. `BpmnModeler.tsx`는 native palette 편집·undo/redo·saveXML을 제공한다. **As-is 보존과 수동 편집·revision 기반은 있으나 Design 전략을 XML 변경으로 바꾸는 generator는 없다.**

`BpmnRevisionRef`와 XML은 분리돼 있으며 XML은 현재 browser session 메모리에만 있다. ref가 남아 있어도 새로고침 후 XML이 없어 재import 안내를 보여준다. 새 generator도 이를 고려해 export 또는 명시적 persistence 정책을 가져야 한다.

### 7.2 제출 전 권장 최소 구현

**결정적 규칙으로 만드는 “검토 가능한 To-be 초안”**을 권장한다. 모든 레버를 자동 구조 변환하지 않는다. 첫 버전은 선택 task에 설명/주석을 붙이고 변경 목록을 보여주는 기능만으로도 Design→Model 연결을 구체화할 수 있다. 자동 구조 변경과 서비스 단축 효과는 별도 단계로 남긴다.

권장 순서:

1. 현재 scope·design revision·원본 XML hash를 고정한다. As-is string을 immutable source로 유지한다.
2. activity→task mapping을 확인한다. duplicate/unmapped는 사용자 선택 전 변환하지 않는다. task ID, process ID, lane ID를 쓰고 label 문자열만으로 XML을 치환하지 않는다.
3. 제안 planner가 적용 가능 operation, 대상, before/after, 근거 Finding, 가정, 미지원 이유를 만든다. 초안은 저장된 revision이 아닌 별도 preview다.
4. 검증된 BPMN model 객체 및 bpmn-js modeling/commandStack을 통해 **복사본**에 적용한다. 정규식으로 sequenceFlow/XML을 직접 조작하지 않는다. 외부 실행·임의 스크립트를 넣지 않는다.
5. 미리보기: As-is/초안 그림, 정확한 변경 목록, 그대로 보존할 예외/Gateway, 수동 작업 항목, unsupported 상태를 보여준다. 실패하면 원본/기존 revision을 그대로 둔다.
6. 사용자가 구체적인 diff를 승인할 때에만 새 revision을 저장한다. 사용자가 취소하거나 base XML이 바뀌면 저장하지 않는다. Design의 approved 상태만으로 새 변환을 자동 적용하지 않는다.
7. 생성 후 native Modeler로 직접 수정, undo/redo, 새 revision 저장·export·reimport 가능하게 한다. parent revision/base hash/design revision/approved operations를 함께 저장한다.

### 7.3 레버별 안전한 범위

| 레버 | 안전한 초기 초안 | 구조 변경 허용 조건/보류 |
|---|---|---|
| Eliminate | 해당 task에 제거 검토 annotation/documentation, 근거·승인 필요 사항 | 자동 삭제는 P1 이후. 한 incoming/outgoing의 단순 task, boundary event/condition/default/message/data/exception 연결 없음, 비안전 중요 활동 및 소유자 확인. Gateway 우회·예외 소실 방지 검증 실패 시 텍스트만 |
| Simplify | 요구 입력·절차 간소화 메모; 사용자가 정확히 고른 label/documentation 변경 | 여러 task 병합·검사 삭제는 자동 적용하지 않음. rename 시 기존 activity mapping override 유지/재검토 |
| Automate | system-support 후보 및 human exception review annotation | 자동 serviceTask 전환은 초기 범위에서 보류. task type 변경만으로 시스템 구현/실행·시간 절감이 생기지 않음. 예외 흐름은 반드시 보존 |
| Parallelize | 독립성 검토 메모와 수동 모델링 안내 | 자동 AND split/join 생성은 보류. 관측 order/overlap만으로 독립성·join 정합성 입증 불가. 생성 시 현재 adjacency도 unsupported가 될 수 있음 |
| Reallocate | 자격·추가 capacity·담당 역할 documentation | 사용자가 지정한 동일 process의 기존 lane 이동은 후속 제한 기능 가능. control flow·message/boundary 연결 보존 필요. gate 수 증가는 AND Gateway 추가가 아님 |
| Standardize | 표준 절차·예외 기준 documentation/annotation | 관측 variant가 적다고 예외 branch를 삭제하지 않음. 기본은 텍스트 권고+수동 편집 |
| Reorder | 선행조건·입력 가용성 메모, 변경 희망 순서 preview | 단순 인접 task swap도 데이터/메시지/시간 의존성과 경계 이벤트 검토 필요. 초기에는 텍스트 권고, 자동 flow 재배선은 보류 |

모든 레버가 BPMN XML에 annotation을 남길 수는 있으나, 이를 “전략이 구조에 자동 적용됐다”고 표시하지 않는다. **문서화 초안 / 실제 구조 변경 / 정량 평가 가능**을 각기 표시한다.

### 7.4 유효성·보존 인수 조건

- import/save/reimport 성공, unique IDs, dangling sequenceFlow 없음, process 경계 및 start/end 도달성, DI shapes **및 edges** 확인. 현재 `diCoverage`는 shapes만 세므로 충분한 validator가 아니다.
- 비대상 task/flow/gateway/default/condition/boundary event/message flow/lane/data association/extensionElements를 보존한다. byte 비교만으로 serialize reorder를 실패 처리하지 말고 semantic diff와 원본 hash를 함께 사용한다.
- 지원하지 않는 모델도 읽기/수동 편집은 유지하되 generator의 구조 변경만 block한다. mapping/adjacency 검사를 구조 validator로 대체하지 않는다.
- 원본 SHA/hash 불변, preview 취소 무변경, 명시 승인 후 1개 새 revision, 과거 revision 보존, stale base 승인 거부, rename mapping, duplicate activity, gateway 예외, 잘못된 XML rollback을 테스트한다.
- 현재 네 Festival BPMN roundtrip과 unsupported AND/boundary-event 대조 모델을 browser에서 확인한다. 구조 soundness를 검증하지 못하면 그 한계를 그대로 표시한다.

## 8. Design → What-if 연결 가능 범위

현재 `RefinePage.tsx:209–233`는 gate inputs와 두 gate 수를 실행한다. `:500–532`는 generic arrival/service/servers/multiplier를 실행한다. `designId`는 추적 링크이며 BPMN graph·XML을 읽지 않는다. `ModelPage`의 Evaluate scenario는 이동 버튼이다. `scenarioStale/genericStale`은 provider/scope/parameter revision만 확인하여 **Design/BPMN 수정 자체는 기존 시나리오를 stale로 만들지 않는다.** 현재 독립 queue semantics에는 맞지만 새 자동 연결 기능에서는 revision binding이 필요하다.

| 레버 | 현재 엔진으로 평가 가능한 부분 | 평가 불가 부분 |
|---|---|---|
| Reallocate | 자격이 같은 단일 station의 상수 server/gate 수 3→4 등 | role 이동·shift별 capacity·이기종 인력·Stage 일정·shared equipment |
| Simplify | 명시 가정 `candidateServiceMultiplier=0.8` 등으로 모든 선택 service demand 변환 | 어떤 간소화가 20% 단축을 만드는지 추정, task 병합/network 변화 |
| Automate | 가정한 service 단축을 generic queue에 입력; 별도 ROI 계산 | 자동화 성공률/exception routing/인력 대체 효과 자동 추론 |
| Standardize | 평균 service 개선을 명시적으로 가정한 민감도 분석만 가능 | 분산 감소만의 효과, 재작업 확률·분기 확률 변화 |
| Eliminate | 직접 지원 없음, proposal-only | task 삭제·서비스 0·station 생략. multiplier는 양수여야 함 |
| Parallelize | 직접 지원 없음, proposal-only | AND network, 병렬 작업/join. server 추가와 task 병렬화는 다름 |
| Reorder | 직접 지원 없음, proposal-only | task 순서 바꾸기에 따른 network 전체 효과 |

Festival preset은 baseline/candidate **동일 service vector**이며 현재 화면에서 candidate만 service 단축을 입력하지 않는다. 이 비교는 generic queue를 이용해야 한다. multiplier를 바꿨을 때 `RefinePage.tsx:161`의 “same ... service demand” 공통 문구도 수정 대상이다. 같은 것은 arrivals/기준 demand이고 candidate demand는 명시 변환된 값이다.

제안 연결 방식: Design에서 “평가 가능한 가정 만들기” → 대상 station의 arrival/service 선택·coverage 확인 → 지원되는 server delta 또는 사용자 입력 multiplier preview → 사용자 확인 → 기존 queue parameter revision 생성 → baseline/candidate 실행 → scope·input vector fingerprint·Design revision·선택한 BPMN revision·모델 종류·변환 가정 저장. 변환 없는 recommendation은 `proposal_only`로 보존한다. BPMN revision 링크는 문서 근거이지 full BPMN simulation 입력이라는 의미가 아니다.

Express lane 분리, Stage 준비-공연 일정, Equipment ready→Stage setup 의존성, 피크 시간만 추가 인력은 현재 엔진에서 정량 평가하지 않는다. Python 독립 structural what-if의 숫자를 엔진 시나리오 결과로 가져오지 않는다. 관측 KPI 목표와 modeled wait 목표 비교도 모델이 보행/하류를 제외한다는 차이를 유지해야 한다.

## 9. P0 / P1 / P2 수정 우선순위

| 순위 | 작업 | 완료 조건 |
|---|---|---|
| P0-1 | Performance 도메인 해석 통합 | Festival on에서 공연 span은 중립·지연 후보 제외, readiness 노출. on/off/CSV/XES/요약/색상/Findings/Export 동일 의미. 9.5244·0.6564·8.8680 구분 |
| P0-2 | Replay 스코프 초기화·계약 연결 | variant 후 process/dataset/filter 변경, end/range/seek/speed/중단·resume 모두 오류 없음. helper를 API 경유하거나 동등한 테스트 가능한 공통 경로 사용 |
| P0-3 | 날짜·성공/시도 의미 일치 | `getAudienceDays`/`compareAudienceGates` 연결, dataset timezone, 0완료 관측 보존, all-days 야간 span 고지. 600/587 및 D1/D2 값 일치 |
| P0-4 | 실제 통합/배포 인수시험 | dev+production preview browser; removeChild 재현 시 stack 기반 수정. 학생 배포 후 공개 SHA 및 fresh-session 핵심 flow 확인 |
| P0-5 | 제출 증거 최소 보강 | 실제 시연하는 KPI·시나리오·readiness·role/period 설정의 JSON snapshot, Finding rule/definition/target CSV, 버전/commit 정리. 다운로드 내용 확인 |
| P1-1 | 기존 roleHandoffs UI 연결 | 개인/역할 모드, within/cross/unknown, 375회 보존 및 endpoint drilldown. identity highlight도 수정. 역할 집계를 발표한다면 P0로 승격 |
| P1-2 | 공연 단위 readiness 집계 | 143 requests와 81/99 performances 분리, all/any/unknown/no-linked 정책 및 근거. §5.5 교차표 재현 |
| P1-3 | 제한 To-be 문서화 초안 | 원본 보존, mapped task annotation/documentation, preview·승인·revision·수동 편집·roundtrip. 모든 레버 topology 자동화는 제외 |
| P1-4 | Design→queue 가정 연결 | 지원 여부와 explicit assumptions, Design/BPMN revision 및 stale binding, 서버/서비스 변경 결과·계획 링크 |
| P1-5 | 안전한 shift 연결 | stable resource identity, 입력 검증/coverage/scope·관측 한계·export. 미완이면 N/A 유지 |
| P2 | 구조적 BPMN 재설계·실행 | 자동 eliminate/reorder/parallelize, network/Express/shift simulation, Stage schedule optimizer, formal conformance, ML/실시간, full ICN/WTN |
| P2 | 일반 성능/UX 확장 | 일반 분포/CI/고급 outlier, 대형 그래프/파일 성능, bundle 최적화, optional persistence |

P0-4는 코드 수정이 아니라 반드시 수행할 검증 gate도 포함한다. 단위 tests가 모두 green이라는 이유로 생략하지 않는다. 새로운 기능보다 이미 존재하는 계산의 의미·연결을 먼저 맞춘다.

## 10. 수정 예정 파일 및 Claude와 공유할 API 계약

**아래는 제안이며 이번에 적용·승인·동결한 계약이 아니다.** 기존 필드를 삭제하거나 서명을 변경하지 않는 additive 방식으로 합의한다. 엔진/공통 타입 담당과 UI 담당의 경계를 명확히 한다.

### 10.1 파일별 분담

| 목적 | 엔진/계약 담당 | Claude UI/상태 담당 |
|---|---|---|
| Performance 의미 | `engine/findings.ts`, 필요 시 새 해석 selector, `contracts.ts` / `v03-contracts.ts`, RC tests | `pages/analysis/summary.tsx`, `AnalysisPage.tsx`, `analysis/graphs.ts`, `inspector.tsx`, `lib/kpiCatalog.ts` |
| Replay | 기존 `engine/replay.ts` 재사용, `V03EngineApi`에 advance 서명 및 테스트 | `adapters/engineAdapter.ts`, `analysis/modes.tsx`, `AnalysisPage.tsx` scope key/초기화 |
| Audience 일별 | 기존 `engine/audience-days.ts` 재사용, 자정/시간대 fixture 보강 | `FestivalPage.tsx`, `RefinePage.tsx`, `state/analysis.tsx`, `state/types.ts` 날짜 설정/snapshot |
| 역할 | 기존 `resources.ts` DTO 재사용 | `analysis/graphs.ts`, `AnalysisPage.tsx`, case inspector. `event.resource` 대신 엔진 key |
| 공연별 readiness | `festival-readiness.ts` 및 신규 aggregate DTO, `v03-contracts.ts`, links tests | `FestivalPage.tsx`, `state/analysis.tsx`, Export |
| To-be preview | 타입/순수 operation planner·validation 규칙 합의, 엔진에 DOM 넣지 않음 | `DesignPage.tsx`, `ModelPage.tsx`, `BpmnModeler.tsx`, `lib/bpmn.ts`, `state/types.ts`, `state/store.tsx` |
| Design↔What-if | `generic-queue.ts` 수식 유지, scenario binding DTO 합의 | `DesignPage.tsx`, `RefinePage.tsx`, `state/types.ts`, `state/store.tsx`, `state/plans.ts` |
| Evidence / security | DTO 직렬화·provenance tests | `ExportPage.tsx`, `lib/files.ts` 보호 유지, `files.test.ts`, Monitor-local 설정 snapshot |
| 문서 | 구현 후 `docs/V03_CONTRACT.md` 또는 별도 v0.4 계약, 정확한 정의 | README·제품 사양·버전 표기·실행 증거 동기화 |

### 10.2 재사용할 현재 API — 새 집계를 UI에서 만들지 않음

```ts
getAudienceDays(traces: readonly Trace[], timeZone: string): AudienceDayAnalysis;
compareAudienceGates(traces: readonly Trace[], options: AudienceGateOptions): AudienceGateComparison;
getResourceAnalysis(traces: readonly Trace[]): ResourceAnalysis; // roleHandoffs 포함
getFestivalReadinessLinks(
  traces: readonly Trace[], config: FestivalKPIConfig, processKey: 'stage' | 'equipment'
): FestivalReadinessLink[];
```

일별 API에는 selected audience traces와 manifest timezone을 넘긴다. 상대 Stage/Equipment는 같은 dataset 전체 traces, 선택된 primary cases만 필터링한다. 역할 endpoint의 `resourceKey`, `resourceId`, `sourceOrder`, `caseKey`를 그대로 소비한다. 기존 unknown/omitted 필드는 empty/zero와 구분한다.

`advanceReplayCursor(window, anchorMs, elapsedMs, speedMinutesPerSecond): ReplayPlaybackPosition`는 이미 runtime export다. optional `V03EngineApi`/capability inventory에 추가할 것만 합의하면 된다. 단위는 integer epoch ms / wall-clock ms / **로그 분÷실시간 초**이며 ended는 `window.endMs - 1`이다.

### 10.3 제안할 새 경계

| 계약 | 필수 내용·정책 |
|---|---|
| Performance interpretation | 입력 `scope`, raw `PerformanceAnalysis`, 명시 `domain`/규칙 버전. transition별 raw metric과 분리된 `meaning: recorded_interval / matched_start_gap / expected_performance_span`, `investigationEligible`, `reason`, support, case evidence. raw 수치 삭제 금지. Finding/summary/map은 같은 결과 소비 |
| FestivalPerformanceReadiness | 한 row=(festivalId,performanceId,stageCaseKey), equipmentCaseKeys, required/observed/onTime/late/unknown counts, no-linked 상태, stageOnTime nullable, 원본 deadline source. 공연 정시율은 모든 요구 요청이 known일 때만 분모 포함. Stage만 있고 장비 없는 공연도 명시 반환 |
| ToBeDraftProposal | scope, provider, designId/designRevision, baseDocRef/baseRevision/baseXmlHash, mapping snapshot, requested lever, supported operations, manualOnly 이유, validation warnings/errors. preview XML은 UI serializer가 생성하고 승인 전 기존 state에 commit하지 않음 |
| BpmnRevision 확장 | parentRevision, baseXmlHash, designRevision, approved operation list, createdAt, note. 원본/이전 revision immutable. persist할 때 XML 동의/크기 정책 및 export/reimport 경로 명시 |
| DesignEvaluationBinding | modelKind=`festival_gate`/`generic_queue`/`proposal_only`, Design revision, 선택 BPMN revision(문서 링크), scope/provider, arrival/service 정의, input fingerprint, 날짜/timezone, baseline/candidate servers, explicit multiplier/staffing 가정, result snapshot |
| Evidence schema | schemaVersion와 실제 app/commit, 계산 config/definitionKey, source-format별 provenance, 해당 화면의 계산된 새 DTO 또는 `not_computed`, immutable scenario snapshot. 미실행 결과를 성공처럼 채우지 않음 |

초기 To-be operation vocabulary는 `annotate_task`/`set_documentation` 정도로 제한한다. rename/lane move는 별도 capability로 두고, 자동 delete/rewire/AND 생성은 지원 여부를 false로 둔다. null(모름), 0(관측된 0), omitted(구버전) 정책, min/seconds/ms/%/fraction 단위와 opaque ID 정책을 기존 계약에서 유지한다. 새 계약을 실제 코드에 넣기 전 fixture 기대값과 화면별 소비자를 함께 합의한다.

### 10.4 다음 구현의 최소 인수시험

- Stage on/off 각각의 실제 Festival Finding, ModeSummary 및 색상 semantics; 32.11 span 보존/지연 제외, readiness 48사례, 두 rework 분모.
- Replay 1,000 정수 frame 외에 browser scope/variant/범위·속도·끝/재시작 회귀.
- role within/cross/unknown 및 missing endpoint, 개인/역할 count 보존, Festival stable key 강조.
- KST 자정 crossing과 viewer timezone 변경, 완료 0인 관측일, all-days 야간 처리, 600/587 분리.
- 요청 duplicate/missing identity 및 unknown deadline, 143→81→99 분모와 공연별 재집계.
- To-be preview 취소/승인/stale base/rollback, gateway·boundary·message 보존, 원본 hash 불변, save/export/reimport.
- scenario 입력 가정 변경→stale, Design/BPMN 수정의 binding 정책, original arrival vector 보존, waiting과 labor benefit 분리.
- 생성 JSON/CSV의 실제 다운로드 내용·수치·scope·정의·수식 escape 검사. 이번에 미검증한 browser 항목을 우선한다.

## 11. 최종 제출 전 권장 개발 범위

**12월 12일:** P0 의미 분류와 Replay 초기화부터 수정하고 공통 계약/소비 경로를 맞춘다. 역할·일별 API는 새 엔진을 만드는 대신 현재 구현을 연결한다. 이번 수치를 고정 회귀 기대값으로 사용한다.

**12월 13일:** production preview에서 전체 flow와 오류 복구, Evidence 다운로드, CSV/XES, 날짜·프로세스 전환을 검증한다. P0가 통과한 경우에만 작은 To-be 주석 초안+preview/승인/revision, Design→queue 가정 연결을 선택한다. Stage/Equipment의 정성 개선을 Audience queue 숫자로 평가한 것처럼 보이지 않도록 시연을 분리한다. 새로운 구조 시뮬레이터·solver·전 레버 자동 변환은 범위에서 제외한다.

**12월 14일 제출 창 이전:** 학생이 검토·commit/push/배포 후 실제 공개 URL에서 새 세션 smoke test를 수행한다. 로컬 및 배포 SHA, Festival 로드, Performance 정상 공연 중립 처리, Replay, D1/D2 queue, 근거 다운로드를 확인한다. 발표·PDF·영상은 검증된 기능만 설명하고 미연결 shifts/공연 aggregate/자동 BPMN/전체 simulation을 완료라고 주장하지 않는다.

최소 완성 기준은 **정확한 분석 정의 + 일관된 화면 해석 + 근거를 따라갈 수 있는 Design/Model/단일 queue 연결 + 검증된 export/공개 실행**이다. 수동 To-be 편집과 정성 proposal도 지원 범위를 명확히 표시하면 유효한 제출 범위다. 제한된 신규 generator가 검증되지 않으면 기존 수동 편집을 유지한다.

## 부록 A. 제품 파일을 바꾸지 않는 핵심 원인 재현

저장소 루트, 현재 설치된 의존성으로 실행한다. 아래 명령은 임시 bundle만 생성한다. UI를 수정하거나 실행하지 않아도 Festival Finding과 raw gap 차이를 확인할 수 있다.

```sh
node --input-type=module <<'JS'
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const root = process.cwd();
const require = createRequire(path.join(root, 'package.json'));
const Papa = require('papaparse');
const { rolldown } = await import(pathToFileURL(require.resolve('rolldown')).href);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'processpilot-audit-'));
const build = await rolldown({ input: path.join(root, 'src/engine/index.ts'), platform: 'node' });
const file = path.join(tmp, 'engine.mjs');
await build.write({ file, format: 'esm' });
const e = await import(pathToFileURL(file).href);
const raw = Papa.parse(fs.readFileSync('public/datasets/stage_operations.csv', 'utf8'),
  { header: true, skipEmptyLines: true, dynamicTyping: false });
const v = e.validateAndNormalize(raw.data, {
  mapping: Object.fromEntries(raw.meta.fields.map(h => [h, h])),
  missingResources: ['', 'NONE', 'NULL', '0;n/a'], acceptExclusions: false,
  requireProcessType: true, festivalValidation: true,
});
if (!v.canAnalyze || v.issues.length) throw new Error('Unexpected validation result');
const traces = e.groupCases(v.events);
const performance = e.getPerformance(traces);
const base = { traces, performance, dfg: e.buildDFG(traces), resources: e.getResourceAnalysis(traces),
  scope: { datasetId: 'audit', processKey: 'stage', analysisFilterFingerprint: 'all' } };
for (const enabled of [true, false]) {
  const metrics = e.getKPIs(traces, { processKey: 'stage', ...(enabled ? { festival: {} } : {}) });
  console.log('festival', enabled, e.getFindings({ ...base, metrics }, [])
    .map(({ rule, metricId, value, edge }) => ({ rule, metricId, value, edge })));
}
console.log('raw longest interval', performance.gaps.filter(g => g.metricType === 'inter_event')
  .sort((a, b) => b.meanMin - a.meanMin)[0]);
const idx = e.buildReplayIndex(traces), window = idx.observationWindow;
const old = window.startMs + 100.001 / 1000 * 10 * 60000;
try { e.getReplayFrame(idx, { window, cursorMs: old }); }
catch (err) { console.log('old cursor:', err.message); }
console.log('current normalized cursor', e.getReplayFrame(idx,
  { window, cursorMs: Math.min(Math.max(Math.floor(old), window.startMs), window.endMs - 1) }).cursorMs);
JS
```

예상 핵심: Festival true에는 stage readiness/recheck 및 준비 gap, false에는 공연 32.1138047138분 slow transition. raw longest는 양쪽 모두 같은 공연 span. old fractional cursor는 오류, normalized integer cursor는 성공한다.
