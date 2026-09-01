import type {
  GameState,
  ManagerGamePlan,
  PlayerId,
  PlayerSeasonStat,
  PlayerStatScope,
  PlayerTrueRating,
  SimulatedGame,
  TeamId,
} from '@fo144/domain';
import { SeededPrng } from './prng';

interface BattingGameLine {
  readonly playerId: PlayerId;
  readonly plateAppearances: number;
  readonly atBats: number;
  readonly hits: number;
  readonly homeRuns: number;
  readonly runsBattedIn: number;
  readonly walks: number;
  readonly strikeouts: number;
  readonly stolenBases: number;
}

interface TeamBattingResult {
  readonly lines: readonly BattingGameLine[];
  readonly walks: number;
  readonly strikeouts: number;
}

interface PitchingGameLine {
  readonly playerId: PlayerId;
  readonly gamesStarted: number;
  readonly wins: number;
  readonly losses: number;
  readonly saves: number;
  readonly inningsOuts: number;
  readonly hitsAllowed: number;
  readonly earnedRuns: number;
  readonly walksAllowed: number;
  readonly strikeoutsPitched: number;
}

export function recordPlayerStatsForGame(
  state: GameState,
  game: SimulatedGame,
  scope: PlayerStatScope,
): PlayerSeasonStat[] {
  if (!game.homePlan || !game.awayPlan) return [...(state.playerSeasonStats ?? [])];
  const ratingsById = new Map(
    (state.truePlayerRatings ?? []).map((rating) => [rating.playerId, rating]),
  );
  const random = SeededPrng.fromSeed(
    `${state.seed}:player-stats:${state.season}:${scope}:${game.date}:${game.homeTeamId}:${game.awayTeamId}`,
  );
  const homeBatting = buildBattingLines(
    game.homePlan,
    game.homeHits ?? 0,
    game.homeRuns,
    ratingsById,
    random.fork('home-batting'),
  );
  const awayBatting = buildBattingLines(
    game.awayPlan,
    game.awayHits ?? 0,
    game.awayRuns,
    ratingsById,
    random.fork('away-batting'),
  );
  const homePitching = buildPitchingLines({
    plan: game.homePlan,
    innings: game.innings?.length ?? 9,
    hitsAllowed: game.awayHits ?? 0,
    earnedRuns: Math.max(0, game.awayRuns - (game.homeErrors ?? 0)),
    walksAllowed: awayBatting.walks,
    strikeoutsPitched: awayBatting.strikeouts,
    won: game.homeRuns > game.awayRuns,
    lost: game.homeRuns < game.awayRuns,
    margin: Math.abs(game.homeRuns - game.awayRuns),
    ratingsById,
    random: random.fork('home-pitching'),
  });
  const awayPitching = buildPitchingLines({
    plan: game.awayPlan,
    innings: game.innings?.length ?? 9,
    hitsAllowed: game.homeHits ?? 0,
    earnedRuns: Math.max(0, game.homeRuns - (game.awayErrors ?? 0)),
    walksAllowed: homeBatting.walks,
    strikeoutsPitched: homeBatting.strikeouts,
    won: game.awayRuns > game.homeRuns,
    lost: game.awayRuns < game.homeRuns,
    margin: Math.abs(game.homeRuns - game.awayRuns),
    ratingsById,
    random: random.fork('away-pitching'),
  });

  const stats = (state.playerSeasonStats ?? []).map((stat) => ({ ...stat }));
  applyBattingLines(stats, state.season, scope, game.homeTeamId, homeBatting.lines);
  applyBattingLines(stats, state.season, scope, game.awayTeamId, awayBatting.lines);
  applyPitchingLines(stats, state.season, scope, game.homeTeamId, homePitching);
  applyPitchingLines(stats, state.season, scope, game.awayTeamId, awayPitching);
  return stats;
}

function buildBattingLines(
  plan: ManagerGamePlan,
  teamHits: number,
  teamRuns: number,
  ratingsById: ReadonlyMap<PlayerId, PlayerTrueRating>,
  random: SeededPrng,
): TeamBattingResult {
  const lineup = plan.lineupPlayerIds;
  const ratings = lineup.map((playerId) => ratingsById.get(playerId));
  const averageDiscipline = average(ratings.map((rating) => rating?.hitter?.discipline ?? 40));
  const averagePower = average(ratings.map((rating) => rating?.hitter?.power ?? 40));
  const averageAvoidStrikeout = average(
    ratings.map((rating) => rating?.hitter?.avoidStrikeout ?? 40),
  );
  const walkRate = clamp(0.075 + (averageDiscipline - 50) * 0.001, 0.05, 0.11);
  const estimatedOuts = 27;
  const estimatedWalks = Math.max(0, Math.round((estimatedOuts + teamHits) * walkRate));
  const plateAppearances = Math.max(27, estimatedOuts + teamHits + estimatedWalks);
  const paByPlayer = new Map<PlayerId, number>(lineup.map((playerId) => [playerId, 0]));
  const leadoffOffset = random.nextInt(0, lineup.length);
  for (let index = 0; index < plateAppearances; index += 1) {
    const playerId = lineup[(leadoffOffset + index) % lineup.length];
    paByPlayer.set(playerId, (paByPlayer.get(playerId) ?? 0) + 1);
  }

  const walkCapacity = lineup.map((playerId) => paByPlayer.get(playerId) ?? 0);
  const walks = allocateCount(
    Math.min(estimatedWalks, plateAppearances - teamHits),
    lineup,
    ratings.map((rating) => rating?.hitter?.discipline ?? 40),
    walkCapacity,
    random,
  );
  const atBats = lineup.map(
    (playerId) => (paByPlayer.get(playerId) ?? 0) - (walks.get(playerId) ?? 0),
  );
  const hits = allocateCount(
    Math.min(
      teamHits,
      atBats.reduce((sum, value) => sum + value, 0),
    ),
    lineup,
    ratings.map(
      (rating) => (rating?.hitter?.contact ?? 35) * 1.5 + (rating?.hitter?.power ?? 35) * 0.35,
    ),
    atBats,
    random,
  );
  const homeRunTarget = Math.min(
    teamHits,
    teamRuns,
    Math.max(0, Math.floor(teamHits * (0.09 + (averagePower - 50) * 0.0015) + random.nextFloat())),
  );
  const homeRuns = allocateCount(
    homeRunTarget,
    lineup,
    ratings.map((rating) => Math.max(1, rating?.hitter?.power ?? 30) ** 2),
    lineup.map((playerId) => hits.get(playerId) ?? 0),
    random,
  );
  const totalAtBats = atBats.reduce((sum, value) => sum + value, 0);
  const strikeoutTarget = Math.min(
    totalAtBats - teamHits,
    Math.max(
      0,
      Math.round(totalAtBats * clamp(0.19 - (averageAvoidStrikeout - 50) * 0.0015, 0.12, 0.28)),
    ),
  );
  const strikeouts = allocateCount(
    strikeoutTarget,
    lineup,
    ratings.map((rating) => Math.max(1, 100 - (rating?.hitter?.avoidStrikeout ?? 35))),
    lineup.map((playerId, index) => Math.max(0, atBats[index] - (hits.get(playerId) ?? 0))),
    random,
  );
  const rbiByPlayer = new Map<PlayerId, number>(lineup.map((playerId) => [playerId, 0]));
  let remainingRbi = teamRuns;
  for (const playerId of lineup) {
    const guaranteed = Math.min(homeRuns.get(playerId) ?? 0, remainingRbi);
    rbiByPlayer.set(playerId, guaranteed);
    remainingRbi -= guaranteed;
  }
  const extraRbi = allocateCount(
    remainingRbi,
    lineup,
    ratings.map((rating) => (rating?.hitter?.power ?? 35) * 1.25 + (rating?.hitter?.contact ?? 35)),
    undefined,
    random,
  );
  for (const playerId of lineup) {
    rbiByPlayer.set(playerId, (rbiByPlayer.get(playerId) ?? 0) + (extraRbi.get(playerId) ?? 0));
  }

  const lines = lineup.map((playerId, index) => {
    const timesOnBase = (hits.get(playerId) ?? 0) + (walks.get(playerId) ?? 0);
    const speed = ratings[index]?.hitter?.speed ?? 35;
    let stolenBases = 0;
    const stealChance = clamp((speed - 38) * 0.004, 0, 0.18);
    for (let opportunity = 0; opportunity < timesOnBase; opportunity += 1) {
      if (random.nextFloat() < stealChance) stolenBases += 1;
    }
    return {
      playerId,
      plateAppearances: paByPlayer.get(playerId) ?? 0,
      atBats: atBats[index],
      hits: hits.get(playerId) ?? 0,
      homeRuns: homeRuns.get(playerId) ?? 0,
      runsBattedIn: rbiByPlayer.get(playerId) ?? 0,
      walks: walks.get(playerId) ?? 0,
      strikeouts: strikeouts.get(playerId) ?? 0,
      stolenBases,
    };
  });
  return {
    lines,
    walks: lines.reduce((sum, line) => sum + line.walks, 0),
    strikeouts: lines.reduce((sum, line) => sum + line.strikeouts, 0),
  };
}

function buildPitchingLines(input: {
  readonly plan: ManagerGamePlan;
  readonly innings: number;
  readonly hitsAllowed: number;
  readonly earnedRuns: number;
  readonly walksAllowed: number;
  readonly strikeoutsPitched: number;
  readonly won: boolean;
  readonly lost: boolean;
  readonly margin: number;
  readonly ratingsById: ReadonlyMap<PlayerId, PlayerTrueRating>;
  readonly random: SeededPrng;
}): PitchingGameLine[] {
  const starter = input.ratingsById.get(input.plan.starterId);
  const stamina = starter?.pitcher?.stamina ?? 40;
  const starterInnings = Math.max(4, Math.min(7, Math.round((stamina - 22) / 6)));
  const outsByPlayer = new Map<PlayerId, number>();
  const pitcherForInning: PlayerId[] = [];
  for (let inning = 1; inning <= input.innings; inning += 1) {
    const bullpenIndex = Math.min(
      inning - starterInnings - 1,
      input.plan.bullpenPlayerIds.length - 1,
    );
    const playerId =
      inning <= starterInnings || input.plan.bullpenPlayerIds.length === 0
        ? input.plan.starterId
        : input.plan.bullpenPlayerIds[Math.max(0, bullpenIndex)];
    pitcherForInning.push(playerId);
    outsByPlayer.set(playerId, (outsByPlayer.get(playerId) ?? 0) + 3);
  }
  const pitcherIds = [...outsByPlayer.keys()];
  const outs = pitcherIds.map((playerId) => outsByPlayer.get(playerId) ?? 0);
  const hitsAllowed = allocateCount(input.hitsAllowed, pitcherIds, outs, undefined, input.random);
  const earnedRuns = allocateCount(
    input.earnedRuns,
    pitcherIds,
    pitcherIds.map((playerId, index) => {
      const movement = input.ratingsById.get(playerId)?.pitcher?.movement ?? 40;
      return outs[index] * Math.max(10, 90 - movement);
    }),
    undefined,
    input.random,
  );
  const walksAllowed = allocateCount(
    input.walksAllowed,
    pitcherIds,
    pitcherIds.map((playerId, index) => {
      const control = input.ratingsById.get(playerId)?.pitcher?.control ?? 40;
      return outs[index] * Math.max(10, 90 - control);
    }),
    undefined,
    input.random,
  );
  const strikeoutsPitched = allocateCount(
    input.strikeoutsPitched,
    pitcherIds,
    pitcherIds.map((playerId, index) => {
      const stuff = input.ratingsById.get(playerId)?.pitcher?.stuff ?? 40;
      return outs[index] * Math.max(10, stuff);
    }),
    outs,
    input.random,
  );
  const starterOuts = outsByPlayer.get(input.plan.starterId) ?? 0;
  const decisionPitcherId =
    starterOuts >= 15 ? input.plan.starterId : (pitcherForInning[1] ?? input.plan.starterId);
  const finalPitcherId = pitcherForInning.at(-1);
  const savePitcherId =
    input.won && input.margin > 0 && input.margin <= 3 && finalPitcherId !== decisionPitcherId
      ? finalPitcherId
      : undefined;
  return pitcherIds.map((playerId) => ({
    playerId,
    gamesStarted: playerId === input.plan.starterId ? 1 : 0,
    wins: input.won && playerId === decisionPitcherId ? 1 : 0,
    losses: input.lost && playerId === decisionPitcherId ? 1 : 0,
    saves: playerId === savePitcherId ? 1 : 0,
    inningsOuts: outsByPlayer.get(playerId) ?? 0,
    hitsAllowed: hitsAllowed.get(playerId) ?? 0,
    earnedRuns: earnedRuns.get(playerId) ?? 0,
    walksAllowed: walksAllowed.get(playerId) ?? 0,
    strikeoutsPitched: strikeoutsPitched.get(playerId) ?? 0,
  }));
}

function applyBattingLines(
  stats: PlayerSeasonStat[],
  season: number,
  scope: PlayerStatScope,
  teamId: TeamId,
  lines: readonly BattingGameLine[],
): void {
  for (const line of lines) {
    const stat = requireStat(stats, line.playerId, teamId, season, scope);
    stat.games += 1;
    stat.plateAppearances += line.plateAppearances;
    stat.atBats += line.atBats;
    stat.hits += line.hits;
    stat.homeRuns += line.homeRuns;
    stat.runsBattedIn += line.runsBattedIn;
    stat.walks += line.walks;
    stat.strikeouts += line.strikeouts;
    stat.stolenBases += line.stolenBases;
  }
}

function applyPitchingLines(
  stats: PlayerSeasonStat[],
  season: number,
  scope: PlayerStatScope,
  teamId: TeamId,
  lines: readonly PitchingGameLine[],
): void {
  for (const line of lines) {
    const stat = requireStat(stats, line.playerId, teamId, season, scope);
    stat.pitchingAppearances += 1;
    stat.gamesStarted += line.gamesStarted;
    stat.wins += line.wins;
    stat.losses += line.losses;
    stat.saves += line.saves;
    stat.inningsOuts += line.inningsOuts;
    stat.hitsAllowed += line.hitsAllowed;
    stat.earnedRuns += line.earnedRuns;
    stat.walksAllowed += line.walksAllowed;
    stat.strikeoutsPitched += line.strikeoutsPitched;
  }
}

function requireStat(
  stats: PlayerSeasonStat[],
  playerId: PlayerId,
  teamId: TeamId,
  season: number,
  scope: PlayerStatScope,
): PlayerSeasonStat {
  const existing = stats.find(
    (stat) => stat.playerId === playerId && stat.season === season && stat.scope === scope,
  );
  if (existing) {
    existing.teamId = teamId;
    return existing;
  }
  const created: PlayerSeasonStat = {
    playerId,
    teamId,
    season,
    scope,
    games: 0,
    plateAppearances: 0,
    atBats: 0,
    hits: 0,
    homeRuns: 0,
    runsBattedIn: 0,
    walks: 0,
    strikeouts: 0,
    stolenBases: 0,
    pitchingAppearances: 0,
    gamesStarted: 0,
    wins: 0,
    losses: 0,
    saves: 0,
    inningsOuts: 0,
    hitsAllowed: 0,
    earnedRuns: 0,
    walksAllowed: 0,
    strikeoutsPitched: 0,
    sourceStatus: 'GAME_GENERATED',
    gameGenerated: true,
  };
  stats.push(created);
  return created;
}

function allocateCount(
  total: number,
  playerIds: readonly PlayerId[],
  weights: readonly number[],
  capacities: readonly number[] | undefined,
  random: SeededPrng,
): Map<PlayerId, number> {
  const allocated = playerIds.map(() => 0);
  const target = capacities
    ? Math.min(
        total,
        capacities.reduce((sum, value) => sum + value, 0),
      )
    : total;
  for (let count = 0; count < target; count += 1) {
    const eligible = playerIds.flatMap((_, index) =>
      capacities === undefined || allocated[index] < capacities[index] ? [index] : [],
    );
    if (eligible.length === 0) break;
    const weightTotal = eligible.reduce((sum, index) => sum + Math.max(1, weights[index] ?? 1), 0);
    let roll = random.nextFloat() * weightTotal;
    let selectedIndex = eligible.at(-1) ?? 0;
    for (const index of eligible) {
      roll -= Math.max(1, weights[index] ?? 1);
      if (roll < 0) {
        selectedIndex = index;
        break;
      }
    }
    allocated[selectedIndex] += 1;
  }
  return new Map(playerIds.map((playerId, index) => [playerId, allocated[index]]));
}

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
