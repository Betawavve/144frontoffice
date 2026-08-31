import type {
  ObservationLevel,
  PlayerScoutingReport,
  PlayerTrueRating,
  RandomSource,
  RatingRange,
  ScoutingConfidence,
  TeamId,
} from '@fo144/domain';

export const SCOUTING_PACKAGE = '@fo144/scouting' as const;

export interface ScoutingContext {
  readonly organizationId: TeamId;
  readonly observedAt: string;
  readonly observationLevel: ObservationLevel;
  readonly evaluatorAbility: number;
  readonly familiarity: number;
  readonly observationCount: number;
  readonly systematicBias?: number;
}

export function generateScoutingReport(
  rating: PlayerTrueRating,
  context: ScoutingContext,
  random: RandomSource,
): PlayerScoutingReport {
  const radius = uncertaintyRadius(context);
  const bias = clamp(context.systematicBias ?? 0, -6, 6);
  const attributes = rating.hitter
    ? rating.hitter
    : rating.pitcher
      ? rating.pitcher
      : ({} as Readonly<Record<string, number>>);
  const attributeRanges = Object.fromEntries(
    Object.entries(attributes).map(([name, value]) => [
      name,
      observedRange(value, radius, bias, random),
    ]),
  );
  return {
    playerId: rating.playerId,
    organizationId: context.organizationId,
    observedAt: context.observedAt,
    observationLevel: context.observationLevel,
    confidence: confidenceForRadius(radius),
    overallRange: observedRange(rating.overall, radius, bias, random),
    potentialRange: observedRange(rating.potential, Math.max(5, radius + 2), bias, random),
    attributeRanges,
    notes: [
      '실제 공개 기록을 뜻하지 않는 세이브 전용 스카우팅 추정치입니다.',
      '관찰량과 평가 역량이 늘면 범위가 좁아지지만 내부 정답은 표시되지 않습니다.',
    ],
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
}

export function ratingRangeMidpoint(range: RatingRange): number {
  return Math.round((range.low + range.high) / 2);
}

function uncertaintyRadius(context: ScoutingContext): number {
  const raw =
    24 -
    clamp(context.evaluatorAbility, 20, 80) * 0.12 -
    clamp(context.familiarity, 0, 100) * 0.05 -
    Math.sqrt(Math.max(0, context.observationCount)) * 1.5;
  return Math.round(clamp(raw, 3, 18));
}

function observedRange(
  trueValue: number,
  radius: number,
  bias: number,
  random: RandomSource,
): RatingRange {
  const noise = Math.round((random.nextFloat() * 2 - 1) * Math.max(1, radius * 0.35));
  const center = clamp(Math.round(trueValue + bias + noise), 20, 80);
  return {
    low: clamp(center - radius, 20, 80),
    high: clamp(center + radius, 20, 80),
  };
}

function confidenceForRadius(radius: number): ScoutingConfidence {
  if (radius <= 4) return 'VERY_HIGH';
  if (radius <= 7) return 'HIGH';
  if (radius <= 11) return 'MEDIUM';
  return 'LOW';
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
