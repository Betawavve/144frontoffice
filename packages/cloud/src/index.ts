import type { GameState } from '@fo144/domain';
import { createSaveEnvelope } from '@fo144/save';

interface CloudSaveResponse {
  readonly revision: number;
  readonly updatedAt: string;
}

export async function enableCloudProtection(state: GameState): Promise<GameState> {
  const token = createRecoveryToken();
  return syncCloudSave({ ...state, cloudToken: token, cloudRevision: 0 });
}

export async function syncCloudSave(state: GameState): Promise<GameState> {
  if (!state.cloudToken) throw new Error('클라우드 복구 키가 없습니다.');
  const uploadState: GameState = { ...state, cloudToken: undefined };
  const envelope = await createSaveEnvelope(uploadState);
  const response = await fetch('/api/cloud-save', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      saveId: state.saveId,
      token: state.cloudToken,
      expectedRevision: state.cloudRevision ?? 0,
      envelope,
    }),
  });
  const body = (await response.json()) as CloudSaveResponse & { error?: string };
  if (!response.ok) throw new Error(body.error ?? '클라우드 저장에 실패했습니다.');
  return { ...state, cloudRevision: body.revision };
}

function createRecoveryToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}
