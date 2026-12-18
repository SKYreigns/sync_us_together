-- Fix ambiguous output-column references in the room presence RPC.
-- In RETURNS TABLE functions, output names are PL/pgSQL variables. Always
-- qualify table columns that share those names.
create or replace function public.get_private_room_presence(
  p_room_id uuid,
  p_token_hash text
)
returns table(
  slot smallint,
  display_name text,
  is_online boolean,
  last_seen_at timestamptz
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
begin
  if not exists (
    select 1
      from public.room_participants as member
      join public.rooms as room on room.id = member.room_id
     where member.room_id = p_room_id
       and member.token_hash = p_token_hash
       and member.left_at is null
       and member.last_seen_at >= now() - interval '90 seconds'
       and room.expires_at > now()
       and room.status <> 'ended'
  ) then
    raise exception 'not_a_room_member';
  end if;

  update public.rooms as room
     set status = case
       when (
         select count(*)
           from public.room_participants as participant
          where participant.room_id = p_room_id
            and participant.left_at is null
            and participant.last_seen_at >= now() - interval '90 seconds'
       ) >= 2
       then 'active' else 'waiting' end
   where room.id = p_room_id
     and room.expires_at > now()
     and room.status <> 'ended';

  return query
    select participant.slot,
           participant.display_name,
           (participant.left_at is null
             and participant.last_seen_at >= now() - interval '90 seconds') as is_online,
           participant.last_seen_at
      from public.room_participants as participant
     where participant.room_id = p_room_id
       and participant.left_at is null
     order by participant.slot;
end;
$function$;

revoke all on function public.get_private_room_presence(uuid, text) from public, anon, authenticated;
grant execute on function public.get_private_room_presence(uuid, text) to service_role;
