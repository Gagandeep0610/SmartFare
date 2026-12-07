import { useEffect } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, TrendingDown, TrendingUp, X } from "lucide-react";
import { formatINR } from "../fare/fareEngine.js";

function FareTrendTooltip({ active, payload }) {
  if (!active || !Array.isArray(payload) || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point || !Number.isFinite(point.fare)) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg">
      <p className="font-extrabold text-slate-900">{point.label}</p>
      <p className="mt-1 text-sky-700">{point.travelDate}</p>
      <p className="mt-1 font-black text-slate-900">{formatINR(point.fare)}</p>
    </div>
  );
}

function getNiceFareAxis(values) {
  if (values.length === 0) return { domain: [0, 1], ticks: [0, 1] };
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const padding = maximum === minimum ? Math.max(1, maximum * 0.1) : (maximum - minimum) * 0.1;
  const rawMinimum = Math.max(0, minimum - padding);
  const rawMaximum = maximum + padding;
  const rawStep = (rawMaximum - rawMinimum) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep || 1));
  const normalizedStep = rawStep / magnitude;
  const step = (normalizedStep <= 1 ? 1 : normalizedStep <= 2 ? 2 : normalizedStep <= 5 ? 5 : 10) * magnitude;
  const domainMinimum = Math.floor(rawMinimum / step) * step;
  const domainMaximum = Math.ceil(rawMaximum / step) * step;
  const ticks = [];
  for (let tick = domainMinimum; tick <= domainMaximum; tick += step) {
    ticks.push(Math.round(tick));
  }
  return { domain: [domainMinimum, domainMaximum], ticks };
}

export default function FareHistoryModal({
  open,
  onClose,
  points,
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
  embedded = false,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const safePoints = Array.isArray(points)
    ? points.filter(
        (point) =>
          point &&
          typeof point.label === "string" &&
          typeof point.travelDate === "string" &&
          Number.isFinite(point.fare) &&
          point.fare > 0,
      )
    : [];
  const fares = safePoints.map((point) => point.fare);
  const fareAxis = getNiceFareAxis(fares);
  const minimumFare = fares.length > 0 ? Math.min(...fares) : null;
  const averageFare = fares.length > 0 ? fares.reduce((total, fare) => total + fare, 0) / fares.length : null;
  const safeCurrentFare = Number.isFinite(currentFare) && currentFare > 0 ? currentFare : null;
  const nearLow = safeCurrentFare !== null && minimumFare !== null && safeCurrentFare <= minimumFare * 1.05;
  const belowAverage = safeCurrentFare !== null && averageFare !== null && safeCurrentFare < averageFare;
  const aboveAverage = safeCurrentFare !== null && averageFare !== null && safeCurrentFare > averageFare;
  const route = `${cityNames[origin] || origin || "—"} → ${cityNames[destination] || destination || "—"}`;
  const tripLabel = tripType === "round_trip" ? "Round trip" : "One way";

  return (
    <div
      className={embedded ? "sf-fare-history-page" : "fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"}
      onClick={(event) => {
        if (!embedded && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role={embedded ? "region" : "dialog"}
        aria-modal={embedded ? undefined : "true"}
        aria-labelledby="fare-history-title"
        className={embedded
          ? "sf-fare-history-panel w-full rounded-3xl bg-white p-5 shadow-2xl sm:p-7"
          : "max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7"}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-sky-700">
              <TrendingUp className="h-5 w-5" />
              <span className="text-xs font-black uppercase tracking-wider">Fare history & price trend</span>
            </div>
            <h2 id="fare-history-title" className="text-xl font-black text-slate-900">
              Fare History & Price Trend
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {route} · {airline === "ALL" ? "All airlines" : airline || "Default airline"} · {tripLabel} · Depart {departureDate || "—"}
              {tripType === "round_trip" ? ` · Return ${returnDate || "—"}` : ""} · {cabin || "Economy"} · {fareType || "Regular"}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close fare history"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-950">
          Deterministic fare-engine estimates for travel-date windows around your selected departure. These are illustrative estimates, not recorded past ticket prices.
        </div>

        {safePoints.length === 0 || safeCurrentFare === null ? (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <p className="font-extrabold text-slate-800">Trend unavailable</p>
            <p className="mt-1 text-sm text-slate-500">Choose a valid route and travel date to see fare estimates.</p>
          </div>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Trend low</p>
                <p className="mt-1 text-xl font-black text-slate-900">{formatINR(minimumFare)}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Trend average</p>
                <p className="mt-1 text-xl font-black text-slate-900">{formatINR(averageFare)}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Cheapest fare right now</p>
                <p className="mt-1 text-xl font-black text-slate-900">{formatINR(safeCurrentFare)}</p>
                <p className="mt-1 text-xs font-semibold text-slate-500">Per adult</p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2" aria-live="polite">
              {nearLow && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-extrabold text-emerald-800">
                  <TrendingDown className="h-4 w-4" />
                  At or near the trend low (within 5%)
                </span>
              )}
              {belowAverage && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1.5 text-xs font-extrabold text-sky-800">
                  <CheckCircle2 className="h-4 w-4" />
                  Current fare is below average
                </span>
              )}
              {!nearLow && !belowAverage && (
                <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-extrabold text-amber-900">
                  {aboveAverage ? "Current fare is above the trend average" : "Current fare is at the trend average"}
                </span>
              )}
            </div>

            <div className="mt-4 h-64 w-full rounded-2xl border border-slate-200 bg-white p-3 sm:h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={safePoints} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="fareHistoryFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0284c7" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#0284c7" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis
                    width={76}
                    tick={{ fontSize: 11 }}
                    tickFormatter={formatINR}
                    domain={fareAxis.domain}
                    ticks={fareAxis.ticks}
                  />
                  <Tooltip content={<FareTrendTooltip />} />
                  {averageFare !== null && (
                    <ReferenceLine y={averageFare} stroke="#f59e0b" strokeDasharray="5 5" />
                  )}
                  <Area
                    type="monotone"
                    dataKey="fare"
                    stroke="#0284c7"
                    strokeWidth={3}
                    fill="url(#fareHistoryFill)"
                    activeDot={{ r: 5 }}
                    dot={{ r: 3 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-right text-[11px] text-slate-500">Dashed line: trend average · x-axis: departure-date window</p>
          </>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
