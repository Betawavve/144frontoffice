import type {
  GameState,
  KboSeasonRules,
  LeagueSnapshot,
  PlayerId,
  PlayerSimulationSeed,
  TeamId,
} from '@fo144/domain';
import { generateWeeklyOfficeEvent } from '@fo144/events';
import { describe, expect, it } from 'vitest';
import rulesJson from '../../../data/rules/kbo-2026.json';
import {
  advanceWeek,
  approvePlayerReturn,
  createNewGame,
  expireTemporaryForeignReplacements,
  resolveWeeklyOfficeEvent,
  SeededPrng,
  submitScoutedForeignOffer,
} from './index';

const rules = rulesJson as KboSeasonRules;
const selectedTeamId = 'a' as TeamId;
const foreignPlayerId = 'a-event-player-0' as PlayerId;
const snapshot: LeagueSnapshot = {
  snapshotDate: '2026-03-28',
  season: 2026,
  gamesPerTeam: 144,
  sourceUrl: 'https://example.test/official',
  sourceStatus: 'OFFICIAL',
  teams: Array.from({ length: 10 }, (_, index) => ({
    id: String.fromCharCode(97 + index) as TeamId,
    name: `Team ${index + 1}`,
    shortName: `T${index + 1}`,
    games: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    sourceStatus: 'OFFICIAL' as const,
  })),
};
const players: PlayerSimulationSeed[] = snapshot.teams.flatMap((team) =>
  Array.from({ length: 35 }, (_, index) => ({
    playerId: `${team.id}-event-player-${index}` as PlayerId,
    teamId: team.id,
    position:
      index < 15
        ? ('PITCHER' as const)
        : index < 18
          ? ('CATCHER' as const)
          : index < 27
            ? ('INFIELDER' as const)
            : ('OUTFIELDER' as const),
    foreignCategory:
      team.id === selectedTeamId && index === 0 ? ('STANDARD_FOREIGN' as const) : undefined,
  })),
);

describe('varied weekly front-office events', () => {
  it('pauses the week for one decision and avoids repeating recent event families', () => {
    let state = create();
    const first = currentEvent(state);
    expect(first.status).toBe('OPEN');
    expect(() => advanceWeek(state, 'ALIGN', rules)).toThrow('핵심 안건');

    const seenFamilies = [first.family];
    for (let index = 0; index < 5; index += 1) {
      const event = currentEvent(state);
      const option = event.options.find((entry) => !entry.followUp) ?? event.options[0];
      state = resolveWeeklyOfficeEvent(state, event.id, option.id);
      expect(state.weeklyEvents?.find((entry) => entry.id === event.id)?.status).toBe('RESOLVED');
      state = advanceWeek(state, 'ALIGN', rules);
      const nextEvent = currentEvent(state);
      expect(seenFamilies.slice(-3)).not.toContain(nextEvent.family);
      seenFamilies.push(nextEvent.family);
    }
  });

  it('turns an injured foreign player into a stop event and creates replacement candidates', () => {
    const initial = create();
    const injured: GameState = {
      ...initial,
      week: 2,
      weeklyEvents: [],
      playerHealth: initial.playerHealth?.map((health) =>
        health.playerId === foreignPlayerId
          ? {
              ...health,
              availability: 'INJURED' as const,
              injury: {
                id: 'forced-foreign-injury',
                label: '어깨 피로 누적',
                severity: 'MAJOR' as const,
                occurredDate: initial.currentDate,
                expectedReturnDate: '2026-05-09',
                daysRemaining: 42,
                sourceStatus: 'GAME_GENERATED' as const,
                gameGenerated: true as const,
              },
            }
          : health,
      ),
    };
    const event = generateWeeklyOfficeEvent(injured, SeededPrng.fromSeed('foreign-injury-event'));
    expect(event).toMatchObject({
      family: 'FOREIGN_INJURY',
      urgency: 'STOP',
      targetPlayerId: foreignPlayerId,
    });
    const withEvent = { ...injured, weeklyEvents: event ? [event] : [] };
    const resolved = resolveWeeklyOfficeEvent(
      withEvent,
      event?.id ?? 'missing',
      'TEMP_FOREIGN_SCOUT',
    );
    expect(resolved.foreignScoutCandidates).toHaveLength(3);
    expect(
      resolved.foreignScoutCandidates?.every(
        (candidate) =>
          candidate.replacementForPlayerId === foreignPlayerId && candidate.temporaryWeeks === 6,
      ),
    ).toBe(true);
    expect(resolved.weeklyEvents?.[0]).toMatchObject({
      status: 'RESOLVED',
      selectedOptionId: 'TEMP_FOREIGN_SCOUT',
    });

    const candidate = resolved.foreignScoutCandidates?.[0];
    if (!candidate) throw new Error('대체 외국인 후보가 없습니다.');
    const signed = submitScoutedForeignOffer(resolved, candidate.id, 10_000);
    const temporaryContract = signed.playerContracts?.find(
      (contract) => contract.playerId === candidate.playerId,
    );
    expect(temporaryContract).toMatchObject({
      status: 'ACTIVE',
      temporaryReplacementForPlayerId: foreignPlayerId,
      temporaryEndDate: '2026-05-09',
    });
    expect(
      signed.playerContracts?.find((contract) => contract.playerId === foreignPlayerId)?.status,
    ).toBe('ACTIVE');
    expect(
      signed.organizationAssignments?.find(
        (assignment) => assignment.playerId === candidate.playerId,
      )?.level,
    ).toBe('KBO_ACTIVE');

    const readyToReturn: GameState = {
      ...signed,
      playerHealth: signed.playerHealth?.map((health) =>
        health.playerId === foreignPlayerId
          ? { ...health, availability: 'REHAB' as const, rehabWeeks: 1 }
          : health,
      ),
    };
    const returned = approvePlayerReturn(readyToReturn, foreignPlayerId);
    expect(
      returned.playerContracts?.find((contract) => contract.playerId === candidate.playerId)
        ?.status,
    ).toBe('EXPIRED');
    expect(
      returned.organizationAssignments?.find(
        (assignment) => assignment.playerId === candidate.playerId,
      )?.level,
    ).toBe('OVERSEAS');

    const expired = expireTemporaryForeignReplacements(signed, '2026-05-09');
    expect(
      expired.playerContracts?.find((contract) => contract.playerId === candidate.playerId)?.status,
    ).toBe('EXPIRED');
    expect(
      expired.organizationAssignments?.find(
        (assignment) => assignment.playerId === candidate.playerId,
      )?.level,
    ).toBe('OVERSEAS');
  });
});

function create(): GameState {
  return createNewGame(
    snapshot,
    selectedTeamId,
    'weekly-event-seed',
    'weekly-event-save',
    '0.8.0',
    players,
    rules,
  );
}

function currentEvent(state: GameState) {
  const event = state.weeklyEvents?.find(
    (entry) => entry.season === state.season && entry.week === state.week,
  );
  if (!event) throw new Error('Expected a weekly event');
  return event;
}
