import { SUPPORTED_CABINS } from "./components/results/cabins.js";

const TAB_TO_QUERY = Object.freeze({
  search: "flights",
  trends: "trends",
  dgca: "dgca",
  bookings: "trips",
  auth: "signin",
});

const QUERY_TO_TAB = Object.freeze(
  Object.fromEntries(Object.entries(TAB_TO_QUERY).map(([tab, value]) => [value, tab])),
);

const CABIN_TO_QUERY = Object.freeze({
  Economy: "E",
  "Premium Economy": "PE",
  Business: "B",
});

const QUERY_TO_CABIN = Object.freeze(
  Object.fromEntries(Object.entries(CABIN_TO_QUERY).map(([cabin, value]) => [value, cabin])),
);

const FARE_MODES = new Set(["regular", "early", "nonstop", "business"]);
const SEARCH_KEYS = ["from", "to", "dep", "ret", "trip", "adt", "chd", "inf", "cabin", "fare", "airline", "stops", "dtime"];

function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function passengerCount(value, min, max = 9) {
  if (!/^\d+$/.test(value || "")) return null;
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= min && count <= max ? count : null;
}

export function tabToQuery(tab) {
  return TAB_TO_QUERY[tab] || "flights";
}

export function tabFromQuery(value) {
  return QUERY_TO_TAB[value] || null;
}

export function buildSearchUrl(location, state) {
  const params = new URLSearchParams();
  const fareMode = state.fareMode || "regular";
  const airline = state.form.airline_filter || "ALL";
  const stops = state.form.max_stops ?? "";
  const departureTime = state.form.departure_time || "Morning";

  params.set("from", String(state.origin).toUpperCase());
  params.set("to", String(state.destination).toUpperCase());
  params.set("dep", state.departureDate);
  if (state.tripType === "round_trip") params.set("ret", state.returnDate);
  params.set("trip", state.tripType === "round_trip" ? "R" : "O");
  params.set("adt", String(state.adults));
  params.set("chd", String(state.children));
  params.set("inf", String(state.infants));
  params.set("cabin", CABIN_TO_QUERY[state.form.travel_class] || "E");
  params.set("tab", "flights");

  if (fareMode !== "regular") params.set("fare", fareMode);
  if (airline !== "ALL") params.set("airline", airline);
  if (stops !== "") params.set("stops", String(stops));
  if (departureTime !== "Morning") params.set("dtime", departureTime);

  const query = params.toString();
  return `${location.pathname}?${query}${location.hash}`;
}

export function buildTabUrl(href, tab) {
  const url = new URL(href);
  url.searchParams.set("tab", tabToQuery(tab));
  return `${url.pathname}${url.search}${url.hash}`;
}

export function parseSearchUrl(search, {
  airports,
  airlines,
  departureTimes,
  today,
}) {
  const params = new URLSearchParams(search);
  const hasSearch = SEARCH_KEYS.some((key) => params.has(key));
  const tabValue = params.get("tab");
  const tab = tabValue === null ? "search" : tabFromQuery(tabValue);

  if (tabValue !== null && !tab) {
    return { kind: "invalid", reason: "invalid" };
  }
  if (!hasSearch) {
    return { kind: "home", tab: tab || "search" };
  }

  const requiredKeys = ["from", "to", "dep", "trip", "adt", "chd", "inf", "cabin"];
  if (requiredKeys.some((key) => !params.has(key))) {
    return { kind: "invalid", reason: "invalid" };
  }

  const origin = params.get("from").toUpperCase();
  const destination = params.get("to").toUpperCase();
  const airportByCode = new Map(airports.map((airport) => [airport.iata, airport]));
  const originAirport = airportByCode.get(origin);
  const destinationAirport = airportByCode.get(destination);
  if (!originAirport || !destinationAirport || origin === destination) {
    return { kind: "invalid", reason: "invalid" };
  }

  const trip = params.get("trip");
  if (trip !== "O" && trip !== "R") {
    return { kind: "invalid", reason: "invalid" };
  }

  const departureDate = params.get("dep");
  const returnDate = params.get("ret") || "";
  if (!isRealDate(departureDate) || (trip === "R" && !isRealDate(returnDate))) {
    return { kind: "invalid", reason: "invalid" };
  }
  if (departureDate < today || (trip === "R" && returnDate < today)) {
    return { kind: "invalid", reason: "past-date" };
  }

  const dayOffset = (date) => (
    Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)
  ) / 86400000;
  if (
    dayOffset(departureDate) > 60 ||
    (trip === "R" && (returnDate < departureDate || dayOffset(returnDate) > 60))
  ) {
    return { kind: "invalid", reason: "invalid" };
  }

  const adults = passengerCount(params.get("adt"), 1);
  const children = passengerCount(params.get("chd"), 0);
  const infants = passengerCount(params.get("inf"), 0);
  if (
    adults === null ||
    children === null ||
    infants === null ||
    adults + children + infants > 9 ||
    infants > adults
  ) {
    return { kind: "invalid", reason: "invalid" };
  }

  const cabin = QUERY_TO_CABIN[params.get("cabin")];
  if (!cabin || !SUPPORTED_CABINS.includes(cabin)) {
    return { kind: "invalid", reason: "invalid" };
  }

  const fareMode = params.get("fare") || "regular";
  const airline = params.get("airline") || "ALL";
  const stops = params.get("stops") || "";
  const departureTime = params.get("dtime") || "Morning";
  if (
    !FARE_MODES.has(fareMode) ||
    (airline !== "ALL" && !airlines.includes(airline)) ||
    !["", "0", "1"].includes(stops) ||
    !departureTimes.includes(departureTime) ||
    (params.has("ret") && !isRealDate(returnDate))
  ) {
    return { kind: "invalid", reason: "invalid" };
  }

  return {
    kind: "search",
    tab: tab || "search",
    origin,
    destination,
    departureDate,
    returnDate,
    tripType: trip === "R" ? "round_trip" : "one_way",
    adults,
    children,
    infants,
    fareMode,
    form: {
      source_city: originAirport.city,
      destination_city: destinationAirport.city,
      departure_time: departureTime,
      arrival_time: "Evening",
      travel_class: cabin,
      airline_filter: airline,
      max_stops: stops,
    },
  };
}
