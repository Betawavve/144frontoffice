import type { PersonRole, SourceReference } from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import {
  createPeopleBlurbs,
  importRegistrationWorkbook,
  validateRegistrationCounts,
} from './index';

const source: SourceReference = {
  status: 'OFFICIAL',
  pageUrl: 'https://example.test/notice',
  attachmentUrl: 'https://example.test/list.xlsx',
  publishedDate: '2026-02-10',
  accessedDate: '2026-08-31',
};

describe('KBO registration importer', () => {
  it('parses the column-major official workbook layout without joining by display name', () => {
    const snapshot = importRegistrationWorkbook(
      [
        {
          name: 'fixture',
          rows: [
            [null, null, null, '테스트 구단', null, null, '총 5명 (감독 1, 코치 1, 선수 3)'],
            ['위치', '성명', '비고', '위치', '성명', '비고', '위치', '성명', '비고'],
            ['감독', '김감독', null, '투수', '김선수', '신인', null, '이선수', '외국인'],
            ['코치', '박코치', null, null, null, null, '포수', '최선수', null],
          ],
        },
      ],
      {
        snapshotId: 'fixture',
        snapshotDate: '2026-02-10',
        season: 2026,
        source,
        teamIdsByOfficialName: { '테스트 구단': 'test' },
      },
    );

    validateRegistrationCounts(snapshot, { teams: 1, staff: 2, players: 3 });
    const people = snapshot.teams[0].people;
    expect(people.map((person) => person.displayName)).toEqual([
      '김감독',
      '박코치',
      '김선수',
      '이선수',
      '최선수',
    ]);
    expect(people[2].id).toBe('kbo-2026-reg-test-p-001');
    expect(people[2].tags).toContain('ROOKIE');
    expect(people[3].tags).toContain('FOREIGN_PLAYER');
  });

  it('applies source-cell overrides and generates non-empty neutral blurbs', () => {
    const managerRole: PersonRole = 'MANAGER';
    const snapshot = importRegistrationWorkbook(
      [
        {
          name: 'fixture',
          rows: [
            [null, null, null, '테스트 구단', null, null, '총 1명 (감독 1, 코치 0, 선수 0)'],
            ['위치', '성명', '비고'],
            ['투수', '김감독', null],
          ],
        },
      ],
      {
        snapshotId: 'fixture',
        snapshotDate: '2026-02-10',
        season: 2026,
        source,
        teamIdsByOfficialName: { '테스트 구단': 'test' },
        roleOverrides: [
          {
            sheet: 'fixture',
            row: 3,
            column: 1,
            role: managerRole,
            reason: 'Synthetic fixture correction.',
          },
        ],
      },
    );

    const blurbs = createPeopleBlurbs(snapshot);
    expect(snapshot.teams[0].people[0].role).toBe('MANAGER');
    expect(blurbs.entries).toHaveLength(1);
    expect(blurbs.entries[0].baseTagline.length).toBeGreaterThan(0);
    expect(blurbs.entries[0].source).toBe('TEMPLATE');
  });
});
