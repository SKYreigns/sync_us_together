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
  const { data, error } = await auth.supabase.from('room_playback_state').select('*').eq('room_id', roomId).maybeSingle();
  if (error) return NextResponse.json({ error: 'Could not load shared playback state. Apply migration 0006.' }, { status: 503 });
  if (!data) return NextResponse.json({ state: null });
  let mediaUrl = data.media_path as string | null;
  if (data.media_kind === 'upload' && mediaUrl) {
    const { data: signed, error: signError } = await auth.supabase.storage.from('room-media').createSignedUrl(mediaUrl, 3600);
    if (signError) return NextResponse.json({ error: 'Could not create a private media link.' }, { status: 503 });
    mediaUrl = signed.signedUrl;
  }
  return NextResponse.json({ state: { ...data, media_url: mediaUrl } });
}

export async function POST(request: NextRequest, context: Context) {
  const { roomId } = await context.params;
  if (!roomIdSchema.safeParse(roomId).success) return NextResponse.json({ error: 'Invalid room.' }, { status: 404 });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403 });
  const auth = await authenticateRoomMember(request, roomId);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json().catch(() => null) as {
    mediaPath?: string | null; title?: string; kind?: 'url' | 'upload';
    currentTime?: number; isPlaying?: boolean; playbackRate?: number; subtitleUrl?: string | null;
  } | null;
  if (!body) return NextResponse.json({ error: 'Invalid playback update.' }, { status: 400 });
  const update: Record<string, unknown> = { updated_by_slot: auth.slot, updated_at: new Date().toISOString() };
  if (body.mediaPath !== undefined) {
    if (body.mediaPath === null) {
      update.media_path = null; update.media_title = null; update.media_kind = 'url';
      update.current_time = 0; update.is_playing = false; update.subtitle_url = null;
    } else if (typeof body.mediaPath !== 'string') {
      return NextResponse.json({ error: 'Invalid media path.' }, { status: 400 });
    } else if (body.kind === 'upload') {
      if (!new RegExp('^' + roomId + '/[0-9a-f-]{36}\\.[a-z0-9]{1,8}
      update.media_path = body.mediaPath; update.media_kind = 'upload';
      update.media_title = typeof body.title === 'string' ? body.title.slice(0, 160) : 'Uploaded media';
      update.current_time = 0; update.is_playing = false;
    } else {
      let url: URL;
      try { url = new URL(body.mediaPath); } catch { return NextResponse.json({ error: 'Enter a valid direct media URL.' }, { status: 400 }); }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
        return NextResponse.json({ error: 'Only public HTTP(S) media URLs are supported.' }, { status: 400 });
      update.media_path = url.toString(); update.media_kind = 'url';
      update.media_title = typeof body.title === 'string' ? body.title.slice(0, 160) : url.pathname.split('/').pop()?.slice(0, 160) || 'Shared media';
      update.current_time = 0; update.is_playing = false;
    }
  }
  if (body.subtitleUrl !== undefined) {
    if (body.subtitleUrl === null || (typeof body.subtitleUrl === 'string' && body.subtitleUrl.trim() === '')) update.subtitle_url = null;
    else {
      if (typeof body.subtitleUrl !== 'string') return NextResponse.json({ error: 'Invalid subtitle URL.' }, { status: 400 });
      let subtitle: URL;
      try { subtitle = new URL(body.subtitleUrl); } catch { return NextResponse.json({ error: 'Enter a valid subtitle URL.' }, { status: 400 }); }
      if (!['http:', 'https:'].includes(subtitle.protocol)) return NextResponse.json({ error: 'Only HTTP(S) subtitle URLs are supported.' }, { status: 400 });
      update.subtitle_url = subtitle.toString();
    }
  }
  if (body.currentTime !== undefined) {
    if (!Number.isFinite(body.currentTime) || body.currentTime < 0 || body.currentTime > 60 * 60 * 24)
      return NextResponse.json({ error: 'Invalid playback position.' }, { status: 400 });
    update.current_time = body.currentTime;
  }
  if (body.isPlaying !== undefined) {
    if (typeof body.isPlaying !== 'boolean') return NextResponse.json({ error: 'Invalid playback state.' }, { status: 400 });
    update.is_playing = body.isPlaying;
  }
  if (body.playbackRate !== undefined) {
    if (!Number.isFinite(body.playbackRate) || body.playbackRate < 0.5 || body.playbackRate > 2)
      return NextResponse.json({ error: 'Playback rate must be between 0.5 and 2.' }, { status: 400 });
    update.playback_rate = body.playbackRate;
  }
  const { data: existing, error: lookupError } = await auth.supabase.from('room_playback_state').select('room_id').eq('room_id', roomId).maybeSingle();
  if (lookupError) return NextResponse.json({ error: 'Could not read shared playback state. Apply migration 0006.' }, { status: 503 });
  const write = existing
    ? await auth.supabase.from('room_playback_state').update(update).eq('room_id', roomId)
    : await auth.supabase.from('room_playback_state').insert({ room_id: roomId, ...update });
  if (write.error) return NextResponse.json({ error: 'Could not update shared playback state. Apply migration 0006.' }, { status: 503 });
  return NextResponse.json({ ok: true, updatedAt: update.updated_at });
}
).test(body.mediaPath)) return NextResponse.json({ error: 'Invalid room media path.' }, { status: 400 });
      update.media_path = body.mediaPath; update.media_kind = 'upload';
      update.media_title = typeof body.title === 'string' ? body.title.slice(0, 160) : 'Uploaded media';
      update.current_time = 0; update.is_playing = false;
    } else {
      let url: URL;
      try { url = new URL(body.mediaPath); } catch { return NextResponse.json({ error: 'Enter a valid direct media URL.' }, { status: 400 }); }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
        return NextResponse.json({ error: 'Only public HTTP(S) media URLs are supported.' }, { status: 400 });
      update.media_path = url.toString(); update.media_kind = 'url';
      update.media_title = typeof body.title === 'string' ? body.title.slice(0, 160) : url.pathname.split('/').pop()?.slice(0, 160) || 'Shared media';
      update.current_time = 0; update.is_playing = false;
    }
  }
  if (body.subtitleUrl !== undefined) {
    if (body.subtitleUrl === null || (typeof body.subtitleUrl === 'string' && body.subtitleUrl.trim() === '')) update.subtitle_url = null;
    else {
      if (typeof body.subtitleUrl !== 'string') return NextResponse.json({ error: 'Invalid subtitle URL.' }, { status: 400 });
      let subtitle: URL;
      try { subtitle = new URL(body.subtitleUrl); } catch { return NextResponse.json({ error: 'Enter a valid subtitle URL.' }, { status: 400 }); }
      if (!['http:', 'https:'].includes(subtitle.protocol)) return NextResponse.json({ error: 'Only HTTP(S) subtitle URLs are supported.' }, { status: 400 });
      update.subtitle_url = subtitle.toString();
    }
  }
  if (body.currentTime !== undefined) {
    if (!Number.isFinite(body.currentTime) || body.currentTime < 0 || body.currentTime > 60 * 60 * 24)
      return NextResponse.json({ error: 'Invalid playback position.' }, { status: 400 });
    update.current_time = body.currentTime;
  }
  if (body.isPlaying !== undefined) {
    if (typeof body.isPlaying !== 'boolean') return NextResponse.json({ error: 'Invalid playback state.' }, { status: 400 });
    update.is_playing = body.isPlaying;
  }
  if (body.playbackRate !== undefined) {
    if (!Number.isFinite(body.playbackRate) || body.playbackRate < 0.5 || body.playbackRate > 2)
      return NextResponse.json({ error: 'Playback rate must be between 0.5 and 2.' }, { status: 400 });
    update.playback_rate = body.playbackRate;
  }
  const { error } = await auth.supabase.from('room_playback_state').upsert({ room_id: roomId, ...update }, { onConflict: 'room_id' });
  if (error) return NextResponse.json({ error: 'Could not update shared playback state. Apply migration 0006.' }, { status: 503 });
  return NextResponse.json({ ok: true, updatedAt: update.updated_at });
}
