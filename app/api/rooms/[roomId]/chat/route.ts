import { NextRequest, NextResponse } from 'next/server';
import { authenticateRoomMember } from '@/lib/room/api-auth';
import { roomIdSchema } from '@/lib/room/validation';

export const runtime = 'nodejs';
type Context = { params: Promise<{ roomId: string }> };

export async function GET(request: NextRequest, context: Context) {
  const { roomId } = await context.params;
  if (!roomIdSchema.safeParse(roomId).success) return NextResponse.json({ error: 'Invalid room.' }, { status: 404 });
  const auth = await authenticateRoomMember(request, roomId);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const sinceParam = request.nextUrl.searchParams.get('since');
  const since = sinceParam && !Number.isNaN(Date.parse(sinceParam)) ? new Date(sinceParam).toISOString() : new Date(Date.now() - 60_000).toISOString();
  const { data, error } = await auth.supabase.from('room_chat_messages')
    .select('id,sender_slot,body,created_at').eq('room_id', roomId).gt('created_at', since)
    .order('created_at', { ascending: true }).limit(100);
  if (error) return NextResponse.json({ error: 'Chat is not initialized. Apply migration 0006.' }, { status: 503 });
  return NextResponse.json({ messages: data || [], selfSlot: auth.slot });
}

export async function POST(request: NextRequest, context: Context) {
  const { roomId } = await context.params;
  if (!roomIdSchema.safeParse(roomId).success) return NextResponse.json({ error: 'Invalid room.' }, { status: 404 });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403 });
  const auth = await authenticateRoomMember(request, roomId);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json().catch(() => null) as { body?: string } | null;
  const message = typeof body?.body === 'string' ? body.body.trim() : '';
  if (!message || message.length > 2000) return NextResponse.json({ error: 'Message must contain 1–2000 characters.' }, { status: 400 });
  const { data, error } = await auth.supabase.from('room_chat_messages')
    .insert({ room_id: roomId, sender_slot: auth.slot, body: message })
    .select('id,sender_slot,body,created_at').single();
  if (error) return NextResponse.json({ error: 'Could not send chat message. Apply migration 0006.' }, { status: 503 });
  return NextResponse.json({ message: data }, { status: 201 });
}
