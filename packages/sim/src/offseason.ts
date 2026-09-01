import {
  askingAnnualSalaryMillionsKrw,
  domesticRenewalAskingAnnualSalaryMillionsKrw,
  evaluatePlayerContractOffer,
  expectedRole,
  marketAnnualSalaryMillionsKrw,
} from '@fo144/contracts';
import type {
  FreeAgentEligibility,
  FreeAgentMarketEntry,
  GameGeneratedReport,
  GameState,
  OffseasonStage,
  OffseasonState,
  PlayerContract,
  PlayerContractDecision,
  PlayerContractOffer,
  PlayerId,
  RandomSource,
  SponsorOffer,
  SpringCampPlan,
  StaffPlan,
} from '@fo144/domain';
import { generateScoutingReport } from '@fo144/scouting';
import { createAmateurDraftState } from './amateur-draft';
import { setSponsorAnnualValue } from './finances';
import { SeededPrng } from './prng';
import { replaceGeneratedStaff } from './staff-market';

const STAGE_ORDER: readonly OffseasonStage[] = [
  'ROSTER_REVIEW',
  'AMATEUR_DRAFT',
  'DOMESTIC_RENEWALS',
  'FA_MARKET',
  'FOREIGN_PLAYERS',
  'STAFF',
  'SPONSORSHIPS',
  'SPRING_CAMP',
  'READY',
];

export function createOffseasonState(state: GameState, random: RandomSource): OffseasonState {
  return {
    season: state.season,
    nextSeason: state.season + 1,
    teamId: state.selectedTeamId,
    stage: 'ROSTER_REVIEW',
    completedStages: [],
    freeAgentEligibility: createFreeAgentEligibility(state),
    freeAgents: [],
    externalFaSignings: 0,
    amateurDraft: createAmateurDraftState(state, random),
    sponsorOffers: createSponsorOffers(state, random),
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

export function advanceOffseasonStage(state: GameState): GameState {
  const offseason = requireOffseason(state);
  assertStageDecisionComplete(offseason);
  const currentIndex = STAGE_ORDER.indexOf(offseason.stage);
  if (currentIndex < 0 || offseason.stage === 'READY') return state;
  const nextStage = STAGE_ORDER[currentIndex + 1];
  let next = state;
  let nextOffseason = {
    ...offseason,
    stage: nextStage,
    completedStages: [...offseason.completedStages, offseason.stage],
  };
  if (nextStage === 'FA_MARKET') {
    const prepared = openFreeAgentMarket(next, nextOffseason);
    next = prepared.state;
    nextOffseason = prepared.offseason;
  } else if (offseason.stage === 'FA_MARKET' && nextStage === 'FOREIGN_PLAYERS') {
    const closed = closeFreeAgentMarket(next, nextOffseason);
    next = closed.state;
    nextOffseason = closed.offseason;
  }
  return {
    ...next,
    offseason: nextOffseason,
    reports: [
      {
        id: `offseason-stage:${state.season}:${nextStage}`,
        category: 'ROSTER',
        severity: nextStage === 'READY' ? 'ACTION' : 'INFO',
        title: nextStage === 'READY' ? '스토브리그 준비 완료' : `${stageName(nextStage)} 단계 시작`,
        body:
          nextStage === 'READY'
            ? '필수 오프시즌 업무를 마쳤습니다. 다음 시즌 개막으로 이동할 수 있습니다.'
            : '이 단계의 핵심 결정을 마친 뒤 다음 업무로 이동하세요.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...next.reports,
    ].slice(0, 6),
  };
}

export function submitDomesticRenewalOffer(
  state: GameState,
  playerId: PlayerId,
  years: number,
  annualSalaryMillionsKrw: number,
): GameState {
  const offseason = requireStage(state, 'DOMESTIC_RENEWALS');
  if (years !== 1) {
    throw new Error('비FA 국내 선수 재계약은 1년 계약만 가능합니다.');
  }
  if (!Number.isFinite(annualSalaryMillionsKrw) || annualSalaryMillionsKrw <= 0) {
    throw new Error('재계약 연봉은 0보다 커야 합니다.');
  }
  if (offseason.freeAgentEligibility.some((entry) => entry.playerId === playerId)) {
    throw new Error('FA 승인 선수는 국내 재계약이 아니라 FA 시장에서 협상해야 합니다.');
  }
  const current = requireExpiringDomesticContract(state, playerId);
  const rating = requireRating(state, playerId);
  const profile = requireProfile(state, playerId);
  const asking = domesticRenewalAskingAnnualSalaryMillionsKrw({
    currentAnnualSalaryMillionsKrw: current.annualSalaryMillionsKrw,
    rating,
    profile,
  });
  if (annualSalaryMillionsKrw < asking) {
    throw new Error(`보류선수 1년 재계약 요구액 ${formatMillions(asking)} 이상이 필요합니다.`);
  }
  const offer: PlayerContractOffer = {
    id: `domestic-renewal:${state.season}:${playerId}:reserve-rights`,
    playerId,
    teamId: state.selectedTeamId,
    type: 'RENEWAL',
    offeredSeason: state.season,
    years,
    annualSalaryMillionsKrw,
    promisedRole: expectedRole(rating),
    createdDate: state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  const decision: PlayerContractDecision = {
    offerId: offer.id,
    playerId,
    accepted: true,
    decisionScore: 100,
    requiredScore: 100,
    marketAnnualSalaryMillionsKrw: marketAnnualSalaryMillionsKrw(rating),
    askingAnnualSalaryMillionsKrw: asking,
    reasons: ['보류권 적용 1년 재계약', '선수 요구액 충족'],
    decidedDate: state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  const renewed: PlayerContract = {
    id: `player-contract:${offseason.nextSeason}:${playerId}:renewal`,
    playerId,
    teamId: state.selectedTeamId,
    kind: 'DOMESTIC',
    startSeason: offseason.nextSeason,
    endSeason: offseason.nextSeason,
    annualSalaryMillionsKrw,
    salarySourceStatus: 'GAME_GENERATED',
    salarySourceLabel: '보류권 적용 1년 연봉 재계약',
    promisedRole: offer.promisedRole,
    status: 'ACTIVE',
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  return {
    ...state,
    playerContracts: [
      ...(state.playerContracts ?? []).map((contract) =>
        contract.id === current.id ? { ...contract, status: 'EXPIRED' as const } : contract,
      ),
      renewed,
    ],
    contractOffers: [...(state.contractOffers ?? []), offer],
    contractDecisions: [...(state.contractDecisions ?? []), decision],
    reports: [
      {
        id: `domestic-renewal-result:${offer.id}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: '보류선수 1년 재계약 완료',
        body: `기존 ${formatMillions(current.annualSalaryMillionsKrw)}에서 ${formatMillions(annualSalaryMillionsKrw)}으로 다음 시즌 연봉을 정했습니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

export function domesticRenewalQuote(state: GameState, playerId: PlayerId, years: number): number {
  if (years !== 1) throw new Error('비FA 국내 선수 재계약은 1년 계약만 가능합니다.');
  const offseason = requireStage(state, 'DOMESTIC_RENEWALS');
  if (offseason.freeAgentEligibility.some((entry) => entry.playerId === playerId)) {
    throw new Error('FA 승인 선수는 FA 시장에서 협상해야 합니다.');
  }
  const current = requireExpiringDomesticContract(state, playerId);
  return domesticRenewalAskingAnnualSalaryMillionsKrw({
    currentAnnualSalaryMillionsKrw: current.annualSalaryMillionsKrw,
    rating: requireRating(state, playerId),
    profile: requireProfile(state, playerId),
  });
}

export function acceptAllDomesticRenewalDemands(state: GameState): GameState {
  const offseason = requireStage(state, 'DOMESTIC_RENEWALS');
  const expiring = (state.playerContracts ?? []).filter(
    (contract) =>
      contract.teamId === state.selectedTeamId &&
      contract.kind === 'DOMESTIC' &&
      contract.status === 'ACTIVE' &&
      contract.endSeason <= state.season &&
      !offseason.freeAgentEligibility.some((entry) => entry.playerId === contract.playerId),
  );
  if (expiring.length === 0) return state;

  const offers: PlayerContractOffer[] = [];
  const decisions: PlayerContractDecision[] = [];
  const renewedContracts: PlayerContract[] = [];
  for (const current of expiring) {
    const rating = requireRating(state, current.playerId);
    const profile = requireProfile(state, current.playerId);
    const asking = domesticRenewalAskingAnnualSalaryMillionsKrw({
      currentAnnualSalaryMillionsKrw: current.annualSalaryMillionsKrw,
      rating,
      profile,
    });
    const offer: PlayerContractOffer = {
      id: `domestic-renewal:${state.season}:${current.playerId}:accept-demand`,
      playerId: current.playerId,
      teamId: state.selectedTeamId,
      type: 'RENEWAL',
      offeredSeason: state.season,
      years: 1,
      annualSalaryMillionsKrw: asking,
      promisedRole: expectedRole(rating),
      createdDate: state.currentDate,
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    };
    offers.push(offer);
    decisions.push({
      offerId: offer.id,
      playerId: current.playerId,
      accepted: true,
      decisionScore: 100,
      requiredScore: 50,
      marketAnnualSalaryMillionsKrw: marketAnnualSalaryMillionsKrw(rating),
      askingAnnualSalaryMillionsKrw: asking,
      reasons: ['선수 요구액 전액 수용', '희망 역할 수용', '1년 재계약'],
      decidedDate: state.currentDate,
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    });
    renewedContracts.push({
      id: `player-contract:${offseason.nextSeason}:${current.playerId}:bulk-renewal`,
      playerId: current.playerId,
      teamId: state.selectedTeamId,
      kind: 'DOMESTIC',
      startSeason: offseason.nextSeason,
      endSeason: offseason.nextSeason,
      annualSalaryMillionsKrw: asking,
      salarySourceStatus: 'GAME_GENERATED',
      salarySourceLabel: '보류권 적용 1년 연봉 일괄 재계약',
      promisedRole: offer.promisedRole,
      status: 'ACTIVE',
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    });
  }

  const expiringIds = new Set(expiring.map((contract) => contract.id));
  const annualTotal = renewedContracts.reduce(
    (total, contract) => total + contract.annualSalaryMillionsKrw,
    0,
  );
  return {
    ...state,
    playerContracts: [
      ...(state.playerContracts ?? []).map((contract) =>
        expiringIds.has(contract.id) ? { ...contract, status: 'EXPIRED' as const } : contract,
      ),
      ...renewedContracts,
    ],
    contractOffers: [...(state.contractOffers ?? []), ...offers],
    contractDecisions: [...(state.contractDecisions ?? []), ...decisions],
    reports: [
      {
        id: `domestic-bulk-renewal:${state.season}:${state.selectedTeamId}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: '국내 선수 요구안 일괄 재계약',
        body: `${renewedContracts.length}명의 요구안을 모두 받아들여 1년 계약을 체결했습니다. 다음 시즌 연봉 합계는 ${formatMillions(annualTotal)}입니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
    updatedAt: `${state.currentDate}T00:00:00.000Z`,
  };
}

export function releaseDomesticPlayer(state: GameState, playerId: PlayerId): GameState {
  const offseason = requireStage(state, 'DOMESTIC_RENEWALS');
  if (offseason.freeAgentEligibility.some((entry) => entry.playerId === playerId)) {
    throw new Error('FA 승인 선수는 방출 대상이 아니라 FA 시장으로 자동 이동합니다.');
  }
  const current = requireExpiringDomesticContract(state, playerId);
  return {
    ...state,
    playerContracts: state.playerContracts?.map((contract) =>
      contract.id === current.id ? { ...contract, status: 'RELEASED' as const } : contract,
    ),
    organizationAssignments: state.organizationAssignments?.map((assignment) =>
      assignment.playerId === playerId
        ? {
            ...assignment,
            level: 'FREE_AGENT' as const,
            effectiveDate: state.currentDate,
            sourceStatus: 'GAME_GENERATED' as const,
            gameGenerated: true,
          }
        : assignment,
    ),
    reports: [
      {
        id: `domestic-release:${state.season}:${playerId}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: '보류선수 방출',
        body: '1년 재계약을 체결하지 않고 보류권을 포기해 선수단에서 방출했습니다. KBO FA 승인 선수 시장과는 별도 처리됩니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

export function submitFreeAgentOffer(
  state: GameState,
  playerId: PlayerId,
  years: number,
  annualSalaryMillionsKrw: number,
): GameState {
  const offseason = requireStage(state, 'FA_MARKET');
  if (!Number.isInteger(years) || years < 1 || years > 6) {
    throw new Error('FA 계약기간은 1년부터 6년까지 선택할 수 있습니다.');
  }
  const entry = offseason.freeAgents.find(
    (candidate) => candidate.playerId === playerId && candidate.status === 'AVAILABLE',
  );
  if (!entry) throw new Error('현재 협상 가능한 FA 선수가 아닙니다.');
  const external = entry.originalTeamId !== state.selectedTeamId;
  const limit = state.seasonRules?.market.maxExternalFaSignings ?? 3;
  if (external && offseason.externalFaSignings >= limit) {
    throw new Error(`외부 FA 영입 한도 ${limit}명을 모두 사용했습니다.`);
  }
  if (entry.attempts >= 1)
    throw new Error('최초 제안은 한 번만 가능합니다. 선수 역제안을 확인하세요.');
  if (entry.counterOffer?.status === 'PENDING') {
    throw new Error('선수의 역제안에 먼저 답해야 합니다.');
  }
  const rating = requireRating(state, playerId);
  const profile = requireProfile(state, playerId);
  const offer: PlayerContractOffer = {
    id: `fa-offer:${offseason.nextSeason}:${playerId}:initial`,
    playerId,
    teamId: state.selectedTeamId,
    type: 'FA',
    offeredSeason: state.season,
    years,
    annualSalaryMillionsKrw,
    promisedRole: expectedRole(rating),
    createdDate: state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  const random = SeededPrng.restore(state.rngState);
  const decision = evaluatePlayerContractOffer({
    offer,
    rating,
    profile,
    random,
    decidedDate: state.currentDate,
  });
  if (decision.accepted) {
    return completeUserFreeAgentSigning({
      state,
      offseason,
      entry,
      offer,
      decision,
      years,
      annualSalaryMillionsKrw,
      random,
      resultLabel: '최초 제안 수락',
    });
  }
  const offerRatio = annualSalaryMillionsKrw / Math.max(1, decision.askingAnnualSalaryMillionsKrw);
  const willCounter = offerRatio >= 0.72 || decision.decisionScore >= decision.requiredScore - 14;
  const counterYears = Math.min(
    6,
    Math.max(
      years,
      profile.securityPreference >= 65 ? 3 : profile.securityPreference >= 48 ? 2 : 1,
    ),
  );
  const counterSalary = roundToFive(
    Math.max(
      decision.askingAnnualSalaryMillionsKrw,
      askingAnnualSalaryMillionsKrw({
        rating,
        profile,
        teamId: state.selectedTeamId,
        years: counterYears,
      }),
    ),
  );
  return {
    ...state,
    rngState: random.state,
    offseason: {
      ...offseason,
      freeAgents: offseason.freeAgents.map((candidate) =>
        candidate.playerId === playerId
          ? {
              ...candidate,
              attempts: 1,
              lastOfferId: offer.id,
              status: willCounter ? ('AVAILABLE' as const) : ('WITHDRAWN' as const),
              counterOffer: willCounter
                ? {
                    years: counterYears,
                    annualSalaryMillionsKrw: counterSalary,
                    createdDate: state.currentDate,
                    status: 'PENDING' as const,
                    sourceStatus: 'GAME_GENERATED' as const,
                    gameGenerated: true as const,
                  }
                : undefined,
            }
          : candidate,
      ),
    },
    contractOffers: [...(state.contractOffers ?? []), offer],
    contractDecisions: [...(state.contractDecisions ?? []), decision],
    reports: [
      {
        id: `fa-result:${offer.id}`,
        category: 'ROSTER',
        severity: willCounter ? 'ACTION' : 'INFO',
        title: willCounter ? 'FA 선수 역제안 도착' : 'FA 제안 최종 거절',
        body: willCounter
          ? `${formatMillions(annualSalaryMillionsKrw)} 최초 제안은 거절했지만, ${counterYears}년·연 ${formatMillions(counterSalary)}으로 한 번 역제안했습니다.`
          : `${formatMillions(annualSalaryMillionsKrw)} 최초 제안을 거절하고 협상을 종료했습니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

export function acceptFreeAgentCounterOffer(state: GameState, playerId: PlayerId): GameState {
  const offseason = requireStage(state, 'FA_MARKET');
  const entry = offseason.freeAgents.find((candidate) => candidate.playerId === playerId);
  const counter = entry?.counterOffer;
  if (!entry || entry.status !== 'AVAILABLE' || counter?.status !== 'PENDING') {
    throw new Error('수락할 수 있는 FA 역제안이 없습니다.');
  }
  const external = entry.originalTeamId !== state.selectedTeamId;
  const limit = state.seasonRules?.market.maxExternalFaSignings ?? 3;
  if (external && offseason.externalFaSignings >= limit) {
    throw new Error(`외부 FA 영입 한도 ${limit}명을 모두 사용했습니다.`);
  }
  const rating = requireRating(state, playerId);
  const offer: PlayerContractOffer = {
    id: `fa-counter:${offseason.nextSeason}:${playerId}`,
    playerId,
    teamId: state.selectedTeamId,
    type: 'FA',
    offeredSeason: state.season,
    years: counter.years,
    annualSalaryMillionsKrw: counter.annualSalaryMillionsKrw,
    promisedRole: expectedRole(rating),
    createdDate: state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  const decision: PlayerContractDecision = {
    offerId: offer.id,
    playerId,
    accepted: true,
    decisionScore: 100,
    requiredScore: 100,
    marketAnnualSalaryMillionsKrw: marketAnnualSalaryMillionsKrw(rating),
    askingAnnualSalaryMillionsKrw: counter.annualSalaryMillionsKrw,
    reasons: ['선수 역제안 수락', '최종 합의'],
    decidedDate: state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  return completeUserFreeAgentSigning({
    state,
    offseason,
    entry,
    offer,
    decision,
    years: counter.years,
    annualSalaryMillionsKrw: counter.annualSalaryMillionsKrw,
    random: SeededPrng.restore(state.rngState),
    resultLabel: '선수 역제안 수락',
  });
}

export function declineFreeAgentCounterOffer(state: GameState, playerId: PlayerId): GameState {
  const offseason = requireStage(state, 'FA_MARKET');
  const entry = offseason.freeAgents.find((candidate) => candidate.playerId === playerId);
  if (!entry || entry.counterOffer?.status !== 'PENDING') {
    throw new Error('거절할 수 있는 FA 역제안이 없습니다.');
  }
  return {
    ...state,
    offseason: {
      ...offseason,
      freeAgents: offseason.freeAgents.map((candidate) =>
        candidate.playerId === playerId
          ? {
              ...candidate,
              status: 'WITHDRAWN' as const,
              counterOffer: candidate.counterOffer
                ? { ...candidate.counterOffer, status: 'DECLINED' as const }
                : undefined,
            }
          : candidate,
      ),
    },
    reports: [
      {
        id: `fa-counter-declined:${state.season}:${playerId}`,
        category: 'ROSTER',
        severity: 'INFO',
        title: 'FA 역제안 거절',
        body: '선수의 한 차례 역제안을 거절해 협상을 종료했습니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

export function freeAgentQuote(state: GameState, playerId: PlayerId, years: number): number {
  const offseason = requireStage(state, 'FA_MARKET');
  const entry = offseason.freeAgents.find(
    (candidate) => candidate.playerId === playerId && candidate.status === 'AVAILABLE',
  );
  if (!entry) throw new Error('현재 협상 가능한 FA 선수가 아닙니다.');
  if (entry.counterOffer?.status === 'PENDING') throw new Error('선수의 역제안에 먼저 답하세요.');
  return askingAnnualSalaryMillionsKrw({
    rating: requireRating(state, playerId),
    profile: requireProfile(state, playerId),
    teamId: state.selectedTeamId,
    years,
  });
}

export function chooseStaffPlan(state: GameState, plan: StaffPlan): GameState {
  const offseason = requireStage(state, 'STAFF');
  const team = state.teams.find((entry) => entry.id === state.selectedTeamId);
  if (!team) throw new Error('우리 구단을 찾을 수 없습니다.');
  const managerTrust =
    plan === 'RETAIN'
      ? clamp(team.managerTrust + 3)
      : plan === 'CHANGE_MANAGER'
        ? 45
        : clamp(team.managerTrust - 2);
  const developmentFocus =
    plan === 'OVERHAUL_COACHES' ? clamp(team.developmentFocus + 4) : team.developmentFocus;
  const planned: GameState = {
    ...state,
    offseason: { ...offseason, staffPlan: plan },
    teams: state.teams.map((entry) =>
      entry.id === state.selectedTeamId ? { ...entry, managerTrust, developmentFocus } : entry,
    ),
    managerRelationships:
      plan === 'CHANGE_MANAGER'
        ? state.managerRelationships?.map((relationship) =>
            relationship.teamId === state.selectedTeamId
              ? {
                  ...relationship,
                  conflictLevel: 0,
                  acceptedDirectiveCount: 0,
                  rejectedDirectiveCount: 0,
                  forcedDirectiveCount: 0,
                }
              : relationship,
          )
        : state.managerRelationships,
    reports: [
      {
        id: `staff-plan:${state.season}:${plan}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: staffPlanName(plan),
        body: '감독·코칭스태프 결정은 실제 인물 평가가 아닌 세이브 전용 조직 운영 결과입니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
  if (plan === 'CHANGE_MANAGER') {
    return replaceGeneratedStaff(planned, ['MANAGER'], 'OFFSEASON_CHANGE');
  }
  if (plan === 'OVERHAUL_COACHES') {
    return replaceGeneratedStaff(
      planned,
      ['PITCHING_COACH', 'HITTING_COACH', 'DEVELOPMENT_COACH'],
      'OFFSEASON_CHANGE',
    );
  }
  return planned;
}

export function selectSponsorOffer(state: GameState, sponsorId: string): GameState {
  const offseason = requireStage(state, 'SPONSORSHIPS');
  const sponsor = offseason.sponsorOffers.find((offer) => offer.id === sponsorId);
  if (!sponsor) throw new Error('선택할 수 있는 광고·스폰서 제안이 아닙니다.');
  const selected: GameState = {
    ...state,
    offseason: { ...offseason, selectedSponsorId: sponsor.id },
    teams: state.teams.map((team) =>
      team.id === state.selectedTeamId
        ? {
            ...team,
            fanTrust: clamp(team.fanTrust + (sponsor.focus === 'FAN' ? 3 : 1)),
          }
        : team,
    ),
    career: state.career
      ? {
          ...state.career,
          ownerConfidence: clamp(
            state.career.ownerConfidence + (sponsor.focus === 'STABILITY' ? 3 : 1),
          ),
        }
      : undefined,
    reports: [
      {
        id: `sponsor-selected:${sponsor.id}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: '광고·스폰서 계약 체결',
        body: `${sponsor.name}와 연 ${formatMillions(sponsor.annualValueMillionsKrw)} 규모의 게임 생성 계약을 체결했습니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
  return setSponsorAnnualValue(selected, state.selectedTeamId, sponsor.annualValueMillionsKrw);
}

export function chooseSpringCampPlan(state: GameState, plan: SpringCampPlan): GameState {
  const offseason = requireStage(state, 'SPRING_CAMP');
  return {
    ...state,
    offseason: { ...offseason, springCampPlan: plan },
    teams: state.teams.map((team) =>
      team.id === state.selectedTeamId
        ? {
            ...team,
            developmentFocus: clamp(
              team.developmentFocus + (plan === 'DEVELOPMENT' ? 4 : plan === 'BALANCED' ? 2 : 0),
            ),
            medicalReadiness: clamp(
              team.medicalReadiness + (plan === 'RECOVERY' ? 5 : plan === 'BALANCED' ? 2 : 0),
            ),
            managerTrust: clamp(team.managerTrust + (plan === 'CONTENTION' ? 3 : 1)),
          }
        : team,
    ),
    playerHealth: state.playerHealth?.map((health) =>
      health.teamId === state.selectedTeamId
        ? { ...health, fatigue: Math.max(0, health.fatigue - (plan === 'RECOVERY' ? 20 : 8)) }
        : health,
    ),
    reports: [
      {
        id: `spring-camp:${state.season}:${plan}`,
        category: 'DEVELOPMENT',
        severity: 'ACTION',
        title: `${springCampName(plan)} 진행`,
        body: '캠프 방향이 선수 피로, 의료 준비, 육성 집중도와 감독 신뢰에 반영됐습니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

function openFreeAgentMarket(
  state: GameState,
  offseason: OffseasonState,
): { readonly state: GameState; readonly offseason: OffseasonState } {
  const expiring = (state.playerContracts ?? []).filter(
    (contract) =>
      contract.kind === 'DOMESTIC' &&
      contract.status === 'ACTIVE' &&
      contract.endSeason <= state.season &&
      !(state.playerContracts ?? []).some(
        (other) =>
          other.playerId === contract.playerId &&
          other.status === 'ACTIVE' &&
          other.startSeason > state.season,
      ),
  );
  const eligibilityByPlayerId = new Map(
    offseason.freeAgentEligibility.map((entry) => [entry.playerId, entry]),
  );
  const marketContracts = expiring.filter((contract) =>
    eligibilityByPlayerId.has(contract.playerId),
  );
  const marketIds = new Set(marketContracts.map((contract) => contract.playerId));
  const freeAgents: FreeAgentMarketEntry[] = marketContracts.map((contract) => {
    const rating = requireRating(state, contract.playerId);
    const profile = requireProfile(state, contract.playerId);
    const eligibility = eligibilityByPlayerId.get(contract.playerId);
    if (!eligibility) throw new Error('FA 자격 데이터를 찾을 수 없습니다.');
    return {
      playerId: contract.playerId,
      originalTeamId: eligibility.originalTeamId,
      status: 'AVAILABLE',
      askingAnnualSalaryMillionsKrw: askingAnnualSalaryMillionsKrw({
        rating,
        profile,
        teamId: state.selectedTeamId,
        years: 3,
      }),
      attempts: 0,
      eligibilitySourceStatus: eligibility.sourceStatus,
      eligibilityLabel: eligibility.sourceLabel,
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    };
  });
  const extendedIds = new Set(
    expiring
      .filter((contract) => !marketIds.has(contract.playerId))
      .map((contract) => contract.playerId),
  );
  const aiExtensions: PlayerContract[] = expiring
    .filter((contract) => extendedIds.has(contract.playerId))
    .map((contract) => {
      const annualSalaryMillionsKrw = domesticRenewalAskingAnnualSalaryMillionsKrw({
        currentAnnualSalaryMillionsKrw: contract.annualSalaryMillionsKrw,
        rating: requireRating(state, contract.playerId),
        profile: requireProfile(state, contract.playerId),
      });
      return {
        ...contract,
        id: `player-contract:${offseason.nextSeason}:${contract.playerId}:ai-renewal`,
        startSeason: offseason.nextSeason,
        endSeason: offseason.nextSeason,
        annualSalaryMillionsKrw,
        salarySourceStatus: 'GAME_GENERATED',
        salarySourceLabel: 'CPU 단장 보류권 적용 1년 재계약',
        status: 'ACTIVE',
        sourceStatus: 'GAME_GENERATED',
        gameGenerated: true,
      };
    });
  return {
    state: {
      ...state,
      playerContracts: [
        ...(state.playerContracts ?? []).map((contract) =>
          expiring.some((entry) => entry.id === contract.id)
            ? { ...contract, status: 'EXPIRED' as const }
            : contract,
        ),
        ...aiExtensions,
      ],
      organizationAssignments: state.organizationAssignments?.map((assignment) =>
        marketIds.has(assignment.playerId)
          ? {
              ...assignment,
              level: 'FREE_AGENT' as const,
              effectiveDate: state.currentDate,
              sourceStatus: 'GAME_GENERATED' as const,
              gameGenerated: true,
            }
          : assignment,
      ),
    },
    offseason: { ...offseason, freeAgents },
  };
}

function createFreeAgentEligibility(state: GameState): FreeAgentEligibility[] {
  const nextSeason = state.season + 1;
  const referenced = (state.freeAgentEligibility ?? []).filter(
    (entry) => entry.season === nextSeason,
  );
  if (referenced.length > 0) return referenced.map((entry) => ({ ...entry }));

  const activeDomestic = (state.playerContracts ?? []).filter(
    (contract) =>
      contract.kind === 'DOMESTIC' &&
      contract.status === 'ACTIVE' &&
      contract.endSeason <= state.season,
  );
  const recentFaPlayers = new Set(
    (state.contractOffers ?? [])
      .filter((offer) => offer.type === 'FA' && offer.offeredSeason >= state.season - 3)
      .map((offer) => offer.playerId),
  );
  const eligibility: FreeAgentEligibility[] = [];
  for (const team of state.teams) {
    const teamContracts = activeDomestic.filter((contract) => contract.teamId === team.id);
    const priorFa = teamContracts.filter((contract) => contract.signedAsFreeAgent);
    const candidate = teamContracts
      .filter((contract) => !recentFaPlayers.has(contract.playerId))
      .sort(
        (left, right) =>
          requireRating(state, right.playerId).overall -
            requireRating(state, left.playerId).overall ||
          left.playerId.localeCompare(right.playerId),
      )[0];
    const selected = new Map(
      [...priorFa, ...(candidate ? [candidate] : [])].map((contract) => [
        contract.playerId,
        contract,
      ]),
    );
    for (const contract of selected.values()) {
      if (requireRating(state, contract.playerId).overall < 50) continue;
      eligibility.push({
        season: nextSeason,
        playerId: contract.playerId,
        originalTeamId: contract.teamId,
        sourceStatus: 'GAME_GENERATED',
        sourceLabel: `${nextSeason} 게임 생성 FA 자격`,
        gameGenerated: true,
      });
    }
  }
  return eligibility;
}

function completeUserFreeAgentSigning({
  state,
  offseason,
  entry,
  offer,
  decision,
  years,
  annualSalaryMillionsKrw,
  random,
  resultLabel,
}: {
  readonly state: GameState;
  readonly offseason: OffseasonState;
  readonly entry: FreeAgentMarketEntry;
  readonly offer: PlayerContractOffer;
  readonly decision: PlayerContractDecision;
  readonly years: number;
  readonly annualSalaryMillionsKrw: number;
  readonly random: SeededPrng;
  readonly resultLabel: string;
}): GameState {
  const external = entry.originalTeamId !== state.selectedTeamId;
  const rating = requireRating(state, entry.playerId);
  const contract: PlayerContract = {
    id: `player-contract:${offseason.nextSeason}:${entry.playerId}:fa`,
    playerId: entry.playerId,
    teamId: state.selectedTeamId,
    kind: 'DOMESTIC',
    startSeason: offseason.nextSeason,
    endSeason: offseason.nextSeason + years - 1,
    annualSalaryMillionsKrw,
    salarySourceStatus: 'GAME_GENERATED',
    salarySourceLabel: `FA 공개시장 협상 · ${resultLabel}`,
    signedAsFreeAgent: true,
    promisedRole: offer.promisedRole,
    status: 'ACTIVE',
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  const acquiredReport = generateScoutingReport(
    { ...rating, teamId: state.selectedTeamId },
    {
      organizationId: state.selectedTeamId,
      observedAt: state.currentDate,
      observationLevel: 'LIVE_SHORT',
      evaluatorAbility: 62,
      familiarity: 55,
      observationCount: 6,
    },
    random,
  );
  return {
    ...state,
    rngState: random.state,
    offseason: {
      ...offseason,
      externalFaSignings: offseason.externalFaSignings + (external ? 1 : 0),
      freeAgents: offseason.freeAgents.map((candidate) =>
        candidate.playerId === entry.playerId
          ? {
              ...candidate,
              attempts: Math.max(1, candidate.attempts),
              lastOfferId: offer.id,
              status: 'SIGNED' as const,
              signingTeamId: state.selectedTeamId,
              counterOffer: candidate.counterOffer
                ? { ...candidate.counterOffer, status: 'ACCEPTED' as const }
                : undefined,
            }
          : candidate,
      ),
    },
    playerContracts: [...(state.playerContracts ?? []), contract],
    contractOffers: [...(state.contractOffers ?? []), offer],
    contractDecisions: [...(state.contractDecisions ?? []), decision],
    organizationAssignments: state.organizationAssignments?.map((assignment) =>
      assignment.playerId === entry.playerId
        ? {
            ...assignment,
            teamId: state.selectedTeamId,
            level: 'FUTURES' as const,
            effectiveDate: state.currentDate,
            sourceStatus: 'GAME_GENERATED' as const,
            gameGenerated: true,
          }
        : assignment,
    ),
    playerHealth: state.playerHealth?.map((health) =>
      health.playerId === entry.playerId ? { ...health, teamId: state.selectedTeamId } : health,
    ),
    truePlayerRatings: state.truePlayerRatings?.map((playerRating) =>
      playerRating.playerId === entry.playerId
        ? { ...playerRating, teamId: state.selectedTeamId }
        : playerRating,
    ),
    scoutingReports: [...(state.scoutingReports ?? []), acquiredReport],
    reports: [
      {
        id: `fa-result:${offer.id}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: 'FA 계약 체결',
        body: `${resultLabel}으로 ${years}년·연평균 ${formatMillions(annualSalaryMillionsKrw)}에 합의했습니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

function createSponsorOffers(state: GameState, random: RandomSource): SponsorOffer[] {
  const labels = ['지역 동행 파트너', '모기업 브랜드 캠페인', '퍼포먼스 장비 파트너'] as const;
  const focuses = ['FAN', 'STABILITY', 'PERFORMANCE'] as const;
  return labels.map((name, index) => ({
    id: `sponsor:${state.season}:${state.selectedTeamId}:${index + 1}`,
    name,
    annualValueMillionsKrw: 800 + random.nextInt(0, 1_201) + index * 250,
    focus: focuses[index],
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  }));
}

function closeFreeAgentMarket(
  state: GameState,
  offseason: OffseasonState,
): { readonly state: GameState; readonly offseason: OffseasonState } {
  const available = offseason.freeAgents.filter((entry) => entry.status === 'AVAILABLE');
  if (available.length === 0) return { state, offseason };
  const signingTeamByPlayer = new Map<PlayerId, GameState['teams'][number]['id']>();
  const organizationLimit = state.seasonRules?.roster.organizationPlayerLimit ?? 68;
  const rosterCounts = new Map(
    state.teams.map((team) => [
      team.id,
      state.organizationAssignments?.filter(
        (assignment) =>
          assignment.teamId === team.id &&
          !['OVERSEAS', 'MILITARY', 'FREE_AGENT'].includes(assignment.level),
      ).length ?? 0,
    ]),
  );
  for (const entry of available) {
    if (entry.originalTeamId !== state.selectedTeamId) {
      assignToTeamWithRoom(
        signingTeamByPlayer,
        rosterCounts,
        entry.playerId,
        [entry.originalTeamId],
        organizationLimit,
      );
      continue;
    }
    const originalIndex = state.teams.findIndex((team) => team.id === entry.originalTeamId);
    const destinationOrder = [
      ...state.teams.slice(originalIndex + 1),
      ...state.teams.slice(0, originalIndex),
      state.teams[originalIndex],
    ].flatMap((team) => (team ? [team.id] : []));
    assignToTeamWithRoom(
      signingTeamByPlayer,
      rosterCounts,
      entry.playerId,
      destinationOrder,
      organizationLimit,
    );
  }
  const contracts: PlayerContract[] = available.flatMap((entry) => {
    const teamId = signingTeamByPlayer.get(entry.playerId);
    if (!teamId) return [];
    const years = aiFaContractYears(state, entry.playerId);
    return [
      {
        id: `player-contract:${offseason.nextSeason}:${entry.playerId}:ai-fa`,
        playerId: entry.playerId,
        teamId,
        kind: 'DOMESTIC',
        startSeason: offseason.nextSeason,
        endSeason: offseason.nextSeason + years - 1,
        annualSalaryMillionsKrw: entry.askingAnnualSalaryMillionsKrw,
        salarySourceStatus: 'GAME_GENERATED',
        salarySourceLabel: 'FA 시장 AI 협상',
        signedAsFreeAgent: true,
        promisedRole: expectedRole(requireRating(state, entry.playerId)),
        status: 'ACTIVE',
        sourceStatus: 'GAME_GENERATED',
        gameGenerated: true,
      },
    ];
  });
  const movedPlayerIds = new Set(signingTeamByPlayer.keys());
  return {
    state: {
      ...state,
      playerContracts: [...(state.playerContracts ?? []), ...contracts],
      organizationAssignments: state.organizationAssignments?.map((assignment) => {
        const teamId = signingTeamByPlayer.get(assignment.playerId);
        return teamId
          ? {
              ...assignment,
              teamId,
              level: 'FUTURES' as const,
              effectiveDate: state.currentDate,
              sourceStatus: 'GAME_GENERATED' as const,
              gameGenerated: true,
            }
          : assignment;
      }),
      truePlayerRatings: state.truePlayerRatings?.map((rating) => {
        const teamId = signingTeamByPlayer.get(rating.playerId);
        return teamId ? { ...rating, teamId } : rating;
      }),
      playerHealth: state.playerHealth?.map((health) => {
        const teamId = signingTeamByPlayer.get(health.playerId);
        return teamId ? { ...health, teamId } : health;
      }),
      reports: [
        {
          id: `fa-market-closed:${state.season}`,
          category: 'ROSTER',
          severity: 'INFO',
          title: 'FA 시장 잔여 선수 계약 완료',
          body: `미계약 FA ${movedPlayerIds.size}명은 게임 생성 AI 협상을 통해 각 구단과 계약했습니다.`,
          gameGenerated: true,
        } satisfies GameGeneratedReport,
        ...state.reports,
      ].slice(0, 6),
    },
    offseason: {
      ...offseason,
      freeAgents: offseason.freeAgents.map((entry) => {
        const signingTeamId = signingTeamByPlayer.get(entry.playerId);
        return signingTeamId ? { ...entry, status: 'SIGNED' as const, signingTeamId } : entry;
      }),
    },
  };
}

function aiFaContractYears(state: GameState, playerId: PlayerId): number {
  const overall = requireRating(state, playerId).overall;
  if (overall >= 68) return 4;
  if (overall >= 60) return 3;
  if (overall >= 52) return 2;
  return 1;
}

function assignToTeamWithRoom(
  signings: Map<PlayerId, GameState['teams'][number]['id']>,
  rosterCounts: Map<GameState['teams'][number]['id'], number>,
  playerId: PlayerId,
  destinationOrder: readonly GameState['teams'][number]['id'][],
  organizationLimit: number,
): void {
  const destination = destinationOrder.find(
    (teamId) => (rosterCounts.get(teamId) ?? 0) < organizationLimit,
  );
  if (!destination) return;
  signings.set(playerId, destination);
  rosterCounts.set(destination, (rosterCounts.get(destination) ?? 0) + 1);
}

function requireOffseason(state: GameState): OffseasonState {
  if (state.seasonPhase !== 'OFFSEASON' || !state.offseason) {
    throw new Error('현재 스토브리그 상태가 아닙니다.');
  }
  if (state.offseason.teamId !== state.selectedTeamId) {
    throw new Error('현재 구단의 스토브리그를 다시 준비해야 합니다.');
  }
  return state.offseason;
}

function requireStage(state: GameState, stage: OffseasonStage): OffseasonState {
  const offseason = requireOffseason(state);
  if (offseason.stage !== stage) throw new Error(`${stageName(stage)} 단계에서만 가능합니다.`);
  return offseason;
}

function requireExpiringDomesticContract(state: GameState, playerId: PlayerId): PlayerContract {
  const contract = state.playerContracts?.find(
    (entry) =>
      entry.playerId === playerId &&
      entry.teamId === state.selectedTeamId &&
      entry.kind === 'DOMESTIC' &&
      entry.status === 'ACTIVE' &&
      entry.endSeason <= state.season,
  );
  if (!contract) throw new Error('이번 스토브리그 재계약 대상 선수가 아닙니다.');
  return contract;
}

function requireRating(state: GameState, playerId: PlayerId) {
  const rating = state.truePlayerRatings?.find((entry) => entry.playerId === playerId);
  if (!rating) throw new Error('선수 능력 평가를 찾을 수 없습니다.');
  return rating;
}

function requireProfile(state: GameState, playerId: PlayerId) {
  const profile = state.playerContractProfiles?.find((entry) => entry.playerId === playerId);
  if (!profile) throw new Error('선수 계약 성향을 찾을 수 없습니다.');
  return profile;
}

function assertStageDecisionComplete(offseason: OffseasonState): void {
  if (offseason.stage === 'STAFF' && !offseason.staffPlan) {
    throw new Error('감독·코칭스태프 운영안을 먼저 선택하세요.');
  }
  if (offseason.stage === 'AMATEUR_DRAFT' && offseason.amateurDraft.status !== 'COMPLETE') {
    throw new Error('우리 구단의 1·2라운드 신인 지명을 먼저 완료하세요.');
  }
  if (offseason.stage === 'SPONSORSHIPS' && !offseason.selectedSponsorId) {
    throw new Error('광고·스폰서 계약을 하나 선택하세요.');
  }
  if (offseason.stage === 'SPRING_CAMP' && !offseason.springCampPlan) {
    throw new Error('스프링캠프 운영 방향을 먼저 선택하세요.');
  }
}

function stageName(stage: OffseasonStage): string {
  return {
    ROSTER_REVIEW: '선수단 정리',
    AMATEUR_DRAFT: '신인드래프트',
    DOMESTIC_RENEWALS: '국내 선수 재계약',
    FA_MARKET: 'FA 시장',
    FOREIGN_PLAYERS: '외국인 계약',
    STAFF: '감독·코칭스태프',
    SPONSORSHIPS: '광고·스폰서',
    SPRING_CAMP: '스프링캠프',
    READY: '개막 준비 완료',
  }[stage];
}

function staffPlanName(plan: StaffPlan): string {
  return {
    RETAIN: '감독·코칭스태프 유임',
    CHANGE_MANAGER: '감독 교체',
    OVERHAUL_COACHES: '코칭스태프 개편',
  }[plan];
}

function springCampName(plan: SpringCampPlan): string {
  return {
    BALANCED: '균형형 스프링캠프',
    DEVELOPMENT: '육성형 스프링캠프',
    CONTENTION: '즉시전력형 스프링캠프',
    RECOVERY: '회복형 스프링캠프',
  }[plan];
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function formatMillions(value: number): string {
  return `${(value / 100).toFixed(1)}억원`;
}

function roundToFive(value: number): number {
  return Math.max(5, Math.round(value / 5) * 5);
}
