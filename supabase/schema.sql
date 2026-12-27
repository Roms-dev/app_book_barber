create table if not exists public.owners (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.availability_windows (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text,
  created_at timestamptz not null default now(),
  constraint availability_window_order check (ends_at > starts_at)
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  window_id uuid not null references public.availability_windows (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  service text not null,
  price_eur integer not null check (price_eur between 1 and 1000),
  customer_name text not null check (char_length(customer_name) between 2 and 80),
  customer_phone text check (customer_phone is null or char_length(customer_phone) between 6 and 30),
  location text,
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint appointment_order check (ends_at > starts_at)
);

alter table public.availability_windows add column if not exists location text;
alter table public.appointments add column if not exists location text;

create table if not exists public.calendar_feed_tokens (
  user_id uuid primary key references public.owners (user_id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.barber_locations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.owners (user_id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  address text not null check (char_length(trim(address)) between 1 and 300),
  created_at timestamptz not null default now(),
  constraint barber_locations_user_address_unique unique (user_id, address)
);

create table if not exists public.barber_services (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.owners (user_id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  price_eur integer not null check (price_eur between 1 and 1000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint barber_services_user_name_unique unique (user_id, name)
);

insert into public.barber_services (user_id, name, price_eur)
select owner_record.user_id, service.name, service.price_eur
from public.owners as owner_record
cross join (
  values ('Coupe'::text, 10), ('Coupe + barbe'::text, 15)
) as service(name, price_eur)
on conflict (user_id, name) do nothing;

alter table public.appointments
  drop constraint if exists appointments_service_check;
alter table public.appointments
  drop constraint if exists appointments_price_eur_check;
alter table public.appointments
  drop constraint if exists appointments_price_eur_range_check;
alter table public.appointments
  add constraint appointments_price_eur_range_check check (price_eur between 1 and 1000);

update public.appointments
set service = case service
  when 'coupe' then 'Coupe'
  when 'coupe_barbe' then 'Coupe + barbe'
  else service
end;

alter table public.appointments
  alter column customer_phone drop not null;

alter table public.calendar_feed_tokens enable row level security;
revoke all on public.calendar_feed_tokens from public, anon, authenticated;
alter table public.barber_locations enable row level security;
revoke all on public.barber_locations from public, anon, authenticated;
grant select, insert, delete on public.barber_locations to authenticated;
alter table public.barber_services enable row level security;
revoke all on public.barber_services from public, anon, authenticated;
grant select on public.barber_services to anon, authenticated;
grant insert, update, delete on public.barber_services to authenticated;

create index if not exists availability_windows_starts_at_idx
  on public.availability_windows (starts_at);
create index if not exists appointments_window_start_idx
  on public.appointments (window_id, starts_at);
create index if not exists appointments_starts_at_idx
  on public.appointments (starts_at)
  where status = 'confirmed';

alter table public.owners enable row level security;
alter table public.availability_windows enable row level security;
alter table public.appointments enable row level security;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.owners
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to anon, authenticated;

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

drop function if exists public.get_calendar_feed_events(text);

create or replace function public.get_calendar_feed_events(p_token text)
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

revoke all on function public.get_calendar_feed_token() from public, anon;
revoke all on function public.set_calendar_feed_token(text) from public, anon;
revoke all on function public.get_calendar_feed_events(text) from public;
revoke all on function public.delete_availability_window(uuid) from public, anon;
grant execute on function public.get_calendar_feed_token() to authenticated;
grant execute on function public.set_calendar_feed_token(text) to authenticated;
grant execute on function public.get_calendar_feed_events(text) to anon, authenticated;
grant execute on function public.delete_availability_window(uuid) to authenticated;

drop policy if exists "Owner can manage saved locations" on public.barber_locations;
create policy "Owner can manage saved locations"
  on public.barber_locations
  for all
  to authenticated
  using (user_id = (select auth.uid()) and public.is_owner())
  with check (user_id = (select auth.uid()) and public.is_owner());

drop policy if exists "Public can read active barber services" on public.barber_services;
create policy "Public can read active barber services"
  on public.barber_services
  for select
  to anon, authenticated
  using (is_active or public.is_owner());

drop policy if exists "Owner can manage barber services" on public.barber_services;
create policy "Owner can manage barber services"
  on public.barber_services
  for all
  to authenticated
  using (user_id = (select auth.uid()) and public.is_owner())
  with check (user_id = (select auth.uid()) and public.is_owner());

insert into public.barber_locations (user_id, name, address)
select owner_record.user_id, legacy.address, legacy.address
from public.owners as owner_record
cross join (
  select distinct trim(location) as address
  from public.availability_windows
  where nullif(trim(location), '') is not null
) legacy
on conflict (user_id, address) do nothing;

drop policy if exists "Public can read future availability" on public.availability_windows;
create policy "Public can read future availability"
  on public.availability_windows
  for select
  to anon, authenticated
  using (ends_at > now() or public.is_owner());

drop policy if exists "Owner can manage availability" on public.availability_windows;
create policy "Owner can manage availability"
  on public.availability_windows
  for all
  to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists "Owner can read appointments" on public.appointments;
create policy "Owner can read appointments"
  on public.appointments
  for select
  to authenticated
  using (public.is_owner());

drop policy if exists "Owner can update appointments" on public.appointments;
create policy "Owner can update appointments"
  on public.appointments
  for update
  to authenticated
  using (public.is_owner())
  with check (public.is_owner());

create or replace function public.prevent_overlapping_availability()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(94812, 1);

  if exists (
    select 1
    from public.availability_windows existing
    where existing.id is distinct from new.id
      and existing.starts_at < new.ends_at
      and existing.ends_at > new.starts_at
  ) then
    raise exception 'Cette plage chevauche une autre disponibilité.';
  end if;

  if tg_op = 'UPDATE' and exists (
    select 1
    from public.appointments booked
    where booked.window_id = old.id
      and booked.status = 'confirmed'
      and (booked.starts_at < new.starts_at or booked.ends_at > new.ends_at)
  ) then
    raise exception 'Cette plage contient déjà un rendez-vous confirmé.';
  end if;

  return new;
end;
$$;

drop trigger if exists availability_windows_no_overlap on public.availability_windows;
create trigger availability_windows_no_overlap
  before insert or update on public.availability_windows
  for each row execute function public.prevent_overlapping_availability();

create or replace function public.get_available_starts(p_service text)
returns table (window_id uuid, starts_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1
    from public.barber_services service
    where service.id::text = p_service
      and service.is_active
  ) then
    raise exception 'Prestation inconnue ou indisponible.';
  end if;

  return query
  select distinct w.id, generated.slot_start
  from public.availability_windows w
  cross join lateral generate_series(
    w.starts_at,
    w.ends_at - interval '30 minutes',
    interval '30 minutes'
  ) as generated(slot_start)
  where w.ends_at > now()
    and generated.slot_start > now()
    and not exists (
      select 1
      from public.appointments booked
      where booked.status = 'confirmed'
        and booked.starts_at < generated.slot_start + interval '30 minutes'
        and booked.ends_at > generated.slot_start
    )
  order by generated.slot_start;
end;
$$;

drop function if exists public.book_appointment(uuid, timestamptz, text, text, text);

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
  selected_service public.barber_services%rowtype;
  duration interval := interval '30 minutes';
  created_appointment_id uuid;
begin
  select *
  into selected_service
  from public.barber_services
  where id::text = p_service
    and is_active;

  if not found then
    raise exception 'Prestation inconnue ou indisponible.';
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
    selected_service.name,
    selected_service.price_eur,
    trim(p_customer_name),
    selected_window.location
  )
  returning id into created_appointment_id;

  return created_appointment_id;
end;
$$;

drop function if exists public.get_public_appointment_calendar_event(uuid);

create or replace function public.get_public_appointment_calendar_event(p_appointment_id uuid)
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

revoke all on function public.get_available_starts(text) from public;
revoke all on function public.book_appointment(uuid, timestamptz, text, text) from public;
revoke all on function public.get_public_appointment_calendar_event(uuid) from public;
grant execute on function public.get_available_starts(text) to anon, authenticated;
grant execute on function public.book_appointment(uuid, timestamptz, text, text) to anon, authenticated;
grant execute on function public.get_public_appointment_calendar_event(uuid) to anon, authenticated;

grant select on public.availability_windows to anon, authenticated;
grant insert, update, delete on public.availability_windows to authenticated;
grant select, update on public.appointments to authenticated;
