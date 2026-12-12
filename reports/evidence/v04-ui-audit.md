# ProcessPilot v0.4 — Phase 0 기능·UX 검수 보고서

작성일: 2026-12-12 (KST) · 대상 커밋 `a65e582` (브랜치 `feat/v04-ui`) · 검수 전용 단계. 제품 코드, 엔진, 공통 계약, Festival 데이터는 수정하지 않았다.

스크린샷: [`reports/evidence/v04-ui-audit/`](v04-ui-audit/) (41장, 1440×900 기준 800×500 축소 캡처)

---

## 1. 현재 버전 및 검수 환경

| 항목 | 내용 |
|---|---|
| 코드 | `a65e582 Merge branch 'fix/rc-ui'`, working tree clean |
| 빌드 | `npm run build` (tsc --noEmit + vite build) 성공. main chunk 1,339 kB (500 kB 경고 유지) |
| 테스트 | `npx vitest run` → 15 files, **150/150 PASS** |
| 실행 환경 | `vite preview` 프로덕션 빌드, `http://localhost:4191` (`.claude/launch.json`의 `preview`) |
| 브라우저 | Claude 데스크톱 앱 내장 브라우저(Chromium). 브라우저 로캘은 한국어 (`<input type=date>`가 `연도. 월. 일.`로 표시됨) |
| 뷰포트 | 1440×900 (주 검수), 1024×768 (반응형 확인) |
| 자동 번역 | 내장 브라우저에는 Google 번역 기능이 **꺼져 있음**(UI 없음). 번역 상황은 Google 번역과 같은 방식으로 텍스트 노드를 `<font>`로 감싸는 스크립트로 **모의 재현**했다 (§4 B-1) |
| 데이터 | 앱 내장 Festival 샘플(`demo_festival_operations_2026.csv`, seed 20261127), Order Processing 샘플, 업로드 테스트: `tests/fixtures/order-processing-event-log.csv`, `t08-quality-issues.csv`, `public/datasets/stage_operations.xes` |
| 다운로드 검증 | 실제 파일 저장 대신 페이지 안에서 `URL.createObjectURL`/`a.click()`을 가로채 생성된 Blob 내용을 직접 검사 |

공개 URL(https://process-mining-pilot.netlify.app/)은 이번 검수에서 열지 않았다. 아래 결과는 로컬 프로덕션 프리뷰 기준이다.

---

## 2. 전체 메뉴별 기능과 실제 사용 방법

각 메뉴에 대해 ① 무엇을 하는가 ② 무엇을 입력/클릭하는가 ③ 어떤 결과를 얻는가 ④ 어떻게 해석하는가 ⑤ 다음 단계를 정리했다. "처음 Process Mining을 배우는 대학생" 관점의 평가는 각 항목 끝 **UX 평가**에 적었다.

### 2.1 Landing / Overview & Data
1. 이벤트 로그를 불러오는 시작 화면. Festival 사례, Order Processing 예제, CSV/XES 업로드를 고른다.
2. `Explore Festival Operations`(1클릭) → Festival Overview로 이동. `Try a simple Order Processing example`(1클릭) → Analysis로 바로 이동. 업로드는 드롭존 클릭/드래그 → 컬럼 매칭 → `Check and load`.
3. 로드 후 Overview에 Cases/Rows/Recorded steps/Activities/Average case duration/Most common path, Data check, 출처(Where this data comes from), 8개 질문 카드, 케이스 목록이 표시된다.
4. Data check가 통과해야 분석이 가능하다. 오류 행은 표로 보이고, 체크박스로 제외 후 분석할 수 있다.
5. `Open the process map` 또는 질문 카드 클릭 → Analysis.

**UX 평가**: 첫 진입 동선은 좋다(그래프까지 1~2클릭). 하지만 데이터를 바꾸려면 `Use different data → Unload this log → 샘플 선택`의 3단계가 필요하고, `Use different data` 패널에는 샘플 선택지가 보이지 않는다(15·17). 컬럼 매칭 화면의 필드명이 `case_id`, `activity_instance_id`, `resource_role` 같은 내부 키 그대로다(16).

### 2.2 Festival Overview
1. 세 프로세스(Stage, Audience, Equipment)의 핵심 문제를 한 화면에 요약한다.
2. 클릭만 한다. KPI 카드의 `Performance map`, 각 Finding의 버튼, Stage↔Equipment 목록의 공연 ID.
3. KPI 3개(Stage on-time readiness 51.5%, Average entry queue wait 1.5 min, Equipment ready on time 93%), Key findings 4개, Supporting measures 7개, 일자별 Audience 완료 막대(금/토), Stage–Equipment 연계 타임라인(02·03).
4. "Investigate:" 문구로 다음 질문이 제시되고 "not a proven cause"라고 명시되어 있다.
5. Finding 버튼 → Analysis(Performance/Rework/Equipment) 또는 Refine(What-if gates 3→4).

**UX 평가**: 이 앱에서 목적이 가장 분명한 화면이다. 다만 Finding 1의 "Stage performance map"을 누르면 상단 요약이 공연 시간(Performance Start→End)을 1순위로 보여 메시지가 어긋난다(§4 A-1). Finding 4 "Equipment analysis"는 지각 요청 10건이 아니라 일반 Performance 화면으로 이동해 지각 건을 바로 볼 수 없다(39).

### 2.3 Analysis (Process Explorer)
공통: 상단 모드 탭 7개, 좌측 그래프(React Flow, 확대/축소/Fit/Aa 글자 크기/전체화면), 우측 Inspector, 그래프 위 "질문 + 한 줄 요약" 바, 첫 진입 시 모드 도움말 팝오버.

| 탭 | 목적 | 조작 | 결과 / 근거 사례 |
|---|---|---|---|
| Frequency | 무엇이 무엇 다음에 일어나는가(DFG) | 노드/엣지 클릭, "Hide arrows seen fewer than" 슬라이더 | 99 cases·9 activities·11 transitions, 노드 클릭 시 Times/Cases/Next·Previous steps/Evidence cases → 케이스 클릭 시 타임라인과 경로 하이라이트(05·06) |
| Performance | 어디서 시간이 걸리는가 | "Time between steps / Wait before next start" 전환, 엣지 색=평균 간격 | 요약 바 Top-3 간격과 n, Inspector "Findings for this view"(04) |
| Variants | 가장 흔한 경로 | 좌측 Variant 목록 클릭 | 5 variants, 주 경로 45.5%, 선택 시 경로 하이라이트와 케이스 목록(07) |
| Rework | 같은 활동 반복 | 클릭 | Festival 규칙 11.1%(11/99)와 일반 규칙 1%(1/99) 두 지표, 반복 활동 목록(08) |
| Hand-overs | 누가 누구에게 넘기는가(WTN 유사) | 역할 칩, Focus on resources, 슬라이더 | 375 hand-overs/33 resources, 엣지 클릭 시 넘겨진 활동 쌍과 증거 케이스(09·10) |
| Patterns | 대안 경로·루프·겹침 | 우측 패턴 클릭 | Candidate alternatives 3, Loops 2, Observed sequences(11) |
| Replay | 시간에 따른 진행 | Play/Pause, 속도, Variant, From/To | 커서 시각, 상태별 개수, 현재 보이는 케이스(12) |

**UX 평가**: 기능은 풍부하지만 초보자에게는 "이 탭에서 무엇을 봐야 하고 다음에 무엇을 하는가"가 약하다. 질문 문구("Where should we investigate delays?")는 좋으나, 결과 해석과 다음 행동 버튼은 Inspector 하단 Finding 카드에만 있다. Replay는 그래프 하단에 컨트롤이 붙어 그래프 높이가 줄고, 토큰이 대부분 화면 아래쪽 Performance End 근처에 쌓여 처음 화면에서는 "no cases here now"만 보인다.

### 2.4 Design (Redesign strategy)
1. Finding을 출발점으로 개선 전략(문제 → 레버 → 대상 활동/자원 → KPI 목표 → 근거/가정 → To-be 변경 → 평가 방식)을 기록한다.
2. 좌측 Finding 클릭 → **즉시 draft 설계가 생성**됨 → 레버 7종 중 선택(규칙 기반 "suggested" 표시) → 활동/자원 칩 → KPI·방향·목표값 → 텍스트 → 상단 `Save`.
3. "Measured now 23.25 min vs Your target ≤ 20 min" 비교, 레버별 주의 문구(예: Reallocate "capacity를 보여주지 않음"), To-be change 템플릿(22·23).
4. 저장하면 목표 위반이 Analysis Finding과 Monitor 배지(1)로 바로 반영된다.
5. `Draw the To-be model` → Model, `Assess and plan rollout` → Implementation.

**UX 평가**: 흐름 구성은 좋다. 그러나 ① 설계 제목이 엔진 Finding의 `proposal` 문장("Review the contributing timestamps and case context to investigate what the interval in…")으로 자동 지정되어 목록·Model·Export 파일명까지 이 문장이 퍼진다. ② Save 버튼이 페이지 맨 위에만 있고 하단에는 "Unsaved changes — press Save"만 표시된다. ③ 레버 버튼에 접근성 이름이 없다.

### 2.5 Model (BPMN Modeling Studio)
1. As-is 참조 BPMN과 관측 DFG 비교, 활동 매핑, To-be 복사본 편집과 리비전 관리.
2. Design 선택 → Compare / As-is / To-be editor / Activity mapping 탭. To-be: `Copy the As-is model` → bpmn-js 팔레트로 편집 → `Save new revision` → `Export BPMN 2.0` / `Re-import edited file`.
3. 매핑 9/9(100%), Adjacent-transition check 571건 · 0 not allowed("limited check · not a fitness score")(24·27). To-be r1~r3 리비전(25·26).
4. To-be에서 이름을 바꾸면 매핑이 8/9로 바뀌고 "Tasks never seen in the log"에 표시된다(27). 비교는 시각적이고 적합도(fitness) 점수가 아니라고 명시되어 있다.
5. `Plan the rollout` → Implementation.

**UX 평가**: Compare 탭은 BPMN과 DFG를 좁은 두 패널에 나란히 놓아 BPMN 글자가 읽히지 않는다(24, "Readable" 버튼을 눌러야 함). **새로고침하면 To-be XML이 사라진다**(41, §4 A-6).

### 2.6 Implementation (Automation and rollout)
1. 활동별 자동화 후보 평가, 편익/ROI 추정, 영향–난이도 매트릭스, 롤아웃 계획.
2. 활동 행 클릭 → 0~5 평가 3개, 안전 위험, 난이도·영향 1~5 → 편익 입력 → `Save` → `Create rollout plan`.
3. Opportunity/Suitability/Score, Hours released·Capacity value·Monetized·Net·ROI, 매트릭스 사분면, 과업 3개가 있는 계획(28–30).
4. 사양의 검증 입력(V=1000, c=0.8, t0=60 s, t1=30 s, 15,000/h, 실현율 0.5, 비용 40,000+10,000)으로 **6.67 h, 100,000, 50,000, 순편익 0, ROI 0%**가 나와 V03_FINAL §8과 일치. 점수 72.1/60/66.1도 수식과 일치.
5. `Track in Monitor`.

**UX 평가**: 계산은 투명하고 정확하다. 입력칸에 `<label>`이 연결되지 않아 스크린리더/자동화에서 이름이 비어 있다. 계획 과업 표가 가로로 넘쳐 EVIDENCE 열이 잘린다(30). 날짜 입력이 브라우저 로캘(한국어)로 표시되어 영어 UI와 섞인다.

### 2.7 Monitor & Control
1. 과거 로그로 KPI·목표 달성, 추세, 처리량, 전이 변화를 본다(실시간 모니터링 아님).
2. KPI 카드 `Set target`/`show cases`, 하단 탭 Historical trend / Throughput(완료 활동 지정 필요) / Transition drift(두 기간 지정).
3. 8개 KPI(2개 N/A), 시간 버킷 추세, 완료 처리량, 전이 점유율 변화 pp와 평균 시간 Δ(31–34).
4. 목표 위반은 "off target" 배지. 추세는 "first recorded event" 기준이라고 설명.
5. `Plan the next improvement`.

**UX 평가**: Throughput은 완료 활동을 먼저 고르지 않으면 비어 있다. 이유는 표시되지만 초보자에게는 단계가 많다. **평균 KPI(Average stage preparation)의 "99 problem cases / cases off target"이 모든 케이스를 나열**하고, 표시된 분(min)은 준비 시간이 아니라 케이스 전체 기간이다(34, §4 A-5). 추세 x축에 날짜가 없어 3일치가 같은 시각 라벨로 반복된다(31). Stage 프로세스를 보고 있는데 KPI 목록에 Equipment KPI(n=143)가 섞여 있다.

### 2.8 Refine & Improve
1. 큐 모델로 기준안과 후보안을 같은 도착 데이터로 비교한다.
2. Festival entry gates(Audience 전용): 날짜 → 서비스 단계 → 게이트 수(Preset 3→4) → Run. General queue model: 도착/서비스 활동, 서버 수.
3. D1 평균 대기 2.02 min → 27.2 s, p95 5.9 → 2.1 min. D2 43.2 s → 6.6 s, p95 2.42 min → 43 s(36·37, RC 보고서와 일치). Generic queue 1→2 servers 결과(35). Saved scenarios 표, Value–effort 순위.
4. 모든 값에 "modeled" 배지가 있고 "not a measured result"가 명시되어 있다.
5. `Send to rollout plan`, `Revise strategy`, `Load a new log`.

**UX 평가**: **날짜를 고르면 전역 케이스 필터가 바뀐다**(상단 "Filtered: 280 of 600"). 그 결과 D1 시나리오는 "other scope"로 숨고 D1/D2를 한 표에서 비교할 수 없다. Analysis/Monitor도 필터된 상태로 바뀌는데 사용자가 알아차리기 어렵다. Generic 모델에도 "one qualified worker per gate"라는 Festival 문구가 남아 있다. Design 연결은 "Create a quantitative design →" 링크만 있고, 기존 Design을 선택해 연결하는 기능은 확인하지 못했다.

### 2.9 Evidence Export
1. 현재 범위의 분석 결과와 계획을 JSON/CSV/BPMN으로 내보낸다.
2. `Download evidence JSON`, CSV 칩 9종, Models 칩, Workspace history의 `JSON`.
3. JSON 1.2 MB, 키 31개(dataset·scope·validation·kpis·findings·designs·scenarios·plans·bpmnRevisions 등). Findings CSV는 UTF-8 BOM과 따옴표 이스케이프 확인(38).
4. **현재 프로세스와 필터 범위만** 들어간다. Stage에서 만든 design/target/plan/BPMN은 Audience 범위의 Evidence JSON에 없고 Workspace history JSON에만 있다.
5. 없음(종착점).

**UX 평가**: Models 칩이 `tobe:model-mxjzwbtc-vnrim:r1` 같은 내부 ID를 보여준다. Workspace history 행이 Stage 범위를 "0 scenarios"로 표시하지만 실제 JSON에는 `genericScenarios: 1`이 있다(일반 큐 시나리오 미집계).

### 2.10 하나의 분석 흐름을 끝낼 수 있는가
Festival Stage 기준으로 **Overview → Finding → Analysis(근거 케이스) → Design(레버·목표) → Model(To-be 편집·Export) → Implementation(ROI·계획) → Monitor(목표 off target)**까지 끊김 없이 완료했다. 막힌 곳은 없다. 다만 초보자가 혼자 하기 어려운 지점이 다섯 군데 있다.
- Finding 1의 의미와 Performance 요약 바의 1순위가 다르다(A-1).
- Design이 클릭 즉시 이상한 제목으로 생성된다(A-4).
- Refine은 Stage에서 Festival gate가 비활성이라 프로세스를 바꿔야 하는데, 안내가 비활성 라디오 툴팁뿐이다.
- 새로고침하면 데이터와 To-be가 사라진다(A-6).
- 각 페이지에 "이 화면의 목적 → 해석 → 다음 행동"이 한 덩어리로 정리된 안내가 없다(§6 B 제안).

---

## 3. 기능별 판정 (PASS / PARTIAL / FAIL / NOT TESTED)

판정 기준: PASS = 직접 조작해 기대대로 동작. PARTIAL = 동작하지만 의미·UX·범위 결함이 있음. FAIL = 요구 기능이 없거나 오류. NOT TESTED = 직접 확인하지 못함(정상으로 간주하지 않음).

### Overview & Data
| 기능 | 판정 | 근거 |
|---|---|---|
| Festival 중심 진입 | PASS | 1클릭, 2초 이내, 콘솔 오류 없음 (01·02) |
| Order Processing 예제 | PASS | 3 cases/11 rows/9 min/66.7%, 사양과 일치 (14·15) |
| CSV 업로드 + 컬럼 매칭 | PASS | 비표준 헤더 수동 매핑, 표준 헤더 자동 매핑 (16·17) |
| XES 업로드 | PASS | 99 traces / 1,043 events, 오류 0 (19·20) |
| 데이터 검증 | PARTIAL | 오류 차단·제외 옵션은 동작. 헤더 문구 "checked and ready for analysis"와 "Loaded" 토스트가 오류 상태와 모순. `2026-02-30`(존재하지 않는 날짜)에 "Use a valid ISO datetime" 안내 → 형식 문제로 오해. 오류 코드 `invalid_timestamp` 노출 (18) |
| 프로세스 선택 | PASS | 상단 Process 선택. 업로드 XES는 `stage` 원시 키로 표시 |
| 데이터 변경 | PARTIAL | 3단계 필요, `Use different data`에 샘플 선택지 없음 |
| 새로고침 | PARTIAL | 내장 샘플도 새로고침하면 언로드됨. 설계·목표·계획은 같은 샘플을 다시 불러오면 복원(PASS). To-be XML은 복원 안 됨(A-6). 업로드 시 `beforeunload` 경고는 NOT TESTED |

### Festival Overview
| 기능 | 판정 | 근거 |
|---|---|---|
| 핵심 문제 요약 | PASS | 질문 + 4 findings + "not a proven cause" |
| 세 프로세스 KPI | PASS | 51.5% / 1.5 min / 93% (02) |
| 관객 입장 시간별 분석 | PASS | 금·토 분리, 60분 버킷 (03) |
| Stage–Equipment 연계 | PASS | 143/143 linked, 공연별 타임라인 (03) |
| Finding → 세부 분석 이동 | PARTIAL | 4개 모두 이동은 됨. Finding 1은 요약 1순위가 공연 시간(A-1), Finding 4는 지각 요청 근거 없이 일반 Performance로 이동 (39) |

### Analysis
| 기능 | 판정 | 근거 |
|---|---|---|
| Frequency | PASS | 노드→Inspector→케이스→타임라인 하이라이트 (05·06) |
| Performance | PARTIAL | 그래프·n 표시는 정상. 요약 바 1순위가 `Performance Start → Performance End 32.11 min`이고 Finding은 `Stage Handover → Stage Setup 9.52 min` → 의미 불일치. 두 번째 Finding은 n=2, 1 case(low support)인데 Finding으로 제시됨 (04) |
| Variants | PASS | 5 variants, 선택 시 하이라이트·케이스 (07) |
| Rework | PARTIAL | 수치는 정확. "Stage technical recheck share 11.1%"와 "Cases with repeated steps 1%"가 한 화면에 함께 있고, 지도 하이라이트는 1% 규칙만 반영. "1 case · 13 occurrences in total" 표기가 혼동을 줌 (08) |
| Hand-overs (자원) | PASS | 375 hand-overs, 엣지→활동 쌍→케이스 (09·10) |
| Hand-overs (역할별) | FAIL | 엔진은 `getResourceAnalysis().roleHandoffs`를 제공(RC 계약)하지만 UI 렌더링 코드가 없음(`grep roleHandoffs src/pages` 0건). 역할 칩은 색상·포커스 필터일 뿐 |
| Patterns | PASS | 대안·루프·관측 시퀀스 (11) |
| Replay 재생 | PASS | Play/Pause, 1 h/s 진행, 콘솔 오류 없음 (12). 재생 중 하단 바와 Inspector 카운트가 98 vs 88로 1회 불일치해 보였으나 재현되지 않음(정지 상태 및 2회 재측정에서 일치) |
| Replay scrub·구간·Variant 필터 | NOT TESTED | |
| 최소 엣지 슬라이더·전체화면 | NOT TESTED | Hand-overs 슬라이더 기본값 6×는 확인 |
| removeChild DOM 오류 | FAIL (번역 환경) | 번역 모의 시 재현 (B-1). 번역 없이 정상 사용 중에는 미발생 |

### Design
| 기능 | 판정 | 근거 |
|---|---|---|
| Finding에서 개선안 작성 | PARTIAL | 1클릭으로 draft 생성. 제목이 Finding proposal 문장으로 자동 지정됨 (21) |
| 개선 레버 추천 | PASS | 규칙 기반 "suggested", 레버별 주의 문구 |
| 대상 활동·자원 선택 | PASS | Finding 활동 자동 선택, 자원 33명 |
| KPI 목표 설정 | PASS | 측정값 vs 목표, 측정 불가 KPI 분리 (22) |
| 개선 전략 저장 | PASS | 저장 → Finding·Monitor 반영 (23). Save 버튼 위치 문제 |
| Model / Implementation / Monitor 연결 | PASS | To-be 버튼, 계획 "Plan from design", Monitor off target 확인 |
| 상태 변경(ready/approved)·삭제 | NOT TESTED | |

### Model
| 기능 | 판정 | 근거 |
|---|---|---|
| As-is BPMN | PASS | stage_as_is.bpmn 렌더 (24) |
| 관측 프로세스와 BPMN 비교 | PARTIAL | 기능은 동작. 좁은 2분할로 BPMN 가독성 낮음 (24) |
| Activity mapping | PASS | As-is 9/9, To-be r3 8/9 자동 반영 (27) |
| To-be BPMN 편집 | PASS | 복사, 이름 변경, unsaved 표시, Undo (25) |
| Revision 저장 | PASS | r1→r2→r3 |
| BPMN Export | PASS | 23.7 KB, BPMNDI 포함, 수정 이름 반영. 파일명이 설계 제목 기반이라 매우 김 |
| Re-import | PASS | r3 "Imported from edited.bpmn" (26) |
| 새로고침 후 To-be 복원 | FAIL | "This revision's XML is not loaded in this browser session" (41) |
| As-is import, Start blank, Audience/Equipment 비교 | NOT TESTED | |

### Implementation
| 기능 | 판정 | 근거 |
|---|---|---|
| 자동화 기회·적합성 평가 | PASS | Opportunity 72.1 = (99/99, 6.48/14.63 h) 평균, Suitability 60, Score 66.1 |
| ROI | PASS | 사양 예제와 정확히 일치 (29) |
| 우선순위 매트릭스 | PASS | Technical Check → Quick win |
| Rollout plan | PARTIAL | 생성·과업 3개 OK. 표 가로 넘침, 날짜 로캘 혼재 (30) |
| 계획 CSV/JSON 내보내기, Plan from scenario | NOT TESTED | |

### Monitor & Control
| 기능 | 판정 | 근거 |
|---|---|---|
| KPI | PASS | 8개 + N/A 2개 |
| 목표 달성 여부 | PARTIAL | off target 표시는 정확. 평균 KPI의 "problem cases"가 전체 99건 나열 (34) |
| Historical trends | PARTIAL | 동작. x축 날짜 없음 (31) |
| Throughput | PASS | 완료 활동 선택 후 1.62/h, 99/99 (32) |
| Transition drift | PASS | 두 기간, pp·Δ, 분모 표시 (33). 4/4 같은 작은 분모에 low support 배지 미표시(엔진 기준에 따른 것으로 보이나 사용자에게 설명 없음) |

### Refine & Improve
| 기능 | 판정 | 근거 |
|---|---|---|
| Generic queue | PASS | 1→2 servers, 99 cases (35) |
| Festival gate | PASS | D1/D2 RC 수치와 일치 (36·37) |
| 일자별 시나리오 | PARTIAL | 동작하지만 전역 케이스 필터를 바꾸고 다른 날짜 결과를 숨김 |
| 개선 전략과의 연계 | PARTIAL | "Create a quantitative design" 링크만 있음. 기존 Design 선택 연결은 NOT TESTED |
| 시나리오 저장 및 비교 | PARTIAL | 범위별 저장 OK. D1 vs D2, 또는 여러 리비전 비교 표 없음 |
| Send to rollout plan | NOT TESTED | |

### Evidence Export
| 기능 | 판정 | 근거 |
|---|---|---|
| JSON | PASS (범위 한정) | 1.2 MB, 31 keys. 현재 범위만 포함 |
| CSV | PASS | BOM, 공식 이스케이프 |
| BPMN | PASS | Model 화면에서 검증. Export 페이지 Models 칩 클릭은 NOT TESTED |
| 분석 근거 및 저장된 개선 계획 | PARTIAL | 다른 프로세스 범위의 계획은 Workspace history JSON으로 따로 받아야 함. 이력 표 시나리오 수가 generic 시나리오를 빼고 집계 |

### 기타
| 항목 | 판정 |
|---|---|
| 1024×768 반응형 | PASS (가로 넘침 없음, Inspector가 그래프 아래로 이동) (40) |
| 800 px 미만, 키보드 전용 조작, 공개 Netlify URL, 실제 Chrome 자동번역 | NOT TESTED |

---

## 4. 재현 가능한 오류

### A. 기능·의미 오류

**A-1. Performance 요약 바가 공연 시간을 지연 후보 1순위로 제시 (기존 문제 재발 확인)**
- 순서: Landing → `Explore Festival Operations` → Finding 1 `Stage performance map`.
- 화면: 요약 바 "Longest average times between steps: **Performance Start → Performance End 32.11 min (n=99)** · Stage Handover → Stage Setup 9.52 min · Technical Check → Technical Troubleshooting 7.33 min". Inspector Finding은 "Stage Handover → Stage Setup has the largest mean inter-event gap among the selected **preparation** transitions". 그래프에서도 가장 붉고 굵은 엣지가 Performance Start→End다(04).
- 원인: 엔진 `src/engine/findings.ts:8`은 Festival Stage에서 `Performance Start/End`를 제외하지만, UI 요약 `src/pages/analysis/summary.tsx:58-61`은 모든 엣지에서 상위 3개를 다시 계산한다.
- 추가: XES/CSV로 같은 Stage 데이터를 올리면(Festival rules off) 엔진 Finding 자체가 "Performance Start → Performance End has the largest mean inter-event gap"이 된다(20). 계약상 의도된 동작이지만 사용자에게는 같은 데이터인데 결론이 달라 보인다.
- 콘솔: 오류 없음.

**A-2. 역할별 Hand-over 미구현**
- 순서: Analysis → Hand-overs → 역할 칩 `Stage manager`.
- 결과: 해당 역할 자원 6명에 대한 포커스만 적용된다(10). 역할↔역할 그래프와 `withinRole/crossRole/unclassified` 수치가 없다. 엔진 `src/engine/resources.ts:179`는 `roleHandoffs`를 반환한다.

**A-3. Rework 지표 혼동**
- 순서: Festival Overview Finding 2 `Stage rework`.
- 결과: 요약 바에 "Stage technical recheck share: 11.1% (11 of 99) … Same activity recorded twice in one case: 1% (1 of 99)". 지도는 1% 규칙(Technical Troubleshooting/Recheck "+2", "1 case repeat")만 강조한다(08). Overview 문구 "needed a technical recheck **or a repeated check**"와 Analysis 지표 이름이 다르다. Implementation 표의 "Extra repeats 2"와 Design KPI "Cases with repeated steps"까지 같은 개념에 이름이 3~4개다.

**A-4. Design 제목이 엔진 proposal 문장으로 자동 지정**
- 순서: Design → 좌측 Finding "Stage Handover → Stage Setup…" 클릭.
- 결과: 제목 "Review the contributing timestamps and case context to investigate what the interval in…"(21). 이 제목이 Designs 목록, Model 드롭다운, Implementation "Plan from design", BPMN 파일명(`review-the-contributing-timestamps-…-r2.bpmn`), Export에 그대로 쓰인다.

**A-5. 평균 KPI의 "problem cases"가 전체 케이스 목록**
- 순서: Design에서 Average stage preparation ≤ 20 min 저장 → Monitor → KPI 카드 `99 problem cases →`.
- 결과: Evidence 패널 "Average stage preparation · cases off target · 99 cases". 표시되는 분(90.13 min 등)은 준비 시간이 아니라 케이스 전체 기간이다(34). 평균 지표에서 개별 위반을 만들지 말라는 I-3 원칙과 충돌한다(엔진이 contributor를 넘기고 UI가 "problem/off target"으로 표기하는 것으로 추정).

**A-6. 새로고침 시 To-be BPMN 소실**
- 순서: Model → To-be editor → Copy → 편집 → Save new revision(r2) → 새로고침 → `Explore Festival Operations` → Model → To-be editor.
- 결과: 리비전 목록은 남지만 "This revision's XML is not loaded in this browser session … Re-import the file you exported"(41). 원인은 `BpmnRevisionRef` 주석 "XML stays in memory (bpmnDocs) and is never persisted"(`src/state/types.ts:274`). 정직한 안내이지만 시연 중 새로고침하면 결과물을 잃는다.

**A-7. Refine 날짜 선택이 전역 필터를 변경**
- 순서: Process=Audience Entry → Refine → `Fri 07 Aug` → Preset → Run → `Sat 08 Aug`.
- 결과: 상단 "Filtered: 280 of 600" → "320 of 600". D1 시나리오가 사라지고 "2 other scopes … View in Workspace history" 안내가 나온다. 다른 페이지로 이동해도 필터가 유지된다.

**A-8. 데이터 검증 화면의 모순 문구**
- 순서: `Use different data` → `t08-quality-issues.csv` 업로드 → Check and load.
- 결과: 상단 "Your event log, checked and ready for analysis", 토스트 "Loaded bad.csv", 동시에 "Analysis is blocked"(18). 존재하지 않는 날짜 `2026-02-30T00:00:00Z`가 "Use an ISO date … with a T and a timezone" 안내로 분류된다.

**A-9. Workspace history 시나리오 수 누락**
- Export → Workspace history의 Stage 행 "0 scenarios"이지만 해당 JSON의 `genericScenarios` 길이는 1.

### B. DOM 렌더링 오류

**B-1. 자동 번역 환경에서 Analysis 화면 크래시 (`removeChild` / `insertBefore`)**
- 환경 구분: 번역을 켜지 않은 상태에서는 전 페이지를 조작해도 콘솔 오류가 0건이었다. 내장 브라우저에는 번역 기능이 없어, Google 번역과 같은 DOM 변형(각 텍스트 노드를 `<font><font>…</font></font>`로 교체)을 스크립트로 적용해 모의했다.
- 순서: Festival 로드 → Analysis(Frequency) → [번역 모의 적용] → `Performance` 탭 → `Rework` 탭.
- 화면: 페이지 전체가 ErrorBoundary로 대체 "analysis failed to render — Failed to execute 'insertBefore' on 'Node'…" + Retry(13).
- 콘솔:
  ```
  NotFoundError: Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.
  [analysis] NotFoundError: … at span … at div … at zv (index-Czi2ykB_.js:60:64476) at section …
  NotFoundError: Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.
  ```
- 원인 추정: 질문 요약 바(`summary.tsx`)처럼 문장 안에 `{조건부 텍스트}` + `<b>` + `<Link>`를 섞어 렌더링하는 부분. 번역기가 텍스트 노드를 바꿔치기하면 React가 원래 노드를 찾지 못한다. `index.html`과 앱 어디에도 `translate="no"`/`notranslate`가 없다.
- 실제 사용자 환경: 한국어 Chrome에서 영어 페이지를 열면 번역 제안이 자동으로 뜨므로 시연·채점 환경에서 발생할 수 있다. 실제 Chrome 번역 재현은 NOT TESTED.

### C. 레이아웃
- **C-1 토스트 겹침**: 토스트가 `top-14` 가운데에 고정되어 Analysis 모드 탭(Performance~Hand-overs)과 페이지 부제를 가린다(14, 23). Implementation에서는 토스트 2개가 겹쳐 쌓인다(30). 클릭은 통과하지만 시각적으로 가린다.
- **C-2 Help 팝오버**: 그래프 첫 진입 시 모드 도움말이 START 노드와 일부 노드를 덮는다(05, 09).
- **C-3 Hand-over 그래프**: 33개 자원 노드 라벨이 잘리고("DFO26-CLUB-BacklineTech-…"), 미니맵은 거의 빈 상자다(09).
- **C-4 Model Compare**: BPMN 패널이 너무 좁아 글자를 읽을 수 없다(24).

---

## 5. UI/UX 문제와 개선 방안

| # | 문제 | 영향 | 개선 방안 | 우선순위 |
|---|---|---|---|---|
| U1 | Performance 요약과 Finding의 의미 불일치 (A-1) | 시연 첫 장면에서 "공연이 지연 원인"으로 읽힘 | 요약 바가 엔진 Finding과 같은 제외 규칙을 쓰도록: Festival Stage면 Performance Start/End 엣지를 "공연 구간(지연 아님)"으로 별도 표기. 그래프에서는 회색 처리 + 범례 | P0 |
| U2 | 번역 시 크래시 (B-1) | 화면 전체 사용 불가 | `<html translate="no">` + `<meta name="google" content="notranslate">`로 번역 차단(공식 KO/EN 전환으로 대체). 문장 조각은 `<span>`으로 감싸기 | P0 |
| U3 | 토스트가 탭을 가림 (C-1) | 시연 화면 품질 | 토스트를 우하단으로 이동, 최대 1개, 2.5초 | P0 |
| U4 | Design 제목 자동 지정 (A-4) | 모든 하위 화면·파일명 오염 | 제목 = `{레버} · {활동} · {KPI}` 템플릿(예: "Reallocate · Stage Handover→Stage Setup"), 생성 시 제목 입력란에 포커스 | P0 |
| U5 | 새로고침 시 데이터·To-be 소실 (A-6) | 시연 리스크 | 내장 샘플은 자동 재로드. To-be XML은 내장 샘플에 한해 localStorage에 저장(크기 제한 + 안내), 업로드 데이터는 기존 동의 정책 유지 | P0 |
| U6 | Rework 이름 혼동 (A-3) | 수치 해석 혼란 | 명칭 통일: "Technical recheck rate (Festival rule)"와 "Same-step repeat rate (generic)". 지도 하이라이트를 현재 선택 규칙과 일치시키는 토글 | P1 |
| U7 | 역할별 Hand-over 없음 (A-2) | 요구사항 미충족 | `roleHandoffs`로 "Resources / Roles" 토글 그래프 | P1 |
| U8 | 평균 KPI problem cases (A-5) | 잘못된 근거 제시 | 평균형 KPI는 "Contributing cases (all n)" + 케이스별 측정값(준비 시간) 정렬, "off target" 단어 제거 | P1 |
| U9 | Refine 날짜 → 전역 필터 (A-7) | 다른 화면 숫자가 몰래 바뀜 | 날짜를 Refine 로컬 파라미터로 두고 전역 필터를 바꾸지 않기. 또는 바꿀 때 배너 + "Reset filter". D1/D2 결과 나란히 비교 표 | P1 |
| U10 | 내부 용어 노출 | 초보자 혼란 | 아래 목록 정리 | P1 |
| U11 | Model Compare 가독성 | BPMN 비교 설명 어려움 | 위아래 배치 또는 탭 전환(As-is / Observed), BPMN 기본 "Readable" 확대 | P1 |
| U12 | 검증 화면 문구 모순 (A-8) | 신뢰도 | 오류 시 헤더 "Data check found problems", 토스트 경고 톤, 존재하지 않는 날짜 전용 메시지 | P2 |
| U13 | 접근성: 레버·평가 버튼·매핑 select·ROI 입력에 이름 없음 | 키보드/스크린리더 | `aria-label`/`<label htmlFor>` 연결 | P2 |
| U14 | 날짜 입력 로캘 혼재 | 영어 UI 안에 "연도. 월. 일." | KO/EN 전환 시 `lang` 속성과 함께 자연스러워짐. 당장은 표시용 텍스트 병기 | P2 |
| U15 | Monitor 추세 x축 날짜 없음 | 3일 구분 불가 | 날짜가 바뀌는 지점에 날짜 라벨 | P2 |
| U16 | Replay 첫 화면에 토큰이 안 보임 | 기능이 동작하지 않는 것처럼 보임 | Play 시 토큰이 있는 노드로 자동 스크롤/Fit, 상태 카운트를 그래프 위 칩으로 | P2 |
| U17 | 데이터 교체 3단계 | 이동 비용 | `Use different data` 패널에 샘플 카드 포함 | P2 |

**U10 — 노출된 내부 변수명·개발자용 문구 목록**
- 업로드 매핑 필드: `case_id`, `activity_instance_id`, `resource_role`, `process_type`, `cost` (16)
- 오류 코드: `invalid_timestamp`, `duplicate_event_id`, "File row 2"(0-based 데이터 행 번호) (18)
- 자원 라벨: `DFO26-CLUB-StageManager-L (stage_manager)`, 역할 표기 "Foh engineer" (09)
- Finding 문장: "largest mean inter-event gap among the selected preparation transitions", "matched wait gap", "discovered instances" (04)
- 업로드 XES의 Process 선택 값 `stage` (20)
- Export Models: `tobe:model-mxjzwbtc-vnrim:r1` (38)
- CSV `finding_id` 열: JSON 배열 문자열
- Generic queue의 "one qualified worker per gate", "1 servers"
- Landing 하단 "For developers: interface test log" (개발자 섹션이 첫 화면에 노출)

---

## 6. 주요 화면 스크린샷

| 파일 | 내용 |
|---|---|
| [01-landing.jpg](v04-ui-audit/01-landing.jpg) | 첫 화면 |
| [02-festival-overview.jpg](v04-ui-audit/02-festival-overview.jpg) | Festival Overview KPI·Findings (토스트가 부제 위에 겹침) |
| [03-festival-audience-stage-equipment.jpg](v04-ui-audit/03-festival-audience-stage-equipment.jpg) | 일자별 입장 막대, Stage↔Equipment |
| [04-analysis-performance-stage.jpg](v04-ui-audit/04-analysis-performance-stage.jpg) | **A-1** 요약 1순위 Performance Start→End vs Finding |
| [05-analysis-frequency.jpg](v04-ui-audit/05-analysis-frequency.jpg) | Frequency, 도움말 팝오버가 START를 가림 |
| [06-analysis-case-timeline.jpg](v04-ui-audit/06-analysis-case-timeline.jpg) | 케이스 타임라인 + 경로 하이라이트 |
| [07-analysis-variant3.jpg](v04-ui-audit/07-analysis-variant3.jpg) | Variant 선택 |
| [08-analysis-rework.jpg](v04-ui-audit/08-analysis-rework.jpg) | **A-3** 11.1% vs 1% |
| [09-analysis-handovers.jpg](v04-ui-audit/09-analysis-handovers.jpg) | Hand-over 네트워크 |
| [10-analysis-handover-role-focus.jpg](v04-ui-audit/10-analysis-handover-role-focus.jpg) | **A-2** 역할 칩 = 포커스뿐 |
| [11-analysis-patterns.jpg](v04-ui-audit/11-analysis-patterns.jpg) | Patterns |
| [12-analysis-replay-playing.jpg](v04-ui-audit/12-analysis-replay-playing.jpg) | Replay 재생 중 |
| [13-translate-sim-removechild.jpg](v04-ui-audit/13-translate-sim-removechild.jpg) | **B-1** 번역 모의 시 크래시 |
| [14-order-sample-toast-overlap.jpg](v04-ui-audit/14-order-sample-toast-overlap.jpg) | **C-1** 토스트가 모드 탭을 가림 |
| [15-overview-loaded-order.jpg](v04-ui-audit/15-overview-loaded-order.jpg) | 로드된 Overview |
| [16-csv-column-mapping.jpg](v04-ui-audit/16-csv-column-mapping.jpg) | 컬럼 매칭(내부 필드명) |
| [17-csv-loaded.jpg](v04-ui-audit/17-csv-loaded.jpg) | 업로드 성공 |
| [18-csv-validation-errors.jpg](v04-ui-audit/18-csv-validation-errors.jpg) | **A-8** 검증 오류 |
| [19-xes-check.jpg](v04-ui-audit/19-xes-check.jpg) / [20-xes-loaded-generic-finding.jpg](v04-ui-audit/20-xes-loaded-generic-finding.jpg) | XES 업로드 / 일반 규칙 Finding |
| [21](v04-ui-audit/21-design-from-finding.jpg)·[22](v04-ui-audit/22-design-kpi-target.jpg)·[23](v04-ui-audit/23-design-saved.jpg) | Design 생성·목표·저장 (**A-4**) |
| [24](v04-ui-audit/24-model-compare.jpg)·[25](v04-ui-audit/25-model-tobe-editor.jpg)·[26](v04-ui-audit/26-model-reimport-r3.jpg)·[27](v04-ui-audit/27-model-mapping-tobe.jpg) | Model 비교·편집·재가져오기·매핑 |
| [28](v04-ui-audit/28-implementation-opportunities.jpg)·[29](v04-ui-audit/29-implementation-roi.jpg)·[30](v04-ui-audit/30-implementation-rollout-plan.jpg) | Implementation |
| [31](v04-ui-audit/31-monitor-trend.jpg)·[32](v04-ui-audit/32-monitor-throughput.jpg)·[33](v04-ui-audit/33-monitor-drift.jpg)·[34](v04-ui-audit/34-monitor-kpi-offtarget-cases.jpg) | Monitor (**A-5**) |
| [35](v04-ui-audit/35-refine-generic-queue.jpg)·[36](v04-ui-audit/36-refine-gates-d1.jpg)·[37](v04-ui-audit/37-refine-gates-d2.jpg) | Refine |
| [38-export.jpg](v04-ui-audit/38-export.jpg) | Evidence Export |
| [39-festival-finding4-equipment.jpg](v04-ui-audit/39-festival-finding4-equipment.jpg) | Finding 4 이동 결과 |
| [40-analysis-1024.jpg](v04-ui-audit/40-analysis-1024.jpg) | 1024×768 |
| [41-model-tobe-lost-after-refresh.jpg](v04-ui-audit/41-model-tobe-lost-after-refresh.jpg) | **A-6** 새로고침 후 To-be 소실 |

---

## 7. Design–To-be BPMN 연계 설계 (제안 A)

### 7.1 목표 흐름
```
Design (저장된 개선 전략)
  └─ [Generate To-be draft]  ← Design 화면 하단 + Model To-be 탭 빈 상태
        ↓ (규칙 기반 변환, AI 아님)
  Draft preview: 원본 As-is vs Draft 차이 목록 + 다이어그램 하이라이트
        ↓ [Accept as revision] / [Discard]
  bpmn-js Modeler에서 직접 편집 → [Save new revision] (기존 기능)
```

### 7.2 레버별 변환 규칙 (결정적, 되돌리기 가능)
초안 생성은 **기존 As-is XML을 복사한 뒤 bpmn-js `modeling` API로 변경을 적용**한다. 새 편집기를 만들지 않고 `BpmnModeler.tsx`가 import한 모델러 인스턴스와 command stack을 그대로 쓴다. 따라서 Undo/Redo로 되돌릴 수 있다.

| 레버 | 대상 | 변환 | 안전 가드 |
|---|---|---|---|
| Eliminate | 선택 task 1개 | 들어오는 흐름과 나가는 흐름을 이어 붙이고 task 삭제 | task 이름이 Check/Inspection/Security/Verification이면 생성하지 않고 경고만(“안전 점검 제거는 제안하지 않음”) |
| Simplify | task | 이름에 접미 " (simplified)" + documentation에 To-be change 문구 | 구조 변경 없음 |
| Automate | task | `bpmn:Task` → `bpmn:ServiceTask` 교체(`bpmnReplace`) | 위험도 High 또는 미평가면 UserTask 유지 + 주석 |
| Reallocate | task + 자원 | 대상 lane이 있으면 task를 해당 lane으로 이동, 없으면 TextAnnotation "Owner: …" | lane 자동 생성 금지 |
| Parallelize | 연속 task 2개(A→B) | AND split/join 삽입 | 로그에서 A→B 순서가 100%이고 B가 A의 산출물을 쓰는지 알 수 없으므로 항상 "dependency unknown" 주석 + 사용자 확인 필수 |
| Reorder | 연속 task 2개 | 두 task의 순서를 바꿔 흐름을 다시 연결 | gateway가 사이에 있으면 비활성 |
| Standardize | task | documentation 추가 + 지정 시 XOR 분기 하나를 기본 경로로 표시 | 구조 변경 최소 |

지원하지 않는 조합(subprocess, 이벤트 기반 gateway, 다중 pool 사이 이동)은 "draft not generated — edit manually" 상태로 남긴다(V03 원칙: 가짜 편집기 금지).

### 7.3 데이터 구조 (UI 상태, 엔진 계약 변경 없이 시작 가능)
```ts
// src/state/types.ts (additive, optional)
export interface ToBeChange {
  id: string;
  kind: 'remove_task' | 'retype_task' | 'rename_task' | 'move_to_lane'
      | 'insert_parallel' | 'swap_order' | 'annotate';
  /** BPMN element ids in the source (As-is) model. Never activity labels. */
  targetIds: string[];
  /** Original log activity names, kept verbatim for mapping (not translated). */
  activities: string[];
  params?: Record<string, string>;      // e.g. { taskType: 'bpmn:ServiceTask', laneId: 'Lane_FOH' }
  status: 'applied' | 'skipped_guard' | 'unsupported';
  reason?: string;                      // guard message key, e.g. 'guard.safety_check'
}

export interface ToBeDraft {
  designId: string;
  sourceRef: string;                    // e.g. 'stage_as_is.bpmn' or 'tobe:<modelId>:r2'
  sourceHash: string;                   // detect stale draft if As-is changed
  lever: RedesignLever;
  changes: ToBeChange[];
  createdAt: number;
  approvedAt: number | null;            // set on "Accept as revision"
}

// BpmnRevisionRef additive
//   draftOf?: string;   // ToBeDraft id when revision came from a generated draft
//   changeIds?: string[];
// DesignRecord additive
//   toBeDraftId?: string | null;
```
- 미리보기는 `parseBpmn()`(src/lib/bpmn.ts)으로 원본과 초안을 파싱해 노드/흐름 차이를 계산하고, 변경된 요소에 bpmn-js marker(`canvas.addMarker(id, 'pp-changed')`)를 붙인다.
- 승인하면 기존 `Save new revision` 경로로 `BpmnRevisionRef`를 만든다(`note: 'Generated from design'`, `designId`).
- **영구 저장 문제(A-6)**: Festival 내장 샘플에 한해 To-be XML(약 25 KB)을 `localStorage`의 `processpilot.bpmn.v1:{modelId}:{rev}`에 저장하고 총 2 MB 한도를 둔다. 업로드 데이터는 현재처럼 "Export 후 re-import" 안내를 유지한다.

### 7.4 엔진 연동
- 변환 자체는 UI 측 BPMN 조작이다(엔진은 BPMN XML을 다루지 않음). 엔진 변경은 필요 없다.
- 초안 승인 후 기존 `getBpmnComparison(reference, …)`에 To-be를 넣어 **매핑 커버리지와 허용되지 않는 전이 수 변화**를 미리보기 패널에 표시한다(예: "Removing Line Check: 50 logged transitions would no longer be allowed"). 이미 To-be r3 매핑에서 동작을 확인했다(27).
- 시뮬레이션과 연결하지 않는다(V03: "BPMN editing does not automatically change simulation").

### 7.5 UI 배치
- Design 7단계 하단: `Generate To-be draft` (레버 + 활동이 선택되어야 활성).
- Model › To-be editor 빈 상태: 기존 3버튼 앞에 "From design: Reallocate · Stage Handover" 카드 + `Generate draft`.
- 미리보기 모달: 좌측 변경 목록(체크박스로 개별 제외), 우측 Modeler(read-only) 하이라이트, 하단 `Accept as r{n}` / `Edit manually` / `Discard`.

---

## 8. 한국어/영어 전환 구현 방안 (제안 C)

### 8.1 범위 측정
- TSX 27개, 약 9,900줄. JSX 텍스트 노드 약 **460개**, `label/title/placeholder/help/question` 속성 문자열 약 **315개**를 정규식으로 셌다. 템플릿 문자열을 포함하면 UI 문자열은 **약 900~1,100개**로 추정한다.
- 엔진이 생성하는 영어 문장: `Finding.text/proposal/definition`, `Metric.definition`, 검증 메시지 등(`src/engine/findings.ts` 외). 이 문장들은 Export와 저장 레코드에 원문으로 남아야 한다.
- 숫자·날짜 서식은 `src/lib/format.ts`에 모여 있다(`en-US`, `en-GB` 하드코딩 3곳). 전환이 쉽다.

### 8.2 번역하지 않는 값 (불변 목록)
| 구분 | 예 | 처리 |
|---|---|---|
| 원본 이벤트 로그 값 | activity 이름 `Stage Handover`, case ID `PERF-D1-RIVER-01`, resource `DFO26-…` | 항상 원문. 번역 함수에 넣지 않음 |
| activity ID / BPMN task id·name | `Task_StageSetup`, BPMN `name` | 원문. 매핑 비교는 원문 문자열로 |
| KPI key / metricId | `stage_preparation_mean` | key 고정, **표시 이름만** `t('kpi.stage_preparation_mean.name')` |
| 엔진 Finding/definition 원문 | `Finding.text` | 저장·Export는 원문. 화면은 `rule` + 값으로 템플릿 렌더(아래) |
| Export 파일 내용 | JSON key, CSV 헤더 | 영어 고정(재현성). Export 화면에 "Files are always in English" 안내 |
| 사용자 입력 | Design 제목·근거 | 입력한 그대로 |

### 8.3 구현 방식
- 라이브러리 없이 경량 구현(번들 증가 최소): `src/i18n/{en,ko}.ts`(평면 key → 문자열/함수), `I18nProvider`, `useT()` 훅, `localStorage['processpilot.lang']`, `<html lang>` 동기화.
- 엔진 문장 표시: `Finding.rule`(`slow_transition`, `stage_readiness`, `stage_recheck_rate` 등)과 `metricId/edge/value/n`을 써서 `t('finding.slow_transition', { from, to, value })`로 렌더한다. `rule`이 없는 레거시 Finding은 원문 영어를 보여주고 "원문" 배지를 붙인다. `displayEngineText()`(kpiCatalog.ts)가 이미 표시 전용 변환을 하므로 같은 위치에 연결한다.
- `kpiCatalog.ts`의 `NAMES`를 i18n 사전으로 옮긴다(이미 key 기반이라 쉬움).
- 번역기 크래시(B-1) 대응을 겸해 `translate="no"`를 설정한다. 공식 KO/EN 토글이 브라우저 번역을 대체한다.
- 테스트: (1) 사전 key 누락 검사 단위 테스트 (2) 언어 전환 전후 Export JSON의 바이트가 같은지 확인하는 테스트 (3) 매핑 결과(`getBpmnComparison`)가 언어와 무관한지 확인.

### 8.4 작업량 추정
| 단계 | 내용 | 규모 |
|---|---|---|
| 1 | 인프라(provider, 훅, 토글, format 로캘) | 0.5일 |
| 2 | 내비게이션·페이지 제목·질문·버튼·빈 상태(시연 동선 우선) | 1일 |
| 3 | Inspector·Finding 템플릿·KPI 이름·도움말 | 1일 |
| 4 | 업로드/검증 메시지, Implementation/Refine 폼, 나머지 | 1~1.5일 |
| 5 | 검수(한국어 길이로 인한 레이아웃 깨짐, 1440/1024) | 0.5일 |

제출일(12/14)을 고려하면 **전체 전환은 위험하다**. 권장: P0로 `translate="no"`만 적용하고, 한국어는 시연 동선 화면(Festival Overview, Analysis 탭 이름·질문, Design 단계 제목)에 한해 P2로 진행한다. V03_FINAL §2 "English interface (course language)" 결정과 충돌하므로 학생의 승인이 필요하다.

---

## 9. 엔진 API 및 계약 변경 필요 사항

| # | 필요 사항 | 변경 위치 | 성격 |
|---|---|---|---|
| E1 | Performance 순위 제외 규칙을 UI가 재사용하도록 노출: `getPerformance()` 결과의 gap에 `rankEligible: boolean`(Festival Stage의 Performance Start/End = false) 추가. 또는 `getFestivalStageExcludedEdges()` 헬퍼 | `src/v03-contracts.ts`, `src/engine/performance.ts` | additive, 선택 필드 |
| E2 | 평균형 KPI의 근거 유형 구분: `Metric.evidenceKind: 'problem_cases' \| 'metric_contributors'`(Finding에는 이미 있음)를 Metric/TargetEvaluation에 추가하고, contributor별 측정값(`caseValues?: {caseKey, value}[]`) 제공 | `src/contracts.ts`, `src/engine/kpis.ts`, `festival-kpis.ts` | additive. A-5 해결에 필요 |
| E3 | Finding 표시 템플릿용 파라미터: `Finding.params?: Record<string, string \| number>`(from, to, metricLabelKey). 현재 `rule`/`edge`/`value`로 대부분 가능하므로 선택 사항 | `src/contracts.ts`, `findings.ts` | additive, i18n용 |
| E4 | 역할 hand-over: 엔진은 이미 `roleHandoffs` 제공 → **엔진 변경 불필요**, UI만 구현 | — | — |
| E5 | `Finding.proposal`을 설계 제목으로 쓰지 않도록 UI 변경 → 엔진 변경 불필요 | — | — |
| E6 | To-be 초안(§7): 엔진 변경 불필요. UI 상태 타입(`ToBeDraft`, `ToBeChange`, `BpmnRevisionRef.draftOf`) 추가 | `src/state/types.ts` (UI 소유) | additive |
| E7 | Refine 날짜를 전역 필터와 분리: `compareAudienceGates(traces, { day })`는 이미 day 옵션 지원 → UI 상태만 변경 | — | — |
| E8 | Export 범위: "모든 범위 번들" 옵션(현재 + Workspace history 레코드 합본). 엔진 아님, Export DTO 확장 | `ExportPage.tsx`, export 직렬화 | additive |

계약 문서(`docs/V03_CONTRACT.md`)를 고쳐야 하는 것은 E1·E2·E3뿐이다. 모두 optional 필드라 기존 저장 레코드와 테스트 150개는 호환된다.

---

## 10. 개발 우선순위

### P0 — 제출 전 반드시 (시연 품질·오류)
1. **B-1** `translate="no"` + `notranslate` meta (번역 크래시 차단). 작업 15분, 위험 낮음.
2. **A-1** Performance 요약 바에서 Festival Stage의 Performance Start/End 제외(또는 "공연 구간" 별도 표기). 엔진 Finding과 같은 규칙 사용(E1 없이도 UI에서 `performanceMarkers`와 같은 상수로 우선 처리 가능).
3. **C-1** 토스트 위치를 우하단으로 이동하고 최대 1개로 제한.
4. **A-4** Design 기본 제목을 `레버 · 활동` 템플릿으로 변경. 생성 시 제목 입력에 포커스.
5. **A-6** 최소 대응: 내장 Festival 샘플은 새로고침 후 자동 재로드. 시연 중 새로고침하지 않는다는 운영 수칙도 함께.

### P1 — 시연 흐름 이해도
6. 각 메뉴 사용 가이드 카드 + 다음 단계 버튼(§6 B, 아래).
7. **A-3** Rework 명칭 통일과 지도 하이라이트 규칙 토글.
8. **A-5** 평균 KPI 근거 표기 수정(E2 또는 UI 문구만이라도 "Contributing cases").
9. **A-2** 역할 Hand-over 그래프(엔진 준비됨).
10. **A-7** Refine 날짜를 전역 필터와 분리하고 D1/D2 비교 표.
11. Model Compare 레이아웃(위아래 배치).
12. 내부 용어 정리(U10).
13. **§7 Design→To-be 초안 생성** (Automate/Reallocate/Eliminate 3개 레버부터).

### P2 — 여유가 있으면
14. 한국어/영어 전환(§8), 날짜 로캘.
15. 검증 화면 문구(A-8), 접근성 라벨(U13), 추세 x축 날짜, Replay 자동 Fit, 데이터 교체 단축, Workspace history 시나리오 수(A-9), Export 전체 범위 번들(E8).

### 제안 B — 분석 기능별 사용 가이드 설계
각 페이지 제목 아래에 접을 수 있는 1줄 가이드(첫 방문 시 펼침, `localStorage`에 접힘 상태 저장)를 둔다. 형식: **목적 · 할 일 · 읽는 법 · 다음 →(버튼)**. 모드 도움말 팝오버(C-2)는 이 카드로 대체해 그래프를 가리지 않게 한다.

| 화면 | 목적 | 할 일 | 읽는 법 | 다음 버튼 |
|---|---|---|---|---|
| Frequency | 실제 작업 순서 | 상자·화살표 클릭 | 숫자=횟수, 굵기=빈도 | Performance 보기 |
| Performance | 시간이 걸리는 구간 | 빨간 화살표 클릭 | 평균 간격과 n. 공연 구간은 제외 | 근거 케이스 → Design |
| Variants | 흔한 경로 | 왼쪽 경로 선택 | 비율·누적 | Rework 보기 |
| Rework | 반복 단계 | 규칙 선택(Festival/일반) | 반복 케이스 비율 | Design |
| Hand-overs | 업무 전달 | Resources/Roles 토글 | 화살표=연속 단계 담당자 변경 | Design(Reallocate) |
| Patterns | 분기·루프 후보 | 패턴 클릭 | 후보일 뿐 gateway 증명 아님 | Model 비교 |
| Replay | 시간 흐름 | Play | 배지=현재 위치 케이스 수 | Monitor |
| Design | 개선 전략 | Finding → 레버 → 목표 | suggested는 규칙 기반 | To-be 초안 / Implementation |
| Model | 참조 vs 관측 | 매핑 확인 → To-be 편집 | 매핑률·허용되지 않는 전이 | Implementation |
| Implementation | 자동화·ROI·계획 | 활동 평가, 가정 입력 | 점수=휴리스틱, ROI=가정 | Monitor |
| Monitor | 목표 대비 | 목표 설정, 완료 활동 지정 | off target, 추세 | Refine |
| Refine | What-if | 날짜·게이트·Run | modeled ≠ 실측 | 계획에 반영 |

구현: `src/components/ui.tsx`에 `<PageGuide id purpose todo read next={{label, page}} />` 하나를 추가하고, 문자열은 §8 i18n 사전에 넣는다.

---

## 11. 최종 시연 영상 권장 동선 (2분 40초 내외)

전제: 시연 전 **브라우저 자동 번역 끄기**(P0-1 적용 전이라면 필수), 1440×900, 새로고침하지 않기(A-6), Festival 샘플만 사용. 단계마다 클릭 수를 적었다.

| 시간 | 화면 | 조작 | 말할 포인트 | 현재 상태 |
|---|---|---|---|---|
| 0:00–0:15 | Landing | `Explore Festival Operations` (1) | 가상 페스티벌 3개 프로세스, 브라우저 내 처리 | 그대로 가능 |
| 0:15–0:35 | Festival Overview | 읽기 (0) | 준비 정시율 51.5%, 입장 대기 1.5분, 장비 93% | 그대로 가능 |
| 0:35–1:05 | Analysis › Performance | Finding 1 `Stage performance map` (1) → Inspector Finding `Show evidence` (1) → 케이스 1개 (1) | Stage Handover→Setup 9.52 min(n=99), 실제 타임라인 | **A-1 수정 전에는** 요약 바를 말로 넘기고 Inspector Finding만 보여 줄 것 |
| 1:05–1:20 | Analysis › Rework / Hand-overs | 탭 2회 (2) | 재점검 11.1%(11/99), 가장 잦은 전달 FOH→Stage manager 21회 | 가능. Rework는 "Festival 규칙 11.1%"만 언급 |
| 1:20–1:45 | Design | `Design an improvement` (1) → Reallocate (1) → KPI Average stage preparation ≤ 20 (입력) → Save (1) | 측정 23.25 min vs 목표 20 min, 근거 케이스 유지 | 가능. **녹화 전 제목을 직접 수정**(A-4) |
| 1:45–2:00 | Model | `Draw the To-be model` (1) → Compare 1초 → To-be `Copy` (1) → task 이름 변경 → Save revision (1) | 매핑 9/9, 허용 전이 571/571, To-be는 사본 | 가능(§7 초안 생성이 구현되면 이 단계를 `Generate draft`로 교체) |
| 2:00–2:20 | Refine (Audience) | Overview Finding 3 `What-if: gates 3 → 4` (1) → `Sat 08 Aug` (1) → Preset (1) → Run (1) | D2 43.2 s → 6.6 s, p95 2.42 min → 43 s, **modeled** | 가능. Stage와 다른 프로세스라는 점을 말로 구분 |
| 2:20–2:35 | Implementation / Monitor | `Send to rollout plan` 또는 Monitor 이동 (1–2) | 목표 off target 표시, 계획 진행률 | Send to rollout plan은 NOT TESTED → 녹화 전 확인 필요 |
| 2:35–2:45 | Evidence Export | `Download evidence JSON` (1) | 모든 수치에 근거·정의 | 가능(범위가 현재 프로세스임을 인지) |

대안: Replay(12)는 첫 화면에서 토큰이 거의 보이지 않으므로, 쓰려면 그래프를 미리 Performance End 근처로 스크롤해 두거나 6 h/s로 재생한다.

---

## 부록 — 검수 중 하지 않은 일
- 제품 코드, 엔진, 계약, 데이터 파일 수정 없음. 추가한 파일은 이 보고서와 `reports/evidence/v04-ui-audit/*.jpg`뿐.
- 커밋, 푸시, 배포 없음.
- 브라우저 `localStorage`(`processpilot.workspaces.v2`)에 검수 중 만든 Design 1, 목표 1, 계획 1, 시나리오 3, BPMN 리비전 참조 3이 남아 있다. 이 데이터는 내장 브라우저 프로필에만 있고 학생의 Chrome과는 무관하다.
