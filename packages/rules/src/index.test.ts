import type { KboSeasonRules } from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import rulesJson from '../../../data/rules/kbo-2026.json';
import { rulesForSeason, validateKboSeasonRules } from './index';

const rules = rulesJson as KboSeasonRules;

describe('versioned KBO season rules', () => {
  it('validates the official 2026 postseason sequence and home patterns', () => {
    expect(validateKboSeasonRules(rules)).toBe(rules);
    expect(rules.postseason.rounds.map((round) => round.round)).toEqual([
      'WILD_CARD',
      'SEMI_PLAYOFF',
      'PLAYOFF',
      'KOREAN_SERIES',
    ]);
    expect(rules.game).toMatchObject({
      regulationInnings: 9,
      regularSeasonMaximumInnings: 11,
      postseasonMaximumInnings: 15,
      simulationModelStatus: 'GAME_GENERATED',
    });
    expect(rules.roster).toMatchObject({
      organizationPlayerLimit: 68,
      activeRosterLimit: 29,
      gameEligibleLimit: 28,
      standardForeignPlayersPerTeam: 3,
      asianQuotaPlayersPerTeam: 1,
      sourceStatus: 'OFFICIAL',
    });
    expect(rules.market).toMatchObject({
      tradeDeadlineDate: '2026-07-31',
      maxExternalFaSignings: 3,
      sourceStatus: 'DERIVED',
    });
  });

  it('derives a clearly labeled future ruleset instead of ending after 2026', () => {
    const rules2027 = rulesForSeason(rules, 2027);
    expect(rules2027.rulesetId).toBe('kbo-2027-inherited-from-2026');
    expect(rules2027.calendar.seasonStartDate).toBe('2027-03-27');
    expect(rules2027.sourceStatus).toBe('DERIVED');
    expect(rules2027.postseason.sourceStatus).toBe('DERIVED');
    expect(rules2027.market.tradeDeadlineDate).toBe('2027-07-31');
  });
});
