import type {
  KboSeasonRules,
  LeagueSnapshot,
  PeopleSnapshot,
  PlayerContractProfileOverride,
  PlayerId,
  PlayerPosition,
  PlayerSimulationSeed,
  TeamId,
} from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import contractProfileOverridesJson from '../../../data/game/player-contract-profile-overrides.json';
import rulesJson from '../../../data/rules/kbo-2026.json';
import leagueJson from '../../../data/snapshots/kbo-2026-season-start/league.json';
import peopleJson from '../../../data/snapshots/kbo-2026-season-start/people.json';
import { advanceWeek, createNewGame, resolveWeeklyOfficeEvent } from './index';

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
      '0.7.0',
      players,
      rules,
    );
    const event = initial.weeklyEvents?.find((entry) => entry.status === 'OPEN');
    const prepared = event
      ? resolveWeeklyOfficeEvent(
          initial,
          event.id,
          (event.options.find((option) => !option.followUp) ?? event.options[0]).id,
        )
      : initial;
    const next = advanceWeek(prepared, 'ALIGN', rules);

    expect(players).toHaveLength(621);
    expect(initial.truePlayerRatings).toHaveLength(621);
    expect(initial.scoutingReports).toHaveLength(
      players.filter((player) => player.teamId === ('lg' as TeamId)).length,
    );
    expect(initial.playerContractProfiles).toHaveLength(621);
    expect(initial.playerContracts).toHaveLength(621);
    expect(initial.managerRelationships).toHaveLength(10);
    expect(initial.foreignNegotiations).toHaveLength(
      players.filter((player) => player.foreignCategory).length,
    );
    for (const team of league.teams) {
      expect(
        initial.organizationAssignments?.filter(
          (assignment) => assignment.teamId === team.id && assignment.level === 'KBO_ACTIVE',
        ),
      ).toHaveLength(29);
    }
    expect(
      initial.playerContractProfiles
        ?.find((profile) => profile.playerId === ('kbo-2026-reg-kia-p-041' as PlayerId))
        ?.teamAffinities.find((affinity) => affinity.teamId === ('kia' as TeamId))?.score,
    ).toBe(100);
    expect(
      initial.playerContractProfiles?.find(
        (profile) => profile.playerId === ('kbo-2026-reg-samsung-p-059' as PlayerId),
      )?.salarySensitivity,
    ).toBe(95);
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
  const overrides = contractProfileOverridesJson.profiles as Readonly<
    Record<string, PlayerContractProfileOverride>
  >;
  return snapshot.teams.flatMap((team) =>
    team.people.flatMap((person) =>
      person.kind === 'PLAYER' && isPlayerPosition(person.role)
        ? [
            {
              playerId: person.id as unknown as PlayerSimulationSeed['playerId'],
              teamId: team.teamId,
              position: person.role,
              displayName: person.displayName,
              foreignCategory: person.tags.includes('FOREIGN_PLAYER')
                ? ('STANDARD_FOREIGN' as const)
                : person.tags.includes('ASIAN_QUOTA')
                  ? ('ASIAN_QUOTA' as const)
                  : undefined,
              contractProfileOverride: overrides[person.id],
            },
          ]
        : [],
    ),
  );
}

function isPlayerPosition(value: string): value is PlayerPosition {
  return ['PITCHER', 'CATCHER', 'INFIELDER', 'OUTFIELDER'].includes(value);
}
