import type {
  GameState,
  KboSeasonRules,
  LeagueSnapshot,
  PlayerId,
  PlayerSimulationSeed,
  TeamId,
} from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import rulesJson from '../../../data/rules/kbo-2026.json';
import { advanceWeek, createNewGame, resolveWeeklyOfficeEvent } from './index';

const rules = rulesJson as KboSeasonRules;
const teams = Array.from({ length: 10 }, (_, index) => String.fromCharCode(97 + index) as TeamId);
const snapshot: LeagueSnapshot = {
  snapshotDate: '2026-03-28',
  season: 2026,
  gamesPerTeam: 144,
  sourceUrl: 'https://example.test/official',
  sourceStatus: 'OFFICIAL',
  teams: teams.map((id) => ({
    id,
    name: `Team ${id}`,
    shortName: id.toUpperCase(),
    games: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    sourceStatus: 'OFFICIAL',
  })),
};
const players: PlayerSimulationSeed[] = teams.flatMap((teamId) =>
  Array.from({ length: 35 }, (_, index) => ({
    playerId: `${teamId}-futures-player-${index}` as PlayerId,
    teamId,
    position:
      index < 15 ? 'PITCHER' : index < 18 ? 'CATCHER' : index < 27 ? 'INFIELDER' : 'OUTFIELDER',
  })),
);

describe('Futures league', () => {
  it('simulates deterministic games, standings, player usage, and development records', () => {
    const initial = createNewGame(
      snapshot,
      'a' as TeamId,
      'futures-seed',
      'futures-save',
      '0.12.0',
      players,
      rules,
    );
    const first = advanceWeek(resolveEvent(initial), 'DEVELOP', rules);
    const second = advanceWeek(resolveEvent(initial), 'DEVELOP', rules);

    expect(first.futuresStandings).toEqual(second.futuresStandings);
    expect(first.futuresPlayerStats).toEqual(second.futuresPlayerStats);
    expect(first.futuresStandings).toHaveLength(10);
    expect(first.futuresStandings?.every((standing) => standing.games === 3)).toBe(true);
    expect(first.futuresStandings?.reduce((sum, standing) => sum + standing.wins, 0)).toBe(
      first.futuresStandings?.reduce((sum, standing) => sum + standing.losses, 0),
    );
    expect(first.futuresPlayerStats?.some((stat) => stat.games === 3)).toBe(true);
    expect(first.reports.some((report) => report.id.startsWith('futures-week:'))).toBe(true);
    expect(
      first.clubFinances?.find((finance) => finance.teamId === ('a' as TeamId))
        ?.seasonRevenueMillionsKrw,
    ).toBeGreaterThan(0);
    expect(first.reports.some((report) => report.id.startsWith('finance-week:'))).toBe(true);
  });
});

function resolveEvent(state: GameState): GameState {
  const event = state.weeklyEvents?.find((entry) => entry.status === 'OPEN');
  if (!event) return state;
  const option = event.options.find((entry) => !entry.followUp) ?? event.options[0];
  return resolveWeeklyOfficeEvent(state, event.id, option.id);
}
