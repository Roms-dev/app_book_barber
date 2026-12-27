alter table public.availability_windows
  add column if not exists location text;

alter table public.appointments
  add column if not exists location text;

create table if not exists public.barber_locations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.owners (user_id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  address text not null check (char_length(trim(address)) between 1 and 300),
  created_at timestamptz not null default now(),
  constraint barber_locations_user_address_unique unique (user_id, address)
);

alter table public.barber_locations enable row level security;
revoke all on public.barber_locations from public, anon, authenticated;
grant select, insert, delete on public.barber_locations to authenticated;

drop policy if exists "Owner can manage saved locations" on public.barber_locations;
create policy "Owner can manage saved locations"
  on public.barber_locations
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
