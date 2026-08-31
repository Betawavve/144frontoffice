# AGENTS.md — FRONT OFFICE 144 V2

## Mission

Build a deterministic, local-first public web KBO general-manager simulation based on a dated 2026 snapshot. It should combine OOTP-style roster/scouting/development depth with Football Manager-style staff, promises, and relationships, while keeping the default interaction loop light and weekly.

## Read first

Before changing code, read in order:

1. `docs/MASTER_SPEC.md`
2. the relevant detailed design document
3. `docs/KBO_2026_RULES_AND_ASSUMPTIONS.md` for any rules work
4. `docs/DECISIONS.md`
5. the current ticket and acceptance criteria

Do not implement future milestones unless the task explicitly requires them.

## Non-negotiable product rules

- Anyone must be able to start playing without mandatory signup.
- Local save must work even when cloud services fail.
- Default progression is weekly and light; deeper management is optional.
- The GM has final authority over first-team promotions/demotions.
- The first-team manager controls lineups, rotations, bullpen usage, and in-game decisions.
- Futures games, stats, staff, and development are real systems, not a reserve-list facade.
- True ratings are hidden outside commissioner/debug mode.
- Scouting quality must affect displayed ranges and confidence for foreign, amateur, and other-organization players.
- Posting is a multi-stage career system, not a random event or simple rating threshold.

## Repository rules

- TypeScript strict mode.
- pnpm workspaces.
- Domain/simulation packages may not import React, Supabase, IndexedDB, or browser globals.
- All randomness uses injected seeded PRNG streams. Never call `Math.random()` in domain, sim, AI, ratings, scouting, contracts, or event code.
- Runtime simulation must not require network access.
- Network access belongs only in cloud/auth/deployment adapters.
- Runtime gameplay must not scrape KBO, MLB, or other websites.
- External data is normalized offline into a versioned snapshot.
- Validate external, snapshot, imported-save, and cloud data with Zod or an equivalent strict schema.
- Preserve provenance: `OFFICIAL`, `PUBLIC_REPORT`, `DERIVED`, `MANUAL`, `ESTIMATED`, `GAME_GENERATED`, `UNKNOWN`.
- Never silently invent an unknown contract or rule value.
- Use stable IDs. Never join by display name.
- Korean UI copy, English code identifiers.
- Keep modules reviewable; split giant store/engine files.
- Add or update tests for every behavioral change.
- Update `docs/DECISIONS.md` for material architecture, data, or rules decisions.

## Real-person and editorial rules

- Public biographical, roster, contract, role, and performance data may be attached to real 2026 players and staff.
- Hidden personality, ambition, adaptability, loyalty, morale sensitivity, relationship, and exact potential are game-generated simulation values.
- Mark those values `gameGenerated: true` and never present them as facts.
- Do not generate crimes, substance abuse, intentional losing, laziness, sexual misconduct, corruption, or other damaging allegations for real people.
- Do not use speculative negative copy in player/staff card blurbs.
- Every real player/staff card needs a non-empty one-line blurb, generated only from public career/role/performance data or a reviewed manual override.
- Unknown data remains unknown unless a documented override exists.

## Architecture boundaries

- `packages/domain`: types, commands, invariants, domain events.
- `packages/sim`: game, season, futures, development, injury. Pure and deterministic.
- `packages/ai`: manager, GM, trade, draft, market decisions. Produces commands only.
- `packages/ratings`: source stats to true rating seeds and calibration.
- `packages/scouting`: observations, reports, uncertainty, familiarity, assignments.
- `packages/contracts`: FA, foreign, posting, compensation, cap validation.
- `packages/events`: event definitions, triggers, delayed effects, cooldowns.
- `packages/rules`: versioned league rules. No duplicate hardcoded constants elsewhere.
- `packages/save`: serialization, compression, checksums, migration.
- `packages/cloud`: auth and save repository adapters.
- `apps/web`: presentation, local repository orchestration, command dispatch.

## Save and cloud rules

- Saving is local-first: commit IndexedDB before queueing cloud sync.
- Cloud failure must not roll back a valid local save.
- Save payloads are versioned, validated, compressed, and checksummed.
- Never overwrite a cloud conflict silently.
- Do not expose service-role keys or OAuth secrets to the browser.
- All cloud save tables and storage paths require owner-scoped RLS.
- Import files require size, decompression, magic-header, checksum, and schema validation.

## Rules implementation

- All league and contract rules are obtained from `RulesService`.
- Do not hardcode roster limits, foreign caps, waiting periods, posting eligibility, or penalties in feature code.
- A rule value with `UNKNOWN` provenance must block production snapshot publication unless an explicit reviewed override exists.
- Boundary values require tests.

## Scouting implementation

- Displayed ratings are derived from reports, not from true ratings directly.
- Better scouts lower expected error and narrow ranges, but never reach zero uncertainty.
- Report age, observation count, league distance, player age, familiarity, budget, and medical access matter.
- Own-organization players are easier to evaluate than low-exposure external players.
- Scout preferences may create systematic bias, not only random noise.

## Testing commands

Use repository scripts when available:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

For simulation work, also run the smallest relevant headless calibration or deterministic golden test.
For cloud work, run Supabase/RLS integration tests.
For save work, run round-trip, migration, corruption, and conflict tests.

## Definition of done

A ticket is complete only when:

- acceptance criteria are implemented;
- deterministic behavior is preserved;
- tests cover normal and boundary cases;
- errors are visible and recoverable;
- provenance and real-person boundaries are preserved;
- mobile and default light-mode behavior are not degraded;
- no unrelated refactor is included;
- docs are updated where needed;
- lint, typecheck, tests, and build pass.

## Codex work style

1. Inspect relevant code and docs.
2. State a short implementation plan.
3. Implement only the ticket scope.
4. Run targeted tests, then standard checks.
5. Review the diff for unrelated changes, true-rating leaks, rules duplication, and real-person copy issues.
6. Report files changed, tests run, limitations, and next logical ticket.
