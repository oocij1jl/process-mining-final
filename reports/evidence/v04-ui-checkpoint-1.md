# ProcessPilot v0.4 — Checkpoint 1 (Codex 계약 병합 전 독립 UI 작업)

- 작성일: 2026-12-12
- 기준 커밋: `a65e582` (브랜치 `feat/v04-ui`), 커밋하지 않은 작업 트리
- 범위: 기존 API만으로 가능한 P0 UI 수정과 기존 엔진 API 연결. Codex 신규 API를 추측하거나 자체 대체 계산을 만들지 않았다.
- 엔진(`src/engine`), 공통 계약(`src/contracts.ts`, `src/v03-contracts.ts`), Festival 데이터(`public/`)는 수정하지 않았다(`git diff --stat`으로 확인).
- 최종 보고서(`reports/evidence/v04-ui-final.md`)는 계약 병합 후 통합 작업을 마친 뒤 작성한다. 스크린샷은 `reports/evidence/v04-ui-final/cp1-*.jpg`.

## 1. 검증 결과 요약

| 항목 | 결과 |
|---|---|
| `tsc -b` | 오류 0 |
| `npx vitest run` | 15 files, 150/150 통과 |
| `npm run build` | 성공 (main chunk 1.35 MB 경고는 기존과 동일) |
| Production Preview (`vite preview`, 4191) | 1440×900, 1024×768에서 확인. 1024px 가로 넘침 없음 |
| 번역 모의(DOM 텍스트를 `<font><font>`로 교체 + MutationObserver 재번역) | 7개 분석 모드 순환 12회, Inspector 상태 변경 10종, 9개 페이지 전환 12회 → 오류 0건, ErrorBoundary 0회 |

## 2. 완료 항목

### P0-A 기존 UI 오류

| 요구 | 상태 | 내용 |
|---|---|---|
| `translate="no"` 및 notranslate meta | 완료 | `index.html`: `<html translate="no" class="notranslate">`, `<meta name="google" content="notranslate">`, `#root translate="no"`. 빌드 결과에서 속성 확인 |
| 취약한 조건부 텍스트 노드 보강 | 완료 | 원인: 모드 전환 시 React가 같은 `<span>`을 재사용하며 번역기가 바꿔 끼운 텍스트 노드를 `removeChild`하려다 실패(스택 `span > span > div`, 요약 바). 요약 바 결과·Inspector·툴바를 보기별 key로 감싸 통째로 다시 마운트하게 했고, 요약 문장의 조건부 텍스트를 모두 `<span>`으로 감쌌다. 전역 예외 무시나 DOM monkey patch는 쓰지 않았다 |
| 번역 모의 재검증 | 완료 | 수정 전: Performance → Rework에서 "analysis failed to render — removeChild" 재현. 수정 후: 위 표의 시나리오 전부 오류 0. **실제 Chrome 자동 번역은 내장 브라우저에 없어 NOT TESTED** (translate="no"로 Chrome은 번역 자체를 제안·적용하지 않는 것이 정상 동작) |
| 토스트 위치 | 완료 | 상단 중앙 → 좌측 하단(사이드바 폭 224px 안). 탭·제목·우측 버튼과 겹치지 않음 (cp1-04, cp1-08) |
| 그래프를 덮는 도움말 → 접이식 가이드 | 완료 | 그래프 위 절대위치 팝오버 제거. 요약 바 오른쪽 "How to read" 버튼으로 요약 바 아래에 펼침(기본 접힘) |
| Design 자동 제목 | 완료 | 엔진 proposal 문장 대신 `동사/레버: 대상`. 예) Finding에서 생성 시 "Shorten: Stage Handover → Stage Setup", Simplify 선택 시 "Simplify: Stage Handover → Stage Setup". 사용자가 직접 입력한 제목은 덮어쓰지 않음 (cp1-06) |
| Design 하단 저장 | 완료 | 하단 바에 "Save design" 추가, 상단 Save와 같은 조건 (cp1-07) |
| 내부 변수명·개발자 문구 | 부분 완료 | 매핑 필드 `case_id` → "Case ID" 등, 오류 코드 `invalid_timestamp` → "invalid timestamp", 역할 표기 "Foh engineer" → "FOH engineer", Finding 문장 "mean inter-event gap / matched gap / discovered instances" → 평이한 표현(표시 전용), 구버전 문구 "arrives with the v0.3 engine (HandoffSummary.activityPairs)" 삭제. 엔진 Finding 문장에 들어 있는 자원 키(`DFO26-CLUB-StageManager-L (stage_manager)`)는 엔진 텍스트라 남아 있음 |
| 데이터 검증 실패 시 성공 문구·토스트 | 완료 | "Loaded" 토스트를 엔진 데이터 검사 결과가 나온 뒤에만 보냄. 실패 시 경고 톤 "…the data check found problems. Analysis is blocked…". 헤더 부제도 실패 문구로 교체. 존재하지 않는 날짜(2026-02-30T00:00:00Z)는 "ISO 형식이지만 날짜가 존재하지 않음" 안내 추가. 행 번호를 미리보기와 같은 1부터로 통일 (cp1-08) |
| Workspace history 시나리오 집계 | 완료 | 게이트 시나리오 + 일반 큐 시나리오 합산. Stage 일반 큐 시나리오 1건 실행 후 Export에서 "1 scenario" 표시 확인 |
| 접근성 이름 | 완료 | 9개 페이지 `main` 안의 보이는 button/input/select/textarea 전수 검사 결과 이름 없는 요소 0. Implementation 평가 점수 버튼에 "Rule-based: 3 of 5" 형식 이름, 매핑 select에 필드 이름 |
| Performance 정상 공연시간 분리 | **대기** | Codex 공통 Performance 해석 계약 필요. 요약 바는 아직 Performance Start → End 32.11 min을 1순위로 보여 준다(cp1-01) |

### P0-C 미연결 API 연결

| 요구 | 상태 | 내용 |
|---|---|---|
| Role Hand-over (`getResourceAnalysis().roleHandoffs`) | 완료 | Roles / Resources 전환(역할 데이터가 있으면 Roles가 기본). 역할 간 인계 방향·횟수, 역할 내부(within) 표시, 역할 미분류 건수, 선택 시 활동 쌍·자원 쌍·근거 사례 drill-down. Festival Stage: 375건 = 교차 373 + 내부 2, 미분류 0, 최빈 Stage manager → Backline tech 99건 (cp1-05) |
| case highlight의 자원 식별 | 완료 | 표시명 대신 엔진 handoff의 resource key / role로 경로 강조 |
| 자원 이름 잘림 | 개선 | 자원 노드 라벨 2줄 허용(248×64), drill-down 목록은 출발/도착 2줄 표기 |
| Rework 두 지표 구분 | 완료 | "Festival rule"(엔진 KPI `stage_recheck_rate`, 11.1% = 11/99)과 "Same-step repeat rate (generic)"(`getActivityEvidence`, 1% = 1/99) 전환. 차이 설명("별도 이름의 Technical Recheck 단계는 generic 규칙에서 세지 않음"), 선택한 지표의 활동·사례만 그래프에서 강조, total/extra 구분 (cp1-02, cp1-03) |
| Monitor evidence (평균 KPI의 problem cases) | **대기** | Codex `evidenceKind` + 사례별 측정값 계약 필요 |

### 그 밖의 독립 작업

| 요구 | 상태 | 내용 |
|---|---|---|
| 내장 샘플 새로고침 후 복원 (P1-D 일부) | 완료 | 공개 합성 샘플(Festival, Order)만 이름과 선택 프로세스를 `localStorage`에 기억하고 새로고침 시 자동 재로드. 사용자 업로드는 저장·복원하지 않음. 동일 내용이라 dataset id가 같아 저장된 Design 등이 그대로 다시 연결됨 (cp1-04). To-be BPMN XML 복원은 계약 후 진행 |
| Festival Overview Finding → 근거 화면 이동 (P1-G 일부) | 완료 | Stage 정시 준비 → Performance + `stage_readiness` Finding 자동 열림, 재점검 → Rework + rework Finding, 장비 → Equipment Performance + slow_transition Finding (cp1-01) |
| Refine Day 1 / Day 2 동시 비교 (P0/P1 §13 일부) | 완료 | 기존 `getAudienceDays` + `compareAudienceGates`(일자별 호출)로 "Compare festival days" 표 추가. 전역 필터를 바꾸지 않음. Fri 07 Aug: 280 시도·278 완료, 관측 2.2 min, 3 gates 2.02 min(p95 5.9) → 4 gates 27.2 s(p95 2.1), −77.6%. Sat 08 Aug: 320·309, 관측 53.5 s, 43.2 s(p95 2.42 min) → 6.6 s(p95 43 s), −84.6%. Phase 0 보고서 값과 일치 (cp1-09) |

## 3. 엔진 API 연결 목록 (이번 체크포인트)

| API | 사용처 |
|---|---|
| `getResourceAnalysis().roleHandoffs` (roles, handoffs[kind, observations, caseKeys], within/cross/unclassified) | Analysis Hand-overs Roles 보기, 요약 바, Role Inspector |
| `getResourceAnalysis().handoffs[].caseKeys` | 사례 경로 강조(자원 식별자) |
| `getKPIs` 의 `stage_recheck_rate` / `equipment_inspection_rework_rate` | Rework Festival rule |
| `getActivityEvidence` | Rework same-step repeat |
| `getFindings` (rule) | Festival Overview → Analysis Finding 자동 열기 |
| `getAudienceDays`, `compareAudienceGates` | Refine "Compare festival days" |
| `validateAndNormalize` 결과(`canAnalyze`) | 로드 토스트·헤더 문구 |

## 4. 남은 작업과 사유

계약 병합 후 진행(Codex API 필요):
- Performance 해석 계약: Summary·Graph·Inspector·Findings 공통 분류, 정상 공연 구간 중립색·범례, Mean/Median/Max/P95, 관측 수·고유 사례 수.
- Monitor evidenceKind·사례별 측정값, 교차 프로세스 KPI 분리.
- Replay `advanceReplayCursor`·scope 계약 기반 안정화와 Token 시각화.
- ToBeDraftProposal / operation 계약 기반 To-be 초안 생성기, revision 승인·복원.
- DesignEvaluationBinding 기반 Design ↔ Refine 연결, stale 표시.
- 공연 단위 readiness 집계(Festival Overview 교차 표).
- Evidence Export 확장(schema·release 정보 포함).

현재 동작상 알려진 한계:
- Refine의 "Analysis day" 버튼은 여전히 상단 전역 필터를 바꾼다. 이제 도움말에 그 사실과 대안(Compare festival days)을 명시했지만, 시나리오 실행기를 필터와 분리하는 일은 DesignEvaluationBinding 계약에서 시나리오 기록 형식이 정해진 뒤 한다.
- 모드를 바꿔도 열려 있던 Finding Inspector가 유지된다(기존 동작). Rework 패널을 보려면 Clear를 눌러야 한다.
- 역할 네트워크는 순환이 많아 dagre 배치가 빽빽하다. Graph quality(P1-A)에서 다룬다.
- Design 하단 바는 1440px 폭에서 버튼이 두 줄로 접힌다(기능 문제 없음).

## 5. 변경 파일

`index.html`, `src/App.tsx`, `src/components/{WorkspaceHistory,cases,layout,ui}.tsx`, `src/components/graph/FlowGraph.tsx`, `src/lib/kpiCatalog.ts`, `src/pages/{Analysis,Design,Festival,Implementation,Overview,Refine}Page.tsx`, `src/pages/analysis/{graphs.ts,inspector.tsx,modes.tsx,summary.tsx}`, `src/pages/overview/{DataDetails,DataImport}.tsx`, `src/state/analysis.tsx`(UI 컨텍스트에 Festival rework 어휘 노출), `src/state/types.ts`(UI 상태 `AnalysisFocus.findingRule` 추가), 신규 `src/samples/sampleSession.tsx`.

브라우저 검증 중 내장 브라우저 localStorage에 테스트 기록(Stage Design 1건, Stage 일반 큐 시나리오 1건)이 생겼다. 사용자의 Chrome과는 무관하다.
