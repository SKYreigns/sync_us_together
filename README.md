# TWOGETHER

A private watch-together application for two people. This repository currently contains the project foundation, landing page, room-creation API, and database schema. WebRTC, playback synchronization, uploads, and screen sharing are separate future milestones and are not yet implemented.

## Requirements

- Node.js 20.9+
- npm
- A Supabase project

## Run locally

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000. The landing page can render without Supabase credentials, but creating or opening a room requires a configured Supabase project and the migrations below.

## Supabase setup

1. Create a Supabase project.
2. In the Supabase SQL Editor, run `supabase/migrations/0001_private_rooms.sql`.
3. Then run `supabase/migrations/0002_room_function_security.sql`.
4. Copy the Project URL and publishable (or legacy anon) key into the matching variables in `.env.local`.
5. Copy the service-role secret into `SUPABASE_SECRET_KEY`. This variable is server-only. Never prefix it with `NEXT_PUBLIC_`, expose it to the browser, or commit it.
6. Restart the development server.

The API uses the service-role secret only on the server. The public browser client does not have direct table access. The SQL function is granted only to `service_role`.

## Environment variables

See `.env.example`. The example contains placeholders, not working credentials. Do not commit `.env.local` or paste service-role secrets into source files, issues, or chat.

## Current implementation status

- [x] Next.js App Router + strict TypeScript foundation
- [x] Responsive landing page and visual system
- [x] Create-room API endpoint with server-side Supabase access
- [x] PostgreSQL room table and UUID generation function
- [x] Room route checks that a room exists and has not expired
- [x] Environment template and setup documentation
- [ ] Guest identity, room membership, and enforced two-person capacity
- [ ] WebRTC signaling, camera, microphone, and TURN fallback
- [ ] Synchronized player and drift correction
- [ ] Direct media/HLS playback and subtitle support
- [ ] Resumable private uploads
- [ ] Screen capture and screen-share audio
- [ ] Chat, reconnect recovery, and two-device testing
- [ ] Durable API rate limiting and automated room cleanup

Do not deploy this foundation as a completed watch-together product. A valid room record is not yet a live session, and room membership/capacity are not yet enforced.

## Scripts

```bash
npm run dev
npm run typecheck
npm run lint
npm run build
```

## Privacy and media limitations

The application must not bypass DRM, paywalls, authentication, or provider embedding restrictions. Protected streaming services should be watched through a supported browser screen-sharing workflow where platform rules permit it. Screen-capture audio availability varies by browser and device. WebRTC requires a TURN service for reliable connections across restrictive networks and must be tested on independent devices and networks.
