# ProcessPilot v0.3 엔진 릴리스 후보

2026-11-29 KST · 기준 `91a10ff` · Festival DFO26 합성 표본, seed `20261127`

**엔진 GO · 전체 릴리스 NO-GO.** 실제 Festival 데이터에서 시간 정의, 반복 분모, 역할 근거, 일별 완료 및 게이트 모델을 검증했다. 전체 GO에는 아래 UI 인수인계 항목의 연결과 통합 브라우저 확인이 필요하다.

## 작업 범위

- 시작 시 `main`과 로컬 `origin/main`은 `91a10ff`, `fix/rc-ui` worktree도 `91a10ff`, `feat/v03-ui` worktree는 `2c4904e`였다. 세 worktree의 초기 상태는 clean이었다. `fix/rc-engine` 브랜치는 `91a10ff`를 가리켰다. 엔진 변경은 지정된 `processmining_final` worktree에 작업 트리 변경으로 남겼다.
- CSV 보안 패치 `ee1ceed`는 기준 커밋에 포함됐다. 작업 범위는 엔진, 어댑터 타입, 계약 문서 및 검증이다. 합성 CSV/XES, BPMN 및 교대 원본의 Git diff는 비어 있다. Git 이력, 배포 및 Claude UI worktree는 학생과 UI 담당 범위다.
- 독립 검수의 Replay 오류와 수동 탐색 화면을 대조하고 이전 Festival 통합의 측정값과 provenance 비교 규칙을 재사용했다. [독립 검수](../../docs/processpilot-audit.html#bugs) · [Replay 오류 캡처](../../docs/audit-screenshots/06-replay-error.jpg) · [Phase 3 엔진](phase-3-engine.md) · [이전 Festival 통합 검증](phase-3-festival-integration.md)

## P0-A · Replay

기존 Play 루프는 `performance.now()`의 샘플 차이를 초로 바꾼 뒤 `speed * 60_000`을 곱한다. 이 값이 소수 밀리초인 경우 `Math.min/Math.max`는 범위만 제한하므로 소수 cursor가 `getReplayFrame`에 도달한다. 실제 Festival Stage CSV와 외부 CSV에서 첫 타이머 샘플을 `100.001 ms`, 설정을 `10 min/s`로 재현했다. 프레임의 날짜 범위 안에 있는 cursor가 두 데이터에서 모두 정수 검사를 통과하지 못하고 검수의 오류 문구와 일치했다. 수동 슬라이더의 정수 cursor는 성공한다.

로컬 기준 화면의 Chrome 테스트에서도 소수 밀리초 샘플이 나오도록 타이머 정밀도를 제어했다. Festival Stage와 업로드한 외부 CSV에서 각각 `1786067100363.9421`과 `1795738020956.9343`이 전달되며 같은 UI 오류가 표시됐다.

`advanceReplayCursor`는 고정 앵커와 누적 wall-clock 밀리초를 사용해 정수 로그 시각을 계산한다. `[startMs, endMs)`의 마지막 시각 `endMs - 1`에서 `ended`를 반환한다. 회귀 테스트는 시작, 중단 지점 유지, 이어 재생, 속도 변경 후 재앵커링, 짧아진 범위의 종료, 시작 위치 복귀, 새 프로세스 인덱스 및 exclusive end 검사를 포함한다. 프레임 API의 정수 및 범위 검사는 기존 조건을 유지한다. [회귀 테스트](../../tests/v03/release-candidate.test.ts) · [Replay 구현](../../src/engine/replay.ts)

| Chrome 검증 | 결과 |
|---|---|
| 현재 Claude UI + RC 엔진의 임시 사본 | 두 데이터에서 시작, 일시정지, 이어 재생, 속도 변경, 범위 변경, 종료, 재시작 통과. Stage 변형을 선택하고 Audience로 전환하면 이전 변형 ID가 남아 `Choose variants from this replay index.`가 표시됐다. |
| Replay 스코프 초기화와 정수 앵커를 연결한 임시 검증 사본 | 위 조작과 Stage 변형 선택 후 Audience로 전환 모두 통과. 새 프로세스에서 전체 사례, 시작 cursor 및 Play 상태가 초기화됐다. 브라우저 예외 0건. |

검증에 사용한 UI 연결은 아래 표에 적었다. Claude의 작업 트리에는 적용 대기 상태다.

## P0-B/C · Stage 시간과 재점검

| 측정 | 값 | 관측 정의 |
|---|---:|---|
| 공연 구간 `Performance Start → Performance End` | 32.11분 · n=99 | Inter-event gap. 공연 시작과 종료 마커 사이의 경과 |
| `Stage Handover → Stage Setup` | 9.52분 · n=99 | Inter-event gap. 인계 완료부터 Setup 완료까지의 경과 |
| `Stage Handover → Stage Setup` | 0.66분 · n=99 | Matched wait gap. 인계 완료부터 매칭된 Setup 시작까지의 비음수 간격 |
| `Stage Setup` | 8.87분 · n=99 | Matched service time. Setup의 매칭된 시작부터 완료까지의 경과 |
| 무대 준비 평균 | 23.25분 · n=99 | 첫 인계 시작부터 Stage Ready까지 |
| Stage 정시 준비율 | 51/99 · 51.5% | 유효한 준비·예정 시각이 있는 사례 중 `Stage Ready ≤ scheduled_start` |
| Stage 기술 재점검율 | 11/99 · 11.1% | 발견 시퀀스가 있는 Stage 사례 중 `Technical Recheck` 또는 설정된 점검 활동의 추가 발생이 있는 사례 |
| 동일 활동 반복 사례 비율 | 1/99 · 1.0% | 발견 시퀀스에서 같은 활동이 두 번 이상 기록된 사례. 비인접 반복 포함 |

- 9.52분에는 Setup 작업시간 8.87분과 매칭 대기 간격 0.66분이 포함된다. 반올림 전 두 값의 합은 9.5244107744분이다. 가장 긴 Stage 매칭 준비 간격은 `Technical Recheck → Technical Troubleshooting`의 0.84분이며, 2회가 1개 사례에 집중돼 지원도 `low`다. 이 시간은 조사 후보를 고르는 근거다.
- Festival Stage Findings는 정시 준비와 기술 재점검을 먼저 제시한다. 정시 준비 Finding은 지각 48개 사례, 기술 재점검 Finding은 해당 11개 사례를 연결한다. 준비 전이 순위는 공연 시작·종료 마커가 끼는 전이를 제외한다. 전체 DFG 및 Performance는 공연을 포함한 모든 값을 유지한다. 같은 Stage 로그에 Festival 규칙을 끄면 32.11분 공연 구간이 일반 inter-event 순위의 첫 항목이고 Stage 전용 Finding은 생성되지 않는다.
- Stage 사례 `PERF-D2-CLUB-02` 하나에서 `Technical Recheck`와 `Technical Troubleshooting`이 각각 3회 발생했다. 로그 전체에서 두 활동은 각각 13회 기록됐다. 각 활동의 추가 반복은 2회이고 합은 4회다. 고유 반복 사례는 1개다. 원래 정밀도를 저장한다. 5% 최대값 같은 위반 문구는 명시적으로 입력된 목표를 평가할 때만 나온다. 새 `Finding.target`에는 원래 목표값과 단위, 방향을 담는다.

## P0-D · 역할별 Hand-over

기존 Stage 그래프의 자원 33개, 방향 쌍 72개, 인계 375회를 확인했다. 역할별 그래프는 5개 역할, 방향 쌍 10개, 동일 역할 인계 2회, 다른 역할 인계 373회, 역할 미확인 0회였다. 두 동일 역할 인계는 서로 다른 Stage Manager 자원 간 인계다. `stage_manager → backline_tech` 및 `foh_engineer → stage_manager` 각 99회다.

두 뷰의 모집단은 같은 사례 내 실제 인접 point/complete 단계에서 서로 다른 두 식별 가능한 자원이다. 역할 뷰는 그 두 이벤트에 명시된 `resource_role` 값으로 묶는다. 한쪽 역할이 비어 있으면 자원 뷰에 남는다. 반대쪽 이벤트나 자원 전체 역할 목록으로 보완하지 않는다. 각 역할 방향 쌍의 `observations`가 사례, 양쪽 활동, 자원 원본 이름과 ID, scoped key, 시각, source order를 보존한다.

## P0-E · Audience 일별 완료와 모델

날짜 경계는 manifest의 `Asia/Seoul`이다. 첫 `Join Entry Queue`의 날짜로 시도와 모델 입력을 분류한다. 유효한 `Entry Complete`의 날짜로 성공 완료를 센다. 자정 이후의 완료는 완료가 기록된 날짜에 들어간다.

| 운영일 | 입장 시도 | 성공 완료 | 최대 시간당 성공 완료 | 첫–마지막 관측 이벤트 (KST) |
|---|---:|---:|---:|---|
| 8월 7일 | 280 | 278 | 225 | 12:00:30–14:01:31 |
| 8월 8일 | 320 | 309 | 255 | 12:00:04–14:00:50 |
| 전체 | 600 | 587 | 255 | 연속 모델 범위에 야간 경과 포함 |

관측 범위는 이벤트 시각을 사용한다. manifest의 12:00–14:00 표기는 North Gate 표본 수집 가정이다. 마지막 하류 작업은 14시 이후에도 기록된다. 일별 `completionHours`는 첫·마지막 관측 현지 시간 사이의 완료 0건도 보존한다. 기존 전체 기간 모델과 처리량 버킷도 유지된다.

12시·13시·14시 버킷의 성공 완료는 8월 7일 **225 / 49 / 4**, 8월 8일 **255 / 53 / 1**이다. 별도 경계 테스트에서 자정 전 도착과 자정 후 완료를 각 날짜로 집계하고 중간 두 시간의 완료 0건을 확인했다.

| 기간 | 관측 대기 평균 / p95 / 최대 (분) | 3개 게이트 모델 (분) | 4개 게이트 모델 (분) | 모델 종료 경과 / 처리량 |
|---|---:|---:|---:|---:|
| 8월 7일 (280) | 2.197 / 6.100 / 6.917 | 2.023 / 5.900 / 6.733 | 0.454 / 2.100 / 2.600 | 120.100분 / 139.88건/시간 |
| 8월 8일 (320) | 0.892 / 2.567 / 3.367 | 0.719 / 2.417 / 3.167 | 0.110 / 0.717 / 1.017 | 119.283분 / 160.96건/시간 |
| 연속 전체 (600) | 1.501 / 5.250 / 6.917 | 1.328 / 5.083 / 6.733 | 0.271 / 1.700 / 2.600 | 1,558.850분 / 23.09건/시간 |

모든 시도가 모델 입력으로 채택됐다. 두 시나리오는 동일한 도착 시각과 매칭된 `Ticket Verification` 서비스시간 배열을 사용한다. 관측 대기는 대기열 진입부터 검표 시작까지라 보행을 포함한다. FCFS 모델은 검표 스테이션 대기를 추정한다. 3→4는 게이트당 적격 인력 1명 가정에서 인력 1명을 더 쓴다. 표의 종료 경과와 모델 처리량은 각 기간 내 두 시나리오에서 동일했다. 연속 전체의 종료 경과에는 일별 종료 경과의 합보다 1,319.47분이 더 들어간다.

## 추가 검증

| 항목 | 결과 |
|---|---|
| CSV/XES | 기존 전체 및 개별 Festival 데이터 쌍의 비교 절차를 RC에서 348/348 통과했다. 6,519 이벤트, 842 사례, 제외 0, 검증 이슈 0. 새 역할 인계 관측의 row provenance는 event ID로 대응했다. 온전한 원본 출처를 유지하며 세 집계의 실수 차이는 최대 `1.42e-14`분이었다. |
| BPMN | Stage As-is의 9개 매핑 활동에서 전이 571회 검사, 건너뜀 0, 위반 0. 별도 메모리 대조 사례 `RC-CONTROL`의 `Stage Handover → Performance End`를 추가하면 전이 572회 중 위반 1회와 원 사례 키가 검출된다. 비교 범위는 지원되는 BPMN 요소를 통과하는 인접 Task 허용 관계다. |
| 교대 | `resource_shifts.csv`는 166행, 59개 자원이다. 기존 독립 검증 C10은 교대 밖 배치, 미등록 자원, 배치 불가 활동 각 0건이다. 앱의 `kpiContextFor`는 이 파일을 로드하거나 `KPIContext.shifts`를 넘기지 않는다. `resource_utilization`과 `resource_out_of_shift_minutes`는 실제 Festival 앱 경로에서 N/A다. [독립 교대 검증](festival-data-validation.md) |
| CSV 보안 | 생성 CSV 8종(KPI, DFG, 변형, Performance, 자원, 인계, Finding, 검증 이슈)과 전체 Plans, Implementation의 개별 계획은 공통 `downloadCSV → serializeCsv`를 거친다. 검증용 고정 UI fixture는 사용자 데이터 없이 상수 그대로 내려받는다. 수식 접두어 이스케이프와 UTF-8 BOM 회귀 검사를 실행했다. [직렬화 테스트](../../src/lib/files.test.ts) |

## UI 인수인계 · Claude

| 화면 | 연결 사항 |
|---|---|
| Replay | `AnalysisPage.tsx`의 `<ReplayBar>`를 `key={JSON.stringify(scope)}`로 스코프마다 새로 마운트한다. `modes.tsx`에서 초기화 effect는 `[idx]`에 의존하며 `setVariant('all')`도 수행한다. `[playing, speed, win]` 타이머 effect가 시작할 때 최근 cursor를 앵커로 캡처하고 `advanceReplayCursor(win, anchor, performance.now() - wallStart, speed)`를 호출한다. `ended`에서 interval을 정리한다. 범위 편집 시 일시정지하고, slider는 `step={1}`, `datetime-local`은 `step="0.001"` 및 초·밀리초까지 표시한다. |
| Analysis · Performance | 상단 준비 전이 요약은 Stage Findings의 준비 순위를 사용한다. 전체 Performance 그래프에는 공연 구간도 표시한다. `Inter-event gap`, `Matched service time`, `Matched wait gap` 세 용어를 동일하게 사용하고 9.52분은 이벤트 간격으로 표시한다. |
| Findings · Design · Monitor · Export | `stage_recheck_rate`는 **Stage technical recheck rate**, `rework_case_rate`는 **Same-activity repeat case rate**로 공통 카탈로그에서 표기한다. 근거는 `Metric.definition`/`Finding.definition`을 사용한다. `stage_readiness`를 Stage Findings에 노출한다. `Finding.target`과 `Finding.value`는 화면에서만 포맷한다. 생성 CSV에 사람이 읽는 이름과 정의를 추가하고 기존 열 및 보안 경로를 유지한다. |
| Analysis · Hand-overs | `resources.data.roleHandoffs`가 있는 경우 역할/자원 뷰를 제공한다. `kind`, `withinRoleCount`, `crossRoleCount`, `unclassifiedCount`를 사용한다. `observations`의 자원과 사례를 inspector에서 열 수 있게 연결한다. |
| Festival · Refine | 시간대는 `dataset.metadata.timezone`을 전달한다. `getAudienceDays`의 완료 집계와 `compareAudienceGates`의 관측/모델 결과를 사용한다. 전체 기간은 `day` 생략으로 지원한다. 날짜별 관측 범위, 0건, 성공 입장과 전체 시도, 평균/p95/최대, 모델 표지를 보존한다. |

[변경된 타입과 API](../../docs/V03_CONTRACT.md#release-candidate-additions--2026-11-29-kst)

## 검사 실행

| 검사 | 결과 |
|---|---|
| Vitest | `npm test` 148/148 통과. 신규 6개. 로컬 병렬 부하 중에는 경계 테스트가 5초 제한을 넘겼으며, 분리 실행과 `--maxWorkers=2 --testTimeout=30000` 실행을 각각 통과했다. |
| TypeScript 및 Production Build | `npm run build` 통과. 기존 500 kB 청크 크기 경고가 표시됐다. |
| Festival 통합 수치 | CSV/XES 및 독립 계산 대조 348/348 통과. |
| 공개 Netlify | 독립 검수 결과를 재현 기준으로 사용했다. 엔진 후보와 UI 후보의 공개 배포는 학생 검수 단계다. |
