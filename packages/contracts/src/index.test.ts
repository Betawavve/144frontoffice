import type {
  PlayerContractOffer,
  PlayerContractProfile,
  PlayerId,
  PlayerSimulationSeed,
  PlayerTrueRating,
  RandomSource,
  TeamId,
} from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import {
  askingAnnualSalaryMillionsKrw,
  createInitialPlayerContract,
  createPlayerContractProfile,
  domesticRenewalAskingAnnualSalaryMillionsKrw,
  evaluatePlayerContractOffer,
} from './index';

class SequenceRandom implements RandomSource {
  constructor(private state: number) {}

  nextFloat(): number {
    this.state = (Math.imul(this.state, 1_664_525) + 1_013_904_223) >>> 0;
    return this.state / 0x1_0000_0000;
  }

  nextInt(minInclusive: number, maxExclusive: number): number {
    return minInclusive + Math.floor(this.nextFloat() * (maxExclusive - minInclusive));
  }
}

const kia = 'kia' as TeamId;
const samsung = 'samsung' as TeamId;
const playerId = 'scenario-player' as PlayerId;
const rating: PlayerTrueRating = {
  playerId,
  teamId: kia,
  position: 'INFIELDER',
  overall: 67,
  potential: 72,
  hitter: {
    contact: 68,
    power: 65,
    discipline: 62,
    avoidStrikeout: 64,
    speed: 70,
    defense: 63,
  },
  sourceStatus: 'GAME_GENERATED',
  gameGenerated: true,
};

describe('player-specific contract preferences', () => {
  it('creates every non-FA player contract as a one-year deal', () => {
    const contract = createInitialPlayerContract(
      { playerId, teamId: kia, position: 'INFIELDER' },
      rating,
      2026,
      new SequenceRandom(2026),
    );

    expect(contract).toMatchObject({ startSeason: 2026, endSeason: 2026 });
  });

  it('keeps a 0.3억원 reserve-right salary demand in a realistic one-year range', () => {
    const asking = domesticRenewalAskingAnnualSalaryMillionsKrw({
      currentAnnualSalaryMillionsKrw: 30,
      rating,
      profile: profile({ affinity: 50, salarySensitivity: 90 }),
    });

    expect(asking).toBeGreaterThanOrEqual(30);
    expect(asking).toBeLessThanOrEqual(50);
  });

  it('applies game-only scenario overrides and builds affinity for every club', () => {
    const seed: PlayerSimulationSeed = {
      playerId,
      teamId: kia,
      position: 'INFIELDER',
      contractProfileOverride: {
        salarySensitivity: 25,
        teamAffinityOverrides: { kia: 100 },
        basisLabel: '사용자 지정 게임 시나리오',
      },
    };
    const profile = createPlayerContractProfile(seed, [kia, samsung], new SequenceRandom(2026));

    expect(profile.teamAffinities).toHaveLength(2);
    expect(profile.teamAffinities.find((entry) => entry.teamId === kia)?.score).toBe(100);
    expect(profile.salarySensitivity).toBe(25);
    expect(profile.scenarioOverrideApplied).toBe(true);
    expect(profile.sourceStatus).toBe('GAME_GENERATED');
  });

  it('makes strong affinity cheaper than low-affinity salary-sensitive negotiation', () => {
    const loyal = profile({ affinity: 100, salarySensitivity: 20 });
    const salaryDriven = profile({ affinity: 25, salarySensitivity: 95 });
    const loyalAsk = askingAnnualSalaryMillionsKrw({
      rating,
      profile: loyal,
      teamId: kia,
      years: 1,
    });
    const salaryDrivenAsk = askingAnnualSalaryMillionsKrw({
      rating,
      profile: salaryDriven,
      teamId: kia,
      years: 1,
    });

    expect(salaryDrivenAsk).toBeGreaterThan(loyalAsk * 1.45);
  });

  it('can reject an under-market offer and accept a materially improved offer deterministically', () => {
    const contractProfile = profile({ affinity: 25, salarySensitivity: 95 });
    const asking = askingAnnualSalaryMillionsKrw({
      rating,
      profile: contractProfile,
      teamId: kia,
      years: 1,
    });
    const low = evaluatePlayerContractOffer({
      offer: offer(Math.round(asking * 0.55)),
      rating,
      profile: contractProfile,
      random: new SequenceRandom(11),
      decidedDate: '2026-11-10',
    });
    const improved = evaluatePlayerContractOffer({
      offer: offer(Math.round(asking * 1.3)),
      rating,
      profile: contractProfile,
      random: new SequenceRandom(11),
      decidedDate: '2026-11-10',
    });

    expect(low.accepted).toBe(false);
    expect(improved.accepted).toBe(true);
    expect(low.reasons).toContain('구단 친밀도가 낮음');
  });
});

function profile(input: { affinity: number; salarySensitivity: number }): PlayerContractProfile {
  return {
    playerId,
    salarySensitivity: input.salarySensitivity,
    roleImportance: 50,
    securityPreference: 50,
    teamAffinities: [
      { teamId: kia, score: input.affinity },
      { teamId: samsung, score: 20 },
    ],
    scenarioOverrideApplied: true,
    basisLabel: '테스트 게임 성향',
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

function offer(annualSalaryMillionsKrw: number): PlayerContractOffer {
  return {
    id: `offer-${annualSalaryMillionsKrw}`,
    playerId,
    teamId: kia,
    type: 'RENEWAL',
    offeredSeason: 2026,
    years: 1,
    annualSalaryMillionsKrw,
    promisedRole: 'STAR',
    createdDate: '2026-11-10',
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}
