import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import AirlineLogo from "../media/AirlineLogo.jsx";
import FlightDetailsPanel from "./FlightDetailsPanel.jsx";
import { formatINR } from "../../fare/fareEngine.js";

function FareLegSummary({ label, flight, sourceCode, destinationCode, sourceName, destinationName, price }) {
  if (!flight) return null;
  const airline = String(flight.airline || flight.flight_id || "Flight").replace(/_/g, " ");
  const flightNumber = flight.flight_id || flight.flight_number || "";

  return (
    <div className="sf-sticky-leg">
      <div className="sf-sticky-leg-title">
        <span>{label}</span>
        <AirlineLogo airline={airline} flightCode={flightNumber} size="small" />
        <strong>{airline}</strong>
      </div>
      <div className="sf-sticky-leg-times">
        <span>{flight.departure_time || "—"}</span>
        <span aria-hidden="true">→</span>
        <span>{flight.arrival_time || "—"}</span>
      </div>
      <div className="sf-sticky-leg-route">{sourceName} → {destinationName} · {formatINR(price)} /adult</div>
      <span className="sr-only">{sourceCode} to {destinationCode}</span>
    </div>
  );
}

export default function StickyFareBar({
  tripType,
  selectedOutboundFlight,
  selectedReturnFlight,
  origin,
  destination,
  originName,
  destinationName,
  departurePerAdult,
  returnPerAdult,
  totalPerAdult,
  grandTotal,
  passengerCount,
  cabin,
  fareBreakdown,
  returnFareBreakdown,
  departureTotal,
  returnTotal,
  priceLocked,
  formattedLockTimer,
  disabled,
  onTogglePriceLock,
  onBookNow,
}) {
  const [expanded, setExpanded] = useState(false);
  const [activeLeg, setActiveLeg] = useState("departure");
  const roundTrip = tripType === "round_trip";
  const tabsId = useId();
  const departureTabRef = useRef(null);
  const returnTabRef = useRef(null);

  useEffect(() => {
    if (!expanded) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [expanded]);

  const handleTabKeyDown = (event) => {
    let nextLeg;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      nextLeg = activeLeg === "departure" ? "return" : "departure";
    } else if (event.key === "Home") {
      nextLeg = "departure";
    } else if (event.key === "End") {
      nextLeg = "return";
    } else {
      return;
    }

    event.preventDefault();
    setActiveLeg(nextLeg);
    (nextLeg === "departure" ? departureTabRef : returnTabRef).current?.focus();
  };

  const currentFlight = activeLeg === "return" ? selectedReturnFlight : selectedOutboundFlight;
  const currentFareBreakdown = activeLeg === "return" ? returnFareBreakdown : fareBreakdown;
  const currentTotal = activeLeg === "return" ? returnTotal : departureTotal;

  return (
    <div className={`sf-sticky-bar${expanded ? " is-expanded" : ""}${disabled ? " is-disabled" : ""}`}>
      <div className="sf-sticky-bar-header">
        <div className="sf-sticky-legs">
          <FareLegSummary
            label="Departure"
            flight={selectedOutboundFlight}
            sourceCode={origin}
            destinationCode={destination}
            sourceName={originName}
            destinationName={destinationName}
            price={departurePerAdult}
          />
          {roundTrip && <span className="sf-sticky-divider" aria-hidden="true" />}
          {roundTrip && (
            <FareLegSummary
              label="Return"
              flight={selectedReturnFlight}
              sourceCode={destination}
              destinationCode={origin}
              sourceName={destinationName}
              destinationName={originName}
              price={returnPerAdult}
            />
          )}
        </div>

        <button
          type="button"
          className="sf-sticky-total-block"
          aria-label={`${expanded ? "Collapse" : "Expand"} fare details. Grand total ${formatINR(grandTotal)} for ${passengerCount} traveller${passengerCount === 1 ? "" : "s"}`}
          aria-expanded={expanded}
          aria-controls={`${tabsId}-details`}
          onClick={() => setExpanded((open) => !open)}
        >
          <strong>{formatINR(totalPerAdult)}<small>/adult</small></strong>
          <span>Grand total {formatINR(grandTotal)} for {passengerCount} traveller{passengerCount === 1 ? "" : "s"}</span>
        </button>

        <div className="sf-sticky-actions">
          <button
            type="button"
            className="sf-sticky-book btn-grad"
            disabled={disabled}
            onClick={onBookNow}
          >
            BOOK NOW
          </button>
          <button
            type="button"
            className={`sf-sticky-lock${priceLocked ? " is-locked" : ""}`}
            disabled={disabled}
            aria-pressed={priceLocked}
            onClick={onTogglePriceLock}
          >
            {priceLocked ? `PRICE LOCKED ${formattedLockTimer}` : "LOCK PRICE"}
          </button>
        </div>

        <button
          type="button"
          className="sf-sticky-expand"
          aria-label={expanded ? "Collapse fare details" : "Expand fare details"}
          aria-expanded={expanded}
          aria-controls={`${tabsId}-details`}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}
        </button>
      </div>

      {expanded && (
        <div id={`${tabsId}-details`} className="sf-sticky-expanded-panel">
          {roundTrip && (
            <div
              className="sf-sticky-leg-tabs"
              role="tablist"
              aria-label="Fare details by leg"
              onKeyDown={handleTabKeyDown}
            >
              <button
                ref={departureTabRef}
                type="button"
                role="tab"
                id={`${tabsId}-departure`}
                aria-controls={`${tabsId}-panel`}
                aria-selected={activeLeg === "departure"}
                tabIndex={activeLeg === "departure" ? 0 : -1}
                onClick={() => setActiveLeg("departure")}
              >
                DEPART: {origin} → {destination}
              </button>
              <button
                ref={returnTabRef}
                type="button"
                role="tab"
                id={`${tabsId}-return`}
                aria-controls={`${tabsId}-panel`}
                aria-selected={activeLeg === "return"}
                tabIndex={activeLeg === "return" ? 0 : -1}
                onClick={() => setActiveLeg("return")}
              >
                RETURN: {destination} → {origin}
              </button>
            </div>
          )}
          <div
            role={roundTrip ? "tabpanel" : undefined}
            id={roundTrip ? `${tabsId}-panel` : undefined}
            aria-labelledby={
              roundTrip ? `${tabsId}-${activeLeg === "return" ? "return" : "departure"}` : undefined
            }
            tabIndex={roundTrip ? 0 : undefined}
          >
            {currentFlight && (
              <FlightDetailsPanel
                flight={currentFlight}
                sourceCode={activeLeg === "return" ? destination : origin}
                destinationCode={activeLeg === "return" ? origin : destination}
                sourceName={activeLeg === "return" ? destinationName : originName}
                destinationName={activeLeg === "return" ? originName : destinationName}
                sourceAirportName={activeLeg === "return" ? destinationName : originName}
                destinationAirportName={activeLeg === "return" ? originName : destinationName}
                fareBreakdown={currentFareBreakdown}
                total={currentTotal}
                cabin={cabin}
                showCabinBanner={false}
              />
            )}
            <button
              type="button"
              className="sf-sticky-sheet-lock"
              disabled={disabled}
              aria-pressed={priceLocked}
              onClick={onTogglePriceLock}
            >
              {priceLocked ? `PRICE LOCKED ${formattedLockTimer}` : "LOCK PRICE"}
            </button>
            <p className="sf-sticky-expanded-total">
              Grand total {formatINR(grandTotal)} for {passengerCount} traveller{passengerCount === 1 ? "" : "s"}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
