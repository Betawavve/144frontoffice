# FRONT OFFICE 144 V2 — Codex 구현 백로그

한 번에 한 티켓만 Codex에 준다. 각 티켓은 독립적으로 리뷰·테스트 가능해야 한다.

---

## EPIC 0 — 저장소·결정론·웹 배포 기반

### FO144-001 모노레포 초기화
- pnpm workspace
- React/Vite web app
- domain/sim/ai/ratings/scouting/rules/save/cloud packages
- strict TypeScript, Biome, Vitest
- 프로젝트명·build version 표시

### FO144-002 CI 품질 게이트
- lint/typecheck/test/build
- Node/pnpm 고정
- PR preview build artifact

### FO144-003 시드 PRNG
- 직렬화·복원
- namespace fork
- golden test
- `Math.random()` 검사

### FO144-004 규정 schema와 2026 fixture skeleton
- roster/foreign/posting/futures 필드
- provenance
- UNKNOWN validation

### FO144-005 Cloudflare Pages preview 배포
- main/preview 환경
- SPA fallback
- immutable asset cache

### FO144-006 PWA shell
- service worker
- offline app shell
- update-ready flow

---

## EPIC 1 — 실제 2026 데이터 스냅샷

### FO144-101 팀·구장 schema
### FO144-102 선수 identity·roster schema
### FO144-103 실제 1군 감독·코치 schema
### FO144-104 실제 퓨처스 감독·코치 schema
### FO144-105 1군·퓨처스 기록 schema
### FO144-106 계약·연봉·FA·service schema
### FO144-107 KBO 1군 등록명단 importer
### FO144-108 KBO 퓨처스 등록명단 importer
### FO144-109 선수 상세·기록 importer
### FO144-110 일정·순위·선수이동 importer
### FO144-111 외국인·아시아쿼터 계약 snapshot
### FO144-112 staging SQLite normalization
### FO144-113 stable identity resolution
### FO144-114 provenance 및 중복 검증
### FO144-115 overrides merge
### FO144-116 snapshot exporter
### FO144-117 snapshot validation HTML report
### FO144-118 웹 데이터 브라우저

Importer는 raw fixture를 포함하고 네트워크 없이 parser test가 가능해야 한다.

---

## EPIC 2 — 카드 한 줄 설명

### FO144-201 CardBlurb schema
### FO144-202 공개 데이터 기반 선수 템플릿
### FO144-203 감독·코치 템플릿
### FO144-204 주요 인물 manual override 파일
### FO144-205 생성 신인 scouting blurb
### FO144-206 금지어·길이·중복 검사
### FO144-207 인게임 blurb editor
### FO144-208 모든 카드 non-empty CI gate

---

## EPIC 3 — 선수 능력치와 스카우팅

### FO144-301 20~80 rating primitive
### FO144-302 empirical-Bayes shrinkage
### FO144-303 타자 rating builder
### FO144-304 투수 rating builder
### FO144-305 수비·주루 rating builder
### FO144-306 current/form/condition 분리
### FO144-307 potential distribution
### FO144-308 observation model
### FO144-309 scout role·rating model
### FO144-310 uncertainty engine
### FO144-311 scout systematic bias
### FO144-312 report aging/familiarity
### FO144-313 scouting assignments/budget
### FO144-314 국제스카우팅 workflow
### FO144-315 아마추어스카우팅 workflow
### FO144-316 scouting report UI
### FO144-317 true-rating leak tests
### FO144-318 rating/scouting editor
### FO144-319 accuracy calibration report

---

## EPIC 4 — 단일 경기 엔진

### FO144-401 경기 state·box score
### FO144-402 타석 outcome model
### FO144-403 주자 진루·득점
### FO144-404 수비·실책·병살
### FO144-405 도루·번트
### FO144-406 구종·좌우 매치업
### FO144-407 선발·불펜 피로
### FO144-408 감독 lineup AI
### FO144-409 rotation AI
### FO144-410 bullpen/change AI
### FO144-411 9이닝·연장·무승부
### FO144-412 deterministic golden tests
### FO144-413 경기결과 UI
### FO144-414 KBO 환경 calibration

---

## EPIC 5 — 1군·퓨처스 시즌 엔진

### FO144-501 2026 남은 일정 로드
### FO144-502 일일 경기 배치
### FO144-503 통계 누적·순위
### FO144-504 우천취소·더블헤더
### FO144-505 피로 회복·부상 hazard
### FO144-506 포스트시즌
### FO144-507 Futures competition schema
### FO144-508 실제 퓨처스 일정·division 로드
### FO144-509 퓨처스 경량 경기 sim
### FO144-510 퓨처스 순위·기록
### FO144-511 퓨처스 box score compact
### FO144-512 Web Worker orchestration
### FO144-513 주간 진행 API
### FO144-514 interrupt conditions
### FO144-515 1000시즌 밸런스 보고서

---

## EPIC 6 — 공개 세이브와 계정

### FO144-601 SaveEnvelope·canonical serialization
### FO144-602 gzip compression·checksum
### FO144-603 IndexedDB repository
### FO144-604 수동 슬롯·순환 autosave
### FO144-605 crash recovery
### FO144-606 export/import
### FO144-607 import security validation
### FO144-608 migration framework
### FO144-609 Supabase schema migration
### FO144-610 owner-scoped RLS
### FO144-611 local guest UX
### FO144-612 anonymous cloud auth
### FO144-613 Kakao/Google/email identity linking
### FO144-614 Storage blob repository
### FO144-615 sync queue·retry
### FO144-616 optimistic concurrency/CAS
### FO144-617 conflict resolution UI
### FO144-618 offline→online E2E
### FO144-619 cross-device E2E
### FO144-620 account deletion/export

---

## EPIC 7 — 콜업·말소·감독 권한

### FO144-701 OrganizationRoster model
### FO144-702 2026 active roster limits
### FO144-703 registration/demotion commands
### FO144-704 re-registration wait rules
### FO144-705 부상·경조·트레이드 예외
### FO144-706 1군 감독 추천 engine
### FO144-707 퓨처스 감독 추천 engine
### FO144-708 육성팀 추천 engine
### FO144-709 데이터팀 추천 engine
### FO144-710 4개 의견 call-up UI
### FO144-711 GM 의견/요청/지시 authority mode
### FO144-712 감독 autonomy·conflict model
### FO144-713 출장 약속
### FO144-714 감독의 벤치 기용 반응
### FO144-715 언론 공개갈등 chain

---

## EPIC 8 — 스태프·육성·재활

### FO144-801 감독 rating·tendency
### FO144-802 1군 coach roles
### FO144-803 퓨처스 감독 rating
### FO144-804 퓨처스 coach roles
### FO144-805 DevelopmentDirector
### FO144-806 스태프 계약·시장
### FO144-807 staff cohesion·two-way relationship
### FO144-808 coach/player fit
### FO144-809 육성계획
### FO144-810 playing time development effect
### FO144-811 position conversion
### FO144-812 pitch development
### FO144-813 재활 assignment
### FO144-814 스태프 승격·이탈
### FO144-815 감독 해임·선임

---

## EPIC 9 — 트레이드·FA·약속

### FO144-901 competitive window
### FO144-902 hidden asset valuation
### FO144-903 roster needs
### FO144-904 trade block
### FO144-905 선수·현금·지명권 assets
### FO144-906 3단계 협상
### FO144-907 단장 거래 신뢰
### FO144-908 계약 모델
### FO144-909 연장계약 AI
### FO144-910 role/promise model
### FO144-911 FA 자격·등급·보상
### FO144-912 FA market AI
### FO144-913 선수 의사결정
### FO144-914 분쟁만 직접 처리하는 라이트 flow

---

## EPIC 10 — 외국인·아시아쿼터

### FO144-1001 foreign rules validator
### FO144-1002 신규 100만달러 상한
### FO144-1003 일반 3명 400만달러 총액
### FO144-1004 재계약 연차 가산
### FO144-1005 위반 제재
### FO144-1006 아시아쿼터 eligibility
### FO144-1007 아시아쿼터 20만달러 상한
### FO144-1008 국제 후보 데이터 model
### FO144-1009 KBO translation projection
### FO144-1010 국제스카우트 보고
### FO144-1011 메디컬 uncertainty
### FO144-1012 외국인 계약협상
### FO144-1013 비자·입국·적응
### FO144-1014 시즌 중 permanent replacement
### FO144-1015 임시 대체 ruleset
### FO144-1016 MLB/NPB return clause
### FO144-1017 외국인 event chain 20개

---

## EPIC 11 — 포스팅·해외 커리어

### FO144-1101 posting eligibility/service
### FO144-1102 PlayerCareerIntent
### FO144-1103 해외진출 면담·약속
### FO144-1104 구단 승인 decision card
### FO144-1105 MLB 30팀 profile
### FO144-1106 MLB team interest AI
### FO144-1107 offer generation
### FO144-1108 player offer choice
### FO144-1109 release fee calculator
### FO144-1110 30-day deadline workflow
### FO144-1111 failed posting return
### FO144-1112 abstract MLB/AAA career engine
### FO144-1113 overseas player card/news
### FO144-1114 KBO return market
### FO144-1115 posting event chain 15개

---

## EPIC 12 — 생성 신인드래프트·군 복무

### FO144-1201 player generator
### FO144-1202 실제 학교 data option
### FO144-1203 amateur observations
### FO144-1204 regional scouting allocation
### FO144-1205 mock draft
### FO144-1206 11-round draft
### FO144-1207 CPU draft AI
### FO144-1208 draft pick trading rules
### FO144-1209 계약금·입단
### FO144-1210 육성선수
### FO144-1211 퓨처스 initial assignment
### FO144-1212 군 입대·상무·복귀
### FO144-1213 10년 talent supply calibration

---

## EPIC 13 — 재정·시설·구단주

### FO144-1301 simplified ledger
### FO144-1302 관중·상품·스폰서
### FO144-1303 모기업 지원·허용적자
### FO144-1304 owner goals
### FO144-1305 fan value
### FO144-1306 facilities
### FO144-1307 facility adoption/utilization
### FO144-1308 front-office department heads
### FO144-1309 포스팅 수입
### FO144-1310 예산 승인 events

---

## EPIC 14 — 이벤트·리그 정치·컴플라이언스

### FO144-1401 event DSL
### FO144-1402 trigger/effect/delayed effect
### FO144-1403 cooldown·similarity suppression
### FO144-1404 organizational memory
### FO144-1405 감독·콜업 chain 25개
### FO144-1406 선수·약속 chain 20개
### FO144-1407 퓨처스·육성 chain 20개
### FO144-1408 외국인 chain 20개
### FO144-1409 트레이드·FA chain 15개
### FO144-1410 드래프트 chain 20개
### FO144-1411 재정·구단주 chain 15개
### FO144-1412 포스트시즌 chain 10개
### FO144-1413 KBO 실행위원회
### FO144-1414 규정 투표·단장 약속
### FO144-1415 템퍼링 위험·조사·징계
### FO144-1416 event debugger

---

## EPIC 15 — 완성도·밸런스·출시

### FO144-1501 10년 soak test
### FO144-1502 30년 save size test
### FO144-1503 팀별 승률·재정 balance
### FO144-1504 foreign/posting frequency balance
### FO144-1505 scouting ROI balance
### FO144-1506 mobile navigation
### FO144-1507 accessibility
### FO144-1508 performance budget
### FO144-1509 data/rules About page
### FO144-1510 error reporting without save payload
### FO144-1511 production release checklist
