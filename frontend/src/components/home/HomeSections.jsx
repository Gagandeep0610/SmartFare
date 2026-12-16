import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import ManifestImage from "../media/ManifestImage.jsx";
import useAssetManifest from "../media/useAssetManifest.js";
import { formatINR } from "../../fare/fareEngine.js";
import { formatShortDate } from "../results/dateUtils.js";
import { calculateHomeFare, fetchHomeFlights, getHomeFareKey } from "./homeFareService.js";
import { HOME_CITY_PARTNERS, HOME_HIGHLIGHTS, HOME_ROUTES } from "./homeData.js";

const PICK_ROUTES = HOME_ROUTES.slice(0, 4);
const PICK_TABS = [
  { id: "lowest", label: "Lowest this week" },
  { id: "weekend", label: "Weekend trips" },
  { id: "business", label: "Business cabin" },
];

function shiftDate(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function todayIso() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function fareConfig(route, dates, context, cabin, tripType = "round_trip") {
  return {
    from: route.from,
    to: route.to,
    sourceCity: context.cityNameFor(route.from),
    destinationCity: context.cityNameFor(route.to),
    departureDate: dates.departureDate,
    requestDepartureDate: dates.requestDepartureDate || dates.departureDate,
    returnDate: dates.returnDate || "",
    tripType,
    cabin,
    fareType: context.fareType,
    departureTime: context.departureTime,
    arrivalTime: context.arrivalTime,
    airlineFilter: context.airlineFilter,
    maxStops: context.maxStops,
  };
}

function useNearViewport() {
  const sectionRef = useRef(null);
  const [isNearViewport, setIsNearViewport] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      requestAnimationFrame(() => setIsNearViewport(true));
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setIsNearViewport(true);
        observer.disconnect();
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return [sectionRef, isNearViewport];
}

function useFareEntries(configs, enabled, getReturnFlights) {
  const [entries, setEntries] = useState({});
  const requested = useRef(new Set());

  const loadFare = useCallback((config, retry = false) => {
    const key = getHomeFareKey(config);
    if (requested.current.has(key) && !retry) return;
    requested.current.add(key);
    setEntries((current) => ({ ...current, [key]: { status: "loading" } }));
    fetchHomeFlights(config)
      .then((flights) => {
        const fare = calculateHomeFare(config, flights, getReturnFlights);
        setEntries((current) => ({ ...current, [key]: { status: "ready", fare } }));
      })
      .catch((error) => {
        setEntries((current) => ({
          ...current,
          [key]: {
            status: "error",
            message: error instanceof Error ? error.message : "The fare estimate could not be loaded.",
          },
        }));
      });
  }, [getReturnFlights]);

  useEffect(() => {
    if (!enabled) return;
    configs.forEach((config) => loadFare(config));
  }, [configs, enabled, loadFare]);

  const retryFare = useCallback((config) => loadFare(config, true), [loadFare]);
  return { entries, retryFare };
}

function HomeFare({ entry, prefix = "" }) {
  if (!entry || entry.status === "loading") {
    return <span className="sf-home-fare-skeleton" aria-label="Calculating fare estimate" />;
  }
  if (entry.status === "error") {
    return (
      <span className="sf-home-fare-error" role="status" title={entry.message}>
        Estimate unavailable
      </span>
    );
  }
  if (!Number.isFinite(entry.fare)) {
    return <span className="sf-home-fare-error" role="status">Fare unavailable</span>;
  }
  return <>{prefix}{formatINR(entry.fare)}</>;
}

function HomeCityImage({ iata, fallbackIata, cityName, variant }) {
  const manifest = useAssetManifest();
  const primarySlug = (iata || "").toLowerCase();
  const fallbackSlug = (fallbackIata || "").toLowerCase();
  const asset = manifest.cities.find((entry) => entry.slug === primarySlug)
    || manifest.cities.find((entry) => entry.slug === fallbackSlug);
  const imageAsset = asset
    ? {
        ...asset,
        w: asset.w || (variant === "wide" ? 600 : 72),
        h: asset.h || (variant === "wide" ? 160 : 72),
      }
    : undefined;
  const fallbackText = variant === "round" ? (iata || fallbackIata) : cityName;
  const fallback = (
    <div
      className={`sf-home-city-fallback sf-home-city-fallback--${variant}`}
      role="img"
      aria-label={cityName}
    >
      <span>{fallbackText}</span>
    </div>
  );

  return (
    <div className={`sf-home-city-frame sf-home-city-frame--${variant}`}>
      <ManifestImage
        asset={imageAsset}
        alt={cityName}
        className="sf-home-city-photo"
        fallback={fallback}
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}

function SectionHeading({ id, title, description }) {
  return (
    <div className="sf-home-section-heading">
      <h2 id={id}>{title}</h2>
      <p>{description}</p>
    </div>
  );
}

export function PopularRoutesSection({
  context,
  getReturnFlights,
  onSelectRoute,
}) {
  const [sectionRef, isNearViewport] = useNearViewport();
  const configs = useMemo(
    () => HOME_ROUTES.map((route) => fareConfig(
      route,
      { departureDate: context.departureDate, returnDate: context.returnDate },
      context,
      "Economy",
    )),
    [context],
  );
  const { entries, retryFare } = useFareEntries(configs, isNearViewport, getReturnFlights);
  const manifest = useAssetManifest();

  return (
    <section
      ref={sectionRef}
      id="popular-routes"
      className="sf-home-section sf-popular-route-section"
      aria-labelledby="popular-routes-heading"
    >
      <SectionHeading
        id="popular-routes-heading"
        title="Popular routes"
        description="Explore fare-engine estimates across India’s busiest city pairs."
      />
      <div className="sf-home-route-track">
        {(() => {
          const usedSlugs = new Set();
          const cityAssets = new Map(manifest.cities.map((asset) => [asset.slug, asset]));
          return HOME_ROUTES.map((route, index) => {
            const candidates = [route.to, route.from]
              .map((iata) => cityAssets.get((iata || "").toLowerCase()))
              .filter(Boolean);
            const cityAsset = candidates.find((asset) => !usedSlugs.has(asset.slug))
              || candidates[0];
            const chosenIata = cityAsset?.slug.toUpperCase() || route.to;
            const fallbackIata = chosenIata === route.to ? route.from : route.to;
            if (cityAsset) usedSlugs.add(cityAsset.slug);
            const config = configs[index];
            const entry = entries[getHomeFareKey(config)];
            const imageCityName = chosenIata.toLowerCase() === route.from.toLowerCase()
              ? config.sourceCity
              : config.destinationCity;
            return (
              <article className="sf-popular-route-card card" key={`${route.from}-${route.to}`}>
                <button
                  type="button"
                  className="sf-popular-route-action"
                  onClick={() => onSelectRoute(route, config)}
                  aria-label={`Search round trip from ${config.sourceCity} to ${config.destinationCity}`}
                >
                  <HomeCityImage
                    iata={chosenIata}
                    fallbackIata={fallbackIata}
                    cityName={imageCityName}
                    variant="wide"
                  />
                  <span className="sf-popular-route-copy">
                    <strong className="sf-popular-route-name">
                      {config.sourceCity} <span aria-hidden="true">→</span> {config.destinationCity}
                    </strong>
                    <span className="sf-popular-route-meta">Round trip · 1 Adult · Economy</span>
                    <span className="sf-popular-route-fare">
                      <strong><HomeFare entry={entry} prefix="From " /> /adult</strong>
                      <span>Fare-engine estimate</span>
                    </span>
                  </span>
                </button>
                {entry?.status === "error" && (
                  <button
                    type="button"
                    className="sf-home-retry"
                    onClick={() => retryFare(config)}
                    aria-label={`Retry fare estimate for ${config.sourceCity} to ${config.destinationCity}`}
                  >
                    Retry estimate
                  </button>
                )}
              </article>
            );
          });
        })()}
      </div>
    </section>
  );
}

function buildPickConfigs(tab, context) {
  const requestDate = context.departureDate;
  if (tab === "business") {
    return PICK_ROUTES.map((route) => fareConfig(
      route,
      { departureDate: context.departureDate, returnDate: context.returnDate },
      context,
      "Business",
    ));
  }

  if (tab === "weekend") {
    const today = todayIso();
    const fridayPairs = Array.from({ length: 14 }, (_, offset) => shiftDate(today, offset))
      .filter((date) => date && new Date(`${date}T00:00:00Z`).getUTCDay() === 5)
      .map((departureDate) => ({ departureDate, returnDate: shiftDate(departureDate, 2) }));
    return PICK_ROUTES.flatMap((route) => fridayPairs.map((dates) => fareConfig(
      route,
      { ...dates, requestDepartureDate: requestDate },
      context,
      "Economy",
    )));
  }

  const upcomingPairs = Array.from({ length: 7 }, (_, offset) => {
    const departureDate = shiftDate(todayIso(), offset);
    return {
      departureDate,
      returnDate: shiftDate(departureDate, 5),
    };
  });
  return PICK_ROUTES.flatMap((route) => upcomingPairs.map((dates) => fareConfig(
    route,
    { ...dates, requestDepartureDate: requestDate },
    context,
    "Economy",
  )));
}

function selectedPickConfigs(tab, context) {
  const configs = buildPickConfigs(tab, context);
  if (tab === "business") return configs;

  const unique = new Map();
  configs.forEach((config) => {
    const key = getHomeFareKey(config);
    if (!unique.has(key)) unique.set(key, config);
  });
  return [...unique.values()];
}

function pickGroups(tab, context, cityNameFor) {
  const configs = buildPickConfigs(tab, context);
  const byRoute = new Map();
  configs.forEach((config) => {
    const key = `${config.from}-${config.to}`;
    if (!byRoute.has(key)) byRoute.set(key, []);
    byRoute.get(key).push(config);
  });

  return PICK_ROUTES.map((route) => {
    const variants = byRoute.get(`${route.from}-${route.to}`) || [];
    return {
      route,
      variants,
      name: `${cityNameFor(route.from)} → ${cityNameFor(route.to)}`,
    };
  });
}

export function SmartPicksSection({
  context,
  cityNameFor,
  getReturnFlights,
  onSelectPick,
}) {
  const [sectionRef, isNearViewport] = useNearViewport();
  const [activeTab, setActiveTab] = useState("lowest");
  const configs = useMemo(
    () => selectedPickConfigs(activeTab, context),
    [activeTab, context],
  );
  const groups = useMemo(
    () => pickGroups(activeTab, context, cityNameFor),
    [activeTab, context, cityNameFor],
  );
  const { entries, retryFare } = useFareEntries(configs, isNearViewport, getReturnFlights);
  const cards = groups.map((group) => {
    const available = group.variants
      .map((config) => ({ config, entry: entries[getHomeFareKey(config)] }))
      .filter(({ entry }) => entry?.status === "ready" && Number.isFinite(entry.fare))
      .sort((left, right) => left.entry.fare - right.entry.fare);
    const best = available[0];
    const failed = group.variants.find(
      (config) => entries[getHomeFareKey(config)]?.status === "error",
    );
    const config = best?.config || group.variants[0];
    const entry = best?.entry || (
      failed ? entries[getHomeFareKey(failed)] : entries[getHomeFareKey(config)]
    );
    return { ...group, config, entry, failed };
  });

  return (
    <section
      ref={sectionRef}
      id="smart-picks"
      className="sf-home-section sf-smart-picks-section"
      aria-labelledby="smart-picks-heading"
    >
      <SectionHeading
        id="smart-picks-heading"
        title="Smart picks by estimated fare"
        description="Compare dates and cabins using SmartFare’s deterministic fare engine."
      />
      <div className="sf-pick-tabs" role="tablist" aria-label="Smart fare picks">
        {PICK_TABS.map((tab) => (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={activeTab === tab.id ? "is-active" : ""}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="sf-smart-pick-track">
        {cards.map(({ route, name, variants, config, entry, failed }) => {
          const displayedDates = config?.returnDate
            ? `${formatShortDate(config.departureDate)} – ${formatShortDate(config.returnDate)}`
            : "";
          const shownConfig = config || variants[0];
          const routeHasLoading = variants.some(
            (variant) => !entries[getHomeFareKey(variant)] ||
              entries[getHomeFareKey(variant)].status === "loading",
          );
          const displayedEntry = entry || (routeHasLoading ? { status: "loading" } : null);
          return (
            <article className="sf-smart-pick-card card" key={`${route.from}-${route.to}-${activeTab}`}>
              <p className="sf-smart-pick-route">{name}</p>
              <p className="sf-smart-pick-dates">{displayedDates}</p>
              <strong className="sf-smart-pick-fare">
                <HomeFare entry={displayedEntry} />
                <span> /adult</span>
              </strong>
              {displayedEntry?.status === "error" && (
                <button
                  type="button"
                  className="sf-home-retry"
                  onClick={() => retryFare(failed || shownConfig)}
                >
                  Retry estimate
                </button>
              )}
              <span className="sf-home-estimate-chip">Fare-engine estimate</span>
              <button
                type="button"
                className="sf-home-view-flights"
                disabled={!shownConfig}
                onClick={() => onSelectPick(route, shownConfig)}
              >
                View flights <ArrowRight aria-hidden="true" />
              </button>
            </article>
          );
        })}
      </div>
      <p className="sf-home-footnote">
        Fares are deterministic estimates, not live airline prices.
      </p>
    </section>
  );
}

export function HighlightsSection({ onAction }) {
  return (
    <section
      id="smartfare-highlights"
      className="sf-home-section sf-highlights-section"
      aria-labelledby="home-highlights-heading"
    >
      <SectionHeading
        id="home-highlights-heading"
        title="SmartFare highlights"
        description="Tools for comparing fares and understanding your trip."
      />
      <div className="sf-highlight-grid">
        {HOME_HIGHLIGHTS.map((highlight) => (
          <article
            className={`sf-highlight-card sf-highlight-card--${highlight.tone}`}
            key={highlight.title}
          >
            <div className="sf-highlight-topline">
              <span className={`sf-home-badge sf-home-badge--${highlight.badgeTone}`}>
                {highlight.badge}
              </span>
              <span className="sf-highlight-code">{highlight.code}</span>
            </div>
            <h3>{highlight.title}</h3>
            <p>{highlight.desc}</p>
            <button type="button" className="sf-highlight-link" onClick={() => onAction(highlight)}>
              {highlight.cta} <ArrowRight aria-hidden="true" />
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

export function FlightsFromCitySection({
  context,
  cityNameFor,
  getReturnFlights,
  onSelectCity,
}) {
  const [sectionRef, isNearViewport] = useNearViewport();
  const configs = useMemo(
    () => HOME_CITY_PARTNERS.map((route) => fareConfig(
      route,
      { departureDate: context.departureDate, returnDate: context.returnDate },
      context,
      "Economy",
      "one_way",
    )),
    [context],
  );
  const { entries, retryFare } = useFareEntries(configs, isNearViewport, getReturnFlights);
  return (
    <section
      ref={sectionRef}
      id="flights-from-your-city"
      className="sf-home-section sf-city-routes-section"
      aria-labelledby="city-routes-heading"
    >
      <SectionHeading
        id="city-routes-heading"
        title="Flights from your city"
        description="Start with a popular connection from one of India’s major cities."
      />
      <div className="sf-city-route-grid">
        {HOME_CITY_PARTNERS.map((route, index) => {
          const config = configs[index];
          const entry = entries[getHomeFareKey(config)];
          return (
            <article className="sf-city-route-card card" key={`${route.from}-${route.to}`}>
              <button
                type="button"
                className="sf-city-route-action"
                onClick={() => onSelectCity(route, config)}
                aria-label={`Search flights from ${config.sourceCity} to ${config.destinationCity}`}
              >
                <HomeCityImage
                  iata={route.from}
                  cityName={config.sourceCity}
                  variant="round"
                />
                <span className="sf-city-route-copy">
                  <strong>{cityNameFor(route.from)}</strong>
                  <span className="sf-city-route-trip-type">One-way</span>
                  <span className="sf-city-route-fare">
                    <HomeFare entry={entry} prefix="From " /> /adult
                  </span>
                </span>
                <ArrowRight className="sf-city-route-arrow" aria-hidden="true" />
              </button>
              {entry?.status === "error" && (
                <button
                  type="button"
                  className="sf-home-retry"
                  onClick={() => retryFare(config)}
                  aria-label={`Retry fare estimate for ${config.sourceCity} to ${config.destinationCity}`}
                >
                  Retry estimate
                </button>
              )}
            </article>
          );
        })}
      </div>
      <p className="sf-home-city-partners">
        Popular partners: Bengaluru–New Delhi, New Delhi–Mumbai, Mumbai–Bengaluru,
        Kolkata–New Delhi, Hyderabad–New Delhi, and Chennai–Bengaluru.
      </p>
    </section>
  );
}
