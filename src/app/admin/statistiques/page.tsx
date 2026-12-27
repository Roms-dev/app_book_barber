"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdminPhotoStrip from "@/components/AdminPhotoStrip";
import { getSupabaseClient } from "@/lib/supabase";

type RevenueAppointment = {
  starts_at: string;
  service: string;
  price_eur: number;
  customer_name: string;
  location: string | null;
};

type RevenuePeriod = "day" | "week" | "month" | "year";

type RevenueBucket = {
  label: string;
  start: Date;
  amount: number;
  appointments: number;
  matchingAppointments: RevenueAppointment[];
  isCurrent: boolean;
};

const periodOptions: { id: RevenuePeriod; label: string }[] = [
  { id: "day", label: "Par jour" },
  { id: "week", label: "Par semaine" },
  { id: "month", label: "Par mois" },
  { id: "year", label: "Par année" },
];

const serviceColors = ["#45634d", "#c28b45", "#7387a6", "#9b6b82", "#5a9a94", "#8571a7"];

const currencyFormatter = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const compactCurrencyFormatter = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  notation: "compact",
  maximumFractionDigits: 0,
});

function startOfWeek(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function getRevenueRange(anchor: Date, period: RevenuePeriod) {
  if (period === "day") {
    const end = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + 1);
    return {
      start: new Date(end.getFullYear(), end.getMonth(), end.getDate() - 30),
      end,
    };
  }
  if (period === "week") {
    const end = new Date(startOfWeek(anchor));
    end.setDate(end.getDate() + 7);
    return {
      start: new Date(end.getFullYear(), end.getMonth(), end.getDate() - 84),
      end,
    };
  }
  if (period === "year") {
    const firstYear = Math.max(anchor.getFullYear(), 2026);
    return {
      start: new Date(firstYear, 0, 1),
      end: new Date(firstYear + 5, 0, 1),
    };
  }
  const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1);
  return {
    start: new Date(end.getFullYear(), end.getMonth() - 12, 1),
    end,
  };
}

function shiftAnchor(anchor: Date, period: RevenuePeriod, direction: -1 | 1) {
  if (period === "day") {
    return new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + direction * 30);
  }
  if (period === "week") {
    return new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + direction * 84);
  }
  if (period === "month") {
    return new Date(anchor.getFullYear(), anchor.getMonth() + direction * 12, 1);
  }
  return new Date(anchor.getFullYear() + direction, 0, 1);
}

function formatRange(start: Date, end: Date) {
  const lastDay = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1);
  const formatter = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  return `${formatter.format(start)} – ${formatter.format(lastDay)}`;
}

function getRevenueBuckets(
  appointments: RevenueAppointment[],
  anchor: Date,
  period: RevenuePeriod,
): RevenueBucket[] {
  const count = period === "day" ? 30 : period === "year" ? 5 : 12;
  const range = getRevenueRange(anchor, period);
  const firstStart = range.start;

  return Array.from({ length: count }, (_, index) => {
    const start = period === "day"
      ? new Date(firstStart.getFullYear(), firstStart.getMonth(), firstStart.getDate() + index)
      : period === "week"
        ? new Date(firstStart.getFullYear(), firstStart.getMonth(), firstStart.getDate() + index * 7)
        : period === "year"
          ? new Date(firstStart.getFullYear() + index, 0, 1)
          : new Date(firstStart.getFullYear(), firstStart.getMonth() + index, 1);
    const end = period === "day"
      ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
      : period === "week"
        ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)
        : period === "year"
          ? new Date(start.getFullYear() + 1, 0, 1)
          : new Date(start.getFullYear(), start.getMonth() + 1, 1);
    const matchingAppointments = appointments.filter((appointment) => {
      const startsAt = new Date(appointment.starts_at);
      return startsAt >= start && startsAt < end;
    });

    return {
      label: period === "day"
        ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(start).replace(".", "")
        : period === "week"
          ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(start).replace(".", "")
          : period === "year"
            ? String(start.getFullYear())
            : new Intl.DateTimeFormat("fr-FR", { month: "short" }).format(start).replace(".", ""),
      start,
      amount: matchingAppointments.reduce((total, appointment) => total + appointment.price_eur, 0),
      appointments: matchingAppointments.length,
      matchingAppointments,
      isCurrent: new Date() >= start && new Date() < end,
    };
  });
}

function RevenueBarChart({
  buckets,
  period,
  selectedBucket,
  onSelectBucket,
}: {
  buckets: RevenueBucket[];
  period: RevenuePeriod;
  selectedBucket: string | null;
  onSelectBucket: (bucket: RevenueBucket) => void;
}) {
  const chart = { width: 920, height: 330, left: 68, right: 18, top: 24, bottom: 258 };
  const plotWidth = chart.width - chart.left - chart.right;
  const plotHeight = chart.bottom - chart.top;
  const maxAmount = Math.max(...buckets.map((bucket) => bucket.amount), 1);
  const scaleMaximum = Math.ceil(maxAmount / 10) * 10 || 10;
  const slotWidth = plotWidth / buckets.length;
  const barWidth = Math.min(34, slotWidth * 0.62);
  const labelStep = period === "day" ? 5 : 1;
  const periodLabel = period === "day"
    ? "par jour"
    : period === "week"
      ? "par semaine"
      : period === "month"
        ? "par mois"
        : "par année";

  return (
    <div className="analytics-chart-scroll">
      <svg
        className="revenue-chart"
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        role="img"
        aria-label={`Diagramme en bâtons du chiffre d’affaires prévisionnel ${periodLabel}`}
      >
        {[0, 1, 2, 3, 4].map((step) => {
          const y = chart.bottom - (plotHeight * step) / 4;
          const value = (scaleMaximum * step) / 4;
          return (
            <g key={step}>
              <line className="chart-grid-line" x1={chart.left} y1={y} x2={chart.width - chart.right} y2={y} />
              <text className="chart-axis-label" x={chart.left - 10} y={y + 4} textAnchor="end">
                {compactCurrencyFormatter.format(value)}
              </text>
            </g>
          );
        })}
        {buckets.map((bucket, index) => {
          const barHeight = (bucket.amount / scaleMaximum) * plotHeight;
          const x = chart.left + index * slotWidth + (slotWidth - barWidth) / 2;
          const y = chart.bottom - Math.max(barHeight, 2);
          const isSelected = selectedBucket === bucket.start.toISOString();
          return (
            <g key={bucket.start.toISOString()}>
              <rect
                className={`revenue-chart-bar${bucket.isCurrent ? " current" : ""}${isSelected ? " selected" : ""}`}
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(barHeight, 2)}
                rx="4"
                role="button"
                tabIndex={0}
                aria-label={`${bucket.label} : ${currencyFormatter.format(bucket.amount)}, ${bucket.appointments} rendez-vous. Cliquer pour afficher le détail.`}
                aria-pressed={isSelected}
                onClick={() => onSelectBucket(bucket)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectBucket(bucket);
                  }
                }}
              >
                <title>{`${new Intl.DateTimeFormat("fr-FR", {
                  weekday: period === "day" ? "long" : undefined,
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                }).format(bucket.start)} : ${currencyFormatter.format(bucket.amount)}, ${bucket.appointments} rendez-vous confirmés`}</title>
              </rect>
              {(index % labelStep === 0 || index === buckets.length - 1) && (
                <text className="chart-month-label" x={x + barWidth / 2} y={chart.bottom + 22} textAnchor="middle">
                  {bucket.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function ServicePieChart({ appointments }: { appointments: RevenueAppointment[] }) {
  const counts = appointments.reduce<Record<string, number>>((result, appointment) => {
    result[appointment.service] = (result[appointment.service] ?? 0) + 1;
    return result;
  }, {});
  const total = appointments.length;
  const circumference = 2 * Math.PI * 58;
  let consumedLength = 0;
  const services = Object.keys(counts);
  const segments = services.map((service, index) => {
    const count = counts[service];
    const length = total ? (count / total) * circumference : 0;
    const segment = { service, count, length, offset: consumedLength, color: serviceColors[index % serviceColors.length] };
    consumedLength += length;
    return segment;
  });

  return (
    <div className="service-pie-layout">
      <svg
        className="service-pie-chart"
        viewBox="0 0 180 180"
        role="img"
        aria-label={`Répartition des prestations parmi ${total} rendez-vous confirmés`}
      >
        <circle className="service-pie-track" cx="90" cy="90" r="58" />
        {segments.map((segment) => (
          segment.count > 0 && (
            <circle
              key={segment.service}
              className="service-pie-segment"
              cx="90"
              cy="90"
              r="58"
              stroke={segment.color}
              strokeDasharray={`${segment.length} ${circumference - segment.length}`}
              strokeDashoffset={-segment.offset}
            >
              <title>{`${segment.service} : ${segment.count} rendez-vous`}</title>
            </circle>
          )
        ))}
        <text className="pie-total" x="90" y="86" textAnchor="middle">{total}</text>
        <text className="pie-total-label" x="90" y="106" textAnchor="middle">rendez-vous</text>
      </svg>
      <div className="service-pie-legend">
        {services.map((service, index) => {
          const count = counts[service];
          const share = total ? Math.round((count / total) * 100) : 0;
          const revenue = appointments
            .filter((appointment) => appointment.service === service)
            .reduce((sum, appointment) => sum + appointment.price_eur, 0);
          return (
            <div className="service-legend-item" key={service}>
              <span className="service-legend-name">
                <i style={{ backgroundColor: serviceColors[index % serviceColors.length] }} aria-hidden="true" />
                {service}
              </span>
              <strong>{share}%</strong>
              <small>{count} {count === 1 ? "réservation" : "réservations"} · {currencyFormatter.format(revenue)}</small>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function AdminStatisticsPage() {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const [period, setPeriod] = useState<RevenuePeriod>("month");
  const [appointments, setAppointments] = useState<RevenueAppointment[]>([]);
  const [currentTime, setCurrentTime] = useState<Date | null>(null);
  const [viewAnchor, setViewAnchor] = useState<Date | null>(null);
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [selectedBucketStart, setSelectedBucketStart] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function checkAccess() {
      if (!supabase) {
        setErrorMessage("La connexion à Supabase n’est pas configurée.");
        setLoading(false);
        return;
      }

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) {
        if (active) {
          setErrorMessage("Impossible de vérifier la connexion. Réessayez.");
          setLoading(false);
        }
        return;
      }
      if (!sessionData.session) {
        if (active) {
          setErrorMessage("Connectez-vous à l’espace coiffeur pour consulter ces statistiques.");
          setLoading(false);
        }
        return;
      }

      const { data: isOwner, error: ownerError } = await supabase.rpc("is_owner");
      if (ownerError || !isOwner) {
        if (active) {
          setErrorMessage("Ce compte n’a pas accès aux statistiques.");
          setLoading(false);
        }
        return;
      }

      const now = new Date();
      if (active) {
        setCurrentTime(now);
        setViewAnchor(now);
        setAuthorized(true);
      }
    }

    void checkAccess();
    return () => {
      active = false;
    };
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !authorized || !viewAnchor) return;
    let active = true;
    const anchor = viewAnchor;

    async function loadRange() {
      const { start, end } = getRevenueRange(anchor, period);
      const allAppointments: RevenueAppointment[] = [];
      const pageSize = 1000;
      let offset = 0;

      while (true) {
        const { data, error } = await supabase
          .from("appointments")
          .select("starts_at, service, price_eur, customer_name, location")
          .eq("status", "confirmed")
          .gte("starts_at", start.toISOString())
          .lt("starts_at", end.toISOString())
          .order("starts_at", { ascending: true })
          .range(offset, offset + pageSize - 1);

        if (error) {
          if (active) {
            setErrorMessage("Impossible de charger les chiffres. Réessayez plus tard.");
            setLoading(false);
          }
          return;
        }

        allAppointments.push(...data);
        if (data.length < pageSize) break;
        offset += pageSize;
      }

      if (active) {
        setAppointments(allAppointments);
        setErrorMessage("");
        setLoading(false);
      }
    }

    void loadRange();
    return () => {
      active = false;
    };
  }, [authorized, period, supabase, viewAnchor]);

  if (loading) {
    return <main className="admin-loading">Chargement des statistiques…</main>;
  }

  if (errorMessage) {
    return (
      <main className="admin-shell">
        <Link className="nav-link" href="/admin">← Retour à mon planning</Link>
        <section className="card admin-card statistics-access-message">
          <h1>Statistiques</h1>
          <p>{errorMessage}</p>
          <Link className="button" href="/admin">Ouvrir l’espace coiffeur</Link>
        </section>
      </main>
    );
  }

  const anchor = viewAnchor ?? currentTime ?? new Date(0);
  const { start: rangeStart, end: rangeEnd } = getRevenueRange(anchor, period);
  const revenueBuckets = getRevenueBuckets(appointments, anchor, period);
  const periodAppointments = appointments;
  const totalRevenue = periodAppointments.reduce((total, appointment) => total + appointment.price_eur, 0);
  const averageBasket = periodAppointments.length ? totalRevenue / periodAppointments.length : 0;
  const periodDescription = period === "day"
    ? "sur 30 jours"
    : period === "week"
      ? "sur 12 semaines"
      : period === "month"
        ? "sur 12 mois"
        : "sur 5 années";
  const rangeLabel = formatRange(rangeStart, rangeEnd);
  const selectedBucket = revenueBuckets.find((bucket) => bucket.start.toISOString() === selectedBucketStart) ?? null;
  const canNavigateBackward = period !== "year" || rangeStart.getFullYear() > 2026;
  const periodChartTitle = period === "day"
    ? "Chiffre d’affaires par jour"
    : period === "week"
      ? "Chiffre d’affaires par semaine"
      : period === "month"
        ? "Chiffre d’affaires par mois"
        : "Chiffre d’affaires par année";

  return (
    <main className="admin-shell">
      <AdminPhotoStrip>
      <div className="admin-header">
        <div>
          <Link className="nav-link" href="/admin">← Retour à mon planning</Link>
          <h1 style={{ marginTop: 16 }}>Mes statistiques</h1>
          <p>Activité {periodDescription} · rendez-vous confirmés</p>
        </div>
        <Link className="button statistics-back-button" href="/admin">Mon planning</Link>
      </div>

      <section className="statistics-kpis" aria-label="Résumé des chiffres">
        <div className="card statistics-kpi">
          <span>Chiffre d’affaires prévisionnel · période</span>
          <strong>{currencyFormatter.format(totalRevenue)}</strong>
        </div>
        <div className="card statistics-kpi">
          <span>Rendez-vous confirmés · période</span>
          <strong>{periodAppointments.length}</strong>
        </div>
        <div className="card statistics-kpi">
          <span>Panier moyen</span>
          <strong>{currencyFormatter.format(averageBasket)}</strong>
        </div>
      </section>

      <section className="card admin-card statistics-card">
        <div className="statistics-section-heading">
          <div>
            <h2>{periodChartTitle}</h2>
            <p>Montant prévu sur {periodDescription}. Cliquez sur une barre pour voir les rendez-vous correspondants.</p>
          </div>
          <div className="statistics-chart-controls">
            <div className="statistics-period-switch" role="group" aria-label="Période du graphique">
              {periodOptions.map((option) => (
                <button
                  className="statistics-period-option"
                  type="button"
                  key={option.id}
                  aria-pressed={period === option.id}
                  onClick={() => {
                    setLoading(true);
                    setErrorMessage("");
                    setSelectedBucketStart(null);
                    setPeriod(option.id);
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div className="statistics-range-navigation" aria-label="Naviguer entre les périodes">
              <button
                className="statistics-arrow-button"
                type="button"
                aria-label="Période précédente"
                title="Période précédente"
                disabled={loading || !canNavigateBackward}
                onClick={() => {
                  if (!viewAnchor) return;
                  setLoading(true);
                  setErrorMessage("");
                  setSelectedBucketStart(null);
                  setViewAnchor(shiftAnchor(viewAnchor, period, -1));
                }}
              >
                ←
              </button>
              <span aria-live="polite">{rangeLabel}</span>
              <button
                className="statistics-arrow-button"
                type="button"
                aria-label="Période suivante"
                title="Période suivante"
                disabled={loading}
                onClick={() => {
                  if (!viewAnchor) return;
                  setLoading(true);
                  setErrorMessage("");
                  setSelectedBucketStart(null);
                  setViewAnchor(shiftAnchor(viewAnchor, period, 1));
                }}
              >
                →
              </button>
            </div>
          </div>
        </div>
        {loading ? (
          <p className="statistics-chart-loading" role="status">Chargement des chiffres…</p>
        ) : (
          <>
            <RevenueBarChart
              buckets={revenueBuckets}
              period={period}
              selectedBucket={selectedBucketStart}
              onSelectBucket={(bucket) => setSelectedBucketStart(bucket.start.toISOString())}
            />
            {selectedBucket && (
              <section className="statistics-orders" aria-live="polite">
                <div className="statistics-section-heading">
                  <div>
                    <h3>Rendez-vous du {selectedBucket.label}</h3>
                    <p>
                      {selectedBucket.matchingAppointments.length
                        ? `${selectedBucket.matchingAppointments.length} rendez-vous · ${currencyFormatter.format(selectedBucket.amount)}`
                        : "Aucun rendez-vous confirmé sur cette période."}
                    </p>
                  </div>
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => setSelectedBucketStart(null)}
                  >
                    Fermer
                  </button>
                </div>
                {selectedBucket.matchingAppointments.length > 0 && (
                  <div className="statistics-orders-list">
                    {selectedBucket.matchingAppointments.map((appointment, index) => (
                      <div className="statistics-order-row" key={`${appointment.starts_at}-${appointment.customer_name}-${index}`}>
                        <div>
                          <strong>
                            {new Intl.DateTimeFormat("fr-FR", {
                              weekday: "short",
                              day: "numeric",
                              month: "short",
                            }).format(new Date(appointment.starts_at))}
                            {" · "}
                            {new Intl.DateTimeFormat("fr-FR", {
                              hour: "2-digit",
                              minute: "2-digit",
                            }).format(new Date(appointment.starts_at))}
                            {" — "}
                            {appointment.customer_name}
                          </strong>
                          <span>{appointment.service}{appointment.location ? ` · ${appointment.location}` : ""}</span>
                        </div>
                        <strong>{currencyFormatter.format(appointment.price_eur)}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
            <section className="statistics-period-pie">
              <div className="statistics-section-heading">
                <div>
                  <h3>Prestations sur cette période</h3>
                  <p>Répartition des réservations entre le {rangeLabel}.</p>
                </div>
              </div>
              {periodAppointments.length ? (
                <ServicePieChart appointments={periodAppointments} />
              ) : (
                <p className="statistics-empty">Aucun rendez-vous confirmé sur cette période.</p>
              )}
            </section>
          </>
        )}
        <p className="statistics-footnote">
          Prévision basée sur les tarifs enregistrés. Elle ne confirme pas que les paiements ont été encaissés.
        </p>
      </section>
      </AdminPhotoStrip>
    </main>
  );
}
