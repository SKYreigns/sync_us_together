'use client';
import { useState } from 'react';
import { ArrowUpRight, LoaderCircle } from 'lucide-react';

export function CreateRoomButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function createRoom() {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Room creation failed.');
      window.location.assign(`/room/${result.roomId}`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); setLoading(false); }
  }
  return <div className="action-wrap"><button className="primary-button" onClick={createRoom} disabled={loading}>{loading ? <LoaderCircle className="spin" size={17}/> : <>Create a private room <ArrowUpRight size={17}/></>}</button>{error && <p className="inline-error" role="alert">{error}</p>}</div>;
}
