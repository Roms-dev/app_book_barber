create table if not exists public.barber_services (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.owners (user_id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  price_eur integer not null check (price_eur between 1 and 1000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint barber_services_user_name_unique unique (user_id, name)
);

alter table public.barber_services enable row level security;
revoke all on public.barber_services from public, anon, authenticated;
grant select on public.barber_services to anon, authenticated;
grant insert, update, delete on public.barber_services to authenticated;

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

insert into public.barber_services (user_id, name, price_eur)
select owner_record.user_id, service.name, service.price_eur
from public.owners as owner_record
cross join (
  values ('Coupe'::text, 10), ('Coupe + barbe'::text, 15)
) as service(name, price_eur)
on conflict (user_id, name) do nothing;

alter table public.appointments
  drop constraint if exists appointments_service_check,
  drop constraint if exists appointments_price_eur_check,
  drop constraint if exists appointments_price_eur_range_check;
alter table public.appointments
  add constraint appointments_price_eur_range_check check (price_eur between 1 and 1000);

update public.appointments
set service = case service
  when 'coupe' then 'Coupe'
  when 'coupe_barbe' then 'Coupe + barbe'
  else service
end;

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

revoke all on function public.get_available_starts(text) from public;
revoke all on function public.book_appointment(uuid, timestamptz, text, text) from public;
grant execute on function public.get_available_starts(text) to anon, authenticated;
grant execute on function public.book_appointment(uuid, timestamptz, text, text) to anon, authenticated;
