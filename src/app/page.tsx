"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import MonthCalendar from "@/components/MonthCalendar";
import { localDateKey } from "@/lib/dates";
import { getSupabaseClient } from "@/lib/supabase";

type Service = "coupe" | "coupe_barbe";
type AvailableSlot = { window_id: string; starts_at: string };
type BookingConfirmation = {
  slot: AvailableSlot;
  service: Service;
  customerName: string;
};

const services: { id: Service; label: string; price: number; duration: number }[] = [
  { id: "coupe", label: "Coupe", price: 10, duration: 30 },
  { id: "coupe_barbe", label: "Coupe + barbe", price: 15, duration: 45 },
];

function dateLabel(value: string, weekday = false) {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: weekday ? "short" : undefined,
    day: "numeric",
    month: weekday ? undefined : "short",
  }).format(new Date(value));
}

function timeLabel(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function escapeCalendarText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function calendarTimestamp(value: string) {
  return new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function createCalendarFile(booking: BookingConfirmation) {
  const selectedService = services.find((item) => item.id === booking.service);
  if (!selectedService) return null;

  const startsAt = new Date(booking.slot.starts_at);
  const endsAt = new Date(startsAt.getTime() + selectedService.duration * 60_000);
  const description = [
    `Client : ${booking.customerName}`,
    `Prestation : ${selectedService.label} — ${selectedService.price} € (espèces)`,
  ].join("\n");
  const content = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Benjamin//Reservation//FR",
    "BEGIN:VEVENT",
    `UID:${crypto.randomUUID()}@reservation-benjamin`,
    `DTSTAMP:${calendarTimestamp(new Date().toISOString())}`,
    `DTSTART:${calendarTimestamp(startsAt.toISOString())}`,
    `DTEND:${calendarTimestamp(endsAt.toISOString())}`,
    `SUMMARY:${escapeCalendarText(`Rendez-vous — ${selectedService.label}`)}`,
    `DESCRIPTION:${escapeCalendarText(description)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    "DESCRIPTION:Rendez-vous dans une heure",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  return new File([content], "rendez-vous-benjamin.ics", { type: "text/calendar" });
}

async function addToCalendar(booking: BookingConfirmation) {
  const file = createCalendarFile(booking);
  if (!file) return "unavailable";

  const shareData = {
    files: [file],
    title: "Rendez-vous chez Benjamin",
    text: "Ajoutez ce rendez-vous à votre calendrier.",
  };

  if (navigator.canShare?.(shareData) && navigator.share) {
    await navigator.share(shareData);
    return "shared";
  }

  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}

export default function Home() {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const [service, setService] = useState<Service>("coupe");
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<AvailableSlot | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);
  const selectedService = services.find((item) => item.id === service)!;
  const slotCounts = slots.reduce<Record<string, number>>((counts, slot) => {
    const date = localDateKey(new Date(slot.starts_at));
    counts[date] = (counts[date] ?? 0) + 1;
    return counts;
  }, {});
  const availableDates = Object.keys(slotCounts);
  const slotsForDate = slots.filter((slot) => localDateKey(new Date(slot.starts_at)) === selectedDate);

  async function handleAddToCalendar() {
    if (!confirmation) return;

    try {
      const result = await addToCalendar(confirmation);
      setMessage(
        result === "shared"
            ? "Si Calendrier n’apparaît pas, choisissez « Enregistrer dans Fichiers », puis ouvrez le fichier .ics enregistré et touchez « Ajouter »."
          : result === "downloaded"
              ? "Ouvrez le fichier .ics téléchargé, puis touchez « Ajouter » dans l’écran d’import Calendrier."
            : "Impossible de préparer le rendez-vous pour le calendrier.",
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage("Impossible d’ouvrir le menu de partage. Réessayez ou utilisez le navigateur Safari sur iPhone.");
    }
  }

  useEffect(() => {
    let active = true;

    async function loadSlots() {
      setLoadingSlots(true);
      setMessage("");
      setSelectedSlot(null);
      if (!supabase) {
        setSlots([]);
        setLoadingSlots(false);
        return;
      }

      const { data, error } = await supabase.rpc("get_available_starts", {
        p_service: service,
      });

      if (!active) return;
      if (error) {
        setMessage("Impossible de charger les créneaux. Vérifiez la configuration Supabase.");
        setSlots([]);
      } else {
        setSlots(data);
        setSelectedDate((current) =>
          data.some((slot) => localDateKey(new Date(slot.starts_at)) === current)
            ? current
            : data[0]
              ? localDateKey(new Date(data[0].starts_at))
              : "",
        );
      }
      setLoadingSlots(false);
    }

    void loadSlots();
    return () => {
      active = false;
    };
  }, [service, supabase]);

  async function handleBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!supabase || !selectedSlot) {
      setMessage("Choisissez un créneau disponible avant de confirmer.");
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.rpc("book_appointment", {
      p_window_id: selectedSlot.window_id,
      p_starts_at: selectedSlot.starts_at,
      p_service: service,
      p_customer_name: customerName.trim(),
    });

    if (error) {
      setMessage(
        error.message.includes("n'est plus disponible")
          ? "Ce créneau vient d’être réservé. Choisissez-en un autre."
          : "La réservation n’a pas abouti. Vérifiez vos informations et réessayez.",
      );
      setSubmitting(false);
      return;
    }

    const booking = { slot: selectedSlot, service, customerName: customerName.trim() };
    setConfirmation(booking);
    setSelectedSlot(null);
    setCustomerName("");
    const { data } = await supabase.rpc("get_available_starts", { p_service: service });
    if (data) setSlots(data);
    setSubmitting(false);
  }

  return (
    <>
      <header className="shell topbar">
        <Link className="brand" href="/" aria-label="Benjamin, accueil">
          <span className="brand-mark">B.</span>
          <span>BENJAMIN</span>
        </Link>
        <a className="nav-link" href="#reservation">Réserver un créneau <span aria-hidden="true">↗</span></a>
      </header>

      <main className="shell">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">Sur rendez-vous · Paiement en espèces</p>
            <h1>Un moment pour vous, simplement.</h1>
            <p>Choisissez votre prestation, trouvez le créneau qui vous convient et réservez en quelques secondes.</p>
            <a className="button button-light" href="#reservation">Choisir mon créneau <span aria-hidden="true">→</span></a>
          </div>
        </section>

        <section className="section" id="reservation">
          <div className="section-heading">
            <h2>Réserver un rendez-vous</h2>
            <p>Les créneaux affichés sont ceux actuellement disponibles. Votre réservation est confirmée dès validation.</p>
          </div>

          <div className="booking-grid">
            <form className="card booking-card" onSubmit={handleBooking}>
              <p className="step-label"><span className="step-number">1</span> Choisissez votre prestation</p>
              <div className="service-options">
                {services.map((item) => (
                  <button
                    className="service-option"
                    type="button"
                    key={item.id}
                    aria-pressed={service === item.id}
                    onClick={() => {
                      setService(item.id);
                      setConfirmation(null);
                    }}
                  >
                    <span className="service-name">{item.label}</span>
                    <span className="service-price">{item.price} €</span>
                  </button>
                ))}
              </div>

              <p className="step-label"><span className="step-number">2</span> Choisissez le jour et l’heure</p>
              {loadingSlots ? (
                <p className="muted-note">Recherche des créneaux disponibles…</p>
              ) : (
                <div className="customer-calendar">
                  <MonthCalendar
                    key={selectedDate || "current-month"}
                    label="Choisir une date de rendez-vous"
                    selectedDate={selectedDate}
                    enabledDates={availableDates}
                    dateCounts={slotCounts}
                    onSelectDate={(date) => {
                      setSelectedDate(date);
                      setSelectedSlot(null);
                      setConfirmation(null);
                    }}
                  />
                  {availableDates.length ? (
                    <div className="calendar-times">
                      <div className="calendar-times-heading">
                        <strong>
                          {new Intl.DateTimeFormat("fr-FR", {
                            weekday: "long",
                            day: "numeric",
                            month: "long",
                          }).format(new Date(`${selectedDate}T12:00:00`))}
                        </strong>
                        <span>Choisissez une heure de début</span>
                      </div>
                      <p className="muted-note" style={{ margin: "0 0 12px" }}>
                        Les départs sont proposés toutes les 30 minutes.
                      </p>
                  <div className="time-list" aria-label="Heures disponibles">
                    {slotsForDate.map((slot) => (
                      <button
                        className="time-option"
                        type="button"
                        key={`${slot.window_id}-${slot.starts_at}`}
                        aria-pressed={selectedSlot?.starts_at === slot.starts_at}
                        onClick={() => {
                          setSelectedSlot(slot);
                          setConfirmation(null);
                        }}
                      >
                        {timeLabel(slot.starts_at)}
                      </button>
                    ))}
                  </div>
                      {!slotsForDate.length && (
                        <p className="muted-note">Sélectionnez un jour marqué en vert pour voir les heures disponibles.</p>
                      )}
                    </div>
                  ) : (
                    <p className="muted-note">
                      Aucun créneau n’est ouvert pour le moment. Les jours disponibles apparaîtront en vert.
                    </p>
                  )}
                </div>
              )}

              <div className="booking-details">
                <p className="step-label"><span className="step-number">3</span> Vos informations</p>
                <div className="field">
                  <label htmlFor="customer-name">Nom et prénom</label>
                  <input
                    id="customer-name"
                    autoComplete="name"
                    maxLength={80}
                    placeholder="Ex. Camille Martin"
                    required
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                  />
                </div>
                <button className="button full-width" type="submit" disabled={!supabase || !selectedSlot || submitting}>
                  {submitting ? "Réservation en cours…" : `Confirmer — ${selectedService.price} €`}
                </button>
                <p className="muted-note" style={{ margin: "-4px 0 0" }}>
                  Votre nom est utilisé uniquement pour identifier ce rendez-vous.
                </p>
              </div>

              {message && <p className="inline-message error" role="status">{message}</p>}
              {confirmation && (
                <div className="confirmation" role="status">
                  <strong>Votre rendez-vous est confirmé !</strong>
                  <p>
                    {selectedService.label} · {dateLabel(confirmation.slot.starts_at)} à {timeLabel(confirmation.slot.starts_at)} · {selectedService.price} € en espèces.
                  </p>
                  <p>Sur iPhone, si Calendrier n’apparaît pas dans le partage, choisissez « Enregistrer dans Fichiers », puis ouvrez le fichier .ics dans Fichiers et touchez « Ajouter ».</p>
                  <button className="button" type="button" onClick={() => void handleAddToCalendar()}>
                    Ajouter à mon calendrier
                  </button>
                  {message && <p className="muted-note" role="status">{message}</p>}
                </div>
              )}
            </form>

            <aside className="card side-card" aria-label="Informations pratiques">
              <p className="eyebrow">Prestations</p>
              <h3>Simple et sans surprise.</h3>
              <div className="price-row"><span>Coupe</span><strong>10 €</strong></div>
              <div className="price-row"><span>Coupe + barbe</span><strong>15 €</strong></div>
              <div className="cash-note">Paiement uniquement en espèces, à régler sur place après la prestation.</div>
              <div className="info-line"><span className="info-icon">✳</span><span>Votre réservation est prise en compte immédiatement.</span></div>
              <div className="info-line"><span className="info-icon">✳</span><span>Un rappel d’une heure est inclus si vous ajoutez le rendez-vous à votre calendrier.</span></div>
            </aside>
          </div>
        </section>
      </main>

      <footer className="shell footer">
        <span>Benjamin · Réservation en ligne</span>
        <Link href="/admin">Espace coiffeur</Link>
      </footer>
    </>
  );
}
