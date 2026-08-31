import type {
  OrganizationAssignment,
  PlayerHealthState,
  PlayerId,
  PlayerPosition,
  PlayerTrueRating,
  TeamId,
} from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import { buildManagerGamePlan } from './index';

const teamId = 'lg' as TeamId;

function rating(index: number, position: PlayerPosition, overall = 50): PlayerTrueRating {
  const playerId = `player-${index}` as PlayerId;
  return {
    playerId,
    teamId,
    position,
    overall,
    potential: overall,
    hitter:
      position === 'PITCHER'
        ? undefined
        : {
            contact: overall,
            power: overall,
            discipline: overall,
            avoidStrikeout: overall,
            speed: overall,
            defense: overall,
          },
    pitcher:
      position === 'PITCHER'
        ? { stuff: overall, control: overall, movement: overall, stamina: overall }
        : undefined,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

describe('manager game plan', () => {
  it('selects a catcher, nine hitters and a five-man rotation while respecting assignments', () => {
    const ratings = [
      rating(1, 'CATCHER', 55),
      ...Array.from({ length: 9 }, (_, index) => rating(index + 2, 'INFIELDER', 50 + index)),
      ...Array.from({ length: 6 }, (_, index) => rating(index + 20, 'PITCHER', 50 + index)),
      rating(99, 'OUTFIELDER', 80),
    ];
    const assignments: OrganizationAssignment[] = ratings.map((entry) => ({
      playerId: entry.playerId,
      teamId,
      level: entry.playerId === ('player-99' as PlayerId) ? 'FUTURES' : 'REGISTERED',
      effectiveDate: '2026-03-28',
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    }));
    const health: PlayerHealthState[] = [];
    const plan = buildManagerGamePlan({ teamId, rotationSlot: 1, ratings, assignments, health });

    expect(plan.lineupPlayerIds).toHaveLength(9);
    expect(plan.lineupPlayerIds).toContain('player-1');
    expect(plan.lineupPlayerIds).not.toContain('player-99');
    expect(plan.starterId).toBe('player-24');
    expect(plan.bullpenPlayerIds).toHaveLength(5);
  });
});
