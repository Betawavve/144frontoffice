import {
  askingAnnualSalaryMillionsKrw,
  createPlayerContractProfile,
  evaluatePlayerContractOffer,
  expectedRole,
} from '@fo144/contracts';
import type {
  ContractRole,
  ForeignPlayerCategory,
  ForeignScoutCandidate,
  GameGeneratedReport,
  GameState,
  GeneratedPlayerIdentity,
  PlayerContract,
  PlayerContractOffer,
  PlayerContractProfile,
  PlayerHealthState,
  PlayerId,
  PlayerSimulationSeed,
  PlayerTrueRating,
} from '@fo144/domain';
import { generatePlayerTrueRating } from '@fo144/ratings';
import { generateScoutingReport } from '@fo144/scouting';
import { SeededPrng } from './prng';

const FOREIGN_GIVEN_NAMES = [
  '마테오',
  '루이스',
  '에릭',
  '다니엘',
  '알렉스',
  '라파엘',
  '노아',
  '카를로스',
] as const;
const FOREIGN_FAMILY_NAMES = [
  '리베라',
  '로드리게스',
  '윌슨',
  '마르티네스',
  '가르시아',
  '브라운',
  '존슨',
  '로페스',
] as const;

export interface ForeignMarketScoutingOptions {
  readonly replacementForPlayerId?: PlayerId;
  readonly temporaryWeeks?: number;
}

export function submitForeignRenewalOffer(
  state: GameState,
  playerId: PlayerId,
  annualSalaryMillionsKrw: number,
): GameState {
  if (state.seasonPhase !== 'OFFSEASON') {
    throw new Error('외국인 재계약 협상은 스토브리그에서 진행합니다.');
  }
  if (!Number.isFinite(annualSalaryMillionsKrw) || annualSalaryMillionsKrw <= 0) {
    throw new Error('재계약 연봉은 0보다 커야 합니다.');
  }
  const negotiations = state.foreignNegotiations ?? [];
  const negotiation = negotiations.find(
    (entry) => entry.playerId === playerId && entry.teamId === state.selectedTeamId,
  );
  if (!negotiation) throw new Error('우리 구단의 외국인 재계약 대상이 아닙니다.');
  if (['RE_SIGNED', 'WALKED_AWAY', 'RELEASED'].includes(negotiation.status)) {
    throw new Error('이미 협상이 종료된 선수입니다.');
  }
  assertForeignSlotAvailable(state, negotiation.category, state.season + 1);
  const rating = requirePlayerRating(state, playerId);
  const profile = requireContractProfile(state, playerId);
  const attempt = negotiation.attempts + 1;
  const offer = createPlayerOffer({
    state,
    playerId,
    type: 'FOREIGN_RENEWAL',
    annualSalaryMillionsKrw,
    promisedRole: expectedRole(rating),
    attempt,
  });
  const random = SeededPrng.restore(state.rngState);
  const decision = evaluatePlayerContractOffer({
    offer,
    rating,
    profile,
    category: negotiation.category,
    random,
    decidedDate: state.currentDate,
  });
  const status = decision.accepted ? 'RE_SIGNED' : attempt >= 3 ? 'WALKED_AWAY' : 'REJECTED';
  const renewedContract: PlayerContract | undefined = decision.accepted
    ? {
        id: `player-contract:${state.season + 1}:${playerId}:foreign-renewal`,
        playerId,
        teamId: state.selectedTeamId,
        kind: negotiation.category,
        startSeason: state.season + 1,
        endSeason: state.season + 1,
        annualSalaryMillionsKrw,
        promisedRole: offer.promisedRole,
        status: 'ACTIVE',
        sourceStatus: 'GAME_GENERATED',
        gameGenerated: true,
      }
    : undefined;
  const title = decision.accepted
    ? '외국인 선수 재계약 합의'
    : status === 'WALKED_AWAY'
      ? '외국인 선수 협상 최종 결렬'
      : '외국인 선수 재계약 제안 거절';
  const body = decision.accepted
    ? `연봉 ${formatMillionsKrw(annualSalaryMillionsKrw)} 조건을 수락했습니다. 다음 시즌 외국인 슬롯에 반영됩니다.`
    : `${formatMillionsKrw(annualSalaryMillionsKrw)} 제안을 거절했습니다. ${decision.reasons.join(' · ')}`;

  return {
    ...state,
    rngState: random.state,
    playerContracts: [
      ...(state.playerContracts ?? []).map((contract) =>
        decision.accepted && contract.playerId === playerId && contract.status === 'ACTIVE'
          ? { ...contract, status: 'EXPIRED' as const }
          : contract,
      ),
      ...(renewedContract ? [renewedContract] : []),
    ],
    contractOffers: [...(state.contractOffers ?? []), offer],
    contractDecisions: [...(state.contractDecisions ?? []), decision],
    foreignNegotiations: negotiations.map((entry) =>
      entry.playerId === playerId
        ? { ...entry, attempts: attempt, status, lastOfferId: offer.id }
        : entry,
    ),
    reports: [
      {
        id: `foreign-renewal:${offer.id}`,
        category: 'ROSTER',
        severity: decision.accepted ? 'INFO' : 'ACTION',
        title,
        body,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
    updatedAt: `${state.currentDate}T00:00:00.000Z`,
  };
}

export function releaseForeignPlayer(state: GameState, playerId: PlayerId): GameState {
  if (state.seasonPhase === 'POSTSEASON') {
    throw new Error('가을야구 진행 중에는 외국인 선수 교체를 확정할 수 없습니다.');
  }
  const negotiation = state.foreignNegotiations?.find(
    (entry) => entry.playerId === playerId && entry.teamId === state.selectedTeamId,
  );
  if (!negotiation) throw new Error('우리 구단의 외국인 선수가 아닙니다.');
  return {
    ...state,
    foreignNegotiations: state.foreignNegotiations?.map((entry) =>
      entry.playerId === playerId ? { ...entry, status: 'RELEASED' as const } : entry,
    ),
    playerContracts: state.playerContracts?.map((contract) =>
      contract.playerId === playerId && contract.status === 'ACTIVE'
        ? { ...contract, status: 'RELEASED' as const }
        : contract,
    ),
    organizationAssignments: state.organizationAssignments?.map((assignment) =>
      assignment.playerId === playerId
        ? {
            ...assignment,
            level: 'OVERSEAS' as const,
            effectiveDate: state.currentDate,
            sourceStatus: 'GAME_GENERATED' as const,
            gameGenerated: true,
          }
        : assignment,
    ),
    reports: [
      {
        id: `foreign-release:${state.season}:${playerId}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: '외국인 선수와 결별',
        body:
          state.seasonPhase === 'OFFSEASON'
            ? '재계약을 진행하지 않고 신규 외국인 시장을 탐색합니다.'
            : '기존 계약과 1군 분류를 종료하고 시즌 중 교체 외국인 슬롯을 열었습니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

export function scoutForeignPlayerMarket(
  state: GameState,
  category: ForeignPlayerCategory = 'STANDARD_FOREIGN',
  preferredPosition?: PlayerSimulationSeed['position'],
  options: ForeignMarketScoutingOptions = {},
): GameState {
  if (state.seasonPhase === 'POSTSEASON') {
    throw new Error('가을야구 진행 중에는 신규 외국인 현장 스카우팅을 시작할 수 없습니다.');
  }
  const random = SeededPrng.restore(state.rngState);
  const round = Math.floor((state.foreignScoutCandidates?.length ?? 0) / 3) + 1;
  const candidates = Array.from({ length: 3 }, (_, index) =>
    generateForeignScoutCandidate(
      state,
      category,
      preferredPosition,
      round,
      index,
      random,
      options,
    ),
  );
  const temporary = Boolean(options.replacementForPlayerId);
  return {
    ...state,
    rngState: random.state,
    foreignScoutCandidates: [...(state.foreignScoutCandidates ?? []), ...candidates],
    reports: [
      {
        id: `foreign-scout:${state.season}:${state.week}:${round}`,
        category: 'ROSTER',
        severity: 'INFO',
        title: temporary ? '6주 대체 외국인 후보 3명 도착' : '신규 외국인 후보 3명 도착',
        body: temporary
          ? '부상 선수를 방출하지 않고 복귀 전까지 기용할 단기 대체 후보 보고서입니다. 수치는 게임 생성 스카우팅 범위입니다.'
          : '스카우트팀이 계약 가능성과 요구액을 포함한 1차 보고서를 제출했습니다. 수치는 게임 생성 스카우팅 범위입니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
    updatedAt: `${state.currentDate}T00:00:00.000Z`,
  };
}

export function submitScoutedForeignOffer(
  state: GameState,
  candidateId: string,
  annualSalaryMillionsKrw: number,
): GameState {
  if (!Number.isFinite(annualSalaryMillionsKrw) || annualSalaryMillionsKrw <= 0) {
    throw new Error('외국인 계약 연봉은 0보다 커야 합니다.');
  }
  const candidate = state.foreignScoutCandidates?.find((entry) => entry.id === candidateId);
  if (!candidate || candidate.targetTeamId !== state.selectedTeamId) {
    throw new Error('우리 구단이 조사한 외국인 후보가 아닙니다.');
  }
  if (['SIGNED', 'UNAVAILABLE'].includes(candidate.status)) {
    throw new Error('더 이상 협상할 수 없는 후보입니다.');
  }
  const contractSeason = state.seasonPhase === 'OFFSEASON' ? state.season + 1 : state.season;
  if (candidate.replacementForPlayerId) {
    assertTemporaryReplacementEligible(state, candidate);
  } else {
    assertForeignSlotAvailable(state, candidate.category, contractSeason);
  }
  const attempt = candidate.attempts + 1;
  const offer = createPlayerOffer({
    state,
    playerId: candidate.playerId,
    type: candidate.replacementForPlayerId ? 'TEMP_FOREIGN' : 'FOREIGN_NEW',
    annualSalaryMillionsKrw,
    promisedRole: expectedRole(candidate.hiddenRating),
    attempt,
  });
  const random = SeededPrng.restore(state.rngState);
  const decision = evaluatePlayerContractOffer({
    offer,
    rating: candidate.hiddenRating,
    profile: candidate.contractProfile,
    category: candidate.category,
    random,
    decidedDate: state.currentDate,
  });
  const candidateStatus = decision.accepted ? 'SIGNED' : attempt >= 3 ? 'UNAVAILABLE' : 'REJECTED';
  const generatedPlayer: GeneratedPlayerIdentity | undefined = decision.accepted
    ? {
        playerId: candidate.playerId,
        displayName: candidate.displayName,
        teamId: state.selectedTeamId,
        position: candidate.position,
        foreignCategory: candidate.category,
        sourceStatus: 'GAME_GENERATED',
        gameGenerated: true,
      }
    : undefined;
  const newContract: PlayerContract | undefined = decision.accepted
    ? {
        id: `player-contract:${contractSeason}:${candidate.playerId}:foreign-new`,
        playerId: candidate.playerId,
        teamId: state.selectedTeamId,
        kind: candidate.category,
        startSeason: contractSeason,
        endSeason: contractSeason,
        annualSalaryMillionsKrw,
        promisedRole: offer.promisedRole,
        temporaryReplacementForPlayerId: candidate.replacementForPlayerId,
        temporaryEndDate: candidate.temporaryWeeks
          ? addDays(state.currentDate, candidate.temporaryWeeks * 7)
          : undefined,
        status: 'ACTIVE',
        sourceStatus: 'GAME_GENERATED',
        gameGenerated: true,
      }
    : undefined;
  const newPlayerSeed: PlayerSimulationSeed = {
    playerId: candidate.playerId,
    teamId: state.selectedTeamId,
    position: candidate.position,
    displayName: candidate.displayName,
    foreignCategory: candidate.category,
  };

  return {
    ...state,
    rngState: random.state,
    contractOffers: [...(state.contractOffers ?? []), offer],
    contractDecisions: [...(state.contractDecisions ?? []), decision],
    foreignScoutCandidates: state.foreignScoutCandidates?.map((entry) =>
      entry.id === candidate.id ? { ...entry, status: candidateStatus, attempts: attempt } : entry,
    ),
    generatedPlayers: [
      ...(state.generatedPlayers ?? []),
      ...(generatedPlayer ? [generatedPlayer] : []),
    ],
    truePlayerRatings: [
      ...(state.truePlayerRatings ?? []),
      ...(decision.accepted ? [candidate.hiddenRating] : []),
    ],
    scoutingReports: [
      ...(state.scoutingReports ?? []),
      ...(decision.accepted ? [candidate.scoutingReport] : []),
    ],
    playerContractProfiles: [
      ...(state.playerContractProfiles ?? []),
      ...(decision.accepted ? [candidate.contractProfile] : []),
    ],
    playerContracts: [...(state.playerContracts ?? []), ...(newContract ? [newContract] : [])],
    organizationAssignments: [
      ...(state.organizationAssignments ?? []).map((assignment) =>
        decision.accepted && assignment.playerId === candidate.replacementForPlayerId
          ? {
              ...assignment,
              level: 'REHAB' as const,
              effectiveDate: state.currentDate,
              sourceStatus: 'GAME_GENERATED' as const,
              gameGenerated: true,
            }
          : assignment,
      ),
      ...(decision.accepted
        ? [
            {
              playerId: candidate.playerId,
              teamId: state.selectedTeamId,
              level: candidate.replacementForPlayerId
                ? ('KBO_ACTIVE' as const)
                : ('REGISTERED' as const),
              effectiveDate: state.currentDate,
              sourceStatus: 'GAME_GENERATED' as const,
              gameGenerated: true,
            },
          ]
        : []),
    ],
    playerHealth: [
      ...(state.playerHealth ?? []),
      ...(decision.accepted ? [createHealthyPlayer(newPlayerSeed, state.currentDate)] : []),
    ],
    reports: [
      {
        id: `foreign-candidate-offer:${offer.id}`,
        category: 'ROSTER',
        severity: decision.accepted ? 'INFO' : 'ACTION',
        title: decision.accepted
          ? candidate.replacementForPlayerId
            ? '6주 대체 외국인 계약 합의'
            : '신규 외국인 계약 합의'
          : '신규 외국인 제안 거절',
        body: decision.accepted
          ? `${candidate.displayName} 선수가 ${formatMillionsKrw(annualSalaryMillionsKrw)} 제안을 수락했습니다.${candidate.replacementForPlayerId ? ' 원선수 계약과 외국인 슬롯은 유지됩니다.' : ''}`
          : `${candidate.displayName} 선수가 제안을 거절했습니다. ${decision.reasons.join(' · ')}`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
    updatedAt: `${state.currentDate}T00:00:00.000Z`,
  };
}

function generateForeignScoutCandidate(
  state: GameState,
  category: ForeignPlayerCategory,
  preferredPosition: PlayerSimulationSeed['position'] | undefined,
  round: number,
  index: number,
  random: SeededPrng,
  options: ForeignMarketScoutingOptions,
): ForeignScoutCandidate {
  const playerId =
    `generated-foreign:${state.season}:${state.selectedTeamId}:${round}:${index}` as PlayerId;
  const displayName = `${FOREIGN_GIVEN_NAMES[random.nextInt(0, FOREIGN_GIVEN_NAMES.length)]} ${FOREIGN_FAMILY_NAMES[random.nextInt(0, FOREIGN_FAMILY_NAMES.length)]}`;
  const positionPool: readonly PlayerSimulationSeed['position'][] = [
    'PITCHER',
    'PITCHER',
    'PITCHER',
    'INFIELDER',
    'OUTFIELDER',
    'CATCHER',
  ];
  const position = preferredPosition ?? positionPool[random.nextInt(0, positionPool.length)];
  const seed: PlayerSimulationSeed = {
    playerId,
    teamId: state.selectedTeamId,
    position,
    displayName,
    foreignCategory: category,
    contractProfileOverride: {
      salarySensitivity: random.nextInt(35, 96),
      roleImportance: random.nextInt(40, 91),
      securityPreference: random.nextInt(25, 81),
      teamAffinityOverrides: { [state.selectedTeamId]: random.nextInt(30, 71) },
      basisLabel: '신규 외국인 시장 게임 생성 성향',
    },
  };
  const hiddenRating = generatePlayerTrueRating(seed, random);
  const contractProfile = createPlayerContractProfile(
    seed,
    state.teams.map((team) => team.id),
    random,
  );
  const scoutingReport = generateScoutingReport(
    hiddenRating,
    {
      organizationId: state.selectedTeamId,
      observedAt: state.currentDate,
      observationLevel: 'LIVE_SHORT',
      evaluatorAbility: 58,
      familiarity: 20,
      observationCount: 3,
      systematicBias: random.nextInt(-4, 5),
    },
    random,
  );
  return {
    id: `foreign-candidate:${state.season}:${state.selectedTeamId}:${round}:${index}`,
    playerId,
    displayName,
    targetTeamId: state.selectedTeamId,
    position,
    category,
    hiddenRating,
    scoutingReport,
    contractProfile,
    askingAnnualSalaryMillionsKrw: askingAnnualSalaryMillionsKrw({
      rating: hiddenRating,
      profile: contractProfile,
      teamId: state.selectedTeamId,
      years: 1,
      category,
    }),
    replacementForPlayerId: options.replacementForPlayerId,
    temporaryWeeks: options.replacementForPlayerId ? (options.temporaryWeeks ?? 6) : undefined,
    status: 'SCOUTED',
    attempts: 0,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

export function expireTemporaryForeignReplacements(state: GameState, asOfDate: string): GameState {
  const activeTemporaryContracts = (state.playerContracts ?? []).filter(
    (contract) =>
      contract.status === 'ACTIVE' &&
      contract.temporaryReplacementForPlayerId &&
      contract.temporaryEndDate,
  );
  const expiring = activeTemporaryContracts.filter((contract) => {
    const targetHealth = state.playerHealth?.find(
      (health) => health.playerId === contract.temporaryReplacementForPlayerId,
    );
    return (
      targetHealth?.availability === 'AVAILABLE' || asOfDate >= (contract.temporaryEndDate ?? '')
    );
  });
  if (expiring.length === 0) return state;
  const expiringIds = new Set(expiring.map((contract) => contract.playerId));
  return {
    ...state,
    playerContracts: state.playerContracts?.map((contract) =>
      expiringIds.has(contract.playerId) && contract.status === 'ACTIVE'
        ? { ...contract, status: 'EXPIRED' as const }
        : contract,
    ),
    organizationAssignments: state.organizationAssignments?.map((assignment) =>
      expiringIds.has(assignment.playerId)
        ? {
            ...assignment,
            level: 'OVERSEAS' as const,
            effectiveDate: asOfDate,
            sourceStatus: 'GAME_GENERATED' as const,
            gameGenerated: true,
          }
        : assignment,
    ),
    reports: [
      {
        id: `temporary-foreign-ended:${state.season}:${state.week}:${asOfDate}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: '대체 외국인 단기 계약 종료',
        body: `6주 대체 외국인 ${expiring.length}명의 계약이 종료됐습니다. 원선수는 의료진 확인 뒤 복귀 절차를 진행합니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

function createPlayerOffer(input: {
  readonly state: GameState;
  readonly playerId: PlayerId;
  readonly type: PlayerContractOffer['type'];
  readonly annualSalaryMillionsKrw: number;
  readonly promisedRole: ContractRole;
  readonly attempt: number;
}): PlayerContractOffer {
  return {
    id: `player-offer:${input.state.season}:${input.state.week}:${input.type}:${input.playerId}:${input.attempt}`,
    playerId: input.playerId,
    teamId: input.state.selectedTeamId,
    type: input.type,
    offeredSeason: input.state.season,
    years: 1,
    annualSalaryMillionsKrw: Math.round(input.annualSalaryMillionsKrw),
    promisedRole: input.promisedRole,
    createdDate: input.state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

function requirePlayerRating(state: GameState, playerId: PlayerId): PlayerTrueRating {
  const rating = state.truePlayerRatings?.find((entry) => entry.playerId === playerId);
  if (!rating) throw new Error(`Missing hidden player rating: ${playerId}`);
  return rating;
}

function requireContractProfile(state: GameState, playerId: PlayerId): PlayerContractProfile {
  const profile = state.playerContractProfiles?.find((entry) => entry.playerId === playerId);
  if (!profile) throw new Error(`Missing game-generated player contract profile: ${playerId}`);
  return profile;
}

function assertForeignSlotAvailable(
  state: GameState,
  category: ForeignPlayerCategory,
  contractSeason: number,
): void {
  const rules = state.seasonRules;
  if (!rules) throw new Error('외국인 슬롯 확인에 연도별 규칙이 필요합니다.');
  const capacity =
    category === 'STANDARD_FOREIGN'
      ? rules.roster.standardForeignPlayersPerTeam
      : rules.roster.asianQuotaPlayersPerTeam;
  const occupied = (state.playerContracts ?? []).filter(
    (contract) =>
      contract.teamId === state.selectedTeamId &&
      contract.kind === category &&
      contract.status === 'ACTIVE' &&
      contract.startSeason <= contractSeason &&
      contract.endSeason >= contractSeason,
  ).length;
  if (occupied >= capacity) {
    throw new Error(
      category === 'STANDARD_FOREIGN'
        ? '다음 시즌 일반 외국인 선수 3개 슬롯이 모두 찼습니다.'
        : '다음 시즌 아시아쿼터 1개 슬롯이 이미 찼습니다.',
    );
  }
}

function assertTemporaryReplacementEligible(
  state: GameState,
  candidate: ForeignScoutCandidate,
): void {
  if (state.seasonPhase !== 'REGULAR_SEASON') {
    throw new Error('6주 대체 외국인은 정규시즌 장기 부상 대응 때만 계약할 수 있습니다.');
  }
  const targetPlayerId = candidate.replacementForPlayerId;
  const targetContract = state.playerContracts?.find(
    (contract) =>
      contract.playerId === targetPlayerId &&
      contract.teamId === state.selectedTeamId &&
      contract.kind === candidate.category &&
      contract.status === 'ACTIVE',
  );
  const targetHealth = state.playerHealth?.find((health) => health.playerId === targetPlayerId);
  if (
    !targetContract ||
    !targetHealth ||
    !['INJURED', 'REHAB'].includes(targetHealth.availability)
  ) {
    throw new Error('장기 부상 중인 원 외국인 선수가 없어 대체 계약을 진행할 수 없습니다.');
  }
  const alreadyCovered = state.playerContracts?.some(
    (contract) =>
      contract.status === 'ACTIVE' && contract.temporaryReplacementForPlayerId === targetPlayerId,
  );
  if (alreadyCovered) throw new Error('이 선수의 6주 대체 외국인 계약이 이미 진행 중입니다.');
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

function formatMillionsKrw(value: number): string {
  return `${(value / 100).toFixed(1)}억원`;
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
