import type {
  FuturesPlayerSeasonStat,
  FuturesTeamStanding,
  GameGeneratedReport,
  GameState,
  PlayerId,
  PlayerTrueRating,
  RandomSource,
  TeamId,
} from '@fo144/domain';

export function createFuturesStandings(state: GameState): FuturesTeamStanding[] {
  return state.teams.map((team) => ({
    teamId: team.id,
    season: state.season,
    games: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    runsFor: 0,
    runsAgainst: 0,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  }));
}

export function simulateFuturesWeek(
  state: GameState,
  random: RandomSource,
): { readonly state: GameState; readonly reports: GameGeneratedReport[] } {
  if (state.seasonPhase !== 'REGULAR_SEASON') return { state, reports: [] };
  const standings =
    state.futuresStandings?.map((entry) => ({ ...entry })) ?? createFuturesStandings(state);
  const standingByTeam = new Map(standings.map((entry) => [entry.teamId, entry]));
  const assignments = new Map(
    state.organizationAssignments?.map((assignment) => [assignment.playerId, assignment]) ?? [],
  );
  const health = new Map(state.playerHealth?.map((entry) => [entry.playerId, entry]) ?? []);
  const reserveRatings = (state.truePlayerRatings ?? []).filter((rating) => {
    const assignment = assignments.get(rating.playerId);
    const availability = health.get(rating.playerId)?.availability;
    return (
      (assignment?.level === 'FUTURES' || assignment?.level === 'DEVELOPMENT') &&
      (!availability || availability === 'AVAILABLE' || availability === 'DAY_TO_DAY')
    );
  });
  const resultsByTeam = new Map<TeamId, { wins: number; losses: number; draws: number }>();
  const teamIds = state.teams.map((team) => team.id);
  for (let gameDay = 0; gameDay < 3; gameDay += 1) {
    const pairs = roundRobinPairs(teamIds, ((state.week - 1) * 3 + gameDay) % (teamIds.length - 1));
    for (const [homeTeamId, awayTeamId] of pairs) {
      const homeStrength = futuresStrength(reserveRatings, homeTeamId);
      const awayStrength = futuresStrength(reserveRatings, awayTeamId);
      const homeRuns = clamp(
        Math.round(4.4 + (homeStrength - awayStrength) * 0.09 + random.nextInt(-3, 4)),
        0,
        15,
      );
      const awayRuns = clamp(
        Math.round(4.1 + (awayStrength - homeStrength) * 0.09 + random.nextInt(-3, 4)),
        0,
        15,
      );
      recordResult(standingByTeam, resultsByTeam, homeTeamId, awayTeamId, homeRuns, awayRuns);
    }
  }

  const statByPlayer = new Map(
    (state.futuresPlayerStats ?? []).map((stat) => [stat.playerId, { ...stat }]),
  );
  const developed = new Set<PlayerId>();
  for (const rating of reserveRatings) {
    const assignment = assignments.get(rating.playerId);
    const stat =
      statByPlayer.get(rating.playerId) ??
      createPlayerStat(rating.playerId, rating.teamId, state.season);
    stat.games += 3;
    if (rating.position === 'PITCHER') {
      stat.inningsOuts += random.nextInt(9, 25);
    } else {
      stat.plateAppearances += random.nextInt(8, 16);
    }
    stat.performancePoints += rating.overall - 50 + random.nextInt(-8, 9);
    const team = state.teams.find((entry) => entry.id === rating.teamId);
    const developmentRate =
      0.01 +
      (team?.developmentFocus ?? 50) / 2_500 +
      (assignment?.level === 'DEVELOPMENT' ? 0.02 : 0);
    if (rating.overall < rating.potential && random.nextFloat() < developmentRate) {
      stat.developmentGain += 1;
      developed.add(rating.playerId);
    }
    statByPlayer.set(rating.playerId, stat);
  }
  const nextRatings = state.truePlayerRatings?.map((rating) =>
    developed.has(rating.playerId) ? growRating(rating) : rating,
  );
  const selectedDevelopment = reserveRatings.filter(
    (rating) => rating.teamId === state.selectedTeamId && developed.has(rating.playerId),
  ).length;
  const selectedResults = resultsByTeam.get(state.selectedTeamId) ?? {
    wins: 0,
    losses: 0,
    draws: 0,
  };
  const reports: GameGeneratedReport[] = [
    {
      id: `futures-week:${state.season}:${state.week}:${state.selectedTeamId}`,
      category: 'DEVELOPMENT',
      severity: selectedDevelopment > 0 ? 'ACTION' : 'INFO',
      title: `퓨처스 주간 ${selectedResults.wins}승 ${selectedResults.losses}패 ${selectedResults.draws}무`,
      body:
        selectedDevelopment > 0
          ? `경량 퓨처스 경기와 훈련 결과 성장 신호 ${selectedDevelopment}건이 내부 능력치에 반영됐습니다.`
          : '2군·육성군 선수의 경기출장, 성과, 피로와 성장 관찰을 누적했습니다.',
      gameGenerated: true,
    },
  ];
  return {
    state: {
      ...state,
      futuresStandings: standings,
      futuresPlayerStats: [...statByPlayer.values()],
      truePlayerRatings: nextRatings,
      scoutingReports: state.scoutingReports?.map((report) =>
        developed.has(report.playerId) && report.organizationId === state.selectedTeamId
          ? {
              ...report,
              overallRange: {
                low: clamp(report.overallRange.low + 1, 20, 80),
                high: clamp(report.overallRange.high + 1, 20, 80),
              },
            }
          : report,
      ),
    },
    reports,
  };
}

function recordResult(
  standingByTeam: ReadonlyMap<TeamId, FuturesTeamStanding>,
  resultsByTeam: Map<TeamId, { wins: number; losses: number; draws: number }>,
  homeTeamId: TeamId,
  awayTeamId: TeamId,
  homeRuns: number,
  awayRuns: number,
): void {
  const home = standingByTeam.get(homeTeamId);
  const away = standingByTeam.get(awayTeamId);
  if (!home || !away) return;
  home.games += 1;
  away.games += 1;
  home.runsFor += homeRuns;
  home.runsAgainst += awayRuns;
  away.runsFor += awayRuns;
  away.runsAgainst += homeRuns;
  const homeWeek = resultsByTeam.get(homeTeamId) ?? { wins: 0, losses: 0, draws: 0 };
  const awayWeek = resultsByTeam.get(awayTeamId) ?? { wins: 0, losses: 0, draws: 0 };
  if (homeRuns === awayRuns) {
    home.draws += 1;
    away.draws += 1;
    homeWeek.draws += 1;
    awayWeek.draws += 1;
  } else if (homeRuns > awayRuns) {
    home.wins += 1;
    away.losses += 1;
    homeWeek.wins += 1;
    awayWeek.losses += 1;
  } else {
    away.wins += 1;
    home.losses += 1;
    awayWeek.wins += 1;
    homeWeek.losses += 1;
  }
  resultsByTeam.set(homeTeamId, homeWeek);
  resultsByTeam.set(awayTeamId, awayWeek);
}

function createPlayerStat(
  playerId: PlayerId,
  teamId: TeamId,
  season: number,
): FuturesPlayerSeasonStat {
  return {
    playerId,
    teamId,
    season,
    games: 0,
    plateAppearances: 0,
    inningsOuts: 0,
    performancePoints: 0,
    developmentGain: 0,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

function growRating(rating: PlayerTrueRating): PlayerTrueRating {
  return {
    ...rating,
    overall: clamp(rating.overall + 1, 20, rating.potential),
    hitter: rating.hitter
      ? {
          ...rating.hitter,
          contact: clamp(rating.hitter.contact + 1, 20, 80),
          discipline: clamp(rating.hitter.discipline + 1, 20, 80),
        }
      : undefined,
    pitcher: rating.pitcher
      ? {
          ...rating.pitcher,
          control: clamp(rating.pitcher.control + 1, 20, 80),
          stamina: clamp(rating.pitcher.stamina + 1, 20, 80),
        }
      : undefined,
  };
}

function futuresStrength(ratings: readonly PlayerTrueRating[], teamId: TeamId): number {
  const team = ratings.filter((rating) => rating.teamId === teamId);
  if (team.length === 0) return 42;
  return team.reduce((sum, rating) => sum + rating.overall, 0) / team.length;
}

function roundRobinPairs(teamIds: readonly TeamId[], round: number): [TeamId, TeamId][] {
  const fixed = teamIds[0];
  if (!fixed || teamIds.length % 2 !== 0) return [];
  const rotating = teamIds.slice(1);
  const offset = round % rotating.length;
  const ordered = [fixed, ...rotating.slice(offset), ...rotating.slice(0, offset)];
  const pairs: [TeamId, TeamId][] = [];
  for (let index = 0; index < ordered.length / 2; index += 1) {
    const home = ordered[index];
    const away = ordered[ordered.length - 1 - index];
    if (home && away) pairs.push([home, away]);
  }
  return pairs;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, Math.round(value)));
}
