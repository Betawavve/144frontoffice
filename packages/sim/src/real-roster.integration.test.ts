import type {
  KboSeasonRules,
  LeagueSnapshot,
  PeopleSnapshot,
  PlayerPosition,
  PlayerSimulationSeed,
  TeamId,
} from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import rulesJson from '../../../data/rules/kbo-2026.json';
import leagueJson from '../../../data/snapshots/kbo-2026-season-start/league.json';
import peopleJson from '../../../data/snapshots/kbo-2026-season-start/people.json';
import { advanceWeek, createNewGame } from './index';

const rules = rulesJson as KboSeasonRules;
const league = leagueJson as unknown as LeagueSnapshot;
const people = peopleJson as unknown as PeopleSnapshot;

describe('official 2026 registration pool game integration', () => {
  it('builds manager lineups for all ten clubs and completes an opening week', () => {
    const players = playerSeeds(people);
    const initial = createNewGame(
      league,
      'lg' as TeamId,
      'real-roster-integration',
      'real-roster-save',
      '0.4.0',
      players,
      rules,
    );
    const next = advanceWeek(initial, 'ALIGN', rules);

    expect(players).toHaveLength(621);
    expect(initial.truePlayerRatings).toHaveLength(621);
    expect(initial.scoutingReports).toHaveLength(
      players.filter((player) => player.teamId === ('lg' as TeamId)).length,
    );
    expect(next.lastWeekGames).toHaveLength(30);
    expect(
      next.lastWeekGames.every(
        (game) =>
          game.simulationModel === 'PLAYER_RATINGS_V1' &&
          game.homePlan?.lineupPlayerIds.length === 9 &&
          game.awayPlan?.lineupPlayerIds.length === 9,
      ),
    ).toBe(true);
  });
});

function playerSeeds(snapshot: PeopleSnapshot): PlayerSimulationSeed[] {
  return snapshot.teams.flatMap((team) =>
    team.people.flatMap((person) =>
      person.kind === 'PLAYER' && isPlayerPosition(person.role)
        ? [
            {
              playerId: person.id as unknown as PlayerSimulationSeed['playerId'],
              teamId: team.teamId,
              position: person.role,
            },
          ]
        : [],
    ),
  );
}

function isPlayerPosition(value: string): value is PlayerPosition {
  return ['PITCHER', 'CATCHER', 'INFIELDER', 'OUTFIELDER'].includes(value);
}
