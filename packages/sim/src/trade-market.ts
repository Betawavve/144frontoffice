import type {
  GameGeneratedReport,
  GameState,
  PlayerId,
  PlayerTrueRating,
  TeamId,
  TradeProposal,
  TradeValueGrade,
} from '@fo144/domain';
import { generateScoutingReport } from '@fo144/scouting';
import { SeededPrng } from './prng';

export function isTradeWindowOpen(state: GameState): boolean {
  return state.seasonPhase === 'REGULAR_SEASON' && state.currentDate <= tradeDeadlineDate(state);
}

export function tradeDeadlineDate(state: GameState): string {
  return state.seasonRules?.market.tradeDeadlineDate ?? `${state.season}-07-31`;
}

export function createIncomingTradeProposal(state: GameState, proposerTeamId: TeamId): GameState {
  assertTradeWindow(state);
  if (proposerTeamId === state.selectedTeamId) throw new Error('상대 구단을 선택해야 합니다.');
  if (!state.teams.some((team) => team.id === proposerTeamId)) {
    throw new Error('트레이드 연락을 보낸 구단을 찾을 수 없습니다.');
  }
  const random = SeededPrng.restore(state.rngState);
  const requestedCandidates = tradablePlayers(state, state.selectedTeamId).sort(
    (left, right) => tradeValue(state, right) - tradeValue(state, left),
  );
  const offeredCandidates = tradablePlayers(state, proposerTeamId);
  if (requestedCandidates.length === 0 || offeredCandidates.length === 0) {
    return state;
  }
  const requestedPlayerId =
    requestedCandidates[random.nextInt(0, Math.min(8, requestedCandidates.length))];
  const requestedValue = tradeValue(state, requestedPlayerId);
  const offeredPlayerId = [...offeredCandidates].sort(
    (left, right) =>
      Math.abs(tradeValue(state, left) - requestedValue) -
      Math.abs(tradeValue(state, right) - requestedValue),
  )[random.nextInt(0, Math.min(3, offeredCandidates.length))];
  const proposal = createProposal({
    state,
    proposerTeamId,
    responderTeamId: state.selectedTeamId,
    offeredPlayerId,
    requestedPlayerId,
    direction: 'INCOMING',
  });
  return {
    ...state,
    rngState: random.state,
    tradeProposals: [...(state.tradeProposals ?? []), proposal],
    reports: [
      {
        id: `trade-incoming:${proposal.id}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: '구체적인 트레이드 제안 도착',
        body: '상대 구단이 1대1 선수 교환안을 보냈습니다. 정확한 내부 가치는 숨기고 스카우트 등급으로 비교합니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

export function submitTradeProposal(
  state: GameState,
  targetTeamId: TeamId,
  offeredPlayerId: PlayerId,
  requestedPlayerId: PlayerId,
): GameState {
  assertTradeWindow(state);
  if (targetTeamId === state.selectedTeamId) throw new Error('상대 구단을 선택해야 합니다.');
  assertTradablePlayer(state, offeredPlayerId, state.selectedTeamId);
  assertTradablePlayer(state, requestedPlayerId, targetTeamId);
  const random = SeededPrng.restore(state.rngState);
  const offeredValue = tradeValue(state, offeredPlayerId);
  const requestedValue = tradeValue(state, requestedPlayerId);
  const relationshipBonus = state.teams.find((team) => team.id === targetTeamId)?.fanTrust ?? 50;
  const score = Math.round(
    48 +
      ((offeredValue - requestedValue) / Math.max(1, requestedValue)) * 100 +
      (relationshipBonus - 50) * 0.05 +
      random.nextInt(-10, 11),
  );
  const accepted = score >= 50;
  const proposal: TradeProposal = {
    ...createProposal({
      state,
      proposerTeamId: state.selectedTeamId,
      responderTeamId: targetTeamId,
      offeredPlayerId,
      requestedPlayerId,
      direction: 'OUTGOING',
    }),
    status: accepted ? 'ACCEPTED' : 'REJECTED',
    aiDecisionScore: clamp(score),
    decidedDate: state.currentDate,
  };
  const withDecision: GameState = {
    ...state,
    rngState: random.state,
    tradeProposals: [...(state.tradeProposals ?? []), proposal],
    reports: [
      {
        id: `trade-outgoing:${proposal.id}`,
        category: 'ROSTER',
        severity: accepted ? 'ACTION' : 'INFO',
        title: accepted ? '상대 구단이 트레이드 수락' : '상대 구단이 트레이드 거절',
        body: accepted
          ? '양 구단이 선수 교환에 합의했습니다. 영입 선수는 2군에 합류하고 1군 등록은 별도로 결정합니다.'
          : '상대 구단의 게임 생성 가치평가에서 요구 자산과 맞지 않았습니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
  return accepted ? applyAcceptedTrade(withDecision, proposal) : withDecision;
}

export function acceptTradeProposal(state: GameState, proposalId: string): GameState {
  assertTradeWindow(state);
  const proposal = requireOpenIncomingProposal(state, proposalId);
  const accepted: TradeProposal = {
    ...proposal,
    status: 'ACCEPTED',
    decidedDate: state.currentDate,
  };
  const next: GameState = {
    ...state,
    tradeProposals: state.tradeProposals?.map((entry) =>
      entry.id === proposalId ? accepted : entry,
    ),
    reports: [
      {
        id: `trade-accepted:${proposal.id}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: '트레이드 합의 완료',
        body: '선수 소속과 계약을 교환했습니다. 새 선수는 2군에서 시작하며 감독 콜업 절차를 거칩니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
  return applyAcceptedTrade(next, accepted);
}

export function rejectTradeProposal(state: GameState, proposalId: string): GameState {
  const proposal = requireOpenIncomingProposal(state, proposalId);
  return {
    ...state,
    tradeProposals: state.tradeProposals?.map((entry) =>
      entry.id === proposalId
        ? { ...entry, status: 'REJECTED' as const, decidedDate: state.currentDate }
        : entry,
    ),
    reports: [
      {
        id: `trade-rejected:${proposal.id}`,
        category: 'ROSTER',
        severity: 'INFO',
        title: '트레이드 제안 거절',
        body: '선수단 구성을 유지하고 다른 시장 기회를 살피기로 했습니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

function applyAcceptedTrade(state: GameState, proposal: TradeProposal): GameState {
  const moves = new Map<PlayerId, TeamId>();
  for (const playerId of proposal.offeredPlayerIds) moves.set(playerId, proposal.responderTeamId);
  for (const playerId of proposal.requestedPlayerIds) moves.set(playerId, proposal.proposerTeamId);
  const acquiredPlayerIds =
    proposal.responderTeamId === state.selectedTeamId
      ? proposal.offeredPlayerIds
      : proposal.requestedPlayerIds;
  const sentPlayerIds =
    proposal.proposerTeamId === state.selectedTeamId
      ? proposal.offeredPlayerIds
      : proposal.requestedPlayerIds;
  const random = SeededPrng.restore(state.rngState);
  const acquiredReports = acquiredPlayerIds.flatMap((playerId) => {
    const rating = state.truePlayerRatings?.find((entry) => entry.playerId === playerId);
    if (!rating) return [];
    return [
      generateScoutingReport(
        { ...rating, teamId: state.selectedTeamId },
        {
          organizationId: state.selectedTeamId,
          observedAt: state.currentDate,
          observationLevel: 'DESK_RESEARCH',
          evaluatorAbility: 58,
          familiarity: 45,
          observationCount: 4,
        },
        random,
      ),
    ];
  });
  return {
    ...state,
    rngState: random.state,
    organizationAssignments: state.organizationAssignments?.map((assignment) => {
      const teamId = moves.get(assignment.playerId);
      return teamId
        ? {
            ...assignment,
            teamId,
            level: 'FUTURES' as const,
            effectiveDate: state.currentDate,
            sourceStatus: 'GAME_GENERATED' as const,
            gameGenerated: true,
          }
        : assignment;
    }),
    playerHealth: state.playerHealth?.map((health) => {
      const teamId = moves.get(health.playerId);
      return teamId ? { ...health, teamId } : health;
    }),
    truePlayerRatings: state.truePlayerRatings?.map((rating) => {
      const teamId = moves.get(rating.playerId);
      return teamId ? { ...rating, teamId } : rating;
    }),
    playerContracts: state.playerContracts?.map((contract) => {
      const teamId = moves.get(contract.playerId);
      return teamId && contract.status === 'ACTIVE' ? { ...contract, teamId } : contract;
    }),
    generatedPlayers: state.generatedPlayers?.map((player) => {
      const teamId = moves.get(player.playerId);
      return teamId ? { ...player, teamId } : player;
    }),
    scoutingReports: [
      ...(state.scoutingReports ?? []).filter((report) => !sentPlayerIds.includes(report.playerId)),
      ...acquiredReports,
    ],
  };
}

function createProposal(input: {
  readonly state: GameState;
  readonly proposerTeamId: TeamId;
  readonly responderTeamId: TeamId;
  readonly offeredPlayerId: PlayerId;
  readonly requestedPlayerId: PlayerId;
  readonly direction: TradeProposal['direction'];
}): TradeProposal {
  return {
    id: `trade:${input.state.season}:${input.state.week}:${input.direction}:${input.offeredPlayerId}:${input.requestedPlayerId}`,
    season: input.state.season,
    week: input.state.week,
    proposerTeamId: input.proposerTeamId,
    responderTeamId: input.responderTeamId,
    offeredPlayerIds: [input.offeredPlayerId],
    requestedPlayerIds: [input.requestedPlayerId],
    offeredGrade: gradeForValue(tradeValue(input.state, input.offeredPlayerId)),
    requestedGrade: gradeForValue(tradeValue(input.state, input.requestedPlayerId)),
    direction: input.direction,
    status: 'OPEN',
    createdDate: input.state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

function tradablePlayers(state: GameState, teamId: TeamId): PlayerId[] {
  const activeDomesticIds = new Set(
    (state.playerContracts ?? [])
      .filter(
        (contract) =>
          contract.teamId === teamId &&
          contract.status === 'ACTIVE' &&
          contract.kind === 'DOMESTIC',
      )
      .map((contract) => contract.playerId),
  );
  return (state.organizationAssignments ?? [])
    .filter(
      (assignment) =>
        assignment.teamId === teamId &&
        activeDomesticIds.has(assignment.playerId) &&
        !['OVERSEAS', 'MILITARY', 'REHAB'].includes(assignment.level),
    )
    .map((assignment) => assignment.playerId);
}

function assertTradablePlayer(state: GameState, playerId: PlayerId, teamId: TeamId): void {
  if (!tradablePlayers(state, teamId).includes(playerId)) {
    throw new Error('현재 트레이드할 수 있는 국내 선수가 아닙니다.');
  }
}

function tradeValue(state: GameState, playerId: PlayerId): number {
  const rating = requireRating(state, playerId);
  const contract = state.playerContracts?.find(
    (entry) => entry.playerId === playerId && entry.status === 'ACTIVE',
  );
  const health = state.playerHealth?.find((entry) => entry.playerId === playerId);
  const salaryCost = (contract?.annualSalaryMillionsKrw ?? 50) / 120;
  const injuryPenalty = health && health.availability !== 'AVAILABLE' ? 10 : 0;
  return rating.overall * 0.75 + rating.potential * 0.35 - salaryCost - injuryPenalty;
}

function gradeForValue(value: number): TradeValueGrade {
  if (value >= 75) return 'A';
  if (value >= 62) return 'B';
  if (value >= 49) return 'C';
  return 'D';
}

function requireRating(state: GameState, playerId: PlayerId): PlayerTrueRating {
  const rating = state.truePlayerRatings?.find((entry) => entry.playerId === playerId);
  if (!rating) throw new Error('트레이드 가치 평가를 찾을 수 없습니다.');
  return rating;
}

function requireOpenIncomingProposal(state: GameState, proposalId: string): TradeProposal {
  const proposal = state.tradeProposals?.find((entry) => entry.id === proposalId);
  if (
    !proposal ||
    proposal.direction !== 'INCOMING' ||
    proposal.responderTeamId !== state.selectedTeamId ||
    proposal.status !== 'OPEN'
  ) {
    throw new Error('결정할 수 있는 트레이드 제안이 아닙니다.');
  }
  return proposal;
}

function assertTradeWindow(state: GameState): void {
  if (!isTradeWindowOpen(state)) {
    throw new Error(`트레이드는 ${tradeDeadlineDate(state)}까지 정규시즌 중에만 가능합니다.`);
  }
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, value));
}
