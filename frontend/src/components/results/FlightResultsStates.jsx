import { useEffect, useState } from "react";

function SkeletonCard() {
  return (
    <div className="sf-flight-skeleton" aria-hidden="true">
      <span className="sf-skeleton-block sf-skeleton-airline" />
      <span className="sf-skeleton-block sf-skeleton-price" />
      <span className="sf-skeleton-block sf-skeleton-route" />
      <span className="sf-skeleton-block sf-skeleton-footer" />
    </div>
  );
}

function FlightLegSkeletonHeader() {
  return (
    <>
      <div className="sf-skeleton-leg-heading" aria-hidden="true">
        <span className="sf-skeleton-block sf-skeleton-leg-title" />
        <span className="sf-skeleton-block sf-skeleton-leg-date" />
      </div>
      <div className="sf-skeleton-sort-tabs" aria-hidden="true">
        {[0, 1, 2, 3].map((item) => (
          <span className="sf-skeleton-block" key={item} />
        ))}
      </div>
    </>
  );
}

export function CabinFareSkeleton() {
  return (
    <section className="sf-cabin-section" aria-label="Loading cabin fares">
      <span className="sf-skeleton-block sf-cabin-skeleton-title" />
      <div className="sf-cabin-list">
        {[0, 1, 2].map((item) => (
          <span className="sf-skeleton-block sf-cabin-skeleton-card" key={item} />
        ))}
      </div>
    </section>
  );
}

export function FareInsightSkeleton() {
  return (
    <div className="sf-fare-insight sf-fare-insight-skeleton" aria-hidden="true">
      <span className="sf-skeleton-block sf-insight-skeleton-chip" />
      <span className="sf-skeleton-block sf-insight-skeleton-copy" />
      <span className="sf-skeleton-block sf-insight-skeleton-action" />
      <span className="sf-skeleton-block sf-insight-skeleton-note" />
    </div>
  );
}

export function DatePairSkeleton() {
  return (
    <div className="sf-date-skeleton-list" aria-label="Loading date fares">
      {[0, 1, 2, 3, 4].map((item) => <span className="sf-skeleton-block" key={item} />)}
    </div>
  );
}

function SlowSearchMessage() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 6000);
    return () => window.clearTimeout(timer);
  }, []);
  return visible ? <p>Waking up the fare engine, this can take a moment</p> : null;
}

export function FlightResultsSkeleton({ roundTrip }) {
  const legs = roundTrip ? ["Departure", "Return"] : ["Departure"];
  return (
    <div className="sf-flight-results-skeleton" role="status" aria-label="Loading flights">
      {legs.map((leg) => (
        <section key={leg} className="sf-skeleton-leg">
          <FlightLegSkeletonHeader />
          {[0, 1, 2, 3, 4].map((item) => <SkeletonCard key={item} />)}
        </section>
      ))}
      <SlowSearchMessage />
    </div>
  );
}

export function FlightSearchError({ message, status, onRetry }) {
  return (
    <section className="sf-results-state sf-results-error" role="alert">
      <h2>Flight search failed</h2>
      <p>{message}</p>
      {status && <small>{status}</small>}
      <button type="button" onClick={onRetry}>Retry</button>
    </section>
  );
}

export function FlightSearchEmpty({ noResults, activeFilters, onReset, onEdit, onTryNearby, nearbyAvailable }) {
  return (
    <section className="sf-results-state" role="status">
      <h2>{noResults ? "No flights found for this route and date" : "No flights match your filters"}</h2>
      {!noResults && activeFilters.length > 0 && (
        <div className="sf-results-empty-chips" aria-label="Active filters">
          {activeFilters.map((filter) => <span key={filter.key + filter.label}>{filter.label}</span>)}
        </div>
      )}
      <div className="sf-results-state-actions">
        {noResults ? (
          <button type="button" onClick={onEdit}>Edit search</button>
        ) : (
          <>
            <button type="button" onClick={onReset}>Reset filters</button>
            <button type="button" onClick={onTryNearby} disabled={!nearbyAvailable}>Try nearby dates</button>
          </>
        )}
      </div>
    </section>
  );
}
