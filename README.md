# FRONT OFFICE 144 — Codex 설계 패키지 V2

실제 2026 KBO에서 시작하는 공개 웹 GM 시뮬레이션 설계 패키지다.

## 제품 요약

- 누구나 URL로 접속해 가입 없이 시작
- 로컬 저장 + 선택적 클라우드 동기화
- 실제 2026 KBO 구단·선수·감독·1군/퓨처스 코치
- 모든 인물 카드 한 줄 설명
- 스카우트 능력에 따른 rating 오차
- 퓨처스 일정·순위·육성·재활
- GM의 콜업/말소와 감독 갈등
- 정확한 외국인·아시아쿼터 계약 validator
- 포스팅·MLB 계약·해외 커리어·KBO 복귀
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

## Codex 실행

새 저장소 루트에 이 패키지 내용을 복사한 다음 `CODEX_START_PROMPT.md`를 첫 프롬프트로 준다. 한 번에 하나의 backlog ticket만 구현한다.

## 중요

이 패키지는 구현 완료 게임이 아니라 **Codex가 일관되게 구현하도록 만든 설계·규칙·티켓 패키지**다. 실제 KBO 데이터 수집과 공개 배포 전에는 source·권리·규정 검증을 다시 수행해야 한다.
