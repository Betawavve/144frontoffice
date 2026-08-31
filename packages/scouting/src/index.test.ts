import type { PlayerTrueRating, RandomSource, TeamId } from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import { generateScoutingReport } from './index';

const rating: PlayerTrueRating = {
  playerId: 'player-1' as PlayerTrueRating['playerId'],
  teamId: 'lg' as TeamId,
  position: 'INFIELDER',
  overall: 61,
  potential: 68,
  hitter: {
    contact: 63,
    power: 56,
    discipline: 60,
    avoidStrikeout: 64,
    speed: 52,
    defense: 65,
  },
  sourceStatus: 'GAME_GENERATED',
  gameGenerated: true,
};

class FixedRandom implements RandomSource {
  nextFloat(): number {
    return 0.5;
  }

  nextInt(minInclusive: number): number {
    return minInclusive;
  }
}

describe('scouting reports', () => {
  it('gives a better evaluator a narrower range without exposing true ratings', () => {
    const low = generateScoutingReport(
      rating,
      {
        organizationId: 'lg' as TeamId,
        observedAt: '2026-03-28',
        observationLevel: 'DESK_RESEARCH',
        evaluatorAbility: 30,
        familiarity: 20,
        observationCount: 1,
      },
      new FixedRandom(),
    );
    const high = generateScoutingReport(
      rating,
      {
        organizationId: 'lg' as TeamId,
        observedAt: '2026-03-28',
        observationLevel: 'LIVE_EXTENSIVE',
        evaluatorAbility: 75,
        familiarity: 90,
        observationCount: 12,
      },
      new FixedRandom(),
    );

    expect(high.overallRange.high - high.overallRange.low).toBeLessThan(
      low.overallRange.high - low.overallRange.low,
    );
    expect(JSON.stringify(high)).not.toContain('"overall":61');
    expect(high).toMatchObject({ sourceStatus: 'GAME_GENERATED', gameGenerated: true });
  });
});
