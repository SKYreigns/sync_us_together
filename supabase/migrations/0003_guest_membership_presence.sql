-- TWOGETHER guest membership and presence.
-- Membership is mediated by server-only RPCs using the service_role key.
create table if not exists public.room_participants (
  room_id uuid not null references public.rooms(id) on delete cascade,
  slot smallint not null check (slot in (1, 2)),
  token_hash text not null,
  display_name text not null default 'Guest',
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (room_id, slot),
  unique (room_id, token_hash)
);

create index if not exists room_participants_presence_idx
  on public.room_participants (room_id, last_seen_at)
  where left_at is null;

alter table public.room_participants enable row level security;
revoke all on public.room_participants from anon, authenticated;
grant all on public.room_participants to service_role;

create or replace function public.join_private_room(
  p_room_id uuid,
  p_token_hash text,
  p_display_name text default 'Guest'
)
returns smallint
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_slot smallint;
  v_name text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_guest_token';
  end if;

  v_name := left(coalesce(nullif(trim(p_display_name), ''), 'Guest'), 32);

  -- Serialize joins for a room so two concurrent requests cannot claim the same seat.
  perform 1 from public.rooms
   where id = p_room_id and expires_at > now() and status <> 'ended'
   for update;
  if not found then
    raise exception 'room_unavailable';
  end if;

  -- A participant is considered disconnected after 90 seconds without a heartbeat.
  delete from public.room_participants
   where room_id = p_room_id
     and ((left_at is null and last_seen_at < now() - interval '90 seconds')
       or (left_at is not null and left_at < now() - interval '5 minutes'));

  select slot into v_slot
    from public.room_participants
   where room_id = p_room_id and token_hash = p_token_hash;

  if found then
    update public.room_participants
       set last_seen_at = now(), left_at = null
     where room_id = p_room_id and token_hash = p_token_hash;
  else
    select slots.slot_candidate::smallint into v_slot
      from generate_series(1, 2) as slots(slot_candidate)
     where not exists (
       select 1 from public.room_participants p
        where p.room_id = p_room_id and p.slot = slots.slot_candidate
     )
     order by slots.slot_candidate
     limit 1;

    if v_slot is null then
      raise exception 'room_full';
    end if;

    insert into public.room_participants(room_id, slot, token_hash, display_name)
    values (p_room_id, v_slot, p_token_hash, v_name);
  end if;

  update public.rooms
     set status = case
       when (select count(*) from public.room_participants
              where room_id = p_room_id and left_at is null
                and last_seen_at >= now() - interval '90 seconds') >= 2
       then 'active' else 'waiting' end,
         last_active_at = now()
   where id = p_room_id;

  return v_slot;
end;
$$;

create or replace function public.heartbeat_private_room(
  p_room_id uuid,
  p_token_hash text
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  -- Use the same room-first lock order as join/leave to avoid deadlocks.
  perform 1 from public.rooms
   where id = p_room_id and expires_at > now() and status <> 'ended'
   for update;
  if not found then
    return false;
  end if;

  update public.room_participants
     set last_seen_at = now()
   where room_id = p_room_id
     and token_hash = p_token_hash
     and left_at is null
     and last_seen_at >= now() - interval '90 seconds'
     and exists (
       select 1 from public.rooms r
        where r.id = p_room_id and r.expires_at > now() and r.status <> 'ended'
     );
  get diagnostics v_updated = row_count;

  if v_updated > 0 then
    update public.rooms set last_active_at = now()
     where id = p_room_id and expires_at > now() and status <> 'ended';
  end if;
  return v_updated > 0;
end;
$$;

create or replace function public.leave_private_room(
  p_room_id uuid,
  p_token_hash text
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  -- Keep the lock order consistent with join and heartbeat.
  perform 1 from public.rooms where id = p_room_id for update;
  if not found then
    return false;
  end if;

  delete from public.room_participants
   where room_id = p_room_id and token_hash = p_token_hash;
  get diagnostics v_updated = row_count;

  update public.rooms
     set status = case
       when (select count(*) from public.room_participants
              where room_id = p_room_id and left_at is null
                and last_seen_at >= now() - interval '90 seconds') >= 2
       then 'active' else 'waiting' end,
         last_active_at = now()
   where id = p_room_id and status <> 'ended';

  return v_updated > 0;
end;
$$;

create or replace function public.get_private_room_presence(
  p_room_id uuid,
  p_token_hash text
)
returns table(slot smallint, display_name text, is_online boolean, last_seen_at timestamptz)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.room_participants p
    join public.rooms r on r.id = p.room_id
     where p.room_id = p_room_id and p.token_hash = p_token_hash
       and p.left_at is null and p.last_seen_at >= now() - interval '90 seconds'
       and r.expires_at > now() and r.status <> 'ended'
  ) then
    raise exception 'not_a_room_member';
  end if;

  update public.rooms
     set status = case
       when (select count(*) from public.room_participants
              where room_id = p_room_id and left_at is null
                and last_seen_at >= now() - interval '90 seconds') >= 2
       then 'active' else 'waiting' end
   where id = p_room_id and expires_at > now() and status <> 'ended';

  return query
    select p.slot, p.display_name,
           (p.left_at is null and p.last_seen_at >= now() - interval '90 seconds') as is_online,
           p.last_seen_at
      from public.room_participants p
     where p.room_id = p_room_id and p.left_at is null
     order by p.slot;
end;
$$;

revoke all on function public.join_private_room(uuid, text, text) from public, anon, authenticated;
revoke all on function public.heartbeat_private_room(uuid, text) from public, anon, authenticated;
revoke all on function public.leave_private_room(uuid, text) from public, anon, authenticated;
revoke all on function public.get_private_room_presence(uuid, text) from public, anon, authenticated;
grant execute on function public.join_private_room(uuid, text, text) to service_role;
grant execute on function public.heartbeat_private_room(uuid, text) to service_role;
grant execute on function public.leave_private_room(uuid, text) to service_role;
grant execute on function public.get_private_room_presence(uuid, text) to service_role;
