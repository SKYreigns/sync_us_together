import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { authenticateRoomMember } from '@/lib/room/api-auth';
import { roomIdSchema } from '@/lib/room/validation';

export const runtime = 'nodejs';
type Context = { params: Promise<{ roomId: string }> };
const allowed = new Set(['video/mp4','video/webm','video/quicktime','video/ogg','audio/mpeg','audio/mp4','audio/ogg','audio/wav']);
const MAX_BYTES = 500 * 1024 * 1024;

export async function POST(request: NextRequest, context: Context) {
  const { roomId } = await context.params;
  if (!roomIdSchema.safeParse(roomId).success) return NextResponse.json({ error: 'Invalid room.' }, { status: 404 });
  const auth = await authenticateRoomMember(request, roomId);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json().catch(() => null) as { name?: string; type?: string; size?: number } | null;
  if (!body || typeof body.name !== 'string' || typeof body.type !== 'string' ||
      !Number.isSafeInteger(body.size) || (body.size as number) < 1 || (body.size as number) > MAX_BYTES || !allowed.has(body.type))
    return NextResponse.json({ error: 'Unsupported file. Use MP4, WebM, MOV, Ogg, or common audio files up to 500 MB.' }, { status: 400 });
  const ext = body.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'media';
  const path = roomId + '/' + randomUUID() + '.' + ext;
  const { data, error } = await auth.supabase.storage.from('room-media').createSignedUploadUrl(path, { upsert: false });
  if (error || !data) {
    console.error('[room-upload] signed upload creation failed', { message: error?.message });
    return NextResponse.json({ error: 'Private media storage is not ready. Apply migration 0006 and verify the room-media bucket.' }, { status: 503 });
  }
  return NextResponse.json({ path, token: data.token, bucket: 'room-media', contentType: body.type });
}
