import { lazy, Suspense } from "react";
import { PageLoadingFallback } from "./LoadingFallbacks.jsx";

const TicketCard = lazy(() => import("../booking/TicketCard.jsx"));

export default function MyTripsPage({
  bookings,
  error,
  hasToken,
  onSignIn,
  onDownloadPdf,
  onCancel,
  cityNameFor,
  airportCodeFor,
}) {
  return (
    <section className="sf-my-trips-page" aria-label="Saved bookings">
      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {!hasToken && (
        <button type="button" onClick={onSignIn} className="text-sm text-sky-600 font-bold underline">
          Sign in to view bookings
        </button>
      )}
      {hasToken && bookings.length === 0 && <p className="text-sm text-slate-500">No bookings yet.</p>}
      <div className="sf-my-trips-grid">
        <Suspense fallback={<PageLoadingFallback label="Loading saved ticket" />}>
          {bookings.map((booking) => (
            <TicketCard
              key={booking.pnr}
              booking={booking}
              variant="compact"
              cityNameFor={cityNameFor}
              airportCodeFor={airportCodeFor}
              onDownload={() => onDownloadPdf(booking.pnr)}
              onCancel={() => onCancel(booking.pnr)}
            />
          ))}
        </Suspense>
      </div>
    </section>
  );
}
