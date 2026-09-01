import type {
  ContractRole,
  ForeignPlayerCategory,
  KboSalaryReferenceSnapshot,
  PlayerContract,
  PlayerContractDecision,
  PlayerContractOffer,
  PlayerContractProfile,
  PlayerContractProfileOverride,
  PlayerId,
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
    endSeason: season,
    annualSalaryMillionsKrw: roundToFive(marketSalary * salaryMultiplier),
    salarySourceStatus: 'GAME_GENERATED',
    salarySourceLabel: '능력치 기반 게임 생성 연봉',
    promisedRole: expectedRole(rating),
    status: 'ACTIVE',
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

export function calibrateInitialPlayerContractsToSalaryReference(
  contracts: readonly PlayerContract[],
  players: readonly PlayerSimulationSeed[],
  ratings: readonly PlayerTrueRating[],
  reference: KboSalaryReferenceSnapshot,
): PlayerContract[] {
  const playerById = new Map(players.map((player) => [player.playerId, player]));
  const ratingById = new Map(ratings.map((rating) => [rating.playerId, rating]));
  const salaryByPlayerId = new Map<
    PlayerSimulationSeed['playerId'],
    Pick<PlayerContract, 'annualSalaryMillionsKrw' | 'salarySourceStatus' | 'salarySourceLabel'>
  >();

  for (const contract of contracts) {
    const player = playerById.get(contract.playerId);
    const rating = ratingById.get(contract.playerId);
    if (contract.kind !== 'DOMESTIC' || !player?.rookie || !rating) continue;
    const rookiePremium = clamp((rating.overall - 35) / 45, 0, 1) * 20;
    salaryByPlayerId.set(contract.playerId, {
      annualSalaryMillionsKrw: roundToFive(
        reference.minimumAnnualSalaryMillionsKrw + rookiePremium,
      ),
      salarySourceStatus: 'DERIVED',
      salarySourceLabel: `${reference.season} KBO 최저연봉 기준 신인 보정`,
    });
  }

  for (const teamReference of reference.teams) {
    const eligible = contracts.filter((contract) => {
      const player = playerById.get(contract.playerId);
      return (
        contract.kind === 'DOMESTIC' &&
        player !== undefined &&
        (player.salaryReferenceTeamId ?? player.teamId) === teamReference.teamId &&
        !player.rookie
      );
    });
    if (eligible.length === 0) continue;

    const disclosures = reference.disclosedPlayers.filter(
      (entry) => entry.teamId === teamReference.teamId,
    );
    const disclosureByName = new Map(
      disclosures.map((entry) => [normalizeDisplayName(entry.displayName), entry]),
    );
    const anchoredIds = new Set<PlayerSimulationSeed['playerId']>();
    let anchoredTotal = 0;
    for (const contract of eligible) {
      const displayName = playerById.get(contract.playerId)?.displayName;
      const disclosure = displayName
        ? disclosureByName.get(normalizeDisplayName(displayName))
        : undefined;
      if (!disclosure) continue;
      anchoredIds.add(contract.playerId);
      anchoredTotal += disclosure.annualSalaryMillionsKrw;
      salaryByPlayerId.set(contract.playerId, {
        annualSalaryMillionsKrw: disclosure.annualSalaryMillionsKrw,
        salarySourceStatus: 'OFFICIAL',
        salarySourceLabel: `${reference.season} KBO 공식 공시 연봉`,
      });
    }

    const unanchored = eligible.filter((contract) => !anchoredIds.has(contract.playerId));
    const lowestDisclosedSalary = Math.min(
      ...disclosures.map((entry) => entry.annualSalaryMillionsKrw),
    );
    const maximumUnlistedSalary = Number.isFinite(lowestDisclosedSalary)
      ? Math.max(reference.minimumAnnualSalaryMillionsKrw, lowestDisclosedSalary - 5)
      : 4_200;
    const targetForUnanchored = roundToHalfMillion(
      Math.max(0, teamReference.totalSalaryMillionsKrw - anchoredTotal),
    );
    const allocations = allocateBoundedSalaries(
      unanchored.map((contract) => ({
        playerId: contract.playerId,
        weight: Math.max(
          1,
          marketAnnualSalaryMillionsKrw(
            requireRatingForSalaryReference(ratingById, contract.playerId),
          ),
        ),
      })),
      targetForUnanchored,
      reference.minimumAnnualSalaryMillionsKrw,
      maximumUnlistedSalary,
    );
    for (const [playerId, annualSalaryMillionsKrw] of allocations) {
      salaryByPlayerId.set(playerId, {
        annualSalaryMillionsKrw,
        salarySourceStatus: 'DERIVED',
        salarySourceLabel: `${reference.season} KBO 구단 총연봉 보정`,
      });
    }
  }

  return contracts.map((contract) => {
    const salary = salaryByPlayerId.get(contract.playerId);
    return salary ? { ...contract, ...salary } : contract;
  });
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

export function domesticRenewalAskingAnnualSalaryMillionsKrw(input: {
  readonly currentAnnualSalaryMillionsKrw: number;
  readonly rating: PlayerTrueRating;
  readonly profile: PlayerContractProfile;
  readonly minimumAnnualSalaryMillionsKrw?: number;
}): number {
  const minimum = input.minimumAnnualSalaryMillionsKrw ?? 30;
  const current = Math.max(minimum, input.currentAnnualSalaryMillionsKrw);
  const market = marketAnnualSalaryMillionsKrw(input.rating);
  const performanceAdjustment = clamp((input.rating.overall - 48) * 0.018, -0.25, 0.45);
  const marketGap = clamp((market - current) / current, -1, 6);
  const marketAdjustment = marketGap * 0.04;
  const negotiationAdjustment = clamp((input.profile.salarySensitivity - 50) * 0.001, -0.025, 0.04);
  const totalAdjustment = clamp(
    performanceAdjustment + marketAdjustment + negotiationAdjustment,
    -0.25,
    0.6,
  );
  return Math.max(minimum, roundToFive(current * (1 + totalAdjustment)));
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

function allocateBoundedSalaries(
  players: readonly { readonly playerId: PlayerId; readonly weight: number }[],
  targetTotal: number,
  minimum: number,
  maximum: number,
): Map<PlayerId, number> {
  const allocations = new Map<PlayerId, number>();
  let open = [...players];
  let remainingTarget = targetTotal;

  while (open.length > 0) {
    const weightTotal = open.reduce((total, player) => total + player.weight, 0);
    const scale = remainingTarget / Math.max(1, weightTotal);
    const bounded = open.filter((player) => {
      const proposed = roundToFive(player.weight * scale);
      return proposed < minimum || proposed > maximum;
    });
    if (bounded.length === 0) {
      for (const player of open) {
        allocations.set(player.playerId, roundToFive(player.weight * scale));
      }
      break;
    }
    const boundedIds = new Set(bounded.map((player) => player.playerId));
    for (const player of bounded) {
      const salary = Math.max(minimum, Math.min(maximum, roundToFive(player.weight * scale)));
      allocations.set(player.playerId, salary);
      remainingTarget -= salary;
    }
    open = open.filter((player) => !boundedIds.has(player.playerId));
  }

  let difference = roundToHalfMillion(
    targetTotal - [...allocations.values()].reduce((total, salary) => total + salary, 0),
  );
  const adjustmentOrder = [...players].sort((left, right) => right.weight - left.weight);
  while (Math.abs(difference) >= 0.5) {
    let changed = false;
    for (const player of adjustmentOrder) {
      const current = allocations.get(player.playerId);
      if (current === undefined) continue;
      const adjustment = Math.min(5, Math.abs(difference)) * Math.sign(difference);
      const next = current + adjustment;
      if (next < minimum || next > maximum) continue;
      allocations.set(player.playerId, next);
      difference = roundToHalfMillion(difference - adjustment);
      changed = true;
      if (Math.abs(difference) < 0.5) break;
    }
    if (!changed) break;
  }
  return allocations;
}

function requireRatingForSalaryReference(
  ratings: ReadonlyMap<PlayerId, PlayerTrueRating>,
  playerId: PlayerId,
): PlayerTrueRating {
  const rating = ratings.get(playerId);
  if (!rating) throw new Error(`Missing rating for salary reference: ${playerId}`);
  return rating;
}

function normalizeDisplayName(value: string): string {
  return value.replace(/\s+/g, '');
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

function roundToHalfMillion(value: number): number {
  return Math.round(value * 2) / 2;
}
