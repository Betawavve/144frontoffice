import type {
  ManagerGamePlan,
  OrganizationAssignment,
  PlayerHealthState,
  PlayerTrueRating,
  TeamId,
} from '@fo144/domain';

export const AI_PACKAGE = '@fo144/ai' as const;

export interface ManagerGamePlanInput {
  readonly teamId: TeamId;
  readonly rotationSlot: number;
  readonly ratings: readonly PlayerTrueRating[];
  readonly assignments: readonly OrganizationAssignment[];
  readonly health: readonly PlayerHealthState[];
}

export function buildManagerGamePlan(input: ManagerGamePlanInput): ManagerGamePlan {
  const healthById = new Map(input.health.map((entry) => [entry.playerId, entry]));
  const assignmentById = new Map(input.assignments.map((entry) => [entry.playerId, entry]));
  const activeRatings = input.ratings.filter(
    (rating) =>
      rating.teamId === input.teamId &&
      eligibleLevel(assignmentById.get(rating.playerId)?.level) &&
      eligibleHealth(healthById.get(rating.playerId)),
  );
  const activeOnly = activeRatings.filter(
    (rating) => assignmentById.get(rating.playerId)?.level === 'KBO_ACTIVE',
  );
  const activeHitters = activeOnly.filter((rating) => rating.position !== 'PITCHER');
  const activePitchers = activeOnly.filter((rating) => rating.position === 'PITCHER');
  const candidates =
    activeHitters.length >= 9 && activePitchers.length >= 5 ? activeOnly : activeRatings;
  const hitters = candidates
    .filter((rating) => rating.position !== 'PITCHER')
    .sort((a, b) => playerGameScore(b, healthById) - playerGameScore(a, healthById));
  const pitchers = candidates
    .filter((rating) => rating.position === 'PITCHER')
    .sort((a, b) => pitcherGameScore(b, healthById) - pitcherGameScore(a, healthById));
  const catchers = hitters.filter((rating) => rating.position === 'CATCHER');
  if (hitters.length < 9 || catchers.length === 0) {
    throw new Error('감독이 구성할 수 있는 출전 가능 야수 9명과 포수 1명이 필요합니다.');
  }
  if (pitchers.length < 5) {
    throw new Error('감독이 운용할 수 있는 출전 가능 투수 5명이 필요합니다.');
  }

  const catcher = catchers[0];
  const lineup = [catcher, ...hitters.filter((rating) => rating.playerId !== catcher.playerId)]
    .slice(0, 9)
    .sort((a, b) => battingOrderScore(b, healthById) - battingOrderScore(a, healthById));
  const rotation = pitchers.slice(0, Math.min(5, pitchers.length));
  const starter = rotation[positiveModulo(input.rotationSlot, rotation.length)];

  return {
    teamId: input.teamId,
    starterId: starter.playerId,
    lineupPlayerIds: lineup.map((rating) => rating.playerId),
    benchPlayerIds: hitters
      .filter((rating) => !lineup.includes(rating))
      .slice(0, 5)
      .map((rating) => rating.playerId),
    bullpenPlayerIds: pitchers
      .filter((rating) => rating.playerId !== starter.playerId)
      .slice(0, 8)
      .map((rating) => rating.playerId),
    strategy: 'BALANCED',
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

function eligibleLevel(level: OrganizationAssignment['level'] | undefined): boolean {
  return level === 'REGISTERED' || level === 'KBO_ACTIVE';
}

function eligibleHealth(health: PlayerHealthState | undefined): boolean {
  return !health || health.availability === 'AVAILABLE' || health.availability === 'DAY_TO_DAY';
}

function playerGameScore(
  rating: PlayerTrueRating,
  healthById: ReadonlyMap<PlayerTrueRating['playerId'], PlayerHealthState>,
): number {
  return rating.overall - healthPenalty(healthById.get(rating.playerId));
}

function pitcherGameScore(
  rating: PlayerTrueRating,
  healthById: ReadonlyMap<PlayerTrueRating['playerId'], PlayerHealthState>,
): number {
  const pitcher = rating.pitcher;
  return (
    (pitcher
      ? pitcher.stuff * 0.3 +
        pitcher.control * 0.25 +
        pitcher.movement * 0.25 +
        pitcher.stamina * 0.2
      : rating.overall) - healthPenalty(healthById.get(rating.playerId))
  );
}

function battingOrderScore(
  rating: PlayerTrueRating,
  healthById: ReadonlyMap<PlayerTrueRating['playerId'], PlayerHealthState>,
): number {
  const hitter = rating.hitter;
  return (
    (hitter
      ? hitter.contact * 0.35 +
        hitter.discipline * 0.2 +
        hitter.power * 0.25 +
        hitter.speed * 0.1 +
        hitter.avoidStrikeout * 0.1
      : rating.overall) - healthPenalty(healthById.get(rating.playerId))
  );
}

function healthPenalty(health: PlayerHealthState | undefined): number {
  if (!health) return 0;
  return health.fatigue * 0.12 + (health.availability === 'DAY_TO_DAY' ? 6 : 0);
}

function positiveModulo(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}
