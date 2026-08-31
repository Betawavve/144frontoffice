import type { PeopleBlurbsSnapshot, PeopleSnapshot } from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import blurbsJson from '../../../data/editorial/people-blurbs.ko.json';
import peopleJson from '../../../data/snapshots/kbo-2026-season-start/people.json';
import { validateRegistrationCounts } from './index';

const people = peopleJson as unknown as PeopleSnapshot;
const blurbs = blurbsJson as unknown as PeopleBlurbsSnapshot;

describe('generated 2026 registration data pack', () => {
  it('contains the declared official totals and no duplicate source ids', () => {
    validateRegistrationCounts(people, { teams: 10, staff: 335, players: 621 });
    const ids = people.teams.flatMap((team) => team.people.map((person) => person.id));
    expect(new Set(ids).size).toBe(956);
    expect(people.rawWorkbookBundled).toBe(false);
    expect(people.rightsReviewRequiredForPublicRedistribution).toBe(true);
  });

  it('has one non-empty, neutral template blurb for every registered person', () => {
    const peopleIds = people.teams.flatMap((team) => team.people.map((person) => person.id));
    const blurbIds = blurbs.entries.map((entry) => entry.personId);
    expect(blurbIds).toEqual(peopleIds);
    expect(blurbs.entries.every((entry) => entry.baseTagline.trim().length > 0)).toBe(true);
    expect(
      blurbs.entries.every(
        (entry) => !/(게으름|태업|이기적|범죄|중독|가정문제|불화)/.test(entry.baseTagline),
      ),
    ).toBe(true);
  });
});
