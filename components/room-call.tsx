'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Mic, MicOff, PhoneOff, RefreshCw, Video, MonitorUp } from 'lucide-react';

type Signal = { id: string; type: 'offer' | 'answer' | 'candidate'; payload: RTCSessionDescriptionInit | RTCIceCandidateInit; createdAt: string };
type Device = { deviceId: string; label: string };
type IceConfig = { iceServers: RTCIceServer[]; turnConfigured: boolean };

export function RoomCall({ roomId }: { roomId: string }) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState('Camera and microphone are off');
  const [error, setError] = useState('');
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [remoteOnline, setRemoteOnline] = useState(false);
  const [devices, setDevices] = useState<{ cameras: Device[]; microphones: Device[] }>({ cameras: [], microphones: [] });
  const [cameraId, setCameraId] = useState('');
  const [microphoneId, setMicrophoneId] = useState('');
  const [turnConfigured, setTurnConfigured] = useState(false);
  const [sharingScreen, setSharingScreen] = useState(false);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenAudioContextRef = useRef<AudioContext | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const queuedCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const processedRef = useRef(new Set<string>());
  const cursorRef = useRef(new Date(Date.now() - 10_000).toISOString());
  const selfSlotRef = useRef<1 | 2 | null>(null);
  const remoteOnlineRef = useRef(false);
  const offerBusyRef = useRef(false);
  const restartBusyRef = useRef(false);
  const pollBusyRef = useRef(false);

  useEffect(() => { localStreamRef.current = localStream; if (localVideoRef.current) localVideoRef.current.srcObject = localStream; }, [localStream]);
  useEffect(() => { if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream; }, [remoteStream]);

  const sendSignal = useCallback(async (type: Signal['type'], payload: unknown) => {
    const response = await fetch('/api/rooms/' + roomId + '/rtc', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, payload }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { error?: string } | null;
      throw new Error(result?.error || 'Could not send WebRTC signal.');
    }
  }, [roomId]);

  const ensurePeer = useCallback(() => {
    if (peerRef.current) return peerRef.current;
    const peer = new RTCPeerConnection({ iceServers: iceServersRef.current, iceCandidatePoolSize: 4 });
    peerRef.current = peer;
    for (const track of localStreamRef.current?.getTracks() || []) peer.addTrack(track, localStreamRef.current as MediaStream);
    peer.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      setRemoteStream(stream);
      setStatus('Connected — audio and video are live');
      setError('');
    };
    peer.onicecandidate = (event) => { if (event.candidate) void sendSignal('candidate', event.candidate.toJSON()).catch((cause) => setError(cause instanceof Error ? cause.message : 'ICE candidate delivery failed.')); };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'connected') { setStatus('Connected — audio and video are live'); setError(''); }
      else if (peer.connectionState === 'connecting') setStatus('Connecting to the other person…');
      else if (peer.connectionState === 'disconnected') setStatus('Connection interrupted — attempting recovery…');
      else if (peer.connectionState === 'failed') {
        setStatus('Connection failed — attempting ICE restart…');
        if (selfSlotRef.current === 1 && !restartBusyRef.current) {
          restartBusyRef.current = true;
          void (async () => {
            try {
              peer.restartIce();
              const offer = await peer.createOffer({ iceRestart: true });
              await peer.setLocalDescription(offer);
              await sendSignal('offer', peer.localDescription);
            } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not restart the connection.'); }
            finally { restartBusyRef.current = false; }
          })();
        }
      }
    };
    return peer;
  }, [sendSignal]);

  const answerPendingOffer = useCallback(async () => {
    const peer = peerRef.current;
    if (!peer || !localStreamRef.current || peer.signalingState !== 'have-remote-offer') return;
    try {
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await sendSignal('answer', peer.localDescription);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not answer the call.'); }
  }, [sendSignal]);

  const makeOffer = useCallback(async (iceRestart = false) => {
    if (selfSlotRef.current !== 1 || !remoteOnlineRef.current || !localStreamRef.current || offerBusyRef.current) return;
    const peer = ensurePeer();
    if (peer.signalingState !== 'stable') return;
    offerBusyRef.current = true;
    try {
      const offer = await peer.createOffer(iceRestart ? { iceRestart: true } : undefined);
      await peer.setLocalDescription(offer);
      await sendSignal('offer', peer.localDescription);
      setStatus('Calling the other person…');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not start the call.'); }
    finally { offerBusyRef.current = false; }
  }, [ensurePeer, sendSignal]);

  const startMedia = useCallback(async (nextCameraId?: string, nextMicrophoneId?: string) => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: nextCameraId ? { deviceId: { exact: nextCameraId }, width: { ideal: 1280 }, height: { ideal: 720 } } : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: nextMicrophoneId ? { deviceId: { exact: nextMicrophoneId }, echoCancellation: true, noiseSuppression: true } : { echoCancellation: true, noiseSuppression: true },
      });
      const old = localStreamRef.current;
      localStreamRef.current = stream;
      const peer = peerRef.current;
      if (peer) {
        for (const track of stream.getTracks()) {
          const sender = peer.getSenders().find((item) => item.track?.kind === track.kind);
          if (sender) await sender.replaceTrack(track); else peer.addTrack(track, stream);
        }
      }
      old?.getTracks().forEach((track) => track.stop());
      setLocalStream(stream);
      setCameraOn(true); setMicOn(true);
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices({
        cameras: list.filter((device) => device.kind === 'videoinput').map((device) => ({ deviceId: device.deviceId, label: device.label || 'Camera' })),
        microphones: list.filter((device) => device.kind === 'audioinput').map((device) => ({ deviceId: device.deviceId, label: device.label || 'Microphone' })),
      });
      const camera = stream.getVideoTracks()[0]?.getSettings().deviceId || '';
      const microphone = stream.getAudioTracks()[0]?.getSettings().deviceId || '';
      setCameraId(camera); setMicrophoneId(microphone);
      if (peer?.remoteDescription) await answerPendingOffer();
      else await makeOffer();
      setStatus('Media ready — waiting for peer connection');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not access camera or microphone.';
      setError(message.includes('NotAllowedError') ? 'Camera/microphone permission was denied. Allow access in your browser settings and try again.' : message);
      setStatus('Media unavailable');
    }
  }, [answerPendingOffer, makeOffer]);

  const poll = useCallback(async () => {
    if (pollBusyRef.current) return;
    pollBusyRef.current = true;
    try {
      const presenceResponse = await fetch('/api/rooms/' + roomId, { cache: 'no-store' });
      const presence = await presenceResponse.json().catch(() => null) as { selfSlot?: 1 | 2; participants?: { slot: number; isOnline: boolean }[]; error?: string } | null;
      if (!presenceResponse.ok || !presence?.selfSlot) throw new Error(presence?.error || 'Room membership could not be verified.');
      selfSlotRef.current = presence.selfSlot;
      const online = Boolean(presence.participants?.some((person) => person.slot !== presence.selfSlot && person.isOnline));
      remoteOnlineRef.current = online; setRemoteOnline(online);
      const response = await fetch('/api/rooms/' + roomId + '/rtc?since=' + encodeURIComponent(cursorRef.current), { cache: 'no-store' });
      const result = await response.json().catch(() => null) as { signals?: Signal[]; iceServers?: RTCIceServer[]; turnConfigured?: boolean; error?: string } | null;
      if (!response.ok || !result) throw new Error(result?.error || 'Signaling service is unavailable.');
      if (result.iceServers?.length) iceServersRef.current = result.iceServers;
      setTurnConfigured(Boolean(result.turnConfigured));
      for (const signal of result.signals || []) {
        if (processedRef.current.has(signal.id)) continue;
        processedRef.current.add(signal.id);
        if (signal.createdAt > cursorRef.current) cursorRef.current = signal.createdAt;
        const peer = ensurePeer();
        if (signal.type === 'offer') {
          await peer.setRemoteDescription(signal.payload as RTCSessionDescriptionInit);
          while (queuedCandidatesRef.current.length) await peer.addIceCandidate(queuedCandidatesRef.current.shift() as RTCIceCandidateInit);
          await answerPendingOffer();
        } else if (signal.type === 'answer') {
          await peer.setRemoteDescription(signal.payload as RTCSessionDescriptionInit);
          while (queuedCandidatesRef.current.length) await peer.addIceCandidate(queuedCandidatesRef.current.shift() as RTCIceCandidateInit);
        } else {
          const candidate = signal.payload as RTCIceCandidateInit;
          if (peer.remoteDescription) await peer.addIceCandidate(candidate);
          else queuedCandidatesRef.current.push(candidate);
        }
      }
      if (localStreamRef.current && online && presence.selfSlot === 1 && !peerRef.current) await makeOffer();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not refresh call state.');
    } finally { pollBusyRef.current = false; }
  }, [answerPendingOffer, ensurePeer, makeOffer, roomId]);

  useEffect(() => {
    void poll();
    const timer = window.setInterval(() => { void poll(); }, 1200);
    const recover = () => { if (document.visibilityState === 'visible') void poll(); };
    document.addEventListener('visibilitychange', recover);
    window.addEventListener('online', recover);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', recover); window.removeEventListener('online', recover); };
  }, [poll]);

  useEffect(() => () => {
    peerRef.current?.close(); peerRef.current = null;
    screenStreamRef.current?.getTracks().forEach((track) => track.stop()); screenStreamRef.current = null;
    void screenAudioContextRef.current?.close(); screenAudioContextRef.current = null; setSharingScreen(false);
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function stopScreenShare() {
    const peer = peerRef.current;
    const cameraTrack = localStreamRef.current?.getVideoTracks()[0];
    const microphoneTrack = localStreamRef.current?.getAudioTracks()[0];
    try {
      const videoSender = peer?.getSenders().find((sender) => sender.track?.kind === 'video');
      if (videoSender && cameraTrack) await videoSender.replaceTrack(cameraTrack);
      const audioSender = peer?.getSenders().find((sender) => sender.track?.kind === 'audio');
      if (audioSender && microphoneTrack) await audioSender.replaceTrack(microphoneTrack);
    } finally {
      screenStreamRef.current?.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
      await screenAudioContextRef.current?.close().catch(() => undefined);
      screenAudioContextRef.current = null;
      setSharingScreen(false);
    }
  }

  async function shareScreen() {
    if (!navigator.mediaDevices?.getDisplayMedia) { setError('Screen sharing is not supported by this browser. Try a supported desktop browser.'); return; }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 24, max: 30 } }, audio: true });
      screenStreamRef.current = display;
      const peer = peerRef.current;
      if (!peer) throw new Error('Start the private call before sharing your screen.');
      const videoTrack = display.getVideoTracks()[0];
      const videoSender = peer.getSenders().find((sender) => sender.track?.kind === 'video');
      if (!videoTrack || !videoSender) throw new Error('The call video track is not ready for screen sharing.');
      await videoSender.replaceTrack(videoTrack);
      const displayAudio = display.getAudioTracks()[0];
      const microphone = localStreamRef.current?.getAudioTracks()[0];
      const audioSender = peer.getSenders().find((sender) => sender.track?.kind === 'audio');
      if (displayAudio && microphone && audioSender) {
        const context = new AudioContext(); screenAudioContextRef.current = context;
        const destination = context.createMediaStreamDestination();
        context.createMediaStreamSource(new MediaStream([microphone])).connect(destination);
        context.createMediaStreamSource(new MediaStream([displayAudio])).connect(destination);
        await audioSender.replaceTrack(destination.stream.getAudioTracks()[0]);
      }
      setSharingScreen(true); setError('');
      videoTrack.addEventListener('ended', () => { void stopScreenShare(); }, { once: true });
    } catch (cause) {
      screenStreamRef.current?.getTracks().forEach((track) => track.stop()); screenStreamRef.current = null;
      setError(cause instanceof Error ? cause.message : 'Could not share this screen.');
    }
  }
  function toggleMic() {
    const next = !micOn; localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = next; }); setMicOn(next);
  }
  function toggleCamera() {
    const next = !cameraOn; localStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = next; }); setCameraOn(next);
  }
  async function changeDevice(kind: 'camera' | 'microphone', id: string) {
    const video = kind === 'camera' ? id : cameraId;
    const audio = kind === 'microphone' ? id : microphoneId;
    if (kind === 'camera') setCameraId(id); else setMicrophoneId(id);
    await startMedia(video || undefined, audio || undefined);
  }
  function endCall() {
    peerRef.current?.close(); peerRef.current = null;
    screenStreamRef.current?.getTracks().forEach((track) => track.stop()); screenStreamRef.current = null;
    void screenAudioContextRef.current?.close(); screenAudioContextRef.current = null; setSharingScreen(false);
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null; setLocalStream(null); setRemoteStream(null);
    setStatus('Call ended on this device. Start camera to reconnect.');
    setError('');
  }

  return (
    <section className="call-panel" aria-label="Private video call">
      <div className="call-heading"><Video size={16}/><span>PRIVATE VIDEO CALL</span><span className={'call-presence ' + (remoteOnline ? 'online' : '')}>{remoteOnline ? '2 PARTICIPANTS' : 'WAITING FOR PEER'}</span></div>
      <div className="call-videos">
        <div className="call-video-tile">
          <video ref={remoteVideoRef} autoPlay playsInline className="call-video" />
          {!remoteStream && <div className="video-placeholder"><Video size={25}/><span>Waiting for their video</span></div>}
          <span className="video-label">YOUR PERSON</span>
        </div>
        <div className="call-video-tile local">
          <video ref={localVideoRef} autoPlay muted playsInline className="call-video" />
          {!localStream && <div className="video-placeholder"><Camera size={25}/><span>Your camera is off</span></div>}
          <span className="video-label">YOU</span>
        </div>
      </div>
      <p className="call-status" role="status">{status}</p>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <div className="call-controls">
        {!localStream ? <button type="button" onClick={() => void startMedia()}><Camera size={14}/> ENABLE CAMERA & MIC</button> : <>
          <button type="button" onClick={toggleMic}>{micOn ? <Mic size={14}/> : <MicOff size={14}/>} {micOn ? 'MUTE' : 'UNMUTE'}</button>
          <button type="button" onClick={toggleCamera}>{cameraOn ? <Camera size={14}/> : <CameraOff size={14}/>} {cameraOn ? 'CAMERA OFF' : 'CAMERA ON'}</button>
          <button type="button" onClick={() => void (sharingScreen ? stopScreenShare() : shareScreen())}><MonitorUp size={14}/> {sharingScreen ? "STOP SHARING" : "SHARE SCREEN"}</button>
          <button type="button" className="end-call" onClick={endCall}><PhoneOff size={14}/> END CALL</button>
        </>}
      </div>
      {localStream && <div className="device-selectors">
        {devices.cameras.length > 1 && <label>CAMERA<select value={cameraId} onChange={(event) => void changeDevice('camera', event.target.value)}>{devices.cameras.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select></label>}
        {devices.microphones.length > 1 && <label>MICROPHONE<select value={microphoneId} onChange={(event) => void changeDevice('microphone', event.target.value)}>{devices.microphones.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select></label>}
        <button type="button" onClick={() => void poll()}><RefreshCw size={12}/> RECONNECT</button>
      </div>}
      <p className="turn-note">{turnConfigured ? 'TURN relay configured for restrictive networks.' : 'STUN is enabled. Add TURN credentials in Vercel for reliable connections across mobile data, campus Wi-Fi, and restrictive NATs.'}</p>
    </section>
  );
}
