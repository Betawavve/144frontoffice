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
  approvePlayerReturn,
  assignPlayerToLevel,
  autoCompleteAmateurDraft,
  chooseSpringCampPlan,
  chooseStaffPlan,
  createNewGame,
  ensureRegisteredPlayers,
  nextSeasonNarrativeCheckpoint,
  resolveSeasonNarrative,
  resolveWeeklyOfficeEvent,
  SeededPrng,
  selectAmateurProspect,
  selectSponsorOffer,
  startNextSeason,
} from './index';

const rules = rulesJson as KboSeasonRules;
const playerId = 'kbo-2026-reg-a-p-001' as PlayerId;
const playerSeed: PlayerSimulationSeed = {
  playerId,
  teamId: 'a' as TeamId,
  position: 'PITCHER',
};

const snapshot: LeagueSnapshot = {
  snapshotDate: '2026-03-28',
  season: 2026,
  gamesPerTeam: 144,
  sourceUrl: 'https://example.test/official',
  sourceStatus: 'OFFICIAL',
  teams: [
    ['a', 10, 5],
    ['b', 9, 6],
    ['c', 8, 7],
    ['d', 7, 8],
    ['e', 6, 9],
    ['f', 5, 10],
    ['g', 10, 5],
    ['h', 9, 6],
    ['i', 8, 7],
    ['j', 7, 8],
  ].map(([id, wins, losses]) => ({
    id: id as TeamId,
    name: `Team ${id}`,
    shortName: String(id).toUpperCase(),
    games: Number(wins) + Number(losses),
    wins: Number(wins),
    losses: Number(losses),
    draws: 0,
    sourceStatus: 'OFFICIAL' as const,
  })),
};

const leaguePlayerSeeds: PlayerSimulationSeed[] = snapshot.teams.flatMap((team) =>
  Array.from({ length: 35 }, (_, index) => ({
    playerId:
      team.id === ('a' as TeamId) && index === 0
        ? playerId
        : (`${team.id}-player-${index}` as PlayerId),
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

describe('SeededPrng', () => {
  it('has a stable golden sequence', () => {
    const prng = SeededPrng.fromSeed('front-office-144');
    expect([prng.nextUint32(), prng.nextUint32(), prng.nextUint32()]).toEqual([
      2_100_785_758, 4_242_769_888, 266_861_583,
    ]);
  });

  it('restores and forks deterministic streams', () => {
    const source = SeededPrng.fromSeed('restore-me');
    source.nextUint32();
    const restored = SeededPrng.restore(source.state);
    expect(restored.nextUint32()).toBe(source.nextUint32());
    expect(restored.fork('games').nextUint32()).not.toBe(restored.fork('events').nextUint32());
  });
});

describe('weekly simulation', () => {
  it('produces the same week from the same state and command', () => {
    const initial = createNewGame(
      snapshot,
      'a' as TeamId,
      'seed',
      'save-1',
      '0.3.0',
      leaguePlayerSeeds,
      rules,
    );
    const prepared = resolveOpenEvent(initial);
    expect(advanceWeek(prepared, 'DEVELOP')).toEqual(advanceWeek(prepared, 'DEVELOP'));
  });

  it('keeps league wins and losses balanced', () => {
    const initial = createNewGame(
      snapshot,
      'a' as TeamId,
      'seed',
      'save-1',
      '0.3.0',
      leaguePlayerSeeds,
      rules,
    );
    const next = advanceWeek(resolveOpenEvent(initial), 'ALIGN');
    const addedWins = next.teams.reduce(
      (sum, team, index) => sum + team.wins - initial.teams[index].wins,
      0,
    );
    const addedLosses = next.teams.reduce(
      (sum, team, index) => sum + team.losses - initial.teams[index].losses,
      0,
    );
    expect(addedWins).toBe(addedLosses);
    expect(next.currentDate).toBe('2026-04-04');
  });
});

describe('organization assignments', () => {
  it('creates a playable game-generated 29-player first team and sends the rest to Futures', () => {
    const created = createNewGame(
      snapshot,
      'a' as TeamId,
      'initial-levels',
      'save-initial-levels',
      '0.7.0',
      leaguePlayerSeeds,
      rules,
    );

    for (const team of snapshot.teams) {
      const teamAssignments = created.organizationAssignments?.filter(
        (assignment) => assignment.teamId === team.id,
      );
      expect(
        teamAssignments?.filter((assignment) => assignment.level === 'KBO_ACTIVE'),
      ).toHaveLength(29);
      expect(teamAssignments?.filter((assignment) => assignment.level === 'FUTURES')).toHaveLength(
        6,
      );
      expect(teamAssignments?.every((assignment) => assignment.gameGenerated)).toBe(true);
    }
  });

  it('hydrates old saves and records GM roster planning as game-generated state', () => {
    const initial = createNewGame(snapshot, 'a' as TeamId, 'seed', 'save-1');
    const hydrated = ensureRegisteredPlayers(initial, [playerSeed], rules);
    const moved = assignPlayerToLevel(hydrated, playerId, 'FUTURES');

    expect(moved.organizationAssignments).toEqual([
      {
        playerId,
        teamId: 'a',
        level: 'FUTURES',
        effectiveDate: '2026-03-28',
        sourceStatus: 'GAME_GENERATED',
        gameGenerated: true,
        recallEligibleDate: undefined,
      },
    ]);
    expect(moved.reports[0].gameGenerated).toBe(true);
  });

  it('enforces the year ruleset active-roster limit', () => {
    const target = 'a-player-1' as PlayerId;
    const limitedRules: KboSeasonRules = {
      ...rules,
      roster: { ...rules.roster, activeRosterLimit: 1 },
    };
    const created = createNewGame(
      snapshot,
      'a' as TeamId,
      'roster-limit',
      'save-roster-limit',
      '0.7.0',
      leaguePlayerSeeds,
      limitedRules,
    );
    const prepared: GameState = {
      ...created,
      organizationAssignments: created.organizationAssignments?.map((assignment) => ({
        ...assignment,
        level:
          assignment.playerId === playerId
            ? ('KBO_ACTIVE' as const)
            : assignment.playerId === target
              ? ('FUTURES' as const)
              : assignment.level,
      })),
    };
    expect(() => assignPlayerToLevel(prepared, target, 'KBO_ACTIVE')).toThrow('1군 등록 한도 1명');
  });
});

describe('player health', () => {
  it('creates deterministic game-generated injuries and requires GM return approval', () => {
    const forcedInjuryRules: KboSeasonRules = {
      ...rules,
      simulation: {
        ...rules.simulation,
        weeklyInjuryRiskByLevel: {
          ...rules.simulation.weeklyInjuryRiskByLevel,
          REGISTERED: 10,
        },
        injuryDurationDays: [7],
      },
    };
    const created = createNewGame(
      snapshot,
      'a' as TeamId,
      'injury-seed',
      'save-injury',
      '0.3.0',
      leaguePlayerSeeds,
      forcedInjuryRules,
    );
    const initial: GameState = {
      ...created,
      organizationAssignments: created.organizationAssignments?.map((assignment) => ({
        ...assignment,
        level: assignment.playerId === playerId ? 'REGISTERED' : 'KBO_ACTIVE',
      })),
    };

    const injured = advanceWeek(resolveOpenEvent(initial), 'ALIGN', forcedInjuryRules);
    const injuryState = injured.playerHealth?.find((entry) => entry.playerId === playerId);
    expect(injuryState?.availability).toBe('DAY_TO_DAY');
    expect(injuryState?.injury).toMatchObject({
      daysRemaining: 7,
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    });
    expect(() => assignPlayerToLevel(injured, playerId, 'KBO_ACTIVE')).toThrow(
      '부상 또는 재활 중인 선수',
    );

    const rehab = advanceWeek(resolveOpenEvent(injured), 'RECOVER', forcedInjuryRules);
    expect(rehab.playerHealth?.find((entry) => entry.playerId === playerId)?.availability).toBe(
      'REHAB',
    );
    expect(
      rehab.organizationAssignments?.find((assignment) => assignment.playerId === playerId)?.level,
    ).toBe('REHAB');

    const returned = approvePlayerReturn(rehab, playerId);
    expect(returned.playerHealth?.find((entry) => entry.playerId === playerId)).toMatchObject({
      availability: 'AVAILABLE',
      injury: undefined,
      rehabWeeks: 0,
    });
    expect(
      returned.organizationAssignments?.find((assignment) => assignment.playerId === playerId)
        ?.level,
    ).toBe('FUTURES');
  });
});

describe('recurring seasons and GM career', () => {
  it('runs postseason, changes teams after contract expiry, and starts the next season', () => {
    const initial = createNewGame(
      snapshot,
      'a' as TeamId,
      'career-seed',
      'save-career',
      '0.3.0',
      leaguePlayerSeeds,
      rules,
    );
    let state: GameState = {
      ...initial,
      teams: initial.teams.map((team, index) => ({
        ...team,
        games: 144,
        wins: 90 - index * 4,
        losses: 54 + index * 4,
        draws: 0,
      })),
      career: initial.career
        ? {
            ...initial.career,
            currentContract: initial.career.currentContract
              ? { ...initial.career.currentContract, endSeason: 2026 }
              : undefined,
          }
        : undefined,
    };

    state = advanceWeek(resolveOpenEvent(state), 'ALIGN', rules);
    expect(state.seasonPhase).toBe('POSTSEASON');
    expect(state.postseason?.currentSeries?.round).toBe('WILD_CARD');

    for (const round of ['SEMI_PLAYOFF', 'PLAYOFF', 'KOREAN_SERIES'] as const) {
      state = advanceWeek(state, 'ALIGN', rules);
      expect(state.postseason?.currentSeries?.round).toBe(round);
    }
    state = advanceWeek(state, 'ALIGN', rules);

    expect(state.seasonPhase).toBe('OFFSEASON');
    expect(state.postseason?.completedSeries.map((series) => series.round)).toEqual([
      'WILD_CARD',
      'SEMI_PLAYOFF',
      'PLAYOFF',
      'KOREAN_SERIES',
    ]);
    expect(state.postseason?.championTeamId).toBeDefined();
    const postseasonStats = state.playerSeasonStats?.filter(
      (stat) => stat.season === 2026 && stat.scope === 'POSTSEASON',
    );
    expect(postseasonStats?.length).toBeGreaterThan(0);
    expect(postseasonStats?.some((stat) => stat.plateAppearances > 0)).toBe(true);
    expect(postseasonStats?.some((stat) => stat.inningsOuts > 0)).toBe(true);
    expect(state.career).toMatchObject({ employmentStatus: 'FREE_AGENT' });
    expect(state.career?.history).toHaveLength(1);

    const otherTeamOffer = state.career?.jobOffers.find((offer) => offer.teamId !== 'a');
    expect(otherTeamOffer).toBeDefined();
    state = acceptGmJobOffer(state, otherTeamOffer?.id ?? 'missing');
    expect(state.selectedTeamId).toBe(otherTeamOffer?.teamId);
    expect(state.career).toMatchObject({ employmentStatus: 'EMPLOYED', jobOffers: [] });

    state = completeOffseason(state);
    state = startNextSeason(state, rulesForSeason(rules, 2027));
    expect(state).toMatchObject({
      season: 2027,
      currentDate: '2027-03-27',
      week: 1,
      seasonPhase: 'REGULAR_SEASON',
      rulesetId: 'kbo-2027-inherited-from-2026',
    });
    expect(state.teams.every((team) => team.games === 0)).toBe(true);
    expect(
      state.playerSeasonStats?.some((stat) => stat.season === 2026 && stat.scope === 'POSTSEASON'),
    ).toBe(true);
    expect(state.career?.history).toHaveLength(1);

    for (const completedSeason of [2027, 2028, 2029]) {
      state = {
        ...state,
        teams: state.teams.map((team, index) => ({
          ...team,
          games: 144,
          wins: 90 - index * 4,
          losses: 54 + index * 4,
          draws: 0,
        })),
      };
      state = advanceWeek(resolveOpenEvent(state), 'ALIGN');
      for (let roundIndex = 0; roundIndex < 4; roundIndex += 1) {
        state = advanceWeek(state, 'ALIGN');
      }
      expect(state.seasonPhase).toBe('OFFSEASON');
      expect(state.postseason?.completedSeries).toHaveLength(4);
      if (state.career?.employmentStatus === 'FREE_AGENT') {
        const offer = state.career.jobOffers[0];
        expect(offer).toBeDefined();
        state = acceptGmJobOffer(state, offer?.id ?? 'missing');
      }
      state = completeOffseason(state);
      state = startNextSeason(state, rulesForSeason(rules, completedSeason + 1));
    }

    expect(state.season).toBe(2030);
    expect(state.seasonPhase).toBe('REGULAR_SEASON');
    expect(state.career?.history.map((record) => record.season)).toEqual([2026, 2027, 2028, 2029]);
  });
});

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

function completeOffseason(state: GameState): GameState {
  let next = advanceOffseasonStage(state);
  next = completeAmateurDraft(next);
  next = advanceOffseasonStage(next);
  next = advanceOffseasonStage(next);
  next = advanceOffseasonStage(next);
  next = advanceOffseasonStage(next);
  next = chooseStaffPlan(next, 'RETAIN');
  next = advanceOffseasonStage(next);
  const sponsorId = next.offseason?.sponsorOffers[0]?.id;
  if (!sponsorId) throw new Error('테스트 스폰서 제안이 없습니다.');
  next = selectSponsorOffer(next, sponsorId);
  next = advanceOffseasonStage(next);
  next = chooseSpringCampPlan(next, 'BALANCED');
  return completeSeasonNarratives(advanceOffseasonStage(next));
}

function completeSeasonNarratives(state: GameState): GameState {
  let next = state;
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

function completeAmateurDraft(state: GameState): GameState {
  let next = state;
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
    if (!prospect) throw new Error('테스트 신인 후보가 없습니다.');
    next = selectAmateurProspect(next, prospect.playerId);
  }
  return next;
}
