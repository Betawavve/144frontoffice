import type { PlayerSimulationSeed, RandomSource, TeamId } from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import { generatePlayerTrueRating } from './index';

class SequenceRandom implements RandomSource {
  private index = 0;

  constructor(private readonly values: readonly number[]) {}

  nextFloat(): number {
    const value = this.values[this.index % this.values.length];
    this.index += 1;
    return value;
  }

  nextInt(minInclusive: number, maxExclusive: number): number {
    return minInclusive + Math.floor(this.nextFloat() * (maxExclusive - minInclusive));
  }
}

const pitcher: PlayerSimulationSeed = {
  playerId: 'pitcher-1' as PlayerSimulationSeed['playerId'],
  teamId: 'lg' as TeamId,
  position: 'PITCHER',
};

describe('true player rating generation', () => {
  it('is deterministic, bounded, and explicitly game-generated', () => {
    const sequence = [0.11, 0.83, 0.32, 0.67, 0.48, 0.94, 0.25];
    const first = generatePlayerTrueRating(pitcher, new SequenceRandom(sequence));
    const second = generatePlayerTrueRating(pitcher, new SequenceRandom(sequence));

    expect(first).toEqual(second);
    expect(first).toMatchObject({ sourceStatus: 'GAME_GENERATED', gameGenerated: true });
    for (const value of [first.overall, first.potential, ...Object.values(first.pitcher ?? {})]) {
      expect(value).toBeGreaterThanOrEqual(20);
      expect(value).toBeLessThanOrEqual(80);
    }
  });

  it('creates role-specific ratings without assigning pitcher tools to a hitter', () => {
    const hitter = generatePlayerTrueRating(
      { ...pitcher, playerId: 'hitter-1' as PlayerSimulationSeed['playerId'], position: 'CATCHER' },
      new SequenceRandom([0.5]),
    );
    expect(hitter.hitter).toBeDefined();
    expect(hitter.pitcher).toBeUndefined();
  });
});
