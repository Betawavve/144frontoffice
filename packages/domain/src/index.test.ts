import { describe, expect, it } from 'vitest';
import { createBuildIdentity, GAME_TITLE } from './index';

describe('createBuildIdentity', () => {
  it('creates the stable product identity used across package boundaries', () => {
    expect(createBuildIdentity('0.1.0')).toEqual({
      title: GAME_TITLE,
      spec: 'Codex Spec V2',
      version: '0.1.0',
    });
  });

  it('rejects an empty build version', () => {
    expect(() => createBuildIdentity('  ')).toThrow('Build version must not be empty.');
  });
});
