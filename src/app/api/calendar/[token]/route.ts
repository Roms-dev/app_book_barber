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
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) {
    return new Response("Not found", { status: 404 });
  }

  const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: appointments, error } = await supabase.rpc("get_calendar_feed_events", {
    p_token: token,
  });

  if (error) {
    const invalidToken = error.message.includes("Calendrier non autorisé");
    if (!invalidToken) console.error("iCloud calendar feed query failed:", error.message);
    return new Response(invalidToken ? "Not found" : "Calendar temporarily unavailable", {
      status: invalidToken ? 404 : 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const now = new Date().toISOString();
  const events = appointments.map((appointment) => {
    return [
      "BEGIN:VEVENT",
      `UID:${appointment.id}@reservation-benjamin`,
      `DTSTAMP:${calendarTimestamp(now)}`,
      `DTSTART:${calendarTimestamp(appointment.starts_at)}`,
      `DTEND:${calendarTimestamp(appointment.ends_at)}`,
      `SUMMARY:${escapeCalendarText(`RDV Coiffeur - ${appointment.customer_name}`)}`,
      ...(appointment.location ? [`LOCATION:${escapeCalendarText(appointment.location)}`] : []),
      "END:VEVENT",
    ].join("\r\n");
  });

  const content = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Benjamin//Reservation//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Rendez-vous Benjamin",
    "X-PUBLISHED-TTL:PT1H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");

  return new Response(content, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "Content-Disposition": 'inline; filename="rendez-vous-benjamin.ics"',
    },
  });
}
