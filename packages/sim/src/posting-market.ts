import type { GameGeneratedReport, GameState, PlayerId, PostingCase } from '@fo144/domain';
import { addPostingRevenue } from './finances';
import { SeededPrng } from './prng';

export type PostingDecision = 'APPROVE' | 'DEFER' | 'REJECT';

export function createPostingCase(state: GameState, playerId: PlayerId): GameState {
  const rating = state.truePlayerRatings?.find(
    (entry) => entry.playerId === playerId && entry.teamId === state.selectedTeamId,
  );
  if (!rating) throw new Error('우리 구단의 포스팅 면담 대상 선수가 아닙니다.');
  const contract = state.playerContracts?.find(
    (entry) =>
      entry.playerId === playerId &&
      entry.teamId === state.selectedTeamId &&
      entry.kind === 'DOMESTIC' &&
      entry.status === 'ACTIVE',
  );
  if (!contract) throw new Error('포스팅 검토가 가능한 국내 계약 선수가 아닙니다.');
  const existing = state.postingCases?.find(
    (entry) => entry.playerId === playerId && entry.requestSeason === state.season,
  );
  if (existing) return state;
  const scenario = state.overseasMarketScenarios?.find((entry) => entry.playerId === playerId);
  const postingCase: PostingCase = {
    id: `posting:${state.season}:${state.week}:${playerId}`,
    playerId,
    teamId: state.selectedTeamId,
    requestSeason: state.season,
    requestWeek: state.week,
    serviceTimeStatus: 'GAME_GENERATED_REVIEW',
    status: 'REQUESTED',
    playerTrust: 50,
    expectedPostingFeeMillionsKrw: Math.max(100, Math.round((rating.overall - 42) * 125)),
    scenarioBasisLabel: scenario?.basisLabel,
    requestedDate: state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  const resolved: GameState = {
    ...state,
    postingCases: [...(state.postingCases ?? []), postingCase],
    reports: [
      {
        id: `posting-request:${postingCase.id}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: '포스팅 공식 면담 개시',
        body: '해외 진출 요청을 승인·보류·거절할 수 있습니다. 실제 서비스타임 자료가 없어 자격은 게임 생성 검토 상태로 명시됩니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
  return resolved;
}

export function decidePostingCase(
  state: GameState,
  caseId: string,
  decision: PostingDecision,
): GameState {
  requirePostingCase(state, caseId, ['REQUESTED', 'DEFERRED']);
  const status: PostingCase['status'] =
    decision === 'APPROVE' ? 'APPROVED' : decision === 'DEFER' ? 'DEFERRED' : 'REJECTED';
  const trustDelta = decision === 'APPROVE' ? 15 : decision === 'DEFER' ? -5 : -20;
  const fanDelta = decision === 'APPROVE' ? 2 : decision === 'DEFER' ? 0 : -2;
  const ownerDelta = decision === 'APPROVE' ? -1 : decision === 'DEFER' ? 1 : 2;
  const title =
    decision === 'APPROVE'
      ? '포스팅 승인'
      : decision === 'DEFER'
        ? '포스팅 결정 보류'
        : '포스팅 요청 거절';
  const resolved: GameState = {
    ...state,
    postingCases: state.postingCases?.map((entry) =>
      entry.id === caseId
        ? {
            ...entry,
            status,
            playerTrust: clamp(entry.playerTrust + trustDelta),
            decidedDate: state.currentDate,
          }
        : entry,
    ),
    teams: state.teams.map((team) =>
      team.id === state.selectedTeamId
        ? { ...team, fanTrust: clamp(team.fanTrust + fanDelta) }
        : team,
    ),
    career: state.career
      ? { ...state.career, ownerConfidence: clamp(state.career.ownerConfidence + ownerDelta) }
      : undefined,
    reports: [
      {
        id: `posting-decision:${caseId}:${decision}`,
        category: 'ROSTER',
        severity: decision === 'APPROVE' ? 'ACTION' : 'INFO',
        title,
        body:
          decision === 'APPROVE'
            ? '구단이 해외 시장 게시를 승인했습니다. 선수 계약은 해외 구단 제안 결과가 나온 뒤 이동합니다.'
            : decision === 'DEFER'
              ? '팀 성적과 대체 전력을 더 확인한 뒤 다시 논의하기로 했습니다.'
              : '이번 시즌에는 해외 진출을 허용하지 않기로 했고 선수 신뢰가 하락했습니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
  return resolved;
}

export function advancePostingMarket(state: GameState, caseId: string): GameState {
  const postingCase = requirePostingCase(state, caseId, ['APPROVED']);
  const rating = state.truePlayerRatings?.find((entry) => entry.playerId === postingCase.playerId);
  if (!rating) throw new Error('포스팅 시장 평가를 찾을 수 없습니다.');
  const random = SeededPrng.restore(state.rngState);
  const scenario = state.overseasMarketScenarios?.find(
    (entry) => entry.playerId === postingCase.playerId,
  );
  const interestScore = rating.overall + rating.potential * 0.25 + random.nextInt(-12, 13);
  const transferred = scenario?.guaranteedMlbOffer === true || interestScore >= 73;
  const marketInterest =
    scenario?.guaranteedMlbOffer || interestScore >= 88
      ? ('HIGH' as const)
      : interestScore >= 73
        ? ('MEDIUM' as const)
        : ('LOW' as const);
  const realizedFee = transferred
    ? Math.max(
        100,
        Math.round(postingCase.expectedPostingFeeMillionsKrw * (0.8 + random.nextFloat() * 0.45)),
      )
    : undefined;
  const offerCount = transferred
    ? scenario?.guaranteedMlbOffer
      ? 2 + random.nextInt(0, 3)
      : 1 + random.nextInt(0, 3)
    : 0;
  const bestOfferYears = transferred ? 3 + random.nextInt(0, 4) : undefined;
  const bestOfferAnnualSalaryMillionsKrw = transferred
    ? Math.max(
        1_200,
        Math.round(((rating.overall - 35) * 160 + random.nextInt(-250, 451)) / 50) * 50,
      )
    : undefined;
  const resolved: GameState = {
    ...state,
    rngState: random.state,
    postingCases: state.postingCases?.map((entry) =>
      entry.id === caseId
        ? {
            ...entry,
            status: transferred ? ('TRANSFERRED' as const) : ('MARKET_FAILED' as const),
            marketInterest,
            marketLeague: scenario?.guaranteedMlbOffer ? ('MLB' as const) : ('MLB' as const),
            offerCount,
            bestOfferYears,
            bestOfferAnnualSalaryMillionsKrw,
            scenarioBasisLabel: scenario?.basisLabel,
            realizedPostingFeeMillionsKrw: realizedFee,
            decidedDate: state.currentDate,
          }
        : entry,
    ),
    organizationAssignments: transferred
      ? state.organizationAssignments?.map((assignment) =>
          assignment.playerId === postingCase.playerId
            ? {
                ...assignment,
                level: 'OVERSEAS' as const,
                effectiveDate: state.currentDate,
                sourceStatus: 'GAME_GENERATED' as const,
                gameGenerated: true,
              }
            : assignment,
        )
      : state.organizationAssignments,
    playerContracts: transferred
      ? state.playerContracts?.map((contract) =>
          contract.playerId === postingCase.playerId && contract.status === 'ACTIVE'
            ? { ...contract, status: 'RELEASED' as const }
            : contract,
        )
      : state.playerContracts,
    teams: state.teams.map((team) =>
      team.id === state.selectedTeamId
        ? { ...team, fanTrust: clamp(team.fanTrust + (transferred ? 2 : -1)) }
        : team,
    ),
    career: state.career
      ? {
          ...state.career,
          ownerConfidence: clamp(state.career.ownerConfidence + (transferred ? 3 : 0)),
        }
      : undefined,
    reports: [
      {
        id: `posting-market:${caseId}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: transferred ? '포스팅 해외 이적 성사' : '포스팅 협상 결렬·KBO 잔류',
        body: transferred
          ? `미국 구단 ${offerCount}곳에서 오퍼가 왔고 최고 ${bestOfferYears}년·연 ${formatMillionsKrw(bestOfferAnnualSalaryMillionsKrw ?? 0)} 제안으로 이적이 성사됐습니다. 구단은 게임 생성 포스팅 수입 ${formatMillionsKrw(realizedFee ?? 0)}을 기록합니다.`
          : '공식 게시 후 선수와 해외 구단의 협상이 성사되지 않아 기존 구단에 남습니다.',
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
  return transferred && realizedFee
    ? addPostingRevenue(resolved, state.selectedTeamId, realizedFee)
    : resolved;
}

function requirePostingCase(
  state: GameState,
  caseId: string,
  allowedStatuses: readonly PostingCase['status'][],
): PostingCase {
  const postingCase = state.postingCases?.find(
    (entry) => entry.id === caseId && entry.teamId === state.selectedTeamId,
  );
  if (!postingCase || !allowedStatuses.includes(postingCase.status)) {
    throw new Error('현재 단계에서 결정할 수 있는 포스팅 안건이 아닙니다.');
  }
  return postingCase;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function formatMillionsKrw(millionsKrw: number): string {
  return `${(millionsKrw / 100).toFixed(1)}억원`;
}
