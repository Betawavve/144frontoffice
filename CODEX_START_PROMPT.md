# Codex 첫 작업 프롬프트

당신은 `FRONT OFFICE 144` 저장소를 구현한다. 실제 2026 KBO에서 시작하는 공개 웹 GM 시뮬레이션이며, OOTP와 Football Manager의 깊이를 주간 단장 진행으로 압축한 제품이다.

먼저 다음 문서를 순서대로 읽어라.

1. `AGENTS.md`
2. `docs/MASTER_SPEC.md`
3. `docs/DECISIONS.md`
4. `docs/TASK_BACKLOG.md`

이번 작업은 **FO144-001 모노레포 초기화**만 수행한다. 게임엔진, 실제 데이터 importer, Supabase, 스카우팅, 퓨처스, 계약 시스템을 미리 구현하지 마라.

## 작업 범위

- pnpm workspace 초기화
- `apps/web`: React + Vite + TypeScript
- 다음 package skeleton 생성
  - `packages/domain`
  - `packages/sim`
  - `packages/ai`
  - `packages/ratings`
  - `packages/scouting`
  - `packages/contracts`
  - `packages/events`
  - `packages/rules`
  - `packages/save`
  - `packages/cloud`
- TypeScript strict
- Biome 또는 동등한 lint/format
- Vitest
- package boundary가 작동하는 최소 샘플 코드와 테스트
- 홈 화면에 다음 표시
  - `FRONT OFFICE 144`
  - `Codex Spec V2`
  - build version
  - “실제 2026 KBO에서 시작하는 주간 단장 시뮬레이션”
- root scripts
  - `pnpm dev`
  - `pnpm lint`
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm build`
- `docs/DECISIONS.md`에 초기 도구 선택이 명세와 달라질 경우 ADR 추가

## 금지

- `Math.random()` 사용
- 실제 선수 데이터를 임의로 작성
- Supabase service role key 추가
- 경기 시뮬레이션 구현
- 미래 티켓을 함께 처리
- React package를 domain/sim에 import

## 완료 보고

1. 구현 계획
2. 변경 파일
3. 실행한 검사와 결과
4. 명세와 다른 선택 및 이유
5. 다음 티켓 `FO144-002` 전에 남은 한계

모든 명령을 실제로 실행하고 실패를 숨기지 마라.
