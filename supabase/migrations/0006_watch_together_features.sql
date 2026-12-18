-- Shared watch state, private chat, and private media storage for TWOGETHER.
create table if not exists public.room_playback_state (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  media_path text,
  media_title text,
  media_kind text not null default 'url' check (media_kind in ('url','upload')),
  current_time double precision not null default 0 check (current_time >= 0),
  is_playing boolean not null default false,
  playback_rate double precision not null default 1 check (playback_rate between 0.5 and 2),
  updated_by_slot smallint check (updated_by_slot in (1,2)),
  updated_at timestamptz not null default now()
);
create table if not exists public.room_chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender_slot smallint not null check (sender_slot in (1,2)),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists room_chat_delivery_idx
  on public.room_chat_messages(room_id, created_at desc);
alter table public.room_playback_state enable row level security;
alter table public.room_chat_messages enable row level security;
revoke all on public.room_playback_state, public.room_chat_messages from public, anon, authenticated;
grant all on public.room_playback_state, public.room_chat_messages to service_role;

-- Private bucket. Only server-side service_role routes may access room media.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('room-media', 'room-media', false, 524288000,
  array['video/mp4','video/webm','video/quicktime','video/ogg','audio/mpeg','audio/mp4','audio/ogg','audio/wav'])
on conflict (id) do update set
  public = false,
  file_size_limit = 524288000,
  allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "No direct room media access" on storage.objects;

alter table public.room_playback_state add column if not exists subtitle_url text;
