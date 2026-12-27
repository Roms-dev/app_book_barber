alter table public.availability_windows
  add column if not exists location text;

alter table public.appointments
  add column if not exists location text;

create or replace function public.book_appointment(
  p_window_id uuid,
  p_starts_at timestamptz,
  p_service text,
  p_customer_name text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  selected_window public.availability_windows%rowtype;
  duration interval;
  service_price integer;
  created_appointment_id uuid;
begin
  if p_service = 'coupe' then
    duration := interval '30 minutes';
    service_price := 10;
  elsif p_service = 'coupe_barbe' then
    duration := interval '45 minutes';
    service_price := 15;
  else
    raise exception 'Prestation inconnue.';
  end if;

  if char_length(trim(coalesce(p_customer_name, ''))) not between 2 and 80 then
    raise exception 'Nom invalide.';
  end if;

  perform pg_advisory_xact_lock(94812, 1);

  select *
  into selected_window
  from public.availability_windows
  where id = p_window_id
  for update;

  if not found
    or p_starts_at <= now()
    or p_starts_at < selected_window.starts_at
    or p_starts_at + duration > selected_window.ends_at
    or mod(extract(epoch from (p_starts_at - selected_window.starts_at))::bigint, 1800) <> 0 then
    raise exception 'Ce créneau n''est plus disponible.';
  end if;

  if exists (
    select 1
    from public.appointments booked
    where booked.status = 'confirmed'
      and booked.starts_at < p_starts_at + duration
      and booked.ends_at > p_starts_at
  ) then
    raise exception 'Ce créneau n''est plus disponible.';
  end if;

  insert into public.appointments (
    window_id,
    starts_at,
    ends_at,
    service,
    price_eur,
    customer_name,
    location
  )
  values (
    selected_window.id,
    p_starts_at,
    p_starts_at + duration,
    p_service,
    service_price,
    trim(p_customer_name),
    selected_window.location
  )
  returning id into created_appointment_id;

  return created_appointment_id;
end;
$$;

drop function if exists public.get_public_appointment_calendar_event(uuid);

create function public.get_public_appointment_calendar_event(p_appointment_id uuid)
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  customer_name text,
  service text,
  price_eur integer,
  location text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    appointment.id,
    appointment.starts_at,
    appointment.ends_at,
    appointment.customer_name,
    appointment.service,
    appointment.price_eur,
    appointment.location
  from public.appointments appointment
  where appointment.id = p_appointment_id
    and appointment.status = 'confirmed';
$$;

drop function if exists public.get_calendar_feed_events(text);

create function public.get_calendar_feed_events(p_token text)
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  customer_name text,
  service text,
  location text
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
    appointment.service,
    appointment.location
  from public.appointments appointment
  where appointment.status = 'confirmed'
    and appointment.starts_at > now()
  order by appointment.starts_at;
end;
$$;

revoke all on function public.get_public_appointment_calendar_event(uuid) from public;
revoke all on function public.get_calendar_feed_events(text) from public;
grant execute on function public.get_public_appointment_calendar_event(uuid) to anon, authenticated;
grant execute on function public.get_calendar_feed_events(text) to anon, authenticated;
