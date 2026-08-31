import { evaluateManagerDirective } from '@fo144/ai';
import type {
  GameGeneratedReport,
  GameState,
  ManagerDirective,
  ManagerDirectiveType,
  ManagerRelationshipState,
  PlayerId,
  PlayerUsageIntent,
} from '@fo144/domain';
import { SeededPrng } from './prng';

export function requestCallUp(state: GameState, playerId: PlayerId): GameState {
  const assignment = requirePlayerAssignment(state, playerId);
  if (assignment.level !== 'FUTURES') {
    throw new Error('2군 소속 선수만 콜업 의견을 낼 수 있습니다.');
  }
  const activeLimit = state.seasonRules?.roster.activeRosterLimit ?? 29;
  const activeCount = (state.organizationAssignments ?? []).filter(
    (entry) => entry.teamId === state.selectedTeamId && entry.level === 'KBO_ACTIVE',
  ).length;
  if (activeCount >= activeLimit) {
    throw new Error(
      `1군 등록 한도 ${activeLimit}명이 모두 찼습니다. 먼저 2군으로 내릴 선수를 정하세요.`,
    );
  }
  return requestDirective(state, {
    type: 'CALL_UP',
    playerId,
  });
}

export function requestBattingOrderOpinion(
  state: GameState,
  playerId: PlayerId,
  requestedLineupSlot: number,
): GameState {
  if (
    !Number.isInteger(requestedLineupSlot) ||
    requestedLineupSlot < 1 ||
    requestedLineupSlot > 9
  ) {
    throw new Error('희망 타순은 1번부터 9번 사이여야 합니다.');
  }
  const rating = requirePlayerRating(state, playerId);
  if (rating.position === 'PITCHER') throw new Error('타순 의견은 야수에게만 낼 수 있습니다.');
  const assignment = requirePlayerAssignment(state, playerId);
  if (!['REGISTERED', 'KBO_ACTIVE'].includes(assignment.level)) {
    throw new Error('1군 운영 대상 야수만 타순 의견을 낼 수 있습니다.');
  }
  return requestDirective(state, {
    type: 'BATTING_ORDER',
    playerId,
    requestedLineupSlot,
  });
}

export function requestPlayerUsageOpinion(
  state: GameState,
  playerId: PlayerId,
  requestedUsage: PlayerUsageIntent,
): GameState {
  const assignment = requirePlayerAssignment(state, playerId);
  if (!['REGISTERED', 'KBO_ACTIVE'].includes(assignment.level)) {
    throw new Error('1군 운영 대상 선수에게만 기용 의견을 낼 수 있습니다.');
  }
  return requestDirective(state, {
    type: 'PLAYER_USAGE',
    playerId,
    requestedUsage,
  });
}

export function forceManagerDirective(state: GameState, directiveId: string): GameState {
  const directive = state.managerDirectives?.find((entry) => entry.id === directiveId);
  if (!directive || directive.teamId !== state.selectedTeamId) {
    throw new Error('강행할 수 있는 이번 주 감독 협의안이 아닙니다.');
  }
  if (directive.status !== 'REJECTED') {
    throw new Error('감독이 거절한 의견만 단장 권한으로 강행할 수 있습니다.');
  }
  if (directive.season !== state.season || directive.week !== state.week) {
    throw new Error('지난주 의견은 지금 강행할 수 없습니다.');
  }
  const penalty = directive.type === 'BATTING_ORDER' ? 10 : directive.type === 'CALL_UP' ? 8 : 9;
  const forcedDirective: ManagerDirective = {
    ...directive,
    status: 'FORCED',
    forced: true,
    relationshipDelta: -penalty,
  };
  const next = applyAcceptedCallUp(
    {
      ...state,
      managerDirectives: state.managerDirectives?.map((entry) =>
        entry.id === directiveId ? forcedDirective : entry,
      ),
      teams: state.teams.map((team) =>
        team.id === state.selectedTeamId
          ? { ...team, managerTrust: clamp(team.managerTrust - penalty, 0, 100) }
          : team,
      ),
      managerRelationships: updateRelationship(state, state.selectedTeamId, 'FORCED', penalty),
      reports: [
        {
          id: `manager-force:${directive.id}`,
          category: 'ROSTER',
          severity: 'ACTION',
          title: '단장 권한으로 감독 의견을 뒤집음',
          body: `이번 주 지시는 적용되지만 감독 신뢰가 ${penalty} 하락하고 갈등이 누적됩니다.`,
          gameGenerated: true,
        } satisfies GameGeneratedReport,
        ...state.reports,
      ].slice(0, 6),
    },
    forcedDirective,
  );
  return { ...next, updatedAt: `${state.currentDate}T00:00:00.000Z` };
}

function requestDirective(
  state: GameState,
  input: {
    readonly type: ManagerDirectiveType;
    readonly playerId: PlayerId;
    readonly requestedLineupSlot?: number;
    readonly requestedUsage?: PlayerUsageIntent;
  },
): GameState {
  if (state.seasonPhase === 'OFFSEASON') {
    throw new Error('감독 기용 협의는 시즌 경기 진행 중에만 할 수 있습니다.');
  }
  if (
    state.managerDirectives?.some(
      (directive) =>
        directive.teamId === state.selectedTeamId &&
        directive.season === state.season &&
        directive.week === state.week &&
        directive.type === input.type,
    )
  ) {
    throw new Error('같은 종류의 감독 의견은 한 주에 한 번만 낼 수 있습니다.');
  }
  const player = requirePlayerRating(state, input.playerId);
  if (player.teamId !== state.selectedTeamId) throw new Error('우리 구단 선수가 아닙니다.');
  const assignment = requirePlayerAssignment(state, input.playerId);
  const health = state.playerHealth?.find((entry) => entry.playerId === input.playerId);
  const team = state.teams.find((entry) => entry.id === state.selectedTeamId);
  if (!team) throw new Error('선택 구단을 찾을 수 없습니다.');
  const random = SeededPrng.restore(state.rngState);
  const result = evaluateManagerDirective({
    type: input.type,
    requestedLineupSlot: input.requestedLineupSlot,
    requestedUsage: input.requestedUsage,
    player,
    teamRatings: (state.truePlayerRatings ?? []).filter(
      (rating) => rating.teamId === state.selectedTeamId,
    ),
    playerLevel: assignment.level,
    health,
    managerTrust: team.managerTrust,
    gmAuthorityModifier: calculateGmAuthorityModifier(state),
    random,
  });
  const directive: ManagerDirective = {
    id: `manager-directive:${state.season}:${state.week}:${input.type}:${input.playerId}`,
    teamId: state.selectedTeamId,
    season: state.season,
    week: state.week,
    type: input.type,
    playerId: input.playerId,
    requestedLineupSlot: input.requestedLineupSlot,
    requestedUsage: input.requestedUsage,
    status: result.accepted ? 'ACCEPTED' : 'REJECTED',
    decisionScore: result.score,
    managerResponse: result.response,
    forced: false,
    relationshipDelta: 0,
    createdDate: state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  const next = applyAcceptedCallUp(
    {
      ...state,
      rngState: random.state,
      managerDirectives: [...(state.managerDirectives ?? []), directive],
      managerRelationships: updateRelationship(
        state,
        state.selectedTeamId,
        result.accepted ? 'ACCEPTED' : 'REJECTED',
        0,
      ),
      reports: [
        {
          id: `manager-response:${directive.id}`,
          category: 'ROSTER',
          severity: result.accepted ? 'INFO' : 'ACTION',
          title: result.accepted ? '감독이 단장 의견 수용' : '감독이 단장 의견 거절',
          body: result.response,
          gameGenerated: true,
        } satisfies GameGeneratedReport,
        ...state.reports,
      ].slice(0, 6),
      updatedAt: `${state.currentDate}T00:00:00.000Z`,
    },
    directive,
  );
  return next;
}

function calculateGmAuthorityModifier(state: GameState): number {
  const relationship = state.managerRelationships?.find(
    (entry) => entry.teamId === state.selectedTeamId,
  );
  const completedSeasons = state.career?.history.length ?? 0;
  const rookiePenalty = completedSeasons === 0 ? -8 : 0;
  const reputationBonus = ((state.career?.reputation ?? 50) - 50) * 0.12;
  const trackRecordBonus = Math.min(
    6,
    completedSeasons * 2 + (relationship?.acceptedDirectiveCount ?? 0) * 0.35,
  );
  const conflictPenalty = (relationship?.conflictLevel ?? 0) * 0.08;
  return Math.round(
    clamp(rookiePenalty + reputationBonus + trackRecordBonus - conflictPenalty, -12, 10),
  );
}

function applyAcceptedCallUp(state: GameState, directive: ManagerDirective): GameState {
  if (directive.type !== 'CALL_UP' || directive.status === 'REJECTED') return state;
  return {
    ...state,
    organizationAssignments: state.organizationAssignments?.map((assignment) =>
      assignment.playerId === directive.playerId
        ? {
            ...assignment,
            level: 'KBO_ACTIVE' as const,
            effectiveDate: state.currentDate,
            sourceStatus: 'GAME_GENERATED' as const,
            gameGenerated: true,
          }
        : assignment,
    ),
  };
}

function updateRelationship(
  state: GameState,
  teamId: GameState['selectedTeamId'],
  outcome: 'ACCEPTED' | 'REJECTED' | 'FORCED',
  penalty: number,
): ManagerRelationshipState[] {
  const relationships = state.managerRelationships ?? [];
  const current = relationships.find((entry) => entry.teamId === teamId) ?? {
    teamId,
    conflictLevel: 0,
    acceptedDirectiveCount: 0,
    rejectedDirectiveCount: 0,
    forcedDirectiveCount: 0,
    sourceStatus: 'GAME_GENERATED' as const,
    gameGenerated: true as const,
  };
  const updated: ManagerRelationshipState = {
    ...current,
    conflictLevel:
      outcome === 'FORCED'
        ? clamp(current.conflictLevel + penalty + 3, 0, 100)
        : current.conflictLevel,
    acceptedDirectiveCount: current.acceptedDirectiveCount + (outcome === 'ACCEPTED' ? 1 : 0),
    rejectedDirectiveCount: current.rejectedDirectiveCount + (outcome === 'REJECTED' ? 1 : 0),
    forcedDirectiveCount: current.forcedDirectiveCount + (outcome === 'FORCED' ? 1 : 0),
    lastIncidentWeek: outcome === 'FORCED' ? state.week : current.lastIncidentWeek,
  };
  return [...relationships.filter((entry) => entry.teamId !== teamId), updated];
}

function requirePlayerRating(state: GameState, playerId: PlayerId) {
  const rating = state.truePlayerRatings?.find((entry) => entry.playerId === playerId);
  if (!rating) throw new Error('선수 능력 평가를 찾을 수 없습니다.');
  return rating;
}

function requirePlayerAssignment(state: GameState, playerId: PlayerId) {
  const assignment = state.organizationAssignments?.find((entry) => entry.playerId === playerId);
  if (!assignment) throw new Error('선수단 분류를 찾을 수 없습니다.');
  const health = state.playerHealth?.find((entry) => entry.playerId === playerId);
  if (health && !['AVAILABLE', 'DAY_TO_DAY'].includes(health.availability)) {
    throw new Error('부상 또는 재활 중인 선수에게 기용 지시를 낼 수 없습니다.');
  }
  return assignment;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
