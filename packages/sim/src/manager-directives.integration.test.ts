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
  advanceWeek,
  assignPlayerToLevel,
  createNewGame,
  forceManagerDirective,
  requestBattingOrderOpinion,
  requestCallUp,
  requestPlayerUsageOpinion,
  resolveWeeklyOfficeEvent,
} from './index';

const rules = rulesJson as KboSeasonRules;
const selectedTeamId = 'a' as TeamId;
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
  Array.from({ length: 16 }, (_, index) => ({
    playerId: `${team.id}-directive-player-${index}` as PlayerId,
    teamId: team.id,
    position:
      index < 6
        ? ('PITCHER' as const)
        : index === 6
          ? ('CATCHER' as const)
          : index < 12
            ? ('INFIELDER' as const)
            : ('OUTFIELDER' as const),
  })),
);

describe('weekly GM-manager directives', () => {
  it('gives an established high-reputation GM more influence than a rookie GM', () => {
    const target = 'a-directive-player-11' as PlayerId;
    const rookie = create();
    const veteran: GameState = {
      ...rookie,
      career: rookie.career
        ? {
            ...rookie.career,
            reputation: 80,
            history: [
              {
                season: 2025,
                teamId: selectedTeamId,
                regularSeasonRank: 3,
                wins: 82,
                losses: 62,
                draws: 0,
                postseasonFinish: 'PLAYOFF',
                ownerEvaluation: 75,
              },
            ],
          }
        : undefined,
    };

    const rookieResult = requestPlayerUsageOpinion(rookie, target, 'START');
    const veteranResult = requestPlayerUsageOpinion(veteran, target, 'START');
    expect(veteranResult.managerDirectives?.at(-1)?.decisionScore).toBeGreaterThan(
      rookieResult.managerDirectives?.at(-1)?.decisionScore ?? 0,
    );
  });

  it('lets the manager reject a Futures call-up and lets the GM force it with conflict', () => {
    const target = 'a-directive-player-15' as PlayerId;
    const prepared = weakenTargetAndManager(
      assignPlayerToLevel(create(), target, 'FUTURES'),
      target,
    );
    const rejected = requestCallUp(prepared, target);
    const directive = rejected.managerDirectives?.at(-1);
    expect(directive?.status).toBe('REJECTED');

    const forced = forceManagerDirective(rejected, directive?.id ?? 'missing');
    expect(forced.managerDirectives?.at(-1)).toMatchObject({ status: 'FORCED', forced: true });
    expect(
      forced.organizationAssignments?.find((assignment) => assignment.playerId === target)?.level,
    ).toBe('KBO_ACTIVE');
    expect(
      forced.managerRelationships?.find((relationship) => relationship.teamId === selectedTeamId),
    ).toMatchObject({ forcedDirectiveCount: 1 });
    expect(
      forced.managerRelationships?.find((relationship) => relationship.teamId === selectedTeamId)
        ?.conflictLevel,
    ).toBeGreaterThan(0);
  });

  it('applies a forced batting-order opinion to every selected-team game that week', () => {
    const target = 'a-directive-player-11' as PlayerId;
    const prepared = weakenTargetAndManager(create(), target);
    const rejected = requestBattingOrderOpinion(prepared, target, 1);
    expect(rejected.managerDirectives?.at(-1)?.status).toBe('REJECTED');
    const forced = forceManagerDirective(
      rejected,
      rejected.managerDirectives?.at(-1)?.id ?? 'missing',
    );
    const played = advanceWeek(resolveOpenEvent(forced), 'ALIGN', rules);
    const selectedGames = played.lastWeekGames.filter(
      (game) => game.homeTeamId === selectedTeamId || game.awayTeamId === selectedTeamId,
    );
    expect(selectedGames).toHaveLength(6);
    for (const game of selectedGames) {
      const plan = game.homeTeamId === selectedTeamId ? game.homePlan : game.awayPlan;
      expect(plan?.lineupPlayerIds[0]).toBe(target);
      expect(plan?.gmOverrideApplied).toBe(true);
    }
  });

  it('can force a pitcher start after the manager rejects the usage opinion', () => {
    const target = 'a-directive-player-5' as PlayerId;
    const prepared = weakenTargetAndManager(create(), target);
    const rejected = requestPlayerUsageOpinion(prepared, target, 'START');
    expect(rejected.managerDirectives?.at(-1)?.status).toBe('REJECTED');
    const forced = forceManagerDirective(
      rejected,
      rejected.managerDirectives?.at(-1)?.id ?? 'missing',
    );
    const played = advanceWeek(resolveOpenEvent(forced), 'ALIGN', rules);
    const selectedGame = played.lastWeekGames.find(
      (game) => game.homeTeamId === selectedTeamId || game.awayTeamId === selectedTeamId,
    );
    const plan =
      selectedGame?.homeTeamId === selectedTeamId ? selectedGame.homePlan : selectedGame?.awayPlan;
    expect(plan?.starterId).toBe(target);
    expect(plan?.gmOverrideApplied).toBe(true);
  });
});

function create(): GameState {
  return createNewGame(
    snapshot,
    selectedTeamId,
    'manager-directive-seed',
    'directive-save',
    '0.6.0',
    players,
    rules,
  );
}

function resolveOpenEvent(state: GameState): GameState {
  const event = state.weeklyEvents?.find((entry) => entry.status === 'OPEN');
  if (!event) return state;
  const option = event.options.find((entry) => !entry.followUp) ?? event.options[0];
  return resolveWeeklyOfficeEvent(state, event.id, option.id);
}

function weakenTargetAndManager(state: GameState, target: PlayerId): GameState {
  return {
    ...state,
    teams: state.teams.map((team) =>
      team.id === selectedTeamId ? { ...team, managerTrust: 0 } : team,
    ),
    truePlayerRatings: state.truePlayerRatings?.map((rating) =>
      rating.teamId === selectedTeamId
        ? setRatingValue(rating, rating.playerId === target ? 20 : 80)
        : rating,
    ),
    rngState: 1,
  };
}

function setRatingValue(
  rating: NonNullable<GameState['truePlayerRatings']>[number],
  value: number,
): NonNullable<GameState['truePlayerRatings']>[number] {
  return {
    ...rating,
    overall: value,
    hitter: rating.hitter
      ? {
          contact: value,
          power: value,
          discipline: value,
          avoidStrikeout: value,
          speed: value,
          defense: value,
        }
      : undefined,
    pitcher: rating.pitcher
      ? { stuff: value, control: value, movement: value, stamina: value }
      : undefined,
  };
}
