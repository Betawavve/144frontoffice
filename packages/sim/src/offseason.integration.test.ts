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
  acceptAllDomesticRenewalDemands,
  acceptFreeAgentCounterOffer,
  advanceAmateurDraftPick,
  advanceOffseasonStage,
  autoCompleteAmateurDraft,
  chooseSpringCampPlan,
  chooseStaffPlan,
  createNewGame,
  createNewGameFromStoveLeague,
  createOffseasonState,
  domesticRenewalQuote,
  freeAgentQuote,
  nextSeasonNarrativeCheckpoint,
  releaseDomesticPlayer,
  resolveSeasonNarrative,
  SeededPrng,
  selectAmateurProspect,
  selectSponsorOffer,
  startNextSeason,
  submitDomesticRenewalOffer,
  submitFreeAgentOffer,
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
const seeds: PlayerSimulationSeed[] = teams.flatMap((teamId) =>
  Array.from({ length: 35 }, (_, index) => ({
    playerId: `${teamId}-player-${index}` as PlayerId,
    teamId,
    position:
      index < 15 ? 'PITCHER' : index < 18 ? 'CATCHER' : index < 27 ? 'INFIELDER' : 'OUTFIELDER',
  })),
);

describe('stove league', () => {
  it('starts a new 2026 career in November 2025 before renewals, FA, and foreign contracts', () => {
    const foreignPlayerId = 'a-opening-foreign' as PlayerId;
    const opening = createNewGameFromStoveLeague(
      snapshot,
      'a' as TeamId,
      'opening-stove-seed',
      'opening-stove-save',
      '0.14.0',
      [
        ...seeds,
        {
          playerId: foreignPlayerId,
          teamId: 'a' as TeamId,
          position: 'PITCHER',
          foreignCategory: 'STANDARD_FOREIGN',
        },
      ],
      rules,
    );

    expect(opening).toMatchObject({
      season: 2025,
      currentDate: '2025-11-01',
      seasonPhase: 'OFFSEASON',
      offseason: {
        nextSeason: 2026,
        stage: 'DOMESTIC_RENEWALS',
        completedStages: ['ROSTER_REVIEW', 'AMATEUR_DRAFT'],
      },
    });
    expect(
      opening.playerContracts?.every(
        (contract) => contract.startSeason === 2025 && contract.endSeason === 2025,
      ),
    ).toBe(true);
    expect(
      opening.foreignNegotiations?.find((entry) => entry.playerId === foreignPlayerId),
    ).toMatchObject({ status: 'ELIGIBLE', attempts: 0 });

    const renewedOpening = acceptAllDomesticRenewalDemands(opening);
    const renewedDomestic = renewedOpening.playerContracts?.filter(
      (contract) =>
        contract.teamId === ('a' as TeamId) &&
        contract.kind === 'DOMESTIC' &&
        contract.status === 'ACTIVE',
    );
    expect(renewedDomestic).toHaveLength(35);
    expect(
      renewedDomestic?.filter(
        (contract) => contract.startSeason === 2026 && contract.endSeason === 2026,
      ),
    ).toHaveLength(34);
    expect(
      renewedOpening.contractDecisions?.slice(-34).every((decision) => decision.accepted),
    ).toBe(true);

    const faMarket = advanceOffseasonStage(opening);
    expect(faMarket.offseason?.stage).toBe('FA_MARKET');
    expect(
      faMarket.offseason?.freeAgents.filter((entry) => entry.originalTeamId === ('a' as TeamId)),
    ).toHaveLength(1);
    expect(
      faMarket.playerContracts?.filter(
        (contract) =>
          contract.teamId === ('a' as TeamId) &&
          contract.kind === 'DOMESTIC' &&
          contract.status === 'ACTIVE' &&
          contract.startSeason === 2026,
      ),
    ).toHaveLength(34);
  });

  it('requires the full workflow and resolves renewal, FA, staff, sponsor, and camp decisions', () => {
    const created = createNewGame(
      snapshot,
      'a' as TeamId,
      'stove-seed',
      'stove-save',
      '0.10.0',
      seeds,
      rules,
    );
    const selectedExpiringA = 'a-player-0' as PlayerId;
    const selectedExpiringB = 'a-player-1' as PlayerId;
    const externalExpiring = 'b-player-0' as PlayerId;
    let state: GameState = {
      ...created,
      seasonPhase: 'OFFSEASON',
      currentDate: '2026-11-20',
      playerContracts: created.playerContracts?.map((contract) =>
        contract.playerId === selectedExpiringA ||
        contract.playerId === selectedExpiringB ||
        contract.playerId === externalExpiring
          ? { ...contract, endSeason: 2026 }
          : contract,
      ),
    };
    state = {
      ...state,
      offseason: createOffseasonState(state, SeededPrng.restore(state.rngState)),
    };
    const selectedFa = state.offseason?.freeAgentEligibility.find(
      (entry) => entry.originalTeamId === ('a' as TeamId),
    )?.playerId;
    if (!selectedFa) throw new Error('내부 FA 후보가 없습니다.');
    const selectedExpiring =
      selectedFa === selectedExpiringA ? selectedExpiringB : selectedExpiringA;

    expect(() => startNextSeason(state, rulesFor2027())).toThrow('재계약·FA');
    state = advanceOffseasonStage(state);
    expect(state.offseason?.stage).toBe('AMATEUR_DRAFT');
    while (state.offseason?.amateurDraft.status === 'IN_PROGRESS') {
      const draft = state.offseason.amateurDraft;
      const round = Math.floor((draft.nextOverallPick - 1) / draft.order.length) + 1;
      if (round > draft.directRounds) {
        state = autoCompleteAmateurDraft(state);
        continue;
      }
      const currentTeamId = draft.order[(draft.nextOverallPick - 1) % draft.order.length];
      if (currentTeamId !== state.selectedTeamId) {
        state = advanceAmateurDraftPick(state);
        continue;
      }
      const prospect = state.offseason.amateurDraft.prospects.find(
        (entry) => !entry.draftedByTeamId,
      );
      if (!prospect) throw new Error('신인 후보가 없습니다.');
      state = selectAmateurProspect(state, prospect.playerId);
    }
    expect(state.offseason?.amateurDraft.selections).toHaveLength(110);
    expect(
      state.organizationAssignments?.filter(
        (entry) => entry.teamId === state.selectedTeamId && entry.level === 'DEVELOPMENT',
      ).length,
    ).toBeGreaterThanOrEqual(11);
    state = advanceOffseasonStage(state);
    expect(state.offseason?.stage).toBe('DOMESTIC_RENEWALS');

    expect(() => domesticRenewalQuote(state, selectedExpiring, 2)).toThrow('1년');
    const renewalAsk = domesticRenewalQuote(state, selectedExpiring, 1);
    state = submitDomesticRenewalOffer(state, selectedExpiring, 1, renewalAsk * 2);
    expect(state.contractDecisions?.at(-1)?.accepted).toBe(true);
    expect(
      state.playerContracts?.find(
        (contract) =>
          contract.playerId === selectedExpiring &&
          contract.status === 'ACTIVE' &&
          contract.startSeason === 2027,
      ),
    ).toMatchObject({ endSeason: 2027 });

    const released = 'a-player-1' as PlayerId;
    state = {
      ...state,
      playerContracts: state.playerContracts?.map((contract) =>
        contract.playerId === released ? { ...contract, endSeason: 2026 } : contract,
      ),
    };
    state = releaseDomesticPlayer(state, released);
    state = advanceOffseasonStage(state);
    expect(state.offseason?.stage).toBe('FA_MARKET');
    expect(state.offseason?.freeAgents.some((entry) => entry.playerId === released)).toBe(false);
    expect(state.organizationAssignments?.find((entry) => entry.playerId === released)?.level).toBe(
      'FREE_AGENT',
    );

    const externalCandidate = state.offseason?.freeAgents.find(
      (entry) => entry.originalTeamId !== state.selectedTeamId,
    );
    if (!externalCandidate) throw new Error('외부 FA 후보가 없습니다.');
    const faAsk = freeAgentQuote(state, externalCandidate.playerId, 3);
    state = submitFreeAgentOffer(state, externalCandidate.playerId, 3, faAsk * 2);
    expect(state.offseason?.externalFaSignings).toBe(1);
    expect(
      state.organizationAssignments?.find((entry) => entry.playerId === externalCandidate.playerId),
    ).toMatchObject({
      teamId: 'a',
      level: 'FUTURES',
    });

    const counterCandidate = state.offseason?.freeAgents.find(
      (entry) => entry.status === 'AVAILABLE' && entry.originalTeamId !== state.selectedTeamId,
    );
    if (!counterCandidate) throw new Error('역제안 테스트 FA 후보가 없습니다.');
    const counterAsk = freeAgentQuote(state, counterCandidate.playerId, 2);
    state = submitFreeAgentOffer(state, counterCandidate.playerId, 2, Math.round(counterAsk * 0.8));
    expect(
      state.offseason?.freeAgents.find((entry) => entry.playerId === counterCandidate.playerId)
        ?.counterOffer,
    ).toMatchObject({ status: 'PENDING' });
    state = acceptFreeAgentCounterOffer(state, counterCandidate.playerId);
    expect(
      state.offseason?.freeAgents.find((entry) => entry.playerId === counterCandidate.playerId),
    ).toMatchObject({ status: 'SIGNED', counterOffer: { status: 'ACCEPTED' } });

    state = advanceOffseasonStage(state);
    state = advanceOffseasonStage(state);
    expect(() => advanceOffseasonStage(state)).toThrow('운영안');
    state = chooseStaffPlan(state, 'CHANGE_MANAGER');
    expect(
      state.staffAppointments?.some(
        (appointment) => appointment.role === 'MANAGER' && appointment.status === 'ACTIVE',
      ),
    ).toBe(true);
    state = advanceOffseasonStage(state);
    const sponsorId = state.offseason?.sponsorOffers[0]?.id;
    if (!sponsorId) throw new Error('스폰서 제안이 없습니다.');
    const sponsorValue = state.offseason?.sponsorOffers.find(
      (offer) => offer.id === sponsorId,
    )?.annualValueMillionsKrw;
    state = selectSponsorOffer(state, sponsorId);
    expect(
      state.clubFinances?.find((finance) => finance.teamId === state.selectedTeamId)
        ?.sponsorAnnualValueMillionsKrw,
    ).toBe(sponsorValue);
    state = advanceOffseasonStage(state);
    state = chooseSpringCampPlan(state, 'RECOVERY');
    state = advanceOffseasonStage(state);

    expect(state.offseason?.stage).toBe('READY');
    let checkpoint = nextSeasonNarrativeCheckpoint(state);
    while (checkpoint) {
      state = resolveSeasonNarrative(
        state,
        checkpoint.type,
        checkpoint.type === 'OWNER_PRESEASON' ? 'CONTEND' : 'STAY_BALANCED',
      );
      checkpoint = nextSeasonNarrativeCheckpoint(state);
    }
    expect(startNextSeason(state, rulesFor2027())).toMatchObject({
      season: 2027,
      seasonPhase: 'REGULAR_SEASON',
      offseason: undefined,
    });
  });
});

function rulesFor2027(): KboSeasonRules {
  return {
    ...rules,
    season: 2027,
    rulesetId: 'test-2027',
    sourceStatus: 'DERIVED',
    calendar: { seasonStartDate: '2027-03-27', sourceStatus: 'GAME_GENERATED' },
    postseason: { ...rules.postseason, sourceStatus: 'DERIVED' },
  };
}
