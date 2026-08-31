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
  | 'OVERSEAS';

export interface OrganizationAssignment {
  readonly playerId: PlayerId;
  readonly level: OrganizationLevel;
  readonly effectiveDate: string;
  readonly sourceStatus: SourceStatus;
  readonly gameGenerated: boolean;
  readonly recallEligibleDate?: string;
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
  reports: GameGeneratedReport[];
  organizationAssignments?: OrganizationAssignment[];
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
