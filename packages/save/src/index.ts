import type { GameState, SaveEnvelope } from '@fo144/domain';

const DATABASE_NAME = 'front-office-144';
const DATABASE_VERSION = 1;
const STORE_NAME = 'saves';
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

export async function createSaveEnvelope(state: GameState): Promise<SaveEnvelope> {
  const payload = cloneGameState(state);
  return {
    magic: 'FO144SAVE',
    schemaVersion: 1,
    gameVersion: state.gameVersion,
    saveId: state.saveId,
    checksum: await sha256(canonicalStringify(payload)),
    savedAt: state.updatedAt,
    payload,
  };
}

export async function validateSaveEnvelope(value: unknown): Promise<SaveEnvelope> {
  if (!isRecord(value) || value.magic !== 'FO144SAVE' || value.schemaVersion !== 1) {
    throw new Error('지원하지 않는 FRONT OFFICE 144 세이브 파일입니다.');
  }
  if (typeof value.checksum !== 'string' || !isGameState(value.payload)) {
    throw new Error('세이브 파일의 필수 정보가 손상됐습니다.');
  }
  const expected = await sha256(canonicalStringify(value.payload));
  if (expected !== value.checksum) {
    throw new Error('세이브 체크섬이 일치하지 않습니다.');
  }
  return value as unknown as SaveEnvelope;
}

export async function parseSaveFile(file: File): Promise<SaveEnvelope> {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error('세이브 파일은 10MB를 넘을 수 없습니다.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('세이브 파일을 읽을 수 없습니다.');
  }
  return validateSaveEnvelope(parsed);
}

export function serializeSaveEnvelope(envelope: SaveEnvelope): string {
  return canonicalStringify(envelope);
}

export class LocalSaveRepository {
  async save(envelope: SaveEnvelope, slot = 'autosave'): Promise<void> {
    const database = await openDatabase();
    await transactionPromise(database, 'readwrite', (store) => store.put(envelope, slot));
  }

  async load(slot = 'autosave'): Promise<SaveEnvelope | undefined> {
    const database = await openDatabase();
    const value = await transactionPromise(database, 'readonly', (store) => store.get(slot));
    if (value === undefined) return undefined;
    return validateSaveEnvelope(value);
  }

  async remove(slot = 'autosave'): Promise<void> {
    const database = await openDatabase();
    await transactionPromise(database, 'readwrite', (store) => store.delete(slot));
  }
}

export function canonicalStringify(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!isRecord(value)) return value;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    sorted[key] = sortValue(value[key]);
  }
  return sorted;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function cloneGameState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isGameState(value: unknown): value is GameState {
  return (
    isRecord(value) &&
    value.schemaVersion === 1 &&
    typeof value.saveId === 'string' &&
    typeof value.seed === 'string' &&
    typeof value.currentDate === 'string' &&
    typeof value.rngState === 'number' &&
    Array.isArray(value.teams)
  );
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('이 브라우저에서는 로컬 저장소를 사용할 수 없습니다.'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('로컬 저장소를 열 수 없습니다.'));
  });
}

function transactionPromise<T>(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const request = operation(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('로컬 저장에 실패했습니다.'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('로컬 저장 트랜잭션이 실패했습니다.'));
  });
}
