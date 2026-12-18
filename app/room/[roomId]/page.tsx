import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import { ArrowLeft, LockKeyhole, Radio, Users } from 'lucide-react';
import { RoomCall } from '@/components/room-call';
import { RoomPresence } from '@/components/room-presence';
import { roomIdSchema } from '@/lib/room/validation';

type RoomLookup = 'unconfigured' | 'unavailable' | 'missing' | 'found';

async function lookupRoom(roomId: string): Promise<RoomLookup> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !serviceKey) return 'unconfigured';

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await supabase.from('rooms').select('id')
    .eq('id', roomId).gt('expires_at', new Date().toISOString()).maybeSingle();
  if (error) return 'unavailable';
  return data ? 'found' : 'missing';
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
    found: 'Your private room is connected. Invite one person to join; only two guest seats are available.',
  }[room];

  return <main className="room-shell">
    <header className="room-header">
      <Link className="wordmark" href="/"><span className="mark">♡</span>two<span>gether</span></Link>
      <span className="privacy-note"><LockKeyhole size={13}/> PRIVATE ROOM</span>
    </header>
    <section className="room-card">
      <div className="room-icon"><Users size={22}/></div>
      <p className="eyebrow">YOUR PRIVATE CINEMA</p>
      <h1>{room === 'found' ? <>Your room is<br/><em>waiting for you.</em></> : <>This room<br/><em>isn’t available.</em></>}</h1>
      <p className="room-description">{message}</p>
      {room === 'found' && <>
        <RoomPresence roomId={roomId} />
        <RoomCall roomId={roomId} />
      </>}
      <div className="room-status"><span className="status-pulse"/> {room === 'found' ? 'Room record verified' : 'Room not connected'}</div>
      <div className="room-divider"/>
      <div className="setup-warning"><Radio size={16}/><span><b>{room === 'found' ? 'Private calling is available' : 'Room verification failed'}</b><br/>{room === 'found' ? 'Allow camera and microphone access to start a private call. Media travels peer-to-peer when network conditions allow; a TURN relay is recommended for reliable connectivity.' : 'Check the invitation and Supabase configuration, then try again.'}</span></div>
      <Link className="back-link" href="/"><ArrowLeft size={14}/> Back to home</Link>
    </section>
  </main>;
}
