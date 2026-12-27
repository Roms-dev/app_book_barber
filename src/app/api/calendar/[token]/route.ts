import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

function escapeCalendarText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function calendarTimestamp(value: string) {
  return new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function isValidToken(candidate: string, expected: string) {
  const candidateBuffer = Buffer.from(candidate);
  const expectedBuffer = Buffer.from(expected);
  return candidateBuffer.length === expectedBuffer.length && timingSafeEqual(candidateBuffer, expectedBuffer);
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const feedToken = process.env.CALENDAR_FEED_TOKEN;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!feedToken || !supabaseUrl || !serviceRoleKey) {
    return new Response("Le flux calendrier n’est pas configuré.", { status: 503 });
  }

  if (!isValidToken(token, feedToken)) {
    return new Response("Introuvable.", { status: 404 });
  }

  const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const now = new Date();
  const until = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000);
  const { data: appointments, error } = await supabase
    .from("appointments")
    .select("id,starts_at,ends_at,service,price_eur,customer_name,customer_phone")
    .eq("status", "confirmed")
    .gte("starts_at", now.toISOString())
    .lt("starts_at", until.toISOString())
    .order("starts_at", { ascending: true });

  if (error) {
    console.error("Unable to read appointments for the private calendar feed.", error);
    return new Response("Impossible de charger le calendrier.", { status: 500 });
  }

  const events = (appointments ?? []).flatMap((appointment) => {
    const serviceName = appointment.service === "coupe" ? "Coupe" : "Coupe + barbe";
    const description = [
      `Client : ${appointment.customer_name}`,
      `Téléphone : ${appointment.customer_phone}`,
      `Prestation : ${serviceName} — ${appointment.price_eur} € (espèces)`,
    ].join("\n");
    return [
      "BEGIN:VEVENT",
      `UID:${appointment.id}@reservation-benjamin`,
      `DTSTAMP:${calendarTimestamp(now.toISOString())}`,
      `DTSTART:${calendarTimestamp(appointment.starts_at)}`,
      `DTEND:${calendarTimestamp(appointment.ends_at)}`,
      `SUMMARY:${escapeCalendarText(`Rendez-vous — ${serviceName}`)}`,
      `DESCRIPTION:${escapeCalendarText(description)}`,
      "CLASS:PRIVATE",
      "BEGIN:VALARM",
      "TRIGGER:-PT1H",
      "ACTION:DISPLAY",
      "DESCRIPTION:Rendez-vous dans une heure",
      "END:VALARM",
      "END:VEVENT",
    ];
  });

  const calendar = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Benjamin//Reservation//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Benjamin - Rendez-vous",
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");

  return new Response(calendar, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="rendez-vous-benjamin.ics"',
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}
