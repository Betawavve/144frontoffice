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
import {
  advanceOffseasonStage,
  chooseSpringCampPlan,
  chooseStaffPlan,
  createNewGameFromStoveLeague,
  nextSeasonNarrativeCheckpoint,
  resolveSeasonNarrative,
  selectSponsorOffer,
  startNextSeason,
} from './index';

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
  Array.from({ length: 16 }, (_, index) => ({
    playerId: `${teamId}-story-player-${index}` as PlayerId,
    teamId,
    position:
      index < 6 ? 'PITCHER' : index === 6 ? 'CATCHER' : index < 12 ? 'INFIELDER' : 'OUTFIELDER',
  })),
);

describe('light season narrative', () => {
  it('requires a preseason owner goal and press conference and applies the budget allocation', () => {
    let state = completeInitialStoveLeague(
      createNewGameFromStoveLeague(
        snapshot,
        'a' as TeamId,
        'season-story',
        'season-story-save',
        '0.15.0',
        players,
        rules,
      ),
    );
    expect(nextSeasonNarrativeCheckpoint(state)).toEqual({
      type: 'OWNER_PRESEASON',
      season: 2026,
    });
    expect(() => startNextSeason(state, rules)).toThrow('구단주 면담');

    state = resolveSeasonNarrative(state, 'OWNER_PRESEASON', 'CONTEND');
    expect(state.career?.currentContract?.expectation).toBe('CONTEND');
    expect(
      state.clubFinances?.find((finance) => finance.teamId === state.selectedTeamId),
    ).toMatchObject({
      ownerGoal: 'CONTEND',
      payrollBudgetMillionsKrw: 12_000,
      developmentBudgetMillionsKrw: 3_500,
      operationsBudgetMillionsKrw: 2_500,
    });
    expect(nextSeasonNarrativeCheckpoint(state)?.type).toBe('PRESS_PRESEASON');
    state = resolveSeasonNarrative(state, 'PRESS_PRESEASON', 'STAY_BALANCED');
    expect(startNextSeason(state, rules)).toMatchObject({
      season: 2026,
      seasonPhase: 'REGULAR_SEASON',
    });
  });

  it('opens one midseason and one postseason press conference', () => {
    let state = completeInitialStoveLeague(
      createNewGameFromStoveLeague(
        snapshot,
        'a' as TeamId,
        'season-story-cycle',
        'season-story-cycle-save',
        '0.15.0',
        players,
        rules,
      ),
    );
    state = resolveSeasonNarrative(state, 'OWNER_PRESEASON', 'REBUILD');
    state = resolveSeasonNarrative(state, 'PRESS_PRESEASON', 'PROTECT_TEAM');
    state = { ...startNextSeason(state, rules), week: 15 };
    expect(nextSeasonNarrativeCheckpoint(state)).toEqual({
      type: 'PRESS_MIDSEASON',
      season: 2026,
    });
    state = resolveSeasonNarrative(state, 'PRESS_MIDSEASON', 'PROMISE_RESULTS');
    expect(nextSeasonNarrativeCheckpoint(state)).toBeUndefined();

    const ownerBefore = state.career?.ownerConfidence ?? 0;
    state = {
      ...state,
      seasonPhase: 'OFFSEASON',
      career: state.career
        ? {
            ...state.career,
            history: [
              ...state.career.history,
              {
                season: 2026,
                teamId: state.selectedTeamId,
                regularSeasonRank: 6,
                wins: 70,
                losses: 74,
                draws: 0,
                postseasonFinish: 'MISSED',
                ownerEvaluation: 42,
              },
            ],
          }
        : undefined,
    };
    expect(nextSeasonNarrativeCheckpoint(state)?.type).toBe('PRESS_POSTSEASON');
    state = resolveSeasonNarrative(state, 'PRESS_POSTSEASON', 'TAKE_RESPONSIBILITY');
    expect(state.career?.ownerConfidence).toBe(ownerBefore + 3);
  });
});

function completeInitialStoveLeague(state: GameState): GameState {
  let next = advanceOffseasonStage(state);
  next = advanceOffseasonStage(next);
  next = advanceOffseasonStage(next);
  next = chooseStaffPlan(next, 'RETAIN');
  next = advanceOffseasonStage(next);
  const sponsorId = next.offseason?.sponsorOffers[0]?.id;
  if (!sponsorId) throw new Error('스폰서 제안이 없습니다.');
  next = selectSponsorOffer(next, sponsorId);
  next = advanceOffseasonStage(next);
  next = chooseSpringCampPlan(next, 'BALANCED');
  return advanceOffseasonStage(next);
}
