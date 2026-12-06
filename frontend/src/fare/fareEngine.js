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
  const parsed = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date("2026-12-15T00:00:00");
  const validDate = Number.isNaN(parsed.getTime()) ? new Date("2026-12-15T00:00:00") : parsed;
  const nowRef = new Date("2026-12-07T00:00:00");
  const diffDays = Math.round((validDate.getTime() - nowRef.getTime()) / 86400000);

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
  date = "2026-12-15",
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
