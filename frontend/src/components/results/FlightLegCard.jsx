import { Check, ChevronDown } from "lucide-react";
import AirlineLogo from "../media/AirlineLogo.jsx";
import FlightDetailsPanel from "./FlightDetailsPanel.jsx";
import { isLegacyCarrier } from "./legacyCarriers.js";
import { formatINR } from "../../fare/fareEngine.js";

const LEGACY_CARRIER_TOOLTIP =
  "Historical data. This airline no longer operates under this name.";

function formatDuration(flight) {
  const numeric = Number(flight?.duration_hrs);
  if (!Number.isFinite(numeric) || numeric < 0) return flight?.duration || null;
  const minutes = Math.round(numeric * 60);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return `${hours ? `${hours}h` : ""}${remainder ? `${hours ? " " : ""}${remainder}m` : ""}` || "0m";
}

function formatLayoverDuration(value) {
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours < 0) return null;
  const minutes = Math.round(hours * 60);
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function arrivalIsNextDay(flight) {
  const departure = String(flight?.departure_time || "").match(/^(\d{1,2}):(\d{2})$/);
  const arrival = String(flight?.arrival_time || "").match(/^(\d{1,2}):(\d{2})$/);
  const duration = Number(flight?.duration_hrs);
  if (!departure || !arrival || !Number.isFinite(duration)) return false;
  return (
    Number(departure[1]) * 60 +
      Number(departure[2]) +
      Math.round(duration * 60) >= 1440
  );
}

export default function FlightLegCard({
  flight,
  airline,
  flightNumber,
  sourceCode,
  destinationCode,
  sourceName,
  destinationName,
  sourceAirportName,
  destinationAirportName,
  farePerAdult,
  fareBreakdown,
  fareTotal,
  cabin,
  selected,
  expanded,
  onSelect,
  onToggleDetails,
  onKeyDown,
  cardRef,
  legacy = isLegacyCarrier(flight),
}) {
  const stops = Number(flight?.stops_num ?? flight?.stops);
  const layoverCity = flight?.layover_city || flight?.layover_airport;
  const layoverDuration = formatLayoverDuration(
    flight?.layover_duration_hrs ?? flight?.layover_hrs,
  );
  const stopDescription =
    stops === 0
      ? "Non stop"
      : [
          Number.isFinite(stops) ? `${stops} stop${stops === 1 ? "" : "s"}` : "Stops unavailable",
          layoverCity,
          layoverDuration && `${layoverDuration} layover`,
        ].filter(Boolean).join(" · ");

  return (
    <article
      ref={cardRef}
      className={`sf-flight-leg-card${selected ? " is-selected" : ""}`}
      role="radio"
      aria-checked={selected}
      tabIndex={selected ? 0 : -1}
      aria-label={`${airline} ${flightNumber}, ${sourceName} to ${destinationName}, ${formatINR(farePerAdult)} per adult`}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget) onKeyDown(event);
      }}
    >
      <div className="sf-flight-leg-header">
        <div className="sf-flight-leg-airline">
          <AirlineLogo airline={airline} flightCode={flightNumber} size="default" />
          <div>
            <strong>{airline}</strong>
            <span>{flightNumber}</span>
          </div>
        </div>
        <div className="sf-flight-leg-price">
          <strong>{formatINR(farePerAdult)}</strong>
          <span>/adult</span>
        </div>
        <span className="sf-flight-leg-radio" aria-hidden="true">
          {selected && <Check />}
        </span>
      </div>

      <div className="sf-flight-leg-route">
        <div className="sf-flight-leg-endpoint">
          <strong>
            {flight?.departure_time || "Time unavailable"}
          </strong>
          <span>{sourceCode}</span>
        </div>
        <div className="sf-flight-leg-middle">
          <span>{formatDuration(flight) || "Duration unavailable"}</span>
          <span className="sf-flight-leg-route-line" aria-hidden="true">
            {Array.from({ length: Number.isFinite(stops) ? Math.max(0, stops) : 0 }, (_, index) => (
              <i key={index} />
            ))}
          </span>
          <span className={stops === 0 ? "is-nonstop" : ""}>
            {stopDescription}
          </span>
        </div>
        <div className="sf-flight-leg-endpoint is-arrival">
          <strong>
            {flight?.arrival_time || "Time unavailable"}
            {arrivalIsNextDay(flight) && <sup>+1 day</sup>}
          </strong>
          <span>{destinationCode}</span>
        </div>
      </div>

      {(legacy || flight?.prediction_label) && (
        <div className="sf-flight-leg-chips">
          {flight?.prediction_label && <span className="sf-flight-prediction-chip">{flight.prediction_label}</span>}
          {legacy && (
            <span
              className="sf-flight-legacy-chip"
              title={LEGACY_CARRIER_TOOLTIP}
              aria-label={`Legacy carrier. ${LEGACY_CARRIER_TOOLTIP}`}
            >
              Legacy carrier
            </span>
          )}
        </div>
      )}

      <div className="sf-flight-leg-footer">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={(event) => {
            event.stopPropagation();
            onToggleDetails();
          }}
        >
          Flight details <ChevronDown aria-hidden="true" />
        </button>
      </div>

      <div
        className={`sf-flight-details-collapse${expanded ? " is-open" : ""}`}
        aria-hidden={!expanded}
        inert={!expanded}
        tabIndex={expanded ? 0 : -1}
        onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.contains(document.activeElement)) {
            event.stopPropagation();
            onToggleDetails();
          }
        }}
      >
        {expanded && (
          <FlightDetailsPanel
            flight={flight}
            sourceCode={sourceCode}
            destinationCode={destinationCode}
            sourceName={sourceName}
            destinationName={destinationName}
            sourceAirportName={sourceAirportName}
            destinationAirportName={destinationAirportName}
            fareBreakdown={fareBreakdown}
            total={fareTotal}
            cabin={cabin}
          />
        )}
      </div>
    </article>
  );
}
