import { lazy, Suspense, useRef, useState } from "react";
import { CalendarDays, LockKeyhole, Plane } from "lucide-react";
import AirlineLogo from "../media/AirlineLogo.jsx";
import ModalShell from "../ui/ModalShell.jsx";
import { ModalLoadingFallback } from "../ui/LoadingFallbacks.jsx";
import { formatINR } from "../../fare/fareEngine.js";
import "./booking.css";

const TicketCard = lazy(() => import("./TicketCard.jsx"));

function FlightSummary({ flight, route, fare, label }) {
  if (!flight) return null;
  const airline = String(flight.airline || flight.flight_id || "Flight").replace(/_/g, " ");
  const flightNumber = flight.flight_id || flight.flight_number || "Flight number unavailable";

  return (
    <article className="sf-booking-flight">
      <div className="sf-booking-flight-heading">
        <span>{label}</span>
        <strong>{formatINR(fare)}<small>/adult</small></strong>
      </div>
      <div className="sf-booking-flight-info">
        <span className="sf-booking-flight-mark">
          <AirlineLogo airline={airline} flightCode={flightNumber} size="small" />
        </span>
        <div>
          <strong>{airline}</strong>
          <span>{flightNumber}</span>
        </div>
      </div>
      <div className="sf-booking-flight-times">
        <span>{flight.departure_time || "Schedule unavailable"}</span>
        <Plane aria-hidden="true" />
        <span>{flight.arrival_time || "Schedule unavailable"}</span>
      </div>
      <p>{route}</p>
    </article>
  );
}

export default function BookingModal({
  onClose,
  onSubmit,
  onViewTrips,
  confirmation,
  originName,
  destinationName,
  departureDate,
  returnDate,
  isRoundTrip,
  selectedOutboundFlight,
  selectedReturnFlight,
  departureFare,
  returnFare,
  bookingBreakdown,
  bookingPerAdult,
  bookingTotal,
  passengerCount,
  cabin,
  fareLocked,
  lockTimer,
  passengerForm,
  onPassengerFormChange,
  error,
  isSubmitting,
  cityNameFor,
  airportCodeFor,
}) {
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const nameInputRef = useRef(null);
  const formRef = useRef(null);
  const nameInvalid = attemptedSubmit && passengerForm.passenger_name.trim().length < 2;
  const emailInvalid = attemptedSubmit && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(passengerForm.passenger_email);

  function handleSubmit(event) {
    event.preventDefault();
    setAttemptedSubmit(true);
    const errors = {
      passenger_name: passengerForm.passenger_name.trim().length < 2
        ? "Enter the primary traveller’s name (at least 2 characters)."
        : "",
      passenger_email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(passengerForm.passenger_email)
        ? ""
        : "Enter a valid email address.",
    };
    setFieldErrors(errors);
    if (errors.passenger_name || errors.passenger_email) return;
    onSubmit(event);
  }

  const routeTitle = `${originName} → ${destinationName}`;
  const subtitle = confirmation
    ? "Your demo booking has been recorded."
    : "Review the fare and add the primary traveller’s contact details.";

  return (
    <ModalShell
      eyebrow={confirmation ? "Booking confirmed" : "Secure your fare"}
      eyebrowIcon={confirmation ? Ticket : Plane}
      title={confirmation ? "Your SmartFare ticket" : "Confirm your trip"}
      subtitle={subtitle}
      maxWidth={960}
      onClose={onClose}
      isPending={isSubmitting}
      initialFocusRef={confirmation ? undefined : nameInputRef}
      footer={!confirmation && (
        <button
          type="submit"
          form="smartfare-booking-form"
          className="btn-grad sf-booking-submit"
          disabled={isSubmitting}
        >
          {isSubmitting && <span className="sf-button-spinner" aria-hidden="true" />}
          {isSubmitting ? "Submitting booking…" : error ? "Retry booking" : "Confirm & generate PNR"}
        </button>
      )}
    >
      {confirmation ? (
        <Suspense fallback={<ModalLoadingFallback maxWidth={960} label="Preparing your demo ticket" />}>
          <TicketCard
            booking={confirmation.booking}
            confirmation={confirmation}
            cityNameFor={cityNameFor}
            airportCodeFor={airportCodeFor}
            onViewTrips={onViewTrips}
          />
        </Suspense>
      ) : (
        <div className="sf-booking-content">
          <div className="sf-booking-mobile-summary">
            <div>
              <span>{routeTitle}</span>
              <strong>{formatINR(bookingTotal)} <small>total</small></strong>
            </div>
            <button
              type="button"
              aria-expanded={summaryExpanded}
              onClick={() => setSummaryExpanded((expanded) => !expanded)}
            >
              {summaryExpanded ? "Hide trip details" : "View trip details"}
            </button>
          </div>

          <form
            id="smartfare-booking-form"
            ref={formRef}
            className="sf-booking-layout"
            noValidate
            onSubmit={handleSubmit}
          >
            <section className={`sf-booking-trip${summaryExpanded ? " is-expanded" : ""}`}>
              <div className="sf-booking-trip-inner">
                <div className="sf-booking-route-title">
                  <span>Your trip</span>
                  <h3>{routeTitle}</h3>
                </div>
                <div className="sf-booking-date-chips">
                  <span><CalendarDays aria-hidden="true" /> {departureDate}</span>
                  {isRoundTrip && <span><CalendarDays aria-hidden="true" /> {returnDate}</span>}
                </div>
                <FlightSummary
                  flight={selectedOutboundFlight}
                  label="Departure"
                  route={`${originName} → ${destinationName}`}
                  fare={departureFare}
                />
                {isRoundTrip && (
                  <FlightSummary
                    flight={selectedReturnFlight}
                    label="Return"
                    route={`${destinationName} → ${originName}`}
                    fare={returnFare}
                  />
                )}
                <div className="sf-booking-breakdown" aria-label="Fare breakup">
                  <h4>Fare breakup</h4>
                  {bookingBreakdown.map((row) => (
                    <div className="sf-booking-breakdown-row" key={row.label}>
                      <span>{row.label}</span>
                      <strong>{formatINR(Number(row.amount || 0))}</strong>
                    </div>
                  ))}
                  <div className="sf-booking-total">
                    <span>Grand total <small>for {passengerCount} traveller{passengerCount === 1 ? "" : "s"}</small></span>
                    <strong>{formatINR(bookingTotal)}</strong>
                    <span className="sf-booking-total-per-adult">{formatINR(bookingPerAdult)}/adult · {cabin}</span>
                  </div>
                </div>
                {fareLocked && (
                  <div className="sf-booking-lock-note">
                    <LockKeyhole aria-hidden="true" />
                    Fare locked · {lockTimer} left
                  </div>
                )}
              </div>
            </section>

            <section className="sf-booking-traveller">
              <div className="sf-booking-route-title">
                <span>Traveller details</span>
                <h3>Primary traveller</h3>
              </div>
              <label className="sf-booking-field" htmlFor="booking-passenger-name">
                <span>Full name</span>
                <input
                  ref={nameInputRef}
                  id="booking-passenger-name"
                  autoComplete="name"
                  type="text"
                  required
                  minLength={2}
                  value={passengerForm.passenger_name}
                  aria-invalid={nameInvalid}
                  aria-describedby={nameInvalid ? "booking-name-error" : "booking-name-help"}
                  onChange={(event) => {
                    onPassengerFormChange({ ...passengerForm, passenger_name: event.target.value });
                    setFieldErrors((current) => ({ ...current, passenger_name: "" }));
                  }}
                  className={nameInvalid ? "is-invalid" : ""}
                />
                {nameInvalid
                  ? <small id="booking-name-error" className="sf-booking-field-error">{fieldErrors.passenger_name || "Enter a name with at least 2 characters."}</small>
                  : <small id="booking-name-help">One name is recorded for this demo booking.</small>}
              </label>
              <label className="sf-booking-field" htmlFor="booking-passenger-email">
                <span>Email address</span>
                <input
                  id="booking-passenger-email"
                  autoComplete="email"
                  type="email"
                  required
                  value={passengerForm.passenger_email}
                  aria-invalid={emailInvalid}
                  aria-describedby={emailInvalid ? "booking-email-error" : "booking-email-help"}
                  onChange={(event) => {
                    onPassengerFormChange({ ...passengerForm, passenger_email: event.target.value });
                    setFieldErrors((current) => ({ ...current, passenger_email: "" }));
                  }}
                  className={emailInvalid ? "is-invalid" : ""}
                />
                {emailInvalid
                  ? <small id="booking-email-error" className="sf-booking-field-error">{fieldErrors.passenger_email || "Enter a valid email address."}</small>
                  : <small id="booking-email-help">Booking updates are associated with this email.</small>}
              </label>
              {error && (
                <div className="sf-booking-error" role="alert">
                  <p>{error}</p>
                  <button type="button" onClick={() => formRef.current?.requestSubmit()}>Retry</button>
                </div>
              )}
              <p className="sf-booking-demo-note">Demo booking. No payment is taken and no real airline ticket is issued.</p>
            </section>
          </form>
        </div>
      )}
    </ModalShell>
  );
}
