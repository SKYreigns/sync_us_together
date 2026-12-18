'use client';
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';

const ROOM_ID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;

export function JoinRoomForm() {
  const [room, setRoom] = useState('');
  const [error, setError] = useState('');
  function join(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const value = room.trim();
    const match = value.match(ROOM_ID_PATTERN);
    if (!match) { setError('Enter a valid room invitation link or room ID.'); return; }
    if (/^https?:\/\//i.test(value)) {
      try {
        const inviteUrl = new URL(value);
        const allowedOrigin = inviteUrl.origin === window.location.origin || (inviteUrl.protocol === 'https:' && inviteUrl.hostname.endsWith('.vercel.app'));
        if (!allowedOrigin) { setError('This invitation uses an unsupported app address. Open the original invitation link directly.'); return; }
        window.location.assign(new URL('/room/' + match[0], inviteUrl.origin).toString());
        return;
      } catch { setError('That invitation link is not valid.'); return; }
    }
    window.location.assign('/room/' + match[0]);
  }
  return <form className="join-form" onSubmit={join}><label htmlFor="room-link">Have an invitation?</label><div className="join-field"><input id="room-link" value={room} onChange={e => {setRoom(e.target.value);setError('');}} placeholder="Paste your room link or ID"/><button aria-label="Join room" type="submit"><ArrowRight size={18}/></button></div>{error && <p className="inline-error" role="alert">{error}</p>}</form>;
}
