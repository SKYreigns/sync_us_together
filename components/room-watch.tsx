'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, Play, Link2, Upload, Send, RefreshCw } from 'lucide-react';

type Playback = { media_path: string | null; media_kind: 'url' | 'upload'; media_title: string | null; media_url: string | null; subtitle_url: string | null; current_time: number; is_playing: boolean; playback_rate: number; updated_by_slot: number | null; updated_at: string };
type ChatMessage = { id: string; sender_slot: number; body: string; created_at: string };

export function RoomWatch({ roomId }: { roomId: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const applyingRemote = useRef(false);
  const activeMediaPath = useRef<string | null>(null);
  const subtitleApplied = useRef<string | null>(null);
  const lastSyncAt = useRef(0);
  const chatCursor = useRef(new Date(Date.now() - 60_000).toISOString());
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [mediaUrl, setMediaUrl] = useState('');
  const [subtitleUrl, setSubtitleUrl] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [chatError, setChatError] = useState('');
  const [selfSlot, setSelfSlot] = useState<number>(1);

  const sendPlayback = useCallback(async (payload: Record<string, unknown>) => {
    const response = await fetch('/api/rooms/' + roomId + '/playback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => null) as { error?: string } | null;
    if (!response.ok) throw new Error(result?.error || 'Could not synchronize playback.');
  }, [roomId]);

  const refresh = useCallback(async () => {
    const response = await fetch('/api/rooms/' + roomId + '/playback', { cache: 'no-store' });
    const result = await response.json().catch(() => null) as { state?: Playback | null; error?: string } | null;
    if (!response.ok) throw new Error(result?.error || 'Could not load shared playback.');
    const next = result?.state || null;
    setPlayback(next);
    if ((next?.subtitle_url || null) !== subtitleApplied.current) {
      subtitleApplied.current = next?.subtitle_url || null;
      setSubtitleUrl(next?.subtitle_url || '');
    }
    const video = videoRef.current;
    if (!next?.media_url) { activeMediaPath.current = null; return; }
    if (!video) return;
    if (activeMediaPath.current !== next.media_path) {
      activeMediaPath.current = next.media_path;
      applyingRemote.current = true;
      video.src = next.media_url;
      video.load();
      const onReady = () => {
        if (!video) return;
        video.currentTime = Math.max(0, next.current_time || 0);
        video.playbackRate = next.playback_rate || 1;
        if (next.is_playing) void video.play().catch(() => undefined);
        else video.pause();
        window.setTimeout(() => { applyingRemote.current = false; }, 250);
      };
      video.addEventListener('loadedmetadata', onReady, { once: true });
    } else if (video.readyState >= 1) {
      // The participant who last controlled playback is the sync publisher.
      // Never let both clients publish competing time updates.
      const isPublisher = next.updated_by_slot === selfSlot;
      const elapsed = next.is_playing
        ? Math.max(0, (Date.now() - Date.parse(next.updated_at)) / 1000)
        : 0;
      const expectedTime = Math.max(0, next.current_time + elapsed * (next.playback_rate || 1));

      if (!isPublisher) {
        const drift = Math.abs(video.currentTime - expectedTime);
        // Compare against the projected position, not the stale DB snapshot.
        if (drift > 2) {
          applyingRemote.current = true;
          video.currentTime = expectedTime;
          window.setTimeout(() => { applyingRemote.current = false; }, 300);
        }
        if (video.playbackRate !== next.playback_rate) video.playbackRate = next.playback_rate;
        if (next.is_playing && video.paused && !applyingRemote.current) {
          applyingRemote.current = true;
          void video.play().catch(() => undefined).finally(() => { window.setTimeout(() => { applyingRemote.current = false; }, 300); });
        } else if (!next.is_playing && !video.paused && !applyingRemote.current) {
          applyingRemote.current = true; video.pause();
          window.setTimeout(() => { applyingRemote.current = false; }, 300);
        }
      }
    }
  }, [roomId, selfSlot]);

  const refreshChat = useCallback(async () => {
    const response = await fetch('/api/rooms/' + roomId + '/chat?since=' + encodeURIComponent(chatCursor.current), { cache: 'no-store' });
    const result = await response.json().catch(() => null) as { messages?: ChatMessage[]; selfSlot?: number; error?: string } | null;
    if (!response.ok) throw new Error(result?.error || 'Could not load room chat.');
    if (result?.selfSlot) setSelfSlot(result.selfSlot);
    const incoming = result?.messages || [];
    if (incoming.length) {
      setMessages((previous) => {
        const known = new Set(previous.map((item) => item.id));
        return [...previous, ...incoming.filter((item) => !known.has(item.id))].slice(-100);
      });
      chatCursor.current = incoming[incoming.length - 1].created_at;
    }
  }, [roomId]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try { await refresh(); } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'Playback unavailable.'); }
      try { await refreshChat(); } catch (cause) { if (active) setChatError(cause instanceof Error ? cause.message : 'Chat unavailable.'); }
    };
    void run();
    const timer = window.setInterval(() => { if (active) void run(); }, 1500);
    return () => { active = false; window.clearInterval(timer); };
  }, [refresh, refreshChat]);

  async function loadUrl(event: FormEvent) {
    event.preventDefault();
    const value = mediaUrl.trim();
    if (!value) return;
    setBusy(true); setError('');
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only HTTP(S) media links are supported.');
      await sendPlayback({ mediaPath: url.toString(), kind: 'url', title: url.pathname.split('/').pop() || 'Shared media' });
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load that media link.'); }
    finally { setBusy(false); }
  }

  async function uploadMedia(file?: File) {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const signResponse = await fetch('/api/rooms/' + roomId + '/media-upload', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: file.name, type: file.type, size: file.size }),
      });
      const signed = await signResponse.json() as { path?: string; token?: string; bucket?: string; error?: string };
      if (!signResponse.ok || !signed.path || !signed.token || !signed.bucket) throw new Error(signed.error || 'Could not prepare private upload.');
      const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (!base) throw new Error('Supabase URL is missing from this deployment.');
      const uploadUrl = base.replace(/\/$/, '') + '/storage/v1/object/upload/sign/' + signed.bucket + '/' + signed.path.split('/').map(encodeURIComponent).join('/') + '?token=' + encodeURIComponent(signed.token);
      const uploaded = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type, 'x-upsert': 'false' }, body: file });
      if (!uploaded.ok) throw new Error('Storage upload failed. Check the private room-media bucket and retry.');
      await sendPlayback({ mediaPath: signed.path, kind: 'upload', title: file.name });
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Upload failed.'); }
    finally { setBusy(false); }
  }

  async function syncFromVideo(isPlaying: boolean) {
    const video = videoRef.current;
    if (!video || applyingRemote.current || !playback?.media_url) return;
    try {
      await sendPlayback({ currentTime: video.currentTime, isPlaying, playbackRate: video.playbackRate });
      setPlayback((previous) => previous ? { ...previous, current_time: video.currentTime, is_playing: isPlaying, playback_rate: video.playbackRate, updated_by_slot: selfSlot, updated_at: new Date().toISOString() } : previous);
      lastSyncAt.current = Date.now();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Playback sync failed.'); }
  }

  async function onTimeUpdate() {
    const video = videoRef.current;
    // Only the participant who last took control publishes periodic position updates.
    if (!video || applyingRemote.current || playback?.updated_by_slot !== selfSlot || Date.now() - lastSyncAt.current < 3000) return;
    lastSyncAt.current = Date.now();
    try {
      await sendPlayback({ currentTime: video.currentTime, isPlaying: !video.paused, playbackRate: video.playbackRate });
      setPlayback((previous) => previous ? { ...previous, current_time: video.currentTime, is_playing: !video.paused, playback_rate: video.playbackRate, updated_by_slot: selfSlot, updated_at: new Date().toISOString() } : previous);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Playback sync failed.'); }
  }

  async function sendChat(event: FormEvent) {
    event.preventDefault();
    const body = chatText.trim();
    if (!body) return;
    setChatText(''); setChatError('');
    try {
      const response = await fetch('/api/rooms/' + roomId + '/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body }),
      });
      const result = await response.json() as { message?: ChatMessage; error?: string };
      if (!response.ok || !result.message) throw new Error(result.error || 'Could not send message.');
      setMessages((previous) => [...previous, result.message as ChatMessage].slice(-100));
      chatCursor.current = result.message.created_at;
    } catch (cause) { setChatText(body); setChatError(cause instanceof Error ? cause.message : 'Chat unavailable.'); }
  }

  return (
    <section className="watch-panel" aria-label="Shared watch room">
      <div className="watch-heading"><Play size={16}/><span>SHARED WATCH ROOM</span><span className="watch-live">SYNCED FOR TWO</span></div>
      <div className="watch-screen">
        {playback?.media_url ? <video ref={videoRef} controls playsInline preload="metadata"
          onPlay={() => void syncFromVideo(true)} onPause={() => void syncFromVideo(false)}
          onSeeked={() => void syncFromVideo(Boolean(videoRef.current && !videoRef.current.paused))}
          onRateChange={() => void syncFromVideo(Boolean(videoRef.current && !videoRef.current.paused))}
          onTimeUpdate={() => void onTimeUpdate()} onError={() => { activeMediaPath.current = null; void refresh().catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not refresh media URL.')); }}>{subtitleUrl && <track kind="subtitles" srcLang="en" label="Subtitles" src={subtitleUrl} default />}</video> :
          <div className="watch-empty"><Play size={30}/><b>Your shared screen starts here</b><span>Paste a direct media URL or upload a video/audio file.</span></div>}
      </div>
      <form className="watch-link-form" onSubmit={(event) => void loadUrl(event)}>
        <input aria-label="Direct media URL" value={mediaUrl} onChange={(event) => setMediaUrl(event.target.value)} placeholder="Paste a direct MP4, WebM, or supported HLS URL"/>
        <button type="submit" disabled={busy || !mediaUrl.trim()}><Link2 size={13}/> LOAD LINK</button>
      </form>
      <label className="watch-upload"><Upload size={14}/>{busy ? 'PROCESSING…' : 'UPLOAD PRIVATE MEDIA'}<input type="file" accept="video/mp4,video/webm,video/quicktime,video/ogg,audio/mpeg,audio/mp4,audio/ogg,audio/wav" disabled={busy} onChange={(event) => { void uploadMedia(event.target.files?.[0]); event.currentTarget.value = ''; }}/><span>Up to 50 MB · stored privately in this room</span></label>
      {playback?.media_url && <form className="watch-link-form" onSubmit={(event) => { event.preventDefault(); void sendPlayback({ subtitleUrl: subtitleUrl.trim() || null }).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not set subtitles.")); }}>
        <input aria-label="Subtitle WebVTT URL" value={subtitleUrl} onChange={(event) => setSubtitleUrl(event.target.value)} placeholder="Optional subtitle URL (.vtt)"/>
        <button type="submit">SET SUBTITLES</button>
      </form>}
      {playback?.media_title && <p className="watch-current">NOW SHARED: {playback.media_title}</p>}
      {error && <p className="inline-error" role="alert">{error}</p>}
      <div className="watch-chat">
        <div className="chat-heading"><MessageCircle size={15}/> ROOM CHAT <button type="button" onClick={() => void refreshChat()}><RefreshCw size={12}/> REFRESH</button></div>
        <div className="chat-messages" aria-live="polite">
          {messages.length === 0 ? <p className="chat-empty">Messages between the two of you appear here.</p> : messages.map((message) =>
            <div className={'chat-message ' + (message.sender_slot === selfSlot ? 'mine' : '')} key={message.id}>
              <span>{message.sender_slot === selfSlot ? 'YOU' : 'YOUR PERSON'}</span><p>{message.body}</p>
            </div>)}
        </div>
        <form className="chat-form" onSubmit={(event) => void sendChat(event)}>
          <input aria-label="Chat message" maxLength={2000} value={chatText} onChange={(event) => setChatText(event.target.value)} placeholder="Send a message…"/>
          <button type="submit" disabled={!chatText.trim()}><Send size={14}/></button>
        </form>
        {chatError && <p className="inline-error" role="alert">{chatError}</p>}
      </div>
      <p className="watch-note">Playback sync uses periodic room updates and corrects drift. Direct media files and browser-supported HLS work; DRM-protected streaming services and ordinary webpage links cannot be captured or bypassed.</p>
    </section>
  );
}
