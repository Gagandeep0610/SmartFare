import { useEffect, useState } from "react";
import { BellRing, CheckCircle2, Pause, Play, Trash2, X } from "lucide-react";
import { formatINR } from "../fare/fareEngine.js";

const STORAGE_KEY = "smartfare_fare_alerts_v1";
const TRIP_TYPES = new Set(["one_way", "round_trip"]);

function readFareAlerts() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { alerts: [], notice: "" };

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { alerts: [], notice: "Saved fare alerts were invalid and have been skipped." };
    }

    const alerts = parsed
      .filter((alert) => {
        const targetFare = Number(alert?.targetFare);
        return (
          alert &&
          typeof alert.id === "string" &&
          typeof alert.origin === "string" &&
          typeof alert.destination === "string" &&
          typeof alert.airline === "string" &&
          TRIP_TYPES.has(alert.tripType) &&
          Number.isFinite(targetFare) &&
          targetFare > 0
        );
      })
      .map((alert) => ({
        ...alert,
        targetFare: Number(alert.targetFare),
        active: alert.active !== false,
      }));

    return {
      alerts,
      notice: alerts.length === parsed.length ? "" : "Some saved fare alerts were invalid and have been skipped.",
    };
  } catch {
    return { alerts: [], notice: "Saved fare alerts could not be read. You can create a new watchlist." };
  }
}

function normalizeAirline(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function tripTypeLabel(tripType) {
  return tripType === "round_trip" ? "Round trip" : "One way";
}

export default function FareAlertPanel({
  open,
  onOpenChange,
  origin,
  destination,
  cityNames = {},
  airline,
  tripType,
  departureDate,
  returnDate,
  cabin,
  fareType,
  currentFare,
  currentFareLabel = "Cheapest fare right now",
}) {
  const [loadedState] = useState(readFareAlerts);
  const [alerts, setAlerts] = useState(loadedState.alerts);
  const [targetFare, setTargetFare] = useState("");
  const [hasChanges, setHasChanges] = useState(false);
  const [storageNotice, setStorageNotice] = useState(loadedState.notice);
  const [formError, setFormError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");

  const currentOrigin = String(origin || "").trim().toUpperCase();
  const currentDestination = String(destination || "").trim().toUpperCase();
  const currentOriginLabel = cityNames[currentOrigin] || currentOrigin;
  const currentDestinationLabel = cityNames[currentDestination] || currentDestination;
  const currentAirline = String(airline || "ALL");
  const currentTripType = TRIP_TYPES.has(tripType) ? tripType : "one_way";
  const currentDepartureDate = String(departureDate || "");
  const currentReturnDate = String(returnDate || "");
  const currentCabin = String(cabin || "Economy");
  const currentFareType = String(fareType || "Regular");
  const hasCurrentFare = Number.isFinite(currentFare) && currentFare > 0;

  const isMatchingAlert = (alert) =>
    alert.origin === currentOrigin &&
    alert.destination === currentDestination &&
    normalizeAirline(alert.airline) === normalizeAirline(currentAirline) &&
    alert.tripType === currentTripType &&
    alert.departureDate === currentDepartureDate &&
    (currentTripType !== "round_trip" || alert.returnDate === currentReturnDate) &&
    alert.cabin === currentCabin &&
    alert.fareType === currentFareType;
  const triggeredAlerts = alerts.filter(
    (alert) => alert.active && isMatchingAlert(alert) && hasCurrentFare && currentFare <= alert.targetFare,
  );

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!hasChanges) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts));
      setStorageNotice("");
      setSaveNotice("Fare alerts saved on this device.");
    } catch {
      setStorageNotice("Fare alerts could not be saved in this browser.");
      setSaveNotice("");
    }
  }, [alerts, hasChanges]);

  const updateAlerts = (update) => {
    setAlerts((current) => update(current));
    setHasChanges(true);
    setSaveNotice("");
  };

  const handleCreateAlert = (event) => {
    event.preventDefault();
    const parsedTarget = Number(targetFare);
    if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
      setFormError("Enter a target fare greater than ₹0.");
      return;
    }
    if (!currentOrigin || !currentDestination || currentOrigin === currentDestination) {
      setFormError("Select two different airports before creating an alert.");
      return;
    }

    const alert = {
      id: `fare-alert-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      origin: currentOrigin,
      destination: currentDestination,
      airline: currentAirline,
      tripType: currentTripType,
      departureDate: currentDepartureDate,
      returnDate: currentReturnDate,
      cabin: currentCabin,
      fareType: currentFareType,
      targetFare: parsedTarget,
      active: true,
      createdAt: new Date().toISOString(),
    };

    updateAlerts((current) => [...current, alert]);
    setTargetFare("");
    setFormError("");
  };

  const toggleAlert = (id) => {
    updateAlerts((current) =>
      current.map((alert) => (alert.id === id ? { ...alert, active: !alert.active } : alert)),
    );
  };

  const deleteAlert = (id) => {
    updateAlerts((current) => current.filter((alert) => alert.id !== id));
  };

  return (
    <>
      {triggeredAlerts.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-24 right-4 z-40 flex max-w-sm items-start gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-950 shadow-xl"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold">Fare alert reached</p>
            <p className="mt-0.5 text-xs">
              {currentFareLabel}: {formatINR(currentFare)} is at or below{" "}
              {triggeredAlerts.length === 1 ? "your target" : `${triggeredAlerts.length} active targets`}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            className="pointer-events-auto shrink-0 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
          >
            View
          </button>
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) onOpenChange(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="fare-alert-title"
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="mb-1 flex items-center gap-2 text-sky-700">
                  <BellRing className="h-5 w-5" />
                  <span className="text-xs font-black uppercase tracking-wider">Fare watchlist</span>
                </div>
                <h2 id="fare-alert-title" className="text-xl font-black text-slate-900">
                  Fare alerts
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {currentOriginLabel} → {currentDestinationLabel} · {currentAirline === "ALL" ? "All airlines" : currentAirline} ·{" "}
                  {tripTypeLabel(currentTripType)} · Depart {currentDepartureDate}
                  {currentTripType === "round_trip" ? ` · Return ${currentReturnDate}` : ""} · {currentCabin} · {currentFareType}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close fare alerts"
                onClick={() => onOpenChange(false)}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-sky-800">{currentFareLabel}</p>
              <p className="mt-1 text-2xl font-black text-slate-900">
                {hasCurrentFare ? formatINR(currentFare) : "Fare unavailable"}
              </p>
              {hasCurrentFare && <p className="mt-1 text-xs font-semibold text-slate-600">Per adult</p>}
              <p className="mt-1 text-xs text-slate-600">
                Alerts apply to this route, dates, trip type, cabin, fare type, and airline filter.
              </p>
            </div>

            <form onSubmit={handleCreateAlert} className="mt-5 rounded-2xl border border-slate-200 p-4">
              <label htmlFor="fare-alert-target" className="block text-sm font-extrabold text-slate-900">
                Alert me when fare is at or below
              </label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-3 top-2.5 font-bold text-slate-500">₹</span>
                  <input
                    id="fare-alert-target"
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={targetFare}
                    onChange={(event) => {
                      setTargetFare(event.target.value);
                      setFormError("");
                    }}
                    placeholder="Target fare in INR"
                    className="w-full rounded-xl border border-slate-300 py-2.5 pl-8 pr-3 text-sm font-semibold outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-sky-700"
                >
                  <BellRing className="h-4 w-4" />
                  Create alert
                </button>
              </div>
              {formError && <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">{formError}</p>}
              {storageNotice && <p role="status" className="mt-2 text-xs font-semibold text-amber-800">{storageNotice}</p>}
              {saveNotice && <p role="status" className="mt-2 text-xs font-semibold text-emerald-700">{saveNotice}</p>}
            </form>

            <div className="mt-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-black text-slate-900">Your alerts ({alerts.length})</h3>
                {triggeredAlerts.length > 0 && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
                    {triggeredAlerts.length} target{triggeredAlerts.length === 1 ? "" : "s"} reached
                  </span>
                )}
              </div>

              {alerts.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-500">
                  No fare alerts yet. Set a target above to start watching this trip.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {alerts.slice().reverse().map((alert) => {
                    const matches = isMatchingAlert(alert);
                    const reached = alert.active && matches && hasCurrentFare && currentFare <= alert.targetFare;
                    return (
                      <li
                        key={alert.id}
                        className={`rounded-2xl border p-4 ${
                          reached
                            ? "border-emerald-300 bg-emerald-50"
                            : alert.active
                              ? "border-slate-200 bg-white"
                              : "border-slate-200 bg-slate-50"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-black text-slate-900">
                              {cityNames[alert.origin] || alert.origin} → {cityNames[alert.destination] || alert.destination} · {alert.airline === "ALL" ? "All airlines" : alert.airline} ·{" "}
                              {tripTypeLabel(alert.tripType)} · Depart {alert.departureDate || "—"}
                              {alert.tripType === "round_trip" ? ` · Return ${alert.returnDate || "—"}` : ""}
                              {alert.cabin ? ` · ${alert.cabin}` : ""}{alert.fareType ? ` · ${alert.fareType}` : ""}
                            </p>
                            <p className="mt-1 text-xs text-slate-600">
                              Target {formatINR(alert.targetFare)}
                              {matches && hasCurrentFare ? ` · Current ${formatINR(currentFare)}` : ""}
                            </p>
                            <p className={`mt-1 text-xs font-extrabold ${reached ? "text-emerald-800" : "text-slate-500"}`}>
                              {reached
                                ? "Target reached — fare is at or below your limit"
                                : !alert.active
                                  ? "Paused"
                                  : matches
                                    ? "Monitoring this selection"
                                    : "Active — will match when this selection is current"}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              aria-pressed={alert.active}
                              onClick={() => toggleAlert(alert.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                            >
                              {alert.active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                              {alert.active ? "Pause" : "Activate"}
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${alert.origin} to ${alert.destination} fare alert`}
                              onClick={() => deleteAlert(alert.id)}
                              className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
