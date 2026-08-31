import type {
  ContractRole,
  ForeignPlayerCategory,
  PlayerContract,
  PlayerContractDecision,
  PlayerContractOffer,
  PlayerContractProfile,
  PlayerContractProfileOverride,
  PlayerSimulationSeed,
  PlayerTrueRating,
  RandomSource,
  TeamId,
} from '@fo144/domain';

export const CONTRACTS_PACKAGE = '@fo144/contracts' as const;

export function createPlayerContractProfile(
  player: PlayerSimulationSeed,
  teamIds: readonly TeamId[],
  random: RandomSource,
  override: PlayerContractProfileOverride | undefined = player.contractProfileOverride,
): PlayerContractProfile {
  if (teamIds.length === 0) throw new Error('계약 성향을 만들려면 리그 구단이 필요합니다.');
  const affinityOverrides = override?.teamAffinityOverrides ?? {};
  const teamAffinities = teamIds.map((teamId) => {
    const generated =
      random.nextInt(12, 51) + (teamId === player.teamId ? random.nextInt(28, 48) : 0);
    const overridden = affinityOverrides[teamId];
    return {
      teamId,
      score: clampInteger(overridden ?? generated, 0, 100),
    };
  });
  const scenarioOverrideApplied = Boolean(
    override &&
      (override.salarySensitivity !== undefined ||
        override.roleImportance !== undefined ||
        override.securityPreference !== undefined ||
        Object.keys(affinityOverrides).length > 0),
  );

  return {
    playerId: player.playerId,
    salarySensitivity: clampInteger(override?.salarySensitivity ?? random.nextInt(25, 91), 0, 100),
    roleImportance: clampInteger(override?.roleImportance ?? random.nextInt(25, 91), 0, 100),
    securityPreference: clampInteger(
      override?.securityPreference ?? random.nextInt(20, 91),
      0,
      100,
    ),
    teamAffinities,
    scenarioOverrideApplied,
    basisLabel: override?.basisLabel ?? '세이브 시드 기반 게임 생성 성향',
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

export function createInitialPlayerContract(
  player: PlayerSimulationSeed,
  rating: PlayerTrueRating,
  season: number,
  random: RandomSource,
): PlayerContract {
  const kind = player.foreignCategory ?? 'DOMESTIC';
  const marketSalary = marketAnnualSalaryMillionsKrw(rating, player.foreignCategory);
  const salaryMultiplier = 0.86 + random.nextFloat() * 0.3;
  return {
    id: `player-contract:${season}:${player.playerId}`,
    playerId: player.playerId,
    teamId: player.teamId,
    kind,
    startSeason: season,
    endSeason: player.foreignCategory ? season : season + random.nextInt(0, 3),
    annualSalaryMillionsKrw: roundToFive(marketSalary * salaryMultiplier),
    promisedRole: expectedRole(rating),
    status: 'ACTIVE',
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

export function marketAnnualSalaryMillionsKrw(
  rating: PlayerTrueRating,
  category?: ForeignPlayerCategory,
): number {
  const normalized = clamp((rating.overall - 30) / 50, 0, 1);
  if (category === 'STANDARD_FOREIGN') {
    return roundToFive(350 + normalized ** 1.55 * 2_050);
  }
  if (category === 'ASIAN_QUOTA') {
    return roundToFive(120 + normalized ** 1.55 * 880);
  }
  return roundToFive(30 + normalized ** 1.85 * 2_470);
}

export function askingAnnualSalaryMillionsKrw(input: {
  readonly rating: PlayerTrueRating;
  readonly profile: PlayerContractProfile;
  readonly teamId: TeamId;
  readonly years: number;
  readonly category?: ForeignPlayerCategory;
}): number {
  const market = marketAnnualSalaryMillionsKrw(input.rating, input.category);
  const affinity = playerTeamAffinity(input.profile, input.teamId);
  const salaryFactor = 0.88 + input.profile.salarySensitivity * 0.004;
  const affinityFactor = 1 + (50 - affinity) * 0.003;
  const securityDiscount =
    input.years > 1
      ? 1 - Math.min(0.12, (input.profile.securityPreference / 100) * (input.years - 1) * 0.035)
      : 1;
  return roundToFive(market * salaryFactor * affinityFactor * securityDiscount);
}

export function evaluatePlayerContractOffer(input: {
  readonly offer: PlayerContractOffer;
  readonly rating: PlayerTrueRating;
  readonly profile: PlayerContractProfile;
  readonly category?: ForeignPlayerCategory;
  readonly expectedRole?: ContractRole;
  readonly random: RandomSource;
  readonly decidedDate: string;
}): PlayerContractDecision {
  const asking = askingAnnualSalaryMillionsKrw({
    rating: input.rating,
    profile: input.profile,
    teamId: input.offer.teamId,
    years: input.offer.years,
    category: input.category,
  });
  const market = marketAnnualSalaryMillionsKrw(input.rating, input.category);
  const affinity = playerTeamAffinity(input.profile, input.offer.teamId);
  const offerRatio = input.offer.annualSalaryMillionsKrw / Math.max(1, asking);
  const roleFit =
    roleScore(input.offer.promisedRole) -
    roleScore(input.expectedRole ?? expectedRole(input.rating));
  const yearsBonus =
    Math.max(0, input.offer.years - 1) * (input.profile.securityPreference / 100) * 4.5;
  const salaryPenalty =
    offerRatio < 1 ? (1 - offerRatio) * input.profile.salarySensitivity * 0.32 : 0;
  const randomVariance = input.random.nextInt(-8, 9);
  const score = Math.round(
    47 +
      (offerRatio - 1) * 105 +
      (affinity - 50) * 0.22 +
      roleFit * (input.profile.roleImportance / 100) * 0.8 +
      yearsBonus -
      salaryPenalty +
      randomVariance,
  );
  const requiredScore = 50;
  const reasons = [
    offerRatio >= 1 ? '요구액 이상 제안' : '요구액 미달',
    affinity >= 75
      ? '구단 친밀도가 협상에 긍정적'
      : affinity <= 30
        ? '구단 친밀도가 낮음'
        : '구단 친밀도 보통',
    input.profile.salarySensitivity >= 75 ? '연봉 조건의 영향이 큼' : '연봉 외 조건도 함께 고려',
    roleFit >= 0 ? '약속한 역할에 만족' : '희망 역할보다 낮은 제안',
  ];

  return {
    offerId: input.offer.id,
    playerId: input.offer.playerId,
    accepted: score >= requiredScore,
    decisionScore: clampInteger(score, 0, 100),
    requiredScore,
    marketAnnualSalaryMillionsKrw: market,
    askingAnnualSalaryMillionsKrw: asking,
    reasons,
    decidedDate: input.decidedDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

export function playerTeamAffinity(profile: PlayerContractProfile, teamId: TeamId): number {
  return profile.teamAffinities.find((entry) => entry.teamId === teamId)?.score ?? 25;
}

export function expectedRole(rating: PlayerTrueRating): ContractRole {
  if (rating.overall >= 68) return rating.position === 'PITCHER' ? 'ACE' : 'STAR';
  if (rating.overall >= 57) return rating.position === 'PITCHER' ? 'ROTATION' : 'REGULAR';
  return 'DEPTH';
}

function roleScore(role: ContractRole): number {
  return { DEPTH: 0, ROTATION: 2, REGULAR: 2, ACE: 4, STAR: 4 }[role];
}

function clampInteger(value: number, minimum: number, maximum: number): number {
  return Math.round(clamp(value, minimum, maximum));
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function roundToFive(value: number): number {
  return Math.max(5, Math.round(value / 5) * 5);
}
