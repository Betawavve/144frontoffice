'use client';

import type {
  AmateurDraftState,
  AmateurProspect,
  GameState,
  PeopleSnapshot,
  PlayerId,
  SponsorOffer,
  SpringCampPlan,
  StaffPlan,
} from '@fo144/domain';
import { domesticRenewalQuote, freeAgentQuote } from '@fo144/sim';
import { useEffect } from 'react';

const STAGES = [
  'ROSTER_REVIEW',
  'AMATEUR_DRAFT',
  'DOMESTIC_RENEWALS',
  'FA_MARKET',
  'FOREIGN_PLAYERS',
  'STAFF',
  'SPONSORSHIPS',
  'SPRING_CAMP',
  'READY',
] as const;

export default function StoveLeagueHub({
  game,
  peopleSnapshot,
  onAdvanceStage,
  onDraftProspect,
  onRevealCpuDraftPick,
  onAutoCompleteDraft,
  onRenewDomestic,
  onRenewAllDomestic,
  onReleaseDomestic,
  onOfferFa,
  onAcceptFaCounter,
  onDeclineFaCounter,
  onChooseStaff,
  onChooseSponsor,
  onChooseCamp,
}: {
  readonly game: GameState;
  readonly peopleSnapshot: PeopleSnapshot;
  readonly onAdvanceStage: () => Promise<void>;
  readonly onDraftProspect: (playerId: PlayerId) => Promise<void>;
  readonly onRevealCpuDraftPick: () => Promise<void>;
  readonly onAutoCompleteDraft: () => Promise<void>;
  readonly onRenewDomestic: (
    playerId: PlayerId,
    years: number,
    annualSalaryMillionsKrw: number,
  ) => Promise<void>;
  readonly onRenewAllDomestic: () => Promise<void>;
  readonly onReleaseDomestic: (playerId: PlayerId) => Promise<void>;
  readonly onOfferFa: (
    playerId: PlayerId,
    years: number,
    annualSalaryMillionsKrw: number,
  ) => Promise<void>;
  readonly onAcceptFaCounter: (playerId: PlayerId) => Promise<void>;
  readonly onDeclineFaCounter: (playerId: PlayerId) => Promise<void>;
  readonly onChooseStaff: (plan: StaffPlan) => Promise<void>;
  readonly onChooseSponsor: (sponsorId: string) => Promise<void>;
  readonly onChooseCamp: (plan: SpringCampPlan) => Promise<void>;
}) {
  const offseason = game.offseason;
  if (!offseason) return null;
  const names = playerNames(game, peopleSnapshot);
  const stageIndex = STAGES.indexOf(offseason.stage);
  const expiring = (game.playerContracts ?? []).filter(
    (contract) =>
      contract.teamId === game.selectedTeamId &&
      contract.kind === 'DOMESTIC' &&
      contract.status === 'ACTIVE' &&
      contract.endSeason <= game.season &&
      !offseason.freeAgentEligibility.some((entry) => entry.playerId === contract.playerId),
  );

  return (
    <section className="panel" aria-label="스토브리그 업무">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="panel-kicker">STOVE LEAGUE</p>
          <h2 className="mt-1 text-xl font-black">
            {game.season} → {game.season + 1} 시즌 준비
          </h2>
        </div>
        <span className="source-badge">
          {stageIndex + 1}/{STAGES.length} · {stageName(offseason.stage)}
        </span>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-1 sm:grid-cols-9">
        {STAGES.map((stage, index) => (
          <span
            key={stage}
            className={`h-1.5 rounded-full ${index <= stageIndex ? 'bg-[#a13d2d]' : 'bg-[#172238]/10'}`}
            title={stageName(stage)}
          />
        ))}
      </div>

      {offseason.stage === 'ROSTER_REVIEW' ? (
        <StageIntro
          title="보류선수·계약 만료 검토"
          body={`다음 시즌 계약이 필요한 국내 선수 ${expiring.length}명을 확인했습니다. 다음 단계에서 선수별 재계약 또는 FA 시장 이행을 결정합니다.`}
        />
      ) : null}

      {offseason.stage === 'AMATEUR_DRAFT' ? (
        <AmateurDraftBoard
          draft={offseason.amateurDraft}
          teams={game.teams}
          selectedTeamId={game.selectedTeamId}
          onDraft={onDraftProspect}
          onRevealCpuPick={onRevealCpuDraftPick}
          onAutoComplete={onAutoCompleteDraft}
        />
      ) : null}

      {offseason.stage === 'DOMESTIC_RENEWALS' ? (
        <div className="mt-5">
          <StageIntro
            title="국내 선수 재계약"
            body="FA 승인 선수를 제외한 보류선수는 현실적인 연봉 범위의 1년 계약만 체결합니다. 전체 요구안을 한 번에 수락하거나 방출할 수 있으며, 다음 단계로 이동하면 남은 선수는 CPU 단장이 자동 재계약합니다."
          />
          {expiring.length > 0 ? (
            <button
              type="button"
              className="primary-action mt-3 w-full sm:w-auto"
              onClick={() => void onRenewAllDomestic()}
            >
              전체 {expiring.length}명 요구안 일괄 수락
            </button>
          ) : null}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {expiring.map((contract) => {
              const quote = safeRenewalQuote(game, contract.playerId, 1);
              return (
                <article key={contract.id} className="person-card min-h-0">
                  <h3 className="font-black">
                    {names.get(contract.playerId) ?? '선수 정보 확인 중'}
                  </h3>
                  <p className="mt-2 text-xs text-[#667085]">
                    현재 {formatMillions(contract.annualSalaryMillionsKrw)} · 1년 요구{' '}
                    {quote ? formatMillions(quote) : '산정 중'}
                  </p>
                  {contract.salarySourceLabel ? (
                    <p className="mt-1 text-[9px] font-bold text-[#8a92a0]">
                      기준 · {contract.salarySourceLabel}
                    </p>
                  ) : null}
                  {quote ? (
                    <div className="mt-3">
                      <button
                        type="button"
                        className="primary-action w-full"
                        onClick={() => void onRenewDomestic(contract.playerId, 1, quote)}
                      >
                        1년 요구액 제안
                      </button>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className="mt-3 text-[10px] font-black text-[#a13d2d]"
                    onClick={() => void onReleaseDomestic(contract.playerId)}
                  >
                    방출하기
                  </button>
                </article>
              );
            })}
          </div>
          {expiring.length === 0 ? (
            <p className="mt-3 rounded-xl bg-[#f7f3ea] px-4 py-3 text-xs text-[#77808f]">
              남은 재계약 대상이 없습니다.
            </p>
          ) : null}
        </div>
      ) : null}

      {offseason.stage === 'FA_MARKET' ? (
        <div className="mt-5">
          <StageIntro
            title="FA 공개 시장"
            body={`공식 승인 또는 게임 생성 자격을 받은 FA만 협상합니다. 최초 제안은 1회이며, 거절 시 선수의 역제안도 최대 1회만 옵니다. 외부 FA는 최대 ${game.seasonRules?.market.maxExternalFaSignings ?? 3}명입니다.`}
          />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {offseason.freeAgents
              .filter((entry) => entry.status === 'AVAILABLE')
              .sort(
                (left, right) =>
                  right.askingAnnualSalaryMillionsKrw - left.askingAnnualSalaryMillionsKrw,
              )
              .map((entry) => {
                const oneYearQuote = safeFaQuote(game, entry.playerId, 1);
                const recommendedYears = recommendedFaYears(entry.askingAnnualSalaryMillionsKrw);
                const recommendedQuote = safeFaQuote(game, entry.playerId, recommendedYears);
                return (
                  <article key={entry.playerId} className="person-card min-h-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-black">
                        {names.get(entry.playerId) ?? '선수 정보 확인 중'}
                      </h3>
                      <span className="source-badge">
                        {entry.eligibilitySourceStatus === 'OFFICIAL' ? '2026 공식 FA' : '게임 FA'}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#667085]">
                      추천 {recommendedYears}년 · 연{' '}
                      {formatMillions(recommendedQuote ?? entry.askingAnnualSalaryMillionsKrw)} ·
                      {entry.originalTeamId === game.selectedTeamId ? '내부 FA' : '외부 FA'} · 최초
                      제안 {entry.attempts}/1
                    </p>
                    <p className="mt-1 text-[9px] font-bold text-[#8a92a0]">
                      {entry.eligibilityLabel}
                    </p>
                    {entry.counterOffer?.status === 'PENDING' ? (
                      <div className="mt-3 rounded-xl bg-[#f7f3ea] p-3">
                        <p className="text-xs font-black text-[#a13d2d]">선수 역제안 · 최종</p>
                        <p className="mt-1 text-xs text-[#667085]">
                          {entry.counterOffer.years}년 · 연{' '}
                          {formatMillions(entry.counterOffer.annualSalaryMillionsKrw)}
                        </p>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            className="primary-action"
                            onClick={() => void onAcceptFaCounter(entry.playerId)}
                          >
                            역제안 수락
                          </button>
                          <button
                            type="button"
                            className="secondary-action"
                            onClick={() => void onDeclineFaCounter(entry.playerId)}
                          >
                            협상 종료
                          </button>
                        </div>
                      </div>
                    ) : oneYearQuote && recommendedQuote && entry.attempts === 0 ? (
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          className="secondary-action"
                          onClick={() => void onOfferFa(entry.playerId, 1, oneYearQuote)}
                        >
                          1년 단기
                        </button>
                        <button
                          type="button"
                          className="primary-action"
                          onClick={() =>
                            void onOfferFa(entry.playerId, recommendedYears, recommendedQuote)
                          }
                        >
                          추천 {recommendedYears}년
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
          </div>
        </div>
      ) : null}

      {offseason.stage === 'FOREIGN_PLAYERS' ? (
        <StageIntro
          title="외국인·아시아쿼터 구성"
          body="아래 외국인 데스크에서 재계약, 결별, 신규 스카우팅과 계약을 진행하세요. 요구액을 맞춰도 선수 성향에 따라 거절할 수 있습니다."
        />
      ) : null}

      {offseason.stage === 'STAFF' ? (
        <ChoiceGrid
          title="감독·코칭스태프 인사"
          choices={[
            ['RETAIN', '현 체제 유임', '감독 신뢰를 높이고 연속성을 택합니다.'],
            ['CHANGE_MANAGER', '감독 교체', '기존 갈등을 초기화하고 새 체제로 출발합니다.'],
            ['OVERHAUL_COACHES', '코치진 개편', '감독은 유지하고 육성·퍼포먼스 코치를 바꿉니다.'],
          ]}
          selected={offseason.staffPlan}
          onChoose={(value) => onChooseStaff(value as StaffPlan)}
        />
      ) : null}

      {offseason.stage === 'SPONSORSHIPS' ? (
        <div className="mt-5">
          <StageIntro
            title="광고·스폰서 계약"
            body="금액뿐 아니라 팬 확장, 구단 안정, 퍼포먼스 지원 중 어떤 효과를 우선할지 선택합니다."
          />
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {offseason.sponsorOffers.map((offer) => (
              <SponsorCard
                key={offer.id}
                offer={offer}
                selected={offseason.selectedSponsorId === offer.id}
                onSelect={onChooseSponsor}
              />
            ))}
          </div>
        </div>
      ) : null}

      {offseason.stage === 'SPRING_CAMP' ? (
        <ChoiceGrid
          title="스프링캠프 운영"
          choices={[
            ['BALANCED', '균형형', '육성·회복·전술을 고르게 준비합니다.'],
            ['DEVELOPMENT', '육성형', '젊은 선수 성장과 포지션 실험에 집중합니다.'],
            ['CONTENTION', '즉시전력형', '개막 전술과 1군 조직력을 빠르게 끌어올립니다.'],
            ['RECOVERY', '회복형', '부상 위험과 누적 피로를 낮추는 데 집중합니다.'],
          ]}
          selected={offseason.springCampPlan}
          onChoose={(value) => onChooseCamp(value as SpringCampPlan)}
        />
      ) : null}

      {offseason.stage === 'READY' ? (
        <StageIntro
          title="개막 준비 완료"
          body="재계약, FA, 외국인, 스태프, 광고, 스프링캠프 단계를 마쳤습니다. 아래에서 다음 시즌을 시작하세요."
        />
      ) : null}

      {offseason.stage !== 'READY' ? (
        <button
          type="button"
          className="primary-action mt-5 w-full sm:w-auto"
          onClick={() => void onAdvanceStage()}
        >
          이 단계 마치고 다음 업무
        </button>
      ) : null}
      <p className="mt-4 text-[10px] leading-4 text-[#8a92a0]">
        FA시장·스태프 평가·스폰서 제안·캠프 효과는 모두 게임 생성값입니다. 실존 선수의 비공개
        성향이나 실제 인물 평가를 뜻하지 않습니다.
      </p>
    </section>
  );
}

function StageIntro({ title, body }: { readonly title: string; readonly body: string }) {
  return (
    <div className="mt-5 rounded-xl bg-[#f7f3ea] px-4 py-4">
      <h3 className="font-black">{title}</h3>
      <p className="mt-2 text-xs leading-5 text-[#667085]">{body}</p>
    </div>
  );
}

function AmateurDraftBoard({
  draft,
  teams,
  selectedTeamId,
  onDraft,
  onRevealCpuPick,
  onAutoComplete,
}: {
  readonly draft: AmateurDraftState;
  readonly teams: GameState['teams'];
  readonly selectedTeamId: GameState['selectedTeamId'];
  readonly onDraft: (playerId: PlayerId) => Promise<void>;
  readonly onRevealCpuPick: () => Promise<void>;
  readonly onAutoComplete: () => Promise<void>;
}) {
  const selected = draft.prospects.filter(
    (prospect) => prospect.draftedByTeamId === selectedTeamId,
  );
  const available = draft.prospects
    .filter((prospect) => !prospect.draftedByTeamId)
    .sort(
      (left, right) =>
        right.potentialRange.high - left.potentialRange.high ||
        right.scoutingReport.overallRange.high - left.scoutingReport.overallRange.high,
    )
    .slice(0, 24);
  const round = Math.floor((draft.nextOverallPick - 1) / Math.max(1, draft.order.length)) + 1;
  const currentTeamId = draft.order[(draft.nextOverallPick - 1) % draft.order.length];
  const currentTeam = teams.find((team) => team.id === currentTeamId);
  const isUserTurn = currentTeamId === selectedTeamId;
  const lastSelection = draft.selections.at(-1);
  const lastProspect = lastSelection
    ? draft.prospects.find((prospect) => prospect.playerId === lastSelection.playerId)
    : undefined;
  const lastTeam = lastSelection
    ? teams.find((team) => team.id === lastSelection.teamId)
    : undefined;

  useEffect(() => {
    if (draft.status !== 'IN_PROGRESS' || round > draft.directRounds || isUserTurn) return;
    const timer = window.setTimeout(() => void onRevealCpuPick(), 950);
    return () => window.clearTimeout(timer);
  }, [draft.directRounds, draft.status, isUserTurn, onRevealCpuPick, round]);

  if (draft.status === 'COMPLETE') {
    return (
      <div className="mt-5">
        <StageIntro
          title="11라운드 신인드래프트 완료"
          body="1·2라운드는 직접 지명했고 3~11라운드는 스카우트팀이 자동 지명했습니다. 지명 선수는 육성군에 입단했습니다."
        />
        <p className="mt-3 text-xs font-bold text-[#667085]">
          우리 구단 지명 {selected.length}명 · 모두 게임 생성 선수
        </p>
      </div>
    );
  }

  if (round > draft.directRounds) {
    return (
      <div className="mt-5">
        <StageIntro
          title="2라운드까지 순차 지명 완료"
          body="이제 3~11라운드는 스카우트팀이 포지션 수요와 잠재력을 함께 계산해 한 번에 자동 처리합니다."
        />
        <button
          type="button"
          className="primary-action mt-3 w-full sm:w-auto"
          onClick={() => void onAutoComplete()}
        >
          3~11라운드 자동 지명
        </button>
      </div>
    );
  }

  return (
    <div className="mt-5">
      <StageIntro
        title={`${round}라운드 · ${draft.nextOverallPick}순위`}
        body="1·2라운드는 구단별 지명이 한 팀씩 공개됩니다. 우리 차례에는 직접 고르고, 3라운드부터는 원하면 한 번에 자동 진행할 수 있습니다."
      />
      <div className="mt-3 overflow-hidden rounded-2xl bg-[#172238] px-5 py-5 text-[#f7f3ea] shadow-[0_18px_40px_rgba(23,34,56,0.18)]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-black tracking-[0.16em] text-[#e9b66f]">ON THE CLOCK</p>
            <h3 className="mt-1 text-2xl font-black tracking-[-0.04em]">
              {currentTeam?.shortName ?? '다음 구단'}
            </h3>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-xs font-bold">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#e9b66f]" />
            {isUserTurn ? '직접 지명' : '지명 검토 중'}
          </span>
        </div>
        {lastSelection && lastProspect ? (
          <div
            key={lastSelection.overallPick}
            className="draft-pick-reveal mt-4 border-t border-white/15 pt-4"
          >
            <p className="text-[10px] font-bold text-white/55">방금 전 지명</p>
            <p className="mt-1 font-black">
              {lastSelection.overallPick}순위 · {lastTeam?.shortName ?? 'CPU'} ·{' '}
              {lastProspect.displayName}
            </p>
            <p className="mt-1 text-xs text-white/60">
              {personPositionName(lastProspect.position)} · {lastProspect.originLabel}
            </p>
          </div>
        ) : (
          <p className="mt-4 border-t border-white/15 pt-4 text-xs text-white/60">
            첫 번째 지명이 곧 공개됩니다.
          </p>
        )}
      </div>

      {isUserTurn ? (
        <>
          <p className="mt-4 text-xs font-bold text-[#667085]">
            우리 차례입니다. 스카우트 추정 범위를 보고 한 명을 선택하세요.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {available.map((prospect) => (
              <article key={prospect.playerId} className="person-card min-h-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[9px] font-black tracking-[0.12em] text-[#a13d2d]">
                      {amateurOriginName(prospect)} · {personPositionName(prospect.position)}
                    </p>
                    <h3 className="mt-1 font-black">{prospect.displayName}</h3>
                  </div>
                  <span className="source-badge">예상 {prospect.projectedRound}R</span>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#667085]">
                  {prospect.originLabel} · {prospect.age}세
                  <br />
                  현재 {prospect.scoutingReport.overallRange.low}–
                  {prospect.scoutingReport.overallRange.high} · 잠재 {prospect.potentialRange.low}–
                  {prospect.potentialRange.high}
                </p>
                <button
                  type="button"
                  className="primary-action mt-3 w-full"
                  onClick={() => void onDraft(prospect.playerId)}
                >
                  {round}라운드 지명
                </button>
              </article>
            ))}
          </div>
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-[#f7f3ea] px-4 py-3 text-xs text-[#667085]">
          약 1초마다 다음 구단의 선택이 공개됩니다. 우리 차례가 오면 자동으로 멈춥니다.
        </p>
      )}
    </div>
  );
}

function ChoiceGrid({
  title,
  choices,
  selected,
  onChoose,
}: {
  readonly title: string;
  readonly choices: readonly (readonly [string, string, string])[];
  readonly selected?: string;
  readonly onChoose: (value: string) => Promise<void>;
}) {
  return (
    <div className="mt-5">
      <h3 className="font-black">{title}</h3>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {choices.map(([value, label, description]) => (
          <button
            key={value}
            type="button"
            aria-pressed={selected === value}
            className={`decision-card ${selected === value ? 'decision-card-active' : ''}`}
            onClick={() => void onChoose(value)}
          >
            <strong>{label}</strong>
            <span>{description}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function SponsorCard({
  offer,
  selected,
  onSelect,
}: {
  readonly offer: SponsorOffer;
  readonly selected: boolean;
  readonly onSelect: (sponsorId: string) => Promise<void>;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`decision-card ${selected ? 'decision-card-active' : ''}`}
      onClick={() => void onSelect(offer.id)}
    >
      <strong>{offer.name}</strong>
      <span>
        연 {formatMillions(offer.annualValueMillionsKrw)} · {sponsorFocusName(offer.focus)}
      </span>
    </button>
  );
}

function playerNames(game: GameState, peopleSnapshot: PeopleSnapshot): Map<PlayerId, string> {
  const names = new Map<PlayerId, string>();
  for (const team of peopleSnapshot.teams) {
    for (const person of team.people) {
      if (person.kind === 'PLAYER') names.set(person.id as unknown as PlayerId, person.displayName);
    }
  }
  for (const player of game.generatedPlayers ?? []) names.set(player.playerId, player.displayName);
  return names;
}

function safeRenewalQuote(game: GameState, playerId: PlayerId, years: number) {
  try {
    return domesticRenewalQuote(game, playerId, years);
  } catch {
    return undefined;
  }
}

function safeFaQuote(game: GameState, playerId: PlayerId, years: number) {
  try {
    return freeAgentQuote(game, playerId, years);
  } catch {
    return undefined;
  }
}

function stageName(stage: (typeof STAGES)[number]): string {
  return {
    ROSTER_REVIEW: '선수단 정리',
    AMATEUR_DRAFT: '신인 지명',
    DOMESTIC_RENEWALS: '재계약',
    FA_MARKET: 'FA',
    FOREIGN_PLAYERS: '외국인',
    STAFF: '스태프',
    SPONSORSHIPS: '광고',
    SPRING_CAMP: '캠프',
    READY: '준비 완료',
  }[stage];
}

function amateurOriginName(prospect: AmateurProspect): string {
  return {
    HIGH_SCHOOL: '고교',
    COLLEGE: '대학',
    INDEPENDENT: '독립리그',
    OVERSEAS_RETURN: '해외 복귀',
  }[prospect.origin];
}

function personPositionName(position: AmateurProspect['position']): string {
  return {
    PITCHER: '투수',
    CATCHER: '포수',
    INFIELDER: '내야수',
    OUTFIELDER: '외야수',
  }[position];
}

function sponsorFocusName(focus: SponsorOffer['focus']): string {
  return { FAN: '팬 확장', STABILITY: '재정 안정', PERFORMANCE: '퍼포먼스 지원' }[focus];
}

function recommendedFaYears(askingAnnualSalaryMillionsKrw: number): number {
  if (askingAnnualSalaryMillionsKrw >= 800) return 4;
  if (askingAnnualSalaryMillionsKrw >= 400) return 3;
  return 2;
}

function formatMillions(value: number): string {
  return `${(value / 100).toFixed(1)}억원`;
}
