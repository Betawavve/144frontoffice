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

## ADR-013 — 2026 opening-day career start

**Decision:** 새 커리어는 2026년 3월 28일 정규시즌 개막일의 0승 0패 상태에서 시작한다. 2026년 8월 31일 중간 스냅샷을 기본값으로 삼는 기존 명세는 사용자 결정으로 대체한다.

**Reason:** 실제 시즌을 처음부터 운영하고 144경기의 장기 의사결정을 온전히 경험하려는 제품 방향을 반영하기 위해.

## ADR-014 — Official registration pool before active-roster reconstruction

**Decision:** 2026년 2월 10일 KBO 공식 구단별 등록 명단을 조직의 사실 데이터로 사용하되, 당시 자료가 1군 개막 엔트리를 뜻하지 않으므로 모든 선수의 초기 단계는 `REGISTERED`로 둔다. 사용자의 1군·퓨처스 분류는 규정 엔진이 연결되기 전까지 `GAME_GENERATED` 운영 계획으로 명시한다.

**Reason:** 공식 명단의 의미를 과장하지 않으면서 실제 인물 선수단과 저장 가능한 로스터 의사결정을 먼저 제공하기 위해.

## ADR-015 — Recurring season lifecycle, not a one-season scenario

**Decision:** 커리어는 2026년을 시작점으로 삼되 매년 `정규시즌 → 포스트시즌 → 오프시즌 → 다음 시즌`을 반복한다. 확정되지 않은 미래 연도는 가장 최근 공식 규칙을 승계한 별도 ruleset으로 생성하며 `DERIVED` 또는 `GAME_GENERATED`로 표시한다.

**Reason:** 한 시즌 종료 후에도 동일한 저장 파일에서 구단 운영 결과와 커리어 이력을 이어가고, 미래 규정이 실제 2026년 공식 정보로 오인되는 일을 막기 위해.

## ADR-016 — GM employment and player health are explicit simulation state

**Decision:** 단장 계약기간·연봉·구단 기대치·구단주 평가·재계약·해임·타 구단 오퍼와 선수 피로·부상·재활·복귀 승인을 저장 가능한 결정론적 상태로 둔다. 실제 인물에게 발생하는 부상명과 단장 평가는 모두 `GAME_GENERATED`로 표시한다.

**Reason:** 장기 커리어와 부상 대응의 게임성을 제공하면서, 현실의 선수 건강정보나 실제 구단 평가로 오인되지 않게 하기 위해.

## ADR-017 — Hidden true ratings, visible own-club scouting, manager-selected game plans

**Decision:** 선수별 내부 20–80 능력치는 저장되지만 경기 엔진과 감독 AI만 사용한다. 일반 선수 카드에는 내 구단 스카우팅 부서가 만든 범위·신뢰도만 표시하고 `GAME_GENERATED`임을 명시한다. 감독 AI가 건강·피로·1군 계획을 반영해 선발투수와 9인 타순을 선택하며, 타석 단위 경기 엔진은 그 선수들의 능력으로 득점과 승패를 계산한다.

**Reason:** 사용자가 자기 선수단의 전력을 읽고 운영할 수 있게 하면서 내부 정답값 누출을 막고, 팀 승률 기반 임의 추첨 대신 실제 로스터 결정이 경기 결과에 영향을 주게 하기 위해. 공개 경기기록 기반 초기 rating calibration은 별도 데이터 티켓으로 남기며 현재 값은 현실 선수 평가가 아닌 중립적인 세이브 생성값이다.

## ADR-018 — Contract preference is save-only game state

**Decision:** 모든 선수는 구단별 친밀도, 연봉 민감도, 역할 중요도, 장기 안정 선호를 결정론적인 `GAME_GENERATED` 상태로 갖는다. 이 성향은 계약 요구액과 제안 수락 판단에 직접 반영한다. 사용자가 특정 실존 선수에 지정한 예시는 별도 게임 시나리오 override로 저장하고 “실제 인물 평가 아님”을 UI와 데이터에 명시한다. 외국인 선수는 오프시즌에 재계약을 거절하거나 3회 협상 후 이탈할 수 있으며, 결렬 시 신규 후보 스카우팅·협상·영입으로 이어진다.

**Reason:** 구단과 선수의 협상이 단순 금액 버튼이 아니라 선수마다 다른 결정을 만들게 하되, 공개되지 않은 실제 성격·충성도·금전관을 현실의 사실로 오인하거나 단정하지 않기 위해.

## ADR-019 — Weekly manager consultation with explicit GM override cost

**Decision:** 시즌 중 GM은 매주 콜업, 타순, 선발·휴식 기용에 대해 각각 한 번씩 감독에게 의견을 낼 수 있다. 감독 AI는 선수 능력·피로·현재 분류와 GM-감독 신뢰를 바탕으로 수용 또는 거절한다. 거절된 안건은 GM이 강행할 수 있고 해당 주 경기 계획에 적용되지만 감독 신뢰와 갈등 수치가 악화되며 강행 이력이 저장된다.

**Reason:** 감독의 라인업·기용 권한을 유지하면서도 사용자가 단장으로서 개입하고 책임지는 현실적인 조직 갈등을 만들기 위해.

## ADR-027 — 장기 커리어 저장 크기와 시즌 반복 검증

**Decision:** 2026년부터 10시즌을 연속으로 진행하는 통합 검증에서 매년 정규시즌, 포스트시즌 4개 시리즈, 11라운드 신인드래프트, 스토브리그, 다음 시즌 진입을 모두 통과해야 한다. 구단별 선수단은 68명 이하를 유지하며, 방출된 게임 생성 선수의 내부 자료를 정리하고 오래된 계약·이벤트·지시·트레이드·포스팅 기록은 최신 경력에 필요한 범위로 압축한다. 10시즌 직렬화 저장 크기는 10MB 미만이어야 한다.

**Reason:** 무한 시즌 구조에서 선수와 기록이 매년 누적되더라도 브라우저 저장과 클라우드 동기화가 느려지거나 실패하지 않도록 하기 위해.

## ADR-028 — 첫 커리어는 2025년 11월 스토브리그에서 시작

**Decision:** 새 커리어는 곧바로 2026년 3월 28일 정규시즌을 진행하지 않고, 2025년 11월의 2026시즌 준비 단계에서 시작한다. 2026 공식 등록 스냅샷을 과거 시점의 실제 명단으로 오인하지 않도록 `GAME_GENERATED` 시나리오라고 표시한다. 첫 신인드래프트는 등록 스냅샷에 이미 반영된 것으로 처리하고, 모든 기존 국내·외국인 계약을 2025시즌 만료 상태로 생성해 국내 재계약 → FA 시장 → 외국인 계약을 사용자가 직접 진행한다. 선택 구단의 미결 국내 계약은 다음 단계에서 1년 요구안 자동 수락으로 처리하고, 사용자가 명시적으로 보류권을 포기한 선수만 FA 시장으로 이동한다.

**Reason:** 첫해에도 단장이 선수단 구성과 예산의 출발점을 직접 결정하고, 이후 시즌과 동일한 스토브리그 핵심 경험을 갖도록 하기 위해.

## ADR-029 — 라이트한 시즌 서사와 상단 업무 메뉴

**Decision:** 화면은 구단 홈·선수단·트레이드/계약·재정/구단·스토브리그의 상단 5개 메뉴로 나눈다. 시즌 서사는 개막 전 구단주 면담과 기자회견, 시즌 중반 기자회견, 시즌 종료 기자회견만 필수 체크포인트로 둔다. 구단주 면담에서 육성·가을야구·우승 도전 목표와 선수 보수·육성·운영 예산을 함께 정하고, 시즌 종료 시 목표 달성 여부를 구단주 신뢰에 반영한다. 초임 단장은 감독 협의 판정에 소폭 불리하며 커리어 명성·완료 시즌·수용 이력이 쌓일수록 완화된다.

**Reason:** OOTP/FM식 구단 운영 감각을 주되, 사용자가 복잡한 하위 메뉴나 반복 대화를 관리하지 않아도 시즌의 긴장과 관계 변화를 느끼게 하기 위해.

## ADR-020 — First team, Futures, and rehab are explicit roster groups

**Decision:** 선수단 화면은 `KBO_ACTIVE` 1군, `FUTURES` 2군, `REHAB` 재활군, 미분류 등록 풀을 별도 탭으로 관리한다. 2026 ruleset의 보유 68명·1군 등록 29명·당일 출장 28명 한도를 표시하고 1군 등록 상한을 명령 검증에 적용한다. 장기 부상 선수는 재활군으로 자동 이동하며, 복귀 승인 후 2군으로 돌아간 뒤 감독 콜업 절차를 거친다.

**Reason:** 단순 카드 버튼이 아니라 실제 구단처럼 각 선수의 현재 조직 위치와 복귀 경로를 한눈에 관리하고, 부상·콜업·감독 갈등 시스템을 동일한 선수단 상태에 연결하기 위해.

## ADR-021 — One varied front-office decision gates each regular-season week

**Decision:** 정규시즌 매주 외국인 부진·장기 부상, 트레이드 연락, 고교 현장 스카우팅, 포스팅 면담, 차기 연봉 점검, 코칭스태프 충돌, 2군 콜업, 구단주 보고 중 조건에 맞는 핵심 안건 하나를 생성한다. 최근 3개 안건과 같은 family는 우선 제외하고, 실제 게임 상태에서 외국인 부상이 확인되면 6주 공백 대응을 먼저 띄운다. 안건을 해결하기 전에는 다음 주 진행을 중단한다.

**Reason:** 반복 문구를 누르는 주간 루프를 피하고, 선택이 팬·감독·육성·의료·구단주 관계와 후속 협상에 이어지게 하기 위해. 사건과 인물 평가는 모두 세이브 전용 `GAME_GENERATED` 상태다.

## ADR-022 — Player market workflows change the shared roster and contract state

**Decision:** 트레이드는 국내 선수 1대1 교환부터 시작해 상대 AI의 가치평가, 수락·거절, 계약·건강·능력·조직 소속 이동을 한 번에 커밋한다. 영입 선수는 2군에서 시작한다. 비FA 국내 선수는 1년 재계약만 가능하고 2~4년 다년계약은 FA 시장에서만 제안한다. 포스팅은 단장이 승인·보류·거절하고, 승인 뒤 해외 구단과 선수의 협상 결과는 AI가 결정한다.

**Reason:** 주간 사건을 실제 후속 업무로 이어가면서도 내부 정답 가치와 해외 구단 협상을 사용자에게 직접 노출하지 않기 위해. 2026 트레이드 마감일은 규정 원문 직접 대조 전까지 7월 31일 `DERIVED` 운영값으로 둔다.

## ADR-023 — A staged stove league gates every new season

**Decision:** 포스트시즌 종료 뒤 `선수단 검토 → 국내 재계약 → FA → 외국인 → 스태프 → 광고·스폰서 → 스프링캠프 → 개막 준비 완료`를 순서대로 진행한다. 스태프·스폰서·캠프의 필수 결정을 마치기 전에는 다음 단계나 새 시즌을 시작할 수 없다. 직접 처리하지 않은 국내 계약은 1년 요구안 자동 수락, 미계약 FA는 시장 종료 때 결정론적인 AI 계약으로 정리해 다년 커리어의 리그 로스터를 유지한다. 부상으로 최소 경기 인원이 부족하면 퓨처스에서 긴급 콜업하고 저장 상태와 보고서에 남긴다.

**Reason:** 단순한 “다음 시즌” 버튼을 없애고 실제 단장의 시즌 준비 업무를 핵심 루프로 만들면서, 사용자가 일부 협상을 위임하거나 장기 커리어를 진행해도 선수단이 고갈되어 경기 엔진이 중단되지 않게 하기 위해. FA 수락·스태프 평가·스폰서 금액·캠프 효과는 모두 `GAME_GENERATED`다.

## ADR-030 — 공식 연봉 기준과 라이트 계약 UX

**Decision:** 2026 초기 연봉은 KBO 공식 구단별 국내 선수 총액과 공개된 고액 연봉을 기준으로 한다. 공개 개인값은 `OFFICIAL`, 비공개 개인값은 각 구단 공식 총액을 맞추는 능력치 가중 `DERIVED` 값으로 구분한다. 보류선수 재계약에는 모든 요구안을 한 번에 수락하는 버튼을 제공하고, FA 후보는 상위 12명과 `추천 다년 / 1년 단기` 두 선택만 기본 노출한다. 정규시즌도 추천 주간 행동 하나를 기본 버튼으로 두고 감독 지시·다른 운영안은 접힌 선택 업무로 유지한다.

**Reason:** OOTP/FM의 운영 깊이는 사건·관계·결과에 남기되, 사용자가 매주 여러 숫자와 반복 버튼을 비교해야 하는 부담은 줄이기 위해. 추천안을 선택해도 선수 성향·감독 신뢰·부상·재정·포스트시즌 결과는 계속 달라진다.

## ADR-024 — Six-week foreign injury cover is temporary, not a roster replacement

**Decision:** 활성 외국인 선수가 42일 이상 장기 부상 판정을 받으면 주간 안건에서 6주 대체 후보를 별도로 조사할 수 있다. 대체 계약은 원선수 계약과 일반·아시아쿼터 슬롯을 유지한 채 추가되며, 원선수는 재활군, 대체 선수는 1군에 들어간다. 계약일부터 42일이 지나거나 원선수 복귀가 먼저 승인되면 대체 계약을 만료하고 대체 선수를 해외 분류로 이동한다.

**Reason:** 시즌 중 외국인 부상 대응을 영구 방출·정규 교체와 구분하고, 사용자가 요청한 단기 대체 경로를 실제 로스터·계약·복귀 상태에 연결하기 위해. 부상 진단과 후보는 모두 `GAME_GENERATED`이며 세부 금액 상한은 공식 규약 원문 확인 전까지 별도 검증 대상으로 남긴다.

## ADR-025 — Future amateur players and Futures results are fully game-generated

**Decision:** 2026 시작 선수단은 공식 등록 스냅샷을 유지하고, 2027년 이후 신인 후보는 전원 가상 이름·가상 출신으로 생성한다. 시즌 중 고교 현장 스카우팅 선택은 다음 드래프트의 관찰 정확도에 누적된다. Light 모드에서는 1·2라운드를 직접 지명하고 3~11라운드는 AI 스카우트팀이 자동 지명한다. 지명 선수는 계약·육성군 배정·건강·능력치·스카우팅 보고서를 가진다. 퓨처스는 주 3경기 경량 시뮬레이션으로 순위·출장·성과·성장을 누적한다.

**Reason:** 실존 아마추어 선수에게 비공개 잠재력 평가를 붙이지 않으면서도 스카우팅→드래프트→2군 성장→콜업의 장기 파이프라인을 제공하고, 2027년 이후 리그에 새 선수가 계속 공급되게 하기 위해. 실제 퓨처스 일정 원문을 적재하기 전 경기 결과는 `GAME_GENERATED`로 표시한다.

## ADR-026 — Sponsorships, payroll, posting fees, and staff changes affect saved state

**Decision:** 구단별 단순 재정 장부에 현금, 허용 적자, 관중·스폰서·모기업·포스팅 수입, 선수 보수·운영비, 예상 시즌 손익을 저장한다. 스토브리그 광고 계약은 다음 시즌 주간 스폰서 수입에 반영하고 포스팅 이적료는 즉시 현금과 시즌 수입에 반영한다. 감독·코치 교체는 실존 인물의 평가나 허위 인사로 만들지 않고, 세이브 전용 생성 스태프 임명·교체 이력으로 남긴다.

**Reason:** 광고·포스팅·스태프 인사를 결과 없는 버튼이 아니라 다음 주와 다음 시즌에 영향을 주는 구단 운영 상태로 만들되, 공개되지 않은 실제 구단 재정과 현실의 인사 결정으로 오인되지 않게 하기 위해.
