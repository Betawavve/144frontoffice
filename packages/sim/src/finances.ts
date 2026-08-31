import type { ClubFinanceState, GameGeneratedReport, GameState, TeamId } from '@fo144/domain';

const WEEKS_PER_SEASON = 30;

export function createClubFinances(state: GameState): ClubFinanceState[] {
  return state.teams.map((team, index) => ({
    teamId: team.id,
    season: state.season,
    cashBalanceMillionsKrw: 10_000 + index * 450,
    allowedDeficitMillionsKrw: 4_000 + index * 150,
    seasonRevenueMillionsKrw: 0,
    seasonExpensesMillionsKrw: 0,
    ticketRevenueMillionsKrw: 0,
    sponsorRevenueMillionsKrw: 0,
    postingRevenueMillionsKrw: 0,
    ownerSupportMillionsKrw: 0,
    payrollExpenseMillionsKrw: 0,
    operatingExpenseMillionsKrw: 0,
    sponsorAnnualValueMillionsKrw: 1_200,
    projectedSeasonProfitMillionsKrw: 0,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  }));
}

export function resetClubFinancesForSeason(state: GameState): ClubFinanceState[] {
  const existing = new Map(
    (state.clubFinances ?? createClubFinances(state)).map((entry) => [entry.teamId, entry]),
  );
  return state.teams.map((team) => {
    const previous = existing.get(team.id);
    return {
      teamId: team.id,
      season: state.season,
      cashBalanceMillionsKrw: previous?.cashBalanceMillionsKrw ?? 10_000,
      allowedDeficitMillionsKrw: previous?.allowedDeficitMillionsKrw ?? 4_000,
      seasonRevenueMillionsKrw: 0,
      seasonExpensesMillionsKrw: 0,
      ticketRevenueMillionsKrw: 0,
      sponsorRevenueMillionsKrw: 0,
      postingRevenueMillionsKrw: 0,
      ownerSupportMillionsKrw: 0,
      payrollExpenseMillionsKrw: 0,
      operatingExpenseMillionsKrw: 0,
      sponsorAnnualValueMillionsKrw: previous?.sponsorAnnualValueMillionsKrw ?? 1_200,
      projectedSeasonProfitMillionsKrw: 0,
      ownerGoal: previous?.ownerGoal,
      payrollBudgetMillionsKrw: previous?.payrollBudgetMillionsKrw,
      developmentBudgetMillionsKrw: previous?.developmentBudgetMillionsKrw,
      operationsBudgetMillionsKrw: previous?.operationsBudgetMillionsKrw,
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    };
  });
}

export function applyWeeklyFinances(state: GameState): {
  readonly state: GameState;
  readonly reports: GameGeneratedReport[];
} {
  const finances = (state.clubFinances ?? createClubFinances(state)).map((entry) => ({ ...entry }));
  for (const finance of finances) {
    const team = state.teams.find((entry) => entry.id === finance.teamId);
    if (!team) continue;
    const homeGames = state.lastWeekGames.filter(
      (game) => game.homeTeamId === finance.teamId,
    ).length;
    const ticketRevenue = Math.round(homeGames * (75 + team.fanTrust * 1.8));
    const sponsorRevenue = Math.round(finance.sponsorAnnualValueMillionsKrw / WEEKS_PER_SEASON);
    const ownerSupport = Math.round((10_000 + team.fanTrust * 35) / WEEKS_PER_SEASON);
    const activePayroll = (state.playerContracts ?? [])
      .filter(
        (contract) =>
          contract.teamId === finance.teamId &&
          contract.status === 'ACTIVE' &&
          contract.startSeason <= state.season &&
          contract.endSeason >= state.season,
      )
      .reduce((sum, contract) => sum + contract.annualSalaryMillionsKrw, 0);
    const payrollExpense = Math.round(activePayroll / WEEKS_PER_SEASON);
    const rosterCount =
      state.organizationAssignments?.filter(
        (assignment) =>
          assignment.teamId === finance.teamId &&
          !['OVERSEAS', 'MILITARY', 'FREE_AGENT'].includes(assignment.level),
      ).length ?? 0;
    const operatingExpense = 120 + rosterCount * 2;
    const revenue = ticketRevenue + sponsorRevenue + ownerSupport;
    const expense = payrollExpense + operatingExpense;
    finance.ticketRevenueMillionsKrw += ticketRevenue;
    finance.sponsorRevenueMillionsKrw += sponsorRevenue;
    finance.ownerSupportMillionsKrw += ownerSupport;
    finance.payrollExpenseMillionsKrw += payrollExpense;
    finance.operatingExpenseMillionsKrw += operatingExpense;
    finance.seasonRevenueMillionsKrw += revenue;
    finance.seasonExpensesMillionsKrw += expense;
    finance.cashBalanceMillionsKrw += revenue - expense;
    const elapsedWeeks = Math.max(1, state.week);
    finance.projectedSeasonProfitMillionsKrw = Math.round(
      ((finance.seasonRevenueMillionsKrw - finance.seasonExpensesMillionsKrw) / elapsedWeeks) *
        WEEKS_PER_SEASON,
    );
  }
  const selected = finances.find((entry) => entry.teamId === state.selectedTeamId);
  const weeklyNet = selected
    ? selected.seasonRevenueMillionsKrw - selected.seasonExpensesMillionsKrw
    : 0;
  return {
    state: { ...state, clubFinances: finances },
    reports: selected
      ? [
          {
            id: `finance-week:${state.season}:${state.week}:${state.selectedTeamId}`,
            category: 'ROSTER',
            severity:
              selected.cashBalanceMillionsKrw < -selected.allowedDeficitMillionsKrw
                ? 'ACTION'
                : 'INFO',
            title: '주간 재정 장부 반영',
            body: `시즌 누적 손익 ${formatSignedMillions(weeklyNet)} · 현금 ${formatMillions(selected.cashBalanceMillionsKrw)}. 관중·스폰서·모기업 지원과 선수단·운영비를 반영했습니다.`,
            gameGenerated: true,
          },
        ]
      : [],
  };
}

export function setSponsorAnnualValue(
  state: GameState,
  teamId: TeamId,
  annualValueMillionsKrw: number,
): GameState {
  const finances = state.clubFinances ?? createClubFinances(state);
  return {
    ...state,
    clubFinances: finances.map((finance) =>
      finance.teamId === teamId
        ? { ...finance, sponsorAnnualValueMillionsKrw: annualValueMillionsKrw }
        : finance,
    ),
  };
}

export function addPostingRevenue(
  state: GameState,
  teamId: TeamId,
  amountMillionsKrw: number,
): GameState {
  const finances = state.clubFinances ?? createClubFinances(state);
  return {
    ...state,
    clubFinances: finances.map((finance) =>
      finance.teamId === teamId
        ? {
            ...finance,
            cashBalanceMillionsKrw: finance.cashBalanceMillionsKrw + amountMillionsKrw,
            seasonRevenueMillionsKrw: finance.seasonRevenueMillionsKrw + amountMillionsKrw,
            postingRevenueMillionsKrw: finance.postingRevenueMillionsKrw + amountMillionsKrw,
          }
        : finance,
    ),
  };
}

function formatMillions(value: number): string {
  return `${(value / 100).toFixed(1)}억원`;
}

function formatSignedMillions(value: number): string {
  return `${value >= 0 ? '+' : ''}${formatMillions(value)}`;
}
