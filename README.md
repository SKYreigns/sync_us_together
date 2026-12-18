# TWOGETHER

A private two-person room with guest membership, presence, and browser-based WebRTC audio/video calling. Synchronized media playback, uploads, and screen sharing are separate future milestones.

## Requirements

- Node.js 22+
- npm
- A Supabase project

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

Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and server-only `SUPABASE_SECRET_KEY`. Never expose the service-role secret to the browser or commit it.

## TURN configuration

STUN is configured by default. For reliable calls across campus Wi-Fi, mobile networks, symmetric NAT, and restrictive firewalls, configure a TURN provider in Vercel Project Settings → Environment Variables:

- `TURN_URLS`: comma-separated TURN URLs, e.g. `turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349?transport=tcp`
- `TURN_USERNAME`: TURN username
- `TURN_CREDENTIAL`: TURN credential

Use provider-issued, short-lived TURN credentials where possible. These values remain server-side and are returned only to a verified room member when the RTC signaling endpoint is called. Redeploy after changing environment variables. Without TURN, some network pairs will fail to connect even though STUN works.

## Current implementation

- [x] Private room creation and invitation joining
- [x] Room-scoped HttpOnly guest identity and two-seat membership
- [x] Presence and heartbeat recovery
- [x] Authenticated server-mediated WebRTC offer/answer/ICE signaling
- [x] Browser camera and microphone permissions
- [x] Peer-to-peer audio/video tracks
- [x] Microphone mute and camera toggle
- [x] Camera and microphone device selection when multiple devices are available
- [x] Connection-state feedback, ICE restart attempt, and polling recovery on tab/network resume
- [x] Optional TURN relay configuration
- [ ] Real-device and cross-network verification
- [ ] Synchronized player and drift correction
- [ ] Screen sharing and screen-share audio
- [ ] Direct media/HLS playback, subtitles, and private uploads
- [ ] Durable API rate limiting and automated room expiry cleanup

## Two-device verification

Use two independent browsers or devices with the same room invitation:

1. Join the room in both browsers; confirm the presence panel shows 2/2 online.
2. In each browser, press **ENABLE CAMERA & MIC** and grant browser permissions.
3. Confirm each browser displays its local preview and the other participant's video, and verify two-way audio.
4. Mute/unmute and turn the camera off/on; confirm the other participant sees/hears the changes.
5. If multiple cameras or microphones exist, switch devices during the call.
6. Test once on the same Wi-Fi and again with one device on mobile data. The latter is especially important for TURN validation.
7. Background one tab briefly, return to it, and verify the connection recovers. Refresh one side and rejoin if required.

WebRTC media is peer-to-peer; signaling is exchanged through authenticated server API calls and short-lived database rows. The app does not bypass DRM, paywalls, authentication, or provider embedding restrictions. Screen-capture audio support varies by browser and device.

## Scripts

```bash
npm run dev
npm run typecheck
npm run lint
npm run build
```
