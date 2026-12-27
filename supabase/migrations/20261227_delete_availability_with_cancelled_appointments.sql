create or replace function public.delete_availability_window(p_window_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.owners where user_id = (select auth.uid())
  ) then
    raise exception 'Accès réservé au coiffeur.';
  end if;

  perform pg_advisory_xact_lock(94812, 1);

  if not exists (
    select 1 from public.availability_windows where id = p_window_id
  ) then
    raise exception 'Cette disponibilité n’existe plus.';
  end if;

  if exists (
    select 1
    from public.appointments
    where window_id = p_window_id
      and status = 'confirmed'
  ) then
    raise exception 'Cette plage contient un rendez-vous confirmé.';
  end if;

  delete from public.appointments
  where window_id = p_window_id
    and status = 'cancelled';

  delete from public.availability_windows
  where id = p_window_id;
end;
$$;

revoke all on function public.delete_availability_window(uuid) from public, anon;
grant execute on function public.delete_availability_window(uuid) to authenticated;
