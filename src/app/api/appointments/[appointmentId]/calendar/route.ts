import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase";

function escapeCalendarText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function calendarTimestamp(value: string) {
  return new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ appointmentId: string }> },
) {
  const { appointmentId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(appointmentId)) {
    return new Response("Rendez-vous introuvable.", { status: 404 });
  }

  const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: events, error } = await supabase.rpc("get_public_appointment_calendar_event", {
    p_appointment_id: appointmentId,
  });

  if (error) {
    console.error("Single-event calendar request failed:", error.message);
    return new Response("Calendrier temporairement indisponible.", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const appointment = events[0];
  if (!appointment) {
    return new Response("Rendez-vous introuvable ou annulé.", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const content = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Benjamin//Reservation//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${appointment.id}@reservation-benjamin`,
    `DTSTAMP:${calendarTimestamp(new Date().toISOString())}`,
    `DTSTART:${calendarTimestamp(appointment.starts_at)}`,
    `DTEND:${calendarTimestamp(appointment.ends_at)}`,
    `SUMMARY:${escapeCalendarText("RDV Coiffeur - Benjamin - leon blum")}`,
    ...(appointment.location ? [`LOCATION:${escapeCalendarText(appointment.location)}`] : []),
    `DESCRIPTION:${escapeCalendarText(`${appointment.customer_name}\n${appointment.price_eur} € en espèces`)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    "DESCRIPTION:Rendez-vous dans une heure",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");

  return new Response(content, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="rendez-vous-benjamin.ics"',
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
