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

function wrapBase64(value: string) {
  return value.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

export async function POST(request: Request) {
  const webhookSecret = process.env.APPOINTMENT_EMAIL_WEBHOOK_SECRET;
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
  const sender = process.env.GMAIL_SENDER_EMAIL;
  if (!webhookSecret || !clientId || !clientSecret || !refreshToken || !sender) {
    console.error("Appointment email notification is missing server configuration.");
    return Response.json({ error: "Notification service is not configured." }, { status: 503 });
  }

  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(sender)) {
    console.error("Appointment email sender address is invalid.");
    return Response.json({ error: "Notification sender is not configured correctly." }, { status: 503 });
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

  let tokenResponse: Response;
  try {
    tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
  } catch (error) {
    console.error("Gmail OAuth token request failed:", error);
    return Response.json({ error: "Email authorization service unavailable." }, { status: 502 });
  }

  if (!tokenResponse.ok) {
    console.error("Gmail OAuth rejected the token request:", tokenResponse.status);
    return Response.json({ error: "Email delivery failed." }, { status: 502 });
  }

  let tokenPayload: unknown;
  try {
    tokenPayload = await tokenResponse.json();
  } catch {
    console.error("Gmail OAuth returned an invalid token response.");
    return Response.json({ error: "Email authorization failed." }, { status: 502 });
  }
  if (!tokenPayload || typeof tokenPayload !== "object" || !("access_token" in tokenPayload) || typeof tokenPayload.access_token !== "string") {
    console.error("Gmail OAuth response did not contain an access token.");
    return Response.json({ error: "Email authorization failed." }, { status: 502 });
  }

  const mimeMessage = [
    `From: Benjamin <${sender}>`,
    `To: ${BARBER_LOGIN_EMAIL}`,
    "Subject: Nouveau rendez-vous confirmé - Benjamin",
    `Message-ID: <appointment-${appointment.id}@reservation-benjamin>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(Buffer.from(message, "utf8").toString("base64")),
  ].join("\r\n");
  const rawMessage = Buffer.from(mimeMessage, "utf8").toString("base64url");

  let emailResponse: Response;
  try {
    emailResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenPayload.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: rawMessage }),
    });
  } catch (error) {
    console.error("Gmail message request failed:", error);
    return Response.json({ error: "Email provider unavailable." }, { status: 502 });
  }

  if (!emailResponse.ok) {
    console.error("Gmail rejected the appointment notification:", emailResponse.status);
    return Response.json({ error: "Email delivery failed." }, { status: 502 });
  }

  return Response.json({ sent: true });
}
