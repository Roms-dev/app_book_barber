create or replace function public.get_public_appointment_calendar_event(p_appointment_id uuid)
returns table (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  customer_name text,
  service text,
  price_eur integer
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
    appointment.price_eur
  from public.appointments appointment
  where appointment.id = p_appointment_id
    and appointment.status = 'confirmed';
$$;

revoke all on function public.get_public_appointment_calendar_event(uuid) from public;
grant execute on function public.get_public_appointment_calendar_event(uuid) to anon, authenticated;
