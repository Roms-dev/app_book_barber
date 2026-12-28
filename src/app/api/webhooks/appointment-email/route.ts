import { timingSafeEqual } from "node:crypto";
import { BARBER_LOGIN_EMAIL } from "@/lib/supabase";

type AppointmentRecord = {
  id: string;
  status: string;
  customer_name: string;
  starts_at: string;
  service: string;
  price_eur: number;
  location: string | null;
};

function isAppointmentRecord(value: unknown): value is AppointmentRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.status === "string" &&
    typeof record.customer_name === "string" &&
    typeof record.starts_at === "string" &&
    typeof record.service === "string" &&
    typeof record.price_eur === "number" &&
    (typeof record.location === "string" || record.location === null)
  );
}

function constantTimeMatch(provided: string | null, expected: string) {
  if (!provided) return false;
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes);
}

export async function POST(request: Request) {
  const webhookSecret = process.env.APPOINTMENT_EMAIL_WEBHOOK_SECRET;
  const resendApiKey = process.env.RESEND_API_KEY;
  const sender = process.env.RESEND_FROM_EMAIL;
  if (!webhookSecret || !resendApiKey || !sender) {
    console.error("Appointment email notification is missing server configuration.");
    return Response.json({ error: "Notification service is not configured." }, { status: 503 });
  }

  if (!constantTimeMatch(request.headers.get("x-appointment-webhook-secret"), webhookSecret)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    !("type" in payload) ||
    !("schema" in payload) ||
    !("table" in payload) ||
    !("record" in payload) ||
    payload.type !== "INSERT" ||
    payload.schema !== "public" ||
    payload.table !== "appointments" ||
    !isAppointmentRecord(payload.record)
  ) {
    return Response.json({ error: "Invalid appointment event." }, { status: 400 });
  }

  const appointment = payload.record;
  if (appointment.status !== "confirmed") {
    return Response.json({ skipped: true });
  }

  const appointmentDate = new Date(appointment.starts_at);
  if (
    !Number.isFinite(appointmentDate.getTime()) ||
    !Number.isInteger(appointment.price_eur) ||
    appointment.price_eur < 0
  ) {
    return Response.json({ error: "Invalid appointment details." }, { status: 400 });
  }

  const formattedDate = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(appointmentDate);
  const formattedTime = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    hour: "2-digit",
    minute: "2-digit",
  }).format(appointmentDate);
  const message = [
    "Un nouveau rendez-vous vient d’être confirmé.",
    "",
    `Client : ${appointment.customer_name}`,
    `Prestation : ${appointment.service}`,
    `Date : ${formattedDate} à ${formattedTime}`,
    `Prix : ${appointment.price_eur} €`,
    ...(appointment.location ? [`Lieu : ${appointment.location}`] : []),
  ].join("\n");

  let emailResponse: Response;
  try {
    emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `appointment-${appointment.id}`,
      },
      body: JSON.stringify({
        from: sender,
        to: [BARBER_LOGIN_EMAIL],
        subject: "Nouveau rendez-vous confirmé — Benjamin",
        text: message,
      }),
    });
  } catch (error) {
    console.error("Appointment email provider request failed:", error);
    return Response.json({ error: "Email provider unavailable." }, { status: 502 });
  }

  if (!emailResponse.ok) {
    console.error("Appointment email provider rejected the message:", emailResponse.status);
    return Response.json({ error: "Email delivery failed." }, { status: 502 });
  }

  return Response.json({ sent: true });
}
