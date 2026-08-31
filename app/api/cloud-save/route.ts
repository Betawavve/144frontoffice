import { env } from 'cloudflare:workers';
import type { SaveEnvelope } from '@fo144/domain';
import { validateSaveEnvelope } from '@fo144/save';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { cloudSaves } from '@/db/schema';

const MAX_BODY_BYTES = 10 * 1024 * 1024;
const SAFE_ID = /^[a-zA-Z0-9-]{1,80}$/;

export async function POST(request: Request) {
  const raw = await request.text();
  const sizeBytes = new TextEncoder().encode(raw).byteLength;
  if (sizeBytes > MAX_BODY_BYTES) return jsonError('세이브가 10MB를 초과합니다.', 413);

  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return jsonError('요청 형식이 올바르지 않습니다.', 400);
  }
  if (!isRecord(input) || typeof input.saveId !== 'string' || !SAFE_ID.test(input.saveId)) {
    return jsonError('세이브 ID가 올바르지 않습니다.', 400);
  }
  if (typeof input.token !== 'string' || input.token.length < 32) {
    return jsonError('복구 키가 올바르지 않습니다.', 401);
  }
  if (!Number.isInteger(input.expectedRevision) || Number(input.expectedRevision) < 0) {
    return jsonError('세이브 리비전이 올바르지 않습니다.', 400);
  }

  let envelope: SaveEnvelope;
  try {
    envelope = await validateSaveEnvelope(input.envelope);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : '세이브 검증에 실패했습니다.', 400);
  }
  if (envelope.saveId !== input.saveId) return jsonError('세이브 ID가 일치하지 않습니다.', 400);

  const db = getDb();
  const existing = await db
    .select()
    .from(cloudSaves)
    .where(eq(cloudSaves.saveId, input.saveId))
    .get();
  const tokenHash = await sha256(input.token);
  if (existing && !constantTimeEqual(existing.tokenHash, tokenHash)) {
    return jsonError('복구 키가 일치하지 않습니다.', 403);
  }
  if (existing && existing.revision !== Number(input.expectedRevision)) {
    return jsonError('다른 기기의 새 저장본이 있습니다. 덮어쓰지 않았습니다.', 409);
  }
  if (!existing && Number(input.expectedRevision) !== 0) {
    return jsonError('클라우드 원본이 없어 리비전을 이어갈 수 없습니다.', 409);
  }

  const revision = (existing?.revision ?? 0) + 1;
  const objectKey = `saves/${input.saveId}/revision-${revision}.json`;
  const savedAt = new Date().toISOString();
  await env.FILES.put(objectKey, JSON.stringify(envelope), {
    httpMetadata: { contentType: 'application/json' },
    customMetadata: { saveId: input.saveId, revision: String(revision) },
  });
  await db
    .insert(cloudSaves)
    .values({
      saveId: input.saveId,
      tokenHash,
      objectKey,
      gameVersion: envelope.gameVersion,
      schemaVersion: envelope.schemaVersion,
      revision,
      sizeBytes,
      updatedAt: savedAt,
    })
    .onConflictDoUpdate({
      target: cloudSaves.saveId,
      set: {
        objectKey,
        gameVersion: envelope.gameVersion,
        revision,
        sizeBytes,
        updatedAt: savedAt,
      },
    });

  return Response.json({ revision, updatedAt: savedAt });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const saveId = url.searchParams.get('saveId');
  const token = request.headers.get('x-fo144-recovery-key');
  if (!saveId || !SAFE_ID.test(saveId) || !token) return jsonError('복구 정보가 필요합니다.', 400);
  const db = getDb();
  const existing = await db.select().from(cloudSaves).where(eq(cloudSaves.saveId, saveId)).get();
  if (!existing) return jsonError('클라우드 세이브를 찾지 못했습니다.', 404);
  if (!constantTimeEqual(existing.tokenHash, await sha256(token)))
    return jsonError('복구 키가 일치하지 않습니다.', 403);
  const object = await env.FILES.get(existing.objectKey);
  if (!object) return jsonError('클라우드 세이브 본문이 없습니다.', 404);
  return new Response(object.body, {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

function jsonError(error: string, status: number) {
  return Response.json({ error }, { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(first: string, second: string) {
  if (first.length !== second.length) return false;
  let difference = 0;
  for (let index = 0; index < first.length; index += 1) {
    difference |= first.charCodeAt(index) ^ second.charCodeAt(index);
  }
  return difference === 0;
}
