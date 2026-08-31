import type {
  ManagerGamePlan,
  PlayerId,
  PlayerTrueRating,
  RandomSource,
  TeamId,
} from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import { simulateRatingBasedGame } from './game-engine';

class LcgRandom implements RandomSource {
  constructor(private state: number) {}

  nextFloat(): number {
    this.state = (Math.imul(this.state, 1_664_525) + 1_013_904_223) >>> 0;
    return this.state / 0x1_0000_0000;
  }

  nextInt(minInclusive: number, maxExclusive: number): number {
    return minInclusive + Math.floor(this.nextFloat() * (maxExclusive - minInclusive));
  }
}

function team(teamId: TeamId, strength: number) {
  const hitters = Array.from({ length: 9 }, (_, index) =>
    hitter(`${teamId}-h-${index}`, teamId, strength),
  );
  const pitchers = Array.from({ length: 6 }, (_, index) =>
    pitcher(`${teamId}-p-${index}`, teamId, strength),
  );
  const plan: ManagerGamePlan = {
    teamId,
    starterId: pitchers[0].playerId,
    lineupPlayerIds: hitters.map((entry) => entry.playerId),
    benchPlayerIds: [],
    bullpenPlayerIds: pitchers.slice(1).map((entry) => entry.playerId),
    strategy: 'BALANCED',
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  return { ratings: [...hitters, ...pitchers], plan };
}

function hitter(id: string, teamId: TeamId, value: number): PlayerTrueRating {
  return {
    playerId: id as PlayerId,
    teamId,
    position: id.endsWith('-0') ? 'CATCHER' : 'INFIELDER',
    overall: value,
    potential: value,
    hitter: {
      contact: value,
      power: value,
      discipline: value,
      avoidStrikeout: value,
      speed: value,
      defense: value,
    },
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

function pitcher(id: string, teamId: TeamId, value: number): PlayerTrueRating {
  return {
    playerId: id as PlayerId,
    teamId,
    position: 'PITCHER',
    overall: value,
    potential: value,
    pitcher: { stuff: value, control: value, movement: value, stamina: value },
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

describe('rating-based game engine', () => {
  it('is deterministic and records an inning line with manager-selected players', () => {
    const home = team('home' as TeamId, 55);
    const away = team('away' as TeamId, 50);
    const input = {
      date: '2026-03-28',
      homeTeamId: 'home' as TeamId,
      awayTeamId: 'away' as TeamId,
      homePlan: home.plan,
      awayPlan: away.plan,
      ratings: [...home.ratings, ...away.ratings],
      health: [],
      regulationInnings: 9,
      maximumInnings: 11,
    };
    const first = simulateRatingBasedGame({ ...input, random: new LcgRandom(42) });
    const second = simulateRatingBasedGame({ ...input, random: new LcgRandom(42) });

    expect(first).toEqual(second);
    expect(first.innings?.length).toBeGreaterThanOrEqual(9);
    expect(first.innings?.length).toBeLessThanOrEqual(11);
    expect(first).toMatchObject({ simulationModel: 'PLAYER_RATINGS_V1' });
  });

  it('rewards a materially stronger roster over a deterministic sample', () => {
    const strong = team('strong' as TeamId, 70);
    const weak = team('weak' as TeamId, 35);
    const random = new LcgRandom(2026);
    let strongWins = 0;
    let weakWins = 0;
    let totalRuns = 0;
    for (let index = 0; index < 200; index += 1) {
      const game = simulateRatingBasedGame({
        date: `2026-04-${String((index % 28) + 1).padStart(2, '0')}`,
        homeTeamId: strong.plan.teamId,
        awayTeamId: weak.plan.teamId,
        homePlan: strong.plan,
        awayPlan: weak.plan,
        ratings: [...strong.ratings, ...weak.ratings],
        health: [],
        regulationInnings: 9,
        maximumInnings: 11,
        random,
      });
      totalRuns += game.homeRuns + game.awayRuns;
      if (game.homeRuns > game.awayRuns) strongWins += 1;
      else if (game.awayRuns > game.homeRuns) weakWins += 1;
    }
    expect(strongWins).toBeGreaterThan(weakWins * 2);
    expect(totalRuns / 400).toBeGreaterThan(2.5);
    expect(totalRuns / 400).toBeLessThan(7.5);
  });
});
