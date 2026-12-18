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
    if (!response.ok) throw new Error('Your room connection needs to be restored.');
    const result = await response.json() as { participants: Participant[]; selfSlot: number };
    setParticipants(result.participants);
    setSelfSlot(result.selfSlot);
    setError('');
  }, [roomId]);

  useEffect(() => {
    let active = true;
    let presenceTimer: ReturnType<typeof setInterval> | undefined;
    let heartbeatTimer: ReturnType<typeof setInterval> | undefined;

    if (!joinPromiseRef.current) {
      joinPromiseRef.current = (async () => {
        const joined = await fetch('/api/rooms/' + roomId, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'join', displayName: 'Guest' }),
        });
        const joinResult = await joined.json() as { error?: string };
        if (!joined.ok) throw new Error(joinResult.error || 'Could not join this room.');
      })();
    }

    void joinPromiseRef.current.then(async () => {
      if (!active) return;
      await refresh();
      if (!active) return;

      presenceTimer = setInterval(() => {
        void refresh().catch((cause: unknown) => {
          if (active) setError(cause instanceof Error ? cause.message : 'Presence update failed.');
        });
      }, 5000);

      heartbeatTimer = setInterval(async () => {
        try {
          const response = await fetch('/api/rooms/' + roomId, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'heartbeat' }),
          });
          if (!response.ok) throw new Error('Your seat could not be renewed. Refresh to reconnect.');
        } catch (cause) {
          if (active) setError(cause instanceof Error ? cause.message : 'Connection heartbeat failed.');
        }
      }, 20000);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not connect to the room.');
    }).finally(() => {
      if (active) setLoading(false);
    });
