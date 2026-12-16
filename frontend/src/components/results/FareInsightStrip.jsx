import { BellRing } from "lucide-react";
import { formatINR } from "../../fare/fareEngine.js";
import { getAverageFare } from "../fareHistoryUtils.js";

export default function FareInsightStrip({ points, currentFare, onViewTrend, onSetAlert }) {
  const averageFare = getAverageFare(points);
  if (!Number.isFinite(currentFare) || currentFare <= 0 || !Number.isFinite(averageFare) || averageFare <= 0) {
    return null;
  }

  const difference = currentFare - averageFare;
  const percent = Math.round((Math.abs(difference) / averageFare) * 100);
  const nearAverage = percent < 3;
  const state = nearAverage ? "near" : difference < 0 ? "below" : "above";
  const text = nearAverage
    ? `Current fare is near the 30-day average of ${formatINR(averageFare)}`
    : `Current fare is ${percent}% ${state} the 30-day average`;

  return (
    <section className={`sf-fare-insight is-${state}`} aria-label="Fare insight">
      <span className="sf-fare-insight-chip">
        {state === "near" ? "Near average" : state === "below" ? "Below average" : "Above average"}
      </span>
      <span className="sf-fare-insight-copy">{text}</span>
      <button type="button" className="sf-fare-insight-link" onClick={onViewTrend}>View trend</button>
      {state === "above" && (
        <button type="button" className="sf-fare-insight-alert" onClick={onSetAlert}>
          <BellRing aria-hidden="true" /> Set alert
        </button>
      )}
      <small>Estimated by the deterministic fare engine; not live airline prices</small>
    </section>
  );
}
