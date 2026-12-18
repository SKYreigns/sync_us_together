# TWOGETHER

A private two-person room with guest membership, presence, browser-based WebRTC calling, synchronized media playback, private uploads, screen sharing, and room chat.

## Requirements

- Node.js 22+
- npm
- A Supabase project with Storage enabled

## Run locally

```bash
cp .env.example .env.local
npm install
npm run dev
```

## Supabase setup

Apply migrations in order in the Supabase SQL Editor:

1. `0001_private_rooms.sql`
2. `0002_room_function_security.sql`
3. `0003_guest_membership_presence.sql`
4. `0004_fix_presence_output_column_ambiguity.sql`
5. `0005_webrtc_signaling.sql`
6. `0006_watch_together_features.sql`

Migration 0006 creates the playback and chat tables and a private `room-media` Storage bucket. The bucket is private; upload and download links are issued only to authenticated room members by server routes.

Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and server-only `SUPABASE_SECRET_KEY`. Never expose the service-role secret to the browser or commit it.

## TURN configuration

STUN is configured by default. For reliable calls across campus Wi-Fi, mobile networks, symmetric NAT, and restrictive firewalls, configure these server-only Vercel environment variables:

- `TURN_URLS`: comma-separated TURN URLs
- `TURN_USERNAME`: provider-issued TURN username
- `TURN_CREDENTIAL`: provider-issued TURN credential

Use provider-issued, short-lived TURN credentials where possible. Redeploy after changing environment variables.

## Room features

- [x] Private room creation and invitation joining
- [x] HttpOnly guest identity, two-seat membership, and presence
- [x] Authenticated server-mediated WebRTC signaling
- [x] Camera/microphone calling, mute, camera toggle, and device selection
- [x] Optional TURN relay configuration
- [x] Screen sharing by replacing the active video track
- [x] Optional shared system/tab audio mixed with the microphone when the browser provides a capture audio track
- [x] Shared playback state, play/pause, seek, playback-rate updates, and periodic drift correction
- [x] Direct HTTP(S) media URLs and browser-native supported media formats
- [x] Private room uploads through Supabase signed upload URLs
- [x] Shared WebVTT subtitle URL
- [x] Two-person room chat

## Important media limitations

TWOGETHER does not bypass DRM, paywalls, authentication, or provider embedding restrictions. A normal webpage URL is not necessarily a playable media URL; use a direct media file URL or a browser-supported HLS stream. HLS playback depends on native browser support in this build. Screen capture and system/tab audio availability vary by browser, operating system, and device. Mobile browsers may not expose screen sharing. The current upload flow supports common MP4, WebM, MOV, Ogg, and audio formats, with an initial 50 MB bucket limit; larger uploads require a higher Supabase project limit and a resumable-upload workflow.

Playback and chat synchronization currently use authenticated HTTP polling, not a low-latency realtime transport. The player periodically corrects drift; it is not frame-accurate synchronization. Private upload links are signed and expire, and the client refreshes them when media loading fails.

## Two-device verification

1. Join the same room from two independent browsers or devices; confirm 2/2 participants.
2. Start camera and microphone on both sides; verify two-way audio/video.
3. Start screen sharing on one side; verify the other side receives the shared screen. Test tab/system audio separately where supported.
4. Load a direct MP4/WebM URL on one side; verify it appears on the other.
5. Test play, pause, seeking, and playback-rate changes from both sides.
6. Upload a small test video; verify both participants can play it.
7. Add a WebVTT subtitle URL; verify subtitles appear on both sides.
8. Send chat messages in both directions.
9. Test one device on mobile data and one on Wi-Fi, then repeat with screen lock/backgrounding and reconnect.

Do not use copyrighted media unless you have the right to access and share it.

## Scripts

```bash
npm run dev
npm run typecheck
npm run lint
npm run build
```
