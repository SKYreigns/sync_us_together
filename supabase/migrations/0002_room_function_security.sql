-- Harden the room creation RPC for projects that already ran migration 0001.
-- The API calls this function with the service_role key, which has the table grants.
alter function public.create_private_room() security invoker;
alter function public.create_private_room() set search_path = public, pg_temp;

revoke all on function public.create_private_room() from public, anon, authenticated;
grant execute on function public.create_private_room() to service_role;
