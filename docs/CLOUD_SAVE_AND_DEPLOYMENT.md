# 공개 배포·세이브 상세 설계

## 1. 목표

- URL만 알면 누구나 로그인 없이 플레이한다.
- 로컬 저장은 항상 가능하다.
- 계정은 선택 사항이며 클라우드 백업·기기 이동을 위해서만 필요하다.
- 네트워크 장애가 게임 진행을 막지 않는다.
- 세이브 손상·버전업·동기화 충돌에 복구 경로가 있다.

## 2. 사용자 흐름

### 게스트

```text
접속 → 새 게임 → IndexedDB 슬롯 생성 → 자동저장 → 이어하기
```

### 클라우드 보호

```text
설정 → 클라우드 보호 켜기
→ Supabase 익명 사용자 생성
→ 로컬 슬롯 목록 확인
→ 업로드할 슬롯 선택
→ 같은 브라우저에서 자동 동기화
```

익명 사용자는 이메일·비밀번호·소셜 계정 없이도 서버에 자기 저장영역을 가질 수 있다. 다만 브라우저 데이터 삭제, 로그아웃, 다른 기기 사용 시 익명 계정을 복구할 수 없으므로 UI에 이를 명확히 경고한다.

### 영구 계정 연결

```text
클라우드 보호 → 계정 보호하기
→ 이메일 매직링크·Google·Kakao 중 하나 연결
→ 기존 익명 사용자 identity 유지
→ 다른 기기에서 로그인·이어하기 가능
```

게임 시작 직후 계정 연결을 강제하거나 팝업으로 방해하지 않는다. 진짜 기기 간 복구는 영구 identity 연결 후에만 보장한다.

## 3. 로컬 저장

권장 라이브러리: Dexie 또는 동일 수준의 얇은 IndexedDB 래퍼.

### 테이블

- `save_manifests`
- `save_payloads`
- `autosave_ring`
- `data_pack_cache`
- `user_overrides`
- `crash_recovery`

### 슬롯

- 수동 슬롯 5개
- 빠른 저장 1개
- 자동저장 3개 순환
- 드래프트·개막·스토브리그 체크포인트 3개

### 원자성

새 payload를 먼저 기록하고 체크섬을 검증한 뒤 manifest 포인터를 교체한다. 저장 도중 탭이 닫혀도 이전 정상 리비전을 유지한다.

## 4. 파일 포맷

`.fo144save`는 zip 컨테이너다.

```text
manifest.json
world.json.gz
history.json.gz
generated-people.json.gz
user-overrides.json
checksum.sha256
```

- UTF-8
- schema version 필수
- 실행 코드나 HTML 포함 금지
- 가져오기 시 압축폭탄·경로탈출·크기 제한 검증

## 5. 클라우드

### 메타데이터

```sql
save_slots(
  id uuid primary key,
  user_id uuid not null,
  slot_index int not null,
  title text not null,
  team_id text not null,
  current_date date not null,
  revision bigint not null,
  object_path text not null,
  checksum text not null,
  schema_version int not null,
  ruleset_version text not null,
  data_pack_version text not null,
  updated_at timestamptz not null
)
```

### Storage 경로

```text
private-saves/{userId}/{saveId}/{revision}.fo144save
```

사용자는 자기 경로만 읽고 쓸 수 있다. 공개 bucket 금지.

## 6. 동기화

- 로컬 `revision`과 원격 `revision` 비교
- 마지막으로 본 원격 리비전 `baseRevision` 저장
- 양쪽이 모두 바뀌면 충돌
- 충돌 시 두 사본을 보존
- checksum이 같으면 중복 업로드 생략
- 백그라운드 동기화 실패는 재시도 큐에 넣음

## 7. 데이터팩

세이브는 `kbo-2026-08-31@x.y.z`를 참조한다. 정적 원본 데이터팩은 공개 CDN에 버전별로 보존한다. 데이터팩 교체 시 기존 세이브를 임의로 새 로스터에 덮어쓰지 않는다.

## 8. 마이그레이션

```ts
interface SaveMigration {
  from: number;
  to: number;
  migrate(input: unknown): unknown;
  validate(output: unknown): void;
}
```

- 모든 마이그레이션 fixture 보관
- v1→v2→v3 순차 실행
- 실패 시 원본 파일 유지
- 새 버전에서 열기 전 자동 백업

## 9. 오프라인·PWA

- 앱 셸 캐시
- 선택한 시작 데이터팩 캐시
- 새 데이터팩 다운로드는 사용자가 승인
- 오프라인 상태 배지
- 클라우드 연결이 끊겨도 로컬 저장은 정상

## 10. 성능 예산

- 첫 셸 로드: 가능한 작게 분리
- 대형 데이터팩은 압축·스트리밍 파싱
- 경기·주간 진행은 Web Worker
- 로컬 자동저장으로 UI 멈춤이 체감되지 않도록 chunk 처리
- 30시즌 세이브 기준 로드·저장 성능 테스트

## 11. 보안

- RLS 기본 거부
- 사용자 소유권 검증
- 세이브 파일 콘텐츠 타입·크기 검증
- 서버 서비스키를 클라이언트에 포함 금지
- 업로드 경로는 사용자 ID에서 생성
- 세이브 HTML 렌더링 금지
- 오류 로그에 세이브 본문이나 이메일 노출 금지

## 12. 삭제와 개인정보

- 로컬 세이브 전체 삭제
- 슬롯 개별 삭제
- 클라우드 데이터 내보내기
- 클라우드 계정 연결 해제
- 계정 삭제 시 저장 객체와 메타데이터 제거
