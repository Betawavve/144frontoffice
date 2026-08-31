import type {
  ManagerDirective,
  ManagerGamePlan,
  OrganizationAssignment,
  OrganizationLevel,
  PlayerHealthState,
  PlayerId,
  PlayerTrueRating,
  RandomSource,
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

export interface ManagerDirectiveEvaluationInput {
  readonly type: ManagerDirective['type'];
  readonly requestedLineupSlot?: number;
  readonly requestedUsage?: ManagerDirective['requestedUsage'];
  readonly player: PlayerTrueRating;
  readonly teamRatings: readonly PlayerTrueRating[];
  readonly playerLevel: OrganizationLevel;
  readonly health?: PlayerHealthState;
  readonly managerTrust: number;
  readonly gmAuthorityModifier?: number;
  readonly random: RandomSource;
}

export interface ManagerDirectiveEvaluation {
  readonly accepted: boolean;
  readonly score: number;
  readonly response: string;
}

export function evaluateManagerDirective(
  input: ManagerDirectiveEvaluationInput,
): ManagerDirectiveEvaluation {
  const teamAverage =
    input.teamRatings.reduce((sum, rating) => sum + rating.overall, 0) /
    Math.max(1, input.teamRatings.length);
  const abilitySignal = (input.player.overall - teamAverage) * 1.35;
  const fatigue = input.health?.fatigue ?? 0;
  let situationSignal = 0;
  if (input.type === 'CALL_UP') {
    situationSignal = input.playerLevel === 'FUTURES' ? 3 : -25;
  } else if (input.type === 'BATTING_ORDER') {
    const slot = input.requestedLineupSlot ?? 9;
    situationSignal = slot <= 4 ? (input.player.overall - 55) * 0.55 : 4;
  } else if (input.requestedUsage === 'REST') {
    situationSignal = fatigue >= 55 ? 18 : fatigue >= 35 ? 7 : -8;
  } else {
    situationSignal = abilitySignal * 0.45 - (fatigue >= 65 ? 18 : 0);
  }
  if (input.health && !['AVAILABLE', 'DAY_TO_DAY'].includes(input.health.availability)) {
    situationSignal -= 50;
  }
  const score = clampInteger(
    31 +
      input.managerTrust * 0.32 +
      (input.gmAuthorityModifier ?? 0) +
      abilitySignal +
      situationSignal +
      input.random.nextInt(-14, 15),
    0,
    100,
  );
  const accepted = score >= 50;
  return {
    accepted,
    score,
    response: accepted
      ? managerAcceptanceMessage(input.type, input.requestedUsage)
      : managerRejectionMessage(input.type, input.requestedUsage),
  };
}

export function applyManagerDirectivesToPlan(input: {
  readonly plan: ManagerGamePlan;
  readonly directives: readonly ManagerDirective[];
  readonly ratings: readonly PlayerTrueRating[];
}): ManagerGamePlan {
  const ratingsById = new Map(input.ratings.map((rating) => [rating.playerId, rating]));
  let plan: ManagerGamePlan = {
    ...input.plan,
    lineupPlayerIds: [...input.plan.lineupPlayerIds],
    benchPlayerIds: [...input.plan.benchPlayerIds],
    bullpenPlayerIds: [...input.plan.bullpenPlayerIds],
  };
  const appliedIds: string[] = [];
  let forced = false;
  for (const directive of input.directives) {
    if (directive.teamId !== plan.teamId || directive.status === 'REJECTED') continue;
    const next = applyDirective(plan, directive, ratingsById);
    if (next === plan) continue;
    plan = next;
    appliedIds.push(directive.id);
    forced ||= directive.forced;
  }
  return {
    ...plan,
    directiveIds: appliedIds,
    gmOverrideApplied: forced,
  };
}

function applyDirective(
  plan: ManagerGamePlan,
  directive: ManagerDirective,
  ratingsById: ReadonlyMap<PlayerId, PlayerTrueRating>,
): ManagerGamePlan {
  if (directive.type === 'CALL_UP') return plan;
  const rating = ratingsById.get(directive.playerId);
  if (!rating) return plan;
  if (directive.type === 'BATTING_ORDER') {
    if (rating.position === 'PITCHER' || directive.requestedLineupSlot === undefined) return plan;
    const withStarter = ensureHitterInLineup(plan, directive.playerId, ratingsById);
    if (withStarter === plan && !plan.lineupPlayerIds.includes(directive.playerId)) return plan;
    const lineup = [...withStarter.lineupPlayerIds];
    const currentIndex = lineup.indexOf(directive.playerId);
    if (currentIndex < 0) return plan;
    lineup.splice(currentIndex, 1);
    lineup.splice(
      Math.min(8, Math.max(0, directive.requestedLineupSlot - 1)),
      0,
      directive.playerId,
    );
    return { ...withStarter, lineupPlayerIds: lineup };
  }
  if (directive.requestedUsage === 'START') {
    if (rating.position === 'PITCHER') {
      if (plan.starterId === directive.playerId) return plan;
      return {
        ...plan,
        starterId: directive.playerId,
        bullpenPlayerIds: [
          plan.starterId,
          ...plan.bullpenPlayerIds.filter((playerId) => playerId !== directive.playerId),
        ],
      };
    }
    return ensureHitterInLineup(plan, directive.playerId, ratingsById);
  }
  if (directive.requestedUsage === 'REST') {
    if (rating.position === 'PITCHER') {
      const replacement = plan.bullpenPlayerIds[0];
      if (plan.starterId !== directive.playerId || !replacement) return plan;
      return {
        ...plan,
        starterId: replacement,
        bullpenPlayerIds: [directive.playerId, ...plan.bullpenPlayerIds.slice(1)],
      };
    }
    return restHitter(plan, directive.playerId, ratingsById);
  }
  return plan;
}

function ensureHitterInLineup(
  plan: ManagerGamePlan,
  playerId: PlayerId,
  ratingsById: ReadonlyMap<PlayerId, PlayerTrueRating>,
): ManagerGamePlan {
  if (plan.lineupPlayerIds.includes(playerId)) return plan;
  const target = ratingsById.get(playerId);
  if (!target || target.position === 'PITCHER') return plan;
  const removable = [...plan.lineupPlayerIds]
    .filter((candidateId) => {
      const candidate = ratingsById.get(candidateId);
      return target.position === 'CATCHER' || candidate?.position !== 'CATCHER';
    })
    .sort((a, b) => (ratingsById.get(a)?.overall ?? 0) - (ratingsById.get(b)?.overall ?? 0))[0];
  if (!removable) return plan;
  return {
    ...plan,
    lineupPlayerIds: plan.lineupPlayerIds.map((candidateId) =>
      candidateId === removable ? playerId : candidateId,
    ),
    benchPlayerIds: [
      removable,
      ...plan.benchPlayerIds.filter((candidateId) => candidateId !== playerId),
    ],
  };
}

function restHitter(
  plan: ManagerGamePlan,
  playerId: PlayerId,
  ratingsById: ReadonlyMap<PlayerId, PlayerTrueRating>,
): ManagerGamePlan {
  if (!plan.lineupPlayerIds.includes(playerId)) return plan;
  const resting = ratingsById.get(playerId);
  const replacement = plan.benchPlayerIds.find((candidateId) => {
    const candidate = ratingsById.get(candidateId);
    if (!candidate || candidate.position === 'PITCHER') return false;
    return resting?.position !== 'CATCHER' || candidate.position === 'CATCHER';
  });
  if (!replacement) return plan;
  return {
    ...plan,
    lineupPlayerIds: plan.lineupPlayerIds.map((candidateId) =>
      candidateId === playerId ? replacement : candidateId,
    ),
    benchPlayerIds: [
      playerId,
      ...plan.benchPlayerIds.filter((candidateId) => candidateId !== replacement),
    ],
  };
}

function managerAcceptanceMessage(
  type: ManagerDirective['type'],
  usage: ManagerDirective['requestedUsage'],
): string {
  if (type === 'CALL_UP') return '감독이 이번 주 콜업 요청을 받아들였습니다.';
  if (type === 'BATTING_ORDER') return '감독이 제안한 타순 조정을 이번 주 운영안에 반영합니다.';
  return usage === 'REST'
    ? '감독이 선수 휴식 의견에 동의했습니다.'
    : '감독이 선발 기용 의견에 동의했습니다.';
}

function managerRejectionMessage(
  type: ManagerDirective['type'],
  usage: ManagerDirective['requestedUsage'],
): string {
  if (type === 'CALL_UP') return '감독이 현재 전력 구성을 이유로 콜업 요청을 거절했습니다.';
  if (type === 'BATTING_ORDER')
    return '감독이 타격 흐름과 역할 배분을 이유로 타순 변경에 반대했습니다.';
  return usage === 'REST'
    ? '감독이 해당 선수의 계속된 기용이 필요하다며 휴식 의견에 반대했습니다.'
    : '감독이 현재 주전 경쟁과 컨디션을 이유로 선발 기용에 반대했습니다.';
}

function clampInteger(value: number, minimum: number, maximum: number): number {
  return Math.round(Math.max(minimum, Math.min(maximum, value)));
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
