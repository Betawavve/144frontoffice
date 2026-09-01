import type {
  GameState,
  PlayerContract,
  PlayerId,
  RandomSource,
  TeamId,
  WeeklyEventFamily,
  WeeklyEventOption,
  WeeklyOfficeEvent,
} from '@fo144/domain';

interface EventDraft {
  readonly templateId: string;
  readonly family: WeeklyEventFamily;
  readonly title: string;
  readonly body: string;
  readonly urgency: WeeklyOfficeEvent['urgency'];
  readonly targetPlayerId?: PlayerId;
  readonly relatedTeamId?: TeamId;
  readonly options: readonly WeeklyEventOption[];
}

export function generateWeeklyOfficeEvent(
  state: GameState,
  random: RandomSource,
): WeeklyOfficeEvent | undefined {
  if (state.seasonPhase !== 'REGULAR_SEASON') return undefined;
  if (
    state.weeklyEvents?.some(
      (event) =>
        event.teamId === state.selectedTeamId &&
        event.season === state.season &&
        event.week === state.week,
    )
  ) {
    return undefined;
  }

  const drafts = buildEventDrafts(state, random);
  const criticalInjuryDrafts = drafts.filter((draft) => draft.family === 'FOREIGN_INJURY');
  const scenarioPlayerIds = new Set(
    (state.overseasMarketScenarios ?? [])
      .filter(
        (scenario) =>
          scenario.postingPriority > 0 &&
          !state.postingCases?.some(
            (postingCase) =>
              postingCase.playerId === scenario.playerId &&
              postingCase.requestSeason === state.season,
          ),
      )
      .map((scenario) => scenario.playerId),
  );
  const priorityPostingDrafts = drafts.filter(
    (draft) =>
      draft.family === 'POSTING_REQUEST' &&
      draft.targetPlayerId !== undefined &&
      scenarioPlayerIds.has(draft.targetPlayerId),
  );
  const availableDrafts =
    criticalInjuryDrafts.length > 0
      ? criticalInjuryDrafts
      : priorityPostingDrafts.length > 0
        ? priorityPostingDrafts
        : drafts;
  const recentFamilies = new Set(
    (state.weeklyEvents ?? [])
      .filter((event) => event.teamId === state.selectedTeamId)
      .slice(-3)
      .map((event) => event.family),
  );
  const variedDrafts = availableDrafts.filter((draft) => !recentFamilies.has(draft.family));
  const pool = variedDrafts.length > 0 ? variedDrafts : availableDrafts;
  if (pool.length === 0) return undefined;
  const draft = pool[random.nextInt(0, pool.length)];
  return {
    ...draft,
    id: `weekly-event:${state.season}:${state.week}:${draft.templateId}`,
    season: state.season,
    week: state.week,
    teamId: state.selectedTeamId,
    status: 'OPEN',
    createdDate: state.currentDate,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

function buildEventDrafts(state: GameState, random: RandomSource): EventDraft[] {
  const drafts: EventDraft[] = [];
  const foreignContracts = activeContracts(state, (contract) => contract.kind !== 'DOMESTIC');
  const injuredForeign = foreignContracts.filter((contract) => {
    const health = state.playerHealth?.find((entry) => entry.playerId === contract.playerId);
    return (
      health &&
      ['INJURED', 'REHAB'].includes(health.availability) &&
      (health.injury?.daysRemaining ?? 0) >= 42
    );
  });
  const foreignPitchers = foreignContracts.filter(
    (contract) =>
      state.truePlayerRatings?.find((rating) => rating.playerId === contract.playerId)?.position ===
      'PITCHER',
  );

  if (injuredForeign.length > 0) {
    drafts.push({
      templateId: 'foreign-injury-six-week-cover',
      family: 'FOREIGN_INJURY',
      title: '외국인 선수 장기 이탈 대응',
      body: '외국인 선수가 부상·재활군에 들어갔습니다. 6주 전후 공백을 대체 외국인 조사로 메울지 내부 전력으로 버틸지 결정해야 합니다.',
      urgency: 'STOP',
      targetPlayerId: pick(injuredForeign, random).playerId,
      options: [
        option(
          'TEMP_FOREIGN_SCOUT',
          '대체 외국인 즉시 조사',
          '국제 스카우트팀에 단기 대체 후보 보고를 지시합니다.',
          '대체 외국인 후보 조사에 착수했습니다. 계약 여부는 후속 외국인 데스크에서 결정합니다.',
          { medicalReadiness: 1, ownerConfidence: 1 },
          'TEMP_FOREIGN_SCOUT',
        ),
        option(
          'INTERNAL_COVER',
          '국내 선수로 공백 대응',
          '감독에게 현재 1·2군 전력으로 버티도록 요청합니다.',
          '감독의 자율 운용으로 공백을 메우기로 했습니다.',
          { managerTrust: 2, developmentFocus: 1 },
        ),
        option(
          'WAIT_RETURN',
          '복귀 일정 재확인',
          '이번 주는 의료진의 복귀 전망을 더 확인합니다.',
          '의료진 재평가를 먼저 받기로 했습니다.',
          { medicalReadiness: 2, fanTrust: -1 },
        ),
      ],
    });
  }

  if (foreignPitchers.length > 0) {
    drafts.push({
      templateId: 'foreign-pitcher-performance-review',
      family: 'FOREIGN_PERFORMANCE',
      title: '외국인 투수 부진 경보',
      body: '게임 생성 내부 성과지표에서 외국인 투수의 최근 구위·제구 하락 신호가 잡혔습니다. 교체 탐색, 정밀 점검, 현 체제 유지 중 하나를 선택하세요.',
      urgency: 'IMPORTANT',
      targetPlayerId: pick(foreignPitchers, random).playerId,
      options: [
        option(
          'REPLACEMENT_SEARCH',
          '교체 후보 탐색',
          '현재 선수와 결별하기 전 대체 후보군부터 조사합니다.',
          '국제 스카우트팀이 교체 후보 1차 리스트를 만들기 시작했습니다.',
          { ownerConfidence: 1 },
          'FOREIGN_REPLACEMENT_SCOUT',
        ),
        option(
          'PERFORMANCE_MEDICAL',
          '정밀 메디컬·구종 점검',
          '교체 판단을 미루고 원인 진단을 우선합니다.',
          '의료·퍼포먼스팀의 합동 점검을 지시했습니다.',
          { medicalReadiness: 3, managerTrust: 1 },
        ),
        option(
          'KEEP_ROLE',
          '감독 운용 유지',
          '이번 주 보직 판단을 감독에게 맡깁니다.',
          '감독에게 한 주 더 운용을 맡겼습니다.',
          { managerTrust: 2, fanTrust: -1 },
        ),
      ],
    });
  }

  const opponentIds = state.teams
    .map((team) => team.id)
    .filter((teamId) => teamId !== state.selectedTeamId);
  if (opponentIds.length > 0 && state.week <= 18) {
    drafts.push({
      templateId: 'incoming-trade-call',
      family: 'TRADE_MARKET',
      title: '타 구단에서 트레이드 연락',
      body: '다른 구단 단장이 우리 선수단을 포함한 탐색적 트레이드 대화를 제안했습니다. 협상 테이블을 열지 결정하세요.',
      urgency: 'IMPORTANT',
      relatedTeamId: pick(opponentIds, random),
      options: [
        option(
          'OPEN_TRADE_TALKS',
          '조건을 들어본다',
          '자산을 넘기기 전 탐색 협상만 시작합니다.',
          '상대 구단과 비구속적 트레이드 대화를 열었습니다.',
          { ownerConfidence: 1 },
          'TRADE_TALKS',
        ),
        option(
          'DECLINE_TRADE_CALL',
          '이번 주는 거절',
          '현 선수단 안정에 집중합니다.',
          '이번 제안은 정중히 거절하고 현장 안정에 집중했습니다.',
          { managerTrust: 2 },
        ),
      ],
    });
  }

  drafts.push({
    templateId: 'high-school-live-scouting',
    family: 'AMATEUR_SCOUTING',
    title: '고교 유망주 현장 점검',
    body: '아마추어 스카우트팀이 고교 유망주 경기에 단장의 동행을 요청했습니다. 현장을 직접 볼지 영상·데이터 보고로 대체할지 결정하세요.',
    urgency: 'NORMAL',
    options: [
      option(
        'SEND_LIVE_SCOUT',
        '현장 스카우트 진행',
        '현장 관찰과 관계 형성에 시간을 씁니다.',
        '고교 경기 현장 점검을 마치고 드래프트 보드의 관찰 신뢰도를 높였습니다.',
        { developmentFocus: 3, ownerConfidence: 1 },
        'AMATEUR_LIVE_SCOUT',
      ),
      option(
        'DESK_SCOUT',
        '영상·데이터 검토',
        '구단 사무실에서 후보군을 넓게 비교합니다.',
        '영상·데이터팀에 후보군 비교 보고를 맡겼습니다.',
        { developmentFocus: 1 },
      ),
    ],
  });

  const postingCandidate = pickTopRatedPlayer(state, (contract, level) => {
    return contract.kind === 'DOMESTIC' && level === 'KBO_ACTIVE' && state.week >= 12;
  });
  if (postingCandidate) {
    drafts.push({
      templateId: 'player-posting-request',
      family: 'POSTING_REQUEST',
      title: '핵심 선수가 포스팅 면담 요청',
      body: '핵심 선수가 시즌 뒤 해외 진출 가능성과 구단 승인 기준을 논의하고 싶다는 의사를 전달했습니다. 실제 자격·제안은 후속 절차에서 별도로 검증됩니다.',
      urgency: 'STOP',
      targetPlayerId: postingCandidate,
      options: [
        option(
          'PROMISE_POSTING_REVIEW',
          '시즌 뒤 공식 검토 약속',
          '조건과 팀 상황을 기준으로 다시 논의하기로 합니다.',
          '선수와 시즌 종료 후 포스팅 조건을 공식 검토하기로 약속했습니다.',
          { fanTrust: 1, managerTrust: -1 },
          'POSTING_MEETING',
        ),
        option(
          'REFUSE_POSTING_NOW',
          '현시점 불가 통보',
          '우승 경쟁과 계약기간을 이유로 요청을 거절합니다.',
          '현시점에는 포스팅을 허용하지 않겠다고 통보했습니다.',
          { managerTrust: 1, fanTrust: -2, ownerConfidence: 2 },
        ),
      ],
    });
  }

  const salaryReviewCandidate = pickTopRatedPlayer(
    state,
    (contract) => contract.kind === 'DOMESTIC' && contract.endSeason <= state.season + 1,
  );
  if (salaryReviewCandidate) {
    drafts.push({
      templateId: 'domestic-salary-review',
      family: 'EXTENSION_WINDOW',
      title: '핵심선수 차기 연봉 사전 점검',
      body: '계약 만료가 가까운 주축 선수의 다음 스토브리그 1년 연봉 요구액이 크게 오를 수 있다는 보고가 올라왔습니다.',
      urgency: 'IMPORTANT',
      targetPlayerId: salaryReviewCandidate,
      options: [
        option(
          'PREPARE_SALARY_REVIEW',
          '연봉 재계약 예산 반영',
          '다음 스토브리그 1년 재계약 요구액을 예산안에 반영합니다.',
          '선수의 예상 요구액을 차기 선수 보수 예산에 반영했습니다.',
          { fanTrust: 1, ownerConfidence: -1 },
          'SALARY_REVIEW',
        ),
        option(
          'DEFER_SALARY_REVIEW',
          '스토브리그에서 판단',
          '현재 성적과 건강을 더 지켜봅니다.',
          '1년 재계약 판단을 시즌 종료 뒤로 미뤘습니다.',
          { ownerConfidence: 1 },
        ),
      ],
    });
  }

  drafts.push({
    templateId: 'coach-role-friction',
    family: 'STAFF_DECISION',
    title: '코칭스태프 역할 충돌',
    body: '감독과 코치 사이에서 선수 기용·훈련 권한을 둘러싼 이견이 보고됐습니다. 감독을 지지할지, 인사 검토를 열지 결정하세요.',
    urgency: 'IMPORTANT',
    options: [
      option(
        'BACK_MANAGER',
        '감독 권한 지지',
        '현장 지휘 체계를 명확히 합니다.',
        '감독의 현장 권한을 재확인했습니다.',
        { managerTrust: 3, developmentFocus: -1 },
      ),
      option(
        'OPEN_COACH_REVIEW',
        '코치 인사 검토',
        '성과와 협업을 기준으로 코칭스태프를 다시 평가합니다.',
        '코칭스태프 인사 검토를 시작했습니다.',
        { managerTrust: -2, ownerConfidence: 1 },
        'COACH_REVIEW',
      ),
    ],
  });

  const futuresCandidate = pickTopRatedPlayer(
    state,
    (_contract, level) => level === 'FUTURES',
    'potential',
  );
  if (futuresCandidate) {
    drafts.push({
      templateId: 'futures-breakout-call-up',
      family: 'FUTURES_BREAKOUT',
      title: '2군 유망주 콜업 검토 요청',
      body: '육성팀이 최근 성장 신호가 좋은 2군 선수를 1군 감독과 함께 검토해 달라고 요청했습니다.',
      urgency: 'NORMAL',
      targetPlayerId: futuresCandidate,
      options: [
        option(
          'OPEN_CALL_UP_MEETING',
          '감독에게 콜업 의견 제시',
          '1군 한 자리를 비운 뒤 감독 협의로 이어갑니다.',
          '콜업 후보를 감독실 주간 협의 안건에 올렸습니다.',
          { developmentFocus: 2, managerTrust: -1 },
          'CALL_UP_MEETING',
        ),
        option(
          'KEEP_FUTURES_ROLE',
          '2군에서 더 육성',
          '당장 올리지 않고 현재 성장 계획을 유지합니다.',
          '2군에서 출전 기회를 더 주기로 했습니다.',
          { developmentFocus: 2, managerTrust: 1 },
        ),
      ],
    });
  }

  drafts.push({
    templateId: 'owner-weekly-direction',
    family: 'OWNER_REQUEST',
    title: '구단주 주간 방향 보고',
    body: '구단주가 현재 성적과 중장기 전력 계획 중 무엇을 우선할지 간단한 보고를 요구했습니다.',
    urgency: 'NORMAL',
    options: [
      option(
        'REPORT_WIN_NOW',
        '당장 성적 우선',
        '1군 경쟁력을 중심으로 보고합니다.',
        '이번 시즌 성적을 최우선 과제로 보고했습니다.',
        { ownerConfidence: 2, fanTrust: 1, developmentFocus: -1 },
      ),
      option(
        'REPORT_LONG_TERM',
        '지속 가능한 육성 우선',
        '2군·스카우팅·계약 구조를 중심으로 보고합니다.',
        '장기 경쟁력을 만드는 계획을 중심으로 보고했습니다.',
        { ownerConfidence: 1, developmentFocus: 2 },
      ),
    ],
  });

  return drafts;
}

function activeContracts(
  state: GameState,
  predicate: (contract: PlayerContract) => boolean,
): PlayerContract[] {
  return (state.playerContracts ?? []).filter(
    (contract) =>
      contract.teamId === state.selectedTeamId &&
      contract.status === 'ACTIVE' &&
      contract.startSeason <= state.season &&
      contract.endSeason >= state.season &&
      predicate(contract),
  );
}

function pickTopRatedPlayer(
  state: GameState,
  predicate: (contract: PlayerContract, level: string) => boolean,
  ratingKey: 'overall' | 'potential' = 'overall',
): PlayerId | undefined {
  const assignmentById = new Map(
    state.organizationAssignments?.map((assignment) => [assignment.playerId, assignment.level]) ??
      [],
  );
  const contractById = new Map(
    activeContracts(state, () => true).map((contract) => [contract.playerId, contract]),
  );
  return (state.truePlayerRatings ?? [])
    .filter((rating) => rating.teamId === state.selectedTeamId)
    .filter((rating) => {
      const contract = contractById.get(rating.playerId);
      return contract && predicate(contract, assignmentById.get(rating.playerId) ?? 'REGISTERED');
    })
    .sort((left, right) => {
      const leftPriority =
        state.overseasMarketScenarios?.find((entry) => entry.playerId === left.playerId)
          ?.postingPriority ?? 0;
      const rightPriority =
        state.overseasMarketScenarios?.find((entry) => entry.playerId === right.playerId)
          ?.postingPriority ?? 0;
      return rightPriority - leftPriority || right[ratingKey] - left[ratingKey];
    })[0]?.playerId;
}

function option(
  id: string,
  label: string,
  description: string,
  resolution: string,
  effects: WeeklyEventOption['effects'],
  followUp?: WeeklyEventOption['followUp'],
): WeeklyEventOption {
  return { id, label, description, resolution, effects, followUp };
}

function pick<T>(values: readonly T[], random: RandomSource): T {
  return values[random.nextInt(0, values.length)];
}
