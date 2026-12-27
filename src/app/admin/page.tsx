"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import AdminPhotoStrip from "@/components/AdminPhotoStrip";
import MonthCalendar from "@/components/MonthCalendar";
import type { Database } from "@/lib/database.types";
import { localDateKey } from "@/lib/dates";
import { BARBER_LOGIN_EMAIL, getSupabaseClient } from "@/lib/supabase";

type Availability = Database["public"]["Tables"]["availability_windows"]["Row"];
type Appointment = Database["public"]["Tables"]["appointments"]["Row"];
type SavedLocation = Database["public"]["Tables"]["barber_locations"]["Row"];
type BarberService = Database["public"]["Tables"]["barber_services"]["Row"];

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(value));
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

async function loadAdminData(client: NonNullable<ReturnType<typeof getSupabaseClient>>) {
  const [availabilityResult, appointmentResult, locationResult, serviceResult] = await Promise.all([
    client
      .from("availability_windows")
      .select("*")
      .gte("ends_at", new Date().toISOString())
      .order("starts_at", { ascending: true }),
    client
      .from("appointments")
      .select("*")
      .eq("status", "confirmed")
      .gte("starts_at", new Date().toISOString())
      .order("starts_at", { ascending: true }),
    client
      .from("barber_locations")
      .select("*")
      .order("name", { ascending: true }),
    client
      .from("barber_services")
      .select("*")
      .order("name", { ascending: true }),
  ]);

  if (availabilityResult.error) throw new Error(availabilityResult.error.message);
  if (appointmentResult.error) throw new Error(appointmentResult.error.message);
  if (locationResult.error) throw new Error(locationResult.error.message);
  if (serviceResult.error) throw new Error(serviceResult.error.message);
  return {
    availability: availabilityResult.data,
    appointments: appointmentResult.data,
    savedLocations: locationResult.data,
    services: serviceResult.data,
  };
}

export default function AdminPage() {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const [user, setUser] = useState<User | null>(null);
  const [availability, setAvailability] = useState<Availability[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>([]);
  const [barberServices, setBarberServices] = useState<BarberService[]>([]);
  const [calendarToken, setCalendarToken] = useState("");
  const [calendarFeedUrl, setCalendarFeedUrl] = useState("");
  const [calendarError, setCalendarError] = useState("");
  const [calendarWorking, setCalendarWorking] = useState(false);
  const [loginName, setLoginName] = useState("benjamin");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [date, setDate] = useState("");
  const [startHour, setStartHour] = useState("");
  const [startMinute, setStartMinute] = useState("");
  const [endHour, setEndHour] = useState("");
  const [endMinute, setEndMinute] = useState("");
  const [sessionLocation, setSessionLocation] = useState("");
  const [newLocationName, setNewLocationName] = useState("");
  const [newLocationAddress, setNewLocationAddress] = useState("");
  const [newServiceName, setNewServiceName] = useState("");
  const [newServicePrice, setNewServicePrice] = useState("");
  const [servicesWorking, setServicesWorking] = useState(false);
  const [serviceMessage, setServiceMessage] = useState("");
  const [isServiceError, setIsServiceError] = useState(false);
  const [activeAdminTab, setActiveAdminTab] = useState<"planning" | "services">("planning");
  const [locationsWorking, setLocationsWorking] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [isLocationError, setIsLocationError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const availabilityCounts = availability.reduce<Record<string, number>>((counts, window) => {
    const key = localDateKey(new Date(window.starts_at));
    counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
  const openWindowsForDate = availability.filter(
    (window) => localDateKey(new Date(window.starts_at)) === date,
  );
  useEffect(() => {
    let active = true;
    async function checkSession() {
      if (!supabase) {
        setLoading(false);
        return;
      }

      const { data } = await supabase.auth.getSession();
      const sessionUser = data.session?.user;
      if (!sessionUser) {
        if (active) setLoading(false);
        return;
      }

      const { data: isOwner, error } = await supabase.rpc("is_owner");
      if (!active) return;
      if (error || !isOwner) {
        await supabase.auth.signOut();
        setMessage("Ce compte n’a pas accès à l’espace coiffeur.");
        setIsError(true);
        setLoading(false);
        return;
      }

      setUser(sessionUser);
      setDate(localDateKey(new Date()));
      const { data: feedToken, error: feedTokenError } = await supabase.rpc("get_calendar_feed_token");
      if (active) {
        if (feedTokenError) {
          setCalendarError("Impossible de charger le lien iCloud. Vérifiez que la migration du calendrier est installée dans Supabase.");
        } else if (feedToken) {
          setCalendarToken(feedToken);
          setCalendarFeedUrl(`${window.location.origin}/api/calendar/${feedToken}`);
        }
      }
      try {
        const data = await loadAdminData(supabase);
        if (active) {
          setAvailability(data.availability);
          setAppointments(data.appointments);
          setSavedLocations(data.savedLocations);
          setBarberServices(data.services);
        }
      } catch {
        if (active) {
          setMessage("Impossible de charger le planning. Réessayez.");
          setIsError(true);
        }
      }
      if (active) setLoading(false);
    }

    void checkSession();
    return () => {
      active = false;
    };
  }, [supabase]);

  async function refreshData() {
    if (!supabase) return;
    try {
      const data = await loadAdminData(supabase);
      setAvailability(data.availability);
      setAppointments(data.appointments);
      setSavedLocations(data.savedLocations);
      setBarberServices(data.services);
    } catch {
      setMessage("La modification a peut-être été enregistrée, mais le planning n’a pas pu être actualisé.");
      setIsError(true);
    }
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setWorking(true);
    setMessage("");
    setIsError(false);
    if (loginName.trim().toLowerCase() !== "benjamin") {
      setMessage("Identifiant inconnu ou configuration de connexion incomplète.");
      setIsError(true);
      setWorking(false);
      return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email: BARBER_LOGIN_EMAIL, password });
    if (error || !data.user) {
      setMessage("Connexion impossible. Vérifiez l’adresse e-mail et le mot de passe.");
      setIsError(true);
      setWorking(false);
      return;
    }

    const { data: isOwner, error: ownerError } = await supabase.rpc("is_owner");
    if (ownerError || !isOwner) {
      await supabase.auth.signOut();
      setMessage("Ce compte n’a pas accès à l’espace coiffeur.");
      setIsError(true);
      setWorking(false);
      return;
    }

    setUser(data.user);
    setDate(localDateKey(new Date()));
    const { data: feedToken, error: feedTokenError } = await supabase.rpc("get_calendar_feed_token");
    if (feedTokenError) {
      setCalendarError("Impossible de charger le lien iCloud. Vérifiez que la migration du calendrier est installée dans Supabase.");
    } else if (feedToken) {
      setCalendarToken(feedToken);
      setCalendarFeedUrl(`${window.location.origin}/api/calendar/${feedToken}`);
      setCalendarError("");
    }
    try {
      const result = await loadAdminData(supabase);
      setAvailability(result.availability);
      setAppointments(result.appointments);
      setSavedLocations(result.savedLocations);
      setBarberServices(result.services);
    } catch {
      setMessage("Connecté, mais impossible de charger le planning. Vérifiez les règles Supabase.");
      setIsError(true);
    }
    setWorking(false);
  }

  async function handlePasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    if (newPassword.length < 12) {
      setMessage("Choisissez un mot de passe d’au moins 12 caractères.");
      setIsError(true);
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage("Les deux nouveaux mots de passe ne correspondent pas.");
      setIsError(true);
      return;
    }

    setWorking(true);
    setMessage("");
    setIsError(false);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setMessage("Impossible de modifier le mot de passe. Réessayez.");
      setIsError(true);
    } else {
      setMessage("Mot de passe modifié.");
      setIsError(false);
      setNewPassword("");
      setConfirmPassword("");
    }
    setWorking(false);
  }

  async function handleAddAvailability(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const startTime = `${startHour}:${startMinute}`;
    const endTime = `${endHour}:${endMinute}`;
    const startsAt = new Date(`${date}T${startTime}:00`);
    const endsAt = new Date(`${date}T${endTime}:00`);
    if (!date || !startHour || !startMinute || !endHour || !endMinute || endsAt <= startsAt) {
      setMessage("Choisissez une date et une heure de fin après l’heure de début.");
      setIsError(true);
      return;
    }
    const selectedLocation = savedLocations.find((location) => location.id === sessionLocation);
    if (!selectedLocation) {
      setMessage("Choisissez un lieu enregistré avant d’ouvrir les créneaux.");
      setIsError(true);
      return;
    }

    const overlappingWindow = availability.find((window) => {
      const existingStart = new Date(window.starts_at);
      const existingEnd = new Date(window.ends_at);
      return startsAt < existingEnd && endsAt > existingStart;
    });

    if (overlappingWindow) {
      setMessage(
        `Cette plage chevauche la disponibilité ${formatTime(overlappingWindow.starts_at)} – ${formatTime(overlappingWindow.ends_at)}. Les plages séparées, comme 8 h–12 h et 14 h–18 h, sont autorisées.`,
      );
      setIsError(true);
      return;
    }

    setWorking(true);
    setMessage("");
    setIsError(false);
    const { data: newWindow, error } = await supabase
      .from("availability_windows")
      .insert({
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        location: selectedLocation.address,
      })
      .select("*")
      .single();

    if (error) {
      const errorMessage = error.message.toLocaleLowerCase("fr");
      if (errorMessage.includes("chevauche")) {
        setMessage("Cette plage chevauche une disponibilité existante. Les plages séparées, comme 8 h–12 h et 14 h–18 h, sont autorisées.");
      } else if (error.code === "42501") {
        setMessage("Supabase a refusé l’ajout. Vérifiez que le compte Benjamin est bien inscrit dans la table owners.");
      } else {
        setMessage(`Supabase n’a pas enregistré cette disponibilité : ${error.message}`);
      }
      setIsError(true);
      setWorking(false);
      return;
    }

    setAvailability((current) =>
      [...current, newWindow].sort(
        (left, right) => new Date(left.starts_at).getTime() - new Date(right.starts_at).getTime(),
      ),
    );
    setMessage(`Créneaux ouverts le ${formatDate(newWindow.starts_at)}, de ${formatTime(newWindow.starts_at)} à ${formatTime(newWindow.ends_at)}.`);
    setIsError(false);
    setStartHour("");
    setStartMinute("");
    setEndHour("");
    setEndMinute("");
    setWorking(false);
  }

  async function handleAddSavedLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user) return;
    const name = newLocationName.trim();
    const address = newLocationAddress.trim();
    if (!name || !address) {
      setLocationMessage("Indiquez le nom et l’adresse du lieu.");
      setIsLocationError(true);
      return;
    }

    setLocationsWorking(true);
    setLocationMessage("");
    const { data: location, error } = await supabase
      .from("barber_locations")
      .insert({ user_id: user.id, name, address })
      .select("*")
      .single();
    if (error) {
      setLocationMessage(
        error.code === "23505"
          ? "Cette adresse est déjà enregistrée."
          : `Impossible d’enregistrer ce lieu : ${error.message}`,
      );
      setIsLocationError(true);
    } else {
      setSavedLocations((current) =>
        [...current, location].sort((left, right) => left.name.localeCompare(right.name, "fr")),
      );
      setSessionLocation(location.id);
      setNewLocationName("");
      setNewLocationAddress("");
      setLocationMessage("Lieu enregistré et sélectionné pour la prochaine plage.");
      setIsLocationError(false);
    }
    setLocationsWorking(false);
  }

  async function handleDeleteSavedLocation(location: SavedLocation) {
    if (!supabase) return;
    setLocationsWorking(true);
    setLocationMessage("");
    const { error } = await supabase.from("barber_locations").delete().eq("id", location.id);
    if (error) {
      setLocationMessage(`Impossible de supprimer ce lieu : ${error.message}`);
      setIsLocationError(true);
    } else {
      setSavedLocations((current) => current.filter((item) => item.id !== location.id));
      if (sessionLocation === location.id) setSessionLocation("");
      setLocationMessage("Lieu supprimé. Les rendez-vous déjà créés gardent leur adresse.");
      setIsLocationError(false);
    }
    setLocationsWorking(false);
  }

  async function handleAddService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user) return;
    const name = newServiceName.trim();
    const price = Number(newServicePrice);
    if (!name || !Number.isInteger(price) || price < 1 || price > 1000) {
      setServiceMessage("Indiquez un nom et un prix entier entre 1 € et 1 000 €.");
      setIsServiceError(true);
      return;
    }

    setServicesWorking(true);
    setServiceMessage("");
    const { data: createdService, error } = await supabase
      .from("barber_services")
      .insert({ user_id: user.id, name, price_eur: price })
      .select("*")
      .single();
    if (error) {
      setServiceMessage(
        error.code === "23505"
          ? "Une prestation porte déjà ce nom."
          : `Impossible d’ajouter cette prestation : ${error.message}`,
      );
      setIsServiceError(true);
    } else {
      setBarberServices((current) =>
        [...current, createdService].sort((left, right) => left.name.localeCompare(right.name, "fr")),
      );
      setNewServiceName("");
      setNewServicePrice("");
      setServiceMessage("Prestation ajoutée. Elle est maintenant proposée aux clients.");
      setIsServiceError(false);
    }
    setServicesWorking(false);
  }

  async function handleUpdateService(event: FormEvent<HTMLFormElement>, service: BarberService) {
    event.preventDefault();
    if (!supabase) return;
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("service-name") ?? "").trim();
    const price = Number(formData.get("service-price"));
    if (!name || !Number.isInteger(price) || price < 1 || price > 1000) {
      setServiceMessage("Indiquez un nom et un prix entier entre 1 € et 1 000 €.");
      setIsServiceError(true);
      return;
    }

    setServicesWorking(true);
    setServiceMessage("");
    const { data: updatedService, error } = await supabase
      .from("barber_services")
      .update({ name, price_eur: price })
      .eq("id", service.id)
      .select("*")
      .single();
    if (error) {
      setServiceMessage(
        error.code === "23505"
          ? "Une prestation porte déjà ce nom."
          : `Impossible de modifier cette prestation : ${error.message}`,
      );
      setIsServiceError(true);
    } else {
      setBarberServices((current) =>
        current
          .map((item) => item.id === service.id ? updatedService : item)
          .sort((left, right) => left.name.localeCompare(right.name, "fr")),
      );
      setServiceMessage("Prestation et prix mis à jour.");
      setIsServiceError(false);
    }
    setServicesWorking(false);
  }

  async function handleDeleteService(service: BarberService) {
    if (!supabase || !window.confirm(`Supprimer « ${service.name} » ? Les rendez-vous déjà enregistrés garderont leur nom et leur prix.`)) return;
    setServicesWorking(true);
    setServiceMessage("");
    const { error } = await supabase
      .from("barber_services")
      .delete()
      .eq("id", service.id);
    if (error) {
      setServiceMessage(`Impossible de supprimer cette prestation : ${error.message}`);
      setIsServiceError(true);
    } else {
      setBarberServices((current) => current.filter((item) => item.id !== service.id));
      setServiceMessage("Prestation supprimée. Les rendez-vous déjà réservés ne sont pas modifiés.");
      setIsServiceError(false);
    }
    setServicesWorking(false);
  }

  async function handleDeleteAvailability(id: string) {
    if (!supabase) return;
    setWorking(true);
    setMessage("");
    setIsError(false);
    const { error } = await supabase.rpc("delete_availability_window", { p_window_id: id });
    if (error) {
      setMessage(
        error.message.includes("rendez-vous confirmé")
          ? "Cette plage contient un rendez-vous confirmé. Annulez-le avant de supprimer la disponibilité."
          : `Impossible de supprimer cette plage : ${error.message}`,
      );
      setIsError(true);
    } else {
      setMessage("Disponibilité supprimée.");
      await refreshData();
    }
    setWorking(false);
  }

  async function handleCancelAppointment(id: string) {
    if (!supabase) return;
    setWorking(true);
    setMessage("");
    setIsError(false);
    const { error } = await supabase
      .from("appointments")
      .update({ status: "cancelled" })
      .eq("id", id);
    if (error) {
      setMessage("Impossible d’annuler ce rendez-vous. Réessayez.");
      setIsError(true);
    } else {
      setMessage("Rendez-vous annulé. Le créneau est à nouveau disponible.");
      await refreshData();
    }
    setWorking(false);
  }

  async function handleLogout() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      setMessage("La déconnexion n’a pas abouti. Réessayez.");
      setIsError(true);
      return;
    }
    setUser(null);
    setAvailability([]);
    setAppointments([]);
    setSavedLocations([]);
    setBarberServices([]);
    setCalendarToken("");
    setCalendarFeedUrl("");
    setCalendarError("");
  }

  async function handleCreateCalendarFeed(regenerate = false) {
    if (!supabase) return;
    if (regenerate && !window.confirm("L’ancien lien d’abonnement cessera immédiatement de fonctionner. Il faudra le remplacer dans iCloud. Continuer ?")) return;

    const randomBytes = crypto.getRandomValues(new Uint8Array(32));
    const newToken = Array.from(randomBytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    setCalendarWorking(true);
    setCalendarError("");
    const { error } = await supabase.rpc("set_calendar_feed_token", { p_token: newToken });
    if (error) {
      setCalendarError("Impossible de créer le lien. Vérifiez que la migration iCloud est installée dans Supabase.");
    } else {
      setCalendarToken(newToken);
      setCalendarFeedUrl(`${window.location.origin}/api/calendar/${newToken}`);
    }
    setCalendarWorking(false);
  }

  async function handleCopyCalendarFeed() {
    try {
      await navigator.clipboard.writeText(calendarFeedUrl);
      setCalendarError("");
    } catch {
      setCalendarError("Copie impossible dans ce navigateur. Sélectionnez et copiez le lien manuellement.");
    }
  }

  if (loading) {
    return <main className="admin-loading">Chargement de l’espace coiffeur…</main>;
  }

  if (!supabase) {
    return (
      <main className="admin-shell">
        <p className="config-note">Configurez les variables Supabase pour activer l’espace coiffeur.</p>
        <Link className="nav-link" href="/">← Retour aux réservations</Link>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="admin-shell">
        <Link className="nav-link" href="/">← Retour aux réservations</Link>
        <form className="card admin-card login-card" onSubmit={handleLogin}>
          <p className="eyebrow">Accès privé</p>
          <h1 style={{ margin: "0 0 20px", fontFamily: "Segoe UI, Arial, sans-serif", fontSize: 26 }}>Espace coiffeur</h1>
          <div className="field">
            <label htmlFor="admin-login">Identifiant</label>
            <input id="admin-login" autoComplete="username" required value={loginName} onChange={(event) => setLoginName(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="admin-password">Mot de passe</label>
            <input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>
          <button className="button full-width" type="submit" disabled={working}>
            {working ? "Connexion…" : "Se connecter"}
          </button>
          {message && <p className={`inline-message ${isError ? "error" : "success"}`} role="status">{message}</p>}
        </form>
      </main>
    );
  }

  return (
    <main className="admin-shell">
      <AdminPhotoStrip>
      <div className="admin-header">
        <div>
          <Link className="nav-link" href="/">← Voir la page de réservation</Link>
          <h1 style={{ marginTop: 16 }}>Mon planning</h1>
          <p>Connecté en tant que {user.email}</p>
        </div>
        <div className="admin-header-actions">
          <Link className="button" href="/admin/statistiques">Voir mes statistiques</Link>
          <button className="text-button" type="button" onClick={handleLogout}>Se déconnecter</button>
        </div>
      </div>

      <div className="admin-tabs" aria-label="Gestion de l’espace coiffeur">
        <button
          className="admin-tab"
          type="button"
          aria-pressed={activeAdminTab === "planning"}
          onClick={() => setActiveAdminTab("planning")}
        >
          Planning
        </button>
        <button
          className="admin-tab"
          type="button"
          aria-pressed={activeAdminTab === "services"}
          onClick={() => setActiveAdminTab("services")}
        >
          Coupes et tarifs
        </button>
      </div>

      {activeAdminTab === "planning" && <div>
      <section className="card admin-card">
        <h2>Changer le mot de passe</h2>
        <p className="muted-note" style={{ margin: "-7px 0 18px" }}>
          Choisissez un mot de passe privé d’au moins 12 caractères et ne le réutilisez pas ailleurs.
        </p>
        <form className="admin-form" onSubmit={handlePasswordChange}>
          <div className="field">
            <label htmlFor="new-password">Nouveau mot de passe</label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="confirm-password">Confirmer le mot de passe</label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </div>
          <button className="button" type="submit" disabled={working}>Mettre à jour</button>
        </form>
      </section>


      <section className="card admin-card">
        <h2>Calendrier iCloud</h2>
        <p className="muted-note" style={{ margin: "-7px 0 18px" }}>
          Ajoutez ce calendrier par abonnement une seule fois dans Apple Calendrier. Les prochains rendez-vous confirmés apparaîtront lors de la prochaine actualisation d’iCloud ; la synchronisation peut prendre du temps.
        </p>
        {!calendarToken ? (
          <button className="button" type="button" disabled={calendarWorking} onClick={() => void handleCreateCalendarFeed()}>
            {calendarWorking ? "Création du lien…" : "Créer mon lien iCloud"}
          </button>
        ) : (
          <>
            <div className="field">
              <label htmlFor="calendar-feed-url">Lien privé d’abonnement</label>
              <input id="calendar-feed-url" readOnly value={calendarFeedUrl} onFocus={(event) => event.currentTarget.select()} />
            </div>
            <div className="calendar-feed-actions">
              <button className="button" type="button" onClick={() => void handleCopyCalendarFeed()}>Copier le lien</button>
              <button className="text-button" type="button" disabled={calendarWorking} onClick={() => void handleCreateCalendarFeed(true)}>Révoquer et créer un nouveau lien</button>
            </div>
            <ol className="calendar-feed-instructions">
              <li>Sur iPhone, ouvrez <strong>Réglages → Apps → Calendrier → Comptes Calendrier → Ajouter un compte → Autre</strong>.</li>
              <li>Choisissez <strong>Ajouter un calendrier avec abonnement</strong>, collez le lien privé, puis validez.</li>
            </ol>
            <p className="muted-note">Toute personne qui possède ce lien peut consulter les rendez-vous à venir. Ne le partagez pas publiquement.</p>
          </>
        )}
        {calendarError && <p className="inline-message error" role="status">{calendarError}</p>}
      </section>

      <section className="card admin-card">
        <h2>Mes lieux</h2>
        <p className="muted-note" style={{ margin: "-7px 0 18px" }}>
          Enregistrez chaque lieu une seule fois, puis choisissez-le lors de l’ouverture des créneaux.
        </p>
        <form className="admin-form location-form" onSubmit={(event) => void handleAddSavedLocation(event)}>
          <div className="field">
            <label htmlFor="location-name">Nom du lieu</label>
            <input
              id="location-name"
              maxLength={100}
              placeholder="Ex. Salon, domicile du client"
              required
              value={newLocationName}
              onChange={(event) => setNewLocationName(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="location-address">Adresse complète</label>
            <input
              id="location-address"
              autoComplete="street-address"
              maxLength={300}
              placeholder="N° et rue, code postal, ville"
              required
              value={newLocationAddress}
              onChange={(event) => setNewLocationAddress(event.target.value)}
            />
          </div>
          <button className="button" type="submit" disabled={locationsWorking}>Enregistrer le lieu</button>
        </form>
        {savedLocations.length > 0 ? (
          <div className="admin-list saved-location-list">
            {savedLocations.map((location) => (
              <div className="admin-row" key={location.id}>
                <div>
                  <strong>{location.name}</strong>
                  <span>{location.address}</span>
                </div>
                <button
                  className="text-button"
                  type="button"
                  disabled={locationsWorking}
                  onClick={() => void handleDeleteSavedLocation(location)}
                >
                  Retirer
                </button>
              </div>
            ))}
          </div>
        ) : <p className="muted-note">Aucun lieu enregistré pour le moment.</p>}
        {locationMessage && (
          <p className={`inline-message ${isLocationError ? "error" : "success"}`} role="status">{locationMessage}</p>
        )}
      </section>
      </div>}

      {activeAdminTab === "services" && <div>
      <section className="card admin-card">
        <h2>Mes coupes et tarifs</h2>
        <p className="muted-note" style={{ margin: "-7px 0 18px" }}>
          Toutes les prestations durent 30 minutes. Les modifications de prix s’appliquent aux nouvelles réservations ; celles déjà confirmées gardent leur tarif.
        </p>
        <form className="admin-form service-create-form" onSubmit={(event) => void handleAddService(event)}>
          <div className="field">
            <label htmlFor="new-service-name">Nom de la prestation</label>
            <input
              id="new-service-name"
              maxLength={100}
              placeholder="Ex. Coupe enfant"
              required
              value={newServiceName}
              onChange={(event) => setNewServiceName(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="new-service-price">Prix en euros</label>
            <input
              id="new-service-price"
              type="number"
              min={1}
              max={1000}
              step={1}
              placeholder="Ex. 12"
              required
              value={newServicePrice}
              onChange={(event) => setNewServicePrice(event.target.value)}
            />
          </div>
          <button className="button" type="submit" disabled={servicesWorking}>Ajouter</button>
        </form>
        {barberServices.length ? (
          <div className="admin-list service-admin-list">
            {barberServices.map((service) => (
              <form
                className="service-admin-row"
                key={service.id}
                onSubmit={(event) => void handleUpdateService(event, service)}
              >
                <div className="field">
                  <label htmlFor={`service-name-${service.id}`}>Nom</label>
                  <input
                    id={`service-name-${service.id}`}
                    name="service-name"
                    maxLength={100}
                    required
                    defaultValue={service.name}
                  />
                </div>
                <div className="field service-price-input">
                  <label htmlFor={`service-price-${service.id}`}>Prix (€)</label>
                  <input
                    id={`service-price-${service.id}`}
                    name="service-price"
                    type="number"
                    min={1}
                    max={1000}
                    step={1}
                    required
                    defaultValue={service.price_eur}
                  />
                </div>
                <span className="service-duration">30 min</span>
                <button className="button service-save-button" type="submit" disabled={servicesWorking}>Enregistrer</button>
                <button
                  className="text-button"
                  type="button"
                  disabled={servicesWorking}
                  onClick={() => void handleDeleteService(service)}
                >
                  Supprimer
                </button>
              </form>
            ))}
          </div>
        ) : <p className="muted-note">Aucune prestation. Ajoutez-en une pour permettre aux clients de réserver.</p>}
        {serviceMessage && (
          <p className={`inline-message ${isServiceError ? "error" : "success"}`} role="status">{serviceMessage}</p>
        )}
      </section>
      </div>}

      {activeAdminTab === "planning" && <div>
      <section className="card admin-card">
        <h2>Ajouter une disponibilité</h2>
        <p className="muted-note" style={{ margin: "-7px 0 18px" }}>
          Sélectionnez un jour, puis indiquez la plage horaire pendant laquelle les clients pourront réserver.
        </p>
        <div className="admin-calendar-layout">
          <MonthCalendar
            key={date || "current-month"}
            label="Calendrier de gestion des disponibilités"
            selectedDate={date}
            enabledDates={Object.keys(availabilityCounts)}
            dateCounts={availabilityCounts}
            allowUnavailable
            onSelectDate={(selected) => {
              setDate(selected);
              setStartHour("");
              setStartMinute("");
              setEndHour("");
              setEndMinute("");
              setMessage("");
            }}
          />
          <div className="admin-date-editor">
            <div className="calendar-times-heading">
              <strong>{formatDate(`${date}T12:00:00`)}</strong>
              <span>{openWindowsForDate.length ? "Déjà ouvert à la réservation" : "Pas encore de disponibilité"}</span>
            </div>
            {openWindowsForDate.length > 0 && (
              <div className="selected-date-windows">
                {openWindowsForDate.map((window) => (
                  <div className="selected-window" key={window.id}>
                    <span>{formatTime(window.starts_at)} – {formatTime(window.ends_at)}</span>
                    <button
                      className="text-button"
                      type="button"
                      disabled={working}
                      onClick={() => void handleDeleteAvailability(window.id)}
                    >
                      Supprimer
                    </button>
                  </div>
                ))}
              </div>
            )}
            <form className="admin-form" onSubmit={handleAddAvailability}>
              <div className="field">
                <label htmlFor="start-hour">Début</label>
                <div className="time-field-controls">
                  <select id="start-hour" required value={startHour} onChange={(event) => setStartHour(event.target.value)} aria-label="Heure de début">
                    <option value="">Heure</option>
                    {Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0")).map((hour) => (
                      <option key={hour} value={hour}>{hour}</option>
                    ))}
                  </select>
                  <select required value={startMinute} onChange={(event) => setStartMinute(event.target.value)} aria-label="Minutes de début">
                    <option value="">Min</option>
                    {["00", "15", "30", "45"].map((minute) => (
                      <option key={minute} value={minute}>{minute}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="end-hour">Fin</label>
                <div className="time-field-controls">
                  <select id="end-hour" required value={endHour} onChange={(event) => setEndHour(event.target.value)} aria-label="Heure de fin">
                    <option value="">Heure</option>
                    {Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0")).map((hour) => (
                      <option key={hour} value={hour}>{hour}</option>
                    ))}
                  </select>
                  <select required value={endMinute} onChange={(event) => setEndMinute(event.target.value)} aria-label="Minutes de fin">
                    <option value="">Min</option>
                    {["00", "15", "30", "45"].map((minute) => (
                      <option key={minute} value={minute}>{minute}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field session-location-field">
                <label htmlFor="session-location">Lieu de la séance</label>
                <select
                  id="session-location"
                  disabled={!savedLocations.length}
                  required
                  value={sessionLocation}
                  onChange={(event) => setSessionLocation(event.target.value)}
                >
                  <option value="">Choisir un lieu enregistré</option>
                  {savedLocations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.name} — {location.address}
                    </option>
                  ))}
                </select>
              </div>
              <button className="button" type="submit" disabled={working || !savedLocations.length}>Ouvrir les créneaux</button>
            </form>
            <p className="muted-note">
              Les heures sont réglées par pas de 15 minutes. Enregistrez d’abord au moins un lieu dans « Mes lieux ».
            </p>
          </div>
        </div>
      </section>

      <section className="card admin-card">
        <h2>Rendez-vous à venir</h2>
        {appointments.length ? (
          <div className="admin-list">
            {appointments.map((appointment) => (
              <div className="admin-row" key={appointment.id}>
                <div>
                  <strong>{formatDate(appointment.starts_at)} · {formatTime(appointment.starts_at)} — {appointment.service}</strong>
                  <span>{appointment.customer_name} · {appointment.price_eur} € · confirmé</span>
                  {appointment.location && <span>{appointment.location}</span>}
                </div>
                <button className="text-button" type="button" disabled={working} onClick={() => void handleCancelAppointment(appointment.id)}>
                  Annuler
                </button>
              </div>
            ))}
          </div>
        ) : <p className="muted-note">Aucun rendez-vous à venir.</p>}
      </section>

      <section className="card admin-card">
        <h2>Disponibilités ouvertes</h2>
        {availability.length ? (
          <div className="admin-list">
            {availability.map((window) => (
              <div className="admin-row" key={window.id}>
                <div>
                  <strong>{formatDate(window.starts_at)}</strong>
                  <span>{formatTime(window.starts_at)} – {formatTime(window.ends_at)}</span>
                  {window.location && <span>{window.location}</span>}
                </div>
                <button className="text-button" type="button" disabled={working} onClick={() => void handleDeleteAvailability(window.id)}>
                  Supprimer
                </button>
              </div>
            ))}
          </div>
        ) : <p className="muted-note">Aucune disponibilité ouverte.</p>}
      </section>
      </div>}

      {message && <p className={`inline-message ${isError ? "error" : "success"}`} role="status">{message}</p>}
      </AdminPhotoStrip>
    </main>
  );
}
