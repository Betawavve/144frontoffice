import type {
  GameGeneratedReport,
  GameState,
  SeasonNarrativeCheckpoint,
  SeasonNarrativeChoice,
  SeasonNarrativeDecision,
  SeasonNarrativeType,
} from '@fo144/domain';

export function nextSeasonNarrativeCheckpoint(
  state: GameState,
): SeasonNarrativeCheckpoint | undefined {
  const decisions = state.seasonNarratives ?? [];
  if (state.seasonPhase === 'OFFSEASON') {
    const completedCurrentSeason = state.career?.history.some(
      (record) => record.season === state.season,
    );
    if (completedCurrentSeason && !hasDecision(decisions, 'PRESS_POSTSEASON', state.season)) {
      return { type: 'PRESS_POSTSEASON', season: state.season };
    }
    if (state.offseason?.stage !== 'READY' || state.career?.employmentStatus !== 'EMPLOYED') {
      return undefined;
    }
    const targetSeason = state.offseason.nextSeason;
    if (!hasDecision(decisions, 'OWNER_PRESEASON', targetSeason)) {
      return { type: 'OWNER_PRESEASON', season: targetSeason };
    }
    if (!hasDecision(decisions, 'PRESS_PRESEASON', targetSeason)) {
      return { type: 'PRESS_PRESEASON', season: targetSeason };
    }
    return undefined;
  }
  if (
    state.seasonPhase === 'REGULAR_SEASON' &&
    state.week >= 15 &&
    !hasDecision(decisions, 'PRESS_MIDSEASON', state.season)
  ) {
    return { type: 'PRESS_MIDSEASON', season: state.season };
  }
  return undefined;
}

export function resolveSeasonNarrative(
  state: GameState,
  type: SeasonNarrativeType,
  choice: SeasonNarrativeChoice,
): GameState {
  const checkpoint = nextSeasonNarrativeCheckpoint(state);
  if (!checkpoint || checkpoint.type !== type) {
    throw new Error('현재 진행할 구단주 면담 또는 기자회견이 아닙니다.');
  }
  assertChoice(type, choice);
  const applied =
    type === 'OWNER_PRESEASON'
      ? applyOwnerMeeting(state, checkpoint.season, choice)
      : applyPressConference(state, type, choice);
  const effectSummary = narrativeEffectSummary(type, choice);
  const decision: SeasonNarrativeDecision = {
    id: `season-narrative:${checkpoint.season}:${type}`,
    type,
    season: checkpoint.season,
    choice,
    resolvedDate: state.currentDate,
    effectSummary,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  return {
    ...applied,
    seasonNarratives: [...(state.seasonNarratives ?? []), decision],
    reports: [
      {
        id: `season-narrative-report:${checkpoint.season}:${type}`,
        category: type === 'OWNER_PRESEASON' ? 'ROSTER' : 'RESULT',
        severity: 'ACTION',
        title: narrativeTitle(type),
        body: effectSummary,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...applied.reports,
    ].slice(0, 6),
    updatedAt: `${state.currentDate}T00:00:00.000Z`,
  };
}

export function assertPreseasonNarrativesComplete(state: GameState, targetSeason: number): void {
  const decisions = state.seasonNarratives ?? [];
  if (!hasDecision(decisions, 'OWNER_PRESEASON', targetSeason)) {
    throw new Error('개막 전에 구단주 면담에서 시즌 목표와 재정 배분을 확정해야 합니다.');
  }
  if (!hasDecision(decisions, 'PRESS_PRESEASON', targetSeason)) {
    throw new Error('개막 전 기자회견을 먼저 진행해야 합니다.');
  }
}

export function assertMidseasonPressConferenceComplete(state: GameState): void {
  const checkpoint = nextSeasonNarrativeCheckpoint(state);
  if (checkpoint?.type === 'PRESS_MIDSEASON') {
    throw new Error('시즌 중반 기자회견을 진행한 뒤 다음 주로 이동할 수 있습니다.');
  }
}

function applyOwnerMeeting(
  state: GameState,
  targetSeason: number,
  choice: SeasonNarrativeChoice,
): GameState {
  if (!['REBUILD', 'CONTEND', 'CHAMPIONSHIP'].includes(choice)) return state;
  const goal = choice as 'REBUILD' | 'CONTEND' | 'CHAMPIONSHIP';
  const allocation = {
    REBUILD: { payroll: 9_500, development: 5_500, operations: 3_000, deficit: 3_500 },
    CONTEND: { payroll: 12_000, development: 3_500, operations: 2_500, deficit: 4_500 },
    CHAMPIONSHIP: { payroll: 15_000, development: 2_500, operations: 2_000, deficit: 6_000 },
  }[goal];
  return {
    ...state,
    career: state.career
      ? {
          ...state.career,
          currentContract: state.career.currentContract
            ? { ...state.career.currentContract, expectation: goal }
            : undefined,
        }
      : undefined,
    clubFinances: state.clubFinances?.map((finance) =>
      finance.teamId === state.selectedTeamId
        ? {
            ...finance,
            season: targetSeason,
            ownerGoal: goal,
            payrollBudgetMillionsKrw: allocation.payroll,
            developmentBudgetMillionsKrw: allocation.development,
            operationsBudgetMillionsKrw: allocation.operations,
            allowedDeficitMillionsKrw: allocation.deficit,
          }
        : finance,
    ),
    teams: state.teams.map((team) =>
      team.id === state.selectedTeamId
        ? {
            ...team,
            developmentFocus: clamp(
              team.developmentFocus + (goal === 'REBUILD' ? 4 : goal === 'CONTEND' ? 1 : -1),
            ),
          }
        : team,
    ),
  };
}

function applyPressConference(
  state: GameState,
  type: SeasonNarrativeType,
  choice: SeasonNarrativeChoice,
): GameState {
  const effect = pressEffect(type, choice);
  return {
    ...state,
    teams: state.teams.map((team) =>
      team.id === state.selectedTeamId
        ? {
            ...team,
            fanTrust: clamp(team.fanTrust + effect.fan),
            managerTrust: clamp(team.managerTrust + effect.manager),
          }
        : team,
    ),
    career: state.career
      ? {
          ...state.career,
          ownerConfidence: clamp(state.career.ownerConfidence + effect.owner),
          reputation: clamp(state.career.reputation + effect.reputation),
        }
      : undefined,
  };
}

function pressEffect(type: SeasonNarrativeType, choice: SeasonNarrativeChoice) {
  if (choice === 'PROMISE_RESULTS') return { fan: 2, manager: -1, owner: 2, reputation: 1 };
  if (choice === 'PROTECT_TEAM') return { fan: -1, manager: 3, owner: -1, reputation: 0 };
  if (choice === 'TAKE_RESPONSIBILITY') {
    return { fan: 1, manager: 1, owner: type === 'PRESS_POSTSEASON' ? 3 : 1, reputation: 1 };
  }
  return { fan: 0, manager: 1, owner: 1, reputation: 0 };
}

function assertChoice(type: SeasonNarrativeType, choice: SeasonNarrativeChoice): void {
  const allowed: readonly SeasonNarrativeChoice[] =
    type === 'OWNER_PRESEASON'
      ? ['REBUILD', 'CONTEND', 'CHAMPIONSHIP']
      : type === 'PRESS_POSTSEASON'
        ? ['TAKE_RESPONSIBILITY', 'STAY_BALANCED', 'PROTECT_TEAM']
        : ['PROMISE_RESULTS', 'STAY_BALANCED', 'PROTECT_TEAM'];
  if (!allowed.includes(choice)) throw new Error('이 면담에서 선택할 수 없는 답변입니다.');
}

function narrativeTitle(type: SeasonNarrativeType): string {
  return {
    OWNER_PRESEASON: '구단주 면담 완료',
    PRESS_PRESEASON: '개막 전 기자회견 완료',
    PRESS_MIDSEASON: '시즌 중반 기자회견 완료',
    PRESS_POSTSEASON: '시즌 종료 기자회견 완료',
  }[type];
}

function narrativeEffectSummary(type: SeasonNarrativeType, choice: SeasonNarrativeChoice): string {
  if (type === 'OWNER_PRESEASON') {
    return {
      REBUILD: '육성 우선 목표를 합의했습니다. 선수 보수 95억·육성 55억·운영 30억으로 배분합니다.',
      CONTEND: '가을야구 목표를 합의했습니다. 선수 보수 120억·육성 35억·운영 25억으로 배분합니다.',
      CHAMPIONSHIP:
        '우승 도전 목표를 합의했습니다. 선수 보수 150억·육성 25억·운영 20억으로 배분하며 미달성 부담이 커집니다.',
    }[choice as 'REBUILD' | 'CONTEND' | 'CHAMPIONSHIP'];
  }
  return {
    PROMISE_RESULTS: '성과를 약속해 팬과 구단주의 기대가 올랐지만 감독은 약간의 압박을 느낍니다.',
    STAY_BALANCED: '과장 없이 현재 계획을 설명해 구단주와 감독의 신뢰가 소폭 올랐습니다.',
    PROTECT_TEAM: '선수단과 감독을 보호해 내부 신뢰가 올랐지만 외부 기대는 낮아졌습니다.',
    TAKE_RESPONSIBILITY: '시즌 결과의 책임을 단장이 받아들여 구단주와 팬의 신뢰를 회복했습니다.',
  }[choice as 'PROMISE_RESULTS' | 'STAY_BALANCED' | 'PROTECT_TEAM' | 'TAKE_RESPONSIBILITY'];
}

function hasDecision(
  decisions: readonly SeasonNarrativeDecision[],
  type: SeasonNarrativeType,
  season: number,
): boolean {
  return decisions.some((decision) => decision.type === type && decision.season === season);
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, value));
}
