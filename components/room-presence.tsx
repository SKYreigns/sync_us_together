'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, LoaderCircle, Users } from 'lucide-react';

type Participant = { slot: number; displayName: string; isOnline: boolean };

export function RoomPresence({ roomId }: { roomId: string }) {
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [selfSlot, setSelfSlot] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const joinPromiseRef = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch('/api/rooms/' + roomId, { cache: 'no-store' });
    const result = await response.json().catch(() => null) as
      | { participants: Participant[]; selfSlot: number; error?: string }
      | null;
    if (!response.ok) throw new Error(result?.error || 'Your room connection needs to be restored.');
    if (!result || !Array.isArray(result.participants)) throw new Error('The room service returned an invalid presence response.');
    setParticipants(result.participants);
    setSelfSlot(result.selfSlot);
    setError('');
  }, [roomId]);

  useEffect(() => {
    let active = true;
    let presenceTimer: ReturnType<typeof setInterval> | undefined;
    let heartbeatTimer: ReturnType<typeof setInterval> | undefined;

    const sendHeartbeat = async () => {
      try {
        const response = await fetch('/api/rooms/' + roomId, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'heartbeat' }),
        });
        const result = await response.json().catch(() => null) as { slot?: number; rejoined?: boolean; error?: string } | null;
        if (!response.ok) throw new Error(result?.error || 'Your seat could not be renewed. Refresh to reconnect.');
        if (result?.rejoined && result.slot) setSelfSlot(result.slot);
        if (active) await refresh();
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Connection heartbeat failed.');
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void sendHeartbeat();
    };
    const handleFocus = () => void sendHeartbeat();

    if (!joinPromiseRef.current) {
      joinPromiseRef.current = (async () => {
        const joined = await fetch('/api/rooms/' + roomId, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'join', displayName: 'Guest' }),
        });
        const joinResult = await joined.json().catch(() => null) as { error?: string } | null;
        if (!joined.ok) throw new Error(joinResult?.error || 'Could not join this room.');
      })();
    }

    void joinPromiseRef.current.then(async () => {
      if (!active) return;
      await refresh();
      if (!active) return;

      // Mobile browsers may suspend interval timers while a tab is in the background.
      // Renew the seat immediately when the user returns, before relying on the next timer.
      document.addEventListener('visibilitychange', handleVisibilityChange);
      window.addEventListener('focus', handleFocus);

      presenceTimer = setInterval(() => {
        void refresh().catch((cause: unknown) => {
          if (active) setError(cause instanceof Error ? cause.message : 'Presence update failed.');
        });
      }, 5000);

      heartbeatTimer = setInterval(() => {
        void sendHeartbeat();
      }, 20000);
    }).catch((cause: unknown) => {
      joinPromiseRef.current = null;
      if (active) setError(cause instanceof Error ? cause.message : 'Could not connect to the room.');
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      if (presenceTimer) clearInterval(presenceTimer);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
    };
  }, [roomId, refresh]);

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access is unavailable in this browser.');
    }
  }

  async function leaveRoom() {
    try {
      const response = await fetch('/api/rooms/' + roomId, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'leave' }),
      });
      if (!response.ok) throw new Error('Could not leave the room.');
      window.location.assign('/');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not leave the room.');
    }
  }

  return (
    <div className="presence-panel">
      <div className="presence-heading">
        <div><Users size={16}/><span>ROOM MEMBERS</span></div>
        <span className="presence-count">{participants.filter((person) => person.isOnline).length}/2 ONLINE</span>
      </div>
      <div className="participant-list">
        {[1, 2].map((slot) => {
          const participant = participants.find((person) => person.slot === slot);
          return (
            <div className="participant-row" key={slot}>
              <span className={'participant-indicator ' + (participant?.isOnline ? 'is-online' : '')} />
              <span className="participant-name">
                {participant ? (slot === selfSlot ? 'You' : participant.displayName) : 'Waiting for ' + (slot === 1 ? 'host' : 'your person')}
              </span>
              <span className="participant-state">{participant?.isOnline ? (slot === selfSlot ? 'YOU' : 'CONNECTED') : 'WAITING'}</span>
            </div>
          );
        })}
      </div>
      <div className="presence-footer">
        <span>{loading ? <><LoaderCircle className="spin" size={13}/> CONNECTING</> : error ? 'CONNECTION ISSUE' : 'PRESENCE UPDATES AUTOMATICALLY'}</span>
        <div className="presence-actions">
          {error && <button type="button" onClick={() => window.location.reload()}>RETRY</button>}
          <button type="button" onClick={copyInvite}>{copied ? <Check size={13}/> : <Copy size={13}/>} {copied ? 'COPIED' : 'COPY INVITE'}</button>
          <button type="button" className="leave-room-button" onClick={leaveRoom}>LEAVE ROOM</button>
        </div>
      </div>
      {error && <p className="inline-error" role="alert">{error}</p>}
    </div>
  );
}
