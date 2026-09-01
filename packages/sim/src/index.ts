import { applyManagerDirectivesToPlan, buildManagerGamePlan } from '@fo144/ai';
import {
  askingAnnualSalaryMillionsKrw,
  calibrateInitialPlayerContractsToSalaryReference,
  createInitialPlayerContract,
  createPlayerContractProfile,
} from '@fo144/contracts';
import type {
  ForeignPlayerNegotiation,
  GameGeneratedReport,
  GameState,
  GmCareerState,
  GmContract,
  GmJobOffer,
  InjurySeverity,
  KboFreeAgentReferenceSnapshot,
  KboSalaryReferenceSnapshot,
  KboSeasonRules,
  LeagueSnapshot,
  OrganizationAssignment,
  OrganizationLevel,
  PlayerContract,
  PlayerContractProfile,
  PlayerHealthState,
  PlayerId,
  PlayerMarketScenarioSnapshot,
  PlayerScoutingReport,
  PlayerSimulationSeed,
  PlayerTrueRating,
  PostseasonGame,
  PostseasonRound,
  PostseasonRoundRule,
  PostseasonSeries,
  PostseasonState,
  SimulatedGame,
  TeamId,
  TeamState,
  WeeklyActionId,
} from '@fo144/domain';
import { generateWeeklyOfficeEvent } from '@fo144/events';
import { generatePlayerTrueRating } from '@fo144/ratings';
import { generateScoutingReport } from '@fo144/scouting';
import { applyWeeklyFinances, createClubFinances, resetClubFinancesForSeason } from './finances';
import { expireTemporaryForeignReplacements } from './foreign-market';
import { createFuturesStandings, simulateFuturesWeek } from './futures-league';
import { simulateRatingBasedGame } from './game-engine';
import { createOffseasonState } from './offseason';
import { recordPlayerStatsForGame } from './player-stats';
import { SeededPrng } from './prng';
import {
  assertMidseasonPressConferenceComplete,
  assertPreseasonNarrativesComplete,
} from './season-narrative';

export {
  advanceAmateurDraftPick,
  autoCompleteAmateurDraft,
  createAmateurDraftState,
  selectAmateurProspect,
} from './amateur-draft';
export {
  domesticExtensionQuote,
  submitDomesticExtensionOffer,
} from './domestic-contracts';
export {
  addPostingRevenue,
  applyWeeklyFinances,
  createClubFinances,
  resetClubFinancesForSeason,
  setSponsorAnnualValue,
} from './finances';
export {
  expireTemporaryForeignReplacements,
  releaseForeignPlayer,
  scoutForeignPlayerMarket,
  submitForeignRenewalOffer,
  submitScoutedForeignOffer,
} from './foreign-market';
export { createFuturesStandings, simulateFuturesWeek } from './futures-league';
export {
  forceManagerDirective,
  requestBattingOrderOpinion,
  requestCallUp,
  requestPlayerUsageOpinion,
} from './manager-directives';
export {
  acceptAllDomesticRenewalDemands,
  acceptFreeAgentCounterOffer,
  advanceOffseasonStage,
  chooseSpringCampPlan,
  chooseStaffPlan,
  createOffseasonState,
  declineFreeAgentCounterOffer,
  domesticRenewalQuote,
  freeAgentQuote,
  releaseDomesticPlayer,
  selectSponsorOffer,
  submitDomesticRenewalOffer,
  submitFreeAgentOffer,
} from './offseason';
export {
  advancePostingMarket,
  createPostingCase,
  decidePostingCase,
  type PostingDecision,
} from './posting-market';
export { SeededPrng } from './prng';
export {
  nextSeasonNarrativeCheckpoint,
  resolveSeasonNarrative,
} from './season-narrative';
export { replaceGeneratedStaff } from './staff-market';
export {
  acceptTradeProposal,
  createIncomingTradeProposal,
  isTradeWindowOpen,
  rejectTradeProposal,
  submitTradeProposal,
  tradeDeadlineDate,
} from './trade-market';
export { resolveWeeklyOfficeEvent } from './weekly-events';

export function createNewGame(
  snapshot: LeagueSnapshot,
  selectedTeamId: TeamId,
  seed: string,
  saveId: string,
  gameVersion = '0.7.0',
  registeredPlayers: readonly PlayerSimulationSeed[] = [],
  seasonRules?: KboSeasonRules,
  salaryReference?: KboSalaryReferenceSnapshot,
  freeAgentReference?: KboFreeAgentReferenceSnapshot,
  marketScenarios?: PlayerMarketScenarioSnapshot,
): GameState {
  if (!snapshot.teams.some((team) => team.id === selectedTeamId)) {
    throw new Error(`Unknown team: ${selectedTeamId}`);
  }

  const prng = SeededPrng.fromSeed(seed);
  const teams: TeamState[] = snapshot.teams.map((team) => ({
    ...team,
    fanTrust: 55,
    managerTrust: 55,
    developmentFocus: 50,
    medicalReadiness: 50,
  }));

  const career = seasonRules
    ? createStartingCareer(selectedTeamId, snapshot.season, seasonRules, prng)
    : undefined;
  const truePlayerRatings = createMissingPlayerRatings(seed, registeredPlayers, []);
  const scoutingReports = createScoutingReportsForTeam(
    seed,
    selectedTeamId,
    snapshot.snapshotDate,
    truePlayerRatings,
  );
  const teamIds = snapshot.teams.map((team) => team.id);
  const playerContractProfiles = createMissingPlayerContractProfiles(
    seed,
    registeredPlayers,
    teamIds,
    [],
  );
  const playerContracts = createMissingPlayerContracts(
    seed,
    snapshot.season,
    registeredPlayers,
    truePlayerRatings,
    [],
    salaryReference,
  );
  const foreignNegotiations = createMissingForeignNegotiations(
    snapshot.season,
    registeredPlayers,
    truePlayerRatings,
    playerContractProfiles,
    [],
  );

  const initialState: GameState = {
    schemaVersion: 1,
    gameVersion,
    saveId,
    seed,
    rngState: prng.state,
    season: snapshot.season,
    currentDate: snapshot.snapshotDate,
    week: 1,
    selectedTeamId,
    teams,
    lastWeekGames: [],
    playerSeasonStats: [],
    organizationAssignments: createInitialOrganizationAssignments(
      registeredPlayers,
      truePlayerRatings,
      snapshot.snapshotDate,
      seasonRules?.roster.activeRosterLimit ?? 29,
    ),
    playerHealth: registeredPlayers.map((player) =>
      createHealthyPlayer(player, snapshot.snapshotDate),
    ),
    truePlayerRatings,
    scoutingReports,
    playerContractProfiles,
    playerContracts,
    contractOffers: [],
    contractDecisions: [],
    foreignNegotiations,
    foreignScoutCandidates: [],
    generatedPlayers: [],
    managerDirectives: [],
    managerRelationships: teams.map((team) => ({
      teamId: team.id,
      conflictLevel: 0,
      acceptedDirectiveCount: 0,
      rejectedDirectiveCount: 0,
      forcedDirectiveCount: 0,
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    })),
    weeklyEvents: [],
    tradeProposals: [],
    postingCases: [],
    freeAgentEligibility:
      freeAgentReference?.players.map((player) => ({
        season: freeAgentReference.season,
        playerId: player.playerId,
        originalTeamId: player.originalTeamId,
        displayName: player.displayName,
        position: player.position,
        sourceStatus: 'OFFICIAL',
        sourceLabel: `${freeAgentReference.season} KBO FA 승인 선수`,
        gameGenerated: false,
      })) ?? [],
    overseasMarketScenarios: [...(marketScenarios?.scenarios ?? [])],
    staffAppointments: [],
    seasonNarratives: [],
    seasonPhase: 'REGULAR_SEASON',
    seasonRules,
    rulesetId: seasonRules?.rulesetId,
    career,
    reports: [
      {
        id: 'welcome',
        category: 'ROSTER',
        severity: 'INFO',
        title: '단장 취임 준비 완료',
        body: '공식 팀·선수 스냅샷과 게임 생성 단장 계약을 불러왔습니다. 부상과 계약 평가는 실제 사실이 아닌 시뮬레이션 상태로 구분됩니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
    ],
    updatedAt: `${snapshot.snapshotDate}T00:00:00.000Z`,
  };
  const openingEvent = generateWeeklyOfficeEvent(initialState, prng);
  initialState.futuresStandings = createFuturesStandings(initialState);
  initialState.futuresPlayerStats = [];
  initialState.clubFinances = createClubFinances(initialState);
  if (openingEvent) initialState.weeklyEvents = [openingEvent];
  initialState.rngState = prng.state;
  return initialState;
}

export function createNewGameFromStoveLeague(
  snapshot: LeagueSnapshot,
  selectedTeamId: TeamId,
  seed: string,
  saveId: string,
  gameVersion = '0.18.0',
  registeredPlayers: readonly PlayerSimulationSeed[] = [],
  seasonRules?: KboSeasonRules,
  salaryReference?: KboSalaryReferenceSnapshot,
  freeAgentReference?: KboFreeAgentReferenceSnapshot,
  marketScenarios?: PlayerMarketScenarioSnapshot,
): GameState {
  const targetSeason = snapshot.season;
  const priorSeason = targetSeason - 1;
  const startDate = `${priorSeason}-11-01`;
  const seeded = createNewGame(
    snapshot,
    selectedTeamId,
    seed,
    saveId,
    gameVersion,
    registeredPlayers,
    seasonRules,
    salaryReference,
    freeAgentReference,
    marketScenarios,
  );
  const stoveState: GameState = {
    ...seeded,
    season: priorSeason,
    currentDate: startDate,
    week: 1,
    lastWeekGames: [],
    organizationAssignments: seeded.organizationAssignments?.map((assignment) => ({
      ...assignment,
      effectiveDate: startDate,
    })),
    playerHealth: seeded.playerHealth?.map((health) => ({
      ...health,
      updatedDate: startDate,
    })),
    scoutingReports: createScoutingReportsForTeam(
      seed,
      selectedTeamId,
      startDate,
      seeded.truePlayerRatings ?? [],
    ),
    playerContracts: seeded.playerContracts?.map((contract) => ({
      ...contract,
      id: `player-contract:${priorSeason}:${contract.playerId}:opening-stove`,
      startSeason: priorSeason,
      endSeason: priorSeason,
    })),
    weeklyEvents: [],
    seasonPhase: 'OFFSEASON',
    reports: [
      {
        id: 'opening-stove-league',
        category: 'ROSTER',
        severity: 'ACTION',
        title: `${targetSeason}시즌 스토브리그 취임`,
        body: `${priorSeason}년 11월입니다. 2026 등록 스냅샷을 바탕으로 구성한 게임 생성 시나리오에서 국내 선수 재계약, FA, 외국인 선수 계약부터 직접 준비합니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
    ],
    updatedAt: `${startDate}T00:00:00.000Z`,
  };
  const random = SeededPrng.restore(stoveState.rngState);
  const offseason = createOffseasonState(stoveState, random);
  return {
    ...stoveState,
    rngState: random.state,
    offseason: {
      ...offseason,
      stage: 'DOMESTIC_RENEWALS',
      completedStages: ['ROSTER_REVIEW', 'AMATEUR_DRAFT'],
      amateurDraft: {
        ...offseason.amateurDraft,
        prospects: [],
        selections: [],
        nextOverallPick: 1,
        status: 'COMPLETE',
      },
    },
  };
}

export function ensureRegisteredPlayers(
  state: GameState,
  registeredPlayers: readonly PlayerSimulationSeed[],
  rules = state.seasonRules,
  freeAgentReference?: KboFreeAgentReferenceSnapshot,
  marketScenarios?: PlayerMarketScenarioSnapshot,
): GameState {
  const assignments = state.organizationAssignments ?? [];
  const playersById = new Map(registeredPlayers.map((player) => [player.playerId, player]));
  const knownIds = new Set(assignments.map((assignment) => assignment.playerId));
  const hydratedAssignments = assignments.map((assignment) => ({
    ...assignment,
    teamId: assignment.teamId ?? playersById.get(assignment.playerId)?.teamId,
  }));
  const additions = registeredPlayers
    .filter((player) => !knownIds.has(player.playerId))
    .map((player) => ({
      playerId: player.playerId,
      teamId: player.teamId,
      level: 'REGISTERED' as const,
      effectiveDate: state.currentDate,
      sourceStatus: 'OFFICIAL' as const,
      gameGenerated: false,
    }));
  const health = state.playerHealth ?? [];
  const knownHealthIds = new Set(health.map((entry) => entry.playerId));
  const healthAdditions = registeredPlayers
    .filter((player) => !knownHealthIds.has(player.playerId))
    .map((player) => createHealthyPlayer(player, state.currentDate));
  const hasCurrentRulesShape = Boolean(
    (
      state.seasonRules as unknown as
        | { readonly game?: unknown; readonly roster?: unknown }
        | undefined
    )?.game &&
      (state.seasonRules as unknown as { readonly roster?: unknown } | undefined)?.roster &&
      (state.seasonRules as unknown as { readonly market?: unknown } | undefined)?.market,
  );
  const activeRules = hasCurrentRulesShape ? state.seasonRules : rules;
  const truePlayerRatings = createMissingPlayerRatings(
    state.seed,
    registeredPlayers,
    state.truePlayerRatings ?? [],
  );
  const scoutingReports = ensureScoutingReports(
    state.seed,
    state.selectedTeamId,
    state.currentDate,
    truePlayerRatings,
    state.scoutingReports ?? [],
  );
  const teamIds = state.teams.map((team) => team.id);
  const playerContractProfiles = createMissingPlayerContractProfiles(
    state.seed,
    registeredPlayers,
    teamIds,
    state.playerContractProfiles ?? [],
  );
  const playerContracts = createMissingPlayerContracts(
    state.seed,
    state.season,
    registeredPlayers,
    truePlayerRatings,
    state.playerContracts ?? [],
  );
  const foreignNegotiations = createMissingForeignNegotiations(
    state.season,
    registeredPlayers,
    truePlayerRatings,
    playerContractProfiles,
    state.foreignNegotiations ?? [],
  );
  const relationships = state.managerRelationships ?? [];
  const relationshipTeamIds = new Set(relationships.map((relationship) => relationship.teamId));
  const managerRelationships = [
    ...relationships,
    ...state.teams
      .filter((team) => !relationshipTeamIds.has(team.id))
      .map((team) => ({
        teamId: team.id,
        conflictLevel: 0,
        acceptedDirectiveCount: 0,
        rejectedDirectiveCount: 0,
        forcedDirectiveCount: 0,
        sourceStatus: 'GAME_GENERATED' as const,
        gameGenerated: true as const,
      })),
  ];
  const combinedAssignments = [...hydratedAssignments, ...additions];
  const shouldInitializeLevels =
    combinedAssignments.length > 0 &&
    combinedAssignments.every((assignment) => assignment.level === 'REGISTERED') &&
    state.teams.every(
      (team) =>
        registeredPlayers.filter((player) => player.teamId === team.id).length >=
        Math.min(15, activeRules?.roster.activeRosterLimit ?? 29),
    );
  const organizationAssignments = shouldInitializeLevels
    ? createInitialOrganizationAssignments(
        registeredPlayers,
        truePlayerRatings,
        state.currentDate,
        activeRules?.roster.activeRosterLimit ?? 29,
      )
    : combinedAssignments;
  const hydratedFreeAgentEligibility =
    state.freeAgentEligibility ??
    freeAgentReference?.players.map((player) => ({
      season: freeAgentReference.season,
      playerId: player.playerId,
      originalTeamId: player.originalTeamId,
      displayName: player.displayName,
      position: player.position,
      sourceStatus: 'OFFICIAL' as const,
      sourceLabel: `${freeAgentReference.season} KBO FA 승인 선수`,
      gameGenerated: false,
    })) ??
    [];
  const hydratedOffseason = state.offseason
    ? {
        ...state.offseason,
        freeAgentEligibility:
          state.offseason.freeAgentEligibility ??
          hydratedFreeAgentEligibility.filter(
            (entry) => entry.season === state.offseason?.nextSeason,
          ),
        freeAgents: (state.offseason.freeAgents ?? []).map((entry) => {
          const eligibility = hydratedFreeAgentEligibility.find(
            (candidate) => candidate.playerId === entry.playerId,
          );
          return {
            ...entry,
            eligibilitySourceStatus:
              entry.eligibilitySourceStatus ?? eligibility?.sourceStatus ?? 'GAME_GENERATED',
            eligibilityLabel:
              entry.eligibilityLabel ?? eligibility?.sourceLabel ?? '기존 세이브 게임 생성 FA',
          };
        }),
      }
    : undefined;

  const hydratedState: GameState = {
    ...state,
    organizationAssignments,
    playerHealth: [...health, ...healthAdditions],
    truePlayerRatings,
    scoutingReports,
    playerContractProfiles,
    playerContracts,
    contractOffers: state.contractOffers ?? [],
    contractDecisions: state.contractDecisions ?? [],
    foreignNegotiations,
    foreignScoutCandidates: state.foreignScoutCandidates ?? [],
    generatedPlayers: state.generatedPlayers ?? [],
    managerDirectives: state.managerDirectives ?? [],
    managerRelationships,
    weeklyEvents: state.weeklyEvents ?? [],
    tradeProposals: state.tradeProposals ?? [],
    postingCases: state.postingCases ?? [],
    playerSeasonStats: state.playerSeasonStats ?? [],
    freeAgentEligibility: hydratedFreeAgentEligibility,
    overseasMarketScenarios: state.overseasMarketScenarios ?? [
      ...(marketScenarios?.scenarios ?? []),
    ],
    staffAppointments: state.staffAppointments ?? [],
    futuresStandings:
      state.futuresStandings?.[0]?.season === state.season
        ? state.futuresStandings
        : createFuturesStandings(state),
    futuresPlayerStats:
      state.futuresPlayerStats?.filter((stat) => stat.season === state.season) ?? [],
    clubFinances: state.clubFinances ?? createClubFinances(state),
    offseason: hydratedOffseason,
    seasonPhase: state.seasonPhase ?? 'REGULAR_SEASON',
    seasonRules: activeRules,
    rulesetId: state.rulesetId ?? activeRules?.rulesetId,
    career:
      state.career ??
      (activeRules
        ? createStartingCareer(
            state.selectedTeamId,
            state.season,
            activeRules,
            SeededPrng.restore(state.rngState),
          )
        : undefined),
  };
  if (
    hydratedState.seasonPhase === 'OFFSEASON' &&
    (!hydratedState.offseason ||
      hydratedState.offseason.teamId !== hydratedState.selectedTeamId ||
      !hydratedState.offseason.amateurDraft)
  ) {
    const random = SeededPrng.restore(hydratedState.rngState);
    hydratedState.offseason = createOffseasonState(hydratedState, random);
    hydratedState.rngState = random.state;
  }
  return hydratedState;
}

function createInitialOrganizationAssignments(
  players: readonly PlayerSimulationSeed[],
  ratings: readonly PlayerTrueRating[],
  effectiveDate: string,
  activeLimit: number,
): OrganizationAssignment[] {
  const ratingsById = new Map(ratings.map((rating) => [rating.playerId, rating]));
  const selectedIds = new Set<PlayerId>();
  const teamIds = [...new Set(players.map((player) => player.teamId))];

  const compareByRating = (left: PlayerSimulationSeed, right: PlayerSimulationSeed) => {
    const ratingDifference =
      (ratingsById.get(right.playerId)?.overall ?? 20) -
      (ratingsById.get(left.playerId)?.overall ?? 20);
    return ratingDifference || left.playerId.localeCompare(right.playerId);
  };

  for (const teamId of teamIds) {
    const teamPlayers = players.filter((player) => player.teamId === teamId);
    const pitchers = teamPlayers.filter((player) => player.position === 'PITCHER');
    const catchers = teamPlayers.filter((player) => player.position === 'CATCHER');
    const ordered = [...teamPlayers].sort(compareByRating);
    const teamSelected = new Set<PlayerId>();

    const select = (candidates: readonly PlayerSimulationSeed[], count: number) => {
      for (const player of [...candidates].sort(compareByRating)) {
        if (teamSelected.size >= activeLimit || count <= 0) break;
        if (teamSelected.has(player.playerId)) continue;
        teamSelected.add(player.playerId);
        count -= 1;
      }
    };

    select(pitchers, Math.min(13, activeLimit));
    select(catchers, Math.min(2, Math.max(0, activeLimit - teamSelected.size)));
    select(ordered, Math.max(0, activeLimit - teamSelected.size));
    for (const playerId of teamSelected) selectedIds.add(playerId);
  }

  return players.map((player) => ({
    playerId: player.playerId,
    teamId: player.teamId,
    level: selectedIds.has(player.playerId) ? 'KBO_ACTIVE' : 'FUTURES',
    effectiveDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  }));
}

export function assignPlayerToLevel(
  state: GameState,
  playerId: PlayerId,
  level: OrganizationLevel,
): GameState {
  const assignments = state.organizationAssignments ?? [];
  const current = assignments.find((assignment) => assignment.playerId === playerId);
  if (!current) throw new Error(`Player is not registered in this organization: ${playerId}`);
  const health = state.playerHealth?.find((entry) => entry.playerId === playerId);
  if (level === 'KBO_ACTIVE' && health && health.availability !== 'AVAILABLE') {
    throw new Error('부상 또는 재활 중인 선수는 1군 계획에 넣을 수 없습니다.');
  }
  if (level === 'KBO_ACTIVE') {
    const activeLimit = state.seasonRules?.roster.activeRosterLimit ?? 29;
    const activeCount = assignments.filter(
      (assignment) =>
        assignment.teamId === current.teamId &&
        assignment.playerId !== playerId &&
        assignment.level === 'KBO_ACTIVE',
    ).length;
    if (activeCount >= activeLimit) {
      throw new Error(`1군 등록 한도 ${activeLimit}명이 모두 찼습니다.`);
    }
  }
  if (level === 'REHAB' && health && !['INJURED', 'REHAB'].includes(health.availability)) {
    throw new Error('부상 또는 재활 판정을 받은 선수만 재활군으로 이동할 수 있습니다.');
  }
  if (current.level === level) return state;
  const rosterReport: GameGeneratedReport = {
    id: `week-${state.week}-assignment-${playerId}-${level}`,
    category: 'ROSTER',
    severity: 'INFO',
    title: '선수단 분류 변경 완료',
    body: `단장 권한으로 선수단 분류를 ${organizationLevelName(level)}(으)로 변경했습니다. 규정 엔진 연결 전에는 공식 1군 등록 공시가 아닌 게임 내 계획으로 처리됩니다.`,
    gameGenerated: true,
  };

  return {
    ...state,
    organizationAssignments: assignments.map((assignment) =>
      assignment.playerId === playerId
        ? {
            ...assignment,
            level,
            effectiveDate: state.currentDate,
            sourceStatus: 'GAME_GENERATED',
            gameGenerated: true,
            recallEligibleDate: undefined,
          }
        : assignment,
    ),
    reports: [rosterReport, ...state.reports].slice(0, 6),
  };
}

export function approvePlayerReturn(state: GameState, playerId: PlayerId): GameState {
  const health = state.playerHealth?.find((entry) => entry.playerId === playerId);
  if (!health || health.availability !== 'REHAB') {
    throw new Error('복귀 승인 대상인 재활 선수가 아닙니다.');
  }
  const report: GameGeneratedReport = {
    id: `week-${state.week}-return-${playerId}`,
    category: 'MEDICAL',
    severity: 'INFO',
    title: '선수 복귀 승인',
    body: '의료진의 재활 완료 보고를 확인하고 경기 출전 가능한 상태로 복귀시켰습니다.',
    gameGenerated: true,
  };
  const returned: GameState = {
    ...state,
    playerHealth: state.playerHealth?.map((entry) =>
      entry.playerId === playerId
        ? {
            ...entry,
            availability: 'AVAILABLE',
            injury: undefined,
            fatigue: Math.min(entry.fatigue, 25),
            rehabWeeks: 0,
            updatedDate: state.currentDate,
          }
        : entry,
    ),
    organizationAssignments: state.organizationAssignments?.map((assignment) =>
      assignment.playerId === playerId
        ? {
            ...assignment,
            level: 'FUTURES' as const,
            effectiveDate: state.currentDate,
            sourceStatus: 'GAME_GENERATED' as const,
            gameGenerated: true,
          }
        : assignment,
    ),
    reports: [report, ...state.reports].slice(0, 6),
  };
  return expireTemporaryForeignReplacements(returned, state.currentDate);
}

export function acceptGmJobOffer(state: GameState, offerId: string): GameState {
  if (state.seasonPhase !== 'OFFSEASON' || state.career?.employmentStatus !== 'FREE_AGENT') {
    throw new Error('오프시즌 구직 상태에서만 단장 오퍼를 수락할 수 있습니다.');
  }
  const offer = state.career.jobOffers.find((candidate) => candidate.id === offerId);
  if (!offer) throw new Error(`Unknown GM job offer: ${offerId}`);
  const contract: GmContract = { ...offer };
  const nextState: GameState = {
    ...state,
    selectedTeamId: offer.teamId,
    scoutingReports: createScoutingReportsForTeam(
      state.seed,
      offer.teamId,
      state.currentDate,
      state.truePlayerRatings ?? [],
    ),
    career: {
      ...state.career,
      employmentStatus: 'EMPLOYED',
      ownerConfidence: 55,
      currentContract: contract,
      jobOffers: [],
    },
    reports: [
      {
        id: `gm-job-${offer.id}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: '새 구단 단장 계약 체결',
        body: `${offer.startSeason}시즌부터 새 구단의 단장으로 커리어를 이어갑니다. 이전 구단 기록은 커리어 이력에 보존됩니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
  const random = SeededPrng.restore(state.rngState);
  nextState.offseason = createOffseasonState(nextState, random);
  nextState.rngState = random.state;
  return nextState;
}

export function startNextSeason(state: GameState, nextRules: KboSeasonRules): GameState {
  if (state.seasonPhase !== 'OFFSEASON')
    throw new Error('오프시즌에만 다음 시즌을 시작할 수 있습니다.');
  if (nextRules.season !== state.season + 1) throw new Error('다음 연도의 규칙 파일이 필요합니다.');
  if (state.career?.employmentStatus !== 'EMPLOYED' || !state.career.currentContract) {
    throw new Error('다음 시즌을 시작하려면 먼저 단장 계약을 체결해야 합니다.');
  }
  if (!state.offseason || state.offseason.stage !== 'READY') {
    throw new Error('재계약·FA·외국인·스태프·광고·스프링캠프 업무를 먼저 마쳐야 합니다.');
  }
  assertPreseasonNarrativesComplete(state, nextRules.season);
  const startDate = nextRules.calendar.seasonStartDate;
  const activeForeignPlayerIds = new Set(
    (state.playerContracts ?? [])
      .filter(
        (contract) =>
          contract.kind !== 'DOMESTIC' &&
          contract.status === 'ACTIVE' &&
          contract.startSeason <= nextRules.season &&
          contract.endSeason >= nextRules.season,
      )
      .map((contract) => contract.playerId),
  );
  const knownForeignPlayerIds = new Set(
    (state.playerContracts ?? [])
      .filter((contract) => contract.kind !== 'DOMESTIC')
      .map((contract) => contract.playerId),
  );
  const nextState: GameState = {
    ...state,
    season: nextRules.season,
    currentDate: startDate,
    week: 1,
    selectedTeamId: state.career.currentContract.teamId,
    teams: state.teams.map((team) => ({
      ...team,
      games: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    })),
    lastWeekGames: [],
    reports: [
      {
        id: `season-${nextRules.season}-opening`,
        category: 'ROSTER',
        severity: 'INFO',
        title: `${nextRules.season}시즌 개막 준비 완료`,
        body:
          nextRules.sourceStatus === 'OFFICIAL'
            ? '공식 연도 규칙과 일정 기준으로 새 시즌을 시작합니다.'
            : '아직 확정되지 않은 미래 시즌은 최신 공식 규칙을 승계한 게임 생성 일정으로 시작합니다.',
        gameGenerated: true,
      },
    ],
    playerHealth: state.playerHealth?.map((entry) => ({
      ...entry,
      fatigue: 0,
      availability: 'AVAILABLE',
      injury: undefined,
      rehabWeeks: 0,
      updatedDate: startDate,
    })),
    organizationAssignments: state.organizationAssignments?.map((assignment) =>
      knownForeignPlayerIds.has(assignment.playerId) &&
      !activeForeignPlayerIds.has(assignment.playerId)
        ? {
            ...assignment,
            level: 'OVERSEAS' as const,
            effectiveDate: startDate,
            sourceStatus: 'GAME_GENERATED' as const,
            gameGenerated: true,
          }
        : assignment.level === 'REHAB'
          ? {
              ...assignment,
              level: 'FUTURES' as const,
              effectiveDate: startDate,
              sourceStatus: 'GAME_GENERATED' as const,
              gameGenerated: true,
            }
          : assignment,
    ),
    playerContracts: state.playerContracts?.map((contract) =>
      contract.status === 'ACTIVE' && contract.endSeason < nextRules.season
        ? { ...contract, status: 'EXPIRED' as const }
        : contract,
    ),
    foreignNegotiations: [],
    foreignScoutCandidates: [],
    scoutingReports: createScoutingReportsForTeam(
      state.seed,
      state.career.currentContract.teamId,
      startDate,
      state.truePlayerRatings ?? [],
    ),
    seasonPhase: 'REGULAR_SEASON',
    postseason: undefined,
    offseason: undefined,
    seasonRules: nextRules,
    rulesetId: nextRules.rulesetId,
    updatedAt: `${startDate}T00:00:00.000Z`,
  };
  const random = SeededPrng.restore(state.rngState);
  nextState.playerContracts = compactPlayerContracts(nextState.playerContracts ?? []);
  nextState.contractOffers = nextState.contractOffers?.slice(-800);
  nextState.contractDecisions = nextState.contractDecisions?.slice(-800);
  nextState.weeklyEvents = nextState.weeklyEvents?.slice(-500);
  nextState.managerDirectives = nextState.managerDirectives?.slice(-500);
  nextState.tradeProposals = nextState.tradeProposals?.slice(-300);
  nextState.postingCases = nextState.postingCases?.slice(-200);
  nextState.seasonNarratives = nextState.seasonNarratives?.slice(-80);
  nextState.futuresStandings = createFuturesStandings(nextState);
  nextState.futuresPlayerStats = [];
  nextState.clubFinances = resetClubFinancesForSeason(nextState);
  const openingEvent = generateWeeklyOfficeEvent(nextState, random);
  if (openingEvent) nextState.weeklyEvents = [...(nextState.weeklyEvents ?? []), openingEvent];
  nextState.rngState = random.state;
  return nextState;
}

export function advanceWeek(
  state: GameState,
  action: WeeklyActionId,
  rules = state.seasonRules,
): GameState {
  if (!rules) throw new Error('A versioned season ruleset is required to advance the game.');
  if (state.seasonPhase === 'OFFSEASON') return state;
  if (state.seasonPhase === 'POSTSEASON') return advancePostseasonRound(state, action, rules);
  assertMidseasonPressConferenceComplete(state);
  if (
    state.weeklyEvents?.some(
      (event) =>
        event.teamId === state.selectedTeamId &&
        event.season === state.season &&
        event.week === state.week &&
        event.status === 'OPEN',
    )
  ) {
    throw new Error('이번 주 단장실 핵심 안건을 먼저 결정해야 합니다.');
  }

  const nextState: GameState = {
    ...state,
    teams: state.teams.map((team) => ({ ...team })),
    lastWeekGames: [],
    reports: [],
    lastAction: action,
  };
  const prng = SeededPrng.restore(state.rngState);
  const emergencyPromotions = ensurePlayableRosters(nextState);
  const selectedTeam = requireTeam(nextState, nextState.selectedTeamId);
  applyWeeklyAction(selectedTeam, action);

  const games: SimulatedGame[] = [];
  for (let day = 0; day < 6 && !regularSeasonComplete(nextState, rules); day += 1) {
    const round = ((state.week - 1) * 6 + day) % (nextState.teams.length - 1);
    const pairs = roundRobinPairs(
      nextState.teams.map((team) => team.id),
      round,
    );
    for (const [firstId, secondId] of pairs) {
      const first = requireTeam(nextState, firstId);
      const second = requireTeam(nextState, secondId);
      if (first.games >= rules.league.gamesPerTeam || second.games >= rules.league.gamesPerTeam) {
        continue;
      }
      const homeFirst = day % 2 === 0;
      const home = homeFirst ? first : second;
      const away = homeFirst ? second : first;
      const game = simulateTeamGame(
        nextState,
        home.id,
        away.id,
        addDays(state.currentDate, day),
        (state.week - 1) * 6 + day,
        prng,
        rules.game.regularSeasonMaximumInnings,
      );
      recordRegularSeasonResult(home, away, game);
      nextState.playerSeasonStats = recordPlayerStatsForGame(nextState, game, 'REGULAR_SEASON');
      games.push(game);
    }
  }

  const nextDate = addDays(state.currentDate, 7);
  nextState.lastWeekGames = games;
  const futures = simulateFuturesWeek(nextState, prng);
  nextState.futuresStandings = futures.state.futuresStandings;
  nextState.futuresPlayerStats = futures.state.futuresPlayerStats;
  nextState.truePlayerRatings = futures.state.truePlayerRatings;
  nextState.scoutingReports = futures.state.scoutingReports;
  const finances = applyWeeklyFinances(nextState);
  nextState.clubFinances = finances.state.clubFinances;
  const medicalReports = updatePlayerHealth(nextState, action, prng, rules, nextDate);
  const replacementChecked = expireTemporaryForeignReplacements(nextState, nextDate);
  nextState.playerContracts = replacementChecked.playerContracts;
  nextState.organizationAssignments = replacementChecked.organizationAssignments;
  const temporaryReports = replacementChecked.reports.filter((report) =>
    report.id.startsWith('temporary-foreign-ended:'),
  );
  nextState.reports = [
    ...emergencyPromotionReports(nextState, emergencyPromotions),
    ...temporaryReports,
    ...finances.reports,
    ...futures.reports,
    ...buildReports(nextState, action),
    ...medicalReports,
  ].slice(0, 6);
  nextState.currentDate = nextDate;
  nextState.week = state.week + 1;
  if (regularSeasonComplete(nextState, rules)) {
    nextState.seasonPhase = 'POSTSEASON';
    nextState.postseason = initializePostseason(nextState, rules);
    nextState.reports = [
      {
        id: `season-${state.season}-postseason-field`,
        category: 'RESULT',
        severity: 'ACTION',
        title: `${state.season} KBO 포스트시즌 대진 확정`,
        body: '정규시즌 상위 5개 구단이 와일드카드 결정전부터 한국시리즈까지 우승 경쟁을 시작합니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...nextState.reports,
    ].slice(0, 6);
  } else {
    const nextEvent = generateWeeklyOfficeEvent(nextState, prng);
    if (nextEvent) nextState.weeklyEvents = [...(nextState.weeklyEvents ?? []), nextEvent];
  }
  nextState.rngState = prng.state;
  nextState.updatedAt = `${nextState.currentDate}T00:00:00.000Z`;
  return nextState;
}

function createMissingPlayerRatings(
  gameSeed: string,
  players: readonly PlayerSimulationSeed[],
  existing: readonly PlayerTrueRating[],
): PlayerTrueRating[] {
  const known = new Set(existing.map((rating) => rating.playerId));
  const additions = players
    .filter((player) => !known.has(player.playerId))
    .map((player) =>
      generatePlayerTrueRating(
        player,
        SeededPrng.fromSeed(`${gameSeed}:true-rating:${player.playerId}`),
      ),
    );
  return [...existing, ...additions];
}

function compactPlayerContracts(contracts: readonly PlayerContract[]): PlayerContract[] {
  const latestClosedByPlayer = new Map<PlayerId, PlayerContract>();
  const active: PlayerContract[] = [];
  for (const contract of contracts) {
    if (contract.status === 'ACTIVE') {
      active.push(contract);
      continue;
    }
    const current = latestClosedByPlayer.get(contract.playerId);
    if (
      !current ||
      contract.endSeason > current.endSeason ||
      (contract.endSeason === current.endSeason && contract.id.localeCompare(current.id) > 0)
    ) {
      latestClosedByPlayer.set(contract.playerId, contract);
    }
  }
  return [...latestClosedByPlayer.values(), ...active];
}

function createMissingPlayerContractProfiles(
  gameSeed: string,
  players: readonly PlayerSimulationSeed[],
  teamIds: readonly TeamId[],
  existing: readonly PlayerContractProfile[],
): PlayerContractProfile[] {
  const known = new Set(existing.map((profile) => profile.playerId));
  const additions = players
    .filter((player) => !known.has(player.playerId))
    .map((player) =>
      createPlayerContractProfile(
        player,
        teamIds,
        SeededPrng.fromSeed(`${gameSeed}:contract-profile:${player.playerId}`),
      ),
    );
  return [...existing, ...additions];
}

function createMissingPlayerContracts(
  gameSeed: string,
  season: number,
  players: readonly PlayerSimulationSeed[],
  ratings: readonly PlayerTrueRating[],
  existing: readonly PlayerContract[],
  salaryReference?: KboSalaryReferenceSnapshot,
): PlayerContract[] {
  const known = new Set(existing.map((contract) => contract.playerId));
  const ratingsById = new Map(ratings.map((rating) => [rating.playerId, rating]));
  const additions = players
    .filter((player) => !known.has(player.playerId))
    .map((player) => {
      const rating = ratingsById.get(player.playerId);
      if (!rating) throw new Error(`Missing rating for player contract: ${player.playerId}`);
      return createInitialPlayerContract(
        player,
        rating,
        season,
        SeededPrng.fromSeed(`${gameSeed}:initial-contract:${player.playerId}`),
      );
    });
  const calibratedAdditions = salaryReference
    ? calibrateInitialPlayerContractsToSalaryReference(additions, players, ratings, salaryReference)
    : additions;
  return [...existing, ...calibratedAdditions];
}

function createMissingForeignNegotiations(
  _season: number,
  players: readonly PlayerSimulationSeed[],
  ratings: readonly PlayerTrueRating[],
  profiles: readonly PlayerContractProfile[],
  existing: readonly ForeignPlayerNegotiation[],
): ForeignPlayerNegotiation[] {
  const known = new Set(existing.map((negotiation) => negotiation.playerId));
  const ratingsById = new Map(ratings.map((rating) => [rating.playerId, rating]));
  const profilesById = new Map(profiles.map((profile) => [profile.playerId, profile]));
  const additions = players
    .filter((player) => player.foreignCategory && !known.has(player.playerId))
    .map((player) => {
      const rating = ratingsById.get(player.playerId);
      const profile = profilesById.get(player.playerId);
      if (!rating || !profile || !player.foreignCategory) {
        throw new Error(`Missing foreign-player negotiation data: ${player.playerId}`);
      }
      return {
        playerId: player.playerId,
        teamId: player.teamId,
        category: player.foreignCategory,
        status: 'ELIGIBLE' as const,
        attempts: 0,
        askingAnnualSalaryMillionsKrw: askingAnnualSalaryMillionsKrw({
          rating,
          profile,
          teamId: player.teamId,
          years: 1,
          category: player.foreignCategory,
        }),
        sourceStatus: 'GAME_GENERATED' as const,
        gameGenerated: true as const,
      };
    });
  return [...existing, ...additions];
}

function buildOffseasonForeignNegotiations(state: GameState): ForeignPlayerNegotiation[] {
  const ratingsById = new Map(
    (state.truePlayerRatings ?? []).map((rating) => [rating.playerId, rating]),
  );
  const profilesById = new Map(
    (state.playerContractProfiles ?? []).map((profile) => [profile.playerId, profile]),
  );
  return (state.playerContracts ?? []).flatMap((contract) => {
    if (
      contract.kind === 'DOMESTIC' ||
      contract.status !== 'ACTIVE' ||
      contract.endSeason !== state.season
    ) {
      return [];
    }
    const rating = ratingsById.get(contract.playerId);
    const profile = profilesById.get(contract.playerId);
    if (!rating || !profile) return [];
    return [
      {
        playerId: contract.playerId,
        teamId: contract.teamId,
        category: contract.kind,
        status: 'ELIGIBLE' as const,
        attempts: 0,
        askingAnnualSalaryMillionsKrw: askingAnnualSalaryMillionsKrw({
          rating,
          profile,
          teamId: contract.teamId,
          years: 1,
          category: contract.kind,
        }),
        sourceStatus: 'GAME_GENERATED' as const,
        gameGenerated: true as const,
      },
    ];
  });
}

function ensureScoutingReports(
  gameSeed: string,
  organizationId: TeamId,
  observedAt: string,
  ratings: readonly PlayerTrueRating[],
  existing: readonly PlayerScoutingReport[],
): PlayerScoutingReport[] {
  const targetRatings = ratings.filter((rating) => rating.teamId === organizationId);
  const existingForTeam = existing.filter((report) => report.organizationId === organizationId);
  const known = new Set(existingForTeam.map((report) => report.playerId));
  const missing = targetRatings.filter((rating) => !known.has(rating.playerId));
  return [
    ...existingForTeam,
    ...createScoutingReportsForTeam(gameSeed, organizationId, observedAt, missing),
  ];
}

function createScoutingReportsForTeam(
  gameSeed: string,
  organizationId: TeamId,
  observedAt: string,
  ratings: readonly PlayerTrueRating[],
): PlayerScoutingReport[] {
  return ratings
    .filter((rating) => rating.teamId === organizationId)
    .map((rating) => {
      const random = SeededPrng.fromSeed(
        `${gameSeed}:scouting:${organizationId}:${rating.playerId}:${observedAt.slice(0, 4)}`,
      );
      return generateScoutingReport(
        rating,
        {
          organizationId,
          observedAt,
          observationLevel: 'LIVE_EXTENSIVE',
          evaluatorAbility: 64,
          familiarity: 90,
          observationCount: 10,
          systematicBias: random.nextInt(-2, 3),
        },
        random,
      );
    });
}

function createHealthyPlayer(player: PlayerSimulationSeed, date: string): PlayerHealthState {
  return {
    playerId: player.playerId,
    teamId: player.teamId,
    position: player.position,
    fatigue: 0,
    availability: 'AVAILABLE',
    rehabWeeks: 0,
    updatedDate: date,
  };
}

function createStartingCareer(
  teamId: TeamId,
  season: number,
  rules: KboSeasonRules,
  prng: SeededPrng,
): GmCareerState {
  const contract: GmContract = {
    id: `gm-contract-${season}-${teamId}`,
    teamId,
    startSeason: season,
    endSeason: season + rules.career.startingContractYears - 1,
    annualSalaryMillionsKrw: 250 + prng.nextInt(0, 101),
    expectation: 'CONTEND',
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  return {
    employmentStatus: 'EMPLOYED',
    reputation: 50,
    ownerConfidence: 55,
    currentContract: contract,
    jobOffers: [],
    history: [],
  };
}

function updatePlayerHealth(
  state: GameState,
  action: WeeklyActionId,
  prng: SeededPrng,
  rules: KboSeasonRules,
  nextDate: string,
): GameGeneratedReport[] {
  if (!state.playerHealth) return [];
  const assignments = new Map(
    state.organizationAssignments?.map((assignment) => [assignment.playerId, assignment]) ?? [],
  );
  let selectedNewInjuries = 0;
  let selectedRehabReady = 0;
  const autoReturnedPlayerIds = new Set<PlayerId>();

  state.playerHealth = state.playerHealth.map((entry) => {
    const selected = entry.teamId === state.selectedTeamId;
    if (entry.availability === 'REHAB') {
      if (!selected && entry.rehabWeeks >= 1) {
        autoReturnedPlayerIds.add(entry.playerId);
        return {
          ...entry,
          availability: 'AVAILABLE',
          injury: undefined,
          fatigue: Math.min(entry.fatigue, 20),
          rehabWeeks: 0,
          updatedDate: nextDate,
        };
      }
      return {
        ...entry,
        fatigue: clamp(entry.fatigue - 12, 0, 100),
        rehabWeeks: entry.rehabWeeks + 1,
        updatedDate: nextDate,
      };
    }

    if (entry.injury) {
      const recoveryBoost = selected && action === 'RECOVER' ? 7 : 0;
      const daysRemaining = Math.max(0, entry.injury.daysRemaining - 7 - recoveryBoost);
      if (daysRemaining === 0) {
        if (selected) selectedRehabReady += 1;
        return {
          ...entry,
          availability: 'REHAB',
          fatigue: clamp(entry.fatigue - 10, 0, 100),
          injury: { ...entry.injury, daysRemaining: 0 },
          rehabWeeks: 0,
          updatedDate: nextDate,
        };
      }
      return {
        ...entry,
        fatigue: clamp(entry.fatigue - 7, 0, 100),
        injury: { ...entry.injury, daysRemaining },
        updatedDate: nextDate,
      };
    }

    const level = assignments.get(entry.playerId)?.level ?? 'REGISTERED';
    const actionRecovery =
      selected && action === 'RECOVER' ? rules.simulation.recoveryActionFatigueReduction : 0;
    const fatigue = clamp(
      entry.fatigue + rules.simulation.weeklyFatigueByLevel[level] - actionRecovery,
      0,
      100,
    );
    const team = requireTeam(state, entry.teamId);
    const medicalFactor = 1.15 - team.medicalReadiness / 200;
    const fatigueFactor = 0.7 + fatigue / 100;
    const injuryRisk =
      rules.simulation.weeklyInjuryRiskByLevel[level] * medicalFactor * fatigueFactor;
    if (prng.nextFloat() >= injuryRisk) {
      return { ...entry, fatigue, updatedDate: nextDate };
    }

    const durations = rules.simulation.injuryDurationDays;
    const durationDays = durations[prng.nextInt(0, durations.length)];
    const severity: InjurySeverity =
      durationDays <= 7 ? 'MINOR' : durationDays <= 28 ? 'MODERATE' : 'MAJOR';
    const injury = {
      id: `injury-${state.season}-${state.week}-${entry.playerId}-${prng.nextUint32().toString(16)}`,
      label: injuryLabel(entry.position, prng),
      severity,
      occurredDate: nextDate,
      expectedReturnDate: addDays(nextDate, durationDays),
      daysRemaining: durationDays,
      sourceStatus: 'GAME_GENERATED' as const,
      gameGenerated: true as const,
    };
    if (selected) selectedNewInjuries += 1;
    return {
      ...entry,
      fatigue,
      availability: durationDays <= 7 ? ('DAY_TO_DAY' as const) : ('INJURED' as const),
      injury,
      rehabWeeks: 0,
      updatedDate: nextDate,
    };
  });

  const rehabPlayerIds = new Set(
    state.playerHealth
      .filter((entry) => ['INJURED', 'REHAB'].includes(entry.availability))
      .map((entry) => entry.playerId),
  );
  state.organizationAssignments = state.organizationAssignments?.map((assignment) => {
    if (autoReturnedPlayerIds.has(assignment.playerId)) {
      return {
        ...assignment,
        level: 'FUTURES' as const,
        effectiveDate: nextDate,
        sourceStatus: 'GAME_GENERATED' as const,
        gameGenerated: true,
      };
    }
    if (rehabPlayerIds.has(assignment.playerId)) {
      return {
        ...assignment,
        level: 'REHAB' as const,
        effectiveDate: nextDate,
        sourceStatus: 'GAME_GENERATED' as const,
        gameGenerated: true,
      };
    }
    return assignment;
  });

  const reports: GameGeneratedReport[] = [];
  if (selectedNewInjuries > 0) {
    reports.push({
      id: `week-${state.week}-new-injuries`,
      category: 'MEDICAL',
      severity: 'ACTION',
      title: `새 부상 보고 ${selectedNewInjuries}건`,
      body: '게임 내 경기·훈련 부하로 발생한 가상 부상입니다. 선수 카드에서 예상 복귀일과 재활 상태를 확인하세요.',
      gameGenerated: true,
    });
  }
  if (selectedRehabReady > 0) {
    reports.push({
      id: `week-${state.week}-rehab-ready`,
      category: 'MEDICAL',
      severity: 'ACTION',
      title: `복귀 승인 대기 ${selectedRehabReady}명`,
      body: '예상 치료기간을 마쳤습니다. 선수 카드에서 복귀를 승인하면 출전 가능한 상태로 전환됩니다.',
      gameGenerated: true,
    });
  }
  return reports;
}

function injuryLabel(position: PlayerSimulationSeed['position'], prng: SeededPrng): string {
  const common = ['하체 불편', '옆구리 근육 피로', '등 부위 불편', '발목 염좌'];
  const positionSpecific =
    position === 'PITCHER' ? ['투구팔 피로', '어깨 근육 불편'] : ['손목 불편', '햄스트링 불편'];
  const labels = [...common, ...positionSpecific];
  return labels[prng.nextInt(0, labels.length)];
}

function regularSeasonComplete(state: GameState, rules: KboSeasonRules): boolean {
  return state.teams.every((team) => team.games >= rules.league.gamesPerTeam);
}

function initializePostseason(state: GameState, rules: KboSeasonRules): PostseasonState {
  const seeds = rankTeamsForPostseason(state.teams)
    .slice(0, 5)
    .map((team) => team.id);
  if (seeds.length < 5) throw new Error('KBO postseason requires five seeded teams.');
  const wildCardRule = requireRoundRule(rules, 'WILD_CARD');
  return {
    rulesetId: rules.rulesetId,
    sourceUrl: rules.postseason.sourceUrl,
    sourceStatus: rules.postseason.sourceStatus,
    seeds,
    currentSeries: createPostseasonSeries(wildCardRule, seeds[3], seeds[4]),
    completedSeries: [],
  };
}

function advancePostseasonRound(
  state: GameState,
  action: WeeklyActionId,
  rules: KboSeasonRules,
): GameState {
  const postseason = state.postseason;
  if (!postseason?.currentSeries) throw new Error('Postseason series is not initialized.');
  const nextState: GameState = {
    ...state,
    teams: state.teams.map((team) => ({ ...team })),
    playerHealth: state.playerHealth?.map((entry) => ({
      ...entry,
      injury: entry.injury ? { ...entry.injury } : undefined,
    })),
    postseason: {
      ...postseason,
      seeds: [...postseason.seeds],
      completedSeries: postseason.completedSeries.map(cloneSeries),
      currentSeries: cloneSeries(postseason.currentSeries),
    },
    lastWeekGames: [],
    reports: [],
    lastAction: action,
  };
  const prng = SeededPrng.restore(state.rngState);
  const emergencyPromotions = ensurePlayableRosters(nextState);
  applyWeeklyAction(requireTeam(nextState, nextState.selectedTeamId), action);
  const nextPostseason = nextState.postseason;
  if (!nextPostseason) throw new Error('Postseason state clone failed.');
  const series = nextPostseason.currentSeries;
  if (!series) throw new Error('Postseason series clone failed.');

  let guard = 0;
  while (!series.winnerTeamId && guard < 20) {
    const decisionIndex = series.higherSeedWins + series.lowerSeedWins;
    if (decisionIndex >= series.maximumGames) break;
    const homeSide = series.homePattern[Math.min(decisionIndex, series.homePattern.length - 1)];
    const homeTeamId = homeSide === 'HIGHER' ? series.higherSeedTeamId : series.lowerSeedTeamId;
    const awayTeamId = homeSide === 'HIGHER' ? series.lowerSeedTeamId : series.higherSeedTeamId;
    const game = simulatePostseasonGame(
      nextState,
      series.round,
      series.games.length + 1,
      homeTeamId,
      awayTeamId,
      addDays(state.currentDate, series.games.length),
      prng,
    );
    series.games.push(game);
    nextState.playerSeasonStats = recordPlayerStatsForGame(nextState, game, 'POSTSEASON');
    applyPostseasonResult(series, game);
    guard += 1;
  }
  if (!series.winnerTeamId) throw new Error(`${series.round} did not produce a winner.`);

  const completedSeries = cloneSeries(series);
  const winnerTeamId = completedSeries.winnerTeamId;
  if (!winnerTeamId) throw new Error('Completed postseason series is missing a winner.');
  nextPostseason.completedSeries.push(completedSeries);
  nextState.lastWeekGames = [...completedSeries.games];
  const finances = applyWeeklyFinances(nextState);
  nextState.clubFinances = finances.state.clubFinances;
  const currentRoundIndex = rules.postseason.rounds.findIndex(
    (round) => round.round === completedSeries.round,
  );
  const nextRoundRule = rules.postseason.rounds[currentRoundIndex + 1];
  if (nextRoundRule) {
    const higherSeedTeamId = nextPostseason.seeds[nextRoundRule.higherSeed - 1];
    nextPostseason.currentSeries = createPostseasonSeries(
      nextRoundRule,
      higherSeedTeamId,
      winnerTeamId,
    );
  } else {
    nextPostseason.currentSeries = undefined;
    nextPostseason.championTeamId = winnerTeamId;
    nextState.seasonPhase = 'OFFSEASON';
  }

  const nextDate = addDays(state.currentDate, 7);
  const medicalReports = updatePlayerHealth(nextState, action, prng, rules, nextDate);
  const replacementChecked = expireTemporaryForeignReplacements(nextState, nextDate);
  nextState.playerContracts = replacementChecked.playerContracts;
  nextState.organizationAssignments = replacementChecked.organizationAssignments;
  const temporaryReports = replacementChecked.reports.filter((report) =>
    report.id.startsWith('temporary-foreign-ended:'),
  );
  nextState.reports = [
    {
      id: `season-${state.season}-${completedSeries.round}-result`,
      category: 'RESULT',
      severity: 'ACTION',
      title: `${postseasonRoundName(completedSeries.round)} 종료`,
      body: `${teamShortName(nextState, winnerTeamId)}가 다음 단계로 진출${completedSeries.round === 'KOREAN_SERIES' ? '하며 우승을 확정' : ''}했습니다.`,
      gameGenerated: true,
    } satisfies GameGeneratedReport,
    ...finances.reports,
    ...temporaryReports,
    ...emergencyPromotionReports(nextState, emergencyPromotions),
    ...medicalReports,
  ].slice(0, 6);
  if (nextState.seasonPhase === 'OFFSEASON') finalizeGmSeason(nextState, rules, prng);
  nextState.currentDate = nextDate;
  nextState.week = state.week + 1;
  if (nextState.seasonPhase === 'OFFSEASON') {
    nextState.foreignNegotiations = buildOffseasonForeignNegotiations(nextState);
    nextState.offseason = createOffseasonState(nextState, prng);
  }
  nextState.rngState = prng.state;
  nextState.updatedAt = `${nextDate}T00:00:00.000Z`;
  return nextState;
}

function createPostseasonSeries(
  rule: PostseasonRoundRule,
  higherSeedTeamId: TeamId,
  lowerSeedTeamId: TeamId,
): PostseasonSeries {
  return {
    round: rule.round,
    higherSeedTeamId,
    lowerSeedTeamId,
    winsToAdvance: rule.winsToAdvance,
    maximumGames: rule.maximumGames,
    homePattern: [...rule.homePattern],
    higherSeedAdvancesOnWinOrDraw: rule.higherSeedAdvancesOnWinOrDraw ?? false,
    higherSeedWins: 0,
    lowerSeedWins: 0,
    draws: 0,
    games: [],
  };
}

function cloneSeries(series: PostseasonSeries): PostseasonSeries {
  return {
    ...series,
    homePattern: [...series.homePattern],
    games: series.games.map((game) => ({ ...game })),
  };
}

function simulatePostseasonGame(
  state: GameState,
  round: PostseasonRound,
  gameNumber: number,
  homeTeamId: TeamId,
  awayTeamId: TeamId,
  date: string,
  prng: SeededPrng,
): PostseasonGame {
  const rules = state.seasonRules;
  if (!rules) throw new Error('Postseason requires a season ruleset.');
  const game = simulateTeamGame(
    state,
    homeTeamId,
    awayTeamId,
    date,
    gameNumber - 1,
    prng,
    rules.game.postseasonMaximumInnings,
  );
  return {
    ...game,
    round,
    gameNumber,
    gameGenerated: true,
  };
}

function applyPostseasonResult(series: PostseasonSeries, game: PostseasonGame): void {
  const higherRuns = game.homeTeamId === series.higherSeedTeamId ? game.homeRuns : game.awayRuns;
  const lowerRuns = game.homeTeamId === series.lowerSeedTeamId ? game.homeRuns : game.awayRuns;
  if (higherRuns === lowerRuns) series.draws += 1;
  else if (higherRuns > lowerRuns) series.higherSeedWins += 1;
  else series.lowerSeedWins += 1;

  if (series.round === 'WILD_CARD') {
    if (higherRuns >= lowerRuns) series.winnerTeamId = series.higherSeedTeamId;
    else if (series.lowerSeedWins >= 2) series.winnerTeamId = series.lowerSeedTeamId;
    return;
  }
  if (series.higherSeedWins >= series.winsToAdvance) {
    series.winnerTeamId = series.higherSeedTeamId;
  } else if (series.lowerSeedWins >= series.winsToAdvance) {
    series.winnerTeamId = series.lowerSeedTeamId;
  }
}

function requireRoundRule(rules: KboSeasonRules, round: PostseasonRound): PostseasonRoundRule {
  const rule = rules.postseason.rounds.find((candidate) => candidate.round === round);
  if (!rule) throw new Error(`Missing postseason rule: ${round}`);
  return rule;
}

function rankTeamsForPostseason(teams: readonly TeamState[]): TeamState[] {
  return [...teams].sort(
    (a, b) =>
      winningPercentage(b) - winningPercentage(a) || b.wins - a.wins || a.id.localeCompare(b.id),
  );
}

function finalizeGmSeason(state: GameState, rules: KboSeasonRules, prng: SeededPrng): void {
  const career = state.career;
  if (!career?.currentContract || !state.postseason?.championTeamId) return;
  const standings = rankTeamsForPostseason(state.teams);
  const selectedTeam = requireTeam(state, state.selectedTeamId);
  const rank = standings.findIndex((team) => team.id === state.selectedTeamId) + 1;
  const postseasonFinish = gmPostseasonFinish(state, state.selectedTeamId);
  const expectedRank = { REBUILD: 8, CONTEND: 5, CHAMPIONSHIP: 2 }[
    career.currentContract.expectation
  ];
  const postseasonBonus = {
    MISSED: 0,
    WILD_CARD: 2,
    SEMI_PLAYOFF: 5,
    PLAYOFF: 9,
    RUNNER_UP: 15,
    CHAMPION: 25,
  }[postseasonFinish];
  const ownerEvaluation = clamp(50 + (expectedRank - rank) * 5 + postseasonBonus, 0, 100);
  const ownerConfidence = clamp(
    career.ownerConfidence + Math.round((ownerEvaluation - 50) / 2),
    0,
    100,
  );
  const reputation = clamp(career.reputation + Math.round((ownerEvaluation - 45) / 5), 0, 100);
  const history = [
    ...career.history,
    {
      season: state.season,
      teamId: state.selectedTeamId,
      regularSeasonRank: rank,
      wins: selectedTeam.wins,
      losses: selectedTeam.losses,
      draws: selectedTeam.draws,
      postseasonFinish,
      ownerEvaluation,
    },
  ];
  const goalMet = rank <= expectedRank;
  const confidenceDelta = ownerConfidence - career.ownerConfidence;
  state.reports = [
    {
      id: `season-${state.season}-owner-goal-result`,
      category: 'RESULT',
      severity: goalMet ? 'INFO' : 'ACTION',
      title: goalMet ? '구단주 시즌 목표 달성' : '구단주 시즌 목표 미달성',
      body: `${ownerGoalName(career.currentContract.expectation)} 기준 ${expectedRank}위 이내 목표에 ${rank}위로 ${goalMet ? '도달' : '미달'}했습니다. 구단주 신뢰 ${confidenceDelta >= 0 ? '+' : ''}${confidenceDelta}.`,
      gameGenerated: true,
    } satisfies GameGeneratedReport,
    ...state.reports,
  ].slice(0, 6);
  const contractExpired = state.season >= career.currentContract.endSeason;
  const dismissed = ownerConfidence < rules.career.dismissalConfidenceThreshold;
  if (contractExpired || dismissed) {
    state.career = {
      ...career,
      employmentStatus: 'FREE_AGENT',
      reputation,
      ownerConfidence,
      currentContract: undefined,
      history,
      jobOffers: buildGmJobOffers(state, rules, reputation, dismissed, prng),
    };
    state.reports = [
      {
        id: `season-${state.season}-gm-market`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: dismissed ? '구단과 계약 종료' : '단장 계약 만료 · 오퍼 도착',
        body: dismissed
          ? '구단주 평가에 따라 현 계약이 종료됐습니다. 다른 구단의 제안을 검토해 커리어를 이어가세요.'
          : '현 구단 재계약과 타 구단 제안을 포함한 단장 채용 시장이 열렸습니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6);
  } else {
    state.career = {
      ...career,
      reputation,
      ownerConfidence,
      history,
      jobOffers: [],
    };
  }
}

function ownerGoalName(goal: GmContract['expectation']): string {
  return {
    REBUILD: '육성 우선',
    CONTEND: '가을야구',
    CHAMPIONSHIP: '우승 도전',
  }[goal];
}

function buildGmJobOffers(
  state: GameState,
  rules: KboSeasonRules,
  reputation: number,
  dismissed: boolean,
  prng: SeededPrng,
): GmJobOffer[] {
  const standings = rankTeamsForPostseason(state.teams);
  const candidates = standings.map((team) => team.id);
  const selected: TeamId[] = [];
  if (!dismissed) selected.push(state.selectedTeamId);
  const targetCount = rules.career.externalOfferCount + (dismissed ? 0 : 1);
  while (selected.length < Math.min(targetCount, candidates.length)) {
    const candidate = candidates[prng.nextInt(0, candidates.length)];
    if (!selected.includes(candidate)) selected.push(candidate);
  }
  return selected.map((teamId, index) => {
    const rank = standings.findIndex((team) => team.id === teamId) + 1;
    const startSeason = state.season + 1;
    const years = 2 + prng.nextInt(0, 3);
    return {
      id: `gm-offer-${startSeason}-${teamId}-${index + 1}`,
      teamId,
      startSeason,
      endSeason: startSeason + years - 1,
      annualSalaryMillionsKrw: 180 + reputation * 4 + prng.nextInt(0, 121),
      expectation: rank <= 3 ? 'CHAMPIONSHIP' : rank <= 7 ? 'CONTEND' : 'REBUILD',
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
      offeredAfterSeason: state.season,
      expiresBeforeSeason: startSeason,
    };
  });
}

function gmPostseasonFinish(
  state: GameState,
  teamId: TeamId,
): 'MISSED' | 'WILD_CARD' | 'SEMI_PLAYOFF' | 'PLAYOFF' | 'RUNNER_UP' | 'CHAMPION' {
  if (state.postseason?.championTeamId === teamId) return 'CHAMPION';
  const completed = state.postseason?.completedSeries ?? [];
  const koreanSeries = completed.find((series) => series.round === 'KOREAN_SERIES');
  if (
    koreanSeries &&
    (koreanSeries.higherSeedTeamId === teamId || koreanSeries.lowerSeedTeamId === teamId)
  ) {
    return 'RUNNER_UP';
  }
  const latest = [...completed]
    .reverse()
    .find((series) => series.higherSeedTeamId === teamId || series.lowerSeedTeamId === teamId);
  if (!latest) return 'MISSED';
  if (latest.round === 'WILD_CARD') return 'WILD_CARD';
  if (latest.round === 'SEMI_PLAYOFF') return 'SEMI_PLAYOFF';
  if (latest.round === 'PLAYOFF') return 'PLAYOFF';
  return 'RUNNER_UP';
}

function postseasonRoundName(round: PostseasonRound): string {
  return {
    WILD_CARD: '와일드카드 결정전',
    SEMI_PLAYOFF: '준플레이오프',
    PLAYOFF: '플레이오프',
    KOREAN_SERIES: '한국시리즈',
  }[round];
}

function teamShortName(state: GameState, teamId: TeamId): string {
  return requireTeam(state, teamId).shortName;
}

function applyWeeklyAction(team: TeamState, action: WeeklyActionId): void {
  switch (action) {
    case 'SCOUT':
      team.fanTrust = clamp(team.fanTrust + 1, 0, 100);
      break;
    case 'DEVELOP':
      team.developmentFocus = clamp(team.developmentFocus + 4, 0, 100);
      break;
    case 'RECOVER':
      team.medicalReadiness = clamp(team.medicalReadiness + 4, 0, 100);
      break;
    case 'ALIGN':
      team.managerTrust = clamp(team.managerTrust + 4, 0, 100);
      break;
  }
}

function roundRobinPairs(teamIds: readonly TeamId[], round: number): [TeamId, TeamId][] {
  if (teamIds.length % 2 !== 0) {
    throw new Error('Round-robin scheduling requires an even team count.');
  }
  const fixed = teamIds[0];
  const rotating = teamIds.slice(1);
  const offset = round % rotating.length;
  const ordered = [fixed, ...rotating.slice(offset), ...rotating.slice(0, offset)];
  const pairs: [TeamId, TeamId][] = [];
  for (let index = 0; index < ordered.length / 2; index += 1) {
    pairs.push([ordered[index], ordered[ordered.length - 1 - index]]);
  }
  return pairs;
}

function simulateTeamGame(
  state: GameState,
  homeTeamId: TeamId,
  awayTeamId: TeamId,
  date: string,
  rotationSlot: number,
  prng: SeededPrng,
  maximumInnings: number,
): SimulatedGame {
  const ratings = state.truePlayerRatings;
  const rules = state.seasonRules;
  if (!ratings || !rules) throw new Error('선수 능력치와 연도별 경기 규칙이 필요합니다.');
  const assignments = state.organizationAssignments ?? [];
  const health = state.playerHealth ?? [];
  const homeBasePlan = buildManagerGamePlan({
    teamId: homeTeamId,
    rotationSlot,
    ratings,
    assignments,
    health,
  });
  const awayBasePlan = buildManagerGamePlan({
    teamId: awayTeamId,
    rotationSlot,
    ratings,
    assignments,
    health,
  });
  const activeDirectives = (state.managerDirectives ?? []).filter(
    (directive) => directive.season === state.season && directive.week === state.week,
  );
  const homePlan = applyManagerDirectivesToPlan({
    plan: homeBasePlan,
    directives: activeDirectives,
    ratings,
  });
  const awayPlan = applyManagerDirectivesToPlan({
    plan: awayBasePlan,
    directives: activeDirectives,
    ratings,
  });
  return simulateRatingBasedGame({
    date,
    homeTeamId,
    awayTeamId,
    homePlan,
    awayPlan,
    ratings,
    health,
    regulationInnings: rules.game.regulationInnings,
    maximumInnings,
    random: prng,
  });
}

function ensurePlayableRosters(state: GameState): number {
  if (!state.truePlayerRatings || !state.organizationAssignments) return 0;
  const assignments = state.organizationAssignments.map((assignment) => ({ ...assignment }));
  const assignmentByPlayer = new Map(
    assignments.map((assignment) => [assignment.playerId, assignment]),
  );
  const healthByPlayer = new Map(
    state.playerHealth?.map((health) => [health.playerId, health]) ?? [],
  );
  let selectedPromotions = 0;
  for (const team of state.teams) {
    const available = (rating: PlayerTrueRating) => {
      const health = healthByPlayer.get(rating.playerId);
      return !health || ['AVAILABLE', 'DAY_TO_DAY'].includes(health.availability);
    };
    const active = state.truePlayerRatings.filter((rating) => {
      const level = assignmentByPlayer.get(rating.playerId)?.level;
      return (
        rating.teamId === team.id &&
        (level === 'REGISTERED' || level === 'KBO_ACTIVE') &&
        available(rating)
      );
    });
    const reserves = state.truePlayerRatings
      .filter((rating) => {
        const level = assignmentByPlayer.get(rating.playerId)?.level;
        return (
          rating.teamId === team.id &&
          (level === 'FUTURES' || level === 'KBO_INACTIVE' || level === 'DEVELOPMENT') &&
          available(rating)
        );
      })
      .sort(
        (left, right) =>
          right.overall - left.overall || left.playerId.localeCompare(right.playerId),
      );
    const promoted = new Set<PlayerId>();
    const activeHitters = active.filter((rating) => rating.position !== 'PITCHER');
    const activePitchers = active.filter((rating) => rating.position === 'PITCHER');
    if (!activeHitters.some((rating) => rating.position === 'CATCHER')) {
      const catcher = reserves.find((rating) => rating.position === 'CATCHER');
      if (catcher) promoted.add(catcher.playerId);
    }
    for (const hitter of reserves.filter((rating) => rating.position !== 'PITCHER')) {
      if (
        activeHitters.length +
          [...promoted].filter((playerId) => {
            const rating = state.truePlayerRatings?.find((entry) => entry.playerId === playerId);
            return rating?.position !== 'PITCHER';
          }).length >=
        9
      )
        break;
      promoted.add(hitter.playerId);
    }
    for (const pitcher of reserves.filter((rating) => rating.position === 'PITCHER')) {
      if (
        activePitchers.length +
          [...promoted].filter((playerId) => {
            const rating = state.truePlayerRatings?.find((entry) => entry.playerId === playerId);
            return rating?.position === 'PITCHER';
          }).length >=
        5
      )
        break;
      promoted.add(pitcher.playerId);
    }
    for (const playerId of promoted) {
      const assignment = assignmentByPlayer.get(playerId);
      if (!assignment) continue;
      assignment.level = 'KBO_ACTIVE';
      assignment.effectiveDate = state.currentDate;
      assignment.sourceStatus = 'GAME_GENERATED';
      assignment.gameGenerated = true;
      if (team.id === state.selectedTeamId) selectedPromotions += 1;
    }
  }
  state.organizationAssignments = assignments;
  return selectedPromotions;
}

function emergencyPromotionReports(
  state: GameState,
  selectedPromotions: number,
): GameGeneratedReport[] {
  if (selectedPromotions === 0) return [];
  return [
    {
      id: `emergency-promotions:${state.season}:${state.week}`,
      category: 'ROSTER',
      severity: 'ACTION',
      title: `부상 대체 긴급 콜업 ${selectedPromotions}명`,
      body: '출전 가능한 포수·야수·투수 최소 인원을 확보하기 위해 퓨처스 선수들을 긴급 등록했습니다.',
      gameGenerated: true,
    },
  ];
}

function recordRegularSeasonResult(home: TeamState, away: TeamState, game: SimulatedGame): void {
  if (game.homeRuns === game.awayRuns) {
    home.draws += 1;
    away.draws += 1;
  } else if (game.homeRuns > game.awayRuns) {
    home.wins += 1;
    away.losses += 1;
  } else {
    away.wins += 1;
    home.losses += 1;
  }
  home.games += 1;
  away.games += 1;
}

function buildReports(state: GameState, action: WeeklyActionId): GameGeneratedReport[] {
  const selectedGames = state.lastWeekGames.filter(
    (game) => game.homeTeamId === state.selectedTeamId || game.awayTeamId === state.selectedTeamId,
  );
  let wins = 0;
  let losses = 0;
  let draws = 0;
  for (const game of selectedGames) {
    const selectedRuns = game.homeTeamId === state.selectedTeamId ? game.homeRuns : game.awayRuns;
    const opponentRuns = game.homeTeamId === state.selectedTeamId ? game.awayRuns : game.homeRuns;
    if (selectedRuns > opponentRuns) wins += 1;
    else if (selectedRuns < opponentRuns) losses += 1;
    else draws += 1;
  }

  const actionCopy: Record<WeeklyActionId, GameGeneratedReport> = {
    SCOUT: {
      id: `week-${state.week}-scout`,
      category: 'ROSTER',
      severity: 'INFO',
      title: '시장 점검 보고 도착',
      body: '스카우트팀이 외부 후보군을 정리했습니다. 실제 후보 평가는 선수 데이터팩 연결 후 표시됩니다.',
      gameGenerated: true,
    },
    DEVELOP: {
      id: `week-${state.week}-develop`,
      category: 'DEVELOPMENT',
      severity: 'WATCH',
      title: '퓨처스 육성 우선순위 상향',
      body: '육성 조직의 주간 집중도가 높아졌습니다. 검증된 퓨처스 명단 연결 전까지 인물 평가는 생성하지 않습니다.',
      gameGenerated: true,
    },
    RECOVER: {
      id: `week-${state.week}-recover`,
      category: 'MEDICAL',
      severity: 'INFO',
      title: '회복 중심 운영 완료',
      body: '의료·퍼포먼스 준비도가 개선됐고 선수 피로와 게임 생성 부상의 회복이 빨라졌습니다. 현재 상태는 선수 카드에 반영됩니다.',
      gameGenerated: true,
    },
    ALIGN: {
      id: `week-${state.week}-align`,
      category: 'ROSTER',
      severity: 'INFO',
      title: '감독과 주간 방향 합의',
      body: '현장과 프런트의 신뢰가 개선됐습니다. 라인업과 경기 운용의 최종 권한은 감독에게 유지됩니다.',
      gameGenerated: true,
    },
  };

  return [
    {
      id: `week-${state.week}-result`,
      category: 'RESULT',
      severity: losses > wins ? 'ACTION' : 'INFO',
      title: `지난주 ${wins}승 ${draws}무 ${losses}패`,
      body:
        selectedGames.length === 0
          ? '정규시즌 일정을 모두 마쳐 이번 주 경기가 없었습니다.'
          : losses > wins
            ? '성적 반등을 위한 조직 점검이 필요합니다.'
            : '현재 흐름을 유지하면서 다음 주 위험 신호를 확인하세요.',
      gameGenerated: true,
    },
    actionCopy[action],
  ];
}

function winningPercentage(team: Pick<TeamState, 'wins' | 'losses'>): number {
  const decisions = team.wins + team.losses;
  return decisions === 0 ? 0.5 : team.wins / decisions;
}

function requireTeam(state: GameState, teamId: TeamId): TeamState {
  const team = state.teams.find((candidate) => candidate.id === teamId);
  if (!team) throw new Error(`Team not found: ${teamId}`);
  return team;
}

function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function organizationLevelName(level: OrganizationLevel): string {
  return {
    REGISTERED: '등록 풀',
    KBO_ACTIVE: '1군',
    KBO_INACTIVE: '1군 비활성',
    FUTURES: '퓨처스',
    DEVELOPMENT: '육성군',
    REHAB: '재활군',
    MILITARY: '군보류',
    OVERSEAS: '해외',
    FREE_AGENT: 'FA',
  }[level];
}
