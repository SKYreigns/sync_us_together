import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import { ArrowLeft, Copy, LockKeyhole, Radio, Users } from 'lucide-react';
import { roomIdSchema } from '@/lib/room/validation';

type RoomLookup =
  | { kind: 'unconfigured' }
  | { kind: 'unavailable' }
  | { kind: 'missing' }
  | { kind: 'found' };

async function lookupRoom(roomId: string): Promise<RoomLookup> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !serviceKey) return { kind: 'unconfigured' };

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await supabase
    .from('rooms')
    .select('id')
    .eq('id', roomId)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (error) return { kind: 'unavailable' };
  return data ? { kind: 'found' } : { kind: 'missing' };
}

export default async function RoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  if (!roomIdSchema.safeParse(roomId).success) {
    return <main className="room-shell"><div className="room-card"><h1>That invitation doesn&apos;t look right.</h1><Link href="/">Return home</Link></div></main>;
  }

  const room = await lookupRoom(roomId);
  const message = {
    unconfigured: 'Add the Supabase server environment variables to enable room lookup.',
    unavailable: 'The room service could not be reached. Please try again shortly.',
    missing: 'This invitation does not exist or has expired. Ask the room creator for a new link.',
    found: 'The room record exists. Live presence and watch controls are not enabled yet.',
  }[room.kind];

  return <main className="room-shell">
    <header className="room-header">
      <Link className="wordmark" href="/"><span className="mark">♡</span>two<span>gether</span></Link>
      <span className="privacy-note"><LockKeyhole size={13}/> PRIVATE ROOM</span>
    </header>
    <section className="room-card">
      <div className="room-icon"><Users size={22}/></div>
      <p className="eyebrow">YOUR PRIVATE CINEMA</p>
      <h1>{room.kind === 'found' ? <>Your room is<br/><em>waiting for you.</em></> : <>This room<br/><em>isn’t available.</em></>}</h1>
      <p className="room-description">{message}</p>
      {room.kind === 'found' && <div className="invite-box"><span>{roomId}</span><button disabled title="Invitation copy will be enabled with session activation"><Copy size={15}/> COPY</button></div>}
      <div className="room-status"><span className="status-pulse"/> {room.kind === 'found' ? 'Room record verified' : 'Room not connected'}</div>
      <div className="room-divider"/>
      <div className="setup-warning"><Radio size={16}/><span><b>{room.kind === 'found' ? 'Watch-room features are still in development' : 'Room verification failed'}</b><br/>{room.kind === 'found' ? 'Camera, microphone, synchronized playback, and screen sharing are not active in this build.' : 'Check the invitation and Supabase configuration, then try again.'}</span></div>
      <Link className="back-link" href="/"><ArrowLeft size={14}/> Back to home</Link>
    </section>
  </main>;
}
