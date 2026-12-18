-- Ephemeral, room-scoped WebRTC signaling. Clients never access this table directly.
create table if not exists public.room_rtc_signals (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  from_slot smallint not null check (from_slot in (1, 2)),
  to_slot smallint not null check (to_slot in (1, 2)),
  signal_type text not null check (signal_type in ('offer', 'answer', 'candidate')),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  constraint rtc_signal_distinct_slots check (from_slot <> to_slot)
);
create index if not exists room_rtc_signals_delivery_idx
  on public.room_rtc_signals (room_id, to_slot, created_at);
alter table public.room_rtc_signals enable row level security;
revoke all on public.room_rtc_signals from anon, authenticated, public;
grant all on public.room_rtc_signals to service_role;
