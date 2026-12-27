create table if not exists public.calendar_feed_tokens (
  user_id uuid primary key references public.owners (user_id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

alter table public.calendar_feed_tokens enable row level security;
revoke all on public.calendar_feed_tokens from public, anon, authenticated;

create or replace function public.get_calendar_feed_token()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_token text;
begin
  if not exists (
    select 1 from public.owners where user_id = (select auth.uid())
  ) then
    raise exception 'Accès réservé au coiffeur.';
  end if;

  select token
  into current_token
  from public.calendar_feed_tokens
  where user_id = (select auth.uid());

  return current_token;
end;
$$;

create or replace function public.set_calendar_feed_token(p_token text)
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

  if p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Jeton de calendrier invalide.';
  end if;

  insert into public.calendar_feed_tokens (user_id, token)
  values ((select auth.uid()), p_token)
  on conflict (user_id) do update
    set token = excluded.token, created_at = now();
end;
$$;

create or replace function public.get_calendar_feed_events(p_token text)
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  customer_name text,
  service text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1
    from public.calendar_feed_tokens
    where token = p_token
  ) then
    raise exception 'Calendrier non autorisé.';
  end if;

  return query
  select
    appointment.id,
    appointment.starts_at,
    appointment.ends_at,
    appointment.customer_name,
    appointment.service
  from public.appointments appointment
  where appointment.status = 'confirmed'
    and appointment.starts_at > now()
  order by appointment.starts_at;
end;
$$;

revoke all on function public.get_calendar_feed_token() from public, anon;
revoke all on function public.set_calendar_feed_token(text) from public, anon;
revoke all on function public.get_calendar_feed_events(text) from public;
grant execute on function public.get_calendar_feed_token() to authenticated;
grant execute on function public.set_calendar_feed_token(text) to authenticated;
grant execute on function public.get_calendar_feed_events(text) to anon, authenticated;
