// Pure deterministic fare engine for SmartFare (INR, rounded to nearest rupee)

const AIRPORT_COORDS = {
  BLR: { city: "Bengaluru", lat: 13.1986, lon: 77.7066 },
  DEL: { city: "New Delhi", lat: 28.5562, lon: 77.1000 },
  BOM: { city: "Mumbai", lat: 19.0896, lon: 72.8656 },
  MAA: { city: "Chennai", lat: 12.9941, lon: 80.1709 },
  HYD: { city: "Hyderabad", lat: 17.2403, lon: 78.4294 },
  CCU: { city: "Kolkata", lat: 22.6547, lon: 88.4467 },
  GOI: { city: "Goa", lat: 15.3808, lon: 73.8314 },
  GOX: { city: "North Goa", lat: 15.7285, lon: 73.8589 },
  PNQ: { city: "Pune", lat: 18.5822, lon: 73.9197 },
  AMD: { city: "Ahmedabad", lat: 23.0772, lon: 72.6347 },
  JAI: { city: "Jaipur", lat: 26.8242, lon: 75.8122 },
  COK: { city: "Kochi", lat: 10.1520, lon: 76.4019 },
  IXC: { city: "Chandigarh", lat: 30.6735, lon: 76.7885 },
  GAU: { city: "Guwahati", lat: 26.1061, lon: 91.5859 },
  LKO: { city: "Lucknow", lat: 26.7606, lon: 80.8893 },
};

const CITY_TO_IATA = {
  bangalore: "BLR",
  bengaluru: "BLR",
  delhi: "DEL",
  "new delhi": "DEL",
  mumbai: "BOM",
  bombay: "BOM",
  chennai: "MAA",
  madras: "MAA",
  hyderabad: "HYD",
  kolkata: "CCU",
  calcutta: "CCU",
  goa: "GOI",
  pune: "PNQ",
  ahmedabad: "AMD",
  jaipur: "JAI",
  kochi: "COK",
  chandigarh: "IXC",
  guwahati: "GAU",
  lucknow: "LKO",
};

const AIRLINE_FACTORS = {
  "6E": 0.95,
  INDIGO: 0.95,
  INDIGO_ROUNDTRIP: 0.95,
  AI: 1.08,
  AIR_INDIA: 1.08,
  QP: 0.92,
  AKASA: 0.92,
  IX: 0.98,
  AIR_INDIA_EXPRESS: 0.98,
  UK: 1.12,
  VISTARA: 1.12,
};

const CABIN_MULTIPLIERS = {
  economy: 1,
  premium: 1.6,
  "premium economy": 1.6,
  premium_economy: 1.6,
  business: 2.8,
};

const FARE_TYPE_MULTIPLIERS = {
  regular: 1,
  saver: 0.9,
  flexi: 1.2,
  corporate: 1.12,
  student: 0.88,
  senior: 0.9,
};

// Small Indian festival dates list (MM-DD)
const INDIAN_FESTIVAL_DATES = new Set([
  "01-14", // Makar Sankranti / Pongal
  "01-26", // Republic Day
  "03-14", // Holi window
  "08-15", // Independence Day
  "10-02", // Gandhi Jayanti
  "10-20", // Dussehra window
  "11-01", // Diwali window
  "12-25", // Christmas
]);

function normalizeAirport(codeOrCity) {
  if (!codeOrCity || typeof codeOrCity !== "string") return "BLR";
  const cleaned = codeOrCity.trim();
  const upper = cleaned.toUpperCase();
  if (AIRPORT_COORDS[upper]) return upper;
  const lower = cleaned.toLowerCase();
  if (CITY_TO_IATA[lower]) return CITY_TO_IATA[lower];
  return upper.slice(0, 3) || "BLR";
}

export function formatINR(amount) {
  return `₹${Math.round(Number(amount) || 0).toLocaleString("en-IN")}`;
}

export function getDaysUntilDeparture(dateString, now = new Date()) {
  if (typeof dateString !== "string" || !dateString) return 0;
  const departure = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(departure.getTime())) return 0;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const departureDay = new Date(departure.getFullYear(), departure.getMonth(), departure.getDate());
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const departureUtc = Date.UTC(departureDay.getFullYear(), departureDay.getMonth(), departureDay.getDate());
  return Math.max(0, Math.round((departureUtc - todayUtc) / 86400000));
}

function localDateIso() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function airlineIdForFlight(flight, fallback = "6E") {
  const code = String(flight?.flight_number || "").match(/^([A-Z0-9]{2})-/i)?.[1];
  if (code) return code.toUpperCase();
  const airline = String(flight?.airline || fallback).toLowerCase().replace(/[^a-z0-9]/g, "");
  if (airline.includes("airindiaexpress")) return "IX";
  if (airline.includes("airindia")) return "AI";
  if (airline.includes("indigo")) return "6E";
  if (airline.includes("vistara")) return "UK";
  if (airline.includes("akasa")) return "QP";
  if (airline.includes("spicejet")) return "SG";
  if (airline.includes("airasia")) return "I5";
  if (airline.includes("gofirst")) return "G8";
  return airline.toUpperCase() || fallback;
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295; // [0, 1)
}

function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function estimateDistanceKm(origCode, destCode) {
  if (origCode === destCode) return 0;
  const a = AIRPORT_COORDS[origCode];
  const b = AIRPORT_COORDS[destCode];
  if (a && b) {
    return Math.max(250, Math.round(haversineKm(a, b)));
  }
  const seed = hashSeed(`${origCode}-${destCode}`);
  return Math.round(450 + seed * 1850);
}

function getDemandMultiplier(dateStr) {
  const parsed = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  const validDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const diffDays = getDaysUntilDeparture(
    `${validDate.getFullYear()}-${String(validDate.getMonth() + 1).padStart(2, "0")}-${String(validDate.getDate()).padStart(2, "0")}`,
  );

  let leadFactor = 1;
  if (diffDays <= 7) leadFactor = 1.28;
  else if (diffDays <= 14) leadFactor = 1.12;
  else if (diffDays >= 30) leadFactor = 0.88;

  const dayOfWeek = validDate.getDay(); // 0=Sun, 5=Fri, 6=Sat
  const weekendFactor = dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 0 ? 1.1 : 0.98;

  const mm = String(validDate.getMonth() + 1).padStart(2, "0");
  const dd = String(validDate.getDate()).padStart(2, "0");
  const festivalFactor = INDIAN_FESTIVAL_DATES.has(`${mm}-${dd}`) ? 1.22 : 1;

  return Number((leadFactor * weekendFactor * festivalFactor).toFixed(4));
}

export function calculateFare({
  origin = "BLR",
  destination = "DEL",
  date = localDateIso(),
  cabin = "Economy",
  fareType = "Regular",
  adults = 1,
  children = 0,
  infants = 0,
  airlineId = "6E",
} = {}) {
  const origCode = normalizeAirport(origin);
  const destCode = normalizeAirport(destination);
  const adultCount = Math.max(0, Number(adults) || 0);
  const childCount = Math.max(0, Number(children) || 0);
  const infantCount = Math.max(0, Number(infants) || 0);

  const cabinKey = String(cabin || "Economy").toLowerCase();
  const cabinMult = CABIN_MULTIPLIERS[cabinKey] ?? 1;

  const fareTypeKey = String(fareType || "Regular").toLowerCase();
  const fareTypeMult = FARE_TYPE_MULTIPLIERS[fareTypeKey] ?? 1;

  const airlineKey = String(airlineId || "6E").toUpperCase();
  const airlineMult = AIRLINE_FACTORS[airlineKey] ?? (0.94 + hashSeed(airlineKey) * 0.22);

  const distanceKm = estimateDistanceKm(origCode, destCode);
  const demandMult = getDemandMultiplier(date);
  const routeJitter = 0.96 + hashSeed(`${origCode}|${destCode}|${date}`) * 0.08;

  const rawAdultBase = Math.max(1800, distanceKm * 3.1) * airlineMult * cabinMult * demandMult * fareTypeMult * routeJitter;
  const adultBase = Math.round(rawAdultBase);
  const childBase = Math.round(adultBase * 0.95);
  const infantBase = 750;

  const totalBase = adultBase * adultCount + childBase * childCount + infantBase * infantCount;

  const isBusinessClass = cabinKey === "business" || cabinKey.includes("business");
  const gstRate = isBusinessClass ? 0.12 : 0.05;
  const taxes = Math.round(totalBase * gstRate);

  const fuelSurcharge = Math.round(
    (distanceKm * 0.55 * cabinMult) * (adultCount + childCount) + infantCount * 150
  );

  const convenienceFee = Math.round(
    (adultCount + childCount) * 250 + infantCount * 100
  );

  const total = Math.round(totalBase + taxes + fuelSurcharge + convenienceFee);
  const perAdult =
    adultCount > 0
      ? Math.round(
          adultBase +
            Math.round(adultBase * gstRate) +
            Math.round(distanceKm * 0.55 * cabinMult) +
            250
        )
      : Math.round(adultBase * (1 + gstRate) + distanceKm * 0.55 * cabinMult + 250);

  const breakdown = [
    { label: `Base Fare (${origCode} → ${destCode}, ~${distanceKm} km)`, amount: totalBase },
    { label: `GST (${Math.round(gstRate * 100)}%)`, amount: taxes },
    { label: "Fuel Surcharge (YQ)", amount: fuelSurcharge },
    { label: "Convenience & Airport Fee", amount: convenienceFee },
  ];

  return {
    base: totalBase,
    taxes,
    fuelSurcharge,
    convenienceFee,
    perAdult,
    total,
    breakdown,
  };
}

export function getTripPricing({
  origin = "BLR",
  destination = "DEL",
  departureDate,
  returnDate,
  cabin = "Economy",
  fareType = "Regular",
  adults = 1,
  children = 0,
  infants = 0,
  airlineFilter = "ALL",
  tripType = "round_trip",
  outboundFlight,
  returnFlight,
  availableOutboundFlights,
  availableReturnFlights,
} = {}) {
  const hasAvailabilityData =
    Array.isArray(availableOutboundFlights) || Array.isArray(availableReturnFlights);
  const outboundFlights = Array.isArray(availableOutboundFlights) ? availableOutboundFlights : [];
  const returnFlights = Array.isArray(availableReturnFlights) ? availableReturnFlights : [];
  const adultCount = Math.max(0, Number(adults) || 0);
  const childCount = Math.max(0, Number(children) || 0);
  const infantCount = Math.max(0, Number(infants) || 0);
  const outboundAirline = airlineIdForFlight(outboundFlight, airlineFilter === "ALL" ? "6E" : airlineFilter);
  const returnAirline = airlineIdForFlight(returnFlight, "AI");
  const fareForLeg = (legOrigin, legDestination, date, airlineId, passengerCounts) =>
    calculateFare({
      origin: legOrigin,
      destination: legDestination,
      date,
      cabin,
      fareType,
      airlineId,
      ...passengerCounts,
    });
  const passengerMixForLeg = (legOrigin, legDestination, date, airlineId) => {
    const adultFare = fareForLeg(legOrigin, legDestination, date, airlineId, {
      adults: 1,
      children: 0,
      infants: 0,
    });
    const childrenFare = fareForLeg(legOrigin, legDestination, date, airlineId, {
      adults: 0,
      children: childCount,
      infants: 0,
    });
    const infantFare = fareForLeg(legOrigin, legDestination, date, airlineId, {
      adults: 0,
      children: 0,
      infants: infantCount,
    });
    const amountFor = (key) =>
      adultFare[key] * adultCount + childrenFare[key] + infantFare[key];
    return {
      adultFare,
      childrenFare,
      infantFare,
      base: amountFor("base"),
      taxes: amountFor("taxes"),
      fuelSurcharge: amountFor("fuelSurcharge"),
      convenienceFee: amountFor("convenienceFee"),
      total: amountFor("total"),
      breakdown: adultFare.breakdown.map((row, index) => ({
        ...row,
        amount:
          row.amount * adultCount +
          childrenFare.breakdown[index].amount +
          infantFare.breakdown[index].amount,
      })),
    };
  };
  const outbound = passengerMixForLeg(origin, destination, departureDate, outboundAirline);
  const outboundAdult = outbound.adultFare;
  const outboundChildren = outbound.childrenFare;
  const outboundInfants = outbound.infantFare;
  const hasReturn = Boolean(returnFlight);
  const inbound = hasReturn
    ? passengerMixForLeg(destination, origin, returnDate, returnAirline)
    : null;
  const inboundAdult = inbound?.adultFare || null;
  const inboundChildren = inbound?.childrenFare || null;
  const inboundInfants = inbound?.infantFare || null;
  const activeLegs = inbound ? [outbound, inbound] : [outbound];
  const sum = (key) => activeLegs.reduce((total, leg) => total + leg[key], 0);
  const totalForPair = (outboundOption, returnOption, depDate = departureDate, retDate = returnDate) => {
    const out = passengerMixForLeg(
      origin,
      destination,
      depDate,
      airlineIdForFlight(outboundOption, outboundAirline),
    );
    const ret = passengerMixForLeg(
      destination,
      origin,
      retDate,
      airlineIdForFlight(returnOption, returnAirline),
    );
    return out.total + ret.total;
  };
  const perAdultForLeg = (flight, legOrigin, legDestination, date, fallbackAirline) =>
    calculateFare({
      origin: legOrigin,
      destination: legDestination,
      date,
      cabin,
      fareType,
      adults: 1,
      children: 0,
      infants: 0,
      airlineId: airlineIdForFlight(flight, fallbackAirline),
    }).perAdult;
  const perAdultForPair = (outboundOption, returnOption, depDate = departureDate, retDate = returnDate) =>
    perAdultForLeg(outboundOption, origin, destination, depDate, outboundAirline) +
    perAdultForLeg(returnOption, destination, origin, retDate, returnAirline);
  const matchesAirline = (flight) => {
    if (!airlineFilter || airlineFilter === "ALL") return true;
    const filter = String(airlineFilter).toLowerCase().replace(/[^a-z0-9]/g, "");
    const airline = String(flight?.airline || flight?.flight_id || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const filterCode = airlineIdForFlight({}, airlineFilter);
    return (
      airline.includes(filter) ||
      filter.includes(airline) ||
      airlineIdForFlight(flight) === filterCode
    );
  };
  const outboundOptions = outboundFlights.filter(matchesAirline);
  const returnOptions = returnFlights.filter(matchesAirline);
  let currentCheapestFare;
  let currentCheapestTotal;
  if (tripType === "round_trip" && outboundOptions.length > 0 && returnOptions.length > 0) {
    currentCheapestFare = outboundOptions.reduce((cheapest, out) => {
      const fare = returnOptions.reduce(
        (minimum, ret) => Math.min(minimum, perAdultForPair(out, ret)),
        Number.POSITIVE_INFINITY,
      );
      return Math.min(cheapest, fare);
    }, Number.POSITIVE_INFINITY);
    currentCheapestTotal = outboundOptions.reduce((cheapest, out) => {
      const fare = returnOptions.reduce(
        (minimum, ret) => Math.min(minimum, totalForPair(out, ret)),
        Number.POSITIVE_INFINITY,
      );
      return Math.min(cheapest, fare);
    }, Number.POSITIVE_INFINITY);
  } else if (tripType === "one_way" && outboundOptions.length > 0) {
    currentCheapestFare = outboundOptions.reduce(
      (cheapest, flight) =>
        Math.min(
          cheapest,
          perAdultForLeg(flight, origin, destination, departureDate, outboundAirline),
        ),
      Number.POSITIVE_INFINITY,
    );
    currentCheapestTotal = outboundOptions.reduce(
      (cheapest, flight) =>
        Math.min(
          cheapest,
          passengerMixForLeg(
            origin,
            destination,
            departureDate,
            airlineIdForFlight(flight, outboundAirline),
          ).total,
        ),
      Number.POSITIVE_INFINITY,
    );
  } else if (hasAvailabilityData) {
    currentCheapestFare = null;
    currentCheapestTotal = null;
  } else {
    currentCheapestFare = tripType === "round_trip" && inbound
      ? outboundAdult.perAdult + inboundAdult.perAdult
      : outboundAdult.perAdult;
    currentCheapestTotal = tripType === "round_trip" && inbound
      ? outbound.total + inbound.total
      : outbound.total;
  }

  return {
    outboundPerAdult: outboundAdult.perAdult,
    returnPerAdult: inboundAdult?.perAdult || 0,
    roundTripPerAdult: outboundAdult.perAdult + (inboundAdult?.perAdult || 0),
    paxBreakdown: {
      adults: { count: adultCount, outbound: adultCount * outboundAdult.total, return: adultCount * (inboundAdult?.total || 0) },
      children: { count: childCount, outbound: outboundChildren.total, return: inboundChildren?.total || 0 },
      infants: { count: infantCount, outbound: outboundInfants.total, return: inboundInfants?.total || 0 },
    },
    taxes: sum("taxes"),
    fees: sum("fuelSurcharge") + sum("convenienceFee"),
    grandTotal: sum("total"),
    currentCheapestFare,
    currentCheapestTotal,
    base: sum("base"),
    fuelSurcharge: sum("fuelSurcharge"),
    convenienceFee: sum("convenienceFee"),
    breakdown: activeLegs.flatMap((leg, index) =>
      leg.breakdown.map((row) => ({
        ...row,
        label: `${index === 0 ? "Outbound" : "Return"} · ${row.label}`,
      })),
    ),
  };
}
