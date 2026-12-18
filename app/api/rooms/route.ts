import { NextResponse } from 'next/server';
import { createRoomSchema } from '@/lib/room/validation';
import { createAdminClient, createGuestToken, hashGuestToken, roomCookieName } from '@/lib/room/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return NextResponse.json({ error: 'Content-Type must be application/json.' }, { status: 415 });
  }
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Cross-origin requests are not allowed.' }, { status: 403 });
  }

  const parsed = createRoomSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid room request.' }, { status: 400 });
  }

  const supabase = createAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'Room service is not configured. Add the Supabase server environment variables.' },
      { status: 503 },
    );
  }

  const { data: roomId, error: createError } = await supabase.rpc('create_private_room');
  if (createError || typeof roomId !== 'string') {
    return NextResponse.json({ error: 'Could not create a room. Please try again.' }, { status: 500 });
  }

  const guestToken = createGuestToken();
  const { data: slot, error: joinError } = await supabase.rpc('join_private_room', {
    p_room_id: roomId,
    p_token_hash: hashGuestToken(guestToken),
    p_display_name: 'Host',
  });
  if (joinError || (slot !== 1 && slot !== 2)) {
    return NextResponse.json({ error: 'The room was created but could not start a guest session.' }, { status: 500 });
  }

  const response = NextResponse.json({ roomId, slot }, { status: 201 });
  response.cookies.set(roomCookieName(roomId), guestToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: `/api/rooms/${roomId}`,
    maxAge: 60 * 60 * 12,
  });
  return response;
}
