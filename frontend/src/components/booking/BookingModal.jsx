import { lazy, Suspense, useRef, useState } from "react";
import { CalendarDays, LockKeyhole, Plane, Ticket } from "lucide-react";
import AirlineLogo from "../media/AirlineLogo.jsx";
import ModalShell from "../ui/ModalShell.jsx";
import { ModalLoadingFallback } from "../ui/LoadingFallbacks.jsx";
import { formatINR } from "../../fare/fareEngine.js";
import "./booking.css";

const TicketCard = lazy(() => import("./TicketCard.jsx"));

function FlightSummary({ flight, route, fare, label }) {
  if (!flight) return null;
  const airline = String(flight.airline || flight.flight_id || "Flight").replace(/_/g, " ");
  const flightNumber = flight.flight_number || flight.flight_id || "Flight number unavailable";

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
  passengerNameCount,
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
  const passengerNames = Array.from(
    { length: passengerNameCount },
    (_, index) => passengerForm.passenger_names?.[index] || "",
  );
  const emailInvalid = attemptedSubmit && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(passengerForm.passenger_email);

  function handleSubmit(event) {
    event.preventDefault();
    setAttemptedSubmit(true);
    const errors = {
      passenger_names: passengerNames.map((name) => name.trim().length < 2
        ? "Enter this traveller’s name (at least 2 characters)."
        : ""),
      passenger_email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(passengerForm.passenger_email)
        ? ""
        : "Enter a valid email address.",
    };
    setFieldErrors(errors);
    if (errors.passenger_names.some(Boolean) || errors.passenger_email) return;
    onSubmit(event, {
      trip_type: isRoundTrip ? "round_trip" : "one_way",
      departure_date: departureDate,
      return_date: isRoundTrip ? returnDate : null,
      passenger_count: passengerCount,
      total_fare_inr: bookingTotal,
      itinerary: [
        {
          date: departureDate,
          flight: selectedOutboundFlight,
          per_adult_fare_inr: departureFare,
        },
        ...(isRoundTrip && selectedReturnFlight
          ? [{
              date: returnDate,
              flight: selectedReturnFlight,
              per_adult_fare_inr: returnFare,
            }]
          : []),
      ],
    });
  }

  const routeTitle = `${originName} → ${destinationName}`;
  const subtitle = confirmation
    ? "Your demo booking has been recorded."
    : "Review the fare and add traveller names and contact details.";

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
                <h3>Traveller names</h3>
              </div>
              {passengerNames.map((name, index) => {
                const nameError = attemptedSubmit && name.trim().length < 2;
                const nameErrorId = `booking-name-error-${index}`;
                return (
                  <label className="sf-booking-field" htmlFor={`booking-passenger-name-${index}`} key={index}>
                    <span>Traveller {index + 1} full name</span>
                    <input
                      ref={index === 0 ? nameInputRef : undefined}
                      id={`booking-passenger-name-${index}`}
                      autoComplete={index === 0 ? "name" : "off"}
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      value={name}
                      aria-invalid={nameError}
                      aria-describedby={nameError ? nameErrorId : "booking-name-help"}
                      onChange={(event) => {
                        const nextNames = [...(passengerForm.passenger_names || [])];
                        nextNames[index] = event.target.value;
                        onPassengerFormChange({ ...passengerForm, passenger_names: nextNames });
                        setFieldErrors((current) => ({
                          ...current,
                          passenger_names: current.passenger_names?.map((error, errorIndex) =>
                            errorIndex === index ? "" : error,
                          ) || [],
                        }));
                      }}
                      className={nameError ? "is-invalid" : ""}
                    />
                    {nameError
                      ? <small id={nameErrorId} className="sf-booking-field-error">{fieldErrors.passenger_names?.[index] || "Enter a name with at least 2 characters."}</small>
                      : index === 0 && <small id="booking-name-help">Enter one name for each adult and child; infant names are not collected in this demo.</small>}
                  </label>
                );
              })}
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
