# FRONT OFFICE 144

실제 2026 KBO 등록 스냅샷을 바탕으로 한 2025년 11월 게임 생성 스토브리그에서 시작해 매년 정규시즌·가을야구·스토브리그를 반복하는 웹 GM 시뮬레이션이다.

- 라이브 게임: https://front-office-144.dudgur1227765916.chatgpt.site
- 공개 소스: https://github.com/Betawavve/144frontoffice

## 제품 요약

- 누구나 URL로 접속해 가입 없이 시작
- 첫 커리어는 2025년 11월에 취임해 2026시즌 국내 재계약·FA·외국인 계약부터 진행
- 기본 화면은 추천안 한 번으로 진행하고, 타순·콜업·트레이드 같은 세부 개입은 선택적으로 펼치는 Light 모드
- 상단 6개 업무 메뉴로 구단 홈·리그 기록실·선수단·트레이드/계약·재정·스토브리그를 간단히 전환
- 개막 전 구단주 목표·재정 배분, 시즌 전/중/후 기자회견
- 초임 단장의 낮은 감독 장악력과 명성·신뢰에 따른 점진적 개선
- 로컬 저장 + 선택적 클라우드 동기화
- 실제 2026 KBO 구단·선수·감독·1군/퓨처스 코치
- KBO 공식 2026 구단별 연봉 총액·공개 고액 연봉을 반영한 초기 연봉
- 공식 2026 FA 승인 21명, 비FA 국내 선수의 현실적인 1년 재계약·방출, FA만 다년계약
- FA 최초 제안 1회와 선수 역제안 최대 1회, 나머지 9개 구단 CPU 단장의 안전한 자동 운영
- 1·2라운드 구단별 순차 공개 신인드래프트, 3~11라운드 일괄 자동 지명
- 모든 인물 카드 한 줄 설명
- 스카우트 능력에 따른 rating 오차
- 퓨처스 일정·순위·육성·재활
- 경기 결과와 함께 누적되는 정규시즌·포스트시즌 개인 타격/투구 기록, 리그 8개 부문 순위와 선수 카드 시즌·통산 요약
- GM의 콜업/말소와 감독 갈등
- 정확한 외국인·아시아쿼터 계약 validator
- 포스팅·MLB 계약·해외 커리어·KBO 복귀(김도영·곽빈·안우진 미국 오퍼는 명시된 게임 시나리오)
- 2027년 이후 생성 신인
- 기본 진행은 주간 단위의 Light 모드

## 읽는 순서

1. `AGENTS.md`
2. `docs/MASTER_SPEC.md`
3. `docs/TASK_BACKLOG.md`
4. 현재 구현영역에 맞는 상세 문서
5. `CODEX_START_PROMPT.md`

## 문서

- `docs/MASTER_SPEC.md`: 전체 제품·도메인·UX·기술 설계
- `docs/CLOUD_SAVE_AND_DEPLOYMENT.md`: 공개 배포, IndexedDB, Supabase, PWA
- `docs/KBO_2026_RULES_AND_ASSUMPTIONS.md`: 2026 규정 구현표
- `docs/SCOUTING_FUTURES_POSTING_DESIGN.md`: 핵심 시스템 상세
- `docs/CARD_COPY_GUIDE.md`: 선수·감독·코치 한 줄 소개 규칙
- `docs/TASK_BACKLOG.md`: Codex 티켓
- `docs/SOURCES_AND_ASSUMPTIONS.md`: source와 불확실성
- `docs/DECISIONS.md`: 주요 아키텍처 결정
- `infra/supabase/001_schema.sql`: 클라우드 세이브 metadata/RLS 초안
- `examples/rules_2026.example.json`: 규정 fixture 예시
- `examples/save_envelope.example.json`: save header 예시

## 실행

`pnpm dev`로 로컬 개발 서버를, `pnpm build`와 `pnpm start`로 프로덕션 빌드를 실행한다. 브라우저 세이브는 로컬 우선이며 선택적으로 클라우드 보호를 켤 수 있다.

실존 선수의 내부 능력치·부상·성향과 미래 신인·퓨처스 성적·구단 재정·스태프 인사는 모두 게임 생성값이며 현실의 사실이나 평가가 아니다.
