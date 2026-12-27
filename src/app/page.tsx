"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import BookingPhotoSidebar from "@/components/BookingPhotoSidebar";
import PhotoSurprise from "@/components/PhotoSurprise";
import MonthCalendar from "@/components/MonthCalendar";
import { bookingPhotos } from "@/components/BookingPhotoSidebar";
import { localDateKey } from "@/lib/dates";
import { getSupabaseClient } from "@/lib/supabase";

type Service = { id: string; label: string; price: number; duration: 30 };
type AvailableSlot = { window_id: string; starts_at: string; location: string | null };
type BookingConfirmation = {
  slot: AvailableSlot;
  service: Service;
  customerName: string;
  appointmentId: string;
};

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

function googleCalendarUrl(booking: BookingConfirmation) {
  const startsAt = new Date(booking.slot.starts_at);
  const endsAt = new Date(startsAt.getTime() + booking.service.duration * 60_000);
  const googleDate = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const details = `${booking.service.label} · ${booking.service.price} € en espèces\nRéservation au nom de ${booking.customerName}`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: "RDV Coiffeur - Benjamin",
    dates: `${googleDate(startsAt)}/${googleDate(endsAt)}`,
    details,
    ...(booking.slot.location ? { location: booking.slot.location } : {}),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export default function Home() {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const [services, setServices] = useState<Service[]>([]);
  const [service, setService] = useState("");
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<AvailableSlot | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [loadingServices, setLoadingServices] = useState(true);
  const [serviceError, setServiceError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);
  const selectedService = services.find((item) => item.id === service);
  const slotCounts = slots.reduce<Record<string, number>>((counts, slot) => {
    const date = localDateKey(new Date(slot.starts_at));
    counts[date] = (counts[date] ?? 0) + 1;
    return counts;
  }, {});
  const availableDates = Object.keys(slotCounts);
  const slotsForDate = slots.filter((slot) => localDateKey(new Date(slot.starts_at)) === selectedDate);

  useEffect(() => {
    let active = true;

    async function loadServices() {
      if (!supabase) {
        setServiceError("Le service de réservation n’est pas configuré.");
        setLoadingServices(false);
        return;
      }

      const { data, error } = await supabase
        .from("barber_services")
        .select("id, name, price_eur")
        .eq("is_active", true)
        .order("name", { ascending: true });

      if (!active) return;
      if (error) {
        setServiceError("Impossible de charger les prestations. Réessayez plus tard.");
        setServices([]);
      } else {
        const availableServices = data.map((item) => ({
          id: item.id,
          label: item.name,
          price: item.price_eur,
          duration: 30 as const,
        }));
        setServices(availableServices);
        setService((current) =>
          availableServices.some((item) => item.id === current)
            ? current
            : availableServices[0]?.id ?? "",
        );
        setServiceError("");
      }
      setLoadingServices(false);
    }

    void loadServices();
    return () => {
      active = false;
    };
  }, [supabase]);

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
      if (!service) {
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
        const windowIds = [...new Set(data.map((slot) => slot.window_id))];
        const { data: windows, error: locationsError } = windowIds.length
          ? await supabase.from("availability_windows").select("id, location").in("id", windowIds)
          : { data: [], error: null };
        if (!active) return;
        if (locationsError) {
          setMessage("Impossible de charger l’adresse des créneaux. Réessayez.");
          setSlots([]);
          setLoadingSlots(false);
          return;
        }
        const locationsByWindow = new Map(windows.map((window) => [window.id, window.location]));
        const slotsWithLocations = data.map((slot) => ({
          ...slot,
          location: locationsByWindow.get(slot.window_id) ?? null,
        }));
        setSlots(slotsWithLocations);
        setSelectedDate((current) =>
          slotsWithLocations.some((slot) => localDateKey(new Date(slot.starts_at)) === current)
            ? current
            : slotsWithLocations[0]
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
    if (!selectedService) {
      setMessage("Choisissez une prestation disponible avant de confirmer.");
      return;
    }

    setSubmitting(true);
    const { data: appointmentId, error } = await supabase.rpc("book_appointment", {
      p_window_id: selectedSlot.window_id,
      p_starts_at: selectedSlot.starts_at,
      p_service: selectedService.id,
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

    const booking = {
      slot: selectedSlot,
      service: selectedService,
      customerName: customerName.trim(),
      appointmentId,
    };
    setConfirmation(booking);
    setSelectedSlot(null);
    setCustomerName("");
    const { data: refreshedSlots, error: refreshError } = await supabase.rpc("get_available_starts", {
      p_service: selectedService.id,
    });
    if (refreshError) {
      setMessage("Réservation confirmée, mais impossible d’actualiser les créneaux. Rechargez la page.");
    } else {
      const windowIds = [...new Set(refreshedSlots.map((slot) => slot.window_id))];
      const { data: windows, error: locationsError } = windowIds.length
        ? await supabase.from("availability_windows").select("id, location").in("id", windowIds)
        : { data: [], error: null };
      if (locationsError) {
        setMessage("Réservation confirmée, mais impossible d’actualiser les adresses. Rechargez la page.");
      } else {
        const locationsByWindow = new Map(windows.map((window) => [window.id, window.location]));
        setSlots(refreshedSlots.map((slot) => ({
          ...slot,
          location: locationsByWindow.get(slot.window_id) ?? null,
        })));
      }
    }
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

      <main className="booking-page-layout">
        <BookingPhotoSidebar side="left" />
        <div className="shell booking-main-content">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">Sur rendez-vous · Paiement en espèces</p>
            <h1>Un moment pour vous, simplement.</h1>
            <p>Choisissez votre prestation, trouvez le créneau qui vous convient et réservez en quelques secondes.</p>
            <a className="button button-light" href="#reservation">Choisir mon créneau <span aria-hidden="true">→</span></a>
            <PhotoSurprise photos={bookingPhotos} />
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
              {loadingServices ? (
                <p className="muted-note">Chargement des prestations…</p>
              ) : serviceError ? (
                <p className="inline-message error" role="status">{serviceError}</p>
              ) : services.length ? (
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
              ) : (
                <p className="muted-note">Aucune prestation n’est proposée pour le moment.</p>
              )}

              <p className="step-label"><span className="step-number">2</span> Choisissez le jour et l’heure</p>
              {loadingServices || loadingSlots ? (
                <p className="muted-note">Recherche des créneaux disponibles…</p>
              ) : !services.length ? (
                <p className="muted-note">Les réservations seront disponibles dès qu’une prestation sera ajoutée.</p>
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

              {selectedSlot && (
                <div className="selected-location" aria-live="polite">
                  <span className="selected-location-icon" aria-hidden="true">⌖</span>
                  <div>
                    <strong>Lieu du rendez-vous</strong>
                    <span>{selectedSlot.location || "L’adresse sera communiquée par le coiffeur."}</span>
                  </div>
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
                <button className="button full-width" type="submit" disabled={!supabase || !selectedService || !selectedSlot || submitting}>
                  {submitting ? "Réservation en cours…" : `Confirmer — ${selectedService?.price ?? 0} €`}
                </button>
                <p className="muted-note" style={{ margin: "-4px 0 0" }}>
                  Votre nom est utilisé uniquement pour identifier ce rendez-vous.
                </p>
              </div>

              {message && <p className="inline-message error" role="status">{message}</p>}
              {confirmation && (
                <div className="confirmation" role="status">
                  <strong>Votre rendez-vous est confirmé !</strong>
                  <Image
                    className="confirmation-image"
                    src="/confirmation-rendez-vous.png"
                    alt="Illustration humoristique d’une coupe de cheveux"
                    width={768}
                    height={768}
                    sizes="(max-width: 700px) 100vw, 600px"
                  />
                  <p>
                    {confirmation.service.label} · {dateLabel(confirmation.slot.starts_at)} à {timeLabel(confirmation.slot.starts_at)} · {confirmation.service.price} € en espèces.
                  </p>
                  <p>Ajoutez uniquement ce rendez-vous à votre agenda : aucun abonnement à un calendrier n’est nécessaire.</p>
                  <div className="calendar-add-actions">
                  <a
                    className="button"
                    href={googleCalendarUrl(confirmation)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Ajouter à Google Agenda
                  </a>
                  <a
                    className="button button-outline"
                    href={`/api/appointments/${confirmation.appointmentId}/calendar`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Apple / Samsung / autre agenda (.ics)
                  </a>
                  </div>
                  <p className="calendar-add-note">
                    Apple : ouvrez la fiche puis choisissez « Ajouter ». Samsung et autres agendas : ouvrez le fichier .ics téléchargé avec votre application Calendrier.
                  </p>
                </div>
              )}
            </form>

            <aside className="card side-card" aria-label="Informations pratiques">
              <p className="eyebrow">Prestations</p>
              <h3>Simple et sans surprise.</h3>
              {services.map((item) => (
                <div className="price-row" key={item.id}><span>{item.label}</span><strong>{item.price} €</strong></div>
              ))}
              <div className="cash-note">Paiement uniquement en espèces, à régler sur place après la prestation.</div>
              <div className="info-line"><span className="info-icon">✳</span><span>Votre réservation est prise en compte immédiatement.</span></div>
              <div className="info-line"><span className="info-icon">✳</span><span>Un rappel d’une heure est inclus si vous ajoutez le rendez-vous à votre calendrier.</span></div>
            </aside>
          </div>
        </section>
        </div>
        <BookingPhotoSidebar side="right" />
      </main>

      <footer className="shell footer">
        <span>Benjamin · Réservation en ligne</span>
        <Link href="/admin">Espace coiffeur</Link>
      </footer>
    </>
  );
}
