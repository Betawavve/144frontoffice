# Sources and Assumptions — 2026-09-01

이 문서는 데이터팩과 규정파일을 만들 때 참고한 source class를 기록한다. 웹페이지 내용을 런타임에서 직접 호출하거나 재배포하지 않는다.

## 1. 공식 KBO 자료

### 2026 주요 규정·규칙 변화

확인 항목:

- 소속선수 65명→68명
- 아시아쿼터 대상과 자격
- 팀당 1명, 포지션 제한 없음
- 1군 29명 등록·28명 출장

Source: KBO, `2026 규정/규칙 변화`.

구현 ruleset은 KBO 공식 2026 규정 페이지의 보유 정원 68명, 1군 등록 29명, 당일 출장 28명을 사용한다. Source: `https://www.koreabaseball.com/Kbo/League/GameManage2026.aspx`.

### KBO 선수등록현황

확인 항목:

- 날짜별 1군 등록·말소
- 구단별 감독·코치·선수

Source: KBO `선수등록현황`.

### 2026 구단별 코칭스태프·소속선수 명단

- KBO 보도자료: `2026 KBO 리그 소속선수 등록 및 연봉 현황 발표`, 2026-02-10
- 공식 선언 합계: 10개 구단 선수 621명, 코칭스태프 335명
- 게임 데이터팩: `data/snapshots/kbo-2026-season-start/people.json`
- 카드 문구: `data/editorial/people-blurbs.ko.json`
- ETL 기준·보정: `data/sources/kbo-2026-registration.json`

원본 XLSX는 저장소나 배포물에 포함하지 않는다. 공개 문서의 이름·역할·등록 비고만 정규화하고, 행·열 기반 임시 식별자는 향후 KBO 공식 선수 ID로 해소할 때까지 `SOURCE_POSITIONAL_PROVISIONAL`로 표시한다. 두산 표의 첫 위치 셀과 선언 합계가 충돌하는 한 건은 별도 override로 기록하고, 묵시적으로 수정하지 않는다.

### 2026 구단별 국내 선수 연봉

- KBO 공식 `2026 KBO 리그 선수단 등록 현황 및 연봉 발표`, 2026-03-18
- Source: `https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=11861`
- 게임 데이터팩: `data/snapshots/kbo-2026-season-start/salaries.json`
- 신인·외국인을 제외한 국내 선수 529명의 평균 연봉 1억 7,536만원과 구단별 인원·총액·평균, 구단별 공개 고액 연봉자를 기준으로 사용한다.

공개된 선수별 연봉은 `OFFICIAL`로 정확히 반영한다. 공개되지 않은 국내 선수 연봉은 해당 구단의 공식 총액을 맞추도록 게임 능력치 가중치로 배분한 `DERIVED` 값이며 실제 개인 연봉으로 간주하지 않는다. 신인은 공식 최저연봉 3,000만원을 바탕으로 3,000만~5,000만원의 게임 보정값을 쓴다. 원본 XLSX는 저장소·배포물에 포함하지 않는다.

게임 계약 규칙은 현실성을 단순하게 전달하기 위해 보류 국내 선수의 재계약을 1년으로 제한하고, 다년계약은 FA 시장에서만 허용한다. FA 요구액·수락 확률·계약연수는 여전히 `GAME_GENERATED`다.

### 퓨처스 선수등록현황·기록·순위·일정

확인 항목:

- 실제 퓨처스 감독·코치·선수
- 북부·남부 순위
- 선수별 퓨처스 기록
- 챔피언결정전과 Fall League 메뉴

Source: KBO Futures pages.

### KBO 정규시즌·포스트시즌 운영 방식

- KBO 공식 경기운영체제 페이지에서 팀당 144경기를 확인한다.
- 와일드카드 결정전은 4위 구단 홈 최대 2경기이며 4위 구단은 1승 또는 1무승부로 진출한다.
- 준플레이오프와 플레이오프는 5전 3선승제, 한국시리즈는 7전 4선승제로 구현한다.
- Source: KBO `경기운영체제`, `https://m.koreabaseball.com/About/GameManage.aspx`.
- 정규시즌 연장은 KBO 공식 2025 규정 개정에서 11회까지로 축소된 값을 2026 규칙 파일에 승계한다. Source: `https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=11353`.
- 포스트시즌 최대 15회는 KBO 공식 포스트시즌 운영 공지의 기존 값을 사용하되, 2026 규정 원문을 직접 대조하기 전까지 ruleset 안에서는 `DERIVED`로 표시한다. Source: `https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=8522`.
- 트레이드 마감은 7월 31일 운영 관행을 미래 시즌에도 승계하되, 2026 규약 원문에서 직접 확인하기 전까지 `DERIVED`로 표시한다. 규정 자료실 source locator: `https://www.koreabaseball.com/Kbo/Board/Notice/List.aspx`.

### 2026 부상자명단 규정 변경

- 2026년 개막 전 부상자명단 신청과 동일 부상 연장 절차의 변경은 KBO 공식 공지를 근거로 규칙 데이터의 provenance에 기록한다.
- 현재 게임에서 생성되는 개별 선수 부상명·발생일·치료기간은 공식 사실이 아니라 결정론적 `GAME_GENERATED` 시뮬레이션 값이다.
- Source: KBO `2026 KBO 리그 규정·규칙 변화`, `https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=11795`.

### 2026 FA 승인 선수와 외부 영입 한도

- KBO 공식 `2026년 FA 승인 선수 공시`에서 2026 FA 승인 선수 21명과 타 구단 FA 영입 가능 인원 3명을 확인한다.
- Source: `https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=11762`.
- 현재 게임은 공식 승인 21명을 첫 FA 시장에 반영하고 외부 FA 영입 3명 한도를 적용한다. 선수별 FA 등급·보상선수·보상금 계산은 별도 규칙 원문 검증 전까지 미구현이며, 선수의 요구액·거절·한 차례 역제안과 AI 계약은 `GAME_GENERATED`다.
- 비FA 보류선수는 기존 연봉을 기준으로 -25%~+60% 안의 1년 요구액만 만들며, FA 시장 이행과 구분해 `방출`로 처리한다. 다른 구단 CPU는 비FA를 자동 재계약하고 1군 선수를 자동 방출하지 않는다.

## 2. 외국인 계약 규정

### 일반 외국인

공개된 KBO 이사회 발표 및 연합뉴스 보도로 확인한 구현값:

- 신규 1명 총액 1,000,000 USD
- 일반 외국인 최대 3명 팀 총액 4,000,000 USD
- 연봉·계약금·이적료·실지급 옵션 포함
- 기존 선수 재계약 연차별 100,000 USD 가산
- 반복 초과 제재금 및 2라운드 지명순위 제재

팀 총액·제재는 `PUBLIC_REPORT`로 저장하고 정식 규정 원문 확보 시 `OFFICIAL`로 승격한다.

### 아시아쿼터

확인값:

- 신규 총지출 상한 200,000 USD
- 재계약 연차 가산 100,000 USD가 공개 보도에 언급

공식 KBO 변경 페이지는 선수 자격과 엔트리 수를 확인하는 source이며 계약금액은 규정 원문 추가 검증이 필요하다.

### 2026 외국인 보유 슬롯

- KBO 공식 발표에 따라 기존 일반 외국인 3명과 아시아쿼터 1명, 합계 4명 보유 구조를 2026 ruleset에 기록한다.
- Source: KBO `2026년부터 아시아쿼터 제도 시행`, `https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=11353`.
- 개별 선수의 구단 친밀도, 연봉 민감도, 역할 선호, 요구액과 제안 수락 여부는 공개 사실이 아닌 세이브별 `GAME_GENERATED` 값이다.
- `data/game/player-contract-profile-overrides.json`의 실존 선수 예시는 사용자 요청 게임 시나리오이며 실제 인물의 성격·금전관·구단 충성도에 대한 사실 평가가 아니다.

## 3. 포스팅

### MLB 공식 Korean Posting System glossary

확인 항목:

- 국제 FA에 필요한 9년 미만 KBO 선수의 posting
- 통상 11월 1일~12월 5일 posting period
- MLB 30개 구단 30일 협상
- 협상 실패 시 KBO 복귀, 다음 offseason까지 재posting 불가
- release fee 20% / 17.5% / 15%

김도영·곽빈·안우진의 미국 구단 오퍼는 실제 확정 정보가 아니라 사용자 요청으로 추가한 `GAME_GENERATED` 미래 시나리오다. 포스팅 안건 우선순위와 오퍼 발생만 보장하며 금액·구단 수는 세이브에서 생성한다.
- minor contract signing bonus의 25%

### KBO posting eligibility

공개 규약 보도를 통해 `7 정규시즌 이상 + 구단 승인`을 구현 전제로 둔다. 정확한 activity season 계산은 KBO 규약 원문을 확보해 fixture test로 고정한다.

## 4. 웹 배포·클라우드 세이브

### Cloudflare Pages

공식 React/Pages 문서에서:

- React/Vite 배포
- Git repository import
- main 자동배포
- pull request preview
- SPA 지원

### Supabase

공식 Auth/RLS 문서에서:

- anonymous sign-in
- anonymous user도 authenticated role 사용
- identity linking
- 브라우저 데이터 삭제·다른 기기에서 익명 계정 복구 불가
- Row Level Security 기반 owner-scoped access

## 5. OOTP 설계 참고

OOTP 공식 manual에서 참고한 개념:

- 표시 rating과 실제 rating 분리
- scouting accuracy가 scout 능력, 예산, 나이, 관찰횟수, 조직 소속 여부에 영향
- 감독·코치·스카우트·트레이너 rating이 육성·평가·회복에 영향
- 선수성장에 coaching과 playing time이 영향
- minor league 승격·강등과 lineup 업무의 위임 설정
- minor league report의 코치 추천
- 자동 진행 중 부상 interruption
- staff cohesion과 양방향 관계

OOTP의 UI·문구·코드를 복제하지 않고 시스템 원리만 참고한다.

## 6. 데이터 가정

- 공개되지 않은 실제 계약은 `UNKNOWN`.
- 팀별 정확한 재정은 공개자료 기반 추정 또는 게임 밸런스용 manual 값.
- 실제 감독·코치의 능력치는 game evaluation이며 객관적 사실이 아님.
- 실제 선수의 잠재력·성격·해외 의향·충성도는 세이브 생성값.
- 해외 후보 풀의 계약 가능성은 공개 로스터·기록을 기반으로 한 게임 추정.
- 현재 내부 선수 능력치와 내 구단 스카우팅 범위는 게임 엔진 연결용 중립 `GAME_GENERATED` 값이다. 실제 선수의 객관적 현재 능력이나 평판을 뜻하지 않으며, 공개된 과거 3년 기록 기반 초기화가 추가되기 전까지 현실 비교에 사용하지 않는다.
- 주간 단장실의 부진 신호, 포스팅·차기 연봉 협의, 코칭스태프 갈등, 트레이드 연락은 실제 보도나 인물 사실이 아니라 반복 방지 규칙이 적용된 `GAME_GENERATED` 세이브 사건이다.
- 2027년 이후 신인 후보의 이름·출신·현재능력·잠재력·지명 전망은 전부 `GAME_GENERATED`이며 실존 아마추어 선수를 모델링하지 않는다.
- 현재 퓨처스 일정·경기·순위·선수 성장과 구단 현금·관중·스폰서·모기업 지원·운영비는 공개된 실제 수치가 아닌 게임 밸런스용 `GAME_GENERATED` 값이다.
- 감독·코치 교체 뒤 표시되는 신임 스태프는 가상 인물이며 실제 구단 인사나 실존 지도자 평가가 아니다.

## 7. 공개 배포 주의

KBO 공식 페이지의 기사·사진 등에는 무단전재·재배포 금지 문구가 표시된다. 따라서:

- 공식 사진·기사 본문·로고를 패키지하지 않는다.
- 공개 페이지를 통째로 복제하지 않는다.
- 날짜 고정 스냅샷과 자체 rating·게임 데이터로 변환한다.
- 출처·기준일·정정절차를 표시한다.
- 공개 범위가 커지기 전 별도 권리 검토를 수행한다.
