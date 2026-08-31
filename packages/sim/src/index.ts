import type {
  GameGeneratedReport,
  GameState,
  LeagueSnapshot,
  OrganizationLevel,
  PlayerId,
  SimulatedGame,
  TeamId,
  TeamState,
  WeeklyActionId,
} from '@fo144/domain';

const DEFAULT_NON_ZERO_SEED = 0x6d2b79f5;

export class SeededPrng {
  private stateValue: number;

  constructor(state: number) {
    this.stateValue = state >>> 0 || DEFAULT_NON_ZERO_SEED;
  }

  static fromSeed(seed: string): SeededPrng {
    return new SeededPrng(hashSeed(seed));
  }

  static restore(state: number): SeededPrng {
    return new SeededPrng(state);
  }

  get state(): number {
    return this.stateValue;
  }

  nextUint32(): number {
    let value = this.stateValue;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    this.stateValue = value >>> 0;
    return this.stateValue;
  }

  nextFloat(): number {
    return this.nextUint32() / 0x1_0000_0000;
  }

  nextInt(minInclusive: number, maxExclusive: number): number {
    if (!Number.isInteger(minInclusive) || !Number.isInteger(maxExclusive)) {
      throw new Error('PRNG integer bounds must be integers.');
    }
    if (maxExclusive <= minInclusive) {
      throw new Error('PRNG maximum must be greater than minimum.');
    }
    return minInclusive + Math.floor(this.nextFloat() * (maxExclusive - minInclusive));
  }

  fork(namespace: string): SeededPrng {
    if (namespace.trim().length === 0) {
      throw new Error('PRNG namespace must not be empty.');
    }
    return SeededPrng.fromSeed(`${this.stateValue}:${namespace}`);
  }
}

function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createNewGame(
  snapshot: LeagueSnapshot,
  selectedTeamId: TeamId,
  seed: string,
  saveId: string,
  gameVersion = '0.1.0',
  registeredPlayerIds: readonly PlayerId[] = [],
): GameState {
  if (!snapshot.teams.some((team) => team.id === selectedTeamId)) {
    throw new Error(`Unknown team: ${selectedTeamId}`);
  }

  const prng = SeededPrng.fromSeed(seed);
  const teams: TeamState[] = snapshot.teams.map((team) => ({
    ...team,
    fanTrust: 55,
    managerTrust: 55,
    developmentFocus: 50,
    medicalReadiness: 50,
  }));

  return {
    schemaVersion: 1,
    gameVersion,
    saveId,
    seed,
    rngState: prng.state,
    season: snapshot.season,
    currentDate: snapshot.snapshotDate,
    week: 1,
    selectedTeamId,
    teams,
    lastWeekGames: [],
    organizationAssignments: registeredPlayerIds.map((playerId) => ({
      playerId,
      level: 'REGISTERED',
      effectiveDate: snapshot.snapshotDate,
      sourceStatus: 'OFFICIAL',
      gameGenerated: false,
    })),
    reports: [
      {
        id: 'welcome',
        category: 'ROSTER',
        severity: 'INFO',
        title: '단장 취임 준비 완료',
        body: '공식 팀 순위 스냅샷을 불러왔습니다. 선수·계약 데이터는 검증된 데이터팩만 순차 연결됩니다.',
        gameGenerated: true,
      },
    ],
    updatedAt: `${snapshot.snapshotDate}T00:00:00.000Z`,
  };
}

export function ensureRegisteredPlayers(
  state: GameState,
  registeredPlayerIds: readonly PlayerId[],
): GameState {
  const assignments = state.organizationAssignments ?? [];
  const knownIds = new Set(assignments.map((assignment) => assignment.playerId));
  const additions = registeredPlayerIds
    .filter((playerId) => !knownIds.has(playerId))
    .map((playerId) => ({
      playerId,
      level: 'REGISTERED' as const,
      effectiveDate: state.currentDate,
      sourceStatus: 'OFFICIAL' as const,
      gameGenerated: false,
    }));
  if (state.organizationAssignments && additions.length === 0) return state;
  return { ...state, organizationAssignments: [...assignments, ...additions] };
}

export function assignPlayerToLevel(
  state: GameState,
  playerId: PlayerId,
  level: OrganizationLevel,
): GameState {
  const assignments = state.organizationAssignments ?? [];
  const current = assignments.find((assignment) => assignment.playerId === playerId);
  if (!current) throw new Error(`Player is not registered in this organization: ${playerId}`);
  if (current.level === level) return state;
  const rosterReport: GameGeneratedReport = {
    id: `week-${state.week}-assignment-${playerId}-${level}`,
    category: 'ROSTER',
    severity: 'INFO',
    title: '선수단 분류 변경 완료',
    body: `단장 권한으로 선수단 분류를 ${organizationLevelName(level)}(으)로 변경했습니다. 규정 엔진 연결 전에는 공식 1군 등록 공시가 아닌 게임 내 계획으로 처리됩니다.`,
    gameGenerated: true,
  };

  return {
    ...state,
    organizationAssignments: assignments.map((assignment) =>
      assignment.playerId === playerId
        ? {
            ...assignment,
            level,
            effectiveDate: state.currentDate,
            sourceStatus: 'GAME_GENERATED',
            gameGenerated: true,
            recallEligibleDate: undefined,
          }
        : assignment,
    ),
    reports: [rosterReport, ...state.reports].slice(0, 6),
  };
}

export function advanceWeek(state: GameState, action: WeeklyActionId): GameState {
  const nextState: GameState = {
    ...state,
    teams: state.teams.map((team) => ({ ...team })),
    lastWeekGames: [],
    reports: [],
    lastAction: action,
  };
  const prng = SeededPrng.restore(state.rngState);
  const selectedTeam = requireTeam(nextState, nextState.selectedTeamId);
  applyWeeklyAction(selectedTeam, action);

  const games: SimulatedGame[] = [];
  for (let day = 0; day < 6; day += 1) {
    const round = ((state.week - 1) * 6 + day) % (nextState.teams.length - 1);
    const pairs = roundRobinPairs(
      nextState.teams.map((team) => team.id),
      round,
    );
    for (const [firstId, secondId] of pairs) {
      const first = requireTeam(nextState, firstId);
      const second = requireTeam(nextState, secondId);
      if (first.games >= 144 || second.games >= 144) {
        continue;
      }
      const homeFirst = day % 2 === 0;
      games.push(
        simulateGame(
          homeFirst ? first : second,
          homeFirst ? second : first,
          addDays(state.currentDate, day + 1),
          prng,
        ),
      );
    }
  }

  nextState.rngState = prng.state;
  nextState.lastWeekGames = games;
  nextState.reports = buildReports(nextState, action);
  nextState.currentDate = addDays(state.currentDate, 7);
  nextState.week = state.week + 1;
  nextState.updatedAt = `${nextState.currentDate}T00:00:00.000Z`;
  return nextState;
}

function applyWeeklyAction(team: TeamState, action: WeeklyActionId): void {
  switch (action) {
    case 'SCOUT':
      team.fanTrust = clamp(team.fanTrust + 1, 0, 100);
      break;
    case 'DEVELOP':
      team.developmentFocus = clamp(team.developmentFocus + 4, 0, 100);
      break;
    case 'RECOVER':
      team.medicalReadiness = clamp(team.medicalReadiness + 4, 0, 100);
      break;
    case 'ALIGN':
      team.managerTrust = clamp(team.managerTrust + 4, 0, 100);
      break;
  }
}

function roundRobinPairs(teamIds: readonly TeamId[], round: number): [TeamId, TeamId][] {
  if (teamIds.length % 2 !== 0) {
    throw new Error('Round-robin scheduling requires an even team count.');
  }
  const fixed = teamIds[0];
  const rotating = teamIds.slice(1);
  const offset = round % rotating.length;
  const ordered = [fixed, ...rotating.slice(offset), ...rotating.slice(0, offset)];
  const pairs: [TeamId, TeamId][] = [];
  for (let index = 0; index < ordered.length / 2; index += 1) {
    pairs.push([ordered[index], ordered[ordered.length - 1 - index]]);
  }
  return pairs;
}

function simulateGame(
  home: TeamState,
  away: TeamState,
  date: string,
  prng: SeededPrng,
): SimulatedGame {
  const draw = prng.nextFloat() < 0.035;
  let homeRuns: number;
  let awayRuns: number;

  if (draw) {
    homeRuns = prng.nextInt(0, 7);
    awayRuns = homeRuns;
    home.draws += 1;
    away.draws += 1;
  } else {
    const homeStrength = winningPercentage(home);
    const awayStrength = winningPercentage(away);
    const homeWinChance = clamp(0.53 + (homeStrength - awayStrength) * 0.7, 0.25, 0.78);
    const homeWins = prng.nextFloat() < homeWinChance;
    const losingRuns = prng.nextInt(0, 7);
    const margin = prng.nextInt(1, 5);
    homeRuns = homeWins ? losingRuns + margin : losingRuns;
    awayRuns = homeWins ? losingRuns : losingRuns + margin;
    if (homeWins) {
      home.wins += 1;
      away.losses += 1;
    } else {
      away.wins += 1;
      home.losses += 1;
    }
  }

  home.games += 1;
  away.games += 1;
  return {
    date,
    homeTeamId: home.id,
    awayTeamId: away.id,
    homeRuns,
    awayRuns,
  };
}

function buildReports(state: GameState, action: WeeklyActionId): GameGeneratedReport[] {
  const selectedGames = state.lastWeekGames.filter(
    (game) => game.homeTeamId === state.selectedTeamId || game.awayTeamId === state.selectedTeamId,
  );
  let wins = 0;
  let losses = 0;
  let draws = 0;
  for (const game of selectedGames) {
    const selectedRuns = game.homeTeamId === state.selectedTeamId ? game.homeRuns : game.awayRuns;
    const opponentRuns = game.homeTeamId === state.selectedTeamId ? game.awayRuns : game.homeRuns;
    if (selectedRuns > opponentRuns) wins += 1;
    else if (selectedRuns < opponentRuns) losses += 1;
    else draws += 1;
  }

  const actionCopy: Record<WeeklyActionId, GameGeneratedReport> = {
    SCOUT: {
      id: `week-${state.week}-scout`,
      category: 'ROSTER',
      severity: 'INFO',
      title: '시장 점검 보고 도착',
      body: '스카우트팀이 외부 후보군을 정리했습니다. 실제 후보 평가는 선수 데이터팩 연결 후 표시됩니다.',
      gameGenerated: true,
    },
    DEVELOP: {
      id: `week-${state.week}-develop`,
      category: 'DEVELOPMENT',
      severity: 'WATCH',
      title: '퓨처스 육성 우선순위 상향',
      body: '육성 조직의 주간 집중도가 높아졌습니다. 검증된 퓨처스 명단 연결 전까지 인물 평가는 생성하지 않습니다.',
      gameGenerated: true,
    },
    RECOVER: {
      id: `week-${state.week}-recover`,
      category: 'MEDICAL',
      severity: 'INFO',
      title: '회복 중심 운영 완료',
      body: '의료·퍼포먼스 준비도가 개선됐습니다. 실제 선수 부상 상태는 공식 스냅샷 연결 후 반영됩니다.',
      gameGenerated: true,
    },
    ALIGN: {
      id: `week-${state.week}-align`,
      category: 'ROSTER',
      severity: 'INFO',
      title: '감독과 주간 방향 합의',
      body: '현장과 프런트의 신뢰가 개선됐습니다. 라인업과 경기 운용의 최종 권한은 감독에게 유지됩니다.',
      gameGenerated: true,
    },
  };

  return [
    {
      id: `week-${state.week}-result`,
      category: 'RESULT',
      severity: losses > wins ? 'ACTION' : 'INFO',
      title: `지난주 ${wins}승 ${draws}무 ${losses}패`,
      body:
        selectedGames.length === 0
          ? '정규시즌 일정을 모두 마쳐 이번 주 경기가 없었습니다.'
          : losses > wins
            ? '성적 반등을 위한 조직 점검이 필요합니다.'
            : '현재 흐름을 유지하면서 다음 주 위험 신호를 확인하세요.',
      gameGenerated: true,
    },
    actionCopy[action],
  ];
}

function winningPercentage(team: Pick<TeamState, 'wins' | 'losses'>): number {
  const decisions = team.wins + team.losses;
  return decisions === 0 ? 0.5 : team.wins / decisions;
}

function requireTeam(state: GameState, teamId: TeamId): TeamState {
  const team = state.teams.find((candidate) => candidate.id === teamId);
  if (!team) throw new Error(`Team not found: ${teamId}`);
  return team;
}

function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function organizationLevelName(level: OrganizationLevel): string {
  return {
    REGISTERED: '등록 풀',
    KBO_ACTIVE: '1군',
    KBO_INACTIVE: '1군 비활성',
    FUTURES: '퓨처스',
    DEVELOPMENT: '육성군',
    REHAB: '재활군',
    MILITARY: '군보류',
    OVERSEAS: '해외',
  }[level];
}
