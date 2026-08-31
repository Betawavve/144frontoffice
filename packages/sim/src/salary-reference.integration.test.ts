import type {
  KboSalaryReferenceSnapshot,
  KboSeasonRules,
  LeagueSnapshot,
  PeopleSnapshot,
  PlayerId,
  PlayerPosition,
  PlayerSimulationSeed,
  RegisteredPerson,
  TeamId,
} from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import rulesJson from '../../../data/rules/kbo-2026.json';
import leagueJson from '../../../data/snapshots/kbo-2026-season-start/league.json';
import peopleJson from '../../../data/snapshots/kbo-2026-season-start/people.json';
import salaryJson from '../../../data/snapshots/kbo-2026-season-start/salaries.json';
import { createNewGame } from './index';

const league = leagueJson as unknown as LeagueSnapshot;
const people = peopleJson as unknown as PeopleSnapshot;
const salaryReference = salaryJson as unknown as KboSalaryReferenceSnapshot;
const rules = rulesJson as KboSeasonRules;
const playerSeeds = people.teams.flatMap((team) =>
  team.people.flatMap((person): PlayerSimulationSeed[] => {
    if (person.kind !== 'PLAYER' || !isPlayerPosition(person.role)) return [];
    return [
      {
        playerId: person.id as unknown as PlayerId,
        teamId: team.teamId,
        position: person.role,
        displayName: person.displayName,
        rookie: person.tags.includes('ROOKIE'),
        foreignCategory: person.tags.includes('FOREIGN_PLAYER')
          ? 'STANDARD_FOREIGN'
          : person.tags.includes('ASIAN_QUOTA')
            ? 'ASIAN_QUOTA'
            : undefined,
      },
    ];
  }),
);

describe('2026 KBO official salary calibration', () => {
  it('matches disclosed salaries and team payroll totals while keeping non-FA deals to one year', () => {
    const game = createNewGame(
      league,
      'lg' as TeamId,
      'salary-reference-seed',
      'salary-reference-save',
      '0.16.0',
      playerSeeds,
      rules,
      salaryReference,
    );
    const playerById = new Map(playerSeeds.map((player) => [player.playerId, player]));

    for (const team of salaryReference.teams) {
      const total = (game.playerContracts ?? [])
        .filter((contract) => {
          const player = playerById.get(contract.playerId);
          return (
            contract.teamId === team.teamId &&
            contract.kind === 'DOMESTIC' &&
            contract.status === 'ACTIVE' &&
            !player?.rookie
          );
        })
        .reduce((sum, contract) => sum + contract.annualSalaryMillionsKrw, 0);
      expect(total).toBeCloseTo(team.totalSalaryMillionsKrw, 0);
    }

    for (const disclosed of salaryReference.disclosedPlayers) {
      const player = playerSeeds.find(
        (candidate) =>
          candidate.teamId === disclosed.teamId &&
          normalizeName(candidate.displayName ?? '') === normalizeName(disclosed.displayName),
      );
      expect(player, `${disclosed.teamId} ${disclosed.displayName}`).toBeDefined();
      expect(
        game.playerContracts?.find(
          (contract) =>
            contract.playerId === player?.playerId &&
            contract.teamId === disclosed.teamId &&
            contract.status === 'ACTIVE',
        )?.annualSalaryMillionsKrw,
      ).toBe(disclosed.annualSalaryMillionsKrw);
    }

    expect(
      game.playerContracts?.every(
        (contract) => contract.startSeason === 2026 && contract.endSeason === 2026,
      ),
    ).toBe(true);
    expect(
      game.playerContracts
        ?.filter((contract) => playerById.get(contract.playerId)?.rookie)
        .every(
          (contract) =>
            contract.annualSalaryMillionsKrw >= salaryReference.minimumAnnualSalaryMillionsKrw &&
            contract.annualSalaryMillionsKrw <= 50,
        ),
    ).toBe(true);
  });
});

function isPlayerPosition(role: RegisteredPerson['role']): role is PlayerPosition {
  return ['PITCHER', 'CATCHER', 'INFIELDER', 'OUTFIELDER'].includes(role);
}

function normalizeName(value: string): string {
  return value.replace(/\s+/g, '');
}
