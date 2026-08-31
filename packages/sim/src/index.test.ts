import type { LeagueSnapshot, PlayerId, TeamId } from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import {
  advanceWeek,
  assignPlayerToLevel,
  createNewGame,
  ensureRegisteredPlayers,
  SeededPrng,
} from './index';

const snapshot: LeagueSnapshot = {
  snapshotDate: '2026-03-28',
  season: 2026,
  gamesPerTeam: 144,
  sourceUrl: 'https://example.test/official',
  sourceStatus: 'OFFICIAL',
  teams: [
    ['a', 10, 5],
    ['b', 9, 6],
    ['c', 8, 7],
    ['d', 7, 8],
    ['e', 6, 9],
    ['f', 5, 10],
    ['g', 10, 5],
    ['h', 9, 6],
    ['i', 8, 7],
    ['j', 7, 8],
  ].map(([id, wins, losses]) => ({
    id: id as TeamId,
    name: `Team ${id}`,
    shortName: String(id).toUpperCase(),
    games: Number(wins) + Number(losses),
    wins: Number(wins),
    losses: Number(losses),
    draws: 0,
    sourceStatus: 'OFFICIAL' as const,
  })),
};

describe('SeededPrng', () => {
  it('has a stable golden sequence', () => {
    const prng = SeededPrng.fromSeed('front-office-144');
    expect([prng.nextUint32(), prng.nextUint32(), prng.nextUint32()]).toEqual([
      2_100_785_758, 4_242_769_888, 266_861_583,
    ]);
  });

  it('restores and forks deterministic streams', () => {
    const source = SeededPrng.fromSeed('restore-me');
    source.nextUint32();
    const restored = SeededPrng.restore(source.state);
    expect(restored.nextUint32()).toBe(source.nextUint32());
    expect(restored.fork('games').nextUint32()).not.toBe(restored.fork('events').nextUint32());
  });
});

describe('weekly simulation', () => {
  it('produces the same week from the same state and command', () => {
    const initial = createNewGame(snapshot, 'a' as TeamId, 'seed', 'save-1');
    expect(advanceWeek(initial, 'DEVELOP')).toEqual(advanceWeek(initial, 'DEVELOP'));
  });

  it('keeps league wins and losses balanced', () => {
    const initial = createNewGame(snapshot, 'a' as TeamId, 'seed', 'save-1');
    const next = advanceWeek(initial, 'ALIGN');
    const addedWins = next.teams.reduce(
      (sum, team, index) => sum + team.wins - initial.teams[index].wins,
      0,
    );
    const addedLosses = next.teams.reduce(
      (sum, team, index) => sum + team.losses - initial.teams[index].losses,
      0,
    );
    expect(addedWins).toBe(addedLosses);
    expect(next.currentDate).toBe('2026-04-04');
  });
});

describe('organization assignments', () => {
  it('hydrates old saves and records GM roster planning as game-generated state', () => {
    const playerId = 'kbo-2026-reg-a-p-001' as PlayerId;
    const initial = createNewGame(snapshot, 'a' as TeamId, 'seed', 'save-1');
    const hydrated = ensureRegisteredPlayers(initial, [playerId]);
    const moved = assignPlayerToLevel(hydrated, playerId, 'FUTURES');

    expect(moved.organizationAssignments).toEqual([
      {
        playerId,
        level: 'FUTURES',
        effectiveDate: '2026-03-28',
        sourceStatus: 'GAME_GENERATED',
        gameGenerated: true,
        recallEligibleDate: undefined,
      },
    ]);
    expect(moved.reports[0].gameGenerated).toBe(true);
  });
});
