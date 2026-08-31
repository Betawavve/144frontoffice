import {
  askingAnnualSalaryMillionsKrw,
  evaluatePlayerContractOffer,
  expectedRole,
} from '@fo144/contracts';
import type {
  ContractRole,
  GameGeneratedReport,
  GameState,
  PlayerContract,
  PlayerContractOffer,
  PlayerId,
} from '@fo144/domain';
import { SeededPrng } from './prng';

export function domesticExtensionQuote(
  state: GameState,
  playerId: PlayerId,
  years: number,
): number {
  assertExtensionYears(years);
  const rating = requireRating(state, playerId);
  const profile = requireProfile(state, playerId);
  requireDomesticContract(state, playerId);
  return askingAnnualSalaryMillionsKrw({
    rating,
    profile,
    teamId: state.selectedTeamId,
    years,
  });
}

export function submitDomesticExtensionOffer(
  state: GameState,
  playerId: PlayerId,
  years: number,
  annualSalaryMillionsKrw: number,
  promisedRole?: ContractRole,
): GameState {
  if (state.seasonPhase === 'POSTSEASON') {
    throw new Error('가을야구 진행 중에는 장기계약 협상을 잠시 중단합니다.');
  }
  assertExtensionYears(years);
  if (!Number.isFinite(annualSalaryMillionsKrw) || annualSalaryMillionsKrw <= 0) {
    throw new Error('장기계약 연봉은 0보다 커야 합니다.');
  }
  const currentContract = requireDomesticContract(state, playerId);
  const attempts = (state.contractOffers ?? []).filter(
    (offer) =>
      offer.playerId === playerId &&
      offer.type === 'LONG_TERM' &&
      offer.offeredSeason === state.season,
  ).length;
  if (attempts >= 3)
    throw new Error('이 선수와의 장기계약 협상은 이번 시즌 3회를 모두 사용했습니다.');
  const rating = requireRating(state, playerId);
  const profile = requireProfile(state, playerId);
  const offer: PlayerContractOffer = {
    id: `domestic-extension:${state.season}:${state.week}:${playerId}:${attempts + 1}`,
    playerId,
    teamId: state.selectedTeamId,
    type: 'LONG_TERM',
    offeredSeason: state.season,
    years,
    annualSalaryMillionsKrw,
    promisedRole: promisedRole ?? expectedRole(rating),
    createdDate: state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  const random = SeededPrng.restore(state.rngState);
  const decision = evaluatePlayerContractOffer({
    offer,
    rating,
    profile,
    expectedRole: expectedRole(rating),
    random,
    decidedDate: state.currentDate,
  });
  const extension: PlayerContract | undefined = decision.accepted
    ? {
        id: `player-contract:${state.season}:${playerId}:long-term`,
        playerId,
        teamId: state.selectedTeamId,
        kind: 'DOMESTIC',
        startSeason: state.season,
        endSeason: state.season + years - 1,
        annualSalaryMillionsKrw,
        promisedRole: offer.promisedRole,
        status: 'ACTIVE',
        sourceStatus: 'GAME_GENERATED',
        gameGenerated: true,
      }
    : undefined;
  return {
    ...state,
    rngState: random.state,
    playerContracts: [
      ...(state.playerContracts ?? []).map((contract) =>
        decision.accepted && contract.id === currentContract.id
          ? { ...contract, status: 'EXPIRED' as const }
          : contract,
      ),
      ...(extension ? [extension] : []),
    ],
    contractOffers: [...(state.contractOffers ?? []), offer],
    contractDecisions: [...(state.contractDecisions ?? []), decision],
    reports: [
      {
        id: `domestic-extension-result:${offer.id}`,
        category: 'ROSTER',
        severity: decision.accepted ? 'ACTION' : 'INFO',
        title: decision.accepted ? '장기계약 합의' : '장기계약 제안 거절',
        body: decision.accepted
          ? `${years}년·연평균 ${formatMillionsKrw(annualSalaryMillionsKrw)} 조건으로 계약을 연장했습니다.`
          : `${formatMillionsKrw(annualSalaryMillionsKrw)} 제안을 거절했습니다. ${decision.reasons.join(' · ')}`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
    updatedAt: `${state.currentDate}T00:00:00.000Z`,
  };
}

function requireDomesticContract(state: GameState, playerId: PlayerId): PlayerContract {
  const contract = state.playerContracts?.find(
    (entry) =>
      entry.playerId === playerId &&
      entry.teamId === state.selectedTeamId &&
      entry.kind === 'DOMESTIC' &&
      entry.status === 'ACTIVE',
  );
  if (!contract) throw new Error('우리 구단의 장기계약 대상 국내 선수가 아닙니다.');
  return contract;
}

function requireRating(state: GameState, playerId: PlayerId) {
  const rating = state.truePlayerRatings?.find((entry) => entry.playerId === playerId);
  if (!rating || rating.teamId !== state.selectedTeamId) {
    throw new Error('선수 능력 평가를 찾을 수 없습니다.');
  }
  return rating;
}

function requireProfile(state: GameState, playerId: PlayerId) {
  const profile = state.playerContractProfiles?.find((entry) => entry.playerId === playerId);
  if (!profile) throw new Error('선수 계약 성향을 찾을 수 없습니다.');
  return profile;
}

function assertExtensionYears(years: number): void {
  if (!Number.isInteger(years) || years < 2 || years > 7) {
    throw new Error('장기계약 기간은 2년부터 7년까지 선택할 수 있습니다.');
  }
}

function formatMillionsKrw(millionsKrw: number): string {
  return `${(millionsKrw / 100).toFixed(1)}억원`;
}
