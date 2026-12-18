import { NextRequest, NextResponse } from 'next/server';
import { roomIdSchema } from '@/lib/room/validation';
import { createAdminClient, createGuestToken, hashGuestToken, isValidGuestToken, roomCookieName } from '@/lib/room/server';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ roomId: string }> };
type RoomAction = 'join' | 'heartbeat' | 'leave';

function invalidRoom() {
  return NextResponse.json({ error: 'This room does not exist or has expired.' }, { status: 404 });
}

function setGuestCookie(response: NextResponse, roomId: string, token: string) {
  response.cookies.set(roomCookieName(roomId), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: `/api/rooms/${roomId}`,
    maxAge: 60 * 60 * 12,
  });
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { roomId } = await context.params;
  if (!roomIdSchema.safeParse(roomId).success) return invalidRoom();

  const token = request.cookies.get(roomCookieName(roomId))?.value;
  if (!isValidGuestToken(token)) {
    return NextResponse.json({ error: 'Join this room before checking its presence.' }, { status: 401 });
  }

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: 'Room service is not configured.' }, { status: 503 });

  const tokenHash = hashGuestToken(token);
  const { data: membership, error: membershipError } = await supabase
    .from('room_participants')
    .select('slot')
    .eq('room_id', roomId)
    .eq('token_hash', tokenHash)
    .is('left_at', null)
    .maybeSingle();
  if (membershipError || !membership) {
    return NextResponse.json({ error: 'Your room membership is no longer active. Rejoin the room.' }, { status: 403 });
  }

  const { data, error } = await supabase.rpc('get_private_room_presence', {
    p_room_id: roomId,
    p_token_hash: tokenHash,
  });
  if (error || !Array.isArray(data)) {
    return NextResponse.json({ error: 'Your room membership is no longer active. Rejoin the room.' }, { status: 403 });
  }

  return NextResponse.json({
    participants: data.map((participant: { slot: number; display_name: string; is_online: boolean }) => ({
      slot: participant.slot,
      displayName: participant.display_name,
      isOnline: participant.is_online,
    })),
    selfSlot: membership.slot,
  });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { roomId } = await context.params;
  if (!roomIdSchema.safeParse(roomId).success) return invalidRoom();

  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Cross-origin requests are not allowed.' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return NextResponse.json({ error: 'Content-Type must be application/json.' }, { status: 415 });
  }

  const body = await request.json().catch(() => null) as { action?: RoomAction; displayName?: string } | null;
  if (!body || !['join', 'heartbeat', 'leave'].includes(body.action ?? '')) {
    return NextResponse.json({ error: 'Invalid room action.' }, { status: 400 });
  }

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: 'Room service is not configured.' }, { status: 503 });

  const cookieName = roomCookieName(roomId);
  let token = request.cookies.get(cookieName)?.value;
  if (body.action === 'join') {
    const isNewToken = !isValidGuestToken(token);
    if (isNewToken) token = createGuestToken();

    const { data: slot, error } = await supabase.rpc('join_private_room', {
      p_room_id: roomId,
      p_token_hash: hashGuestToken(token as string),
      p_display_name: typeof body.displayName === 'string' ? body.displayName.slice(0, 32) : 'Guest',
    });
    if (error || (slot !== 1 && slot !== 2)) {
      const message = error?.message.includes('room_full')
        ? 'This room already has two participants.'
        : 'This room does not exist, has expired, or cannot be joined.';
      return NextResponse.json({ error: message }, { status: error?.message.includes('room_full') ? 409 : 404 });
    }

    const response = NextResponse.json({ slot });
    if (isNewToken) setGuestCookie(response, roomId, token as string);
    return response;
  }

  if (!isValidGuestToken(token)) {
    return NextResponse.json({ error: 'Join this room before continuing.' }, { status: 401 });
  }

  const tokenHash = hashGuestToken(token);
  if (body.action === 'heartbeat') {
    const { data: alive, error } = await supabase.rpc('heartbeat_private_room', {
      p_room_id: roomId,
      p_token_hash: tokenHash,
    });
    if (error) return NextResponse.json({ error: 'Could not update room presence.' }, { status: 503 });
    if (!alive) {
      const { data: slot, error: rejoinError } = await supabase.rpc('join_private_room', {
        p_room_id: roomId,
        p_token_hash: tokenHash,
        p_display_name: 'Guest',
      });
      if (rejoinError || (slot !== 1 && slot !== 2)) {
        return NextResponse.json({ error: 'Your seat expired. The room may now be full.' }, { status: 409 });
      }
      return NextResponse.json({ slot, rejoined: true });
    }
    return NextResponse.json({ ok: true });
  }

  const { error } = await supabase.rpc('leave_private_room', {
    p_room_id: roomId,
    p_token_hash: tokenHash,
  });
  if (error) return NextResponse.json({ error: 'Could not leave the room cleanly.' }, { status: 503 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookieName, '', { httpOnly: true, path: `/api/rooms/${roomId}`, maxAge: 0 });
  return response;
}
