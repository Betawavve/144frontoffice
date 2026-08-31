import type {
  InningScore,
  ManagerGamePlan,
  PlayerHealthState,
  PlayerId,
  PlayerTrueRating,
  RandomSource,
  SimulatedGame,
  TeamId,
} from '@fo144/domain';

export interface RatingBasedGameInput {
  readonly date: string;
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  readonly homePlan: ManagerGamePlan;
  readonly awayPlan: ManagerGamePlan;
  readonly ratings: readonly PlayerTrueRating[];
  readonly health: readonly PlayerHealthState[];
  readonly regulationInnings: number;
  readonly maximumInnings: number;
  readonly random: RandomSource;
}

interface HalfInningResult {
  readonly runs: number;
  readonly hits: number;
  readonly errors: number;
  readonly nextBatterIndex: number;
}

type PlateAppearanceOutcome =
  | 'OUT'
  | 'WALK'
  | 'SINGLE'
  | 'DOUBLE'
  | 'TRIPLE'
  | 'HOME_RUN'
  | 'ERROR';

export function simulateRatingBasedGame(input: RatingBasedGameInput): SimulatedGame {
  if (input.regulationInnings <= 0 || input.maximumInnings < input.regulationInnings) {
    throw new Error('경기 이닝 규칙이 올바르지 않습니다.');
  }
  const ratingsById = new Map(input.ratings.map((rating) => [rating.playerId, rating]));
  const healthById = new Map(input.health.map((health) => [health.playerId, health]));
  validatePlan(input.homePlan, ratingsById);
  validatePlan(input.awayPlan, ratingsById);

  let homeRuns = 0;
  let awayRuns = 0;
  let homeHits = 0;
  let awayHits = 0;
  let homeErrors = 0;
  let awayErrors = 0;
  let homeBatterIndex = 0;
  let awayBatterIndex = 0;
  const innings: InningScore[] = [];

  for (let inning = 1; inning <= input.maximumInnings; inning += 1) {
    const awayHalf = simulateHalfInning({
      plan: input.awayPlan,
      fieldingPlan: input.homePlan,
      inning,
      batterIndex: awayBatterIndex,
      ratingsById,
      healthById,
      random: input.random,
      homeAdvantage: false,
    });
    awayRuns += awayHalf.runs;
    awayHits += awayHalf.hits;
    homeErrors += awayHalf.errors;
    awayBatterIndex = awayHalf.nextBatterIndex;

    let homeInningRuns = 0;
    const homeAlreadyWon = inning >= input.regulationInnings && homeRuns > awayRuns;
    if (!homeAlreadyWon) {
      const homeHalf = simulateHalfInning({
        plan: input.homePlan,
        fieldingPlan: input.awayPlan,
        inning,
        batterIndex: homeBatterIndex,
        ratingsById,
        healthById,
        random: input.random,
        homeAdvantage: true,
        walkOffRunsNeeded:
          inning >= input.regulationInnings ? Math.max(1, awayRuns - homeRuns + 1) : undefined,
      });
      homeInningRuns = homeHalf.runs;
      homeRuns += homeHalf.runs;
      homeHits += homeHalf.hits;
      awayErrors += homeHalf.errors;
      homeBatterIndex = homeHalf.nextBatterIndex;
    }
    innings.push({ inning, homeRuns: homeInningRuns, awayRuns: awayHalf.runs });
    if (inning >= input.regulationInnings && homeRuns !== awayRuns) break;
  }

  return {
    date: input.date,
    homeTeamId: input.homeTeamId,
    awayTeamId: input.awayTeamId,
    homeRuns,
    awayRuns,
    homeHits,
    awayHits,
    homeErrors,
    awayErrors,
    innings,
    homePlan: input.homePlan,
    awayPlan: input.awayPlan,
    simulationModel: 'PLAYER_RATINGS_V1',
  };
}

function simulateHalfInning(input: {
  readonly plan: ManagerGamePlan;
  readonly fieldingPlan: ManagerGamePlan;
  readonly inning: number;
  readonly batterIndex: number;
  readonly ratingsById: ReadonlyMap<PlayerId, PlayerTrueRating>;
  readonly healthById: ReadonlyMap<PlayerId, PlayerHealthState>;
  readonly random: RandomSource;
  readonly homeAdvantage: boolean;
  readonly walkOffRunsNeeded?: number;
}): HalfInningResult {
  let outs = 0;
  let runs = 0;
  let hits = 0;
  let errors = 0;
  let batterIndex = input.batterIndex;
  const bases = [false, false, false];
  const pitcher = pitcherForInning(
    input.fieldingPlan,
    input.inning,
    input.ratingsById,
    input.healthById,
  );
  const defense = teamDefense(input.fieldingPlan, input.ratingsById, input.healthById);
  let plateAppearances = 0;

  while (outs < 3 && plateAppearances < 50) {
    const batterId = input.plan.lineupPlayerIds[batterIndex % input.plan.lineupPlayerIds.length];
    const batter = requireRating(input.ratingsById, batterId);
    const outcome = plateAppearanceOutcome(
      batter,
      pitcher,
      defense,
      input.healthById,
      input.random,
      input.homeAdvantage,
    );
    batterIndex = (batterIndex + 1) % input.plan.lineupPlayerIds.length;
    plateAppearances += 1;
    const speed = adjustedHitterAttribute(batter, 'speed', input.healthById);

    if (outcome === 'OUT') outs += 1;
    else if (outcome === 'WALK') runs += applyWalk(bases);
    else if (outcome === 'SINGLE') {
      hits += 1;
      runs += applySingle(bases, speed, input.random);
    } else if (outcome === 'DOUBLE') {
      hits += 1;
      runs += applyDouble(bases, speed, input.random);
    } else if (outcome === 'TRIPLE') {
      hits += 1;
      runs += occupiedBases(bases);
      bases[0] = false;
      bases[1] = false;
      bases[2] = true;
    } else if (outcome === 'HOME_RUN') {
      hits += 1;
      runs += occupiedBases(bases) + 1;
      bases.fill(false);
    } else {
      errors += 1;
      runs += applyError(bases);
    }
    if (input.walkOffRunsNeeded !== undefined && runs >= input.walkOffRunsNeeded) break;
  }

  return { runs, hits, errors, nextBatterIndex: batterIndex };
}

function plateAppearanceOutcome(
  batter: PlayerTrueRating,
  pitcher: PlayerTrueRating,
  defense: number,
  healthById: ReadonlyMap<PlayerId, PlayerHealthState>,
  random: RandomSource,
  homeAdvantage: boolean,
): PlateAppearanceOutcome {
  const contact = adjustedHitterAttribute(batter, 'contact', healthById) + (homeAdvantage ? 1 : 0);
  const power = adjustedHitterAttribute(batter, 'power', healthById);
  const discipline = adjustedHitterAttribute(batter, 'discipline', healthById);
  const avoidStrikeout = adjustedHitterAttribute(batter, 'avoidStrikeout', healthById);
  const speed = adjustedHitterAttribute(batter, 'speed', healthById);
  const stuff = adjustedPitcherAttribute(pitcher, 'stuff', healthById);
  const control = adjustedPitcherAttribute(pitcher, 'control', healthById);
  const movement = adjustedPitcherAttribute(pitcher, 'movement', healthById);

  const walk = clamp(0.075 + (discipline - 50) * 0.0015 - (control - 50) * 0.0012, 0.035, 0.14);
  const homeRun = clamp(0.025 + (power - 50) * 0.0012 - (movement - 50) * 0.00075, 0.006, 0.065);
  const triple = clamp(0.004 + (speed - 50) * 0.00018, 0.001, 0.012);
  const double = clamp(0.045 + (power - 50) * 0.00065 - (movement - 50) * 0.00025, 0.025, 0.08);
  const single = clamp(
    0.155 +
      (contact - 50) * 0.0016 +
      (avoidStrikeout - 50) * 0.00035 -
      (stuff - 50) * 0.00105 -
      (defense - 50) * 0.00045,
    0.085,
    0.23,
  );
  const error = clamp(0.012 - (defense - 50) * 0.00022, 0.004, 0.025);
  const roll = random.nextFloat();
  if (roll < walk) return 'WALK';
  if (roll < walk + homeRun) return 'HOME_RUN';
  if (roll < walk + homeRun + triple) return 'TRIPLE';
  if (roll < walk + homeRun + triple + double) return 'DOUBLE';
  if (roll < walk + homeRun + triple + double + single) return 'SINGLE';
  if (roll < walk + homeRun + triple + double + single + error) return 'ERROR';
  return 'OUT';
}

function pitcherForInning(
  plan: ManagerGamePlan,
  inning: number,
  ratingsById: ReadonlyMap<PlayerId, PlayerTrueRating>,
  healthById: ReadonlyMap<PlayerId, PlayerHealthState>,
): PlayerTrueRating {
  const starter = requireRating(ratingsById, plan.starterId);
  const stamina = adjustedPitcherAttribute(starter, 'stamina', healthById);
  const starterInnings = Math.max(4, Math.min(7, Math.round((stamina - 22) / 6)));
  if (inning <= starterInnings || plan.bullpenPlayerIds.length === 0) return starter;
  const bullpenIndex = Math.min(inning - starterInnings - 1, plan.bullpenPlayerIds.length - 1);
  return requireRating(ratingsById, plan.bullpenPlayerIds[bullpenIndex]);
}

function teamDefense(
  plan: ManagerGamePlan,
  ratingsById: ReadonlyMap<PlayerId, PlayerTrueRating>,
  healthById: ReadonlyMap<PlayerId, PlayerHealthState>,
): number {
  const values = plan.lineupPlayerIds.map((playerId) => {
    const rating = requireRating(ratingsById, playerId);
    const defense = rating.hitter?.defense ?? 40;
    return defense - conditionPenalty(healthById.get(playerId));
  });
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
}

function adjustedHitterAttribute(
  rating: PlayerTrueRating,
  attribute: keyof NonNullable<PlayerTrueRating['hitter']>,
  healthById: ReadonlyMap<PlayerId, PlayerHealthState>,
): number {
  return (rating.hitter?.[attribute] ?? 35) - conditionPenalty(healthById.get(rating.playerId));
}

function adjustedPitcherAttribute(
  rating: PlayerTrueRating,
  attribute: keyof NonNullable<PlayerTrueRating['pitcher']>,
  healthById: ReadonlyMap<PlayerId, PlayerHealthState>,
): number {
  return (rating.pitcher?.[attribute] ?? 35) - conditionPenalty(healthById.get(rating.playerId));
}

function conditionPenalty(health: PlayerHealthState | undefined): number {
  if (!health) return 0;
  return health.fatigue * 0.1 + (health.availability === 'DAY_TO_DAY' ? 5 : 0);
}

function validatePlan(
  plan: ManagerGamePlan,
  ratingsById: ReadonlyMap<PlayerId, PlayerTrueRating>,
): void {
  if (plan.lineupPlayerIds.length !== 9) throw new Error('감독 라인업은 9명이어야 합니다.');
  requireRating(ratingsById, plan.starterId);
  for (const playerId of plan.lineupPlayerIds) requireRating(ratingsById, playerId);
}

function requireRating(
  ratingsById: ReadonlyMap<PlayerId, PlayerTrueRating>,
  playerId: PlayerId,
): PlayerTrueRating {
  const rating = ratingsById.get(playerId);
  if (!rating) throw new Error(`Missing hidden player rating: ${playerId}`);
  return rating;
}

function occupiedBases(bases: readonly boolean[]): number {
  return bases.filter(Boolean).length;
}

function applyWalk(bases: boolean[]): number {
  const [first, second, third] = bases;
  const runs = first && second && third ? 1 : 0;
  bases[2] = third || (first && second);
  bases[1] = second || first;
  bases[0] = true;
  return runs;
}

function applySingle(bases: boolean[], speed: number, random: RandomSource): number {
  const [first, second, third] = bases;
  let runs = third ? 1 : 0;
  const secondScores = second && random.nextFloat() < clamp(0.62 + (speed - 50) * 0.004, 0.4, 0.82);
  if (secondScores) runs += 1;
  bases[0] = true;
  bases[1] = first;
  bases[2] = second && !secondScores;
  if (first && secondScores && random.nextFloat() < 0.28) {
    bases[1] = false;
    bases[2] = true;
  }
  return runs;
}

function applyDouble(bases: boolean[], speed: number, random: RandomSource): number {
  const [first, second, third] = bases;
  let runs = Number(second) + Number(third);
  const firstScores = first && random.nextFloat() < clamp(0.45 + (speed - 50) * 0.004, 0.28, 0.68);
  if (firstScores) runs += 1;
  bases[0] = false;
  bases[1] = true;
  bases[2] = first && !firstScores;
  return runs;
}

function applyError(bases: boolean[]): number {
  const [first, second, third] = bases;
  bases[2] = second;
  bases[1] = first;
  bases[0] = true;
  return third ? 1 : 0;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
