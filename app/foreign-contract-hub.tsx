import type {
  ForeignPlayerNegotiation,
  ForeignScoutCandidate,
  GameState,
  PeopleSnapshot,
  PlayerId,
  PlayerPosition,
} from '@fo144/domain';

export default function ForeignContractHub({
  game,
  peopleSnapshot,
  onRenew,
  onRelease,
  onScout,
  onOfferCandidate,
}: {
  readonly game: GameState;
  readonly peopleSnapshot: PeopleSnapshot;
  readonly onRenew: (playerId: PlayerId, annualSalaryMillionsKrw: number) => Promise<void>;
  readonly onRelease: (playerId: PlayerId) => Promise<void>;
  readonly onScout: (category: ForeignScoutCandidate['category']) => Promise<void>;
  readonly onOfferCandidate: (
    candidateId: string,
    annualSalaryMillionsKrw: number,
  ) => Promise<void>;
}) {
  const offseason = game.seasonPhase === 'OFFSEASON';
  const negotiations = (game.foreignNegotiations ?? []).filter(
    (entry) => entry.teamId === game.selectedTeamId,
  );
  const candidates = (game.foreignScoutCandidates ?? []).filter(
    (entry) => entry.targetTeamId === game.selectedTeamId,
  );
  const hasTemporaryCandidates = candidates.some((candidate) => candidate.replacementForPlayerId);
  return (
    <section className="panel">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="panel-kicker">FOREIGN PLAYER DESK</p>
          <h2 className="mt-1 text-xl font-black">
            {offseason ? '외국인 재계약·신규 스카우팅' : '시즌 중 외국인 교체 후보'}
          </h2>
          <p className="mt-2 text-xs leading-5 text-[#667085]">
            {offseason
              ? '선수별 구단 친밀도와 연봉 성향 때문에 요구액을 맞춰도 거절할 수 있습니다. 3회 결렬되면 협상에서 이탈합니다.'
              : hasTemporaryCandidates
                ? '6주 대체 후보는 원선수를 방출하지 않고 계약할 수 있으며, 6주 종료 또는 원선수 복귀 때 자동으로 팀을 떠납니다.'
                : '정규 교체를 확정하려면 기존 외국인 선수와 결별해 슬롯을 비운 뒤 조사한 후보에게 제안하세요.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="secondary-action"
            onClick={() => void onScout('STANDARD_FOREIGN')}
          >
            일반 외국인 조사
          </button>
          <button
            type="button"
            className="secondary-action"
            onClick={() => void onScout('ASIAN_QUOTA')}
          >
            아시아쿼터 조사
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {negotiations.map((negotiation) => (
          <ForeignRenewalCard
            key={negotiation.playerId}
            negotiation={negotiation}
            playerName={playerDisplayName(game, peopleSnapshot, negotiation.playerId)}
            canRenew={offseason}
            onRenew={onRenew}
            onRelease={onRelease}
          />
        ))}
      </div>
      {offseason && negotiations.length === 0 ? (
        <p className="mt-4 rounded-xl bg-[#f7f3ea] px-4 py-3 text-xs text-[#77808f]">
          현재 우리 구단의 재계약 대상 외국인 선수가 없습니다. 신규 시장을 조사하세요.
        </p>
      ) : null}

      {candidates.length > 0 ? (
        <div className="mt-5 border-t border-[#172238]/10 pt-4">
          <p className="panel-kicker">SCOUTED CANDIDATES</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {candidates.map((candidate) => (
              <ForeignCandidateCard
                key={candidate.id}
                candidate={candidate}
                onOffer={onOfferCandidate}
              />
            ))}
          </div>
        </div>
      ) : null}
      <p className="mt-4 text-[10px] leading-4 text-[#8a92a0]">
        2026 규칙: 일반 외국인 3명 + 아시아쿼터 1명. 후보·성향·수락 판단은 모두 게임 생성
        데이터입니다.
      </p>
    </section>
  );
}

function ForeignRenewalCard({
  negotiation,
  playerName,
  canRenew,
  onRenew,
  onRelease,
}: {
  readonly negotiation: ForeignPlayerNegotiation;
  readonly playerName: string;
  readonly canRenew: boolean;
  readonly onRenew: (playerId: PlayerId, annualSalaryMillionsKrw: number) => Promise<void>;
  readonly onRelease: (playerId: PlayerId) => Promise<void>;
}) {
  const closed = ['RE_SIGNED', 'WALKED_AWAY', 'RELEASED'].includes(negotiation.status);
  return (
    <article className="person-card min-h-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[9px] font-black tracking-[0.12em] text-[#a13d2d]">
            {foreignCategoryName(negotiation.category)} · 재계약
          </p>
          <h3 className="mt-1 text-lg font-black">{playerName}</h3>
        </div>
        <span className="source-badge">{foreignNegotiationName(negotiation.status)}</span>
      </div>
      <p className="mt-3 text-xs text-[#667085]">
        요구 연봉{' '}
        <strong className="text-[#172238]">
          {formatPlayerSalary(negotiation.askingAnnualSalaryMillionsKrw)}
        </strong>
        {' · '}협상 {negotiation.attempts}/3
      </p>
      {!closed && canRenew ? (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[0.9, 1, 1.15].map((factor) => {
            const amount = roundContractOffer(negotiation.askingAnnualSalaryMillionsKrw * factor);
            return (
              <button
                key={factor}
                type="button"
                className={factor === 1.15 ? 'primary-action' : 'secondary-action'}
                onClick={() => void onRenew(negotiation.playerId, amount)}
              >
                {factor === 0.9 ? '절충' : factor === 1 ? '요구액' : '상향'}
              </button>
            );
          })}
        </div>
      ) : null}
      {!closed ? (
        <button
          type="button"
          className="mt-2 text-[10px] font-bold text-[#a13d2d]"
          onClick={() => void onRelease(negotiation.playerId)}
        >
          {canRenew ? '재계약 포기하고 시장으로' : '방출하고 교체 슬롯 열기'}
        </button>
      ) : null}
    </article>
  );
}

function ForeignCandidateCard({
  candidate,
  onOffer,
}: {
  readonly candidate: ForeignScoutCandidate;
  readonly onOffer: (candidateId: string, annualSalaryMillionsKrw: number) => Promise<void>;
}) {
  const closed = ['SIGNED', 'UNAVAILABLE'].includes(candidate.status);
  return (
    <article className="person-card min-h-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[9px] font-black tracking-[0.12em] text-[#a13d2d]">
            {candidate.replacementForPlayerId
              ? `${candidate.temporaryWeeks ?? 6}주 대체 외국인`
              : foreignCategoryName(candidate.category)}{' '}
            · {personPositionName(candidate.position)}
          </p>
          <h3 className="mt-1 text-lg font-black">{candidate.displayName}</h3>
        </div>
        <span className="source-badge">{foreignCandidateStatusName(candidate.status)}</span>
      </div>
      <p className="mt-3 text-xs text-[#667085]">
        우리 평가{' '}
        <strong className="text-[#172238]">
          {candidate.scoutingReport.overallRange.low}–{candidate.scoutingReport.overallRange.high}
        </strong>
        {' · '}요구 {formatPlayerSalary(candidate.askingAnnualSalaryMillionsKrw)}
      </p>
      {!closed ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {[0.95, 1.1].map((factor) => {
            const amount = roundContractOffer(candidate.askingAnnualSalaryMillionsKrw * factor);
            return (
              <button
                key={factor}
                type="button"
                className={factor > 1 ? 'primary-action' : 'secondary-action'}
                onClick={() => void onOffer(candidate.id, amount)}
              >
                {factor < 1 ? '절충안' : '상향 제안'}
              </button>
            );
          })}
        </div>
      ) : null}
    </article>
  );
}

function formatPlayerSalary(millionsKrw: number): string {
  return `${(millionsKrw / 100).toFixed(1)}억원`;
}

function roundContractOffer(millionsKrw: number): number {
  return Math.max(5, Math.round(millionsKrw / 5) * 5);
}

function foreignCategoryName(category: ForeignScoutCandidate['category']): string {
  return category === 'STANDARD_FOREIGN' ? '일반 외국인' : '아시아쿼터';
}

function foreignNegotiationName(status: ForeignPlayerNegotiation['status']): string {
  return {
    ELIGIBLE: '협상 가능',
    NEGOTIATING: '협상 중',
    REJECTED: '제안 거절',
    RE_SIGNED: '재계약 완료',
    WALKED_AWAY: '최종 결렬',
    RELEASED: '결별',
  }[status];
}

function foreignCandidateStatusName(status: ForeignScoutCandidate['status']): string {
  return {
    SCOUTED: '조사 완료',
    NEGOTIATING: '협상 중',
    REJECTED: '제안 거절',
    SIGNED: '계약 완료',
    UNAVAILABLE: '협상 종료',
  }[status];
}

function personPositionName(position: PlayerPosition): string {
  return {
    PITCHER: '투수',
    CATCHER: '포수',
    INFIELDER: '내야수',
    OUTFIELDER: '외야수',
  }[position];
}

function playerDisplayName(
  game: GameState,
  peopleSnapshot: PeopleSnapshot,
  playerId: PlayerId,
): string {
  const generated = game.generatedPlayers?.find((player) => player.playerId === playerId);
  if (generated) return generated.displayName;
  return personDisplayName(peopleSnapshot, playerId);
}

function personDisplayName(peopleSnapshot: PeopleSnapshot, playerId: PlayerId): string {
  for (const team of peopleSnapshot.teams) {
    const person = team.people.find(
      (candidate) => (candidate.id as unknown as PlayerId) === playerId,
    );
    if (person) return person.displayName;
  }
  return '미정';
}
