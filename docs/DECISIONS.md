# Architecture and Product Decisions

## ADR-001 — Public web, local-first saves

**Decision:** Cloudflare Pages + IndexedDB + optional Supabase cloud sync.

**Reason:** 누구나 가입 없이 시작하고, backend 장애와 무관하게 저장하며, 계정 연결 후 cross-device를 지원하기 위해.

## ADR-002 — Guest before account

**Decision:** 첫 방문에는 local guest. 사용자가 cloud protection을 선택할 때 anonymous auth를 생성하고 이후 identity를 연결한다.

**Reason:** bounce visitor마다 불필요한 anonymous account를 만들지 않으면서도 저장 진입장벽을 없애기 위해.

## ADR-003 — Real 2026 KBO, generated future rookies

**Decision:** 2026 구단·선수·감독·코치·외국인은 실제. 2027년 이후 국내 신인은 생성.

**Reason:** 현재 KBO를 운영하는 재미와 장기 save의 지속가능성을 동시에 확보.

## ADR-004 — True rating hidden

**Decision:** 모든 일반 UI는 scouting report를 표시하고 true rating은 commissioner/debug mode에만 표시.

**Reason:** 외국인·신인 영입의 불확실성과 스카우트 투자 가치를 만들기 위해.

## ADR-005 — GM final roster authority

**Decision:** 1군 등록·말소는 GM command. 감독은 의견·기용권·반발을 가짐.

**Reason:** 사용자가 단장 역할을 실질적으로 수행하면서도 감독의 독립적 권한을 보존.

## ADR-006 — Full Futures simulation, compact storage

**Decision:** 퓨처스 경기는 타석 단위로 계산하되 타 구단 로그는 compact.

**Reason:** 육성과 통계의 현실성을 유지하고 장기 세이브 용량을 통제.

## ADR-007 — Posting uses abstract MLB universe

**Decision:** MLB 30개 구단 profile과 KBO 출신 선수의 해외 커리어만 시뮬레이션. MLB 전체 경기·로스터는 미구현.

**Reason:** 포스팅의 현실감을 확보하면서 scope를 라이트하게 유지.

## ADR-008 — Static editorial blurb + dynamic scouting copy

**Decision:** 카드 한 줄 소개와 스카우트 평가를 별도 field로 유지.

**Reason:** 실제 인물 소개와 세이브별 불확실한 평가를 혼동하지 않기 위해.

## ADR-009 — Rules are versioned data

**Decision:** roster, foreign caps, posting, waiting periods, penalties are loaded from year rules.

**Reason:** KBO 규정 변경과 save longevity를 지원하고 hardcode drift를 방지.

## ADR-010 — Weekly by default

**Decision:** 정규시즌 기본 진행은 한 주. 부상·거래마감·로스터 불능만 interrupt.

**Reason:** OOTP 수준의 세계를 유지하면서 한 시즌 35~50분 목표를 달성.

## ADR-011 — Sites-compatible Vite host at repository root

**Decision:** 공개 호스팅 앱은 저장소 루트의 Vinext/Vite 진입점을 사용하고, 순수 게임 코드는 `packages/*` pnpm workspace로 분리한다.

**Reason:** 원 설계의 `apps/web` 배치 대신 Sites의 Cloudflare Worker 호스팅·D1·R2 배포 계약을 유지하면서, domain/sim 패키지 경계를 그대로 보존하기 위해. UI 프레임워크 선택은 게임 도메인에 영향을 주지 않는다.

## ADR-012 — Cloudflare D1/R2 plus local-first save

**Decision:** 브라우저 세이브의 권위 있는 첫 커밋은 IndexedDB에 두고, 호스팅 계층의 선택형 클라우드 백업은 D1 메타데이터와 R2 blob을 사용한다.

**Reason:** 사용자의 PC가 꺼져도 공개 사이트가 동작하도록 관리형 호스팅을 사용하면서, 네트워크 장애가 로컬 플레이를 막지 않게 하기 위해. Supabase는 필수 종속성이 아니라 교체 가능한 cloud adapter로 남긴다.
