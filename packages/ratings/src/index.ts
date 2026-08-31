import type {
  HitterTrueRatings,
  PitcherTrueRatings,
  PlayerSimulationSeed,
  PlayerTrueRating,
  RandomSource,
} from '@fo144/domain';

export const RATINGS_PACKAGE = '@fo144/ratings' as const;

export function generatePlayerTrueRating(
  player: PlayerSimulationSeed,
  random: RandomSource,
): PlayerTrueRating {
  if (player.position === 'PITCHER') {
    const pitcher: PitcherTrueRatings = {
      stuff: generatedRating(random),
      control: generatedRating(random),
      movement: generatedRating(random),
      stamina: generatedRating(random, 1),
    };
    const overall = weightedRating([
      [pitcher.stuff, 0.3],
      [pitcher.control, 0.25],
      [pitcher.movement, 0.25],
      [pitcher.stamina, 0.2],
    ]);
    return baseRating(player, overall, random, { pitcher });
  }

  const positionAdjustment = {
    CATCHER: { speed: -4, defense: 4 },
    INFIELDER: { speed: 0, defense: 2 },
    OUTFIELDER: { speed: 2, defense: 0 },
  }[player.position];
  const hitter: HitterTrueRatings = {
    contact: generatedRating(random),
    power: generatedRating(random),
    discipline: generatedRating(random),
    avoidStrikeout: generatedRating(random),
    speed: generatedRating(random, positionAdjustment.speed),
    defense: generatedRating(random, positionAdjustment.defense),
  };
  const overall = weightedRating([
    [hitter.contact, 0.24],
    [hitter.power, 0.18],
    [hitter.discipline, 0.14],
    [hitter.avoidStrikeout, 0.12],
    [hitter.speed, 0.1],
    [hitter.defense, 0.22],
  ]);
  return baseRating(player, overall, random, { hitter });
}

function baseRating(
  player: PlayerSimulationSeed,
  overall: number,
  random: RandomSource,
  roleRatings: Pick<PlayerTrueRating, 'hitter' | 'pitcher'>,
): PlayerTrueRating {
  return {
    playerId: player.playerId,
    teamId: player.teamId,
    position: player.position,
    overall,
    potential: clampRating(overall + random.nextInt(-4, 13)),
    ...roleRatings,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

function generatedRating(random: RandomSource, adjustment = 0): number {
  let centered = 0;
  for (let index = 0; index < 6; index += 1) centered += random.nextFloat();
  return clampRating(50 + Math.round((centered - 3) * 12) + adjustment);
}

function weightedRating(values: readonly (readonly [number, number])[]): number {
  return clampRating(
    Math.round(values.reduce((sum, [rating, weight]) => sum + rating * weight, 0)),
  );
}

function clampRating(value: number): number {
  return Math.max(20, Math.min(80, value));
}
