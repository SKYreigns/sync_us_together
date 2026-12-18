# Implementation report — foundation stabilization

Date: 2026-12-18

## Implemented

- Next.js App Router application scaffold with strict TypeScript.
- Responsive landing page and visual system.
- Server-side Supabase room-creation API.
- PostgreSQL migration for private room records and UUID generation.
- Follow-up migration hardening the room-creation function to use invoker permissions.
- Room route checks for an existing, unexpired room.
- Room-scoped guest tokens are stored in HttpOnly cookies; only SHA-256 token hashes are stored in the database.
- Postgres row locking serializes membership allocation and enforces a maximum of two active participants.
- Guest presence is refreshed by heartbeat requests and displayed using five-second polling; disconnected seats expire after 90 seconds, and explicit leave releases a seat immediately.
- Environment template and corrected setup instructions.
- GitHub Actions quality workflow for install, typecheck, lint, and production build.

## Not implemented

WebRTC peer connection, camera/microphone transmission, TURN relay, synchronized media player, file upload, screen sharing, chat, durable rate limiting, and automatic room expiry cleanup are not included. Presence currently uses HTTP polling rather than Supabase Realtime push. No two-device or real-network test has been performed.

## Required external setup

- Supabase project and environment keys.
- Apply migrations 0001, 0002, and 0003 in order to an existing project.
- TURN provider/server for reliable WebRTC across NATs and restrictive networks.
- Storage bucket and resumable upload policy in a later phase.
- Deployment target and production environment variables.
