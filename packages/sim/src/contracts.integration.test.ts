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
  createNewGame,
  createOffseasonState,
  nextSeasonNarrativeCheckpoint,
  resolveSeasonNarrative,
  SeededPrng,
  scoutForeignPlayerMarket,
  startNextSeason,
  submitForeignRenewalOffer,
  submitScoutedForeignOffer,
} from './index';

const rules = rulesJson as KboSeasonRules;
const teamA = 'a' as TeamId;
const foreignPlayerId = 'a-foreign-pitcher' as PlayerId;
const snapshot: LeagueSnapshot = {
  snapshotDate: '2026-03-28',
  season: 2026,
  gamesPerTeam: 144,
  sourceUrl: 'https://example.test/official',
  sourceStatus: 'OFFICIAL',
  teams: [
    team('a', 'A 구단'),
    team('b', 'B 구단'),
    team('c', 'C 구단'),
    team('d', 'D 구단'),
    team('e', 'E 구단'),
    team('f', 'F 구단'),
    team('g', 'G 구단'),
    team('h', 'H 구단'),
    team('i', 'I 구단'),
    team('j', 'J 구단'),
  ],
};
const foreignPlayer: PlayerSimulationSeed = {
  playerId: foreignPlayerId,
  teamId: teamA,
  position: 'PITCHER',
  displayName: '테스트 외국인',
  foreignCategory: 'STANDARD_FOREIGN',
};

describe('foreign-player stove league', () => {
  it('allows a player to reject a low renewal offer and accept an improved proposal', () => {
    const initial = readyOffseason({
      ...createNewGame(
        snapshot,
        teamA,
        'foreign-renewal',
        'save-renewal',
        '0.5.0',
        [foreignPlayer],
        rules,
      ),
      seasonPhase: 'OFFSEASON' as const,
    });
    const rejected = submitForeignRenewalOffer(initial, foreignPlayerId, 5);
    const negotiationAfterRejection = rejected.foreignNegotiations?.find(
      (entry) => entry.playerId === foreignPlayerId,
    );

    expect(negotiationAfterRejection?.status).toBe('REJECTED');
    expect(rejected.contractDecisions?.at(-1)?.accepted).toBe(false);

    const accepted = submitForeignRenewalOffer(rejected, foreignPlayerId, 10_000);
    const negotiationAfterAcceptance = accepted.foreignNegotiations?.find(
      (entry) => entry.playerId === foreignPlayerId,
    );
    expect(negotiationAfterAcceptance?.status).toBe('RE_SIGNED');
    expect(accepted.contractDecisions?.at(-1)?.accepted).toBe(true);
    expect(
      accepted.playerContracts?.some(
        (contract) =>
          contract.playerId === foreignPlayerId &&
          contract.startSeason === 2027 &&
          contract.status === 'ACTIVE',
      ),
    ).toBe(true);
    const nextSeason = startNextSeason(accepted, rules2027());
    expect(
      nextSeason.organizationAssignments?.find((entry) => entry.playerId === foreignPlayerId)
        ?.level,
    ).not.toBe('OVERSEAS');
    expect(nextSeason.foreignNegotiations).toEqual([]);
  });

  it('moves an unsigned expiring foreign player out of the active organization next season', () => {
    const initial = readyOffseason({
      ...createNewGame(
        snapshot,
        teamA,
        'foreign-expiry',
        'save-expiry',
        '0.5.0',
        [foreignPlayer],
        rules,
      ),
      seasonPhase: 'OFFSEASON' as const,
    });
    const nextSeason = startNextSeason(initial, rules2027());
    expect(
      nextSeason.organizationAssignments?.find((entry) => entry.playerId === foreignPlayerId)
        ?.level,
    ).toBe('OVERSEAS');
    expect(
      nextSeason.playerContracts?.find((contract) => contract.playerId === foreignPlayerId)?.status,
    ).toBe('EXPIRED');
  });

  it('scouts three candidates and adds a signed game-generated foreign player to the roster engine', () => {
    const initial = {
      ...createNewGame(
        snapshot,
        teamA,
        'foreign-scout',
        'save-scout',
        '0.5.0',
        [foreignPlayer],
        rules,
      ),
      seasonPhase: 'OFFSEASON' as const,
    };
    const scouted = scoutForeignPlayerMarket(initial, 'STANDARD_FOREIGN', 'PITCHER');
    expect(scouted.foreignScoutCandidates).toHaveLength(3);
    expect(
      scouted.foreignScoutCandidates?.every(
        (candidate) =>
          candidate.scoutingReport.sourceStatus === 'GAME_GENERATED' &&
          candidate.position === 'PITCHER',
      ),
    ).toBe(true);

    const candidate = scouted.foreignScoutCandidates?.[0];
    if (!candidate) throw new Error('Expected a scouted candidate.');
    const signed = submitScoutedForeignOffer(scouted, candidate.id, 10_000);
    expect(signed.generatedPlayers?.some((player) => player.playerId === candidate.playerId)).toBe(
      true,
    );
    expect(signed.truePlayerRatings?.some((rating) => rating.playerId === candidate.playerId)).toBe(
      true,
    );
    expect(
      signed.organizationAssignments?.find((entry) => entry.playerId === candidate.playerId)?.level,
    ).toBe('REGISTERED');
    expect(signed.foreignScoutCandidates?.find((entry) => entry.id === candidate.id)?.status).toBe(
      'SIGNED',
    );
  });
});

function team(id: string, name: string): LeagueSnapshot['teams'][number] {
  return {
    id: id as TeamId,
    name,
    shortName: id.toUpperCase(),
    games: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    sourceStatus: 'OFFICIAL',
  };
}

function rules2027(): KboSeasonRules {
  return {
    ...rules,
    rulesetId: 'kbo-2027-inherited-from-2026',
    season: 2027,
    sourceStatus: 'DERIVED',
    calendar: { seasonStartDate: '2027-03-27', sourceStatus: 'GAME_GENERATED' },
    postseason: { ...rules.postseason, sourceStatus: 'DERIVED' },
  };
}

function readyOffseason(state: GameState): GameState {
  const random = SeededPrng.restore(state.rngState);
  let ready: GameState = {
    ...state,
    offseason: { ...createOffseasonState(state, random), stage: 'READY' },
    rngState: random.state,
  };
  let checkpoint = nextSeasonNarrativeCheckpoint(ready);
  while (checkpoint) {
    ready = resolveSeasonNarrative(
      ready,
      checkpoint.type,
      checkpoint.type === 'OWNER_PRESEASON' ? 'CONTEND' : 'STAY_BALANCED',
    );
    checkpoint = nextSeasonNarrativeCheckpoint(ready);
  }
  return ready;
}
