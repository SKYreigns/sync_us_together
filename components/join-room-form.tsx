'use client';
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
export function JoinRoomForm() {
  const [room, setRoom] = useState('');
  const [error, setError] = useState('');
  function join(e: React.FormEvent) { e.preventDefault(); const match = room.trim().match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i); if (!match) { setError('Enter a valid room invitation link or room ID.'); return; } window.location.assign(`/room/${match[0]}`); }
  return <form className="join-form" onSubmit={join}><label htmlFor="room-link">Have an invitation?</label><div className="join-field"><input id="room-link" value={room} onChange={e => {setRoom(e.target.value);setError('');}} placeholder="Paste your room link or ID"/><button aria-label="Join room" type="submit"><ArrowRight size={18}/></button></div>{error && <p className="inline-error">{error}</p>}</form>;
}
