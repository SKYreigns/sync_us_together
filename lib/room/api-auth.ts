import { NextRequest } from 'next/server';
import { createAdminClient, hashGuestToken, isValidGuestToken, roomCookieName } from '@/lib/room/server';

export async function authenticateRoomMember(request: NextRequest, roomId: string) {
  const token = request.cookies.get(roomCookieName(roomId))?.value;
  if (!isValidGuestToken(token)) return { error: 'Rejoin this room using its invitation link.', status: 401 as const };
  const supabase = createAdminClient();
  if (!supabase) return { error: 'Room service is not configured.', status: 503 as const };
  const { data: member, error } = await supabase.from('room_participants')
    .select('slot,last_seen_at').eq('room_id', roomId).eq('token_hash', hashGuestToken(token))
    .is('left_at', null).maybeSingle();
  if (error) return { error: 'Could not verify room membership.', status: 503 as const };
  if (!member || Date.now() - new Date(member.last_seen_at).getTime() > 90_000)
    return { error: 'Your room seat has expired. Rejoin the room.', status: 403 as const };
  const { data: room } = await supabase.from('rooms').select('id')
    .eq('id', roomId).gt('expires_at', new Date().toISOString()).neq('status', 'ended').maybeSingle();
  if (!room) return { error: 'This room has expired.', status: 410 as const };
  return { supabase, slot: member.slot as 1 | 2 };
}
