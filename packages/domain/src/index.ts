export const GAME_TITLE = 'FRONT OFFICE 144' as const;

export type SourceStatus =
  | 'OFFICIAL'
  | 'PUBLIC_REPORT'
  | 'DERIVED'
  | 'MANUAL_EDITORIAL'
  | 'ESTIMATED'
  | 'GAME_GENERATED'
  | 'UNKNOWN';

export type TeamId = string & { readonly __brand: 'TeamId' };
export type PlayerId = string & { readonly __brand: 'PlayerId' };
export type PersonId = string & { readonly __brand: 'PersonId' };

export type PersonKind = 'PLAYER' | 'STAFF';
export type PlayerPosition = 'PITCHER' | 'CATCHER' | 'INFIELDER' | 'OUTFIELDER';
export type StaffRole = 'MANAGER' | 'COACH';
export type PersonRole = PlayerPosition | StaffRole;
export type IdentityResolutionStatus = 'SOURCE_POSITIONAL_PROVISIONAL' | 'OFFICIAL_ID_RESOLVED';
export type RegistrationTag =
  | 'ROOKIE'
  | 'FOREIGN_PLAYER'
  | 'ASIAN_QUOTA'
  | 'PLAYING_COACH'
  | 'FUTURES_MANAGER'
  | 'OTHER';

export interface SourceReference {
  readonly status: SourceStatus;
  readonly pageUrl: string;
  readonly attachmentUrl?: string;
  readonly publishedDate: string;
  readonly accessedDate: string;
}

export interface PersonSourceLocator {
  readonly sheet: string;
  readonly row: number;
  readonly column: number;
}

export interface RegisteredPerson {
  readonly id: PersonId;
  readonly teamId: TeamId;
  readonly kind: PersonKind;
  readonly displayName: string;
  readonly role: PersonRole;
  readonly rawNote?: string;
  readonly tags: readonly RegistrationTag[];
  readonly sourceStatus: SourceStatus;
  readonly identityResolution: IdentityResolutionStatus;
  readonly sourceLocator: PersonSourceLocator;
}

export interface DeclaredRegistrationCounts {
  readonly total: number;
  readonly managers: number;
  readonly coaches: number;
  readonly players: number;
}

export interface TeamPeopleSnapshot {
  readonly teamId: TeamId;
  readonly officialName: string;
  readonly declaredCounts: DeclaredRegistrationCounts;
  readonly people: readonly RegisteredPerson[];
}

export interface PeopleSnapshot {
  readonly snapshotId: string;
  readonly snapshotDate: string;
  readonly season: number;
  readonly source: SourceReference;
  readonly rightsReviewRequiredForPublicRedistribution: true;
  readonly rawWorkbookBundled: false;
  readonly teams: readonly TeamPeopleSnapshot[];
}

export type PersonBlurbSource = 'MANUAL' | 'TEMPLATE' | 'USER_OVERRIDE';
export type PersonBlurbCategory =
  | 'STAR'
  | 'REGULAR'
  | 'VETERAN'
  | 'PROSPECT'
  | 'MANAGER'
  | 'COACH'
  | 'SCOUT';

export interface PersonBlurb {
  readonly personId: PersonId;
  readonly locale: 'ko-KR';
  readonly baseTagline: string;
  readonly source: PersonBlurbSource;
  readonly category: PersonBlurbCategory;
  readonly verifiedAt?: string;
}

export interface PeopleBlurbsSnapshot {
  readonly snapshotId: string;
  readonly locale: 'ko-KR';
  readonly entries: readonly PersonBlurb[];
}

export type OrganizationLevel =
  | 'REGISTERED'
  | 'KBO_ACTIVE'
  | 'KBO_INACTIVE'
  | 'FUTURES'
  | 'DEVELOPMENT'
  | 'REHAB'
  | 'MILITARY'
  | 'OVERSEAS'
  | 'FREE_AGENT';

export interface OrganizationAssignment {
  readonly playerId: PlayerId;
  readonly teamId?: TeamId;
  readonly level: OrganizationLevel;
  readonly effectiveDate: string;
  readonly sourceStatus: SourceStatus;
  readonly gameGenerated: boolean;
  readonly recallEligibleDate?: string;
}

export interface PlayerSimulationSeed {
  readonly playerId: PlayerId;
  readonly teamId: TeamId;
  readonly salaryReferenceTeamId?: TeamId;
  readonly position: PlayerPosition;
  readonly displayName?: string;
  readonly rookie?: boolean;
  readonly foreignCategory?: ForeignPlayerCategory;
  readonly contractProfileOverride?: PlayerContractProfileOverride;
}

export interface KboTeamSalaryReference {
  readonly teamId: TeamId;
  readonly domesticPlayerCount: number;
  readonly totalSalaryMillionsKrw: number;
  readonly averageSalaryMillionsKrw: number;
  readonly topRosterTotalSalaryMillionsKrw: number;
  readonly topRosterAverageSalaryMillionsKrw: number;
}

export interface KboDisclosedPlayerSalary {
  readonly teamId: TeamId;
  readonly displayName: string;
  readonly annualSalaryMillionsKrw: number;
}

export interface KboSalaryReferenceSnapshot {
  readonly season: number;
  readonly source: SourceReference;
  readonly minimumAnnualSalaryMillionsKrw: number;
  readonly teams: readonly KboTeamSalaryReference[];
  readonly disclosedPlayers: readonly KboDisclosedPlayerSalary[];
}

export interface KboFreeAgentReferencePlayer {
  readonly playerId: PlayerId;
  readonly displayName: string;
  readonly position: PlayerPosition;
  readonly originalTeamId: TeamId;
  readonly approvalStatus: 'APPROVED';
  readonly sourceStatus: 'OFFICIAL';
}

export interface KboFreeAgentReferenceSnapshot {
  readonly season: number;
  readonly source: SourceReference;
  readonly externalSigningLimit: number;
  readonly players: readonly KboFreeAgentReferencePlayer[];
}

export interface FreeAgentEligibility {
  readonly season: number;
  readonly playerId: PlayerId;
  readonly originalTeamId: TeamId;
  readonly displayName?: string;
  readonly position?: PlayerPosition;
  readonly sourceStatus: 'OFFICIAL' | 'GAME_GENERATED';
  readonly sourceLabel: string;
  readonly gameGenerated: boolean;
}

export interface PlayerOverseasMarketScenario {
  readonly playerId: PlayerId;
  readonly postingPriority: number;
  readonly guaranteedMlbOffer: boolean;
  readonly basisLabel: string;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface PlayerMarketScenarioSnapshot {
  readonly scenarios: readonly PlayerOverseasMarketScenario[];
}

export type ForeignPlayerCategory = 'STANDARD_FOREIGN' | 'ASIAN_QUOTA';
export type ContractRole = 'ACE' | 'STAR' | 'REGULAR' | 'ROTATION' | 'DEPTH';
export type ContractOfferType =
  | 'RENEWAL'
  | 'LONG_TERM'
  | 'FA'
  | 'FOREIGN_RENEWAL'
  | 'FOREIGN_NEW'
  | 'TEMP_FOREIGN';

export interface PlayerContractProfileOverride {
  readonly salarySensitivity?: number;
  readonly roleImportance?: number;
  readonly securityPreference?: number;
  readonly teamAffinityOverrides?: Readonly<Record<string, number>>;
  readonly basisLabel?: string;
}

export interface PlayerClubAffinity {
  readonly teamId: TeamId;
  readonly score: number;
}

export interface PlayerContractProfile {
  readonly playerId: PlayerId;
  readonly salarySensitivity: number;
  readonly roleImportance: number;
  readonly securityPreference: number;
  readonly teamAffinities: readonly PlayerClubAffinity[];
  readonly scenarioOverrideApplied: boolean;
  readonly basisLabel: string;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface PlayerContract {
  readonly id: string;
  readonly playerId: PlayerId;
  readonly teamId: TeamId;
  readonly kind: 'DOMESTIC' | ForeignPlayerCategory;
  readonly startSeason: number;
  readonly endSeason: number;
  readonly annualSalaryMillionsKrw: number;
  readonly salarySourceStatus?: SourceStatus;
  readonly salarySourceLabel?: string;
  readonly signedAsFreeAgent?: boolean;
  readonly promisedRole: ContractRole;
  readonly temporaryReplacementForPlayerId?: PlayerId;
  readonly temporaryEndDate?: string;
  readonly status: 'ACTIVE' | 'EXPIRED' | 'RELEASED';
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface PlayerContractOffer {
  readonly id: string;
  readonly playerId: PlayerId;
  readonly teamId: TeamId;
  readonly type: ContractOfferType;
  readonly offeredSeason: number;
  readonly years: number;
  readonly annualSalaryMillionsKrw: number;
  readonly promisedRole: ContractRole;
  readonly createdDate: string;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface PlayerContractDecision {
  readonly offerId: string;
  readonly playerId: PlayerId;
  readonly accepted: boolean;
  readonly decisionScore: number;
  readonly requiredScore: number;
  readonly marketAnnualSalaryMillionsKrw: number;
  readonly askingAnnualSalaryMillionsKrw: number;
  readonly reasons: readonly string[];
  readonly decidedDate: string;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export type ForeignNegotiationStatus =
  | 'ELIGIBLE'
  | 'NEGOTIATING'
  | 'REJECTED'
  | 'RE_SIGNED'
  | 'WALKED_AWAY'
  | 'RELEASED';

export interface ForeignPlayerNegotiation {
  readonly playerId: PlayerId;
  readonly teamId: TeamId;
  readonly category: ForeignPlayerCategory;
  status: ForeignNegotiationStatus;
  attempts: number;
  askingAnnualSalaryMillionsKrw: number;
  lastOfferId?: string;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface GeneratedPlayerIdentity {
  readonly playerId: PlayerId;
  readonly displayName: string;
  readonly teamId: TeamId;
  readonly position: PlayerPosition;
  readonly foreignCategory?: ForeignPlayerCategory;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface ForeignScoutCandidate {
  readonly id: string;
  readonly playerId: PlayerId;
  readonly displayName: string;
  readonly targetTeamId: TeamId;
  readonly position: PlayerPosition;
  readonly category: ForeignPlayerCategory;
  readonly hiddenRating: PlayerTrueRating;
  readonly scoutingReport: PlayerScoutingReport;
  readonly contractProfile: PlayerContractProfile;
  readonly askingAnnualSalaryMillionsKrw: number;
  readonly replacementForPlayerId?: PlayerId;
  readonly temporaryWeeks?: number;
  status: 'SCOUTED' | 'NEGOTIATING' | 'REJECTED' | 'SIGNED' | 'UNAVAILABLE';
  attempts: number;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface RandomSource {
  nextFloat(): number;
  nextInt(minInclusive: number, maxExclusive: number): number;
}

export interface HitterTrueRatings {
  readonly contact: number;
  readonly power: number;
  readonly discipline: number;
  readonly avoidStrikeout: number;
  readonly speed: number;
  readonly defense: number;
}

export interface PitcherTrueRatings {
  readonly stuff: number;
  readonly control: number;
  readonly movement: number;
  readonly stamina: number;
}

export interface PlayerTrueRating {
  readonly playerId: PlayerId;
  readonly teamId: TeamId;
  readonly position: PlayerPosition;
  readonly overall: number;
  readonly potential: number;
  readonly hitter?: HitterTrueRatings;
  readonly pitcher?: PitcherTrueRatings;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface RatingRange {
  readonly low: number;
  readonly high: number;
}

export type ScoutingConfidence = 'LOW' | 'MEDIUM' | 'HIGH' | 'VERY_HIGH';
export type ObservationLevel =
  | 'NONE'
  | 'DESK_RESEARCH'
  | 'VIDEO'
  | 'LIVE_SHORT'
  | 'LIVE_EXTENSIVE'
  | 'MEDICAL_COMPLETE';

export interface PlayerScoutingReport {
  readonly playerId: PlayerId;
  readonly organizationId: TeamId;
  readonly observedAt: string;
  readonly observationLevel: ObservationLevel;
  readonly confidence: ScoutingConfidence;
  readonly overallRange: RatingRange;
  readonly potentialRange: RatingRange;
  readonly attributeRanges: Readonly<Record<string, RatingRange>>;
  readonly notes: readonly string[];
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export type PlayerAvailability = 'AVAILABLE' | 'DAY_TO_DAY' | 'INJURED' | 'REHAB';
export type InjurySeverity = 'MINOR' | 'MODERATE' | 'MAJOR';

export interface GameGeneratedInjury {
  readonly id: string;
  readonly label: string;
  readonly severity: InjurySeverity;
  readonly occurredDate: string;
  readonly expectedReturnDate: string;
  daysRemaining: number;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface PlayerHealthState {
  readonly playerId: PlayerId;
  readonly teamId: TeamId;
  readonly position: PlayerPosition;
  fatigue: number;
  availability: PlayerAvailability;
  injury?: GameGeneratedInjury;
  rehabWeeks: number;
  updatedDate: string;
}

export type SeasonPhase = 'REGULAR_SEASON' | 'POSTSEASON' | 'OFFSEASON';
export type PostseasonRound = 'WILD_CARD' | 'SEMI_PLAYOFF' | 'PLAYOFF' | 'KOREAN_SERIES';
export type HomeSide = 'HIGHER' | 'LOWER';

export interface PostseasonRoundRule {
  readonly round: PostseasonRound;
  readonly higherSeed: number;
  readonly winsToAdvance: number;
  readonly maximumGames: number;
  readonly homePattern: readonly HomeSide[];
  readonly higherSeedAdvancesOnWinOrDraw?: true;
}

export interface KboSeasonRules {
  readonly schemaVersion: 1;
  readonly rulesetId: string;
  readonly season: number;
  readonly sourceUrl: string;
  readonly sourceStatus: SourceStatus;
  readonly calendar: {
    readonly seasonStartDate: string;
    readonly sourceStatus: SourceStatus;
  };
  readonly league: {
    readonly gamesPerTeam: number;
  };
  readonly roster: {
    readonly sourceUrl: string;
    readonly sourceStatus: SourceStatus;
    readonly organizationPlayerLimit: number;
    readonly activeRosterLimit: number;
    readonly gameEligibleLimit: number;
    readonly standardForeignPlayersPerTeam: number;
    readonly asianQuotaPlayersPerTeam: number;
  };
  readonly market: {
    readonly sourceUrl: string;
    readonly sourceStatus: SourceStatus;
    readonly tradeDeadlineDate: string;
    readonly maxExternalFaSignings: number;
  };
  readonly game: {
    readonly sourceStatus: SourceStatus;
    readonly regulationInnings: number;
    readonly regularSeasonMaximumInnings: number;
    readonly postseasonMaximumInnings: number;
    readonly simulationModelStatus: 'GAME_GENERATED';
  };
  readonly simulation: {
    readonly sourceStatus: 'GAME_GENERATED';
    readonly weeklyInjuryRiskByLevel: Readonly<Record<OrganizationLevel, number>>;
    readonly weeklyFatigueByLevel: Readonly<Record<OrganizationLevel, number>>;
    readonly recoveryActionFatigueReduction: number;
    readonly injuryDurationDays: readonly number[];
  };
  readonly postseason: {
    readonly sourceUrl: string;
    readonly sourceStatus: SourceStatus;
    readonly rounds: readonly PostseasonRoundRule[];
  };
  readonly career: {
    readonly sourceStatus: 'GAME_GENERATED';
    readonly startingContractYears: number;
    readonly dismissalConfidenceThreshold: number;
    readonly externalOfferCount: number;
  };
}

export interface PostseasonGame extends SimulatedGame {
  readonly round: PostseasonRound;
  readonly gameNumber: number;
  readonly gameGenerated: true;
}

export interface PostseasonSeries {
  readonly round: PostseasonRound;
  readonly higherSeedTeamId: TeamId;
  readonly lowerSeedTeamId: TeamId;
  readonly winsToAdvance: number;
  readonly maximumGames: number;
  readonly homePattern: readonly HomeSide[];
  readonly higherSeedAdvancesOnWinOrDraw: boolean;
  higherSeedWins: number;
  lowerSeedWins: number;
  draws: number;
  games: PostseasonGame[];
  winnerTeamId?: TeamId;
}

export interface PostseasonState {
  readonly rulesetId: string;
  readonly sourceUrl: string;
  readonly sourceStatus: SourceStatus;
  readonly seeds: readonly TeamId[];
  currentSeries?: PostseasonSeries;
  completedSeries: PostseasonSeries[];
  championTeamId?: TeamId;
}

export interface GmContract {
  readonly id: string;
  readonly teamId: TeamId;
  readonly startSeason: number;
  readonly endSeason: number;
  readonly annualSalaryMillionsKrw: number;
  readonly expectation: 'REBUILD' | 'CONTEND' | 'CHAMPIONSHIP';
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface GmJobOffer extends GmContract {
  readonly offeredAfterSeason: number;
  readonly expiresBeforeSeason: number;
}

export interface GmSeasonRecord {
  readonly season: number;
  readonly teamId: TeamId;
  readonly regularSeasonRank: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly postseasonFinish:
    | 'MISSED'
    | 'WILD_CARD'
    | 'SEMI_PLAYOFF'
    | 'PLAYOFF'
    | 'RUNNER_UP'
    | 'CHAMPION';
  readonly ownerEvaluation: number;
}

export interface GmCareerState {
  employmentStatus: 'EMPLOYED' | 'FREE_AGENT';
  reputation: number;
  ownerConfidence: number;
  currentContract?: GmContract;
  jobOffers: GmJobOffer[];
  history: GmSeasonRecord[];
}

export interface BuildIdentity {
  readonly title: typeof GAME_TITLE;
  readonly spec: 'Codex Spec V2';
  readonly version: string;
}

export function createBuildIdentity(version: string): BuildIdentity {
  const normalizedVersion = version.trim();
  if (normalizedVersion.length === 0) {
    throw new Error('Build version must not be empty.');
  }

  return {
    title: GAME_TITLE,
    spec: 'Codex Spec V2',
    version: normalizedVersion,
  };
}

export interface TeamSnapshot {
  readonly id: TeamId;
  readonly name: string;
  readonly shortName: string;
  readonly games: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly sourceStatus: SourceStatus;
}

export interface LeagueSnapshot {
  readonly snapshotDate: string;
  readonly season: number;
  readonly gamesPerTeam: number;
  readonly sourceUrl: string;
  readonly sourceStatus: SourceStatus;
  readonly teams: readonly TeamSnapshot[];
}

export interface TeamState extends Omit<TeamSnapshot, 'games' | 'wins' | 'losses' | 'draws'> {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  fanTrust: number;
  managerTrust: number;
  developmentFocus: number;
  medicalReadiness: number;
}

export type WeeklyActionId = 'SCOUT' | 'DEVELOP' | 'RECOVER' | 'ALIGN';

export interface WeeklyAction {
  readonly id: WeeklyActionId;
  readonly title: string;
  readonly description: string;
}

export interface SimulatedGame {
  readonly date: string;
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  readonly homeRuns: number;
  readonly awayRuns: number;
  readonly homeHits?: number;
  readonly awayHits?: number;
  readonly homeErrors?: number;
  readonly awayErrors?: number;
  readonly innings?: readonly InningScore[];
  readonly homePlan?: ManagerGamePlan;
  readonly awayPlan?: ManagerGamePlan;
  readonly simulationModel?: 'PLAYER_RATINGS_V1';
}

export type PlayerStatScope = 'REGULAR_SEASON' | 'POSTSEASON';

export interface PlayerSeasonStat {
  readonly playerId: PlayerId;
  teamId: TeamId;
  readonly season: number;
  readonly scope: PlayerStatScope;
  games: number;
  plateAppearances: number;
  atBats: number;
  hits: number;
  homeRuns: number;
  runsBattedIn: number;
  walks: number;
  strikeouts: number;
  stolenBases: number;
  pitchingAppearances: number;
  gamesStarted: number;
  wins: number;
  losses: number;
  saves: number;
  inningsOuts: number;
  hitsAllowed: number;
  earnedRuns: number;
  walksAllowed: number;
  strikeoutsPitched: number;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface InningScore {
  readonly inning: number;
  readonly homeRuns: number;
  readonly awayRuns: number;
}

export interface ManagerGamePlan {
  readonly teamId: TeamId;
  readonly starterId: PlayerId;
  readonly lineupPlayerIds: readonly PlayerId[];
  readonly benchPlayerIds: readonly PlayerId[];
  readonly bullpenPlayerIds: readonly PlayerId[];
  readonly strategy: 'BALANCED';
  readonly directiveIds?: readonly string[];
  readonly gmOverrideApplied?: boolean;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export type ManagerDirectiveType = 'CALL_UP' | 'BATTING_ORDER' | 'PLAYER_USAGE';
export type ManagerDirectiveStatus = 'ACCEPTED' | 'REJECTED' | 'FORCED';
export type PlayerUsageIntent = 'START' | 'REST';

export interface ManagerDirective {
  readonly id: string;
  readonly teamId: TeamId;
  readonly season: number;
  readonly week: number;
  readonly type: ManagerDirectiveType;
  readonly playerId: PlayerId;
  readonly requestedLineupSlot?: number;
  readonly requestedUsage?: PlayerUsageIntent;
  status: ManagerDirectiveStatus;
  readonly decisionScore: number;
  readonly managerResponse: string;
  forced: boolean;
  relationshipDelta: number;
  readonly createdDate: string;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface ManagerRelationshipState {
  readonly teamId: TeamId;
  conflictLevel: number;
  acceptedDirectiveCount: number;
  rejectedDirectiveCount: number;
  forcedDirectiveCount: number;
  lastIncidentWeek?: number;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export type WeeklyEventFamily =
  | 'FOREIGN_PERFORMANCE'
  | 'FOREIGN_INJURY'
  | 'TRADE_MARKET'
  | 'AMATEUR_SCOUTING'
  | 'POSTING_REQUEST'
  | 'EXTENSION_WINDOW'
  | 'STAFF_DECISION'
  | 'FUTURES_BREAKOUT'
  | 'OWNER_REQUEST';

export type WeeklyEventFollowUp =
  | 'FOREIGN_REPLACEMENT_SCOUT'
  | 'TEMP_FOREIGN_SCOUT'
  | 'TRADE_TALKS'
  | 'AMATEUR_LIVE_SCOUT'
  | 'POSTING_MEETING'
  | 'SALARY_REVIEW'
  | 'COACH_REVIEW'
  | 'CALL_UP_MEETING';

export interface WeeklyEventEffects {
  readonly fanTrust?: number;
  readonly managerTrust?: number;
  readonly developmentFocus?: number;
  readonly medicalReadiness?: number;
  readonly ownerConfidence?: number;
}

export interface WeeklyEventOption {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly resolution: string;
  readonly effects: WeeklyEventEffects;
  readonly followUp?: WeeklyEventFollowUp;
}

export interface WeeklyOfficeEvent {
  readonly id: string;
  readonly templateId: string;
  readonly family: WeeklyEventFamily;
  readonly season: number;
  readonly week: number;
  readonly teamId: TeamId;
  readonly title: string;
  readonly body: string;
  readonly urgency: 'NORMAL' | 'IMPORTANT' | 'STOP';
  readonly targetPlayerId?: PlayerId;
  readonly relatedTeamId?: TeamId;
  readonly options: readonly WeeklyEventOption[];
  status: 'OPEN' | 'RESOLVED';
  selectedOptionId?: string;
  resolution?: string;
  resolvedDate?: string;
  readonly createdDate: string;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export type TradeProposalStatus = 'OPEN' | 'ACCEPTED' | 'REJECTED';
export type TradeValueGrade = 'A' | 'B' | 'C' | 'D';

export interface TradeProposal {
  readonly id: string;
  readonly season: number;
  readonly week: number;
  readonly proposerTeamId: TeamId;
  readonly responderTeamId: TeamId;
  readonly offeredPlayerIds: readonly PlayerId[];
  readonly requestedPlayerIds: readonly PlayerId[];
  readonly offeredGrade: TradeValueGrade;
  readonly requestedGrade: TradeValueGrade;
  readonly direction: 'INCOMING' | 'OUTGOING';
  status: TradeProposalStatus;
  readonly aiDecisionScore?: number;
  readonly createdDate: string;
  decidedDate?: string;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export type PostingCaseStatus =
  | 'REQUESTED'
  | 'DEFERRED'
  | 'REJECTED'
  | 'APPROVED'
  | 'TRANSFERRED'
  | 'MARKET_FAILED';

export interface PostingCase {
  readonly id: string;
  readonly playerId: PlayerId;
  readonly teamId: TeamId;
  readonly requestSeason: number;
  readonly requestWeek: number;
  readonly serviceTimeStatus: 'GAME_GENERATED_REVIEW';
  status: PostingCaseStatus;
  playerTrust: number;
  expectedPostingFeeMillionsKrw: number;
  realizedPostingFeeMillionsKrw?: number;
  marketInterest?: 'LOW' | 'MEDIUM' | 'HIGH';
  marketLeague?: 'MLB' | 'NPB';
  offerCount?: number;
  bestOfferYears?: number;
  bestOfferAnnualSalaryMillionsKrw?: number;
  scenarioBasisLabel?: string;
  readonly requestedDate: string;
  decidedDate?: string;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export type OffseasonStage =
  | 'ROSTER_REVIEW'
  | 'AMATEUR_DRAFT'
  | 'DOMESTIC_RENEWALS'
  | 'FA_MARKET'
  | 'FOREIGN_PLAYERS'
  | 'STAFF'
  | 'SPONSORSHIPS'
  | 'SPRING_CAMP'
  | 'READY';

export interface FreeAgentMarketEntry {
  readonly playerId: PlayerId;
  readonly originalTeamId: TeamId;
  status: 'AVAILABLE' | 'SIGNED' | 'WITHDRAWN';
  askingAnnualSalaryMillionsKrw: number;
  attempts: number;
  signingTeamId?: TeamId;
  lastOfferId?: string;
  readonly eligibilitySourceStatus: 'OFFICIAL' | 'GAME_GENERATED';
  readonly eligibilityLabel: string;
  counterOffer?: FreeAgentCounterOffer;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface FreeAgentCounterOffer {
  readonly years: number;
  readonly annualSalaryMillionsKrw: number;
  readonly createdDate: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export type StaffPlan = 'RETAIN' | 'CHANGE_MANAGER' | 'OVERHAUL_COACHES';
export type SpringCampPlan = 'BALANCED' | 'DEVELOPMENT' | 'CONTENTION' | 'RECOVERY';
export type AmateurOrigin = 'HIGH_SCHOOL' | 'COLLEGE' | 'INDEPENDENT' | 'OVERSEAS_RETURN';

export interface AmateurProspect {
  readonly playerId: PlayerId;
  readonly displayName: string;
  readonly age: number;
  readonly origin: AmateurOrigin;
  readonly originLabel: string;
  readonly position: PlayerPosition;
  readonly hiddenRating: PlayerTrueRating;
  readonly hiddenPotentialOverall: number;
  readonly scoutingReport: PlayerScoutingReport;
  readonly potentialRange: RatingRange;
  readonly projectedRound: number;
  draftedByTeamId?: TeamId;
  draftRound?: number;
  draftOverallPick?: number;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface AmateurDraftSelection {
  readonly overallPick: number;
  readonly round: number;
  readonly teamId: TeamId;
  readonly playerId: PlayerId;
  readonly automated: boolean;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface AmateurDraftState {
  readonly season: number;
  readonly order: readonly TeamId[];
  prospects: AmateurProspect[];
  selections: AmateurDraftSelection[];
  nextOverallPick: number;
  status: 'IN_PROGRESS' | 'COMPLETE';
  readonly directRounds: number;
  readonly totalRounds: number;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface FuturesTeamStanding {
  readonly teamId: TeamId;
  readonly season: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  runsFor: number;
  runsAgainst: number;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface FuturesPlayerSeasonStat {
  readonly playerId: PlayerId;
  readonly teamId: TeamId;
  readonly season: number;
  games: number;
  plateAppearances: number;
  inningsOuts: number;
  performancePoints: number;
  developmentGain: number;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface ClubFinanceState {
  readonly teamId: TeamId;
  season: number;
  cashBalanceMillionsKrw: number;
  allowedDeficitMillionsKrw: number;
  seasonRevenueMillionsKrw: number;
  seasonExpensesMillionsKrw: number;
  ticketRevenueMillionsKrw: number;
  sponsorRevenueMillionsKrw: number;
  postingRevenueMillionsKrw: number;
  ownerSupportMillionsKrw: number;
  payrollExpenseMillionsKrw: number;
  operatingExpenseMillionsKrw: number;
  sponsorAnnualValueMillionsKrw: number;
  projectedSeasonProfitMillionsKrw: number;
  ownerGoal?: 'REBUILD' | 'CONTEND' | 'CHAMPIONSHIP';
  payrollBudgetMillionsKrw?: number;
  developmentBudgetMillionsKrw?: number;
  operationsBudgetMillionsKrw?: number;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export type SeasonNarrativeType =
  | 'OWNER_PRESEASON'
  | 'PRESS_PRESEASON'
  | 'PRESS_MIDSEASON'
  | 'PRESS_POSTSEASON';

export type SeasonNarrativeChoice =
  | 'REBUILD'
  | 'CONTEND'
  | 'CHAMPIONSHIP'
  | 'PROMISE_RESULTS'
  | 'STAY_BALANCED'
  | 'PROTECT_TEAM'
  | 'TAKE_RESPONSIBILITY';

export interface SeasonNarrativeCheckpoint {
  readonly type: SeasonNarrativeType;
  readonly season: number;
}

export interface SeasonNarrativeDecision extends SeasonNarrativeCheckpoint {
  readonly id: string;
  readonly choice: SeasonNarrativeChoice;
  readonly resolvedDate: string;
  readonly effectSummary: string;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export type GeneratedStaffRole =
  | 'MANAGER'
  | 'PITCHING_COACH'
  | 'HITTING_COACH'
  | 'DEVELOPMENT_COACH';

export interface GeneratedStaffAppointment {
  readonly id: string;
  readonly teamId: TeamId;
  readonly displayName: string;
  readonly role: GeneratedStaffRole;
  readonly startSeason: number;
  endSeason?: number;
  status: 'ACTIVE' | 'REPLACED';
  readonly reason: 'OFFSEASON_CHANGE' | 'IN_SEASON_REVIEW';
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface SponsorOffer {
  readonly id: string;
  readonly name: string;
  readonly annualValueMillionsKrw: number;
  readonly focus: 'FAN' | 'STABILITY' | 'PERFORMANCE';
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface OffseasonState {
  readonly season: number;
  readonly nextSeason: number;
  readonly teamId: TeamId;
  stage: OffseasonStage;
  completedStages: OffseasonStage[];
  freeAgentEligibility: FreeAgentEligibility[];
  freeAgents: FreeAgentMarketEntry[];
  externalFaSignings: number;
  amateurDraft: AmateurDraftState;
  readonly sponsorOffers: readonly SponsorOffer[];
  selectedSponsorId?: string;
  staffPlan?: StaffPlan;
  springCampPlan?: SpringCampPlan;
  readonly sourceStatus: 'GAME_GENERATED';
  readonly gameGenerated: true;
}

export interface GameGeneratedReport {
  readonly id: string;
  readonly category: 'RESULT' | 'ROSTER' | 'DEVELOPMENT' | 'MEDICAL';
  readonly severity: 'INFO' | 'WATCH' | 'ACTION';
  readonly title: string;
  readonly body: string;
  readonly gameGenerated: true;
}

export interface GameState {
  readonly schemaVersion: 1;
  readonly gameVersion: string;
  readonly saveId: string;
  readonly seed: string;
  rngState: number;
  season: number;
  currentDate: string;
  week: number;
  selectedTeamId: TeamId;
  teams: TeamState[];
  lastWeekGames: SimulatedGame[];
  playerSeasonStats?: PlayerSeasonStat[];
  reports: GameGeneratedReport[];
  organizationAssignments?: OrganizationAssignment[];
  playerHealth?: PlayerHealthState[];
  truePlayerRatings?: PlayerTrueRating[];
  scoutingReports?: PlayerScoutingReport[];
  playerContractProfiles?: PlayerContractProfile[];
  playerContracts?: PlayerContract[];
  contractOffers?: PlayerContractOffer[];
  contractDecisions?: PlayerContractDecision[];
  foreignNegotiations?: ForeignPlayerNegotiation[];
  foreignScoutCandidates?: ForeignScoutCandidate[];
  generatedPlayers?: GeneratedPlayerIdentity[];
  managerDirectives?: ManagerDirective[];
  managerRelationships?: ManagerRelationshipState[];
  weeklyEvents?: WeeklyOfficeEvent[];
  tradeProposals?: TradeProposal[];
  postingCases?: PostingCase[];
  freeAgentEligibility?: FreeAgentEligibility[];
  overseasMarketScenarios?: PlayerOverseasMarketScenario[];
  offseason?: OffseasonState;
  amateurScoutingBonus?: number;
  futuresStandings?: FuturesTeamStanding[];
  futuresPlayerStats?: FuturesPlayerSeasonStat[];
  clubFinances?: ClubFinanceState[];
  seasonNarratives?: SeasonNarrativeDecision[];
  staffAppointments?: GeneratedStaffAppointment[];
  seasonPhase?: SeasonPhase;
  postseason?: PostseasonState;
  rulesetId?: string;
  seasonRules?: KboSeasonRules;
  career?: GmCareerState;
  lastAction?: WeeklyActionId;
  cloudToken?: string;
  cloudRevision?: number;
  updatedAt: string;
}

export interface SaveEnvelope {
  readonly magic: 'FO144SAVE';
  readonly schemaVersion: 1;
  readonly gameVersion: string;
  readonly saveId: string;
  readonly checksum: string;
  readonly savedAt: string;
  readonly payload: GameState;
}

export const WEEKLY_ACTIONS: readonly WeeklyAction[] = [
  {
    id: 'SCOUT',
    title: '시장 집중 점검',
    description: '스카우트팀을 외부 전력과 교체 후보 조사에 집중시킵니다.',
  },
  {
    id: 'DEVELOP',
    title: '퓨처스 육성 회의',
    description: '콜업 후보와 다음 시즌 전력 계획을 함께 검토합니다.',
  },
  {
    id: 'RECOVER',
    title: '회복 주간 운영',
    description: '피로와 부상 위험을 낮추는 보수적인 운영을 요청합니다.',
  },
  {
    id: 'ALIGN',
    title: '감독과 방향 정렬',
    description: '1군 운용과 프런트 계획의 충돌을 미리 조정합니다.',
  },
] as const;
