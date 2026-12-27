"use client";

import { useEffect, useMemo, useState } from "react";
import { dateFromKey, localDateKey } from "@/lib/dates";

type MonthCalendarProps = {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  enabledDates?: string[];
  dateCounts?: Record<string, number>;
  allowUnavailable?: boolean;
  label?: string;
};

type CalendarView = {
  visibleMonth: Date;
  todayKey: string;
};

const weekdays = ["Lu", "Ma", "Me", "Je", "Ve", "Sa", "Di"];

function firstOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export default function MonthCalendar({
  selectedDate,
  onSelectDate,
  enabledDates = [],
  dateCounts = {},
  allowUnavailable = false,
  label = "Calendrier des disponibilités",
}: MonthCalendarProps) {
  const [view, setView] = useState<CalendarView | null>(null);
  const availableSet = useMemo(() => new Set(enabledDates), [enabledDates]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const today = new Date();
      setView({
        visibleMonth: firstOfMonth(selectedDate ? dateFromKey(selectedDate) : today),
        todayKey: localDateKey(today),
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedDate]);

  if (!view) {
    return <div className="calendar calendar-loading" aria-label={label}>Chargement du calendrier…</div>;
  }

  const { visibleMonth, todayKey } = view;
  const monthTitle = new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
  }).format(visibleMonth);

  const startOffset = (visibleMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(
    visibleMonth.getFullYear(),
    visibleMonth.getMonth() + 1,
    0,
  ).getDate();
  const previousMonth = new Date(
    visibleMonth.getFullYear(),
    visibleMonth.getMonth() - 1,
    1,
  );
  const todayDate = dateFromKey(todayKey);
  const canGoBack =
    previousMonth.getFullYear() > todayDate.getFullYear() ||
    (previousMonth.getFullYear() === todayDate.getFullYear() &&
      previousMonth.getMonth() >= todayDate.getMonth());

  return (
    <div className="calendar" aria-label={label}>
      <div className="calendar-header">
        <button
          className="calendar-nav"
          type="button"
          aria-label="Mois précédent"
          disabled={!canGoBack}
          onClick={() =>
            setView({ ...view, visibleMonth: previousMonth })
          }
        >
          ‹
        </button>
        <h3>{monthTitle}</h3>
        <button
          className="calendar-nav"
          type="button"
          aria-label="Mois suivant"
          onClick={() =>
            setView({
              ...view,
              visibleMonth: new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1),
            })
          }
        >
          ›
        </button>
      </div>
      <div className="calendar-grid" role="group" aria-label={monthTitle}>
        {weekdays.map((weekday) => (
          <span className="calendar-weekday" key={weekday}>
            {weekday}
          </span>
        ))}
        {Array.from({ length: startOffset }, (_, index) => (
          <span className="calendar-empty" key={`empty-${index}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = index + 1;
          const key = localDateKey(
            new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day),
          );
          const isAvailable = availableSet.has(key);
          const isPast = key < todayKey;
          const isDisabled = isPast || (!allowUnavailable && !isAvailable);
          const count = dateCounts[key] ?? 0;

          return (
            <button
              className={[
                "calendar-day",
                isAvailable ? "calendar-day--available" : "",
                selectedDate === key ? "calendar-day--selected" : "",
                key === todayKey ? "calendar-day--today" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              type="button"
              key={key}
              aria-label={`${new Intl.DateTimeFormat("fr-FR", {
                weekday: "long",
                day: "numeric",
                month: "long",
              }).format(dateFromKey(key))}${isAvailable ? `, ${count} ${allowUnavailable ? "plage" : "créneau"}${count > 1 ? "x" : ""} disponible${count > 1 ? "s" : ""}` : ""}`}
              aria-pressed={selectedDate === key}
              title={isAvailable ? `${count} disponible${count > 1 ? "s" : ""}` : undefined}
              disabled={isDisabled}
              onClick={() => onSelectDate(key)}
            >
              <span>{day}</span>
              {isAvailable && <span className="calendar-day-count">{count}</span>}
            </button>
          );
        })}
      </div>
      <div className="calendar-legend">
        <span className="calendar-legend-dot" aria-hidden="true" />
        <span>{allowUnavailable ? "Plages ouvertes" : "Créneaux réservables"}</span>
      </div>
    </div>
  );
}
