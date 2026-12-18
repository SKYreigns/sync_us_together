import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, hashGuestToken, isValidGuestToken, roomCookieName } from '@/lib/room/server';
import { roomIdSchema } from '@/lib/room/validation';

export const runtime = 'nodejs';
type Context = { params: Promise<{ roomId: string }> };
type SignalType = 'offer' | 'answer' | 'candidate';

async function authenticate(request: NextRequest, roomId: string) {
  const token = request.cookies.get(roomCookieName(roomId))?.value;
  if (!isValidGuestToken(token)) return { error: 'Rejoin this room using its invitation link.', status: 401 as const };
  const supabase = createAdminClient();
  if (!supabase) return { error: 'Room service is not configured.', status: 503 as const };
  const tokenHash = hashGuestToken(token);
  const { data: member, error } = await supabase.from('room_participants')
    .select('slot,last_seen_at,left_at').eq('room_id', roomId).eq('token_hash', tokenHash)
    .is('left_at', null).maybeSingle();
  if (error) {
    console.error('[rtc] membership lookup failed', { code: error.code, message: error.message });
    return { error: 'Could not verify room membership.', status: 503 as const };
  }
  if (!member || Date.now() - new Date(member.last_seen_at).getTime() > 90_000) {
    return { error: 'Your room seat has expired. Rejoin the room first.', status: 403 as const };
  }
  return { supabase, slot: member.slot as 1 | 2 };
}

function getIceServers() {
  const iceServers: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const urls = (process.env.TURN_URLS || '').split(',').map((url) => url.trim()).filter(Boolean);
  const username = process.env.TURN_USERNAME;
  const credential = process.env.TURN_CREDENTIAL;
  if (urls.length && username && credential) iceServers.push({ urls, username, credential });
  return iceServers;
}

export async function GET(request: NextRequest, context: Context) {
  const { roomId } = await context.params;
  if (!roomIdSchema.safeParse(roomId).success) return NextResponse.json({ error: 'Invalid room.' }, { status: 404 });
  const auth = await authenticate(request, roomId);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const sinceParam = request.nextUrl.searchParams.get('since');
  const since = sinceParam && !Number.isNaN(Date.parse(sinceParam))
    ? new Date(sinceParam).toISOString()
    : new Date(Date.now() - 10_000).toISOString();

  await auth.supabase.from('room_rtc_signals').delete()
    .eq('room_id', roomId).lt('created_at', new Date(Date.now() - 5 * 60_000).toISOString());

  const { data, error } = await auth.supabase.from('room_rtc_signals')
    .select('id,signal_type,payload,created_at')
    .eq('room_id', roomId).eq('to_slot', auth.slot).gt('created_at', since)
    .order('created_at', { ascending: true }).limit(50);
  if (error) {
    console.error('[rtc] signal polling failed', { code: error.code, message: error.message });
    return NextResponse.json({ error: 'Signaling is not initialized. Apply migration 0005.' }, { status: 503 });
  }

  return NextResponse.json({
    selfSlot: auth.slot,
    signals: (data || []).map((row) => ({
      id: row.id, type: row.signal_type, payload: row.payload, createdAt: row.created_at,
    })),
    iceServers: getIceServers(),
    turnConfigured: Boolean(process.env.TURN_URLS && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL),
  });
}

export async function POST(request: NextRequest, context: Context) {
  const { roomId } = await context.params;
  if (!roomIdSchema.safeParse(roomId).success) return NextResponse.json({ error: 'Invalid room.' }, { status: 404 });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403 });
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return NextResponse.json({ error: 'Content-Type must be application/json.' }, { status: 415 });
  }
  const auth = await authenticate(request, roomId);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => null) as { type?: SignalType; payload?: unknown } | null;
  if (!body || !['offer', 'answer', 'candidate'].includes(body.type || '') || !body.payload ||
      typeof body.payload !== 'object' || Array.isArray(body.payload) ||
      JSON.stringify(body.payload).length > 20_000) {
    return NextResponse.json({ error: 'Invalid or oversized WebRTC signal.' }, { status: 400 });
  }
  const { data: room } = await auth.supabase.from('rooms').select('id,expires_at,status')
    .eq('id', roomId).gt('expires_at', new Date().toISOString()).neq('status', 'ended').maybeSingle();
  if (!room) return NextResponse.json({ error: 'This room has expired.' }, { status: 410 });

  const { error } = await auth.supabase.from('room_rtc_signals').insert({
    room_id: roomId, from_slot: auth.slot, to_slot: auth.slot === 1 ? 2 : 1,
    signal_type: body.type, payload: body.payload,
  });
  if (error) {
    console.error('[rtc] signal insert failed', { code: error.code, message: error.message });
    return NextResponse.json({ error: 'Could not deliver the WebRTC signal. Apply migration 0005.' }, { status: 503 });
  }
  return NextResponse.json({ ok: true }, { status: 202 });
}
