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
  advancePostingMarket,
  createNewGame,
  createPostingCase,
  decidePostingCase,
  domesticExtensionQuote,
  submitDomesticExtensionOffer,
  submitTradeProposal,
} from './index';

const rules = rulesJson as KboSeasonRules;
const selectedTeamId = 'a' as TeamId;
const ownPlayerId = 'a-market-player-1' as PlayerId;
const targetPlayerId = 'b-market-player-1' as PlayerId;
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
    playerId: `${team.id}-market-player-${index}` as PlayerId,
    teamId: team.id,
    position:
      index < 15
        ? ('PITCHER' as const)
        : index < 18
          ? ('CATCHER' as const)
          : index < 27
            ? ('INFIELDER' as const)
            : ('OUTFIELDER' as const),
  })),
);

describe('trade, long-term contract, and posting workflows', () => {
  it('lets the GM propose a favorable pre-deadline trade and moves both contracts and players', () => {
    const initial = withRating(withRating(create(), ownPlayerId, 80), targetPlayerId, 35);
    const traded = submitTradeProposal(initial, 'b' as TeamId, ownPlayerId, targetPlayerId);

    expect(traded.tradeProposals?.at(-1)?.status).toBe('ACCEPTED');
    expect(
      traded.organizationAssignments?.find((entry) => entry.playerId === ownPlayerId),
    ).toMatchObject({ teamId: 'b', level: 'FUTURES' });
    expect(
      traded.organizationAssignments?.find((entry) => entry.playerId === targetPlayerId),
    ).toMatchObject({ teamId: 'a', level: 'FUTURES' });
    expect(
      traded.playerContracts?.find(
        (entry) => entry.playerId === targetPlayerId && entry.status === 'ACTIVE',
      )?.teamId,
    ).toBe('a');
    expect(traded.scoutingReports?.some((entry) => entry.playerId === targetPlayerId)).toBe(true);

    expect(() =>
      submitTradeProposal(
        { ...initial, currentDate: '2026-08-01' },
        'b' as TeamId,
        ownPlayerId,
        targetPlayerId,
      ),
    ).toThrow('2026-07-31');
  });

  it('uses player affinity and salary preferences in a multi-year extension decision', () => {
    const initial = create();
    const quote = domesticExtensionQuote(initial, ownPlayerId, 5);
    const extended = submitDomesticExtensionOffer(initial, ownPlayerId, 5, quote * 1.3);

    expect(extended.contractDecisions?.at(-1)?.accepted).toBe(true);
    expect(
      extended.playerContracts?.find(
        (entry) => entry.playerId === ownPlayerId && entry.status === 'ACTIVE',
      ),
    ).toMatchObject({ startSeason: 2026, endSeason: 2030 });
  });

  it('lets the GM approve a posting request while overseas clubs and the player decide the result', () => {
    const initial = withRating(create(), ownPlayerId, 80);
    const requested = createPostingCase(initial, ownPlayerId);
    const postingCase = requested.postingCases?.at(-1);
    const approved = decidePostingCase(requested, postingCase?.id ?? 'missing', 'APPROVE');
    const completed = advancePostingMarket(approved, postingCase?.id ?? 'missing');

    expect(completed.postingCases?.at(-1)).toMatchObject({
      status: 'TRANSFERRED',
      marketInterest: 'HIGH',
    });
    expect(
      completed.organizationAssignments?.find((entry) => entry.playerId === ownPlayerId)?.level,
    ).toBe('OVERSEAS');
    expect(
      completed.playerContracts?.find(
        (entry) => entry.playerId === ownPlayerId && entry.status === 'RELEASED',
      ),
    ).toBeDefined();
    expect(
      completed.clubFinances?.find((finance) => finance.teamId === selectedTeamId)
        ?.postingRevenueMillionsKrw,
    ).toBeGreaterThan(0);
  });
});

function create(): GameState {
  return createNewGame(
    snapshot,
    selectedTeamId,
    'market-workflow-seed',
    'market-workflow-save',
    '0.9.0',
    players,
    rules,
  );
}

function withRating(state: GameState, playerId: PlayerId, value: number): GameState {
  return {
    ...state,
    truePlayerRatings: state.truePlayerRatings?.map((rating) =>
      rating.playerId === playerId
        ? {
            ...rating,
            overall: value,
            potential: value,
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
          }
        : rating,
    ),
  };
}
