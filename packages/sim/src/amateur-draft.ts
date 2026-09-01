import { createPlayerContractProfile, expectedRole } from '@fo144/contracts';
import type {
  AmateurDraftState,
  AmateurOrigin,
  AmateurProspect,
  GameGeneratedReport,
  GameState,
  GeneratedPlayerIdentity,
  OrganizationAssignment,
  PlayerContract,
  PlayerContractProfile,
  PlayerHealthState,
  PlayerId,
  PlayerPosition,
  PlayerSimulationSeed,
  PlayerTrueRating,
  RandomSource,
  TeamId,
} from '@fo144/domain';
import { generatePlayerTrueRating } from '@fo144/ratings';
import { generateScoutingReport } from '@fo144/scouting';
import { SeededPrng } from './prng';

const FAMILY_NAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임'] as const;
const GIVEN_NAMES = [
  '도윤',
  '서준',
  '지호',
  '현우',
  '민재',
  '우진',
  '준혁',
  '태윤',
  '시우',
  '건우',
] as const;
const ORIGIN_LABELS: Readonly<Record<AmateurOrigin, readonly string[]>> = {
  HIGH_SCHOOL: ['가상 서울고교', '가상 영남고교', '가상 호남고교', '가상 충청고교'],
  COLLEGE: ['가상 수도권대', '가상 남부대', '가상 중부대'],
  INDEPENDENT: ['가상 독립야구단 A', '가상 독립야구단 B'],
  OVERSEAS_RETURN: ['해외 아마추어 복귀'],
};
const TOTAL_ROUNDS = 11;
const DIRECT_ROUNDS = 2;

export function createAmateurDraftState(state: GameState, random: RandomSource): AmateurDraftState {
  const order = [...state.teams]
    .sort(
      (left, right) =>
        winningPercentage(left.wins, left.games) - winningPercentage(right.wins, right.games) ||
        left.wins - right.wins ||
        left.id.localeCompare(right.id),
    )
    .map((team) => team.id);
  const poolSize = Math.max(140, order.length * TOTAL_ROUNDS + 20);
  const generated = Array.from({ length: poolSize }, (_, index) =>
    generateProspect(state, index, random),
  );
  const ranking = [...generated].sort(
    (left, right) =>
      right.hiddenPotentialOverall - left.hiddenPotentialOverall ||
      right.hiddenRating.overall - left.hiddenRating.overall ||
      left.playerId.localeCompare(right.playerId),
  );
  const rankByPlayer = new Map(ranking.map((prospect, index) => [prospect.playerId, index + 1]));
  const draft: AmateurDraftState = {
    season: state.season,
    order,
    prospects: generated.map((prospect) => ({
      ...prospect,
      projectedRound: Math.min(
        TOTAL_ROUNDS,
        Math.max(1, Math.ceil((rankByPlayer.get(prospect.playerId) ?? poolSize) / order.length)),
      ),
    })),
    selections: [],
    nextOverallPick: 1,
    status: 'IN_PROGRESS',
    directRounds: DIRECT_ROUNDS,
    totalRounds: TOTAL_ROUNDS,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  return draft;
}

export function selectAmateurProspect(state: GameState, playerId: PlayerId): GameState {
  if (state.seasonPhase !== 'OFFSEASON' || state.offseason?.stage !== 'AMATEUR_DRAFT') {
    throw new Error('신인드래프트 단계에서만 지명할 수 있습니다.');
  }
  const draft = cloneDraft(state.offseason.amateurDraft);
  if (draft.status !== 'IN_PROGRESS') throw new Error('이번 시즌 신인드래프트가 종료됐습니다.');
  const teamId = teamForPick(draft, draft.nextOverallPick);
  const round = roundForPick(draft, draft.nextOverallPick);
  if (teamId !== state.selectedTeamId || round > draft.directRounds) {
    throw new Error('현재 우리 구단의 직접 지명 순서가 아닙니다.');
  }
  const prospect = draft.prospects.find(
    (entry) => entry.playerId === playerId && !entry.draftedByTeamId,
  );
  if (!prospect) throw new Error('현재 지명 가능한 신인 후보가 아닙니다.');
  makeSelection(draft, prospect, state.selectedTeamId, false);
  const next: GameState = {
    ...state,
    offseason: { ...state.offseason, amateurDraft: draft },
    reports: [
      {
        id: `draft-selection:${state.season}:${draft.selections.length}:${playerId}`,
        category: 'DEVELOPMENT',
        severity: 'ACTION',
        title: `${round}라운드 신인 지명 완료`,
        body: `${prospect.displayName} 선수를 지명했습니다. 후보와 보고서는 실제 인물이 아닌 게임 생성 데이터입니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
  return next;
}

export function advanceAmateurDraftPick(state: GameState): GameState {
  if (state.seasonPhase !== 'OFFSEASON' || state.offseason?.stage !== 'AMATEUR_DRAFT') {
    throw new Error('신인드래프트 단계에서만 CPU 지명을 진행할 수 있습니다.');
  }
  const draft = cloneDraft(state.offseason.amateurDraft);
  if (draft.status !== 'IN_PROGRESS') throw new Error('이번 시즌 신인드래프트가 종료됐습니다.');
  const teamId = teamForPick(draft, draft.nextOverallPick);
  const round = roundForPick(draft, draft.nextOverallPick);
  if (round > draft.directRounds) throw new Error('3라운드부터는 일괄 자동 지명을 사용하세요.');
  if (teamId === state.selectedTeamId) throw new Error('현재 우리 구단의 직접 지명 순서입니다.');
  const prospect = bestAvailableProspect(draft, teamId);
  if (!prospect) throw new Error('지명 가능한 신인 후보가 없습니다.');
  makeSelection(draft, prospect, teamId, true);
  const teamName = state.teams.find((team) => team.id === teamId)?.shortName ?? teamId;
  const next: GameState = {
    ...state,
    offseason: { ...state.offseason, amateurDraft: draft },
    reports: [
      {
        id: `draft-cpu-pick:${state.season}:${draft.selections.length}:${prospect.playerId}`,
        category: 'DEVELOPMENT',
        severity: 'INFO',
        title: `${teamName} ${round}라운드 지명`,
        body: `${draft.selections.at(-1)?.overallPick}순위로 ${prospect.displayName} 선수를 지명했습니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
  return next;
}

export function autoCompleteAmateurDraft(state: GameState): GameState {
  if (state.seasonPhase !== 'OFFSEASON' || state.offseason?.stage !== 'AMATEUR_DRAFT') {
    throw new Error('신인드래프트 단계에서만 자동 지명을 진행할 수 있습니다.');
  }
  const draft = cloneDraft(state.offseason.amateurDraft);
  if (draft.status !== 'IN_PROGRESS') return state;
  if (roundForPick(draft, draft.nextOverallPick) <= draft.directRounds) {
    throw new Error('1·2라운드 순차 지명을 먼저 마쳐야 합니다.');
  }
  while (draft.nextOverallPick <= draft.order.length * draft.totalRounds) {
    const teamId = teamForPick(draft, draft.nextOverallPick);
    const prospect = bestAvailableProspect(draft, teamId);
    if (!prospect) break;
    makeSelection(draft, prospect, teamId, true);
  }
  if (draft.nextOverallPick > draft.order.length * draft.totalRounds) {
    draft.status = 'COMPLETE';
  }
  const next: GameState = {
    ...state,
    offseason: { ...state.offseason, amateurDraft: draft },
  };
  return draft.status === 'COMPLETE' ? finalizeDraft(next) : next;
}

function makeSelection(
  draft: AmateurDraftState,
  prospect: AmateurProspect,
  teamId: TeamId,
  automated: boolean,
): void {
  const overallPick = draft.nextOverallPick;
  const round = roundForPick(draft, overallPick);
  prospect.draftedByTeamId = teamId;
  prospect.draftRound = round;
  prospect.draftOverallPick = overallPick;
  draft.selections.push({
    overallPick,
    round,
    teamId,
    playerId: prospect.playerId,
    automated,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  });
  draft.nextOverallPick += 1;
}

function bestAvailableProspect(
  draft: AmateurDraftState,
  teamId: TeamId,
): AmateurProspect | undefined {
  const selectedPositions = draft.selections
    .filter((selection) => selection.teamId === teamId)
    .map(
      (selection) =>
        draft.prospects.find((prospect) => prospect.playerId === selection.playerId)?.position,
    );
  return draft.prospects
    .filter((prospect) => !prospect.draftedByTeamId)
    .sort((left, right) => {
      const leftNeed = positionNeedBonus(left.position, selectedPositions);
      const rightNeed = positionNeedBonus(right.position, selectedPositions);
      return (
        draftScore(right) + rightNeed - (draftScore(left) + leftNeed) ||
        left.playerId.localeCompare(right.playerId)
      );
    })[0];
}

function finalizeDraft(state: GameState): GameState {
  const draft = state.offseason?.amateurDraft;
  if (!draft || draft.status !== 'COMPLETE') return state;
  const random = SeededPrng.restore(state.rngState);
  const selectedReports = [];
  const generatedPlayers: GeneratedPlayerIdentity[] = [];
  const ratings: PlayerTrueRating[] = [];
  const profiles: PlayerContractProfile[] = [];
  const contracts: PlayerContract[] = [];
  const assignments: OrganizationAssignment[] = [];
  const health: PlayerHealthState[] = [];
  for (const selection of draft.selections) {
    const prospect = draft.prospects.find((entry) => entry.playerId === selection.playerId);
    if (!prospect) continue;
    const seed: PlayerSimulationSeed = {
      playerId: prospect.playerId,
      teamId: selection.teamId,
      position: prospect.position,
      displayName: prospect.displayName,
    };
    const rating: PlayerTrueRating = { ...prospect.hiddenRating, teamId: selection.teamId };
    generatedPlayers.push({
      playerId: prospect.playerId,
      displayName: prospect.displayName,
      teamId: selection.teamId,
      position: prospect.position,
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    });
    ratings.push(rating);
    profiles.push(
      createPlayerContractProfile(
        seed,
        state.teams.map((team) => team.id),
        random,
      ),
    );
    contracts.push({
      id: `player-contract:${draft.season + 1}:${prospect.playerId}:rookie`,
      playerId: prospect.playerId,
      teamId: selection.teamId,
      kind: 'DOMESTIC',
      startSeason: draft.season + 1,
      endSeason: draft.season + 1,
      annualSalaryMillionsKrw: Math.max(30, 120 - selection.round * 7),
      promisedRole: expectedRole(rating),
      status: 'ACTIVE',
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    });
    assignments.push({
      playerId: prospect.playerId,
      teamId: selection.teamId,
      level: 'DEVELOPMENT',
      effectiveDate: state.currentDate,
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    });
    health.push({
      playerId: prospect.playerId,
      teamId: selection.teamId,
      position: prospect.position,
      fatigue: 0,
      availability: 'AVAILABLE',
      rehabWeeks: 0,
      updatedDate: state.currentDate,
    });
    if (selection.teamId === state.selectedTeamId) selectedReports.push(prospect.scoutingReport);
  }
  const combined: GameState = {
    ...state,
    rngState: random.state,
    generatedPlayers: [...(state.generatedPlayers ?? []), ...generatedPlayers],
    truePlayerRatings: [...(state.truePlayerRatings ?? []), ...ratings],
    playerContractProfiles: [...(state.playerContractProfiles ?? []), ...profiles],
    playerContracts: [...(state.playerContracts ?? []), ...contracts],
    organizationAssignments: [...(state.organizationAssignments ?? []), ...assignments],
    playerHealth: [...(state.playerHealth ?? []), ...health],
    scoutingReports: [...(state.scoutingReports ?? []), ...selectedReports],
  };
  const trimmed = trimRosters(combined, new Set(draft.selections.map((entry) => entry.playerId)));
  return {
    ...trimmed.state,
    reports: [
      {
        id: `draft-complete:${state.season}`,
        category: 'DEVELOPMENT',
        severity: 'ACTION',
        title: '11라운드 신인드래프트 완료',
        body: `1·2라운드는 직접 지명했고 3~11라운드는 스카우트팀이 자동 지명했습니다.${trimmed.selectedCuts > 0 ? ` 보유 한도 정리를 위해 기존 선수 ${trimmed.selectedCuts}명을 방출 대기 처리했습니다.` : ''}`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

function trimRosters(
  state: GameState,
  draftedPlayerIds: ReadonlySet<PlayerId>,
): { readonly state: GameState; readonly selectedCuts: number } {
  const rosterLimit = state.seasonRules?.roster.organizationPlayerLimit ?? 68;
  const assignments = state.organizationAssignments?.map((entry) => ({ ...entry })) ?? [];
  const ratings = new Map(
    state.truePlayerRatings?.map((rating) => [rating.playerId, rating]) ?? [],
  );
  const released = new Set<PlayerId>();
  for (const team of state.teams) {
    const registered = assignments.filter(
      (assignment) =>
        assignment.teamId === team.id &&
        !['OVERSEAS', 'MILITARY', 'FREE_AGENT'].includes(assignment.level),
    );
    const excess = Math.max(0, registered.length - rosterLimit);
    const candidates = registered
      .filter(
        (assignment) =>
          !draftedPlayerIds.has(assignment.playerId) && assignment.level !== 'KBO_ACTIVE',
      )
      .sort(
        (left, right) =>
          (ratings.get(left.playerId)?.overall ?? 20) -
            (ratings.get(right.playerId)?.overall ?? 20) ||
          left.playerId.localeCompare(right.playerId),
      );
    for (const assignment of candidates.slice(0, excess)) {
      assignment.level = 'OVERSEAS';
      assignment.effectiveDate = state.currentDate;
      assignment.sourceStatus = 'GAME_GENERATED';
      assignment.gameGenerated = true;
      released.add(assignment.playerId);
    }
  }
  const generatedReleased = new Set(
    (state.generatedPlayers ?? [])
      .filter((player) => released.has(player.playerId))
      .map((player) => player.playerId),
  );
  const selectedCuts = assignments.filter(
    (assignment) => assignment.teamId === state.selectedTeamId && released.has(assignment.playerId),
  ).length;
  return {
    state: {
      ...state,
      generatedPlayers: state.generatedPlayers?.filter(
        (player) => !generatedReleased.has(player.playerId),
      ),
      organizationAssignments: assignments.filter(
        (assignment) => !generatedReleased.has(assignment.playerId),
      ),
      truePlayerRatings: state.truePlayerRatings?.filter(
        (rating) => !generatedReleased.has(rating.playerId),
      ),
      playerContractProfiles: state.playerContractProfiles?.filter(
        (profile) => !generatedReleased.has(profile.playerId),
      ),
      playerHealth: state.playerHealth?.filter((health) => !generatedReleased.has(health.playerId)),
      scoutingReports: state.scoutingReports?.filter(
        (report) => !generatedReleased.has(report.playerId),
      ),
      playerContracts: state.playerContracts
        ?.filter((contract) => !generatedReleased.has(contract.playerId))
        .map((contract) =>
          released.has(contract.playerId) && contract.status === 'ACTIVE'
            ? { ...contract, status: 'RELEASED' as const }
            : contract,
        ),
    },
    selectedCuts,
  };
}

function generateProspect(state: GameState, index: number, random: RandomSource): AmateurProspect {
  const playerId = `generated-amateur:${state.season + 1}:${index + 1}` as PlayerId;
  const origin = pickOrigin(random);
  const positionPool: readonly PlayerPosition[] = [
    'PITCHER',
    'PITCHER',
    'PITCHER',
    'CATCHER',
    'INFIELDER',
    'INFIELDER',
    'OUTFIELDER',
    'OUTFIELDER',
  ];
  const position = positionPool[random.nextInt(0, positionPool.length)];
  const displayName = `${FAMILY_NAMES[random.nextInt(0, FAMILY_NAMES.length)]}${GIVEN_NAMES[random.nextInt(0, GIVEN_NAMES.length)]}`;
  const seed: PlayerSimulationSeed = {
    playerId,
    teamId: state.selectedTeamId,
    position,
    displayName,
  };
  const hiddenRating = generatePlayerTrueRating(seed, random);
  const potential = clamp(hiddenRating.overall + random.nextInt(4, 22), 20, 80);
  const scoutingBonus = Math.min(15, state.amateurScoutingBonus ?? 0);
  const scoutingReport = generateScoutingReport(
    hiddenRating,
    {
      organizationId: state.selectedTeamId,
      observedAt: state.currentDate,
      observationLevel: scoutingBonus >= 8 ? 'LIVE_EXTENSIVE' : 'LIVE_SHORT',
      evaluatorAbility: 52 + scoutingBonus,
      familiarity: 18 + scoutingBonus * 2,
      observationCount: 2 + Math.floor(scoutingBonus / 3),
      systematicBias: random.nextInt(-5, 6),
    },
    random,
  );
  const potentialError = Math.max(3, 11 - Math.floor(scoutingBonus / 2));
  return {
    playerId,
    displayName,
    age: origin === 'HIGH_SCHOOL' ? 18 : origin === 'COLLEGE' ? 22 : random.nextInt(19, 24),
    origin,
    originLabel: ORIGIN_LABELS[origin][random.nextInt(0, ORIGIN_LABELS[origin].length)],
    position,
    hiddenRating,
    hiddenPotentialOverall: potential,
    scoutingReport,
    potentialRange: {
      low: clamp(potential - potentialError, 20, 80),
      high: clamp(potential + potentialError, 20, 80),
    },
    projectedRound: TOTAL_ROUNDS,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

function pickOrigin(random: RandomSource): AmateurOrigin {
  const value = random.nextInt(0, 100);
  if (value < 68) return 'HIGH_SCHOOL';
  if (value < 91) return 'COLLEGE';
  if (value < 97) return 'INDEPENDENT';
  return 'OVERSEAS_RETURN';
}

function cloneDraft(draft: AmateurDraftState): AmateurDraftState {
  return {
    ...draft,
    order: [...draft.order],
    prospects: draft.prospects.map((prospect) => ({
      ...prospect,
      potentialRange: { ...prospect.potentialRange },
      scoutingReport: {
        ...prospect.scoutingReport,
        overallRange: { ...prospect.scoutingReport.overallRange },
      },
    })),
    selections: draft.selections.map((selection) => ({ ...selection })),
  };
}

function teamForPick(draft: AmateurDraftState, overallPick: number): TeamId {
  const team = draft.order[(overallPick - 1) % draft.order.length];
  if (!team) throw new Error('드래프트 순서를 찾을 수 없습니다.');
  return team;
}

function roundForPick(draft: AmateurDraftState, overallPick: number): number {
  return Math.floor((overallPick - 1) / draft.order.length) + 1;
}

function draftScore(prospect: AmateurProspect): number {
  return prospect.hiddenPotentialOverall * 0.7 + prospect.hiddenRating.overall * 0.3;
}

function positionNeedBonus(
  position: PlayerPosition,
  selectedPositions: readonly (PlayerPosition | undefined)[],
): number {
  const count = selectedPositions.filter((entry) => entry === position).length;
  if (position === 'CATCHER' && count === 0) return 4;
  if (position === 'PITCHER' && count < 5) return 2;
  return count === 0 ? 1 : 0;
}

function winningPercentage(wins: number, games: number): number {
  return games > 0 ? wins / games : 0;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, Math.round(value)));
}
