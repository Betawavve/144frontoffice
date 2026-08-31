import type {
  ManagerDirective,
  OrganizationAssignment,
  PlayerHealthState,
  PlayerId,
  PlayerPosition,
  PlayerTrueRating,
  RandomSource,
  TeamId,
} from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import {
  applyManagerDirectivesToPlan,
  buildManagerGamePlan,
  evaluateManagerDirective,
} from './index';

const teamId = 'lg' as TeamId;

class FixedRandom implements RandomSource {
  constructor(private readonly value: number) {}
  nextFloat(): number {
    return this.value;
  }
  nextInt(minInclusive: number, maxExclusive: number): number {
    return Math.min(
      maxExclusive - 1,
      minInclusive + Math.floor(this.value * (maxExclusive - minInclusive)),
    );
  }
}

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

  it('can reject a weak call-up request and applies a forced batting-order directive', () => {
    const ratings = [
      rating(1, 'CATCHER', 55),
      ...Array.from({ length: 10 }, (_, index) => rating(index + 2, 'INFIELDER', 48 + index)),
      ...Array.from({ length: 6 }, (_, index) => rating(index + 20, 'PITCHER', 50 + index)),
    ];
    const assignments: OrganizationAssignment[] = ratings.map((entry) => ({
      playerId: entry.playerId,
      teamId,
      level: 'REGISTERED',
      effectiveDate: '2026-03-28',
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    }));
    const plan = buildManagerGamePlan({
      teamId,
      rotationSlot: 0,
      ratings,
      assignments,
      health: [],
    });
    const weakProspect = rating(99, 'INFIELDER', 30);
    const response = evaluateManagerDirective({
      type: 'CALL_UP',
      player: weakProspect,
      teamRatings: ratings,
      playerLevel: 'FUTURES',
      managerTrust: 30,
      random: new FixedRandom(0),
    });
    expect(response.accepted).toBe(false);

    const target = ratings.find(
      (entry) => !plan.lineupPlayerIds.includes(entry.playerId) && entry.position !== 'PITCHER',
    );
    if (!target) throw new Error('Expected a bench hitter.');
    const directive: ManagerDirective = {
      id: 'directive-1',
      teamId,
      season: 2026,
      week: 3,
      type: 'BATTING_ORDER',
      playerId: target.playerId,
      requestedLineupSlot: 1,
      status: 'FORCED',
      decisionScore: 30,
      managerResponse: '반대',
      forced: true,
      relationshipDelta: -10,
      createdDate: '2026-04-13',
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    };
    const overridden = applyManagerDirectivesToPlan({ plan, directives: [directive], ratings });
    expect(overridden.lineupPlayerIds[0]).toBe(target.playerId);
    expect(overridden.gmOverrideApplied).toBe(true);
    expect(overridden.directiveIds).toEqual(['directive-1']);
  });
});
