import type { GameState, TeamId } from '@fo144/domain';
import { describe, expect, it } from 'vitest';
import {
  canonicalStringify,
  createSaveEnvelope,
  serializeSaveEnvelope,
  validateSaveEnvelope,
} from './index';

const state: GameState = {
  schemaVersion: 1,
  gameVersion: '0.1.0',
  saveId: 'save-1',
  seed: 'seed',
  rngState: 42,
  season: 2026,
  currentDate: '2026-08-31',
  week: 1,
  selectedTeamId: 'kia' as TeamId,
  teams: [],
  lastWeekGames: [],
  reports: [],
  truePlayerRatings: [],
  scoutingReports: [],
  playerContractProfiles: [],
  playerContracts: [],
  contractOffers: [],
  contractDecisions: [],
  foreignNegotiations: [],
  foreignScoutCandidates: [],
  generatedPlayers: [],
  managerDirectives: [],
  managerRelationships: [],
  updatedAt: '2026-08-31T00:00:00.000Z',
};

describe('save envelope', () => {
  it('serializes object keys canonically', () => {
    expect(canonicalStringify({ z: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"z":1}');
  });

  it('round-trips and verifies its checksum', async () => {
    const envelope = await createSaveEnvelope(state);
    const parsed = JSON.parse(serializeSaveEnvelope(envelope)) as unknown;
    await expect(validateSaveEnvelope(parsed)).resolves.toEqual(envelope);
  });

  it('rejects mutated payloads', async () => {
    const envelope = await createSaveEnvelope(state);
    const corrupted = { ...envelope, payload: { ...envelope.payload, week: 2 } };
    await expect(validateSaveEnvelope(corrupted)).rejects.toThrow('체크섬');
  });
});
