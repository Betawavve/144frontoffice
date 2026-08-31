import type { KboSeasonRules, PostseasonRound } from '@fo144/domain';

export const RULES_PACKAGE = '@fo144/rules' as const;

const REQUIRED_POSTSEASON_ROUNDS: readonly PostseasonRound[] = [
  'WILD_CARD',
  'SEMI_PLAYOFF',
  'PLAYOFF',
  'KOREAN_SERIES',
];

export function validateKboSeasonRules(rules: KboSeasonRules): KboSeasonRules {
  if (rules.schemaVersion !== 1 || rules.season < 2026 || rules.league.gamesPerTeam <= 0) {
    throw new Error('Invalid KBO season rules header.');
  }
  if (
    rules.game.regulationInnings <= 0 ||
    rules.game.regularSeasonMaximumInnings < rules.game.regulationInnings ||
    rules.game.postseasonMaximumInnings < rules.game.regulationInnings
  ) {
    throw new Error('Invalid KBO game inning limits.');
  }
  if (
    rules.roster.organizationPlayerLimit !== 68 ||
    rules.roster.activeRosterLimit !== 29 ||
    rules.roster.gameEligibleLimit !== 28 ||
    rules.roster.standardForeignPlayersPerTeam !== 3 ||
    rules.roster.asianQuotaPlayersPerTeam !== 1
  ) {
    throw new Error('Invalid 2026 roster or foreign-player limits.');
  }
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(rules.market.tradeDeadlineDate) ||
    rules.market.maxExternalFaSignings <= 0
  ) {
    throw new Error('Invalid trade deadline date.');
  }
  const rounds = rules.postseason.rounds.map((round) => round.round);
  if (!REQUIRED_POSTSEASON_ROUNDS.every((round) => rounds.includes(round))) {
    throw new Error('KBO postseason rules must include all four rounds.');
  }
  for (const round of rules.postseason.rounds) {
    if (round.homePattern.length !== round.maximumGames) {
      throw new Error(`${round.round} home pattern must match maximum games.`);
    }
    if (round.winsToAdvance <= 0 || round.maximumGames <= 0) {
      throw new Error(`${round.round} series values must be positive.`);
    }
  }
  if (rules.simulation.injuryDurationDays.some((days) => days <= 0 || days % 7 !== 0)) {
    throw new Error('Injury durations must be positive whole weeks.');
  }
  return rules;
}

export function rulesForSeason(baseRules: KboSeasonRules, season: number): KboSeasonRules {
  validateKboSeasonRules(baseRules);
  if (!Number.isInteger(season) || season < baseRules.season) {
    throw new Error('Future rules season must not precede the base rules.');
  }
  if (season === baseRules.season) return baseRules;
  return {
    ...baseRules,
    rulesetId: `kbo-${season}-inherited-from-${baseRules.season}`,
    season,
    sourceStatus: 'DERIVED',
    calendar: {
      seasonStartDate: lastSaturdayOfMarch(season),
      sourceStatus: 'GAME_GENERATED',
    },
    market: {
      ...baseRules.market,
      tradeDeadlineDate: `${season}-${baseRules.market.tradeDeadlineDate.slice(5)}`,
      sourceStatus: 'DERIVED',
    },
    postseason: {
      ...baseRules.postseason,
      sourceStatus: 'DERIVED',
    },
  };
}

function lastSaturdayOfMarch(season: number): string {
  const date = new Date(Date.UTC(season, 2, 31));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 1) % 7));
  return date.toISOString().slice(0, 10);
}
