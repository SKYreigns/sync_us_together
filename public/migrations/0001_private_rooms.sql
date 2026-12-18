-- TWOGETHER: private two-person room foundation
create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'waiting' check (status in ('waiting','active','ended')),
  created_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '12 hours')
);

alter table public.rooms enable row level security;
-- Room access is mediated by server-side functions in this initial guest-room model.
revoke all on public.rooms from anon, authenticated;

grant usage on schema public to service_role;
grant all on public.rooms to service_role;

create or replace function public.create_private_room()
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare new_room_id uuid;
begin
  insert into public.rooms default values returning id into new_room_id;
  return new_room_id;
end;
$$;
revoke all on function public.create_private_room() from public, anon, authenticated;
grant execute on function public.create_private_room() to service_role;

create index if not exists rooms_expiry_idx on public.rooms (expires_at);
