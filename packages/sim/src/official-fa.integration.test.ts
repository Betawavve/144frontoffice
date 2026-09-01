import type {
  KboFreeAgentReferenceSnapshot,
  KboSeasonRules,
  LeagueSnapshot,
  PeopleSnapshot,
  PlayerId,
  PlayerSimulationSeed,
} from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import rulesJson from '../../../data/rules/kbo-2026.json';
import faJson from '../../../data/snapshots/kbo-2026-season-start/fa-2026.json';
import leagueJson from '../../../data/snapshots/kbo-2026-season-start/league.json';
import peopleJson from '../../../data/snapshots/kbo-2026-season-start/people.json';
import { advanceOffseasonStage, createNewGameFromStoveLeague } from './index';

const rules = rulesJson as KboSeasonRules;
const league = leagueJson as unknown as LeagueSnapshot;
const people = peopleJson as unknown as PeopleSnapshot;
const faReference = faJson as unknown as KboFreeAgentReferenceSnapshot;

describe('official 2026 KBO free-agent class', () => {
  it('opens the market with exactly the 21 approved players and their original clubs', () => {
    const opening = createNewGameFromStoveLeague(
      league,
      league.teams[0].id,
      'official-fa-class',
      'official-fa-save',
      '0.17.0',
      playerSeeds(),
      rules,
      undefined,
      faReference,
    );
    const market = advanceOffseasonStage(opening);
    const entries = market.offseason?.freeAgents ?? [];

    expect(faReference.players).toHaveLength(21);
    expect(entries).toHaveLength(21);
    expect(entries.every((entry) => entry.eligibilitySourceStatus === 'OFFICIAL')).toBe(true);
    expect(
      entries.find((entry) => entry.playerId === ('kbo-2026-reg-doosan-p-044' as PlayerId)),
    ).toMatchObject({ originalTeamId: 'kia' });
    expect(
      entries.find((entry) => entry.playerId === ('kbo-2026-reg-samsung-p-059' as PlayerId)),
    ).toMatchObject({ originalTeamId: 'kia' });
    expect(
      entries.find((entry) => entry.playerId === ('kbo-2026-reg-hanwha-p-037' as PlayerId)),
    ).toMatchObject({ originalTeamId: 'kt' });
  });
});

function playerSeeds(): PlayerSimulationSeed[] {
  const officialById = new Map(faReference.players.map((player) => [player.playerId, player]));
  const base = people.teams.flatMap((team) =>
    team.people.flatMap((person) => {
      if (person.kind !== 'PLAYER' || !isPlayerPosition(person.role)) return [];
      const playerId = person.id as unknown as PlayerId;
      return [
        {
          playerId,
          teamId: officialById.get(playerId)?.originalTeamId ?? team.teamId,
          salaryReferenceTeamId: team.teamId,
          position: person.role,
          displayName: person.displayName,
        },
      ];
    }),
  );
  const known = new Set(base.map((player) => player.playerId));
  return [
    ...base,
    ...faReference.players
      .filter((player) => !known.has(player.playerId))
      .map((player) => ({
        playerId: player.playerId,
        teamId: player.originalTeamId,
        position: player.position,
        displayName: player.displayName,
      })),
  ];
}

function isPlayerPosition(value: string): value is PlayerSimulationSeed['position'] {
  return ['PITCHER', 'CATCHER', 'INFIELDER', 'OUTFIELDER'].includes(value);
}
