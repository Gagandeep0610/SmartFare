const FALLBACK_AIRLINES = [
  { airline: "Indigo", code: "6E", duration: 2.2 },
  { airline: "Air_India", code: "AI", duration: 2.6 },
  { airline: "AirAsia", code: "I5", duration: 2.4 },
  { airline: "SpiceJet", code: "SG", duration: 2.8 },
  { airline: "Vistara", code: "UK", duration: 2.3 },
  { airline: "GO FIRST", code: "G8", duration: 2.7 },
];

function normalizeAirline(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function buildLocalFlightSchedule({
  sourceCity,
  destinationCity,
  departureTime,
  arrivalTime,
  travelClass,
  daysLeft,
  airlineFilter,
  maxStops,
}) {
  const requestedAirline = normalizeAirline(airlineFilter);
  const stopsLimit = maxStops === "" || maxStops == null ? null : Number(maxStops);
  const airlines = !requestedAirline || requestedAirline === "all"
    ? FALLBACK_AIRLINES
    : FALLBACK_AIRLINES.filter(({ airline }) => normalizeAirline(airline) === requestedAirline);

  let flightNumber = 101;
  return airlines.flatMap(({ airline, code, duration }, airlineIndex) =>
    [0, 1].filter((stops) => stopsLimit == null || stops <= stopsLimit).map((stops) => {
      const currentFlightNumber = flightNumber;
      flightNumber += 17;
      return {
        flight_id: `${code}-${currentFlightNumber}`,
        airline,
        source_city: sourceCity,
        destination_city: destinationCity,
        departure_time: departureTime || "Morning",
        arrival_time: arrivalTime || "Evening",
        travel_class: travelClass || "Economy",
        stops_num: stops,
        duration_hrs: Number((duration + stops * 1.35 + (airlineIndex % 3) * 0.2).toFixed(1)),
        days_left: daysLeft,
        predicted_fare_inr: null,
        schedule_source: "local_fallback",
      };
    }),
  );
}
