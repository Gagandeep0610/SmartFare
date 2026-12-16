import { apiRequest } from "../../api";
import { getDaysUntilDeparture, getTripPricing } from "../../fare/fareEngine.js";

const flightRequests = new Map();
const fareEstimates = new Map();

function requestKey(config) {
  return JSON.stringify([
    config.from,
    config.to,
    config.departureDate,
    config.cabin,
    config.departureTime,
    config.arrivalTime,
    config.airlineFilter,
    config.maxStops,
  ]);
}

export function getHomeFareKey(config) {
  return JSON.stringify([
    config.from,
    config.to,
    config.departureDate,
    config.requestDepartureDate || config.departureDate,
    config.returnDate || "",
    config.tripType,
    config.cabin,
    config.fareType,
    config.departureTime,
    config.arrivalTime,
    config.airlineFilter,
    config.maxStops,
  ]);
}

export function fetchHomeFlights(config) {
  const key = requestKey(config);
  const cachedRequest = flightRequests.get(key);
  if (cachedRequest) return cachedRequest;

  const request = apiRequest("/api/flights/search", {
    method: "POST",
    body: {
      source_city: config.sourceCity,
      destination_city: config.destinationCity,
      departure_time: config.departureTime,
      arrival_time: config.arrivalTime,
      travel_class: config.cabin,
      days_left: getDaysUntilDeparture(config.requestDepartureDate || config.departureDate),
      airline_filter: config.airlineFilter || "ALL",
      max_stops: config.maxStops === "" || config.maxStops == null
        ? null
        : Number(config.maxStops),
    },
  }).then((data) => {
    if (!Array.isArray(data.flights)) {
      throw new Error("The fare engine returned an invalid flight list.");
    }
    return data.flights;
  }).catch((error) => {
    if (flightRequests.get(key) === request) flightRequests.delete(key);
    throw error;
  });

  flightRequests.set(key, request);
  return request;
}

export function calculateHomeFare(config, flights, getReturnFlights) {
  const key = getHomeFareKey(config);
  if (fareEstimates.has(key)) return fareEstimates.get(key);

  const roundTrip = config.tripType === "round_trip";
  const outboundFlights = flights
    .map((flight, index) => ({
      flight,
      index,
      fare: getTripPricing({
        origin: config.from,
        destination: config.to,
        departureDate: config.departureDate,
        cabin: config.cabin,
        fareType: config.fareType,
        adults: 1,
        children: 0,
        infants: 0,
        tripType: "one_way",
        outboundFlight: flight,
      }).outboundPerAdult,
    }))
    .sort((left, right) => left.fare - right.fare || left.index - right.index)
    .map(({ flight, fare }) => ({ ...flight, per_adult_inr: fare }));
  const returnFlights = roundTrip ? getReturnFlights(outboundFlights) : [];
  const pricing = getTripPricing({
    origin: config.from,
    destination: config.to,
    departureDate: config.departureDate,
    returnDate: config.returnDate,
    cabin: config.cabin,
    fareType: config.fareType,
    adults: 1,
    children: 0,
    infants: 0,
    airlineFilter: config.airlineFilter,
    tripType: config.tripType,
    outboundFlight: outboundFlights[0],
    returnFlight: roundTrip ? returnFlights[0] : undefined,
    availableOutboundFlights: outboundFlights,
    ...(roundTrip ? { availableReturnFlights: returnFlights } : {}),
  });

  const fare = Number.isFinite(pricing.currentCheapestFare) && pricing.currentCheapestFare > 0
    ? pricing.currentCheapestFare
    : null;
  fareEstimates.set(key, fare);
  return fare;
}
