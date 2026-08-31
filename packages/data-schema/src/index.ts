import type {
  PeopleBlurbsSnapshot,
  PeopleSnapshot,
  PersonBlurb,
  PersonId,
  PersonRole,
  RegisteredPerson,
  RegistrationTag,
  SourceReference,
  TeamId,
  TeamPeopleSnapshot,
} from '@fo144/domain';

export type RegistrationCell = string | number | null | undefined;

export interface RegistrationSheet {
  readonly name: string;
  readonly rows: readonly (readonly RegistrationCell[])[];
}

export interface RegistrationRoleOverride {
  readonly sheet: string;
  readonly row: number;
  readonly column: number;
  readonly role: PersonRole;
  readonly reason: string;
}

export interface RegistrationImportOptions {
  readonly snapshotId: string;
  readonly snapshotDate: string;
  readonly season: number;
  readonly source: SourceReference;
  readonly teamIdsByOfficialName: Readonly<Record<string, string>>;
  readonly roleOverrides?: readonly RegistrationRoleOverride[];
}

export interface RegistrationExpectedCounts {
  readonly teams: number;
  readonly staff: number;
  readonly players: number;
}

const PLAYER_ROLES: ReadonlySet<PersonRole> = new Set([
  'PITCHER',
  'CATCHER',
  'INFIELDER',
  'OUTFIELDER',
]);

const ROLE_BY_LABEL: Readonly<Record<string, PersonRole>> = {
  감독: 'MANAGER',
  코치: 'COACH',
  투수: 'PITCHER',
  포수: 'CATCHER',
  내야수: 'INFIELDER',
  외야수: 'OUTFIELDER',
};

export function importRegistrationWorkbook(
  sheets: readonly RegistrationSheet[],
  options: RegistrationImportOptions,
): PeopleSnapshot {
  const teams: TeamPeopleSnapshot[] = [];
  for (const sheet of sheets) {
    const sectionStarts = sheet.rows.flatMap((row, index) =>
      row.some((value) => normalizedText(value).startsWith('총 ')) ? [index] : [],
    );
    for (const [sectionIndex, sectionStart] of sectionStarts.entries()) {
      const sectionEnd = sectionStarts[sectionIndex + 1] ?? sheet.rows.length;
      teams.push(parseTeamSection(sheet, sectionStart, sectionEnd, options));
    }
  }

  const snapshot: PeopleSnapshot = {
    snapshotId: options.snapshotId,
    snapshotDate: options.snapshotDate,
    season: options.season,
    source: options.source,
    rightsReviewRequiredForPublicRedistribution: true,
    rawWorkbookBundled: false,
    teams,
  };
  assertUniquePersonIds(snapshot);
  return snapshot;
}

export function validateRegistrationCounts(
  snapshot: PeopleSnapshot,
  expected: RegistrationExpectedCounts,
): void {
  const people = snapshot.teams.flatMap((team) => team.people);
  const players = people.filter((person) => person.kind === 'PLAYER').length;
  const staff = people.filter((person) => person.kind === 'STAFF').length;
  if (
    snapshot.teams.length !== expected.teams ||
    players !== expected.players ||
    staff !== expected.staff
  ) {
    throw new Error(
      `Registration count mismatch: teams=${snapshot.teams.length}, players=${players}, staff=${staff}.`,
    );
  }
}

export function createPeopleBlurbs(snapshot: PeopleSnapshot): PeopleBlurbsSnapshot {
  return {
    snapshotId: snapshot.snapshotId,
    locale: 'ko-KR',
    entries: snapshot.teams.flatMap((team) => team.people.map(createPersonBlurb)),
  };
}

function parseTeamSection(
  sheet: RegistrationSheet,
  sectionStart: number,
  sectionEnd: number,
  options: RegistrationImportOptions,
): TeamPeopleSnapshot {
  const header = sheet.rows[sectionStart] ?? [];
  const officialName = normalizedText(header[3]);
  const teamIdValue = options.teamIdsByOfficialName[officialName];
  if (!teamIdValue) throw new Error(`No team id mapping for ${officialName || '(blank team)'}.`);
  const teamId = teamIdValue as TeamId;
  const declaredCounts = parseDeclaredCounts(header);
  const people: RegisteredPerson[] = [];
  let currentRole: PersonRole | undefined;
  let staffOrdinal = 0;
  let playerOrdinal = 0;

  for (const groupStart of [0, 3, 6]) {
    for (let rowIndex = sectionStart + 2; rowIndex < sectionEnd; rowIndex += 1) {
      const row = sheet.rows[rowIndex] ?? [];
      const override = options.roleOverrides?.find(
        (candidate) =>
          candidate.sheet === sheet.name &&
          candidate.row === rowIndex + 1 &&
          candidate.column === groupStart + 1,
      );
      const roleLabel = normalizedText(row[groupStart]);
      if (override) currentRole = override.role;
      else if (roleLabel) currentRole = parseRole(roleLabel, sheet.name, rowIndex + 1);

      const displayName = normalizedText(row[groupStart + 1]);
      if (!displayName) continue;
      if (!currentRole) {
        throw new Error(`Missing role before ${displayName} at ${sheet.name}:${rowIndex + 1}.`);
      }
      const rawNote = normalizedText(row[groupStart + 2]) || undefined;
      const kind = PLAYER_ROLES.has(currentRole) ? 'PLAYER' : 'STAFF';
      const ordinal = kind === 'PLAYER' ? ++playerOrdinal : ++staffOrdinal;
      const id =
        `kbo-${options.season}-reg-${teamId}-${kind === 'PLAYER' ? 'p' : 's'}-${String(ordinal).padStart(3, '0')}` as PersonId;
      people.push({
        id,
        teamId,
        kind,
        displayName,
        role: currentRole,
        rawNote,
        tags: parseTags(rawNote),
        sourceStatus: 'OFFICIAL',
        identityResolution: 'SOURCE_POSITIONAL_PROVISIONAL',
        sourceLocator: {
          sheet: sheet.name,
          row: rowIndex + 1,
          column: groupStart + 1,
        },
      });
    }
  }

  const actualManagers = people.filter((person) => person.role === 'MANAGER').length;
  const actualCoaches = people.filter((person) => person.role === 'COACH').length;
  const actualPlayers = people.filter((person) => person.kind === 'PLAYER').length;
  if (
    people.length !== declaredCounts.total ||
    actualManagers !== declaredCounts.managers ||
    actualCoaches !== declaredCounts.coaches ||
    actualPlayers !== declaredCounts.players
  ) {
    throw new Error(
      `${officialName} declared ${declaredCounts.total}/${declaredCounts.managers}/${declaredCounts.coaches}/${declaredCounts.players}, parsed ${people.length}/${actualManagers}/${actualCoaches}/${actualPlayers}.`,
    );
  }

  return { teamId, officialName, declaredCounts, people };
}

function parseDeclaredCounts(row: readonly RegistrationCell[]) {
  const summary = row.map(normalizedText).find((value) => value.startsWith('총 '));
  const match = summary?.match(/총\s*(\d+)명\s*\(감독\s*(\d+),\s*코치\s*(\d+),\s*선수\s*(\d+)\)/);
  if (!match) throw new Error(`Invalid registration count header: ${summary ?? '(missing)'}.`);
  return {
    total: Number(match[1]),
    managers: Number(match[2]),
    coaches: Number(match[3]),
    players: Number(match[4]),
  };
}

function parseRole(label: string, sheet: string, row: number): PersonRole {
  const role = ROLE_BY_LABEL[label.replaceAll(' ', '')];
  if (!role) throw new Error(`Unknown role '${label}' at ${sheet}:${row}.`);
  return role;
}

function parseTags(note: string | undefined): RegistrationTag[] {
  if (!note) return [];
  const tags: RegistrationTag[] = [];
  if (note.includes('신인')) tags.push('ROOKIE');
  if (note.includes('외국인')) tags.push('FOREIGN_PLAYER');
  if (note.includes('아시아쿼터')) tags.push('ASIAN_QUOTA');
  if (note.includes('플레잉코치')) tags.push('PLAYING_COACH');
  if (note.replaceAll(' ', '').includes('퓨처스감독')) tags.push('FUTURES_MANAGER');
  if (tags.length === 0) tags.push('OTHER');
  return tags;
}

function createPersonBlurb(person: RegisteredPerson): PersonBlurb {
  const positionCopy = {
    PITCHER: '마운드 운용 선택지를 넓히는 2026 등록 투수 자원.',
    CATCHER: '투수진과 호흡을 맞추는 2026 등록 포수 자원.',
    INFIELDER: '내야 전력 구성을 뒷받침하는 2026 등록 선수.',
    OUTFIELDER: '외야 전력 구성을 뒷받침하는 2026 등록 선수.',
  } as const;
  if (person.role === 'MANAGER') {
    return blurb(person, '2026 시즌 현장 운영을 맡는 1군 감독.', 'MANAGER');
  }
  if (person.role === 'COACH') {
    const futures = person.tags.includes('FUTURES_MANAGER');
    return blurb(
      person,
      futures
        ? '실전 기회와 장기 육성을 관리하는 퓨처스 감독.'
        : '2026 구단 코칭스태프로 등록된 지도자.',
      'COACH',
    );
  }
  const rookie = person.tags.includes('ROOKIE');
  const quota = person.tags.includes('ASIAN_QUOTA');
  const foreign = person.tags.includes('FOREIGN_PLAYER');
  const prefix = quota ? '아시아쿼터로 등록된' : foreign ? '외국인선수로 등록된' : '';
  const baseTagline = prefix
    ? `${prefix} 2026 ${roleName(person.role)} 자원.`
    : rookie
      ? `새 시즌 첫발을 준비하는 2026 신인 ${roleName(person.role)}.`
      : positionCopy[person.role];
  return blurb(person, baseTagline, rookie ? 'PROSPECT' : 'REGULAR');
}

function blurb(
  person: RegisteredPerson,
  baseTagline: string,
  category: PersonBlurb['category'],
): PersonBlurb {
  return {
    personId: person.id,
    locale: 'ko-KR',
    baseTagline,
    source: 'TEMPLATE',
    category,
  };
}

function roleName(role: Exclude<PersonRole, 'MANAGER' | 'COACH'>): string {
  return {
    PITCHER: '투수',
    CATCHER: '포수',
    INFIELDER: '내야수',
    OUTFIELDER: '외야수',
  }[role];
}

function normalizedText(value: RegistrationCell): string {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim()
    : typeof value === 'number'
      ? String(value)
      : '';
}

function assertUniquePersonIds(snapshot: PeopleSnapshot): void {
  const ids = snapshot.teams.flatMap((team) => team.people.map((person) => person.id));
  if (new Set(ids).size !== ids.length) throw new Error('Registration snapshot has duplicate ids.');
}
