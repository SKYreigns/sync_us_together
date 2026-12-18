# Implementation report — watch-together feature milestone

Date: 2026-12-18

## Existing foundation

- Next.js App Router application with strict TypeScript.
- Supabase-backed private room creation and expiry checks.
- HttpOnly room-scoped guest tokens; only SHA-256 token hashes are stored.
- Database-serialized two-seat membership and heartbeat-based presence.
- Authenticated server-mediated WebRTC signaling and peer-to-peer camera/microphone tracks.
- Optional TURN relay configuration.

## Added in this milestone (pending CI and real-device verification)

- Shared playback state stored per room, with play/pause, seeking, playback-rate updates, polling, and drift correction.
- Direct HTTP(S) media URLs and private uploaded media.
- Signed Supabase Storage upload URLs and signed private playback URLs.
- Room chat with authenticated message delivery.
- Shared WebVTT subtitle URL.
- Screen sharing by replacing the existing WebRTC video track; captured audio is mixed with the microphone when the browser exposes a display audio track.
- Supabase migration 0006 for playback/chat tables and the private `room-media` bucket.

## Known limitations / not yet verified

- Playback synchronization is periodic, not frame-accurate or realtime push.
- HLS depends on native browser support; arbitrary webpage links and DRM-protected services are not supported.
- Screen capture and system/tab audio support varies by browser and OS; mobile browser support is limited.
- Uploads are limited by the configured 50 MB bucket cap and provider/network limits.
- Chat and playback endpoints currently poll over HTTP; durable rate limiting and automated room-expiry cleanup are not included.
- GitHub Actions CI passed on the feature branch: dependency install, TypeScript typecheck, ESLint, and production build. One pre-existing unused-type lint warning remains in `components/room-call.tsx`.
- No two-device or cross-network verification has been performed for the new watch features.
- Production database migration 0006 must be applied before enabling these features on production.

## Required rollout

1. Review and merge the feature pull request only after CI passes.
2. Apply `supabase/migrations/0006_watch_together_features.sql` in the production Supabase SQL Editor.
3. Confirm the private `room-media` bucket exists.
4. Deploy the merged main branch.
5. Complete the two-device test plan in README, including different networks and screen-capture audio.
