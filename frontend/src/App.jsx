import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AirportCombobox from "./components/AirportCombobox.jsx";
import FareAlertPanel from "./components/FareAlertPanel.jsx";
import FAQSection from "./components/FAQSection.jsx";
import FareHistoryModal from "./components/FareHistoryModal.jsx";
import CabinFareCards from "./components/results/CabinFareCards.jsx";
import DatePairCarousel from "./components/results/DatePairCarousel.jsx";
import FareInsightStrip from "./components/results/FareInsightStrip.jsx";
import LegSortControls from "./components/results/LegSortControls.jsx";
import ModifySearchBar from "./components/results/ModifySearchBar.jsx";
import ResultsPageHeading from "./components/results/ResultsPageHeading.jsx";
import { buildDatePairs, formatWeekdayDate } from "./components/results/dateUtils.js";
import { SUPPORTED_CABINS } from "./components/results/cabins.js";
import FlightLegCard from "./components/results/FlightLegCard.jsx";
import { isLegacyCarrier } from "./components/results/legacyCarriers.js";
import StickyFareBar from "./components/results/StickyFareBar.jsx";
import { buildSearchUrl, buildTabUrl, parseSearchUrl } from "./searchUrlState.js";
import {
  CabinFareSkeleton,
  DatePairSkeleton,
  FareInsightSkeleton,
  FlightSearchEmpty,
  FlightResultsSkeleton,
  FlightSearchError,
} from "./components/results/FlightResultsStates.jsx";
import "./components/results/results.css";
import { INDIAN_AIRPORTS } from "./js/data/airports.js";
import {
  Plane,
  ShieldAlert,
  LogIn,
  UserPlus,
  LogOut,
  CheckCircle2,
  XCircle,
  Download,
  Scale,
  ArrowLeftRight,
  Clock,
  Ticket,
  X,
  TrendingUp,
  Tag,
  BellRing,
  Menu,
  ChevronDown,
  History,
  Send,
  Sparkles,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { apiRequest, downloadBookingPdf } from "./api";
import { formatINR, getDaysUntilDeparture, getTripPricing } from "./fare/fareEngine.js";
import HeroBackground from "./components/media/HeroBackground.jsx";

const CITY_NAME_BY_IATA = Object.freeze(
  Object.fromEntries(INDIAN_AIRPORTS.map(({ iata, city }) => [iata, city])),
);

const FALLBACK_META = {
  options: {
    airlines: ["AirAsia", "Air_India", "GO FIRST", "Indigo", "SpiceJet", "Vistara"],
    cities: ["BLR", "MAA", "DEL", "HYD", "CCU", "BOM"].map((code) => CITY_NAME_BY_IATA[code]),
    departure_times: ["Early_Morning", "Morning", "Afternoon", "Evening", "Night", "Late_Night"],
    arrival_times: ["Early_Morning", "Morning", "Afternoon", "Evening", "Night", "Late_Night"],
    classes: ["Economy", "Business"],
  },
};

const FARE_HISTORY_WINDOWS = [
  { offset: -30, label: "30d earlier" },
  { offset: -21, label: "21d earlier" },
  { offset: -14, label: "14d earlier" },
  { offset: -7, label: "7d earlier" },
  { offset: -3, label: "3d earlier" },
  { offset: 0, label: "Selected date" },
];

const DEFAULT_SIDEBAR_FILTERS = Object.freeze({
  nonStop: false,
  oneStop: false,
  includeLegacyCarriers: true,
  hideNearby: false,
  maxPrice: 42000,
  airlines: [],
  airports: [],
  maxDurationHrs: 23.5,
  maxLayoverHrs: 20,
  layovers: [],
  departureWindow: 24,
  arrivalWindow: 24,
});

function flightTimeInHours(value) {
  const raw = String(value || "").trim();
  const clockTime = raw.match(/^(\d{1,2})(?::\d{2})?/);
  if (clockTime) return Number(clockTime[1]);
  const label = raw.toLowerCase().replace(/[_\s-]/g, "");
  const hoursByLabel = {
    earlymorning: 5,
    morning: 9,
    afternoon: 14,
    evening: 19,
    night: 22,
    latenight: 1,
  };
  return hoursByLabel[label] ?? null;
}

function flightDurationInHours(flight) {
  const numericDuration = Number(flight?.duration_hrs);
  if (Number.isFinite(numericDuration)) return numericDuration;
  const duration = String(flight?.duration || "").match(/(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/i);
  if (!duration || (!duration[1] && !duration[2])) return null;
  return Number(duration[1] || 0) + Number(duration[2] || 0) / 60;
}

function shiftIsoDate(dateString, offsetDays) {
  if (typeof dateString !== "string" || !dateString) return null;
  const date = new Date(`${dateString}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function normalizeAirportCode(value) {
  const label = String(value || "").trim();
  const normalized = label.toLowerCase().replace(/[^a-z0-9]/g, "");
  const airport = INDIAN_AIRPORTS.find(
    (item) =>
      item.iata === label.toUpperCase() ||
      item.city.toLowerCase().replace(/[^a-z0-9]/g, "") === normalized ||
      (item.aliases || []).some((alias) => alias.toLowerCase().replace(/[^a-z0-9]/g, "") === normalized),
  );
  return airport?.iata || label.toUpperCase();
}

function cityNameFor(value) {
  const label = String(value || "").trim();
  return CITY_NAME_BY_IATA[normalizeAirportCode(label)] || label.replace(/\bBangalore\b/gi, "Bengaluru");
}

function lockFlightId(flight) {
  return String(flight?.flight_id || flight?.flight_number || "");
}

function matchesLockedFlight(flight, id, flightNumber) {
  if (!flight || !id || lockFlightId(flight) !== id) return false;
  return !flightNumber || String(flight.flight_number || "") === flightNumber;
}

const FARE_MODES = [
  { id: "regular", label: "Regular Fare", sub: "Standard ML forecast", stops: "", travelClass: "Economy" },
  { id: "early", label: "Early-Bird Window", sub: "Forecast 30 days ahead", stops: "", travelClass: "Economy", daysAhead: 30 },
  { id: "nonstop", label: "Non-Stop Express", sub: "0-stop direct options", stops: "0", travelClass: "Economy" },
  { id: "business", label: "Business Cabin", sub: "Priority comfort class", stops: "", travelClass: "Business" },
];

const POPULAR_ROUTES = [
  { from: "BLR", to: "DEL", tag: "Top Route", note: "Morning and evening slots - Instant fare forecast", stops: "" },
  { from: "BOM", to: "BLR", tag: "High Frequency", note: "Quick metro hop - Compare stops and fares", stops: "" },
  { from: "DEL", to: "BOM", tag: "Business and Leisure", note: "Frequent daily departures - Price trend", stops: "" },
  { from: "BLR", to: "BOM", tag: "Popular Pick", note: "Direct and connecting options - Fare insight", stops: "" },
];

const OFFER_CARDS = [
  {
    badge: "FARE INSIGHT",
    badgeCls: "bg-amber-100 text-amber-900",
    title: "Book Early to Beat Last-Minute Spikes",
    desc: "See predicted price curves from 60 days down to 1 day before departure.",
    code: "XGBOOST R2 ~0.945",
    cta: "Try 30d Window",
    action: { stops: "", travelClass: "Economy", daysAhead: 30 },
    accent: "border-t-4 border-t-amber-500",
  },
  {
    badge: "NON-STOP PICK",
    badgeCls: "bg-sky-100 text-sky-900",
    title: "Direct Flights With Lower Layover Time",
    desc: "Filter straight to 0-stop flights and compare predicted INR fares side by side.",
    code: "0-STOP FILTER",
    cta: "Filter Non-Stop",
    action: { stops: "0", travelClass: "Economy" },
    accent: "border-t-4 border-t-sky-600",
  },
  {
    badge: "PASSENGER SHIELD",
    badgeCls: "bg-emerald-100 text-emerald-900",
    title: "Know Your DGCA Delay & Refund Rights",
    desc: "Check scenario-based guidance for delays, cancellations, and denied boarding.",
    code: "DGCA CHARTER",
    cta: "Open DGCA Guide",
    tab: "dgca",
    accent: "border-t-4 border-t-emerald-600",
  },
];

function localTodayIso() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}
function addDaysIso(n) {
  const dt = new Date();
  dt.setDate(dt.getDate() + Math.max(1, Number(n) || 1));
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}
function formatTileDate(value) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getDate()} ${date.toLocaleDateString("en-GB", { month: "short" })}'${String(date.getFullYear()).slice(-2)}`;
}
function formatTileDateParts(value) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return { date: value, year: "" };
  return {
    date: `${date.getDate()} ${date.toLocaleDateString("en-GB", { month: "short" })}`,
    year: `'${String(date.getFullYear()).slice(-2)}`,
  };
}
function formatDateWeekday(value) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { weekday: "long" });
}

function SearchTile({ label, className = "", showChevron = false, children }) {
  return (
    <div className={`sf-search-tile ${className}`}>
      <span className="sf-tile-heading">
        <span className="sf-tile-label">{label}</span>
        {showChevron && <ChevronDown className="sf-tile-chevron" aria-hidden="true" />}
      </span>
      {children}
    </div>
  );
}
const DESTINATION_MEDIA = {
  GOI: "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=800&q=75",
  BOM: "https://images.unsplash.com/photo-1570168007204-dfb528c6958f?auto=format&fit=crop&w=800&q=75",
  DEL: "https://images.unsplash.com/photo-1587474260584-136574528ed5?auto=format&fit=crop&w=800&q=75",
  BLR: "https://images.unsplash.com/photo-1596176530529-78163a4f7af2?auto=format&fit=crop&w=800&q=75",
};

const AIRLINE_META = {
  "6E": {
    name: "IndiGo",
    accent: "#1d4ed8",
    bg: "#1e3a8a",
    offer: "Special Rupay Card deals*",
    kind: "indigo",
  },
  IX: {
    name: "Air India Express",
    accent: "#ea580c",
    bg: "#fff7ed",
    offer: "Free Seat with VISA Signature*",
    kind: "ix",
  },
  AI: {
    name: "Air India",
    accent: "#b91c1c",
    bg: "#fef2f2",
    offer: "Priority Cabin & Zero Convenience Fee*",
    kind: "ai",
  },
  QP: {
    name: "Akasa Air",
    accent: "#f97316",
    bg: "#fff7ed",
    offer: "Flat 12% OFF on Select Cards*",
    kind: "qp",
  },
  SG: {
    name: "SpiceJet",
    accent: "#dc2626",
    bg: "#fef2f2",
    offer: "Hot Meal Bundle Savings*",
    kind: "sg",
  },
};

const LIVE_SHOWCASE_ADS = [
  {
    id: "ad-goa",
    badge: "WEEKEND ESCAPE",
    title: "Sunlit Coastal Routes Across India",
    subtitle: "Morning departures with flexible rescheduling & instant fare lock.",
    image: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80",
    cta: "Explore Coastal Deals",
  },
  {
    id: "ad-sky",
    badge: "CLASSIC CABIN PASS",
    title: "Smooth Non-Stop Skies Across India",
    subtitle: "Compare live timings, cabin perks, and card savings in one view.",
    image: "https://images.unsplash.com/photo-1436491865332-7a61a109cc05?auto=format&fit=crop&w=900&q=80",
    cta: "Compare Timings",
  },
];

function ShowcaseAdsStrip({ onPick }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4">
      {LIVE_SHOWCASE_ADS.map((ad) => (
        <div
          key={ad.id}
          className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 text-white min-h-[156px] flex items-end p-4 shadow-xs"
        >
          <img
            src={ad.image}
            alt={ad.title}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-3 w-full">
            <div>
              <span className="inline-block px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-xs font-black tracking-wider uppercase mb-1">
                {ad.badge}
              </span>
              <div className="text-base font-extrabold leading-snug">{ad.title}</div>
              <div className="text-xs text-slate-200 mt-0.5">{ad.subtitle}</div>
            </div>
            <button
              type="button"
              onClick={() => onPick && onPick(ad)}
              className="shrink-0 px-3.5 py-2 rounded-lg bg-white text-slate-900 hover:bg-sky-50 text-xs font-black cursor-pointer"
            >
              {ad.cta}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

const LAYOVER_CITIES_LIST = [
  "Ahmedabad", "Indore", "Vadodara",
  "Bagdogra", "Jaipur", "Varanasi",
  "Bengaluru", "Jodhpur",
  "Bhopal", "Kochi",
  "Bhubaneswar", "Lucknow",
  "Chandigarh", "Nagpur",
  "Dehradun", "Patna",
  "Goa (North)", "Rajkot",
  "Goa (South)", "Ranchi",
  "Hyderabad", "Udaipur",
];

function flightEndpointCode(flight, endpoint) {
  const keys =
    endpoint === "source"
      ? ["source_airport", "source_iata", "origin_code", "source_city"]
      : ["destination_airport", "destination_iata", "destination_code", "destination_city"];
  const value = keys.map((key) => flight?.[key]).find(Boolean);
  return value ? normalizeAirportCode(value) : "";
}

function airlineAccentFor(name, flights) {
  const normalizedName = String(name).toLowerCase().replace(/[^a-z0-9]/g, "");
  const flight = flights.find(
    (item) => String(item?.airline || "").toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedName,
  );
  const prefix = String(flight?.flight_id || "").slice(0, 2).toUpperCase();
  return AIRLINE_META[prefix]?.accent || "#64748b";
}

function routeAirportOptions(primaryCode, flights, endpoint) {
  const primaryAirport = INDIAN_AIRPORTS.find((airport) => airport.iata === primaryCode);
  const airports = primaryAirport
    ? INDIAN_AIRPORTS.filter(
        (airport) =>
          airport.iata === primaryCode ||
          (primaryAirport.metroGroup && airport.metroGroup === primaryAirport.metroGroup),
      )
    : [];
  return airports.map((airport) => ({
    airport,
    count: flights.filter((flight) => flightEndpointCode(flight, endpoint) === airport.iata).length,
  }));
}

function SmartFiltersSidebar({
  fromCity = "New Delhi",
  toCity = "Mumbai",
  flights = [],
  onFilterChange,
}) {
  const [aiQuery, setAiQuery] = React.useState("");
  const [popNonStop, setPopNonStop] = React.useState(false);
  const [hideNearby, setHideNearby] = React.useState(false);
  const [popOneStop, setPopOneStop] = React.useState(false);
  const [maxPrice, setMaxPrice] = React.useState(42000);
  const [selectedAirlines, setSelectedAirlines] = React.useState([]);
  const [includeLegacyCarriers, setIncludeLegacyCarriers] = React.useState(true);
  const [onwardMode, setOnwardMode] = React.useState("Arrival");
  const [returnMode, setReturnMode] = React.useState("Arrival");
  const [selectedAirports, setSelectedAirports] = React.useState([]);
  const [maxDurationHrs, setMaxDurationHrs] = React.useState(23.5);
  const [maxLayoverHrs, setMaxLayoverHrs] = React.useState(20);
  const [layoverSearch, setLayoverSearch] = React.useState("");
  const [selectedLayovers, setSelectedLayovers] = React.useState([]);
  const [depWindow, setDepWindow] = React.useState(24);
  const [arrWindow, setArrWindow] = React.useState(24);
  const [showLayoverModal, setShowLayoverModal] = React.useState(false);
  const [openSections, setOpenSections] = React.useState({
    smart: false,
    popular: true,
    price: true,
    hacks: false,
    airlines: true,
    onward: false,
    stops: true,
    returnJourney: false,
  });
  const resetFilters = useCallback(() => {
    setPopNonStop(false);
    setHideNearby(false);
    setPopOneStop(false);
    setIncludeLegacyCarriers(true);
    setMaxPrice(42000);
    setSelectedAirlines([]);
    setSelectedAirports([]);
    setMaxDurationHrs(23.5);
    setMaxLayoverHrs(20);
    setSelectedLayovers([]);
    setDepWindow(24);
    setArrWindow(24);
    setAiQuery("");
  }, []);
  const clearFilter = useCallback((key, value) => {
    if (key === "nonStop") setPopNonStop(false);
    else if (key === "oneStop") setPopOneStop(false);
    else if (key === "includeLegacyCarriers") setIncludeLegacyCarriers(true);
    else if (key === "hideNearby") setHideNearby(false);
    else if (key === "maxPrice") setMaxPrice(42000);
    else if (key === "airlines") setSelectedAirlines((items) => items.filter((item) => item !== value));
    else if (key === "airports") setSelectedAirports((items) => items.filter((item) => item !== value));
    else if (key === "maxDurationHrs") setMaxDurationHrs(23.5);
    else if (key === "maxLayoverHrs") setMaxLayoverHrs(20);
    else if (key === "layovers") setSelectedLayovers((items) => items.filter((item) => item !== value));
    else if (key === "departureWindow") setDepWindow(24);
    else if (key === "arrivalWindow") setArrWindow(24);
  }, []);
  const resultFlights = Array.isArray(flights) ? flights : [];
  const airlineCounts = resultFlights.reduce((counts, flight) => {
    const name = String(flight?.airline || "Unknown").replace(/_/g, " ");
    counts[name] = (counts[name] || 0) + 1;
    return counts;
  }, {});
  const stopCounts = resultFlights.reduce(
    (counts, flight) => {
      const stops = Number(flight?.stops_num ?? flight?.stops);
      if (Number.isFinite(stops)) {
        counts[stops === 0 ? "nonStop" : "oneOrMore"] += 1;
      } else if (/non[\s-]*stop/i.test(String(flight?.stops_label || ""))) {
        counts.nonStop += 1;
      } else if (flight?.stops_label || flight?.stops) {
        counts.oneOrMore += 1;
      }
      if (stops === 1) counts.oneStop += 1;
      return counts;
    },
    { nonStop: 0, oneStop: 0, oneOrMore: 0 },
  );
  const originCode = normalizeAirportCode(fromCity);
  const destinationCode = normalizeAirportCode(toCity);
  const outboundAirports = onwardMode === "Departure" ? routeAirportOptions(originCode, resultFlights, "source") : routeAirportOptions(destinationCode, resultFlights, "destination");
  const returnFlights = getReturnFlights(resultFlights);
  const returnAirports = returnMode === "Departure" ? routeAirportOptions(destinationCode, returnFlights, "source") : routeAirportOptions(originCode, returnFlights, "destination");
  const nearbyCount = resultFlights.filter((flight) => {
    const sourceCode = flightEndpointCode(flight, "source");
    const destinationCodeFromFlight = flightEndpointCode(flight, "destination");
    return (
      (sourceCode !== originCode && routeAirportOptions(originCode, [flight], "source").some((option) => option.airport.iata === sourceCode)) ||
      (destinationCodeFromFlight !== destinationCode && routeAirportOptions(destinationCode, [flight], "destination").some((option) => option.airport.iata === destinationCodeFromFlight))
    );
  }).length;
  const hasLayoverData = resultFlights.some(
    (flight) =>
      Number.isFinite(Number(flight?.layover_duration_hrs ?? flight?.layover_hrs)) ||
      Boolean(flight?.layover_airport || flight?.layover_city),
  );
  const activeFilters = useMemo(
    () => ({
      nonStop: popNonStop,
      oneStop: popOneStop,
      includeLegacyCarriers,
      hideNearby,
      maxPrice,
      airlines: selectedAirlines,
      airports: selectedAirports,
      maxDurationHrs,
      maxLayoverHrs,
      layovers: selectedLayovers,
      departureWindow: depWindow,
      arrivalWindow: arrWindow,
    }),
    [
      popNonStop,
      popOneStop,
      includeLegacyCarriers,
      hideNearby,
      maxPrice,
      selectedAirlines,
      selectedAirports,
      maxDurationHrs,
      maxLayoverHrs,
      selectedLayovers,
      depWindow,
      arrWindow,
    ],
  );

  useEffect(() => {
    onFilterChange?.(activeFilters, { clear: clearFilter, reset: resetFilters });
  }, [activeFilters, clearFilter, onFilterChange, resetFilters]);

  const toggleSec = (k) =>
    setOpenSections((prev) => ({ ...prev, [k]: !prev[k] }));

  const toggleItem = (arr, setter, val) => {
    setter(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  const applyAiHint = (hint) => {
    setAiQuery(hint);
    const normalizedHint = hint.toLowerCase();
    if (normalizedHint.includes("morning")) {
      setDepWindow(12);
    }
    if (normalizedHint.includes("lowest")) {
      setMaxPrice(12000);
    }
    if (normalizedHint.includes("non-stop") || normalizedHint.includes("nonstop")) {
      setPopNonStop(true);
    }
  };

  const filteredLayovers = LAYOVER_CITIES_LIST.filter((c) =>
    c.toLowerCase().includes(layoverSearch.trim().toLowerCase())
  );

  return (
    <aside className="sf-sidebar-content space-y-4 text-slate-800">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-black text-slate-900">Select filters</h3>
        <button
          type="button"
          onClick={resetFilters}
          className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-50"
        >
          Reset all
        </button>
      </div>
      {/* Smart Filters AI Box */}
      <div className="sf-smart-filter-card bg-white rounded-2xl border border-sky-200/90 shadow-xs p-4 space-y-3 bg-gradient-to-b from-sky-50/70 to-white">
        <button
          type="button"
          onClick={() => toggleSec("smart")}
          className="w-full flex items-center justify-between text-left"
        >
          <span className="flex items-center gap-2">
            <span className="sf-smart-filter-sparkle w-6 h-6 rounded-lg bg-gradient-to-tr from-blue-600 via-sky-500 to-indigo-500 text-white flex items-center justify-center shadow-xs">
              <Sparkles aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-black text-slate-900 leading-none">Smart Filters</span>
              <span className="block text-xs font-semibold text-sky-700 mt-0.5">Powered by SmartFare AI</span>
            </span>
          </span>
          <span className="text-xs text-slate-500">{openSections.smart ? "⌃" : "⌄"}</span>
        </button>

        {openSections.smart && (
          <>
        <div className="sf-smart-filter-input flex items-center gap-1.5 bg-white border border-sky-200 rounded-xl px-2.5 py-2 focus-within:border-sky-500">
          <input
            type="text"
            value={aiQuery}
            onChange={(e) => setAiQuery(e.target.value)}
            placeholder="Type your flight preference"
            className="w-full text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => applyAiHint(aiQuery || "Fastest non-stop")}
            className="sf-smart-filter-send w-7 h-7 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-black flex items-center justify-center shrink-0 cursor-pointer"
            title="Apply Smart Filter"
          >
            <Send aria-hidden="true" />
          </button>
        </div>

        <div className="sf-smart-filter-suggestions flex flex-wrap gap-1.5">
          {["Morning departures", "Lowest fare"].map(
            (chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => applyAiHint(chip)}
                className="px-2.5 py-1 rounded-lg bg-sky-100/80 hover:bg-sky-200/80 text-sky-900 text-xs font-bold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                {chip}
              </button>
            )
          )}
        </div>
          </>
        )}
      </div>

      {/* Popular Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
        <button
          type="button"
          onClick={() => toggleSec("popular")}
          className="w-full flex items-center justify-between text-sm font-black text-slate-900 cursor-pointer"
        >
          <span>Popular Filters</span>
          <span className="text-xs text-slate-500">
            {openSections.popular ? "⌃" : "⌄"}
          </span>
        </button>

        {openSections.popular && (
          <div className="space-y-2.5 text-xs">
            {[
              { label: "Non Stop", count: stopCounts.nonStop, val: popNonStop, set: setPopNonStop },
              { label: "Hide Nearby Airports", count: nearbyCount, val: hideNearby, set: setHideNearby },
              { label: "1 Stop", count: stopCounts.oneStop, val: popOneStop, set: setPopOneStop },
            ].map((row) => (
              <label
                key={row.label}
                className={`flex items-center justify-between gap-2 select-none ${row.count ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}
              >
                <span className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={row.val}
                    onChange={(e) => row.set(e.target.checked)}
                    disabled={row.count === 0}
                    className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                  />
                  <span>{row.label}</span>
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-bold text-xs">
                  {row.count}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Price Range */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
        <button
          type="button"
          onClick={() => toggleSec("price")}
          className="w-full flex items-center justify-between text-sm font-black text-slate-900 cursor-pointer"
        >
          <span>Price Range</span>
          <span className="text-xs text-slate-500">
            {openSections.price ? "⌃" : "⌄"}
          </span>
        </button>

        {openSections.price && (
          <div className="space-y-2">
            <input
              type="range"
              min={4500}
              max={50000}
              step={500}
              value={maxPrice}
              aria-label="Maximum flight price"
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              style={{ "--range-progress": `${((maxPrice - 4500) / (50000 - 4500)) * 100}%` }}
              className="w-full accent-sky-600 cursor-pointer"
            />
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="text-sky-700">{formatINR(4500)}</span>
              <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200">
                Up to {formatINR(maxPrice)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Travel Hacks */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-2.5">
        <button
          type="button"
          onClick={() => toggleSec("hacks")}
          className="w-full flex items-center justify-between text-sm font-black text-slate-900 cursor-pointer"
        >
          <span>Travel Hacks</span>
          <span className="text-xs text-slate-500">
            {openSections.hacks ? "⌃" : "⌄"}
          </span>
        </button>
        {openSections.hacks && (
          <div className="space-y-2 text-xs font-semibold text-slate-700">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" disabled className="accent-emerald-600" />
              <span className="text-emerald-800">Self-transfer data unavailable</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" disabled className="accent-amber-600" />
              <span className="text-amber-800">Manage fare lock below</span>
            </label>
          </div>
        )}
      </div>

      {/* Airlines */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
        <button
          type="button"
          onClick={() => toggleSec("airlines")}
          className="w-full flex items-center justify-between text-sm font-black text-slate-900 cursor-pointer"
        >
          <span>Airlines</span>
          <span className="text-xs text-slate-500">
            {openSections.airlines ? "⌃" : "⌄"}
          </span>
        </button>

        {openSections.airlines && (
          <div className="space-y-2.5 text-xs">
            {Object.entries(airlineCounts).filter(([, count]) => count > 0).map(([name, count]) => (
              <label
                key={name}
                className="flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    aria-label={`Filter ${name.replace(/_/g, " ")}`}
                    checked={selectedAirlines.includes(name)}
                    onChange={() =>
                      toggleItem(selectedAirlines, setSelectedAirlines, name)
                    }
                    className="w-4 h-4 accent-sky-600 cursor-pointer"
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: airlineAccentFor(name, resultFlights) }}
                  />
                  <span>{name}</span>
                </span>
                <span className="text-slate-500 font-bold">{count}</span>
              </label>
            ))}
            <label className="sf-legacy-toggle">
              <input
                type="checkbox"
                checked={includeLegacyCarriers}
                onChange={(event) => setIncludeLegacyCarriers(event.target.checked)}
              />
              <span>Include legacy carriers</span>
            </label>
            {Object.keys(airlineCounts).length === 0 && <p className="text-slate-500">No airline results yet.</p>}
          </div>
        )}
      </div>

      {/* Onward Journey Airports */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
        <button
          type="button"
          onClick={() => toggleSec("onward")}
          className="w-full flex items-center justify-between text-sm font-black text-slate-900 cursor-pointer"
        >
          <span>Onward Journey</span>
          <span className="text-xs text-slate-500">
            {openSections.onward ? "⌃" : "⌄"}
          </span>
        </button>

        {openSections.onward && (
          <div className="space-y-3 text-xs">
            <div className="text-xs font-extrabold text-slate-600">Airports</div>
            <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 font-bold">
              {["Arrival", "Departure"].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setOnwardMode(m)}
                  className={`py-1.5 rounded-lg transition cursor-pointer ${
                    onwardMode === m
                      ? "bg-sky-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            {outboundAirports.map(({ airport, count }) => {
              const label = `${airport.name}${airport.iata === destinationCode ? "" : ` (${airport.iata})`}`;
              return (
              <label
                key={airport.iata}
                className={`flex items-start justify-between gap-2 ${count ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}
              >
                <span className="flex items-start gap-2 font-semibold text-slate-700 leading-snug">
                  <input
                    type="checkbox"
                    checked={selectedAirports.includes(`onward:${onwardMode}:${airport.iata}`)}
                    onChange={() =>
                      toggleItem(selectedAirports, setSelectedAirports, `onward:${onwardMode}:${airport.iata}`)
                    }
                    disabled={count === 0}
                    className="mt-0.5 accent-sky-600 cursor-pointer"
                  />
                  <span>{label}</span>
                </span>
                <span className="text-slate-500 font-bold shrink-0">{count}</span>
              </label>
            )})}
          </div>
        )}
      </div>

      {/* Stops, duration, layover airports, and time */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-4 text-xs">
        <button
          type="button"
          onClick={() => toggleSec("stops")}
          className="w-full flex items-center justify-between text-sm font-black text-slate-900 cursor-pointer"
        >
          <span>Stops</span>
          <span className="text-xs text-slate-500">{openSections.stops ? "⌃" : "⌄"}</span>
        </button>

        {openSections.stops && (
        <div className="space-y-4">
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPopNonStop((v) => !v)}
              disabled={stopCounts.nonStop === 0}
              className={`py-2 px-2.5 rounded-xl border font-bold cursor-pointer ${
                popNonStop
                  ? "border-sky-600 bg-sky-50 text-sky-800"
                  : "border-slate-200 text-slate-700 hover:bg-slate-50"
              } ${stopCounts.nonStop === 0 ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              Non Stop ({stopCounts.nonStop})
            </button>
            <button
              type="button"
              onClick={() => setPopOneStop((v) => !v)}
              disabled={stopCounts.oneStop === 0}
              className={`py-2 px-2.5 rounded-xl border font-bold cursor-pointer ${
                popOneStop
                  ? "border-sky-600 bg-sky-50 text-sky-800"
                  : "border-slate-200 text-slate-700 hover:bg-slate-50"
              } ${stopCounts.oneStop === 0 ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              1 Stop ({stopCounts.oneStop})
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Duration</span>
            <span className="text-sky-700">Up to {maxDurationHrs}h</span>
          </div>
          <input
            type="range"
            min={2}
            max={24}
            step={0.5}
            value={maxDurationHrs}
            aria-label="Maximum flight duration"
            onChange={(e) => setMaxDurationHrs(Number(e.target.value))}
            className="w-full accent-sky-600 cursor-pointer"
          />
          <div className="flex justify-between text-xs text-slate-500">
            <span>2h</span>
            <span>23h 30m</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Layover Duration</span>
            <span className="text-sky-700">Up to {maxLayoverHrs}h</span>
          </div>
          <input
            type="range"
            min={1}
            max={20}
            step={0.5}
            value={maxLayoverHrs}
            disabled={!hasLayoverData}
            onChange={(e) => setMaxLayoverHrs(Number(e.target.value))}
            className="w-full accent-sky-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
          />
          {!hasLayoverData && <p className="text-xs text-slate-500">Layover details are not provided for these results.</p>}
          <div className="flex justify-between text-xs text-slate-500">
            <span>1h 30m</span>
            <span>20h</span>
          </div>
        </div>

        {/* Layover Airports Trigger */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
          <span className="font-black text-slate-900">
            Layover Airports{" "}
            {selectedLayovers.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-xs">
                {selectedLayovers.length}
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={() => setShowLayoverModal((v) => !v)}
            className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold cursor-pointer"
          >
            {showLayoverModal ? "Close" : "Select"}
          </button>
        </div>

        {showLayoverModal && (
          <div className="p-3 rounded-xl border border-sky-200 bg-sky-50/40 space-y-2.5">
            <input
              type="text"
              value={layoverSearch}
              onChange={(e) => setLayoverSearch(e.target.value)}
              placeholder="Search layover city..."
              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs focus:outline-none focus:border-sky-500"
            />
            <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
              {filteredLayovers.map((city) => (
                <label
                  key={city}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    disabled={!hasLayoverData}
                    checked={selectedLayovers.includes(city)}
                    onChange={() =>
                      toggleItem(selectedLayovers, setSelectedLayovers, city)
                    }
                    className="accent-sky-600"
                  />
                  <span className="truncate">{city}</span>
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowLayoverModal(false)}
              className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-black text-xs tracking-wider uppercase cursor-pointer"
            >
              APPLY FILTERS
            </button>
          </div>
        )}

        {/* Time and Price */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <div className="font-black text-slate-900">Time and Price</div>
          <div>
            <div className="flex justify-between text-xs font-bold text-slate-600 mb-1">
              <span>Departure From {fromCity}</span>
              <span>00:00 - {String(depWindow).padStart(2, "0")}:00</span>
            </div>
            <input
              type="range"
              min={4}
              max={24}
              step={2}
              value={depWindow}
              aria-label="Latest departure time"
              onChange={(e) => setDepWindow(Number(e.target.value))}
              className="w-full accent-sky-600 cursor-pointer"
            />
            <div className="flex justify-between text-xs text-slate-400">
              <span>00:00</span>
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>24:00</span>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold text-slate-600 mb-1">
              <span>Arrival at {toCity}</span>
              <span>00:00 - {String(arrWindow).padStart(2, "0")}:00</span>
            </div>
            <input
              type="range"
              min={4}
              max={24}
              step={2}
              value={arrWindow}
              aria-label="Latest arrival time"
              onChange={(e) => setArrWindow(Number(e.target.value))}
              className="w-full accent-sky-600 cursor-pointer"
            />
          </div>
        </div>

        </div>
        )}
      </div>

      {/* Return Journey */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3 text-xs">
        <button
          type="button"
          onClick={() => toggleSec("returnJourney")}
          className="w-full flex items-center justify-between text-sm font-black text-slate-900 cursor-pointer"
        >
          <span>Return Journey</span>
          <span className="text-xs text-slate-500">
            {openSections.returnJourney ? "⌃" : "⌄"}
          </span>
        </button>

        {openSections.returnJourney && (
          <div className="space-y-2.5">
            <div className="text-xs font-extrabold text-slate-600">Airports</div>
            <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 font-bold">
              {["Arrival", "Departure"].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setReturnMode(m)}
                  className={`py-1.5 rounded-lg transition cursor-pointer ${
                    returnMode === m
                      ? "bg-sky-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            {returnAirports.map(({ airport, count }) => {
              const label = `${airport.name}${airport.iata === originCode ? "" : ` (${airport.iata})`}`;
              return (
              <label
                key={airport.iata}
                className={`flex items-start justify-between gap-2 ${count ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}
              >
                <span className="flex items-start gap-2 font-semibold text-slate-700 leading-snug">
                  <input
                    type="checkbox"
                    checked={selectedAirports.includes(`return:${returnMode}:${airport.iata}`)}
                    onChange={() =>
                      toggleItem(selectedAirports, setSelectedAirports, `return:${returnMode}:${airport.iata}`)
                    }
                    disabled={count === 0}
                    className="mt-0.5 accent-sky-600 cursor-pointer"
                  />
                  <span>{label}</span>
                </span>
                <span className="text-slate-500 font-bold shrink-0">{count}</span>
              </label>
            )})}
          </div>
        )}
      </div>
    </aside>
  );
}

const DEFAULT_ROUND_TRIP_FLIGHTS = [
  { flight_number: "IX-1235", airline: "Air India Express", source_city: "Bengaluru", destination_city: "New Delhi", departure_time: "10:10", arrival_time: "12:40", duration: "02h 30m", stops_label: "Non stop" },
  { flight_number: "6E-864", airline: "IndiGo", source_city: "Bengaluru", destination_city: "New Delhi", departure_time: "15:30", arrival_time: "18:00", duration: "02h 30m", stops_label: "Non stop" },
  { flight_number: "6E-327", airline: "IndiGo", source_city: "Bengaluru", destination_city: "New Delhi", departure_time: "19:15", arrival_time: "21:40", duration: "02h 25m", stops_label: "Non stop" },
];

function getReturnFlights(outboundFlights) {
  return outboundFlights.slice(0, 3).map((flight, index) => ({
    ...flight,
    flight_number: index === 0 ? "6E-519" : index === 1 ? "AI-806" : "6E-204",
    airline: index === 0 ? "IndiGo" : index === 1 ? "Air India" : "IndiGo",
    departure_time: index === 0 ? "10:15" : index === 1 ? "15:40" : "20:05",
    arrival_time: index === 0 ? "12:05" : index === 1 ? "20:55" : "22:25",
    duration: index === 0 ? "01h 50m" : index === 1 ? "05h 15m" : "02h 20m",
    stops_label: index === 1 ? "1 stop via HYD" : "Non stop",
    source_city: flight.destination_city,
    destination_city: flight.source_city,
    source_airport: flight.destination_airport,
    destination_airport: flight.source_airport,
    source_iata: flight.destination_iata,
    destination_iata: flight.source_iata,
  }));
}

function getCheapestComboIndices({
  flights,
  origin,
  destination,
  departureDate,
  returnDate,
  cabin = "Economy",
  fareType = "Regular",
  airlineFilter = "ALL",
}) {
  const outboundFlights = Array.isArray(flights) && flights.length > 0 ? flights : DEFAULT_ROUND_TRIP_FLIGHTS;
  const returnFlights = getReturnFlights(outboundFlights);
  let cheapestFare = Number.POSITIVE_INFINITY;
  let indices = { outbound: 0, returnFlight: 0 };

  outboundFlights.forEach((outboundFlight, outboundIndex) => {
    returnFlights.forEach((returnFlight, returnIndex) => {
      const pairPricing = getTripPricing({
        origin,
        destination,
        departureDate,
        returnDate,
        cabin,
        fareType,
        airlineFilter,
        tripType: "round_trip",
        outboundFlight,
        returnFlight,
        availableOutboundFlights: [outboundFlight],
        availableReturnFlights: [returnFlight],
      });
      if (Number.isFinite(pairPricing.currentCheapestFare) && pairPricing.currentCheapestFare < cheapestFare) {
        cheapestFare = pairPricing.currentCheapestFare;
        indices = { outbound: outboundIndex, returnFlight: returnIndex };
      }
    });
  });

  return indices;
}

function RoundTripComparisonBoard({
  fromCode = "DEL",
  toCode = "BOM",
  fromName,
  toName,
  departDate,
  returnDate,
  fareType = "Regular",
  cabin = "Economy",
  airlineFilter = "ALL",
  flights = [],
  selectedOutIdx = 0,
  selectedRetIdx = 0,
  onSelectOutbound,
  onSelectReturn,
}) {
  const sourceFlights = Array.isArray(flights) && flights.length > 0 ? flights : DEFAULT_ROUND_TRIP_FLIGHTS;
  const selectableOutboundFlights = sourceFlights;
  const returnFlights = getReturnFlights(selectableOutboundFlights);
  const [outboundSort, setOutboundSort] = useState({ key: "price", direction: "asc" });
  const [returnSort, setReturnSort] = useState({ key: "price", direction: "asc" });
  const [openOutboundDetails, setOpenOutboundDetails] = useState(null);
  const [openReturnDetails, setOpenReturnDetails] = useState(null);
  const pricingForLeg = (leg, isReturnLeg) =>
    getTripPricing({
      origin: isReturnLeg ? toCode : fromCode,
      destination: isReturnLeg ? fromCode : toCode,
      departureDate: isReturnLeg ? returnDate : departDate,
      cabin,
      fareType,
      airlineFilter,
      adults: 1,
      tripType: "one_way",
      outboundFlight: leg,
    }).outboundPerAdult;
  const priceForLeg = (leg, isReturnLeg) => pricingForLeg(leg, isReturnLeg);
  const sortFlights = (items, sort, isReturnLeg) => {
    const direction = sort.direction === "asc" ? 1 : -1;
    const valueFor = (flight) => {
      if (sort.key === "departure") return flightTimeInHours(flight.departure_time) ?? 24;
      if (sort.key === "arrival") return flightTimeInHours(flight.arrival_time) ?? 24;
      if (sort.key === "duration") return flightDurationInHours(flight) ?? Number.POSITIVE_INFINITY;
      return priceForLeg(flight, isReturnLeg);
    };
    return items
      .map((flight, index) => ({ flight, index, value: valueFor(flight) }))
      .sort((left, right) => (left.value - right.value) * direction || left.index - right.index);
  };
  const sortedOutbound = sortFlights(selectableOutboundFlights, outboundSort, false);
  const sortedReturn = sortFlights(returnFlights, returnSort, true);
  const handleRadioKeyDown = (event, onPick) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      onPick(Number(event.currentTarget.dataset.flightIndex));
      return;
    }
    if (!["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(event.key)) return;
    event.preventDefault();
    const group = event.currentTarget.closest('[role="radiogroup"]');
    const cards = Array.from(group?.querySelectorAll('[role="radio"]') || []);
    if (!cards.length) return;
    const increment = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
    const nextPosition = (cards.indexOf(event.currentTarget) + increment + cards.length) % cards.length;
    const nextCard = cards[nextPosition];
    onPick(Number(nextCard.dataset.flightIndex));
    nextCard.focus();
  };
  const renderLegRow = (leg, idx, isSelected, onPick, legFrom, legTo, isReturnLeg, openDetails, setOpenDetails) => {
    const code = String(leg?.flight_number || leg?.code || leg?.flight_id || "6E-864");
    const airline = String(leg?.airline || AIRLINE_META[code.slice(0, 2).toUpperCase()]?.name || "Unknown")
      .replace(/_/g, " ");
    const pricing = getTripPricing({
      origin: isReturnLeg ? toCode : fromCode,
      destination: isReturnLeg ? fromCode : toCode,
      departureDate: isReturnLeg ? returnDate : departDate,
      cabin,
      fareType,
      airlineFilter,
      adults: 1,
      tripType: "one_way",
      outboundFlight: leg,
    });
    const flightKey = String(leg?.flight_id || leg?.flight_number || code);
    const sourceAirport = INDIAN_AIRPORTS.find((airport) => airport.iata === legFrom);
    const destinationAirport = INDIAN_AIRPORTS.find((airport) => airport.iata === legTo);

    return (
      <FlightLegCard
        key={`${legFrom}-${legTo}-${code}-${idx}`}
        flight={leg}
        airline={airline}
        flightNumber={code}
        sourceCode={legFrom}
        destinationCode={legTo}
        sourceName={cityNameFor(legFrom)}
        destinationName={cityNameFor(legTo)}
        sourceAirportName={sourceAirport?.name}
        destinationAirportName={destinationAirport?.name}
        farePerAdult={pricing.outboundPerAdult}
        fareBreakdown={pricing.breakdown}
        fareTotal={pricing.grandTotal}
        cabin={cabin}
        selected={isSelected}
        expanded={openDetails === flightKey}
        onSelect={() => onPick(idx)}
        onToggleDetails={() => setOpenDetails((open) => open === flightKey ? null : flightKey)}
        cardRef={(node) => {
          if (node) node.dataset.flightIndex = String(idx);
        }}
        onKeyDown={(event) => handleRadioKeyDown(
          event,
          onPick,
        )}
      />
    );
  };

  return (
    <div className="sf-round-trip-board">
      <div className="sf-leg-grid">
        <div className="sf-leg-list">
          <div className="sf-leg-heading">
            <div className="sf-leg-heading-route">
              <strong>{fromName || fromCode} → {toName || toCode}</strong>
              <span className="sf-leg-heading-date">{formatWeekdayDate(departDate)}</span>
            </div>
          </div>
          <LegSortControls
            sortBy={outboundSort.key}
            direction={outboundSort.direction}
            onSortChange={(key) => setOutboundSort((sort) => ({
              key,
              direction: key === sort.key ? (sort.direction === "asc" ? "desc" : "asc") : "asc",
            }))}
          />
          <div role="radiogroup" aria-label="Departure flights">
            {sortedOutbound.map(({ flight, index }) =>
              renderLegRow(
                flight, index, index === selectedOutIdx, onSelectOutbound,
                fromCode, toCode, false, openOutboundDetails, setOpenOutboundDetails,
              )
            )}
          </div>
        </div>

        <div className="sf-leg-list">
          <div className="sf-leg-heading">
            <div className="sf-leg-heading-route">
              <strong>{toName || toCode} → {fromName || fromCode}</strong>
              <span className="sf-leg-heading-date">{formatWeekdayDate(returnDate)}</span>
            </div>
            <p className="sf-return-model-note">Return options are modelled estimates.</p>
          </div>
          <LegSortControls
            sortBy={returnSort.key}
            direction={returnSort.direction}
            onSortChange={(key) => setReturnSort((sort) => ({
              key,
              direction: key === sort.key ? (sort.direction === "asc" ? "desc" : "asc") : "asc",
            }))}
          />
          <div role="radiogroup" aria-label="Return flights">
            {sortedReturn.map(({ flight, index }) =>
              renderLegRow(
                flight, index, index === selectedRetIdx, onSelectReturn,
                toCode, fromCode, true, openReturnDetails, setOpenReturnDetails,
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SmartFareInnerApp() {
  const [origin, setOrigin] = React.useState("BLR");
  const [destination, setDestination] = React.useState("DEL");
  const [autoOpenTo, setAutoOpenTo] = React.useState(false);
  const [meta, setMeta] = useState(FALLBACK_META);
  const [metaNotice, setMetaNotice] = useState("");
  const [activeTab, setActiveTabState] = useState("search");
  const setActiveTab = useCallback((tabOrUpdater) => {
    const nextTab = typeof tabOrUpdater === "function"
      ? tabOrUpdater(activeTab)
      : tabOrUpdater;
    setActiveTabState(nextTab);
    if (activeTab !== nextTab) {
      window.history.pushState(
        { smartFare: true },
        "",
        buildTabUrl(window.location.href, nextTab),
      );
    }
  }, [activeTab]);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  const [tabFocusIndex, setTabFocusIndex] = useState(0);
  const headerInnerRef = useRef(null);
  const navTabRefs = useRef([]);
  const [fareMode, setFareMode] = useState("regular");
  const [isSwapRotated, setIsSwapRotated] = useState(false);
  const [faqOpenQuestion, setFaqOpenQuestion] = useState("fare-estimates");
  const [faqResetKey, setFaqResetKey] = useState(0);

  useEffect(() => {
    const updateScrollState = () => setIsHeaderScrolled(window.scrollY > 120);
    updateScrollState();
    window.addEventListener("scroll", updateScrollState, { passive: true });
    return () => window.removeEventListener("scroll", updateScrollState);
  }, []);

  const [token, setToken] = useState(() => localStorage.getItem("smartfare_token") || "");
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("smartfare_user") || "null");
    } catch {
      return null;
    }
  });

  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [authMsg, setAuthMsg] = useState("");
  const [authError, setAuthError] = useState("");

  const [tripType, setTripType] = useState("one_way");
  const [departureDate, setDepartureDate] = useState(() => addDaysIso(7));
  const [returnDate, setReturnDate] = useState(() => addDaysIso(12));
  const [searchForm, setSearchForm] = useState({
    source_city: "Bangalore",
    destination_city: "Delhi",
    departure_time: "Morning",
    arrival_time: "Evening",
    travel_class: "Economy",
    airline_filter: "ALL",
    max_stops: "",
  });

  const [flights, setFlights] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearchEditing, setIsSearchEditing] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterActionsRef = useRef(null);
  const [travellerPopoverOpen, setTravellerPopoverOpen] = useState(false);
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);
  const travellerPopoverRef = useRef(null);
  const departureInputRef = useRef(null);
  const returnInputRef = useRef(null);
  const supportsNativeDatePicker =
    typeof HTMLInputElement !== "undefined" &&
    typeof HTMLInputElement.prototype.showPicker === "function";
  const [sidebarFilters, setSidebarFilters] = useState(DEFAULT_SIDEBAR_FILTERS);
  const sidebarFiltersRef = useRef(DEFAULT_SIDEBAR_FILTERS);
  const previousLegacyVisibility = useRef(true);
  const previousVisibleFlights = useRef([]);
  const searchRequestId = useRef(0);
  const [selectedOutIdx, setSelectedOutIdx] = useState(() =>
    getCheapestComboIndices({
      flights: DEFAULT_ROUND_TRIP_FLIGHTS,
      origin: "BLR",
      destination: "DEL",
      departureDate: addDaysIso(7),
      returnDate: addDaysIso(12),
    }).outbound,
  );
  const [selectedRetIdx, setSelectedRetIdx] = useState(() =>
    getCheapestComboIndices({
      flights: DEFAULT_ROUND_TRIP_FLIGHTS,
      origin: "BLR",
      destination: "DEL",
      departureDate: addDaysIso(7),
      returnDate: addDaysIso(12),
    }).returnFlight,
  );
  const [trajectory, setTrajectory] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchErrorStatus, setSearchErrorStatus] = useState("");
  const [oneWaySort, setOneWaySort] = useState({ key: "price", direction: "asc" });
  const [openOneWayDetails, setOpenOneWayDetails] = useState(null);
  const resultsRef = useRef(null);
  const initialLocationHandledRef = useRef(false);
  const previousSearchingRef = useRef(false);
  const skipLockedSelectionCheckRef = useRef(false);
  const lockReleaseHandledRef = useRef(false);

  useEffect(() => {
    const headerInner = headerInnerRef.current;
    if (!headerInner) return undefined;
    const updateHeaderHeight = () => {
      document.documentElement.style.setProperty(
        "--header-h",
        `${Math.round(headerInner.getBoundingClientRect().height)}px`,
      );
    };
    let settleTimer = window.setTimeout(updateHeaderHeight, 220);
    const handleResize = () => {
      updateHeaderHeight();
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(updateHeaderHeight, 220);
    };
    updateHeaderHeight();
    window.addEventListener("resize", handleResize);
    if (typeof ResizeObserver === "undefined") {
      return () => {
        window.clearTimeout(settleTimer);
        window.removeEventListener("resize", handleResize);
      };
    }
    const observer = new ResizeObserver(updateHeaderHeight);
    observer.observe(headerInner);
    return () => {
      window.clearTimeout(settleTimer);
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, [isHeaderScrolled, activeTab, hasSearched]);

  const [selectedFlight, setSelectedFlight] = useState(null);
  const [fareType] = useState("Regular");
  const [adults, setAdults] = useState(1);
  const [childrenPax, setChildrenPax] = useState(0);
  const [infantsPax, setInfantsPax] = useState(0);
  const [fareLockRecord, setFareLockRecord] = useState(() => {
    try {
      const raw = localStorage.getItem("smartfare_locked_fare_v1");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const snapshotValues = ["perAdult", "total", "base", "taxes", "fuelSurcharge", "convenienceFee"];
      const validSnapshot =
        parsed?.snapshot &&
        snapshotValues.every((key) => Number.isFinite(parsed.snapshot[key])) &&
        Array.isArray(parsed.snapshot.breakdown) &&
        parsed.snapshot.breakdown.every((row) => row && typeof row.label === "string" && Number.isFinite(row.amount));
      if (
        !parsed ||
        !Number.isFinite(parsed.expiresAt) ||
        Date.now() >= parsed.expiresAt ||
        typeof parsed.signature !== "string" ||
        !validSnapshot
      ) {
        localStorage.removeItem("smartfare_locked_fare_v1");
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });
  const [fareNotice, setFareNotice] = useState("");
  const priceLocked = Boolean(fareLockRecord && Date.now() < fareLockRecord.expiresAt);
  const [fareAlertsOpen, setFareAlertsOpen] = useState(false);
  const closeFareHistory = useCallback(() => setActiveTab("search"), [setActiveTab]);
  const [passengerForm, setPassengerForm] = useState({ passenger_name: "", passenger_email: "" });
  const [bookingStatus, setBookingStatus] = useState("");
  const [bookings, setBookings] = useState([]);
  const [bookingsError, setBookingsError] = useState("");

  const [smsAlert, setSmsAlert] = useState(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (!selectedFlight) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setSelectedFlight(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedFlight]);

  useEffect(() => {
    if (!travellerPopoverOpen) return undefined;
    const handleOutsidePointerDown = (event) => {
      if (travellerPopoverRef.current && !travellerPopoverRef.current.contains(event.target)) {
        setTravellerPopoverOpen(false);
      }
    };
    const handlePopoverKeyDown = (event) => {
      if (event.key === "Escape") setTravellerPopoverOpen(false);
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown);
    document.addEventListener("keydown", handlePopoverKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
      document.removeEventListener("keydown", handlePopoverKeyDown);
    };
  }, [travellerPopoverOpen]);

  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const computedDaysLeft = getDaysUntilDeparture(departureDate);
  const updateSidebarFilters = useCallback((filters, actions) => {
    const previousFilters = sidebarFiltersRef.current;
    const changed = JSON.stringify(previousFilters) !== JSON.stringify(filters);
    sidebarFiltersRef.current = filters;
    if (changed) {
      setSidebarFilters(filters);
      const hidingLegacy =
        previousFilters.includeLegacyCarriers !== false &&
        filters.includeLegacyCarriers === false;
      if (!hidingLegacy) {
        setSelectedOutIdx(0);
        setSelectedRetIdx(0);
      }
    }
    filterActionsRef.current = actions;
  }, []);
  const [dgcaScenario, setDgcaScenario] = useState("delay");
  const [delayHours, setDelayHours] = useState(4);
  const [dgcaInfo, setDgcaInfo] = useState(null);
  const [dgcaError, setDgcaError] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiRequest("/api/meta")
      .then((d) => {
        if (!cancelled && d && d.options) {
          setMeta(d);
          setMetaNotice("");
        }
      })
      .catch((err) => {
        if (!cancelled) setMetaNotice(err.message || "Search options could not be refreshed; defaults are in use.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiRequest("/api/dgca/guidance?scenario=" + encodeURIComponent(dgcaScenario) + "&delay_hours=" + delayHours)
      .then((data) => {
        if (!cancelled) {
          setDgcaInfo(data);
          setDgcaError("");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDgcaInfo(null);
          setDgcaError(err.message || "DGCA guidance could not be loaded.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dgcaScenario, delayHours]);

  useEffect(() => {
    if (token) {
      fetchBookings(token);
      if (user) {
        setPassengerForm((p) => ({
          passenger_name: p.passenger_name || user.name || "",
          passenger_email: p.passenger_email || user.email || "",
        }));
      }
    } else {
      setBookings([]);
      setBookingsError("");
    }
  }, [token]);

  async function fetchBookings(t) {
    setBookings([]);
    setBookingsError("");
    try {
      const d = await apiRequest("/api/bookings", { token: t });
      setBookings(d.bookings || []);
    } catch (err) {
      setBookings([]);
      setBookingsError(err.message || "Bookings could not be loaded.");
    }
  }

  const scrollToSearchResults = useCallback(() => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const results = resultsRef.current;
        if (!results) return;
        const headerHeight =
          Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) || 0;
        const modifyBarHeight = document.querySelector(".sf-modify-bar")?.getBoundingClientRect().height || 0;
        const targetTop =
          window.scrollY + results.getBoundingClientRect().top - headerHeight - modifyBarHeight - 16;
        window.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
      });
    });
  }, []);

  const runSearch = useCallback(async (customForm, options = {}) => {
    const f = customForm || searchForm;
    const requestOrigin = f.source_city || cityNameFor(origin);
    const requestDestination = f.destination_city || cityNameFor(destination);
    const requestDepartureDate = options.departureDate || departureDate;
    const requestReturnDate = options.returnDate || returnDate;
    const requestTripType = options.tripType || tripType;
    const requestFareMode = options.fareMode || fareMode;
    const requestDaysLeft = getDaysUntilDeparture(requestDepartureDate);
    const requestId = ++searchRequestId.current;
    setSearchError("");
    setSearchErrorStatus("");
    setOpenOneWayDetails(null);
    setHasSearched(true);
    scrollToSearchResults();
    if (!requestOrigin.trim() || !requestDestination.trim()) {
      setSearchError("Choose both origin and destination airports.");
      setIsSearchEditing(true);
      setFlights([]);
      setTrajectory([]);
      setSearching(false);
      return;
    }
    if (normalizeAirportCode(requestOrigin) === normalizeAirportCode(requestDestination)) {
      setSearchError("Origin and destination airport cannot be the same.");
      setIsSearchEditing(true);
      setHasSearched(true);
      setFlights([]);
      setTrajectory([]);
      setSearching(false);
      return;
    }
    if (requestDepartureDate < localTodayIso() || requestDaysLeft > 60) {
      setSearchError("Choose a departure date within the next 60 days.");
      setIsSearchEditing(true);
      setHasSearched(true);
      setFlights([]);
      setTrajectory([]);
      setSearching(false);
      return;
    }

    if (options.historyMode !== "none") {
      window.history.pushState(
        { smartFare: true },
        "",
        buildSearchUrl(window.location, {
          origin: normalizeAirportCode(requestOrigin),
          destination: normalizeAirportCode(requestDestination),
          departureDate: requestDepartureDate,
          returnDate: requestReturnDate,
          tripType: requestTripType,
          adults,
          children: childrenPax,
          infants: infantsPax,
          fareMode: requestFareMode,
          form: f,
        }),
      );
    }

    setIsSearchEditing(false);
    setSearching(true);
    setFlights([]);
    setTrajectory([]);
    try {
      const d = await apiRequest("/api/flights/search", {
        method: "POST",
        body: {
          ...f,
          source_city: requestOrigin,
          destination_city: requestDestination,
          days_left: requestDaysLeft,
          max_stops: f.max_stops === "" ? null : Number(f.max_stops),
        },
      });
      if (requestId !== searchRequestId.current) return;
      const resultFlights = Array.isArray(d.flights) ? d.flights : [];
      setFlights(resultFlights);
      const cheapestCombo = getCheapestComboIndices({
        flights: resultFlights,
        origin: requestOrigin,
        destination: requestDestination,
        departureDate: requestDepartureDate,
        returnDate: requestReturnDate,
        cabin: f.travel_class || "Economy",
        fareType,
        airlineFilter: f.airline_filter || "ALL",
      });
      setSelectedOutIdx(cheapestCombo.outbound);
      setSelectedRetIdx(cheapestCombo.returnFlight);
      setTrajectory(d.fare_trajectory || []);
    } catch (err) {
      if (requestId === searchRequestId.current) {
        setSearchError(err.message || "Flight search failed. Please try again.");
        setSearchErrorStatus(err.status ? `Status ${err.status}` : "");
      }
    } finally {
      if (requestId === searchRequestId.current) {
        setSearching(false);
        scrollToSearchResults();
      }
    }
  }, [
    adults,
    childrenPax,
    destination,
    departureDate,
    fareType,
    fareMode,
    infantsPax,
    origin,
    returnDate,
    searchForm,
    scrollToSearchResults,
    tripType,
  ]);
  const runSearchRef = useRef(runSearch);
  useEffect(() => {
    runSearchRef.current = runSearch;
  }, [runSearch]);

  function selectDatePair(dep, ret) {
    setDepartureDate(dep);
    setReturnDate(ret);
    if (hasSearched) runSearch(searchForm, { departureDate: dep, returnDate: ret });
  }

  function selectCabin(cabin) {
    const updated = { ...searchForm, travel_class: cabin };
    setSearchForm(updated);
    setTravellerPopoverOpen(false);
    if (hasSearched) runSearch(updated);
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setFareNotice("Link copied");
    } catch {
      setFareNotice("Could not copy link. Copy the URL from the address bar.");
    }
  }

  function applyFareMode(mode) {
    setFareMode(mode.id);
    const updated = {
      ...searchForm,
      max_stops: mode.stops,
      travel_class: mode.travelClass,
    };
    setSearchForm(updated);
    if (mode.daysAhead) {
      const nextDeparture = addDaysIso(mode.daysAhead);
      const nextReturn = returnDate < nextDeparture
        ? addDaysIso(mode.daysAhead + 5)
        : returnDate;
      setDepartureDate(nextDeparture);
      if (nextReturn !== returnDate) setReturnDate(nextReturn);
      runSearch(updated, {
        departureDate: nextDeparture,
        returnDate: nextReturn,
        fareMode: mode.id,
      });
      return;
    }
    runSearch(updated, { fareMode: mode.id });
  }

  useEffect(() => {
    const applyLocation = (search) => {
      const parsed = parseSearchUrl(search, {
        airports: INDIAN_AIRPORTS,
        airlines: meta.options?.airlines || FALLBACK_META.options.airlines,
        departureTimes: meta.options?.departure_times || FALLBACK_META.options.departure_times,
        today: localTodayIso(),
      });

      if (parsed.kind === "invalid") {
        window.history.replaceState(
          { smartFare: true },
          "",
          `${window.location.pathname}${window.location.hash}`,
        );
        setActiveTabState("search");
        setHasSearched(false);
        setIsSearchEditing(true);
        setSearching(false);
        setFlights([]);
        setTrajectory([]);
        setSearchError("");
        setSearchErrorStatus("");
        setFareNotice(
          parsed.reason === "past-date"
            ? "That date has passed, please pick a new one"
            : "",
        );
        return;
      }

      if (parsed.kind === "home") {
        setActiveTabState(parsed.tab);
        setHasSearched(false);
        setIsSearchEditing(true);
        setSearching(false);
        setFlights([]);
        setTrajectory([]);
        setSearchError("");
        setSearchErrorStatus("");
        setFareNotice("");
        return;
      }

      setOrigin(parsed.origin);
      setDestination(parsed.destination);
      setTripType(parsed.tripType);
      setDepartureDate(parsed.departureDate);
      setReturnDate(parsed.returnDate || addDaysIso(5));
      setAdults(parsed.adults);
      setChildrenPax(parsed.children);
      setInfantsPax(parsed.infants);
      setFareMode(parsed.fareMode);
      setSearchForm(parsed.form);
      setSidebarFilters(DEFAULT_SIDEBAR_FILTERS);
      sidebarFiltersRef.current = DEFAULT_SIDEBAR_FILTERS;
      setFiltersOpen(false);
      setHasSearched(true);
      setIsSearchEditing(false);
      setFareNotice("");
      setActiveTabState(parsed.tab);
      runSearchRef.current(parsed.form, {
        departureDate: parsed.departureDate,
        returnDate: parsed.returnDate,
        tripType: parsed.tripType,
        fareMode: parsed.fareMode,
        historyMode: "none",
      });
    };

    const handlePopState = () => applyLocation(window.location.search);
    if (!initialLocationHandledRef.current) {
      initialLocationHandledRef.current = true;
      applyLocation(window.location.search);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [meta.options]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError("");
    setAuthMsg("");
    try {
      const ep = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body = authMode === "login" ? { email: authForm.email, password: authForm.password } : authForm;
      const d = await apiRequest(ep, { method: "POST", body });
      setToken(d.access_token);
      setUser(d.user);
      localStorage.setItem("smartfare_token", d.access_token);
      localStorage.setItem("smartfare_user", JSON.stringify(d.user));
      setAuthMsg("Signed in as " + d.user.name);
      setActiveTab("search");
    } catch (err) {
      setAuthError(err.message);
    }
  }

  function handleLogout() {
    setToken("");
    setUser(null);
    localStorage.removeItem("smartfare_token");
    localStorage.removeItem("smartfare_user");
    setBookings([]);
  }

  async function handleConfirmBooking(e) {
    e.preventDefault();
    setBookingStatus("");
    if (fareValidationError) {
      setFareNotice(fareValidationError);
      return;
    }
    if (!token) {
      setSelectedFlight(null);
      setActiveTab("auth");
      setAuthError("Please sign in first.");
      return;
    }
    if (!selectedFlight) return;
    try {
      const created = await apiRequest("/api/bookings", {
        method: "POST",
        token,
        body: {
          airline: selectedFlight.airline,
          flight_code: selectedFlight.flight_id,
          source_city: selectedFlight.source_city,
          destination_city: selectedFlight.destination_city,
          departure_time: selectedFlight.departure_time,
          arrival_time: selectedFlight.arrival_time,
          travel_class: selectedFlight.travel_class,
          stops_num: selectedFlight.stops_num,
          duration_hrs: selectedFlight.duration_hrs,
          days_left: computedDaysLeft,
          passenger_name: passengerForm.passenger_name,
          passenger_email: passengerForm.passenger_email,
        },
      });
      setBookingStatus("Booking Confirmed! PNR: " + created.pnr);
      const pdfUrl = (import.meta.env.VITE_API_BASE && /^https?:\/\//.test(import.meta.env.VITE_API_BASE) ? import.meta.env.VITE_API_BASE.replace(/\/$/, "") : "https://smartfare-vn3w.onrender.com") + "/api/bookings/" + encodeURIComponent(created.pnr) + "/procedures-pdf";
      setSmsAlert({
        pnr: created.pnr,
        travelDate: departureDate,
        reachBy: "Reach airport 2.5 hrs before departure (" + (selectedFlight.departure_time || "scheduled slot") + ")",
        smsText: "SmartFare SMS: Booking " + created.pnr + " confirmed for " + departureDate + " (" + cityNameFor(selectedFlight.source_city) + " → " + cityNameFor(selectedFlight.destination_city) + "). Reach airport 2.5 hrs early. Airport Procedures PDF: " + pdfUrl,
        pdfUrl,
      });
      setSelectedFlight(null);
      await fetchBookings(token);
      setActiveTab("bookings");
    } catch (err) {
      setBookingStatus("Error: " + err.message);
    }
  }

  async function handleCancelBooking(pnr) {
    setBookingsError("");
    try {
      await apiRequest("/api/bookings/" + encodeURIComponent(pnr) + "/cancel", { method: "PATCH", token });
      await fetchBookings(token);
    } catch (err) {
      setBookingsError(err.message || "Booking could not be cancelled.");
    }
  }

  async function handleDownloadBookingPdf(pnr) {
    setBookingsError("");
    try {
      await downloadBookingPdf(pnr, token);
    } catch (err) {
      setBookingsError(err.message || "Ticket PDF could not be downloaded.");
    }
  }

  const opts = meta.options || FALLBACK_META.options;
  const activeOrigin = typeof origin === "string" && origin.trim() ? origin.trim() : "BLR";
  const activeDestination = typeof destination === "string" && destination.trim() ? destination.trim() : "DEL";
  const activeCabin = searchForm?.travel_class || "Economy";
  const passengers = Math.max(1, Number(adults || 0) + Number(childrenPax || 0) + Number(infantsPax || 0));
  const searchValidationMessage = (() => {
    if (!origin || !destination) return "Choose both origin and destination airports.";
    if (normalizeAirportCode(origin) === normalizeAirportCode(destination)) {
      return "Origin and destination airport cannot be the same.";
    }
    if (!departureDate || departureDate < localTodayIso() || getDaysUntilDeparture(departureDate) > 60) {
      return "Choose a departure date within the next 60 days.";
    }
    return "";
  })();
  const isSearchFormVisible = !hasSearched || isSearchEditing || searching;

  const fareValidationError = (() => {
    const oNorm = activeOrigin.trim().toUpperCase();
    const dNorm = activeDestination.trim().toUpperCase();
    if (oNorm && dNorm && oNorm === dNorm) {
      return "Origin and destination airport cannot be the same.";
    }
    if ((Number(infantsPax) || 0) > 0 && (Number(adults) || 0) < 1) {
      return "At least 1 adult is required when traveling with an infant.";
    }
    if (Number(adults) + Number(childrenPax) + Number(infantsPax) > 9) {
      return "Maximum 9 passengers allowed per booking.";
    }
    const todayIso = localTodayIso();
    if (departureDate && departureDate < todayIso) {
      return "Past departure dates are not allowed.";
    }
    return "";
  })();

  const enrichedFlights = (Array.isArray(flights) ? flights : []).map((f) => {
    const legPricing = getTripPricing({
      origin: f.source_city || activeOrigin,
      destination: f.destination_city || activeDestination,
      departureDate,
      cabin: f.class || activeCabin,
      fareType,
      adults: Math.max(0, Number(adults) || 0),
      children: Math.max(0, Number(childrenPax) || 0),
      infants: Math.max(0, Number(infantsPax) || 0),
      tripType: "one_way",
      outboundFlight: f,
    });
    return {
      ...f,
      predicted_fare_inr: legPricing.grandTotal,
      per_adult_inr: legPricing.outboundPerAdult,
      fare_breakdown: legPricing.breakdown,
    };
  });

  const selectedAirlineFilter = searchForm?.airline_filter || "ALL";
  const filteredFlights = enrichedFlights.filter((flight) => {
    const sourceCode = flightEndpointCode(flight, "source") || normalizeAirportCode(flight.source_city || activeOrigin);
    const destinationCode = flightEndpointCode(flight, "destination") || normalizeAirportCode(flight.destination_city || activeDestination);
    const routeMatches = sourceCode === activeOrigin && destinationCode === activeDestination;
    const stops = Number(flight.stops_num ?? flight.stops);
    const selectedStops = [
      ...(sidebarFilters.nonStop ? [0] : []),
      ...(sidebarFilters.oneStop ? [1] : []),
    ];
    const departureHour = flightTimeInHours(flight.departure_time);
    const arrivalHour = flightTimeInHours(flight.arrival_time);
    const duration = flightDurationInHours(flight);
    const airline = String(flight.airline || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const selectedAirlines = sidebarFilters.airlines.map((name) =>
      String(name).toLowerCase().replace(/[^a-z0-9]/g, ""),
    );
    const outboundAirportFilters = sidebarFilters.airports.filter((item) => item.startsWith("onward:"));
    const returnAirportFilters = sidebarFilters.airports.filter((item) => item.startsWith("return:"));
    const matchesAirportFilters = (airportFilters, source, destination) => {
      if (airportFilters.length === 0) return true;
      return airportFilters.some((filter) => {
        const [, mode, code] = filter.split(":");
        return mode === "Departure" ? source === code : destination === code;
      });
    };
    const layoverHours = Number(flight.layover_duration_hrs ?? flight.layover_hrs);
    const layoverName = String(flight.layover_airport || flight.layover_city || "").toLowerCase();

    return (
      routeMatches &&
      (sidebarFilters.includeLegacyCarriers !== false || !isLegacyCarrier(flight)) &&
      (!sidebarFilters.hideNearby || (sourceCode === activeOrigin && destinationCode === activeDestination)) &&
      (selectedStops.length === 0 || selectedStops.includes(stops)) &&
      Number(flight.per_adult_inr) <= sidebarFilters.maxPrice &&
      (selectedAirlines.length === 0 || selectedAirlines.includes(airline)) &&
      (duration === null || duration <= sidebarFilters.maxDurationHrs) &&
      (departureHour === null || departureHour <= sidebarFilters.departureWindow) &&
      (arrivalHour === null || arrivalHour <= sidebarFilters.arrivalWindow) &&
      (!Number.isFinite(layoverHours) || layoverHours <= sidebarFilters.maxLayoverHrs) &&
      (sidebarFilters.layovers.length === 0 ||
        sidebarFilters.layovers.some((city) => layoverName.includes(city.toLowerCase()))) &&
      matchesAirportFilters(outboundAirportFilters, sourceCode, destinationCode) &&
      matchesAirportFilters(returnAirportFilters, destinationCode, sourceCode)
    );
  });
  const sortedFlights = [...filteredFlights].sort(
    (a, b) => Number(a.per_adult_inr) - Number(b.per_adult_inr),
  );
  const comboFlights = hasSearched
    ? filteredFlights
    : enrichedFlights.length > 0
      ? enrichedFlights
      : DEFAULT_ROUND_TRIP_FLIGHTS;
  const comboReturnFlights = getReturnFlights(comboFlights);
  useEffect(() => {
    if (previousLegacyVisibility.current && sidebarFilters.includeLegacyCarriers === false) {
      const previouslySelected = previousVisibleFlights.current[selectedOutIdx];
      const selectedOutboundIndex = previouslySelected
        ? filteredFlights.findIndex((flight) => flight.flight_id === previouslySelected.flight_id)
        : -1;
      const previouslySelectedReturn = getReturnFlights(previousVisibleFlights.current)[selectedRetIdx];
      const selectedReturnIndex = previouslySelectedReturn
        ? comboReturnFlights.findIndex(
            (flight) => flight.flight_number === previouslySelectedReturn.flight_number,
          )
        : -1;
      if (selectedOutboundIndex < 0 || selectedReturnIndex < 0) {
        const cheapestCombo = getCheapestComboIndices({
          flights: filteredFlights,
          origin: activeOrigin,
          destination: activeDestination,
          departureDate,
          returnDate,
          cabin: activeCabin,
          fareType,
          airlineFilter: selectedAirlineFilter,
        });
        setSelectedOutIdx(cheapestCombo.outbound);
        setSelectedRetIdx(cheapestCombo.returnFlight);
      } else {
        setSelectedOutIdx(selectedOutboundIndex);
        setSelectedRetIdx(selectedReturnIndex);
      }
    }
    previousLegacyVisibility.current = sidebarFilters.includeLegacyCarriers !== false;
    previousVisibleFlights.current = comboFlights;
  }, [
    activeCabin,
    activeDestination,
    activeOrigin,
    comboFlights,
    comboReturnFlights,
    departureDate,
    fareType,
    filteredFlights,
    returnDate,
    selectedAirlineFilter,
    selectedOutIdx,
    selectedRetIdx,
    sidebarFilters.includeLegacyCarriers,
  ]);
  const availableFareFlights = hasSearched ? filteredFlights : comboFlights;
  const cabinFareValues = Object.fromEntries(
    SUPPORTED_CABINS.map((cabin) => [
      cabin,
      getTripPricing({
        origin: activeOrigin,
        destination: activeDestination,
        departureDate,
        returnDate,
        cabin,
        fareType,
        adults: Math.max(0, Number(adults) || 0),
        children: Math.max(0, Number(childrenPax) || 0),
        infants: Math.max(0, Number(infantsPax) || 0),
        airlineFilter: selectedAirlineFilter,
        tripType: "round_trip",
        outboundFlight: comboFlights[0],
        returnFlight: comboReturnFlights[0],
        availableOutboundFlights: comboFlights,
        availableReturnFlights: comboReturnFlights,
      }).currentCheapestFare,
    ]),
  );
  const datePairs = buildDatePairs({
    origin: activeOrigin,
    destination: activeDestination,
    departureDate,
    returnDate,
    cabin: activeCabin,
    fareType,
    adults: Math.max(0, Number(adults) || 0),
    children: Math.max(0, Number(childrenPax) || 0),
    infants: Math.max(0, Number(infantsPax) || 0),
    airlineFilter: selectedAirlineFilter,
    outboundFlights: comboFlights,
    returnFlights: comboReturnFlights,
  });
  const pricingFlights = comboFlights.length > 0 ? comboFlights : DEFAULT_ROUND_TRIP_FLIGHTS;
  const selectedOutboundFlight = hasSearched && comboFlights.length === 0
    ? null
    : pricingFlights[selectedOutIdx] || pricingFlights[0];
  const selectedReturnFlight = comboReturnFlights[selectedRetIdx] || comboReturnFlights[0];
  const tripPricing = getTripPricing({
    origin: activeOrigin,
    destination: activeDestination,
    departureDate,
    returnDate,
    cabin: activeCabin,
    fareType,
    adults: Math.max(0, Number(adults) || 0),
    children: Math.max(0, Number(childrenPax) || 0),
    infants: Math.max(0, Number(infantsPax) || 0),
    airlineFilter: selectedAirlineFilter,
    tripType: "round_trip",
    outboundFlight: selectedOutboundFlight,
    returnFlight: selectedReturnFlight,
    availableOutboundFlights: comboFlights,
    availableReturnFlights: comboReturnFlights,
  });
  const fareAlertPricing = getTripPricing({
    origin: activeOrigin,
    destination: activeDestination,
    departureDate,
    returnDate,
    cabin: activeCabin,
    fareType,
    adults: Math.max(0, Number(adults) || 0),
    children: Math.max(0, Number(childrenPax) || 0),
    infants: Math.max(0, Number(infantsPax) || 0),
    airlineFilter: selectedAirlineFilter,
    tripType,
    outboundFlight: selectedOutboundFlight,
    returnFlight: tripType === "round_trip" ? selectedReturnFlight : undefined,
    availableOutboundFlights: availableFareFlights,
    availableReturnFlights: comboReturnFlights,
  });
  const oneWayPricing = getTripPricing({
    origin: activeOrigin,
    destination: activeDestination,
    departureDate,
    cabin: activeCabin,
    fareType,
    adults: Math.max(0, Number(adults) || 0),
    children: Math.max(0, Number(childrenPax) || 0),
    infants: Math.max(0, Number(infantsPax) || 0),
    airlineFilter: selectedAirlineFilter,
    tripType: "one_way",
    outboundFlight: selectedOutboundFlight,
    availableOutboundFlights: availableFareFlights,
  });
  const returnLegPricing = tripType === "round_trip"
    ? getTripPricing({
        origin: activeDestination,
        destination: activeOrigin,
        departureDate: returnDate,
        cabin: activeCabin,
        fareType,
        adults: Math.max(0, Number(adults) || 0),
        children: Math.max(0, Number(childrenPax) || 0),
        infants: Math.max(0, Number(infantsPax) || 0),
        airlineFilter: selectedAirlineFilter,
        tripType: "one_way",
        outboundFlight: selectedReturnFlight,
      })
    : null;
  const stickyFarePerAdult = tripType === "round_trip"
    ? tripPricing.roundTripPerAdult
    : oneWayPricing.outboundPerAdult;
  const stickyFareTotal = tripType === "round_trip"
    ? tripPricing.grandTotal
    : oneWayPricing.grandTotal;
  const lockedFarePricing = tripType === "round_trip" ? tripPricing : oneWayPricing;
  const currentFareForHistory = fareAlertPricing.currentCheapestFare;

  const fareHistoryPoints = useMemo(() => {
    if (!shiftIsoDate(departureDate, 0)) return [];

    return FARE_HISTORY_WINDOWS.map(({ offset, label }) => {
      const trendDepartureDate = shiftIsoDate(departureDate, offset);
      if (!trendDepartureDate) return null;

      const trendPricing = getTripPricing({
        origin: activeOrigin,
        destination: activeDestination,
        departureDate: trendDepartureDate,
        returnDate: shiftIsoDate(returnDate || departureDate, offset) || trendDepartureDate,
        cabin: activeCabin,
        fareType,
        adults: Math.max(0, Number(adults) || 0),
        children: Math.max(0, Number(childrenPax) || 0),
        infants: Math.max(0, Number(infantsPax) || 0),
        airlineFilter: selectedAirlineFilter,
        tripType,
        outboundFlight: selectedOutboundFlight,
        returnFlight: tripType === "round_trip" ? selectedReturnFlight : undefined,
        availableOutboundFlights: availableFareFlights,
        availableReturnFlights: comboReturnFlights,
      });
      const fare = offset === 0 ? currentFareForHistory : trendPricing.currentCheapestFare;

      return Number.isFinite(fare) && fare > 0
        ? { label, travelDate: trendDepartureDate, fare }
        : null;
    }).filter(Boolean);
  }, [
    activeCabin,
    activeDestination,
    activeOrigin,
    adults,
    childrenPax,
    currentFareForHistory,
    departureDate,
    fareType,
    infantsPax,
    availableFareFlights,
    returnDate,
    selectedAirlineFilter,
    selectedOutboundFlight,
    selectedReturnFlight,
    comboReturnFlights,
    tripType,
  ]);

  const inputSignature = JSON.stringify({
    o: activeOrigin,
    d: activeDestination,
    dep: departureDate,
    ret: tripType === "round_trip" ? returnDate : "",
    tripType,
    cabin: activeCabin,
    fareType,
    fareMode,
    departureTime: searchForm.departure_time,
    airlineFilter: selectedAirlineFilter,
    maxStops: searchForm.max_stops,
    adults,
    childrenPax,
    infantsPax,
  });

  const releaseFareLock = useCallback((message) => {
    lockReleaseHandledRef.current = true;
    let notice = message;
    try {
      localStorage.removeItem("smartfare_locked_fare_v1");
    } catch {
      notice = "Could not release the saved price lock in this browser.";
    }
    setFareLockRecord(null);
    setFareNotice(notice);
  }, []);

  useEffect(() => {
    const searchJustFinished = previousSearchingRef.current && !searching;
    previousSearchingRef.current = searching;
    if (!fareLockRecord) return;

    if (Date.now() >= fareLockRecord.expiresAt) {
      releaseFareLock("Price lock expired after 15 minutes.");
      return;
    }
    if (hasSearched && fareLockRecord.signature !== inputSignature) {
      releaseFareLock("Search changed, lock released.");
      return;
    }
    if (!searchJustFinished || !hasSearched) return;

    const lockedOutboundIndex = comboFlights.findIndex((flight) => matchesLockedFlight(
      flight,
      fareLockRecord.outboundFlightId,
      fareLockRecord.outboundFlightNumber,
    ));
    const lockedReturnIndex = tripType === "round_trip"
      ? comboReturnFlights.findIndex((flight) => matchesLockedFlight(
          flight,
          fareLockRecord.returnFlightId,
          fareLockRecord.returnFlightNumber,
        ))
      : 0;
    if (lockedOutboundIndex < 0 || lockedReturnIndex < 0) {
      releaseFareLock("Locked flights are no longer available");
      return;
    }

    skipLockedSelectionCheckRef.current = true;
    setSelectedOutIdx(lockedOutboundIndex);
    setSelectedRetIdx(lockedReturnIndex);
    setFareNotice("Your fare lock is still active");
  }, [
    comboFlights,
    comboReturnFlights,
    fareLockRecord,
    hasSearched,
    inputSignature,
    searching,
    tripType,
    releaseFareLock,
  ]);

  useEffect(() => {
    if (lockReleaseHandledRef.current) {
      lockReleaseHandledRef.current = false;
      return;
    }
    if (skipLockedSelectionCheckRef.current) {
      skipLockedSelectionCheckRef.current = false;
      return;
    }
    if (!fareLockRecord || !hasSearched || searching) return;

    const outbound = comboFlights[selectedOutIdx];
    const returnFlight = comboReturnFlights[selectedRetIdx];
    if (
      !matchesLockedFlight(outbound, fareLockRecord.outboundFlightId, fareLockRecord.outboundFlightNumber) ||
      (tripType === "round_trip" &&
        !matchesLockedFlight(returnFlight, fareLockRecord.returnFlightId, fareLockRecord.returnFlightNumber))
    ) {
      releaseFareLock("Selection changed, lock released.");
    }
  }, [
    comboFlights,
    comboReturnFlights,
    fareLockRecord,
    hasSearched,
    searching,
    selectedOutIdx,
    selectedRetIdx,
    tripType,
    releaseFareLock,
  ]);

  const remainingLockSec = fareLockRecord
    ? Math.max(0, Math.floor((fareLockRecord.expiresAt - nowTick) / 1000))
    : 0;
  const formattedLockTimer = `${String(Math.floor(remainingLockSec / 60)).padStart(2, "0")}:${String(remainingLockSec % 60).padStart(2, "0")}`;

  const handleTogglePriceLock = () => {
    if (fareValidationError) {
      setFareNotice(fareValidationError);
      return;
    }
    if (priceLocked) {
      try {
        localStorage.removeItem("smartfare_locked_fare_v1");
      } catch {
        setFareNotice("Could not release the saved price lock in this browser.");
        return;
      }
      setFareLockRecord(null);
      setFareNotice("Price lock released.");
      return;
    }
    const record = {
      signature: inputSignature,
      lockedAt: Date.now(),
      expiresAt: Date.now() + 15 * 60 * 1000,
      outboundFlightId: lockFlightId(selectedOutboundFlight),
      outboundFlightNumber: String(selectedOutboundFlight?.flight_number || ""),
      returnFlightId: tripType === "round_trip" ? lockFlightId(selectedReturnFlight) : "",
      returnFlightNumber: tripType === "round_trip"
        ? String(selectedReturnFlight?.flight_number || "")
        : "",
      snapshot: {
        origin: activeOrigin,
        destination: activeDestination,
        perAdult: tripType === "round_trip" ? lockedFarePricing.roundTripPerAdult : lockedFarePricing.outboundPerAdult,
        total: lockedFarePricing.grandTotal,
        base: lockedFarePricing.base,
        taxes: lockedFarePricing.taxes,
        fuelSurcharge: lockedFarePricing.fuelSurcharge,
        convenienceFee: lockedFarePricing.convenienceFee,
        breakdown: lockedFarePricing.breakdown,
      },
    };
    try {
      localStorage.setItem("smartfare_locked_fare_v1", JSON.stringify(record));
    } catch {
      setFareNotice("Could not save the price lock in this browser.");
      return;
    }
    setFareLockRecord(record);
    setFareNotice("");
  };

  const isRoundTripBooking = Boolean(selectedFlight?.isRoundTrip);
  const bookingTotal = isRoundTripBooking
    ? tripPricing.grandTotal
    : Number(selectedFlight?.predicted_fare_inr || 0);
  const bookingPerAdult = isRoundTripBooking
    ? tripPricing.roundTripPerAdult
    : Number(selectedFlight?.per_adult_inr || 0);
  const bookingBreakdown = isRoundTripBooking
    ? tripPricing.breakdown
    : selectedFlight?.fare_breakdown || selectedFlight?.breakdown || [];
  const pageHeaderContent = {
    dgca: {
      title: "DGCA Passenger Rights Assistant",
      description: "Check scenario-based guidance for delays, cancellations, and denied boarding.",
    },
    bookings: {
      title: "My Trips",
      description: !token ? "Sign in to view bookings" : bookings.length ? `My Trips (${bookings.length})` : "No bookings yet.",
    },
    trends: {
      title: "Fare Trends",
      description: "Deterministic fare-engine estimates for travel-date windows around your selected departure.",
    },
    auth: { title: "Sign In", description: "Flight Fare Intelligence & DGCA Assistant" },
  }[activeTab];
  const activeFilterChips = [
    ...(sidebarFilters.nonStop ? [{ key: "nonStop", label: "Non Stop" }] : []),
    ...(sidebarFilters.oneStop ? [{ key: "oneStop", label: "1 Stop" }] : []),
    ...(sidebarFilters.includeLegacyCarriers === false
      ? [{ key: "includeLegacyCarriers", label: "Legacy carriers hidden" }]
      : []),
    ...(sidebarFilters.hideNearby ? [{ key: "hideNearby", label: "Hide nearby airports" }] : []),
    ...(sidebarFilters.maxPrice < 42000
      ? [{ key: "maxPrice", label: `Up to ${formatINR(sidebarFilters.maxPrice)}` }]
      : []),
    ...sidebarFilters.airlines.map((value) => ({ key: "airlines", value, label: value.replace(/_/g, " ") })),
    ...sidebarFilters.airports.map((value) => ({ key: "airports", value, label: value.split(":").slice(-1)[0] })),
    ...(sidebarFilters.maxDurationHrs < 23.5
      ? [{ key: "maxDurationHrs", label: `Duration ≤ ${sidebarFilters.maxDurationHrs}h` }]
      : []),
    ...(sidebarFilters.maxLayoverHrs < 20
      ? [{ key: "maxLayoverHrs", label: `Layover ≤ ${sidebarFilters.maxLayoverHrs}h` }]
      : []),
    ...sidebarFilters.layovers.map((value) => ({ key: "layovers", value, label: `Via ${value}` })),
    ...(sidebarFilters.departureWindow < 24
      ? [{ key: "departureWindow", label: `Departure ≤ ${sidebarFilters.departureWindow}:00` }]
      : []),
    ...(sidebarFilters.arrivalWindow < 24
      ? [{ key: "arrivalWindow", label: `Arrival ≤ ${sidebarFilters.arrivalWindow}:00` }]
      : []),
  ];
  const isHomeView = activeTab === "search" && !hasSearched;
  const isCompactHeader = isHeaderScrolled || !isHomeView;
  useEffect(() => {
    document.title = activeTab === "search" && hasSearched
      ? `${cityNameFor(activeOrigin)} to ${cityNameFor(activeDestination)} flights - SmartFare`
      : "SmartFare";
  }, [activeDestination, activeOrigin, activeTab, hasSearched]);
  const activeNavIndex = {
    search: 0,
    trends: 1,
    dgca: 3,
    bookings: 4,
  }[activeTab] ?? -1;
  const navTabs = [
    { label: "Flights", tab: "search", icon: Plane, action: () => setActiveTab("search") },
    { label: "Fare Trends", tab: "trends", icon: TrendingUp, action: () => setActiveTab("trends") },
    {
      label: "Price Alerts",
      tab: "alerts",
      icon: BellRing,
      action: () => setFareAlertsOpen(true),
    },
    { label: "DGCA Rights", tab: "dgca", icon: Scale, action: () => setActiveTab("dgca") },
    {
      label: `My Trips (${bookings.length})`,
      tab: "bookings",
      icon: Ticket,
      action: () => setActiveTab("bookings"),
    },
  ];
  const heroTitle = isHomeView
    ? "Fly smarter. Book at the right time."
    : activeTab === "search"
      ? `${cityNameFor(activeOrigin)} to ${cityNameFor(activeDestination)} flights`
      : pageHeaderContent.title;
  const heroDescription = isHomeView
    ? "Compare fares, see the trend, lock the price."
    : activeTab === "search"
      ? "Compare available fares and find the right flight for your journey."
      : pageHeaderContent.description;
  return (
    <div className="min-h-screen flex flex-col">
      <header
        className={`sf-header${isHomeView ? " is-home" : ""}${isCompactHeader ? " is-compact" : ""}`}
      >
        <div ref={headerInnerRef} className="sf-header-inner page-container">
          <button
            type="button"
            onClick={() => {
              setActiveTab("search");
              setIsMobileNavOpen(false);
            }}
            className="sf-brand"
            aria-label="SmartFare home"
          >
            <span className="sf-brand-mark">
              <Plane className="h-5 w-5" />
            </span>
            <span className="sf-brand-copy">
              <span className="sf-brand-wordmark">SmartFare</span>
              <span className="sf-brand-tagline">Flight Fare Intelligence &amp; DGCA Assistant</span>
            </span>
          </button>

          <nav
            id="sf-primary-navigation"
            className={`sf-nav${isMobileNavOpen ? " is-open" : ""}`}
            aria-label="Main navigation"
            role="tablist"
          >
            {navTabs.map((item, index) => {
              const Icon = item.icon;
              const selected = index === activeNavIndex;
              return (
                <button
                  key={item.tab}
                  ref={(element) => {
                    navTabRefs.current[index] = element;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-current={selected ? "page" : undefined}
                  aria-haspopup={item.tab === "alerts" ? "dialog" : undefined}
                  tabIndex={index === tabFocusIndex ? 0 : -1}
                  className={`sf-nav-tab${selected ? " is-active" : ""}`}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                    event.preventDefault();
                    const direction = event.key === "ArrowRight" ? 1 : -1;
                    const nextIndex = (index + direction + navTabs.length) % navTabs.length;
                    setTabFocusIndex(nextIndex);
                    navTabRefs.current[nextIndex]?.focus();
                  }}
                  onClick={() => {
                    setTabFocusIndex(index);
                    item.action();
                    setIsMobileNavOpen(false);
                  }}
                >
                  <span className="sf-nav-tab-icon">
                    <Icon size={20} strokeWidth={2} aria-hidden="true" />
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="sf-header-actions">
            <span className="sf-currency-chip">INR</span>
            {user ? (
              <button
                type="button"
                className="sf-account-button btn-grad"
                onClick={() => {
                  handleLogout();
                  setIsMobileNavOpen(false);
                }}
                aria-label={`Log out ${user.name.split(" ")[0]}`}
                title="Log out"
              >
                <span className="sf-account-avatar" aria-hidden="true">
                  {user.name.trim().charAt(0).toUpperCase()}
                </span>
                <span>{user.name.split(" ")[0]}</span>
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="sf-account-button btn-grad"
                onClick={() => {
                  setActiveTab("auth");
                  setIsMobileNavOpen(false);
                }}
                aria-label="Login or Create Account"
              >
                <span className="sf-account-full-label">Login or Create Account</span>
                <span className="sf-account-short-label">Log in</span>
              </button>
            )}
          </div>

          <button
            type="button"
            className="sf-mobile-menu-toggle"
            aria-label={isMobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isMobileNavOpen}
            aria-controls="sf-primary-navigation"
            onClick={() => setIsMobileNavOpen((open) => !open)}
          >
            {isMobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      <section
        className={`sf-hero${isHomeView ? " sf-hero--home" : activeTab === "search" ? " sf-hero--collapsed" : " sf-hero--page"}`}
      >
        <HeroBackground />
        <div className="page-container sf-hero-layout">
          <div className="sf-hero-copy">
            <h1>{heroTitle}</h1>
            <p>{heroDescription}</p>
            {isHomeView && (
              <ul className="sf-hero-benefits" aria-label="SmartFare features">
                <li><TrendingUp aria-hidden="true" />Fare prediction</li>
                <li><Clock aria-hidden="true" />15-min price lock</li>
                <li><ShieldAlert aria-hidden="true" />DGCA rights guide</li>
              </ul>
            )}
          </div>
        </div>
      </section>

      <div className="page-container sf-tab-card-shell">
        <div className="card sf-tab-card">
          <div className="sf-tab-list" role="tablist" aria-label="SmartFare sections">
            {navTabs.map((item, index) => {
              const Icon = item.icon;
              const selected = index === activeNavIndex;
              return (
                <button
                  key={item.tab}
                  ref={(element) => {
                    navTabRefs.current[index + navTabs.length] = element;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-current={selected ? "page" : undefined}
                  aria-haspopup={item.tab === "alerts" ? "dialog" : undefined}
                  tabIndex={index === tabFocusIndex ? 0 : -1}
                  className={`sf-tab-button${selected ? " is-active" : ""}`}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                    event.preventDefault();
                    const direction = event.key === "ArrowRight" ? 1 : -1;
                    const nextIndex = (index + direction + navTabs.length) % navTabs.length;
                    setTabFocusIndex(nextIndex);
                    navTabRefs.current[nextIndex + navTabs.length]?.focus();
                  }}
                  onClick={() => {
                    setTabFocusIndex(index);
                    item.action();
                  }}
                >
                  <span className="sf-tab-icon">
                    <Icon size={32} strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <span className="sf-tab-label">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {activeTab === "search" && hasSearched && (
        <ModifySearchBar
          origin={activeOrigin}
          destination={activeDestination}
          departureDate={departureDate}
          returnDate={returnDate}
          roundTrip={tripType === "round_trip"}
          travellerCount={passengers}
          cabin={activeCabin}
          cityNameFor={cityNameFor}
          editing={isSearchEditing}
          onEdit={() => setIsSearchEditing((editing) => !editing)}
          onCopyLink={handleCopyLink}
        />
      )}

      <main className={`sf-main page-container flex-1 space-y-8 ${isHomeView ? "sf-home-main" : ""} ${activeTab === "auth" ? "sf-auth-main" : ""}`}>
        {smsAlert && (
          <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200 text-slate-900 text-xs sm:text-sm space-y-2 shadow-xs">
            <div className="flex items-center justify-between gap-2 font-extrabold text-sky-900">
              <span>SMS Dispatch & Airport Procedures PDF Ready (PNR: {smsAlert.pnr})</span>
              <button type="button" onClick={() => setSmsAlert(null)} className="text-xs underline cursor-pointer">Close</button>
            </div>
            <p className="text-slate-700 font-mono text-xs bg-white p-2.5 rounded-xl border border-sky-100">{smsAlert.smsText}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Travel Date: <strong>{smsAlert.travelDate}</strong> • {smsAlert.reachBy}</span>
              <a
                href={smsAlert.pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold"
              >
                Download Airport Procedures PDF
              </a>
            </div>
          </div>
        )}
        {bookingStatus && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-semibold flex justify-between items-center shadow-xs">
            <span>{bookingStatus}</span>
            <button onClick={() => setBookingStatus("")} className="text-xs underline">
              Dismiss
            </button>
          </div>
        )}

        {activeTab === "search" && (
          <>
            {isSearchFormVisible && (
            <form
              id="search-form"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch();
              }}
              className={`sf-search-form card${hasSearched && !searching ? " is-compact" : ""}`}
            >
              <div className="sf-form-heading sf-search-topline">
                <div className="sf-trip-toggle" role="group" aria-label="Trip type">
                  <button
                    type="button"
                    aria-pressed={tripType === "one_way"}
                    onClick={() => setTripType("one_way")}
                    className={tripType === "one_way" ? "is-active" : ""}
                  >
                    One Way
                  </button>
                  <button
                    type="button"
                    aria-pressed={tripType === "round_trip"}
                    onClick={() => {
                      setTripType("round_trip");
                      if (returnDate <= departureDate) setReturnDate(addDaysIso(computedDaysLeft + 4));
                    }}
                    className={tripType === "round_trip" ? "is-active" : ""}
                  >
                    Round Trip
                  </button>
                </div>
                <div className="sf-card-caption">
                  <span className="sf-fare-engine-status">
                    <span className="sf-status-dot" />
                    Live fare estimate
                  </span>
                  <span>Domestic flights across India</span>
                </div>
              </div>
              <div className="sf-search-tiles">
                <div className="sf-search-tile-group">
                  <div className="sf-route-tile-group">
                    <SearchTile label="FROM" className="sf-airport-tile sf-from-tile">
                      <AirportCombobox
                        label="FROM"
                        value={origin}
                        blockedIata={destination}
                        onChange={(code) => {
                          setOrigin(code);
                          setSearchForm((previous) => ({ ...previous, source_city: cityNameFor(code) }));
                        }}
                        onSelectComplete={() => setAutoOpenTo(true)}
                        onFocusNext={() => setAutoOpenTo(true)}
                      />
                    </SearchTile>
                    <button
                      type="button"
                      onClick={() => {
                        setOrigin(destination);
                        setDestination(origin);
                        setSearchForm((previous) => ({
                          ...previous,
                          source_city: previous.destination_city,
                          destination_city: previous.source_city,
                        }));
                        setIsSwapRotated((rotated) => !rotated);
                      }}
                      title="Swap origin and destination"
                      aria-label="Swap origin and destination"
                      className={`sf-swap-button${isSwapRotated ? " is-rotated" : ""}`}
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                    </button>
                    <SearchTile label="TO" className="sf-airport-tile sf-to-tile">
                      <AirportCombobox
                        label="TO"
                        value={destination}
                        blockedIata={origin}
                        autoOpen={autoOpenTo}
                        onChange={(code) => {
                          setDestination(code);
                          setSearchForm((previous) => ({ ...previous, destination_city: cityNameFor(code) }));
                          setAutoOpenTo(false);
                        }}
                        onSelectComplete={() => setAutoOpenTo(false)}
                      />
                    </SearchTile>
                  </div>

                  <SearchTile label="DEPARTURE" className="sf-departure-tile" showChevron>
                    <div className="sf-date-control">
                      <button
                        type="button"
                        className="sf-date-display"
                        aria-label={`Departure date: ${formatTileDate(departureDate)}`}
                        onClick={() => {
                          const input = departureInputRef.current;
                          if (typeof input?.showPicker === "function") input.showPicker();
                          else input?.click();
                        }}
                      >
                        <span className="sf-date-value">
                          <span className="sf-tile-value">{formatTileDateParts(departureDate).date}</span>
                          <span className="sf-date-year">{formatTileDateParts(departureDate).year}</span>
                        </span>
                        <span className="sf-tile-meta">{formatDateWeekday(departureDate)}</span>
                      </button>
                      <input
                        ref={departureInputRef}
                        type="date"
                        min={localTodayIso()}
                        max={addDaysIso(60)}
                        value={departureDate}
                        tabIndex={supportsNativeDatePicker ? -1 : undefined}
                        aria-label="Departure date"
                        onChange={(event) => {
                          const date = event.target.value || localTodayIso();
                          selectDatePair(date, returnDate < date ? date : returnDate);
                        }}
                        className={`sf-date-input ${supportsNativeDatePicker ? "is-hidden-picker" : "is-overlay"}`}
                      />
                    </div>
                  </SearchTile>

                  <SearchTile
                    label="RETURN"
                    className={`sf-return-tile ${tripType !== "round_trip" ? "is-one-way" : ""}`}
                    showChevron
                  >
                    {tripType === "round_trip" ? (
                      <>
                        <button
                          type="button"
                          className="sf-return-clear"
                          aria-label="Switch to one way"
                          onClick={() => setTripType("one_way")}
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <div className="sf-date-control">
                          <button
                            type="button"
                            className="sf-date-display"
                            aria-label={`Return date: ${formatTileDate(returnDate)}`}
                            onClick={() => {
                              const input = returnInputRef.current;
                              if (typeof input?.showPicker === "function") input.showPicker();
                              else input?.click();
                            }}
                          >
                            <span className="sf-date-value">
                              <span className="sf-tile-value">{formatTileDateParts(returnDate).date}</span>
                              <span className="sf-date-year">{formatTileDateParts(returnDate).year}</span>
                            </span>
                            <span className="sf-tile-meta">{formatDateWeekday(returnDate)}</span>
                          </button>
                          <input
                            ref={returnInputRef}
                            type="date"
                            min={departureDate}
                            max={addDaysIso(60)}
                            value={returnDate}
                            tabIndex={supportsNativeDatePicker ? -1 : undefined}
                            aria-label="Return date"
                            onChange={(event) => selectDatePair(departureDate, event.target.value)}
                            className={`sf-date-input ${supportsNativeDatePicker ? "is-hidden-picker" : "is-overlay"}`}
                          />
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="sf-date-display sf-date-placeholder"
                        onClick={() => {
                          setTripType("round_trip");
                          if (returnDate <= departureDate) setReturnDate(addDaysIso(computedDaysLeft + 4));
                        }}
                      >
                        Tap to add return
                      </button>
                    )}
                  </SearchTile>

                  <SearchTile label="TRAVELLERS & CLASS" className="sf-traveller-tile" showChevron>
                  <div className="sf-traveller-selector" ref={travellerPopoverRef}>
                    <button
                      type="button"
                      className="sf-traveller-trigger"
                      aria-expanded={travellerPopoverOpen}
                      aria-haspopup="dialog"
                      onClick={() => setTravellerPopoverOpen((open) => !open)}
                    >
                      <span className="sf-traveller-value">
                        {adults} Adult{adults === 1 ? "" : "s"}
                        {childrenPax > 0 ? `, ${childrenPax} Child${childrenPax === 1 ? "" : "ren"}` : ""}
                        {infantsPax > 0 ? `, ${infantsPax} Infant${infantsPax === 1 ? "" : "s"}` : ""}
                      </span>
                      <span className="sf-tile-meta">{activeCabin}</span>
                    </button>
                    {travellerPopoverOpen && (
                      <div className="sf-traveller-popover" role="dialog" aria-label="Travellers and cabin class">
                        {[
                          {
                            label: "Adults",
                            count: adults,
                            decrease: () => setAdults((count) => Math.max(1, count - 1)),
                            increase: () => setAdults((count) => Math.min(9, count + 1)),
                            canDecrease: adults > Math.max(1, infantsPax),
                            canIncrease: passengers < 9,
                          },
                          {
                            label: "Children",
                            count: childrenPax,
                            decrease: () => setChildrenPax((count) => Math.max(0, count - 1)),
                            increase: () => setChildrenPax((count) => Math.min(9, count + 1)),
                            canDecrease: childrenPax > 0,
                            canIncrease: passengers < 9,
                          },
                          {
                            label: "Infants",
                            count: infantsPax,
                            decrease: () => setInfantsPax((count) => Math.max(0, count - 1)),
                            increase: () => setInfantsPax((count) => Math.min(adults, count + 1)),
                            canDecrease: infantsPax > 0,
                            canIncrease: infantsPax < adults && passengers < 9,
                          },
                        ].map((row) => (
                          <div className="sf-passenger-row" key={row.label}>
                            <span className="sf-passenger-label">{row.label}</span>
                            <div className="sf-passenger-stepper">
                              <button type="button" aria-label={`Decrease ${row.label.toLowerCase()}`} disabled={!row.canDecrease} onClick={row.decrease}>−</button>
                              <span className="sf-passenger-count">{row.count}</span>
                              <button type="button" aria-label={`Increase ${row.label.toLowerCase()}`} disabled={!row.canIncrease} onClick={row.increase}>+</button>
                            </div>
                          </div>
                        ))}
                        <div className="sf-cabin-options" aria-label="Cabin class">
                          {SUPPORTED_CABINS.map((cabin) => (
                            <button
                              key={cabin}
                              type="button"
                              aria-pressed={searchForm.travel_class === cabin}
                              onClick={() => setSearchForm((previous) => ({ ...previous, travel_class: cabin }))}
                            >
                              {cabin}
                            </button>
                          ))}
                        </div>
                        <button type="button" className="sf-traveller-done" onClick={() => setTravellerPopoverOpen(false)}>
                          Done
                        </button>
                      </div>
                    )}
                  </div>
                  </SearchTile>
                </div>
              </div>

              {!hasSearched && (
                <>
                  <div className="sf-search-preferences">
                    <div className="sf-fare-select-row">
                      <span className="sf-fare-select-label">Select a special fare</span>
                      <div className="sf-quick-picks" role="group" aria-label="Fare and flight preferences">
                        {FARE_MODES.filter((mode) => mode.id !== "early").map((mode) => {
                          const title = mode.id === "regular" ? "Regular" : mode.id === "nonstop" ? "Non-stop" : "Business";
                          const description =
                            mode.id === "regular"
                              ? "Standard fares"
                              : mode.id === "nonstop"
                                ? "Direct flights only"
                                : "Priority comfort cabin";
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              aria-pressed={fareMode === mode.id}
                              onClick={() => applyFareMode(mode)}
                              className="sf-quick-pick"
                            >
                              <span>{title}</span>
                              <small>{description}</small>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        className="sf-more-options-toggle"
                        aria-expanded={moreOptionsOpen}
                        aria-controls="more-search-options"
                        onClick={() => setMoreOptionsOpen((open) => !open)}
                      >
                        More options
                        <ChevronDown className={moreOptionsOpen ? "is-open" : ""} aria-hidden="true" />
                      </button>
                    </div>
                    {moreOptionsOpen && (
                      <div className="sf-more-options" id="more-search-options">
                        <label>
                          <span>Departure time</span>
                          <select
                            value={searchForm.departure_time}
                            onChange={(event) => setSearchForm((previous) => ({ ...previous, departure_time: event.target.value }))}
                          >
                            {opts.departure_times.map((time) => (
                              <option key={time} value={time}>{time.replace("_", " ")}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          <span>Airline</span>
                          <select
                            value={searchForm.airline_filter}
                            onChange={(event) => setSearchForm((previous) => ({ ...previous, airline_filter: event.target.value }))}
                          >
                            <option value="ALL">All Airlines</option>
                            {opts.airlines.map((airline) => (
                              <option key={airline} value={airline}>{airline.replace("_", " ")}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          <span>Stops</span>
                          <select
                            value={searchForm.max_stops}
                            onChange={(event) => setSearchForm((previous) => ({ ...previous, max_stops: event.target.value }))}
                          >
                            <option value="">Any Stops</option>
                            <option value="0">Non-stop</option>
                            <option value="1">Up to 1 Stop</option>
                          </select>
                        </label>
                      </div>
                    )}
                  </div>

                  <div className="sf-quick-action-strip">
                    <span className="sf-quick-action-icon"><BellRing aria-hidden="true" /></span>
                    <div className="sf-quick-action-copy">
                      <strong>Fare dropping? Get alerted</strong>
                      <span>Set a target fare for this route and we will watch it.</span>
                    </div>
                    <div className="sf-quick-action-buttons">
                      <button type="button" onClick={() => setFareAlertsOpen(true)}>
                        <BellRing aria-hidden="true" />
                        Set fare alert
                      </button>
                      <button type="button" onClick={() => setActiveTab("trends")}>
                        <History aria-hidden="true" />
                        Fare history
                      </button>
                    </div>
                  </div>
                </>
              )}

              <div className="sf-search-actions">
                {(searchValidationMessage || searchError) && (
                  <p className="sf-search-validation" role="alert">
                    {searchValidationMessage || searchError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={searching || Boolean(searchValidationMessage)}
                  aria-busy={searching}
                  className="sf-primary-action sf-search-submit btn-grad inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plane className="h-5 w-5" aria-hidden="true" />
                  SEARCH FLIGHTS
                </button>
              </div>
            </form>
            )}

            {metaNotice && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900" role="status">
                {metaNotice}
              </p>
            )}

            {hasSearched && (
              <section className="sf-results-top" aria-label="Flight search overview">
                {searching ? (
                  <CabinFareSkeleton />
                ) : (
                  <CabinFareCards
                    fares={cabinFareValues}
                    activeCabin={activeCabin}
                    onSelect={selectCabin}
                  />
                )}
                {tripType === "round_trip" && (
                  searching ? (
                    <DatePairSkeleton />
                  ) : (
                    <DatePairCarousel
                      pairs={datePairs}
                      departureDate={departureDate}
                      returnDate={returnDate}
                      onSelect={selectDatePair}
                    />
                  )
                )}
                {searching ? (
                  <FareInsightSkeleton />
                ) : (
                  <FareInsightStrip
                    points={fareHistoryPoints}
                    currentFare={currentFareForHistory}
                    onViewTrend={() => setActiveTab("trends")}
                    onSetAlert={() => setFareAlertsOpen(true)}
                  />
                )}
                <ResultsPageHeading
                  origin={cityNameFor(activeOrigin)}
                  destination={cityNameFor(activeDestination)}
                  roundTrip={tripType === "round_trip"}
                />
              </section>
            )}

            {!hasSearched && (
              <section className="sf-explore-more" aria-labelledby="sf-explore-title">
                <h2 id="sf-explore-title">
                  Explore more
                  <ChevronDown aria-hidden="true" />
                </h2>
                <div className="sf-explore-strip">
                  <button
                    type="button"
                    onClick={() => document.getElementById("smartfare-highlights")?.scrollIntoView({ behavior: "smooth" })}
                  >
                    <TrendingUp aria-hidden="true" />
                    <span><strong>Fare prediction</strong><small>Buy now or wait?</small></span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFaqOpenQuestion("fare-lock");
                      setFaqResetKey((key) => key + 1);
                      document.getElementById("faqs")?.scrollIntoView({ behavior: "smooth" });
                    }}
                  >
                    <Clock aria-hidden="true" />
                    <span><strong>Lock price</strong><small>Hold a fare for 15 minutes</small></span>
                  </button>
                  <button type="button" onClick={() => setActiveTab("dgca")}>
                    <Scale aria-hidden="true" />
                    <span><strong>DGCA rights</strong><small>Delay, cancellation, refunds</small></span>
                  </button>
                  <button
                    type="button"
                    onClick={() => document.getElementById("popular-routes")?.scrollIntoView({ behavior: "smooth" })}
                  >
                    <Plane aria-hidden="true" />
                    <span><strong>Popular routes</strong><small>Tap to load fares</small></span>
                  </button>
                </div>
              </section>
            )}

            {/* Fare Trajectory Chart */}
            {trajectory.length > 0 && (
              <div className="sf-chart-card bg-white p-6 rounded-3xl shadow-xs border border-slate-200">
                <div className="flex items-center gap-2 mb-3">
                  <TrendingUp className="w-5 h-5 text-sky-600" />
                  <h3 className="text-base font-extrabold">
                    Fare Trajectory ({cityNameFor(searchForm.source_city)} → {cityNameFor(searchForm.destination_city)})
                  </h3>
                </div>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trajectory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="days_left" tickFormatter={(d) => d + "d"} stroke="#64748b" fontSize={12} />
                      <YAxis tickFormatter={formatINR} stroke="#64748b" fontSize={12} width={76} />
                      <Tooltip formatter={(val) => [formatINR(val), "Predicted Fare"]} />
                      <Area type="monotone" dataKey="predicted_fare_inr" stroke="#0284c7" strokeWidth={2.5} fill="#bae6fd" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Flight Search Results */}
            {hasSearched && (
              <div
                id="flight-results"
                ref={resultsRef}
                className={`sf-results-layout ${filtersOpen ? "filters-open" : ""}`}
              >
                <button
                  type="button"
                  className="sf-filter-trigger"
                  aria-expanded={filtersOpen}
                  onClick={() => setFiltersOpen((open) => !open)}
                >
                  Filters{activeFilterChips.length > 0 ? ` (${activeFilterChips.length})` : ""}
                </button>
                <button
                  type="button"
                  className="sf-filter-backdrop"
                  aria-label="Close filters"
                  onClick={() => setFiltersOpen(false)}
                />
                <aside className="sf-filters-panel">
                  <button
                    type="button"
                    className="sf-filter-sheet-close"
                    onClick={() => setFiltersOpen(false)}
                  >
                    Close Filters
                  </button>
                  <SmartFiltersSidebar
                    fromCity={activeOrigin}
                    toCity={activeDestination}
                    flights={enrichedFlights}
                    onFilterChange={updateSidebarFilters}
                  />
                </aside>
                <div className="sf-results-column">
                  {activeFilterChips.length > 0 && (
                    <div className="sf-active-filters" aria-label="Active filters">
                      {activeFilterChips.map((chip, index) => (
                        <button
                          key={`${chip.key}-${chip.value || index}`}
                          type="button"
                          onClick={() => filterActionsRef.current.clear(chip.key, chip.value)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-900"
                        >
                          {chip.label}<X className="h-3 w-3" />
                        </button>
                      ))}
                      <button
                        type="button"
                        className="sf-clear-filters"
                        onClick={() => filterActionsRef.current.reset()}
                      >
                        Clear all
                      </button>
                    </div>
                  )}
                  <div className="sf-results-list">
                    {searching && (
                      <FlightResultsSkeleton
                        roundTrip={tripType === "round_trip"}
                      />
                    )}
                    {!searching && searchError && (
                      <FlightSearchError
                        message={searchError}
                        status={searchErrorStatus}
                        onRetry={() => runSearch(searchForm, {
                          departureDate,
                          returnDate,
                          historyMode: "none",
                        })}
                      />
                    )}
                    {!searching && !searchError && flights.length === 0 && (
                      <FlightSearchEmpty
                        noResults
                        activeFilters={[]}
                        onEdit={() => setIsSearchEditing(true)}
                      />
                    )}
                    {!searching && !searchError && flights.length > 0 && sortedFlights.length === 0 && (
                      <FlightSearchEmpty
                        noResults={false}
                        activeFilters={activeFilterChips}
                        onReset={() => filterActionsRef.current.reset()}
                        nearbyAvailable={datePairs.some(
                          (pair) =>
                            pair.departureDate !== departureDate ||
                            pair.returnDate !== returnDate,
                        )}
                        onTryNearby={() => {
                          const cheapestOtherPair = datePairs
                            .filter(
                              (pair) =>
                                pair.departureDate !== departureDate ||
                                pair.returnDate !== returnDate,
                            )
                            .sort((left, right) => left.fare - right.fare)[0];
                          if (cheapestOtherPair) {
                            selectDatePair(
                              cheapestOtherPair.departureDate,
                              cheapestOtherPair.returnDate,
                            );
                          }
                        }}
                      />
                    )}
                    {!searching && !searchError && sortedFlights.length > 0 && tripType === "round_trip" && (
                      <RoundTripComparisonBoard
                        fromCode={activeOrigin}
                        toCode={activeDestination}
                        fromName={cityNameFor(activeOrigin)}
                        toName={cityNameFor(activeDestination)}
                        departDate={departureDate}
                        returnDate={returnDate}
                        fareType={fareType}
                        cabin={activeCabin}
                        airlineFilter={selectedAirlineFilter}
                        flights={comboFlights}
                        selectedOutIdx={selectedOutIdx}
                        selectedRetIdx={selectedRetIdx}
                        onSelectOutbound={setSelectedOutIdx}
                        onSelectReturn={setSelectedRetIdx}
                      />
                    )}
                    {!searching && !searchError && sortedFlights.length > 0 && tripType !== "round_trip" && (
                      <>
                        <div className="sf-leg-list sf-one-way-list">
                          <div className="sf-leg-heading">
                            <div className="sf-leg-heading-route">
                              <strong>{cityNameFor(activeOrigin)} → {cityNameFor(activeDestination)}</strong>
                              <span className="sf-leg-heading-date">{formatWeekdayDate(departureDate)}</span>
                            </div>
                          </div>
                          <LegSortControls
                            sortBy={oneWaySort.key}
                            direction={oneWaySort.direction}
                            onSortChange={(key) => setOneWaySort((sort) => ({
                              key,
                              direction: key === sort.key ? (sort.direction === "asc" ? "desc" : "asc") : "asc",
                            }))}
                          />
                          <div className="sf-flight-leg-list" role="radiogroup" aria-label="Departure flights">
                            {[...filteredFlights]
                              .map((flight, index) => ({ flight, index }))
                              .sort((left, right) => {
                                const valueFor = (flight) => {
                                  if (oneWaySort.key === "departure") return flightTimeInHours(flight.departure_time) ?? 24;
                                  if (oneWaySort.key === "arrival") return flightTimeInHours(flight.arrival_time) ?? 24;
                                  if (oneWaySort.key === "duration") return flightDurationInHours(flight) ?? Number.POSITIVE_INFINITY;
                                  return Number(flight.per_adult_inr);
                                };
                                const direction = oneWaySort.direction === "asc" ? 1 : -1;
                                return (valueFor(left.flight) - valueFor(right.flight)) * direction || left.index - right.index;
                              })
                              .map(({ flight, index }) => {
                                const sourceCode = flightEndpointCode(flight, "source") || activeOrigin;
                                const destinationCode = flightEndpointCode(flight, "destination") || activeDestination;
                                const sourceAirport = INDIAN_AIRPORTS.find((airport) => airport.iata === sourceCode);
                                const destinationAirport = INDIAN_AIRPORTS.find((airport) => airport.iata === destinationCode);
                                const airline = String(flight.airline || "Unknown").replace(/_/g, " ");
                                const flightNumber = String(flight.flight_id || flight.flight_number || "Flight");
                                return (
                                  <FlightLegCard
                                    key={flight.flight_id || flightNumber}
                                    flight={flight}
                                    airline={airline}
                                    flightNumber={flightNumber}
                                    sourceCode={sourceCode}
                                    destinationCode={destinationCode}
                                    sourceName={cityNameFor(sourceCode)}
                                    destinationName={cityNameFor(destinationCode)}
                                    sourceAirportName={sourceAirport?.name}
                                    destinationAirportName={destinationAirport?.name}
                                    farePerAdult={flight.per_adult_inr}
                                    fareBreakdown={flight.fare_breakdown || flight.breakdown || []}
                                    fareTotal={flight.predicted_fare_inr}
                                    cabin={activeCabin}
                                    selected={index === selectedOutIdx}
                                    expanded={openOneWayDetails === flightNumber}
                                    onSelect={() => setSelectedOutIdx(index)}
                                    onToggleDetails={() => setOpenOneWayDetails((current) => current === flightNumber ? null : flightNumber)}
                                    cardRef={(node) => {
                                      if (node) node.dataset.flightIndex = String(index);
                                    }}
                                    onKeyDown={(event) => {
                                      if (event.key === " " || event.key === "Enter") {
                                        event.preventDefault();
                                        setSelectedOutIdx(index);
                                        return;
                                      }
                                      if (!["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(event.key)) return;
                                      event.preventDefault();
                                      const group = event.currentTarget.closest('[role="radiogroup"]');
                                      const cards = Array.from(group?.querySelectorAll('[role="radio"]') || []);
                                      if (!cards.length) return;
                                      const increment = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
                                      const nextPosition = (cards.indexOf(event.currentTarget) + increment + cards.length) % cards.length;
                                      cards[nextPosition].focus();
                                      setSelectedOutIdx(Number(cards[nextPosition].dataset.flightIndex));
                                    }}
                                  />
                                );
                              })}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                  {tripType === "round_trip" && comboFlights.length > 0 && (
                    <>
                      <div className="sf-price-intelligence rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-sky-600">
                              SmartFare Price Intelligence
                            </p>
                            <h4 className="sf-price-intelligence-title text-slate-900">
                              Round-Trip Combo ({cityNameFor(activeOrigin)} → {cityNameFor(activeDestination)}) &bull; {formatINR(tripPricing.roundTripPerAdult)}/adult &bull; Total {formatINR(tripPricing.grandTotal)}
                            </h4>
                            <p className="text-xs text-slate-600 mt-0.5">
                              Base {formatINR(tripPricing.base)} + GST {formatINR(tripPricing.taxes)} + Fuel &amp; Fees {formatINR(tripPricing.fees)} ({activeCabin}, {fareType}).
                            </p>
                          </div>
                          <div className="flex items-center gap-2 text-xs font-semibold">
                            <span className="rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1">
                              XGBoost R² 0.945
                            </span>
                            <span className="rounded-lg bg-sky-50 text-sky-700 border border-sky-200 px-2.5 py-1">
                              INR Fare Forecast
                            </span>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
            {/* Popular Places and Routes Cards */}
            {!hasSearched && (
            <>
            <section id="popular-routes" className="sf-popular-routes bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">Popular Routes and Places</h3>
                  <p className="text-xs text-slate-500">Click any route card to load predicted flight details immediately</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {POPULAR_ROUTES.map((r) => (
                  <button
                    type="button"
                    key={r.from + "-" + r.to}
                    onClick={() => {
                      const u = {
                        ...searchForm,
                        source_city: cityNameFor(r.from),
                        destination_city: cityNameFor(r.to),
                        max_stops: r.stops,
                      };
                      setOrigin(r.from);
                      setDestination(r.to);
                      setSearchForm(u);
                      runSearch(u);
                    }}
                    className="sf-route-card rounded-2xl border border-slate-200 bg-slate-50 hover:bg-sky-50/60 hover:border-sky-300 p-4 transition cursor-pointer flex items-center justify-between gap-4 text-left w-full"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={DESTINATION_MEDIA[r.to] || DESTINATION_MEDIA.GOI}
                        alt={cityNameFor(r.to)}
                        className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200"
                      />
                      <div className="space-y-1">
                        <span className="inline-block text-xs font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800">{r.tag}</span>
                        <div className="text-base font-black text-slate-900">{cityNameFor(r.from)} → {cityNameFor(r.to)}</div>
                        <p className="text-xs text-slate-600">{r.note}</p>
                      </div>
                    </div>
                    <span className="shrink-0 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">View Flights</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Colorful Offers & Fare Highlights Strip */}
            <section id="smartfare-highlights" className="sf-offer-section bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-rose-600" />
                <h3 className="text-lg font-extrabold text-slate-900">SmartFare Highlights & Insights</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {OFFER_CARDS.map((o) => (
                  <div
                    key={o.title}
                    className={"rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between gap-3 " + o.accent}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={"text-xs font-extrabold px-2.5 py-0.5 rounded-full " + o.badgeCls}>
                          {o.badge}
                        </span>
                        <span className="text-xs font-mono font-bold text-slate-500">{o.code}</span>
                      </div>
                      <h4 className="font-extrabold text-sm text-slate-900">{o.title}</h4>
                      <p className="text-xs text-slate-600">{o.desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (o.tab) {
                          setActiveTab(o.tab);
                        } else if (o.action) {
                          const u = {
                            ...searchForm,
                            max_stops: o.action.stops,
                            travel_class: o.action.travelClass,
                          };
                          setSearchForm(u);
                          if (o.action.daysAhead) {
                            setFareMode("early");
                            const nextDeparture = addDaysIso(o.action.daysAhead);
                            setDepartureDate(nextDeparture);
                            const nextReturn = returnDate < nextDeparture
                              ? addDaysIso(o.action.daysAhead + 5)
                              : returnDate;
                            if (nextReturn !== returnDate) setReturnDate(nextReturn);
                            runSearch(u, {
                              departureDate: nextDeparture,
                              returnDate: nextReturn,
                              fareMode: "early",
                            });
                          } else {
                            const nextFareMode = o.action.stops === "0" ? "nonstop" : fareMode;
                            if (o.action.stops === "0") setFareMode(nextFareMode);
                            runSearch(u, { fareMode: nextFareMode });
                          }
                        }
                      }}
                      className="self-start text-xs font-extrabold text-sky-700 hover:text-sky-900 underline cursor-pointer"
                    >
                      {o.cta}
                    </button>
                  </div>
                ))}
              </div>
            </section>

            </>
            )}
          </>
        )}

        {activeTab === "dgca" && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-5">
            {dgcaError && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{dgcaError}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="sf-field-group">
                <span className="sf-field-label">Disruption type</span>
                <select
                  value={dgcaScenario}
                  onChange={(e) => setDgcaScenario(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold bg-white"
                >
                  <option value="delay">Flight Delay</option>
                  <option value="cancellation">Flight Cancellation</option>
                  <option value="denied_boarding">Denied Boarding (Overbooking)</option>
                </select>
              </label>
              <label className="sf-field-group">
                <span className="sf-field-label">Delay (hours)</span>
                <input
                  type="number"
                  min={0}
                  max={48}
                  step={0.5}
                  value={delayHours}
                  onChange={(e) => setDelayHours(Number(e.target.value))}
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold"
                />
              </label>
            </div>
            {dgcaInfo && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                  <h3 className="font-extrabold mb-2">Passenger Rights - {dgcaInfo.scenario}</h3>
                  <ul className="list-disc pl-5 space-y-1.5 text-sm">
                    {(dgcaInfo.passenger_rights || []).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200">
                  <h3 className="font-extrabold mb-2">Action Steps</h3>
                  <ol className="list-decimal pl-5 space-y-1.5 text-sm">
                    {(dgcaInfo.action_steps || []).map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>
                <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 p-3 rounded-2xl">
                  {dgcaInfo.disclaimer}
                </p>
              </div>
            )}
          </div>
        )}

        {activeTab === "bookings" && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            {bookingsError && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{bookingsError}</p>}
            {!token && (
              <button onClick={() => setActiveTab("auth")} className="text-sm text-sky-600 font-bold underline">
                Sign in to view bookings
              </button>
            )}
            {token && bookings.length === 0 && <p className="text-sm text-slate-500">No bookings yet.</p>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bookings.map((b) => (
                <div key={b.pnr} className="rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="bg-slate-900 text-white px-4 py-2.5 flex justify-between text-xs font-mono">
                    <span>{b.airline.replace("_", " ")}</span>
                    <span>PNR: {b.pnr}</span>
                  </div>
                  <div className="p-4 space-y-3">
                    <div className="font-extrabold text-base">
                      {cityNameFor(b.source_city)} → {cityNameFor(b.destination_city)} •{" "}
                      <span className="text-sky-700">{formatINR(Number(b.predicted_fare_inr))}</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {b.passenger_name} • {b.travel_class}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <span
                        className={
                          "inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-bold " +
                          (b.status === "CONFIRMED" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")
                        }
                      >
                        {b.status === "CONFIRMED" ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        {b.status}
                      </span>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleDownloadBookingPdf(b.pnr)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                        {b.status === "CONFIRMED" && (
                          <button
                            onClick={() => handleCancelBooking(b.pnr)}
                            className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "auth" && (
          <div className="max-w-md mx-auto bg-white p-6 rounded-3xl border border-slate-200 shadow-lg space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setAuthMode("login");
                  setAuthError("");
                }}
                className={
                  "py-2 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 " +
                  (authMode === "login" ? "bg-slate-900 text-white" : "bg-slate-100")
                }
              >
                <LogIn className="w-4 h-4" />
                Login
              </button>
              <button
                onClick={() => {
                  setAuthMode("register");
                  setAuthError("");
                }}
                className={
                  "py-2 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 " +
                  (authMode === "register" ? "bg-slate-900 text-white" : "bg-slate-100")
                }
              >
                <UserPlus className="w-4 h-4" />
                Register
              </button>
            </div>
            {authError && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl">{authError}</p>}
            {authMsg && <p className="text-xs text-emerald-700 bg-emerald-50 p-2.5 rounded-xl">{authMsg}</p>}
            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authMode === "register" && (
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={authForm.name}
                  onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              )}
              <input
                type="email"
                required
                placeholder="Email Address"
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min 6 chars)"
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 rounded-xl text-sm cursor-pointer"
              >
                {authMode === "login" ? "Sign In" : "Create Account"}
              </button>
            </form>
          </div>
        )}
        {activeTab === "search" && (
          <section className="sf-search-support" aria-label="More search tools and travel information">
            {!hasSearched && (
              <ShowcaseAdsStrip onPick={() => {
                document.getElementById("popular-routes")?.scrollIntoView({ behavior: "smooth" });
              }} />
            )}
            <FAQSection
              key={faqResetKey}
              openQuestionId={faqOpenQuestion}
              onOpenQuestionChange={setFaqOpenQuestion}
            />
          </section>
        )}
        {activeTab === "trends" && (
          <FareHistoryModal
            open
            embedded
            onClose={closeFareHistory}
            points={fareHistoryPoints}
            origin={activeOrigin}
            destination={activeDestination}
            cityNames={CITY_NAME_BY_IATA}
            airline={searchForm?.airline_filter || "ALL"}
            tripType={tripType}
            departureDate={departureDate}
            returnDate={returnDate}
            cabin={activeCabin}
            fareType={fareType}
            currentFare={fareAlertPricing.currentCheapestFare}
          />
        )}
      {(fareValidationError || fareNotice) && (
        <div className="sf-fare-notice fixed right-4 sm:right-6 z-40 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 shadow-xl text-xs text-amber-950 flex items-center gap-2.5 max-w-sm" role="status" aria-live="polite">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
          <div className="flex-1">
            <p className="font-extrabold">{fareValidationError || fareNotice}</p>
          </div>
          <button type="button" onClick={() => setFareNotice("")} className="text-amber-800 font-bold cursor-pointer">
            &times;
          </button>
        </div>
      )}
      {priceLocked && !fareValidationError && activeTab === "search" && hasSearched && (
        <div className="sf-price-lock-notice fixed right-4 sm:right-6 z-40 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 shadow-xl text-xs text-emerald-950 flex items-center gap-2.5" role="status" aria-live="polite">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <div>
            <p className="font-extrabold">Fare Locked ({formattedLockTimer}) &bull; {formatINR(stickyFareTotal)}</p>
            <p className="text-xs text-emerald-800">
              {cityNameFor(activeOrigin)} → {cityNameFor(activeDestination)} &bull; Auto-releases if inputs change
            </p>
          </div>
        </div>
      )}
      {/* Sticky fare bar */}
      {activeTab === "search" && hasSearched && selectedOutboundFlight && (tripType !== "round_trip" || selectedReturnFlight) && (
        <StickyFareBar
          key={tripType}
          tripType={tripType}
          selectedOutboundFlight={selectedOutboundFlight}
          selectedReturnFlight={tripType === "round_trip" ? selectedReturnFlight : null}
          origin={activeOrigin}
          destination={activeDestination}
          originName={cityNameFor(activeOrigin)}
          destinationName={cityNameFor(activeDestination)}
          departurePerAdult={oneWayPricing.outboundPerAdult}
          returnPerAdult={returnLegPricing?.outboundPerAdult || 0}
          totalPerAdult={stickyFarePerAdult}
          grandTotal={stickyFareTotal}
          passengerCount={passengers}
          cabin={activeCabin}
          fareBreakdown={oneWayPricing.breakdown}
          returnFareBreakdown={returnLegPricing?.breakdown || []}
          departureTotal={oneWayPricing.grandTotal}
          returnTotal={returnLegPricing?.grandTotal || 0}
          priceLocked={priceLocked}
          formattedLockTimer={formattedLockTimer}
          disabled={searching}
          onTogglePriceLock={handleTogglePriceLock}
          onBookNow={() => {
            if (fareValidationError) {
              setFareNotice(fareValidationError);
              return;
            }
            setSelectedFlight(
              tripType === "round_trip"
                ? {
                    airline: "SmartFare_RoundTrip",
                    source_city: activeOrigin,
                    destination_city: activeDestination,
                    isRoundTrip: true,
                  }
                : selectedOutboundFlight,
            );
          }}
        />
      )}
    </main>

      {selectedFlight && (
        <div
          className="sf-modal-backdrop fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedFlight(null);
          }}
        >
          <section className="sf-modal-card bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4" role="dialog" aria-modal="true" aria-labelledby="booking-modal-title">
            <div className="flex justify-between items-center">
              <h3 id="booking-modal-title" className="text-base font-extrabold">
                {selectedFlight.airline.replace("_", " ")} &bull; {cityNameFor(selectedFlight.source_city)} to{" "}
                {cityNameFor(selectedFlight.destination_city)} &bull; {formatINR(bookingTotal)}
              </h3>
              <button type="button" aria-label="Close booking details" onClick={() => setSelectedFlight(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
              <div className="flex justify-between text-slate-600">
                <span>Per Adult Fare</span>
                <span className="font-semibold text-slate-900">{formatINR(bookingPerAdult)}</span>
              </div>
              {bookingBreakdown.map((row) => (
                <div key={row.label} className="flex justify-between text-slate-600">
                  <span>{row.label}</span>
                  <span className="font-semibold text-slate-800">{formatINR(Number(row.amount || 0))}</span>
                </div>
              ))}
              <div className="border-t border-slate-200 pt-1.5 flex justify-between font-extrabold text-sm text-slate-900">
                <span>Grand Total ({passengers} Pax)</span>
                <span>{formatINR(bookingTotal)}</span>
              </div>
            </div>
            <form onSubmit={handleConfirmBooking} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Passenger Full Name"
                value={passengerForm.passenger_name}
                onChange={(e) => setPassengerForm({ ...passengerForm, passenger_name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <input
                type="email"
                required
                placeholder="Passenger Email"
                value={passengerForm.passenger_email}
                onChange={(e) => setPassengerForm({ ...passengerForm, passenger_email: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl text-sm cursor-pointer"
              >
                Confirm & Generate PNR
              </button>
            </form>
          </section>
        </div>
      )}

      <footer className="bg-slate-900 text-slate-400 text-xs py-5 mt-auto">
        <div className="page-container flex flex-wrap justify-between gap-2">
          <span>SmartFare • ML model trained on 2022 flight dataset</span>
          <span>Disruption scores are illustrative/assumed • DGCA guidance is educational only</span>
        </div>
      </footer>
      <FareAlertPanel
        open={fareAlertsOpen}
        onOpenChange={setFareAlertsOpen}
        origin={activeOrigin}
        destination={activeDestination}
        cityNames={CITY_NAME_BY_IATA}
        airline={searchForm?.airline_filter || "ALL"}
        tripType={tripType}
        departureDate={departureDate}
        returnDate={returnDate}
        cabin={activeCabin}
        fareType={fareType}
        currentFare={fareAlertPricing.currentCheapestFare}
        currentFareLabel="Cheapest fare right now"
      />
    </div>
  );
}


class SmartFareErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, msg: "" };
  }
  static getDerivedStateFromError(err) {
    return { hasError: true, msg: err && err.message ? err.message : "Render error" };
  }
  componentDidCatch(error, info) {
    console.error("SmartFareErrorBoundary caught:", error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-rose-200 p-6 shadow-lg space-y-3">
            <h2 className="text-lg font-black text-rose-700">Display Recovery Mode</h2>
            <p className="text-xs font-mono text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-3 break-words">{this.state.msg}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, msg: "" });
                window.location.reload();
              }}
              className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-extrabold cursor-pointer"
            >
              Reload SmartFare
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <SmartFareErrorBoundary>
      <SmartFareInnerApp />
    </SmartFareErrorBoundary>
  );
}
