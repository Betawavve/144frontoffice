import type {
  GameState,
  KboSeasonRules,
  LeagueSnapshot,
  PlayerId,
  PlayerSimulationSeed,
  TeamId,
} from '@fo144/domain';
import { rulesForSeason } from '@fo144/rules';
import { describe, expect, it } from 'vitest';
import rulesJson from '../../../data/rules/kbo-2026.json';
import {
  acceptGmJobOffer,
  advanceAmateurDraftPick,
  advanceOffseasonStage,
  advanceWeek,
  autoCompleteAmateurDraft,
  chooseSpringCampPlan,
  chooseStaffPlan,
  createNewGame,
  nextSeasonNarrativeCheckpoint,
  resolveSeasonNarrative,
  resolveWeeklyOfficeEvent,
  selectAmateurProspect,
  selectSponsorOffer,
  startNextSeason,
} from './index';

const rules = rulesJson as KboSeasonRules;
const teamIds = Array.from({ length: 10 }, (_, index) => String.fromCharCode(97 + index) as TeamId);
const snapshot: LeagueSnapshot = {
  snapshotDate: '2026-03-28',
  season: 2026,
  gamesPerTeam: 144,
  sourceUrl: 'https://example.test/official',
  sourceStatus: 'OFFICIAL',
  teams: teamIds.map((id) => ({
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
const players: PlayerSimulationSeed[] = teamIds.flatMap((teamId) =>
  Array.from({ length: 35 }, (_, index) => ({
    playerId: `${teamId}-soak-player-${index}` as PlayerId,
    teamId,
    position:
      index < 15 ? 'PITCHER' : index < 18 ? 'CATCHER' : index < 27 ? 'INFIELDER' : 'OUTFIELDER',
  })),
);

describe('long-running career', () => {
  it('completes ten seasons with annual postseason, draft, finances, and bounded rosters/save size', () => {
    let state = createNewGame(
      snapshot,
      'a' as TeamId,
      'ten-season-soak',
      'ten-season-save',
      '0.13.0',
      players,
      rules,
    );

    for (let season = 2026; season <= 2035; season += 1) {
      state = resolveOpenEvent(state);
      state = {
        ...state,
        teams: state.teams.map((team, index) => ({
          ...team,
          games: 144,
          wins: 92 - index * 4,
          losses: 52 + index * 4,
          draws: 0,
        })),
      };
      state = advanceWeek(state, 'ALIGN');
      expect(state.seasonPhase).toBe('POSTSEASON');
      for (let round = 0; round < 4; round += 1) state = advanceWeek(state, 'ALIGN');
      expect(state.seasonPhase).toBe('OFFSEASON');
      expect(state.postseason?.completedSeries).toHaveLength(4);

      if (state.career?.employmentStatus === 'FREE_AGENT') {
        const offer = state.career.jobOffers[0];
        if (!offer) throw new Error('단장 구직 오퍼가 없습니다.');
        state = acceptGmJobOffer(state, offer.id);
      }
      state = completeOffseason(state);
      expect(state.offseason?.amateurDraft.selections).toHaveLength(110);
      assertRosterLimits(state);

      state = startNextSeason(state, rulesForSeason(rules, season + 1));
      expect(state.season).toBe(season + 1);
      expect(state.futuresStandings?.every((standing) => standing.games === 0)).toBe(true);
    }

    expect(state.season).toBe(2036);
    expect(state.career?.history).toHaveLength(10);
    expect(new TextEncoder().encode(JSON.stringify(state)).byteLength).toBeLessThan(
      10 * 1024 * 1024,
    );
  });
});

function completeOffseason(state: GameState): GameState {
  let next = advanceOffseasonStage(state);
  while (next.offseason?.amateurDraft.status === 'IN_PROGRESS') {
    const draft = next.offseason.amateurDraft;
    const round = Math.floor((draft.nextOverallPick - 1) / draft.order.length) + 1;
    if (round > draft.directRounds) {
      next = autoCompleteAmateurDraft(next);
      continue;
    }
    const currentTeamId = draft.order[(draft.nextOverallPick - 1) % draft.order.length];
    if (currentTeamId !== next.selectedTeamId) {
      next = advanceAmateurDraftPick(next);
      continue;
    }
    const prospect = draft.prospects.find((entry) => !entry.draftedByTeamId);
    if (!prospect) throw new Error('신인 후보가 없습니다.');
    next = selectAmateurProspect(next, prospect.playerId);
  }
  next = advanceOffseasonStage(next);
  next = advanceOffseasonStage(next);
  next = advanceOffseasonStage(next);
  next = advanceOffseasonStage(next);
  next = chooseStaffPlan(next, 'RETAIN');
  next = advanceOffseasonStage(next);
  const sponsorId = next.offseason?.sponsorOffers[0]?.id;
  if (!sponsorId) throw new Error('스폰서 제안이 없습니다.');
  next = selectSponsorOffer(next, sponsorId);
  next = advanceOffseasonStage(next);
  next = chooseSpringCampPlan(next, 'BALANCED');
  next = advanceOffseasonStage(next);
  let checkpoint = nextSeasonNarrativeCheckpoint(next);
  while (checkpoint) {
    next = resolveSeasonNarrative(
      next,
      checkpoint.type,
      checkpoint.type === 'OWNER_PRESEASON'
        ? 'CONTEND'
        : checkpoint.type === 'PRESS_POSTSEASON'
          ? 'TAKE_RESPONSIBILITY'
          : 'STAY_BALANCED',
    );
    checkpoint = nextSeasonNarrativeCheckpoint(next);
  }
  return next;
}

function resolveOpenEvent(state: GameState): GameState {
  const event = state.weeklyEvents?.find(
    (entry) =>
      entry.teamId === state.selectedTeamId &&
      entry.season === state.season &&
      entry.week === state.week &&
      entry.status === 'OPEN',
  );
  if (!event) return state;
  const option = event.options.find((entry) => !entry.followUp) ?? event.options[0];
  return resolveWeeklyOfficeEvent(state, event.id, option.id);
}

function assertRosterLimits(state: GameState): void {
  const limit = state.seasonRules?.roster.organizationPlayerLimit ?? 68;
  for (const team of state.teams) {
    const count =
      state.organizationAssignments?.filter(
        (assignment) =>
          assignment.teamId === team.id &&
          !['OVERSEAS', 'MILITARY', 'FREE_AGENT'].includes(assignment.level),
      ).length ?? 0;
    expect(count).toBeLessThanOrEqual(limit);
  }
}
