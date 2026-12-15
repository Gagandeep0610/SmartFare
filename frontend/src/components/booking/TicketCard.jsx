import { useRef, useState } from "react";
import { Check, Copy, Download, Printer, Ticket as TicketIcon } from "lucide-react";
import AirlineLogo from "../media/AirlineLogo.jsx";
import { formatINR } from "../../fare/fareEngine.js";
import "./booking.css";

function formatTravelDate(value) {
  if (!value) return "Date not recorded";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function TicketLeg({ leg, booking, confirmation, cityNameFor, airportCodeFor, compact, index }) {
  const flight = leg.flight || {};
  const source = flight.source_city || booking?.source_city || "";
  const destination = flight.destination_city || booking?.destination_city || "";
  const sourceCode = airportCodeFor?.(source) || source;
  const destinationCode = airportCodeFor?.(destination) || destination;
  const airline = String(flight.airline || booking?.airline || "SmartFare demo").replace(/_/g, " ");
  const flightNumber = flight.flight_id || flight.flight_code || flight.flight_number || booking?.flight_code || "SF-101";
  const passenger = confirmation?.passengerName || booking?.passenger_name || "Passenger";
  const cabin = confirmation?.cabin || flight.travel_class || booking?.travel_class || "Economy";
  const departureDate = leg.date || booking?.departure_date;
  const departureTime = flight.departure_time || booking?.departure_time || "Schedule unavailable";
  const arrivalTime = flight.arrival_time || booking?.arrival_time || "Schedule unavailable";
  const perAdult = Number(leg.perAdultFare ?? flight.per_adult_inr ?? booking?.predicted_fare_inr);
  const total = Number(confirmation?.total ?? booking?.predicted_fare_inr);
  const city = (code) => cityNameFor?.(airportCodeFor?.(code) || code) || code || "—";

  return (
    <article className={`sf-ticket-card${compact ? " is-compact" : ""}`} aria-label={`Ticket ${index + 1}: ${city(source)} to ${city(destination)}`}>
      <div className="sf-ticket-main">
        <div className="sf-ticket-brand">
          <span className="sf-ticket-brand-mark"><TicketIcon aria-hidden="true" /></span>
          <span>SmartFare <small>DEMO TICKET</small></span>
        </div>
        <div className="sf-ticket-route">
          <div>
            <strong>{sourceCode || "—"}</strong>
            <span>{city(source)}</span>
          </div>
          <span className="sf-ticket-route-line" aria-hidden="true"><i /><i /><i /></span>
          <div>
            <strong>{destinationCode || "—"}</strong>
            <span>{city(destination)}</span>
          </div>
        </div>
        <div className="sf-ticket-flight">
          <AirlineLogo airline={airline} flightCode={flightNumber} size="default" />
          <div>
            <strong>{airline}</strong>
            <span>{flightNumber}</span>
          </div>
          <span className="sf-ticket-cabin">{cabin}</span>
        </div>
        <div className="sf-ticket-details">
          <div><small>DATE</small><strong>{formatTravelDate(departureDate)}</strong></div>
          <div><small>TIME BUCKET</small><strong>{departureTime} → {arrivalTime}</strong></div>
          <div><small>PASSENGER</small><strong>{passenger}</strong></div>
          {Number.isFinite(perAdult) && (
            <div><small>PER ADULT</small><strong>{formatINR(perAdult)}</strong></div>
          )}
        </div>
        {!departureDate && !confirmation && (
          <p className="sf-ticket-record-note">The booking API does not include travel dates in saved booking records.</p>
        )}
      </div>

      <aside className="sf-ticket-stub">
        <span className="sf-ticket-stub-label">BOOKING REFERENCE</span>
        <strong className="sf-ticket-pnr">{booking?.pnr || "—"}</strong>
        <span className="sf-ticket-status">{booking?.status || "CONFIRMED"} <Check aria-hidden="true" /></span>
        <div className="sf-ticket-total">
          <small>{confirmation ? "TRIP TOTAL" : "FARE ESTIMATE"}</small>
          <strong>{Number.isFinite(total) ? formatINR(total) : "—"}</strong>
        </div>
      </aside>
    </article>
  );
}

export default function TicketCard({
  booking,
  confirmation,
  cityNameFor,
  airportCodeFor,
  variant = "full",
  onViewTrips,
  onDownload,
  onCancel,
}) {
  const printRootRef = useRef(null);
  const [copyMessage, setCopyMessage] = useState("");
  const compact = variant === "compact";
  const legs = Array.isArray(confirmation?.legs) && confirmation.legs.length > 0
    ? confirmation.legs
    : [{ flight: booking, date: booking?.departure_date, perAdultFare: booking?.predicted_fare_inr }];

  async function copyPnr() {
    try {
      await navigator.clipboard.writeText(String(booking?.pnr || ""));
      setCopyMessage("PNR copied");
    } catch (error) {
      setCopyMessage(`Could not copy PNR: ${error.message || "clipboard access was denied"}`);
    }
  }

  function printTicket() {
    const root = printRootRef.current;
    if (!root) return;
    root.dataset.printActive = "true";
    const clearPrintTarget = () => {
      delete root.dataset.printActive;
      document.body.classList.remove("sf-ticket-printing");
      window.removeEventListener("afterprint", clearPrintTarget);
    };
    document.body.classList.add("sf-ticket-printing");
    window.addEventListener("afterprint", clearPrintTarget, { once: true });
    window.print();
  }

  return (
    <div className={`sf-ticket-print-root${compact ? " is-compact" : ""}`} ref={printRootRef}>
      <div className="sf-ticket-stack">
        {legs.map((leg, index) => (
          <TicketLeg
            key={`${booking?.pnr || "ticket"}-${leg.flight?.flight_id || index}`}
            leg={leg}
            booking={booking}
            confirmation={confirmation}
            cityNameFor={cityNameFor}
            airportCodeFor={airportCodeFor}
            compact={compact}
            index={index}
          />
        ))}
      </div>
      <p className="sf-ticket-demo-note">Demo booking. No payment is taken and no real airline ticket is issued.</p>
      <div className="sf-ticket-actions">
        <button type="button" className="sf-ticket-action sf-ticket-copy" onClick={copyPnr}>
          <Copy aria-hidden="true" /> Copy PNR
        </button>
        {onDownload && (
          <button type="button" className="sf-ticket-action" onClick={onDownload}>
            <Download aria-hidden="true" /> Download booking PDF
          </button>
        )}
        {onCancel && booking?.status === "CONFIRMED" && (
          <button type="button" className="sf-ticket-action is-danger" onClick={onCancel}>
            Cancel booking
          </button>
        )}
        <button type="button" className="sf-ticket-action" onClick={printTicket}>
          <Printer aria-hidden="true" /> Print / Save as PDF
        </button>
        {onViewTrips && (
          <button type="button" className="sf-ticket-action is-primary" onClick={onViewTrips}>
            View My Trips
          </button>
        )}
      </div>
      {copyMessage && <p className="sf-ticket-copy-status" role="status">{copyMessage}</p>}
    </div>
  );
}
