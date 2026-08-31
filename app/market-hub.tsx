'use client';

import type {
  GameState,
  PeopleSnapshot,
  PlayerId,
  PlayerPosition,
  PostingCase,
  TeamId,
  TradeProposal,
} from '@fo144/domain';
import {
  domesticExtensionQuote,
  isTradeWindowOpen,
  type PostingDecision,
  tradeDeadlineDate,
} from '@fo144/sim';
import { useMemo, useState } from 'react';

interface MarketPlayer {
  readonly playerId: PlayerId;
  readonly name: string;
  readonly position: PlayerPosition;
  readonly teamId: TeamId;
}

export default function MarketHub({
  game,
  peopleSnapshot,
  onAcceptTrade,
  onRejectTrade,
  onProposeTrade,
  onExtension,
  onPostingDecision,
  onAdvancePosting,
}: {
  readonly game: GameState;
  readonly peopleSnapshot: PeopleSnapshot;
  readonly onAcceptTrade: (proposalId: string) => Promise<void>;
  readonly onRejectTrade: (proposalId: string) => Promise<void>;
  readonly onProposeTrade: (
    targetTeamId: TeamId,
    offeredPlayerId: PlayerId,
    requestedPlayerId: PlayerId,
  ) => Promise<void>;
  readonly onExtension: (
    playerId: PlayerId,
    years: number,
    annualSalaryMillionsKrw: number,
  ) => Promise<void>;
  readonly onPostingDecision: (caseId: string, decision: PostingDecision) => Promise<void>;
  readonly onAdvancePosting: (caseId: string) => Promise<void>;
}) {
  const players = useMemo(() => marketPlayers(game, peopleSnapshot), [game, peopleSnapshot]);
  const ownPlayers = players.filter((player) => player.teamId === game.selectedTeamId);
  const opponentTeams = game.teams.filter((team) => team.id !== game.selectedTeamId);
  const [targetTeamId, setTargetTeamId] = useState<TeamId>(
    opponentTeams[0]?.id ?? game.selectedTeamId,
  );
  const [offeredPlayerId, setOfferedPlayerId] = useState<PlayerId | ''>('');
  const [requestedPlayerId, setRequestedPlayerId] = useState<PlayerId | ''>('');
  const [extensionPlayerId, setExtensionPlayerId] = useState<PlayerId | ''>('');
  const [extensionYears, setExtensionYears] = useState(4);
  const domesticIds = new Set(
    (game.playerContracts ?? [])
      .filter(
        (contract) =>
          contract.status === 'ACTIVE' &&
          contract.kind === 'DOMESTIC' &&
          contract.teamId === game.selectedTeamId,
      )
      .map((contract) => contract.playerId),
  );
  const tradableOwn = ownPlayers.filter((player) => domesticIds.has(player.playerId));
  const targetPlayers = players.filter((player) => player.teamId === targetTeamId);
  const targetDomesticIds = new Set(
    (game.playerContracts ?? [])
      .filter(
        (contract) =>
          contract.status === 'ACTIVE' &&
          contract.kind === 'DOMESTIC' &&
          contract.teamId === targetTeamId,
      )
      .map((contract) => contract.playerId),
  );
  const tradableTargets = targetPlayers.filter((player) => targetDomesticIds.has(player.playerId));
  const extensionPlayers = tradableOwn;
  const extensionQuote =
    extensionPlayerId && domesticIds.has(extensionPlayerId)
      ? safeExtensionQuote(game, extensionPlayerId, extensionYears)
      : undefined;
  const tradeOpen = isTradeWindowOpen(game);
  const proposals = (game.tradeProposals ?? []).filter(
    (proposal) =>
      proposal.proposerTeamId === game.selectedTeamId ||
      proposal.responderTeamId === game.selectedTeamId,
  );
  const postingCases = (game.postingCases ?? []).filter(
    (postingCase) => postingCase.teamId === game.selectedTeamId,
  );

  return (
    <section className="panel" aria-label="트레이드 장기계약 포스팅 시장">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="panel-kicker">PLAYER MARKET</p>
          <h2 className="mt-1 text-xl font-black">트레이드·장기계약·포스팅</h2>
        </div>
        <span className="source-badge">
          트레이드 {tradeOpen ? `${tradeDeadlineDate(game)}까지` : '마감'}
        </span>
      </div>

      {proposals.length > 0 ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[...proposals]
            .reverse()
            .slice(0, 6)
            .map((proposal) => (
              <TradeProposalCard
                key={proposal.id}
                proposal={proposal}
                game={game}
                players={players}
                onAccept={onAcceptTrade}
                onReject={onRejectTrade}
              />
            ))}
        </div>
      ) : null}

      <div className="mt-5 grid gap-4 border-t border-[#172238]/10 pt-5 lg:grid-cols-2">
        <div>
          <p className="panel-kicker">PROPOSE A TRADE</p>
          <h3 className="mt-1 font-black">마감 전 상시 트레이드 제안</h3>
          <div className="mt-3 grid gap-2">
            <select
              className="rounded-xl border border-[#172238]/10 bg-white px-3 py-2 text-xs"
              value={targetTeamId}
              disabled={!tradeOpen}
              onChange={(event) => {
                setTargetTeamId(event.target.value as TeamId);
                setRequestedPlayerId('');
              }}
            >
              {opponentTeams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
            <PlayerSelect
              label="우리가 보내는 선수"
              players={tradableOwn}
              value={offeredPlayerId}
              disabled={!tradeOpen}
              onChange={setOfferedPlayerId}
            />
            <PlayerSelect
              label="우리가 원하는 선수"
              players={tradableTargets}
              value={requestedPlayerId}
              disabled={!tradeOpen}
              onChange={setRequestedPlayerId}
            />
            <button
              type="button"
              className="primary-action"
              disabled={!tradeOpen || !offeredPlayerId || !requestedPlayerId}
              onClick={() => {
                if (offeredPlayerId && requestedPlayerId) {
                  void onProposeTrade(targetTeamId, offeredPlayerId, requestedPlayerId);
                }
              }}
            >
              상대 단장에게 제안
            </button>
          </div>
        </div>

        <div>
          <p className="panel-kicker">LONG-TERM CONTRACT</p>
          <h3 className="mt-1 font-black">국내 선수 장기계약</h3>
          <div className="mt-3 grid gap-2">
            <PlayerSelect
              label="협상할 선수"
              players={extensionPlayers}
              value={extensionPlayerId}
              onChange={setExtensionPlayerId}
            />
            <select
              className="rounded-xl border border-[#172238]/10 bg-white px-3 py-2 text-xs"
              value={extensionYears}
              onChange={(event) => setExtensionYears(Number(event.target.value))}
            >
              {[2, 3, 4, 5, 6, 7].map((years) => (
                <option key={years} value={years}>
                  {years}년 계약
                </option>
              ))}
            </select>
            {extensionQuote ? (
              <div className="grid grid-cols-3 gap-2">
                {[0.9, 1, 1.15].map((factor) => {
                  const amount = roundToFive(extensionQuote * factor);
                  return (
                    <button
                      key={factor}
                      type="button"
                      className={factor > 1 ? 'primary-action' : 'secondary-action'}
                      onClick={() => {
                        if (extensionPlayerId) {
                          void onExtension(extensionPlayerId, extensionYears, amount);
                        }
                      }}
                    >
                      {factor < 1 ? '절충' : factor === 1 ? '요구액' : '상향'}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-xl bg-[#f7f3ea] px-3 py-3 text-xs text-[#77808f]">
                선수를 고르면 구단 친밀도·연봉 성향·기간을 반영한 요구액 선택지가 표시됩니다.
              </p>
            )}
          </div>
        </div>
      </div>

      {postingCases.length > 0 ? (
        <div className="mt-5 border-t border-[#172238]/10 pt-5">
          <p className="panel-kicker">POSTING DESK</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {[...postingCases].reverse().map((postingCase) => (
              <PostingCard
                key={postingCase.id}
                postingCase={postingCase}
                playerName={playerName(players, postingCase.playerId)}
                onDecision={onPostingDecision}
                onAdvance={onAdvancePosting}
              />
            ))}
          </div>
        </div>
      ) : null}

      <p className="mt-5 text-[10px] leading-4 text-[#8a92a0]">
        시장가치·상대 단장 판단·포스팅 관심도는 세이브 전용 게임 생성값입니다. 트레이드 마감일은
        현재 규약 확인 전 7월 31일을 승계한 파생 운영값이며, 공식 규정 파일 연결 시 교체됩니다.
      </p>
    </section>
  );
}

function TradeProposalCard({
  proposal,
  game,
  players,
  onAccept,
  onReject,
}: {
  readonly proposal: TradeProposal;
  readonly game: GameState;
  readonly players: readonly MarketPlayer[];
  readonly onAccept: (proposalId: string) => Promise<void>;
  readonly onReject: (proposalId: string) => Promise<void>;
}) {
  const incoming = proposal.direction === 'INCOMING';
  const partnerId = incoming ? proposal.proposerTeamId : proposal.responderTeamId;
  const partner = game.teams.find((team) => team.id === partnerId)?.shortName ?? partnerId;
  return (
    <article className="person-card min-h-0">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[9px] font-black tracking-[0.1em] text-[#a13d2d]">
            {incoming ? '받은 제안' : '보낸 제안'} · {partner}
          </p>
          <h3 className="mt-1 font-black">1대1 선수 교환</h3>
        </div>
        <span className="source-badge">{tradeStatusName(proposal.status)}</span>
      </div>
      <p className="mt-3 text-xs leading-5 text-[#667085]">
        {incoming ? '상대 제시' : '우리 제시'}: {playerName(players, proposal.offeredPlayerIds[0])}{' '}
        ({proposal.offeredGrade})
        <br />
        {incoming ? '상대 요구' : '우리 요구'}:{' '}
        {playerName(players, proposal.requestedPlayerIds[0])} ({proposal.requestedGrade})
      </p>
      {incoming && proposal.status === 'OPEN' ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            className="primary-action"
            onClick={() => void onAccept(proposal.id)}
          >
            수락
          </button>
          <button
            type="button"
            className="secondary-action"
            onClick={() => void onReject(proposal.id)}
          >
            거절
          </button>
        </div>
      ) : null}
    </article>
  );
}

function PostingCard({
  postingCase,
  playerName: name,
  onDecision,
  onAdvance,
}: {
  readonly postingCase: PostingCase;
  readonly playerName: string;
  readonly onDecision: (caseId: string, decision: PostingDecision) => Promise<void>;
  readonly onAdvance: (caseId: string) => Promise<void>;
}) {
  return (
    <article className="person-card min-h-0">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[9px] font-black tracking-[0.1em] text-[#a13d2d]">해외 진출 요청</p>
          <h3 className="mt-1 text-lg font-black">{name}</h3>
        </div>
        <span className="source-badge">{postingStatusName(postingCase.status)}</span>
      </div>
      <p className="mt-3 text-xs leading-5 text-[#667085]">
        선수 신뢰 {postingCase.playerTrust} · 예상 수입{' '}
        {formatMillions(postingCase.expectedPostingFeeMillionsKrw)}
        {postingCase.realizedPostingFeeMillionsKrw
          ? ` · 확정 ${formatMillions(postingCase.realizedPostingFeeMillionsKrw)}`
          : ''}
      </p>
      {['REQUESTED', 'DEFERRED'].includes(postingCase.status) ? (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            className="primary-action"
            onClick={() => void onDecision(postingCase.id, 'APPROVE')}
          >
            승인
          </button>
          <button
            type="button"
            className="secondary-action"
            onClick={() => void onDecision(postingCase.id, 'DEFER')}
          >
            보류
          </button>
          <button
            type="button"
            className="secondary-action"
            onClick={() => void onDecision(postingCase.id, 'REJECT')}
          >
            거절
          </button>
        </div>
      ) : null}
      {postingCase.status === 'APPROVED' ? (
        <button
          type="button"
          className="primary-action mt-3 w-full"
          onClick={() => void onAdvance(postingCase.id)}
        >
          해외 구단 제안 결과 확인
        </button>
      ) : null}
      <p className="mt-3 text-[9px] leading-4 text-[#8a92a0]">
        서비스타임은 원자료 미연결로 게임 생성 검토 상태입니다. 단장은 해외 구단과 직접 협상하지
        않고 승인 여부만 결정합니다.
      </p>
    </article>
  );
}

function PlayerSelect({
  label,
  players,
  value,
  disabled = false,
  onChange,
}: {
  readonly label: string;
  readonly players: readonly MarketPlayer[];
  readonly value: PlayerId | '';
  readonly disabled?: boolean;
  readonly onChange: (playerId: PlayerId | '') => void;
}) {
  return (
    <select
      aria-label={label}
      className="rounded-xl border border-[#172238]/10 bg-white px-3 py-2 text-xs"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as PlayerId | '')}
    >
      <option value="">{label}</option>
      {players.map((player) => (
        <option key={player.playerId} value={player.playerId}>
          {player.name} · {positionName(player.position)}
        </option>
      ))}
    </select>
  );
}

function marketPlayers(game: GameState, peopleSnapshot: PeopleSnapshot): MarketPlayer[] {
  const identities = new Map<PlayerId, Pick<MarketPlayer, 'name' | 'position'>>();
  for (const team of peopleSnapshot.teams) {
    for (const person of team.people) {
      if (person.kind === 'PLAYER' && isPosition(person.role)) {
        identities.set(person.id as unknown as PlayerId, {
          name: person.displayName,
          position: person.role,
        });
      }
    }
  }
  for (const player of game.generatedPlayers ?? []) {
    identities.set(player.playerId, { name: player.displayName, position: player.position });
  }
  return (game.organizationAssignments ?? []).flatMap((assignment) => {
    const identity = identities.get(assignment.playerId);
    return identity && assignment.teamId
      ? [{ playerId: assignment.playerId, teamId: assignment.teamId, ...identity }]
      : [];
  });
}

function safeExtensionQuote(game: GameState, playerId: PlayerId, years: number) {
  try {
    return domesticExtensionQuote(game, playerId, years);
  } catch {
    return undefined;
  }
}

function playerName(players: readonly MarketPlayer[], playerId: PlayerId): string {
  return players.find((player) => player.playerId === playerId)?.name ?? '선수 정보 확인 중';
}

function tradeStatusName(status: TradeProposal['status']): string {
  return { OPEN: '검토 중', ACCEPTED: '성사', REJECTED: '결렬' }[status];
}

function postingStatusName(status: PostingCase['status']): string {
  return {
    REQUESTED: '요청 접수',
    DEFERRED: '보류',
    REJECTED: '거절',
    APPROVED: '게시 승인',
    TRANSFERRED: '해외 이적',
    MARKET_FAILED: '협상 결렬',
  }[status];
}

function positionName(position: PlayerPosition): string {
  return { PITCHER: '투수', CATCHER: '포수', INFIELDER: '내야', OUTFIELDER: '외야' }[position];
}

function isPosition(value: string): value is PlayerPosition {
  return ['PITCHER', 'CATCHER', 'INFIELDER', 'OUTFIELDER'].includes(value);
}

function roundToFive(value: number): number {
  return Math.max(5, Math.round(value / 5) * 5);
}

function formatMillions(value: number): string {
  return `${(value / 100).toFixed(1)}억원`;
}
