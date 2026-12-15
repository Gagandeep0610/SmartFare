import { Armchair } from "lucide-react";
import ManifestImage from "../media/ManifestImage.jsx";
import useAssetManifest from "../media/useAssetManifest.js";
import { formatINR } from "../../fare/fareEngine.js";

function formatDuration(hours) {
  const duration = Number(hours);
  if (!Number.isFinite(duration) || duration < 0) return null;
  const minutes = Math.round(duration * 60);
  const wholeHours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return wholeHours > 0
    ? `${wholeHours}h${remainingMinutes ? ` ${remainingMinutes}m` : ""}`
    : `${remainingMinutes}m`;
}

function cabinSlug(cabin) {
  const normalized = String(cabin || "").toLowerCase();
  if (normalized.includes("business")) return "cabin-business";
  if (normalized.includes("premium")) return "cabin-premium";
  return "cabin-economy";
}

export default function FlightDetailsPanel({
  flight,
  sourceCode,
  destinationCode,
  sourceName,
  destinationName,
  sourceAirportName,
  destinationAirportName,
  fareBreakdown = [],
  total,
  cabin,
  showCabinBanner = true,
}) {
  const manifest = useAssetManifest();
  const layoverCity = flight?.layover_city || flight?.layover_airport;
  const layoverDuration = formatDuration(flight?.layover_duration_hrs ?? flight?.layover_hrs);
  const stops = Number(flight?.stops_num ?? flight?.stops);
  const departureClock = String(flight?.departure_time || "").match(/^(\d{1,2}):(\d{2})$/);
  const arrivalClock = String(flight?.arrival_time || "").match(/^(\d{1,2}):(\d{2})$/);
  const durationHours = Number(flight?.duration_hrs);
  const nextDay =
    departureClock &&
    arrivalClock &&
    Number.isFinite(durationHours) &&
    Number(departureClock[1]) * 60 +
      Number(departureClock[2]) +
      Math.round(durationHours * 60) >= 24 * 60;

  return (
    <div className="sf-flight-details-grid">
      <section className="sf-flight-timeline" aria-label="Flight timeline">
        <div className="sf-flight-timeline-point">
          <strong>{flight?.departure_time || "Time unavailable"}</strong>
          <span>{sourceName} · {sourceCode}</span>
          <small>{sourceAirportName || sourceName}</small>
        </div>
        <div className="sf-flight-timeline-track">
          <span>{formatDuration(flight?.duration_hrs) || flight?.duration || "Duration unavailable"}</span>
          <i aria-hidden="true" />
          {Number.isFinite(stops) && stops > 0 && (
            <div className="sf-flight-layover">
              <strong>{layoverCity || `${stops} stop${stops === 1 ? "" : "s"}`}</strong>
              {layoverDuration && <span>{layoverDuration} layover</span>}
              {layoverCity && layoverDuration && <small>Change of planes</small>}
            </div>
          )}
        </div>
        <div className="sf-flight-timeline-point">
          <strong>
            {flight?.arrival_time || "Time unavailable"}
            {nextDay && <sup>+1 day</sup>}
          </strong>
          <span>{destinationName} · {destinationCode}</span>
          <small>{destinationAirportName || destinationName}</small>
        </div>
      </section>

      <section className="sf-flight-fare-breakdown" aria-label="Fare breakup per adult">
        <h4>Fare breakup (per adult)</h4>
        <dl>
          {fareBreakdown.map((row) => (
            <div key={row.label}>
              <dt>{String(row.label).replace(/^(Outbound|Return) · /, "")}</dt>
              <dd>{formatINR(row.amount)}</dd>
            </div>
          ))}
          <div className="sf-flight-fare-total">
            <dt>Total</dt>
            <dd>{formatINR(total)}</dd>
          </div>
        </dl>
      </section>

      {showCabinBanner && (
        <div className="sf-flight-cabin-banner">
          <ManifestImage
            asset={manifest.cabins.find((asset) => asset.slug === cabinSlug(cabin))}
            alt=""
            className="sf-flight-cabin-image"
            fallback={<span className="sf-flight-cabin-fallback"><Armchair aria-hidden="true" /></span>}
          />
          <span>{cabin}</span>
        </div>
      )}
    </div>
  );
}
