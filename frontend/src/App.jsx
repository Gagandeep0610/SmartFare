import React, { useCallback, useEffect, useMemo, useState } from "react";
import AirportCombobox from "./components/AirportCombobox.jsx";
import FareAlertPanel from "./components/FareAlertPanel.jsx";
import FAQSection from "./components/FAQSection.jsx";
import FareHistoryModal from "./components/FareHistoryModal.jsx";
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
  Sparkles,
  Clock,
  MapPin,
  Ticket,
  X,
  TrendingUp,
  Tag,
  BellRing,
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
import { calculateFare } from "./fare/fareEngine.js";

const FALLBACK_META = {
  options: {
    airlines: ["AirAsia", "Air_India", "GO FIRST", "Indigo", "SpiceJet", "Vistara"],
    cities: ["Bangalore", "Chennai", "Delhi", "Hyderabad", "Kolkata", "Mumbai"],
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

function normalizeAirlineName(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

const FARE_MODES = [
  { id: "regular", label: "Regular Fare", sub: "Standard ML forecast", days: 15, stops: "", travelClass: "Economy" },
  { id: "early", label: "Early-Bird Window", sub: "30+ days ahead trend", days: 35, stops: "", travelClass: "Economy" },
  { id: "nonstop", label: "Non-Stop Express", sub: "0-stop direct options", days: 12, stops: "0", travelClass: "Economy" },
  { id: "business", label: "Business Cabin", sub: "Priority comfort class", days: 14, stops: "", travelClass: "Business" },
];

const POPULAR_ROUTES = [
  { from: "Bangalore", to: "Delhi", tag: "Top Route", note: "Morning and evening slots - Instant fare forecast", days: 15, stops: "" },
  { from: "Mumbai", to: "Bangalore", tag: "High Frequency", note: "Quick metro hop - Compare stops and fares", days: 15, stops: "" },
  { from: "Delhi", to: "Mumbai", tag: "Business and Leisure", note: "Frequent daily departures - Price trend", days: 15, stops: "" },
  { from: "Bangalore", to: "Mumbai", tag: "Popular Pick", note: "Direct and connecting options - Fare insight", days: 15, stops: "" },
];

const OFFER_CARDS = [
  {
    badge: "FARE INSIGHT",
    badgeCls: "bg-amber-100 text-amber-900",
    title: "Book Early to Beat Last-Minute Spikes",
    desc: "See predicted price curves from 60 days down to 1 day before departure.",
    code: "XGBOOST R2 ~0.945",
    cta: "Try 30d Window",
    action: { days: 30, stops: "", travelClass: "Economy" },
    accent: "border-t-4 border-t-amber-500",
  },
  {
    badge: "NON-STOP PICK",
    badgeCls: "bg-sky-100 text-sky-900",
    title: "Direct Flights With Lower Layover Time",
    desc: "Filter straight to 0-stop flights and compare predicted INR fares side by side.",
    code: "0-STOP FILTER",
    cta: "Filter Non-Stop",
    action: { days: 15, stops: "0", travelClass: "Economy" },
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

const AIRLINE_BADGE = {
  Indigo: { code: "6E", bg: "bg-indigo-600" },
  Vistara: { code: "UK", bg: "bg-purple-800" },
  Air_India: { code: "AI", bg: "bg-rose-700" },
  AirAsia: { code: "I5", bg: "bg-red-600" },
  SpiceJet: { code: "SG", bg: "bg-amber-600" },
  "GO FIRST": { code: "G8", bg: "bg-sky-700" },
};

function RiskBadge({ level, score }) {
  const cls =
    level === "High"
      ? "bg-red-50 text-red-700 border-red-200"
      : level === "Moderate"
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";
  return (
    <span className={"inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border " + cls}>
      <ShieldAlert className="w-3.5 h-3.5" />
      {level} Risk ({Number(score).toFixed(2)})
    </span>
  );
}

const TODAY_ISO = new Date().toISOString().slice(0, 10);
function addDaysIso(n) {
  const dt = new Date();
  dt.setDate(dt.getDate() + Math.max(1, Number(n) || 1));
  return dt.toISOString().slice(0, 10);
}
function calcDaysLeft(isoDate) {
  if (!isoDate) return 1;
  const diff = Math.round((new Date(isoDate + "T00:00:00") - new Date(TODAY_ISO + "T00:00:00")) / 86400000);
  return Math.max(1, diff || 1);
}
function AirlineBrandLogo({ airline }) {
  const key = (airline || "").toLowerCase();
  const cfg = key.includes("indigo")
    ? { label: "6E", name: "IndiGo", bg: "bg-blue-700", ring: "border-blue-300" }
    : key.includes("air_india") || key === "air india"
    ? { label: "AI", name: "Air India", bg: "bg-rose-700", ring: "border-amber-300" }
    : key.includes("airasia")
    ? { label: "AK", name: "AirAsia", bg: "bg-red-600", ring: "border-red-200" }
    : key.includes("vistara")
    ? { label: "UK", name: "Vistara", bg: "bg-purple-900", ring: "border-amber-300" }
    : key.includes("spicejet")
    ? { label: "SG", name: "SpiceJet", bg: "bg-red-700", ring: "border-rose-200" }
    : { label: "SF", name: airline || "Flight", bg: "bg-slate-800", ring: "border-slate-300" };
  return (
    <div className={"w-11 h-11 rounded-2xl border-2 flex flex-col items-center justify-center text-white shadow-xs shrink-0 " + cfg.bg + " " + cfg.ring}>
      <span className="text-[11px] font-black leading-none">{cfg.label}</span>
      <span className="text-[8px] opacity-90 leading-tight mt-0.5 truncate max-w-[38px]">{cfg.name.split(" ")[0]}</span>


    </div>
  );
}
function TakeoffCountdown({ daysLeft, tickMs }) {
  const totalSec = Math.max(60, (Number(daysLeft) || 1) * 86400 - Math.floor(((Number(tickMs) || Date.now()) / 1000) % 86400));
  const hrs = String(Math.floor(totalSec / 3600)).padStart(2, "0");
  const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
  const secs = String(totalSec % 60).padStart(2, "0");
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
      Takeoff in {hrs}:{mins}:{secs}
    </span>
  );
}
const DESTINATION_MEDIA = {
  Goa: "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=800&q=75",
  Mumbai: "https://images.unsplash.com/photo-1570168007204-dfb528c6958f?auto=format&fit=crop&w=800&q=75",
  Delhi: "https://images.unsplash.com/photo-1587474260584-136574528ed5?auto=format&fit=crop&w=800&q=75",
  Bengaluru: "https://images.unsplash.com/photo-1596176530529-78163a4f7af2?auto=format&fit=crop&w=800&q=75",
};

const AIRLINE_META = {
  "6E": {
    name: "IndiGo",
    accent: "#1d4ed8",
    bg: "#1e3a8a",
    offer: "Special Rupay Card deals*",
    lockFee: 891,
    kind: "indigo",
  },
  IX: {
    name: "Air India Express",
    accent: "#ea580c",
    bg: "#fff7ed",
    offer: "Free Seat with VISA Signature*",
    lockFee: 889,
    kind: "ix",
  },
  AI: {
    name: "Air India",
    accent: "#b91c1c",
    bg: "#fef2f2",
    offer: "Priority Cabin & Zero Convenience Fee*",
    lockFee: 949,
    kind: "ai",
  },
  QP: {
    name: "Akasa Air",
    accent: "#f97316",
    bg: "#fff7ed",
    offer: "Flat 12% OFF on Select Cards*",
    lockFee: 799,
    kind: "qp",
  },
  SG: {
    name: "SpiceJet",
    accent: "#dc2626",
    bg: "#fef2f2",
    offer: "Hot Meal Bundle Savings*",
    lockFee: 749,
    kind: "sg",
  },
};

function AirlineBrandSymbol({ code = "6E" }) {
  const prefix = String(code || "6E").slice(0, 2).toUpperCase();
  const meta = AIRLINE_META[prefix] || AIRLINE_META["6E"];

  if (meta.kind === "ix") {
    return (
      <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none">
          <path d="M8 8L28 28M28 8L8 28" stroke="#f97316" strokeWidth="4.2" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  return (
    <div
      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs"
      style={{ backgroundColor: meta.bg }}
    >
      <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none">
        <path
          d="M18 5L21.5 14.5L31 18L21.5 21.5L18 31L14.5 21.5L5 18L14.5 14.5L18 5Z"
          fill="#ffffff"
        />
      </svg>
    </div>
  );
}

const LIVE_SHOWCASE_ADS = [
  {
    id: "ad-goa",
    badge: "WEEKEND ESCAPE",
    title: "Sunlit Coastal Routes from ₹3,499",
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
              <span className="inline-block px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black tracking-wider uppercase mb-1">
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

const ALL_INDIA_AIRPORTS = [
  { code: "BLR", city: "Bengaluru", name: "Kempegowda International Airport, India" },
  { code: "DEL", city: "New Delhi", name: "Indira Gandhi International Airport, India" },
  { code: "HDO", city: "Ghaziabad / Hindon", name: "Hindon Airport NCR, India" },
  { code: "BOM", city: "Mumbai", name: "Chhatrapati Shivaji Maharaj International, India" },
  { code: "HYD", city: "Hyderabad", name: "Rajiv Gandhi International Airport, India" },
  { code: "MAA", city: "Chennai", name: "Chennai International Airport, India" },
  { code: "CCU", city: "Kolkata", name: "Netaji Subhas Chandra Bose International, India" },
  { code: "GOI", city: "Goa (Dabolim)", name: "Goa International Airport, India" },
  { code: "GOX", city: "Goa (Mopa)", name: "Manohar International Airport, India" },
  { code: "PNQ", city: "Pune", name: "Pune International Airport, India" },
  { code: "AMD", city: "Ahmedabad", name: "Sardar Vallabhbhai Patel International, India" },
  { code: "JAI", city: "Jaipur", name: "Jaipur International Airport, India" },
  { code: "COK", city: "Kochi", name: "Cochin International Airport, India" },
  { code: "GAU", city: "Guwahati", name: "Lokpriya Gopinath Bordoloi International, India" },
  { code: "LKO", city: "Lucknow", name: "Chaudhary Charan Singh International, India" },
  { code: "BBI", city: "Bhubaneswar", name: "Biju Patnaik International Airport, India" },
  { code: "IXC", city: "Chandigarh", name: "Shaheed Bhagat Singh International, India" },
  { code: "VNS", city: "Varanasi", name: "Lal Bahadur Shastri International, India" },
  { code: "UDR", city: "Udaipur", name: "Maharana Pratap Airport, India" },
  { code: "ATQ", city: "Amritsar", name: "Sri Guru Ram Dass Jee International, India" },
  { code: "SXR", city: "Srinagar", name: "Sheikh ul-Alam International Airport, India" },
  { code: "IXB", city: "Bagdogra", name: "Bagdogra Airport, India" },
  { code: "IXM", city: "Madurai", name: "Madurai Airport, India" },
  { code: "IDR", city: "Indore", name: "Devi Ahilya Bai Holkar Airport, India" },
  { code: "NAG", city: "Nagpur", name: "Dr. Babasaheb Ambedkar International, India" },
  { code: "CJB", city: "Coimbatore", name: "Coimbatore International Airport, India" },
  { code: "PAT", city: "Patna", name: "Jay Prakash Narayan Airport, India" },
  { code: "IXR", city: "Ranchi", name: "Birsa Munda Airport, India" },
  { code: "RPR", city: "Raipur", name: "Swami Vivekananda Airport, India" },
  { code: "VTZ", city: "Visakhapatnam", name: "Visakhapatnam Airport, India" },
  { code: "IXE", city: "Mangaluru", name: "Mangaluru International Airport, India" },
  { code: "STV", city: "Surat", name: "Surat International Airport, India" },
  { code: "IXL", city: "Leh", name: "Kushok Bakula Rimpochee Airport, India" },
];

function computeLegacyRoundTripFare(baseFare, paxCount = 1, fareType = "Regular") {
  const cleanBase = Math.max(2400, Number(baseFare || 5935));
  const multiplierByType = {
    Regular: 1.0,
    Student: 0.92,
    "Armed Forces": 0.9,
    "Senior Citizen": 0.94,
    "Doctor and Nurses": 0.93,
  };
  const disc = multiplierByType[fareType] || 1.0;
  const outboundFare = Math.round(cleanBase * disc);
  const returnFare = Math.round(cleanBase * 0.96 * disc);
  const perAdultRoundTrip = outboundFare + returnFare;
  const totalRoundTrip = perAdultRoundTrip * Math.max(1, Number(paxCount || 1));
  const strikePerAdult = Math.round(perAdultRoundTrip * 1.16);
  return { outboundFare, returnFare, perAdultRoundTrip, totalRoundTrip, strikePerAdult };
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

function SmartFiltersSidebar({
  fromCity = "New Delhi",
  toCity = "Mumbai",
  onFilterChange,
}) {
  const [aiQuery, setAiQuery] = React.useState("");
  const [popNonStop, setPopNonStop] = React.useState(false);
  const [hideNearby, setHideNearby] = React.useState(false);
  const [popOneStop, setPopOneStop] = React.useState(false);
  const [maxPrice, setMaxPrice] = React.useState(42000);
  const [selectedAirlines, setSelectedAirlines] = React.useState([]);
  const [onwardMode, setOnwardMode] = React.useState("Arrival");
  const [returnMode, setReturnMode] = React.useState("Arrival");
  const [selectedAirports, setSelectedAirports] = React.useState([]);
  const [maxDurationHrs, setMaxDurationHrs] = React.useState(23.5);
  const [maxLayoverHrs, setMaxLayoverHrs] = React.useState(20);
  const [layoverSearch, setLayoverSearch] = React.useState("");
  const [selectedLayovers, setSelectedLayovers] = React.useState([]);
  const [depWindow, setDepWindow] = React.useState(24);
  const [arrWindow, setArrWindow] = React.useState(24);
  const [aircraftSize, setAircraftSize] = React.useState("");
  const [showLayoverModal, setShowLayoverModal] = React.useState(false);
  const [openSections, setOpenSections] = React.useState({
    popular: true,
    price: true,
    hacks: false,
    airlines: true,
    baggage: false,
    onward: true,
    stops: true,
    returnJourney: true,
  });

  const toggleSec = (k) =>
    setOpenSections((prev) => ({ ...prev, [k]: !prev[k] }));

  const toggleItem = (arr, setter, val) => {
    setter(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  const applyAiHint = (hint) => {
    setAiQuery(hint);
    if (hint.toLowerCase().includes("morning")) {
      setDepWindow(12);
    } else if (hint.toLowerCase().includes("lowest")) {
      setMaxPrice(12000);
    }
    if (onFilterChange) onFilterChange({ aiQuery: hint, maxPrice });
  };

  const filteredLayovers = LAYOVER_CITIES_LIST.filter((c) =>
    c.toLowerCase().includes(layoverSearch.trim().toLowerCase())
  );

  return (
    <aside className="space-y-4 text-slate-800">
      {/* Smart Filters AI Box */}
      <div className="bg-white rounded-2xl border border-sky-200/90 shadow-xs p-4 space-y-3 bg-gradient-to-b from-sky-50/70 to-white">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-lg bg-gradient-to-tr from-blue-600 via-sky-500 to-indigo-500 text-white flex items-center justify-center text-xs font-black shadow-xs">
            ✦
          </span>
          <div>
            <div className="text-sm font-black text-slate-900 leading-none">
              Smart Filters
            </div>
            <div className="text-[11px] font-semibold text-sky-700 mt-0.5">
              Powered by SmartFare AI
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-white border border-sky-200 rounded-xl px-2.5 py-2 focus-within:border-sky-500">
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
            className="w-7 h-7 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-black flex items-center justify-center shrink-0 cursor-pointer"
            title="Apply Smart Filter"
          >
            ➤
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {["Flights with check-in baggage", "Morning departures", "Lowest fare"].map(
            (chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => applyAiHint(chip)}
                className="px-2.5 py-1 rounded-lg bg-sky-100/80 hover:bg-sky-200/80 text-sky-900 text-[11px] font-bold transition cursor-pointer"
              >
                {chip}
              </button>
            )
          )}
        </div>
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
              { label: "Non Stop", count: 203, val: popNonStop, set: setPopNonStop },
              { label: "Hide Nearby Airports", count: 76, val: hideNearby, set: setHideNearby },
              { label: "1 Stop", count: 348, val: popOneStop, set: setPopOneStop },
            ].map((row) => (
              <label
                key={row.label}
                className="flex items-center justify-between gap-2 cursor-pointer select-none"
              >
                <span className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={row.val}
                    onChange={(e) => row.set(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                  />
                  <span>{row.label}</span>
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-bold text-[11px]">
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
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              className="w-full accent-sky-600 cursor-pointer"
            />
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="text-sky-700">₹6,000</span>
              <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200">
                Up to ₹{maxPrice.toLocaleString("en-IN")}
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
              <input type="checkbox" className="accent-emerald-600" />
              <span className="text-emerald-800">Self-Transfer Combo Saver</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="accent-amber-600" />
              <span className="text-amber-800">Free Date Change / Fare Lock</span>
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
            {[
              { name: "Air India", code: "AI", count: 118, dot: "bg-rose-600" },
              { name: "Air India Express", code: "IX", count: 94, dot: "bg-orange-500" },
              { name: "Akasa Air", code: "QP", count: 33, dot: "bg-amber-500" },
              { name: "IndiGo", code: "6E", count: 306, dot: "bg-blue-700" },
            ].map((al) => (
              <label
                key={al.name}
                className="flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={selectedAirlines.includes(al.name)}
                    onChange={() =>
                      toggleItem(selectedAirlines, setSelectedAirlines, al.name)
                    }
                    className="w-4 h-4 accent-sky-600 cursor-pointer"
                  />
                  <span className={`w-2.5 h-2.5 rounded-full ${al.dot}`} />
                  <span>{al.name}</span>
                </span>
                <span className="text-slate-500 font-bold">{al.count}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Baggage */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-2">
        <button
          type="button"
          onClick={() => toggleSec("baggage")}
          className="w-full flex items-center justify-between text-sm font-black text-slate-900 cursor-pointer"
        >
          <span>Baggage</span>
          <span className="text-xs text-slate-500">
            {openSections.baggage ? "⌃" : "⌄"}
          </span>
        </button>
        {openSections.baggage && (
          <div className="text-xs text-slate-600 space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="accent-sky-600" />
              <span>15kg Check-in Included</span>
            </label>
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
            <div className="text-[11px] font-extrabold text-slate-600">Airports</div>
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
            {[
              { label: "Chhatrapati Shivaji International Airport", count: 523 },
              { label: "Navi Mumbai International Airport (25Km)", count: 300 },
            ].map((ap) => (
              <label
                key={ap.label}
                className="flex items-start justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-start gap-2 font-semibold text-slate-700 leading-snug">
                  <input
                    type="checkbox"
                    checked={selectedAirports.includes(ap.label)}
                    onChange={() =>
                      toggleItem(selectedAirports, setSelectedAirports, ap.label)
                    }
                    className="mt-0.5 accent-sky-600 cursor-pointer"
                  />
                  <span>{ap.label}</span>
                </span>
                <span className="text-slate-500 font-bold shrink-0">{ap.count}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Stops and Duration + Layover Airports + Time & Price + Aircraft Size */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-4 text-xs">
        <div className="font-black text-sm text-slate-900">Stops and Duration</div>

        <div className="space-y-2">
          <div className="text-[11px] font-bold text-slate-600">Stops</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPopNonStop((v) => !v)}
              className={`py-2 px-2.5 rounded-xl border font-bold cursor-pointer ${
                popNonStop
                  ? "border-sky-600 bg-sky-50 text-sky-800"
                  : "border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              Non Stop (379)
            </button>
            <button
              type="button"
              onClick={() => setPopOneStop((v) => !v)}
              className={`py-2 px-2.5 rounded-xl border font-bold cursor-pointer ${
                popOneStop
                  ? "border-sky-600 bg-sky-50 text-sky-800"
                  : "border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              1 Stop (451)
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
            onChange={(e) => setMaxDurationHrs(Number(e.target.value))}
            className="w-full accent-sky-600 cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-slate-500">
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
            onChange={(e) => setMaxLayoverHrs(Number(e.target.value))}
            className="w-full accent-sky-600 cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>1h 30m</span>
            <span>20h</span>
          </div>
        </div>

        {/* Layover Airports Trigger */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
          <span className="font-black text-slate-900">
            Layover Airports{" "}
            {selectedLayovers.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px]">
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
                  className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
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
              className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-black text-[11px] tracking-wider uppercase cursor-pointer"
            >
              APPLY FILTERS
            </button>
          </div>
        )}

        {/* Time and Price */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <div className="font-black text-slate-900">Time and Price</div>
          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
              <span>Departure From {fromCity}</span>
              <span>00:00 - {String(depWindow).padStart(2, "0")}:00</span>
            </div>
            <input
              type="range"
              min={4}
              max={24}
              step={2}
              value={depWindow}
              onChange={(e) => setDepWindow(Number(e.target.value))}
              className="w-full accent-sky-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>00:00</span>
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>24:00</span>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
              <span>Arrival at {toCity}</span>
              <span>00:00 - {String(arrWindow).padStart(2, "0")}:00</span>
            </div>
            <input
              type="range"
              min={4}
              max={24}
              step={2}
              value={arrWindow}
              onChange={(e) => setArrWindow(Number(e.target.value))}
              className="w-full accent-sky-600 cursor-pointer"
            />
          </div>
        </div>

        {/* Aircraft Size */}
        <div className="pt-2 border-t border-slate-100 space-y-2">
          <div className="font-black text-slate-900">Aircraft Size</div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: "Small / Mid - size aircraft (541)", val: "small-mid" },
              { label: "Large Aircraft (281)", val: "large" },
            ].map((ac) => (
              <button
                key={ac.val}
                type="button"
                onClick={() =>
                  setAircraftSize((prev) => (prev === ac.val ? "" : ac.val))
                }
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                  aircraftSize === ac.val
                    ? "border-sky-600 bg-sky-50 text-sky-800"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                {ac.label}
              </button>
            ))}
          </div>
        </div>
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
            <div className="text-[11px] font-extrabold text-slate-600">Airports</div>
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
            {[
              { label: "Hindon Airport (32Km)", count: 283 },
              { label: "Indira Gandhi International Airport", count: 543 },
              { label: "Noida International Airport (71Km)", count: 283 },
            ].map((ap) => (
              <label
                key={ap.label}
                className="flex items-start justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-start gap-2 font-semibold text-slate-700 leading-snug">
                  <input
                    type="checkbox"
                    checked={selectedAirports.includes(ap.label)}
                    onChange={() =>
                      toggleItem(selectedAirports, setSelectedAirports, ap.label)
                    }
                    className="mt-0.5 accent-sky-600 cursor-pointer"
                  />
                  <span>{ap.label}</span>
                </span>
                <span className="text-slate-500 font-bold shrink-0">{ap.count}</span>
              </label>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

function computeRoundTripFare({
  origin,
  destination,
  departureDate,
  returnDate,
  cabin,
  fareType,
  adults,
  children,
  infants,
  outAirline,
  retAirline,
}) {
  const outbound = calculateFare({
    origin,
    destination,
    date: departureDate,
    cabin,
    fareType,
    adults,
    children,
    infants,
    airlineId: outAirline,
  });
  const inbound = calculateFare({
    origin: destination,
    destination: origin,
    date: returnDate,
    cabin,
    fareType,
    adults,
    children,
    infants,
    airlineId: retAirline,
  });

  const sum = (key) => outbound[key] + inbound[key];
  const breakdown = [
    ...outbound.breakdown.map((row) => ({ ...row, label: `Outbound · ${row.label}` })),
    ...inbound.breakdown.map((row) => ({ ...row, label: `Return · ${row.label}` })),
  ];

  return {
    outLeg: outbound,
    retLeg: inbound,
    perAdult: sum("perAdult"),
    total: sum("total"),
    base: sum("base"),
    taxes: sum("taxes"),
    fuelSurcharge: sum("fuelSurcharge"),
    convenienceFee: sum("convenienceFee"),
    breakdown,
  };
}

function RoundTripComparisonBoard({
  fromCode = "DEL",
  toCode = "BOM",
  departDate = "2026-12-08",
  returnDate = "2026-12-09",
  paxCount = 1,
  fareType = "Regular",
  flights = [],
  onSelectCombo,
}) {
  const sourceFlights =
    Array.isArray(flights) && flights.length > 0
      ? flights
      : [
          { flight_number: "IX-1235", airline: "Air India Express", departure_time: "10:10", arrival_time: "12:40", duration: "02h 30m", stops_label: "Non stop", predicted_fare: 10262 },
          { flight_number: "6E-864", airline: "IndiGo", departure_time: "15:30", arrival_time: "18:00", duration: "02h 30m", stops_label: "Non stop", predicted_fare: 6486 },
          { flight_number: "6E-327", airline: "IndiGo", departure_time: "19:15", arrival_time: "21:40", duration: "02h 25m", stops_label: "Non stop", predicted_fare: 7120 },
        ];

  const returnFlights = sourceFlights.slice(0, 3).map((f, idx) => ({
    ...f,
    flight_number: idx === 0 ? "6E-519" : idx === 1 ? "AI-806" : "6E-204",
    airline: idx === 0 ? "IndiGo" : idx === 1 ? "Air India" : "IndiGo",
    departure_time: idx === 0 ? "10:15" : idx === 1 ? "15:40" : "20:05",
    arrival_time: idx === 0 ? "12:05" : idx === 1 ? "20:55" : "22:25",
    duration: idx === 0 ? "01h 50m" : idx === 1 ? "05h 15m" : "02h 20m",
    stops_label: idx === 1 ? "1 stop via HYD" : "Non stop",
    predicted_fare: Math.max(4890, Math.round((Number(f.predicted_fare || f.fare || 6200)) * 0.92)),
  }));

  const [selectedOutIdx, setSelectedOutIdx] = React.useState(0);
  const [selectedRetIdx, setSelectedRetIdx] = React.useState(0);

  const outFlight = sourceFlights[selectedOutIdx] || sourceFlights[0];
  const retFlight = returnFlights[selectedRetIdx] || returnFlights[0];

  const comboCalc = computeRoundTripFare({
    origin: fromCode,
    destination: toCode,
    departureDate: departDate,
    returnDate: returnDate || departDate,
    cabin: "Economy",
    fareType,
    adults: Math.max(1, Number(paxCount || 1)),
    children: 0,
    infants: 0,
    outAirline: outFlight?.airline || "6E",
    retAirline: retFlight?.airline || "AI",
  });
  const outPrice = comboCalc.outLeg.total;
  const retPrice = comboCalc.retLeg.total;
  const perAdultCombo = comboCalc.perAdult;
  const totalCombo = comboCalc.total;

  const dateStrip = [-1, 0, 1, 2, 3].map((offset) => {
    const base = new Date(`${departDate || "2026-12-08"}T00:00:00`);
    const d1 = new Date(base.getTime() + offset * 86400000);
    const d2 = new Date(d1.getTime() + 86400000);
    const fmt = (dt) =>
      isNaN(dt.getTime())
        ? "Dec 08"
        : dt.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
    const fareEst = Math.round(perAdultCombo * (1 + offset * 0.04));
    return {
      label: `${fmt(d1)} - ${fmt(d2)}`,
      fare: fareEst,
      active: offset === 0,
    };
  });

  const renderLegRow = (leg, idx, isSelected, onPick, legFrom, legTo, isReturnLeg) => {
    const code = String(leg?.flight_number || leg?.code || "6E-864");
    const dep = leg?.departure_time || leg?.dep_time || "10:10";
    const arr = leg?.arrival_time || leg?.arr_time || "12:40";
    const dur = leg?.duration || "02h 30m";
    const stops = leg?.stops_label || (leg?.stops ? `${leg.stops} stop` : "Non stop");
    const rawFare = Number(leg?.predicted_fare || leg?.fare || 6200);
    const finalFare = Math.round(rawFare * (fareType === "Regular" ? 1 : 0.94));
    const strikeFare = Math.round(finalFare * 1.15);

    return (
      <div
        key={`${legFrom}-${legTo}-${code}-${idx}`}
        onClick={() => onPick(idx)}
        className={`p-3.5 rounded-xl border transition cursor-pointer ${
          isSelected
            ? "border-sky-600 bg-sky-50/50 ring-1 ring-sky-600"
            : "border-slate-200 bg-white hover:border-slate-300"
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <AirlineBrandSymbol code={code} />
            <div className="truncate">
              <div className="text-sm font-extrabold text-slate-900 truncate">
                {leg?.airline || AIRLINE_META[code.slice(0, 2).toUpperCase()]?.name || "IndiGo"}
              </div>
              <div className="text-[11px] font-semibold text-slate-500">{code}</div>
            </div>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
              isSelected ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            {isSelected ? "Selected" : "Select"}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-base font-black text-slate-900">{dep}</div>
            <div className="text-[11px] font-semibold text-slate-500">{legFrom}</div>
          </div>

          <div className="flex-1 text-center px-2">
            <div className="text-[11px] font-bold text-slate-600">{dur}</div>
            <div className="h-[1px] bg-slate-300 my-1" />
            <div className="text-[10px] font-semibold text-amber-700">{stops}</div>
          </div>

          <div className="text-right">
            <div className="text-base font-black text-slate-900">
              {arr}
              {isReturnLeg && idx === 0 && (
                <span className="ml-1 text-[10px] font-black text-amber-600">HDO</span>
              )}
            </div>
            <div className="text-[11px] font-semibold text-slate-500">{legTo}</div>
          </div>

          <div className="text-right pl-2 border-l border-slate-100">
            <div className="text-[11px] line-through text-slate-400">
              ₹{strikeFare.toLocaleString("en-IN")}
            </div>
            <div className="text-sm font-black text-slate-900">
              ₹{finalFare.toLocaleString("en-IN")}
            </div>
            <div className="text-[10px] text-slate-500">/adult</div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="my-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-lg font-black text-slate-900">
            Flights from {fromCode} to {toCode}, and back
          </h3>
          <p className="text-xs text-slate-500">
            Depart {departDate} · Return {returnDate} · {paxCount} Traveller(s) · Fare Type: {fareType}
          </p>
        </div>

        <div className="flex items-center gap-3 bg-sky-50 border border-sky-200 rounded-xl px-3.5 py-2">
          <div>
            <div className="text-[10px] font-black uppercase tracking-wider text-sky-700">
              Round-Trip Combo Total
            </div>
            <div className="text-base font-black text-slate-900">
              ₹{totalCombo.toLocaleString("en-IN")}{" "}
              <span className="text-xs font-semibold text-slate-600">
                (₹{perAdultCombo.toLocaleString("en-IN")}/adult)
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onSelectCombo &&
              onSelectCombo({
                outbound: outFlight,
                returnFlight: retFlight,
                roundTripFare: totalCombo,
                perAdultRoundTrip: perAdultCombo,
              })
            }
            className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-black cursor-pointer"
          >
            Book Combo
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {dateStrip.map((slot) => (
          <div
            key={slot.label}
            className={`rounded-xl border px-3 py-2 text-center ${
              slot.active
                ? "border-sky-600 bg-sky-50 text-sky-900"
                : "border-slate-200 bg-slate-50/70 text-slate-700"
            }`}
          >
            <div className="text-xs font-bold">{slot.label}</div>
            <div className="text-xs font-black mt-0.5 text-emerald-700">
              ₹{slot.fare.toLocaleString("en-IN")}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-800 px-1">
            <span>
              {fromCode} -&gt; {toCode} (Outbound)
            </span>
            <span className="text-slate-500">Sorted By: Price - Cheapest</span>
          </div>
          {sourceFlights.slice(0, 3).map((leg, i) =>
            renderLegRow(leg, i, i === selectedOutIdx, setSelectedOutIdx, fromCode, toCode, false)
          )}
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-800 px-1">
            <span>
              {toCode} -&gt; {fromCode} (Return)
            </span>
            <span className="text-slate-500">Sorted By: Price - Cheapest</span>
          </div>
          {returnFlights.map((leg, i) =>
            renderLegRow(leg, i, i === selectedRetIdx, setSelectedRetIdx, toCode, fromCode, true)
          )}
        </div>
      </div>
    </div>
  );
}

function FlightOtaCard({ flight, fromCode = "DEL", toCode = "BOM", onSelect }) {
  const [openDetails, setOpenDetails] = React.useState(false);
  const rawCode = String(flight?.flight_number || flight?.code || "6E-864");
  const prefix = rawCode.slice(0, 2).toUpperCase();
  const meta = AIRLINE_META[prefix] || AIRLINE_META["6E"];
  const depTime = flight?.departure_time || flight?.dep_time || "15:30";
  const arrTime = flight?.arrival_time || flight?.arr_time || "18:00";
  const duration = flight?.duration || "02h 30m";
  const stops = flight?.stops_label || (flight?.stops ? `${flight.stops} stop` : "Non stop");
  const fare = Number(flight?.predicted_fare || flight?.fare || flight?.price || 15266);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs hover:shadow-md transition overflow-hidden">
      <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center gap-3">
            <AirlineBrandSymbol code={rawCode} />
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900 text-base truncate">
                {flight?.airline || meta.name}
              </div>
              <div className="text-xs font-medium text-slate-500">{rawCode}</div>
            </div>
          </div>
          <div className="text-xs font-semibold text-slate-700">{flight?.offer || meta.offer}</div>
          <button
            type="button"
            onClick={() => setOpenDetails((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <span>{openDetails ? "Hide flight details" : "More flight details"}</span>
            <span>{openDetails ? "^" : "v"}</span>
          </button>
        </div>

        <div className="lg:col-span-5 flex items-center justify-between gap-2 sm:px-3">
          <div>
            <div className="text-xl font-black text-slate-900 leading-tight">{depTime}</div>
            <div className="text-xs font-semibold text-slate-500 mt-0.5">{flight?.origin || fromCode}</div>
          </div>

          <div className="flex-1 max-w-[140px] text-center px-2">
            <div className="text-xs font-bold text-slate-600">{duration}</div>
            <div className="h-[1px] bg-slate-300 my-1.5" />
            <div className="text-[11px] font-medium text-slate-500">{stops}</div>
          </div>

          <div className="text-right">
            <div className="text-xl font-black text-slate-900 leading-tight">{arrTime}</div>
            <div className="text-xs font-semibold text-slate-500 mt-0.5">{flight?.destination || toCode}</div>
          </div>
        </div>

        <div className="lg:col-span-3 flex flex-col lg:items-end justify-between gap-2 border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-4">
          <div className="flex lg:flex-col items-center lg:items-end justify-between w-full gap-2">
            <div className="text-xl font-black text-slate-900">
              ₹ {fare.toLocaleString("en-IN")}
            </div>
            <button
              type="button"
              onClick={() => onSelect && onSelect(flight)}
              className="px-4 py-2 rounded-lg border-2 border-sky-600 text-sky-700 hover:bg-sky-600 hover:text-white text-xs font-black tracking-wide uppercase transition cursor-pointer"
            >
              VIEW PRICES
            </button>
          </div>
          <div className="text-xs font-bold text-emerald-700 truncate max-w-full">
            Flat 10% OFF on select bank cards*
          </div>
        </div>
      </div>

      {openDetails && (
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <span>Cabin: {flight?.cabin || "Economy"} · Baggage: 15kg Check-in + 7kg Cabin</span>
          <span className="font-semibold text-slate-800">DGCA Delay & Refund Protection Eligible</span>
        </div>
      )}

      <div className="px-4 py-2 bg-sky-50/80 border-t border-sky-100 flex items-center justify-between text-xs font-bold text-sky-900">
        <span>Lock this price @ ₹ {flight?.lock_price || meta.lockFee}</span>
        <span>Instant Fare Hold -&gt;</span>
      </div>
    </div>
  );
}

function useAnimatedNumber(targetValue, durationMs = 240) {
  const [displayValue, setDisplayValue] = useState(Number(targetValue) || 0);
  useEffect(() => {
    const nextTarget = Number(targetValue) || 0;
    const startVal = displayValue;
    if (startVal === nextTarget) return;
    let rafId = null;
    const startTime = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(startVal + (nextTarget - startVal) * eased));
      if (progress < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [targetValue]);
  return displayValue;
}

function SmartFareInnerApp() {
  const [origin, setOrigin] = React.useState("BLR");
  const [destination, setDestination] = React.useState("DEL");
  const [autoOpenTo, setAutoOpenTo] = React.useState(false);
  const [swapSpin, setSwapSpin] = React.useState(false);
  const [meta, setMeta] = useState(FALLBACK_META);
  const [activeTab, setActiveTab] = useState("search");
  const [fareMode, setFareMode] = useState("regular");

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

  const [searchForm, setSearchForm] = useState({
    source_city: "Bangalore",
    destination_city: "Delhi",
    departure_time: "Morning",
    arrival_time: "Evening",
    travel_class: "Economy",
    days_left: 15,
    airline_filter: "ALL",
    max_stops: "",
  });

  const [flights, setFlights] = useState([]);
  const [trajectory, setTrajectory] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  const [selectedFlight, setSelectedFlight] = useState(null);
  const [fareType, setFareType] = useState("Regular");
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
  const [fareHistoryOpen, setFareHistoryOpen] = useState(false);
  const closeFareHistory = useCallback(() => setFareHistoryOpen(false), []);
  const [passengerForm, setPassengerForm] = useState({ passenger_name: "", passenger_email: "" });
  const [bookingStatus, setBookingStatus] = useState("");
  const [bookings, setBookings] = useState([]);

  const [tripType, setTripType] = useState("one_way");
  const [departureDate, setDepartureDate] = useState(() => addDaysIso(7));
  const [returnDate, setReturnDate] = useState(() => addDaysIso(12));
  const [showSigninModal, setShowSigninModal] = useState(() => !localStorage.getItem("smartfare_token"));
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
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const computedDaysLeft = calcDaysLeft(departureDate);
  const [dgcaScenario, setDgcaScenario] = useState("delay");
  const [delayHours, setDelayHours] = useState(4);
  const [dgcaInfo, setDgcaInfo] = useState(null);

  useEffect(() => {
    apiRequest("/api/meta")
      .then((d) => {
        if (d && d.options) setMeta(d);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    apiRequest("/api/dgca/guidance?scenario=" + encodeURIComponent(dgcaScenario) + "&delay_hours=" + delayHours)
      .then(setDgcaInfo)
      .catch(() => {});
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
    }
  }, [token]);

  async function fetchBookings(t) {
    try {
      const d = await apiRequest("/api/bookings", { token: t });
      setBookings(d.bookings || []);
    } catch {
      setBookings([]);
    }
  }

  async function runSearch(customForm) {
    const f = customForm || searchForm;
    setSearchError("");
    setSearching(true);
    try {
      const d = await apiRequest("/api/flights/search", {
        method: "POST",
        body: {
          ...f,
          days_left: Number(f.days_left || computedDaysLeft),
          max_stops: f.max_stops === "" ? null : Number(f.max_stops),
        },
      });
      setFlights(d.flights || []);
      setTrajectory(d.fare_trajectory || []);
    } catch (err) {
      setSearchError(err.message);
    } finally {
      setSearching(false);
    }
  }

  function applyFareMode(mode) {
    setFareMode(mode.id);
    const updated = {
      ...searchForm,
      days_left: mode.days,
      max_stops: mode.stops,
      travel_class: mode.travelClass,
    };
    setSearchForm(updated);
    runSearch(updated);
  }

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
          days_left: selectedFlight.days_left,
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
        smsText: "SmartFare SMS: Booking " + created.pnr + " confirmed for " + departureDate + " (" + selectedFlight.source_city + " to " + selectedFlight.destination_city + "). Reach airport 2.5 hrs early. Airport Procedures PDF: " + pdfUrl,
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
    try {
      await apiRequest("/api/bookings/" + encodeURIComponent(pnr) + "/cancel", { method: "PATCH", token });
      await fetchBookings(token);
    } catch (err) {
      alert(err.message);
    }
  }

  const opts = meta.options || FALLBACK_META.options;
  const activeOrigin = typeof origin === "string" && origin.trim() ? origin.trim() : "BLR";
  const activeDestination = typeof destination === "string" && destination.trim() ? destination.trim() : "DEL";
  const activeCabin = searchForm?.travel_class || "Economy";
  const outboundAirline =
    searchForm?.airline_filter && searchForm.airline_filter !== "ALL" ? searchForm.airline_filter : "6E";
  const passengers = Math.max(1, Number(adults || 0) + Number(childrenPax || 0) + Number(infantsPax || 0));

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
    const todayIso = new Date().toISOString().slice(0, 10);
    if (departureDate && departureDate < todayIso) {
      return "Past departure dates are not allowed.";
    }
    return "";
  })();

  const liveRoundTrip = computeRoundTripFare({
    origin: activeOrigin,
    destination: activeDestination,
    departureDate,
    returnDate,
    cabin: activeCabin,
    fareType,
    adults: Math.max(0, Number(adults) || 0),
    children: Math.max(0, Number(childrenPax) || 0),
    infants: Math.max(0, Number(infantsPax) || 0),
    outAirline: outboundAirline,
    retAirline: "AI",
  });

  const liveOneWay = calculateFare({
    origin: activeOrigin,
    destination: activeDestination,
    date: departureDate,
    cabin: activeCabin,
    fareType,
    adults: Math.max(1, Number(adults) || 1),
    children: Math.max(0, Number(childrenPax) || 0),
    infants: Math.max(0, Number(infantsPax) || 0),
    airlineId: outboundAirline,
  });

  const enrichedFlights = (Array.isArray(flights) ? flights : []).map((f) => {
    const legCalc = calculateFare({
      origin: f.source_city || activeOrigin,
      destination: f.destination_city || activeDestination,
      date: departureDate,
      cabin: f.class || activeCabin,
      fareType,
      adults: Math.max(1, Number(adults) || 1),
      children: Math.max(0, Number(childrenPax) || 0),
      infants: Math.max(0, Number(infantsPax) || 0),
      airlineId: f.airline || "6E",
    });
    return { ...f, predicted_fare_inr: legCalc.total, per_adult_inr: legCalc.perAdult, fare_breakdown: legCalc.breakdown };
  });

  const selectedAirlineFilter = searchForm?.airline_filter || "ALL";
  const matchingOneWayFares = enrichedFlights
    .filter((flight) => {
      const routeMatches =
        normalizeAirportCode(flight.source_city || activeOrigin) === activeOrigin &&
        normalizeAirportCode(flight.destination_city || activeDestination) === activeDestination;
      const airlineMatches =
        selectedAirlineFilter === "ALL" ||
        normalizeAirlineName(flight.airline) === normalizeAirlineName(selectedAirlineFilter);
      return routeMatches && airlineMatches;
    })
    .map((flight) => ({ flight, fare: Number(flight.predicted_fare_inr) }))
    .filter((item) => Number.isFinite(item.fare));
  const lowestMatchingOneWay = matchingOneWayFares.reduce(
    (lowest, current) => (lowest === null || current.fare < lowest.fare ? current : lowest),
    null,
  );
  const liveOneWayFare = lowestMatchingOneWay ? lowestMatchingOneWay.fare : liveOneWay.total;
  const liveOneWayFareLabel =
    lowestMatchingOneWay ? "Lowest matching one-way fare" : "Current live one-way fare";
  const trendOutboundAirline =
    tripType === "one_way" && selectedAirlineFilter === "ALL"
      ? lowestMatchingOneWay?.flight.airline || outboundAirline
      : outboundAirline;
  const currentFareForHistory = tripType === "round_trip" ? liveRoundTrip.total : liveOneWayFare;

  const fareHistoryPoints = useMemo(() => {
    if (!shiftIsoDate(departureDate, 0)) return [];

    return FARE_HISTORY_WINDOWS.map(({ offset, label }) => {
      const trendDepartureDate = shiftIsoDate(departureDate, offset);
      if (!trendDepartureDate) return null;

      let fare;
      if (offset === 0) {
        fare = currentFareForHistory;
      } else if (tripType === "round_trip") {
        const trendReturnDate =
          shiftIsoDate(returnDate || departureDate, offset) || trendDepartureDate;
        fare = computeRoundTripFare({
          origin: activeOrigin,
          destination: activeDestination,
          departureDate: trendDepartureDate,
          returnDate: trendReturnDate,
          cabin: activeCabin,
          fareType,
          adults: Math.max(0, Number(adults) || 0),
          children: Math.max(0, Number(childrenPax) || 0),
          infants: Math.max(0, Number(infantsPax) || 0),
          outAirline: trendOutboundAirline,
          retAirline: "AI",
        }).total;
      } else {
        fare = calculateFare({
          origin: activeOrigin,
          destination: activeDestination,
          date: trendDepartureDate,
          cabin: activeCabin,
          fareType,
          adults: Math.max(1, Number(adults) || 1),
          children: Math.max(0, Number(childrenPax) || 0),
          infants: Math.max(0, Number(infantsPax) || 0),
          airlineId: trendOutboundAirline,
        }).total;
      }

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
    returnDate,
    trendOutboundAirline,
    tripType,
  ]);

  const inputSignature = JSON.stringify({
    o: activeOrigin,
    d: activeDestination,
    dep: departureDate,
    ret: returnDate,
    cabin: activeCabin,
    fareType,
    outboundAirline,
    adults,
    childrenPax,
    infantsPax,
  });

  useEffect(() => {
    if (!fareLockRecord) return;
    if (Date.now() >= fareLockRecord.expiresAt) {
      localStorage.removeItem("smartfare_locked_fare_v1");
      setFareLockRecord(null);
      setFareNotice("Price lock expired after 15 minutes.");
      return;
    }
    if (fareLockRecord.signature && fareLockRecord.signature !== inputSignature) {
      localStorage.removeItem("smartfare_locked_fare_v1");
      setFareLockRecord(null);
      setFareNotice("Search changed, lock released");
    }
  }, [nowTick, inputSignature, fareLockRecord?.expiresAt, fareLockRecord?.signature]);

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
      localStorage.removeItem("smartfare_locked_fare_v1");
      setFareLockRecord(null);
      setFareNotice("Price lock released.");
      return;
    }
    const record = {
      signature: inputSignature,
      lockedAt: Date.now(),
      expiresAt: Date.now() + 15 * 60 * 1000,
      snapshot: {
        origin: activeOrigin,
        destination: activeDestination,
        perAdult: liveRoundTrip.perAdult,
        total: liveRoundTrip.total,
        base: liveRoundTrip.base,
        taxes: liveRoundTrip.taxes,
        fuelSurcharge: liveRoundTrip.fuelSurcharge,
        convenienceFee: liveRoundTrip.convenienceFee,
        breakdown: liveRoundTrip.breakdown,
      },
    };
    localStorage.setItem("smartfare_locked_fare_v1", JSON.stringify(record));
    setFareLockRecord(record);
    setFareNotice("");
  };

  const animatedPerAdult = useAnimatedNumber(priceLocked ? fareLockRecord.snapshot.perAdult : liveRoundTrip.perAdult);
  const animatedTotal = useAnimatedNumber(priceLocked ? fareLockRecord.snapshot.total : liveRoundTrip.total);

  const lowestFare = enrichedFlights.length > 0 ? Math.min(...enrichedFlights.map((x) => Number(x.predicted_fare_inr))) : null;
  const navCls = (t) =>
    "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition flex items-center gap-1.5 cursor-pointer " +
    (activeTab === t ? "bg-sky-600 text-white shadow-sm" : "text-slate-700 hover:bg-slate-100");

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 text-slate-900">
      {/* Classic Light Topbar + Minimal Aviation Hero */}
      <header className="sf-header bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="sf-header-inner max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={() => setActiveTab("search")} className="sf-brand flex items-center gap-2.5 cursor-pointer">
            <div className="bg-gradient-to-br from-sky-600 to-blue-700 text-white p-2 rounded-xl shadow-xs">
              <Plane className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-black tracking-tight text-slate-900">SmartFare</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                  INR • ML Fare
                </span>
              </div>
              <p className="text-[11px] text-slate-500">Flight Fare Intelligence & DGCA Assistant</p>
            </div>
          </button>

          <nav className="sf-nav flex flex-wrap items-center gap-1.5" aria-label="Main navigation">
            <button onClick={() => setActiveTab("search")} className={navCls("search")}>
              <Plane className="w-4 h-4" />
              Flights
            </button>
            <button onClick={() => setActiveTab("dgca")} className={navCls("dgca")}>
              <Scale className="w-4 h-4" />
              DGCA Rights
            </button>
            <button onClick={() => setActiveTab("bookings")} className={navCls("bookings")}>
              <Ticket className="w-4 h-4" />
              My Trips ({bookings.length})
            </button>
            <button
              type="button"
              onClick={() => setFareAlertsOpen(true)}
              aria-haspopup="dialog"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
            >
              <BellRing className="h-4 w-4" />
              Price Alerts
            </button>
            <button
              type="button"
              onClick={() => setFareHistoryOpen(true)}
              aria-haspopup="dialog"
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900 transition hover:bg-sky-100"
            >
              <TrendingUp className="h-4 w-4" />
              Fare Trends
            </button>

            {user ? (
              <button
                onClick={handleLogout}
                className="ml-1 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                {user.name.split(" ")[0]}
              </button>
            ) : (
              <button
                onClick={() => setActiveTab("auth")}
                className="ml-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-sky-700 text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                Sign In
              </button>
            )}
          </nav>
        </div>
      </header>

      <section className="hero-aviation sf-hero text-white pb-24 pt-9">
        <div className="max-w-6xl mx-auto px-4 sf-hero-layout">
          <div className="sf-hero-copy">
            <div className="sf-hero-badge inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-semibold text-sky-100 mb-3">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              Trusted fare estimates · Clear fees · Flexible search
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight max-w-2xl">
              Your next trip, planned with confidence.
            </h1>
            <p className="text-sm text-slate-200 mt-1.5 max-w-xl">
              Compare route options, understand the fare, and keep your travel plans in one place.
            </p>
          </div>
          <div className="sf-hero-route-card" aria-hidden="true">
            <div className="sf-route-endpoint">
              <span>FROM</span>
              <strong>{activeOrigin}</strong>
            </div>
            <div className="sf-hero-flight-path">
              <span className="sf-hero-flight-line" />
              <Plane className="sf-hero-plane h-5 w-5" />
            </div>
            <div className="sf-route-endpoint">
              <span>TO</span>
              <strong>{activeDestination}</strong>
            </div>
            <span className="sf-route-caption">Round trip fares updated as you plan</span>
          </div>
        </div>
      </section>

      <main className="sf-main max-w-6xl w-full mx-auto px-4 -mt-16 flex-1 space-y-8 pb-36 sm:pb-32">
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
            {/* Classic Search Widget with Fare Mode Pills */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runSearch();
              }}
              className="sf-search-form bg-white rounded-3xl shadow-xl border border-slate-200 p-5 sm:p-6 space-y-5"
            >
              <div className="sf-form-heading">
                <div>
                  <span className="sf-eyebrow">Plan your journey</span>
                  <h2>Search flights</h2>
                </div>
                <span className="sf-fare-engine-status">
                  <span className="sf-status-dot" />
                  Live fare estimate
                </span>
              </div>
              {/* One Way / Round Trip + Departure & Return Dates */}
              <div className="sf-search-date-row flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="sf-trip-toggle inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setTripType("one_way")}
                    className={"px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer " + (tripType === "one_way" ? "bg-sky-600 text-white shadow-2xs" : "text-slate-700")}
                  >
                    One Way
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTripType("round_trip");
                      if (returnDate <= departureDate) setReturnDate(addDaysIso(computedDaysLeft + 4));
                    }}
                    className={"px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer " + (tripType === "round_trip" ? "bg-sky-600 text-white shadow-2xs" : "text-slate-700")}
                  >
                    Round Trip
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                    <span>Departure</span>
                    <input
                      type="date"
                      min={TODAY_ISO}
                      value={departureDate}
                      onChange={(e) => {
                        const dVal = e.target.value || TODAY_ISO;
                        setDepartureDate(dVal);
                        const dl = calcDaysLeft(dVal);
                        setSearchForm((prev) => ({ ...prev, days_left: dl }));
                        if (returnDate < dVal) setReturnDate(dVal);
                      }}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-extrabold bg-slate-50"
                    />
                  </label>

                  <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                    <span>Return</span>
                    <input
                      type="date"
                      min={departureDate}
                      disabled={tripType !== "round_trip"}
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                      className={"rounded-xl border px-2.5 py-1.5 text-xs font-extrabold " + (tripType === "round_trip" ? "border-slate-300 bg-slate-50" : "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed")}
                    />
                  </label>

                  <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-extrabold">
                    Departure in {computedDaysLeft} {computedDaysLeft === 1 ? "day" : "days"}
                  </span>
                </div>
              </div>

              {/* Fare Mode Pills */}
              <div className="sf-fare-mode-list flex flex-wrap items-center gap-2">
                {FARE_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={fareMode === m.id}
                    onClick={() => applyFareMode(m)}
                    className={"sf-fare-mode-button " +
                      "px-3.5 py-2 rounded-xl border text-left transition cursor-pointer " +
                      (fareMode === m.id
                        ? "bg-sky-50 border-sky-500 text-sky-950 shadow-2xs"
                        : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100")
                    }
                  >
                    <div className="text-xs font-extrabold">{m.label}</div>
                    <div className="text-[10px] text-slate-500">{m.sub}</div>
                  </button>
                ))}
              </div>

              {/* Main Search Inputs */}
              <div className="sf-route-fields">
                <div className="sf-route-pair">
                  <div className="sf-field-group">
                    <label className="sf-field-label">From</label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-sky-600 absolute left-3 top-3" />
                      <AirportCombobox
                        label="FROM"
                        value={origin}
                        blockedIata={destination}
                        onChange={(code) => setOrigin(code)}
                        onSelectComplete={() => setAutoOpenTo(true)}
                        onFocusNext={() => setAutoOpenTo(true)}
                      />
                    </div>
                  </div>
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
                    }}
                    title="Swap origin and destination"
                    aria-label="Swap origin and destination"
                    className="sf-swap-button rounded-full bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-sky-700 border border-slate-200 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>
                  <div className="sf-field-group">
                    <label className="sf-field-label">To</label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-rose-500 absolute left-3 top-3" />
                      <AirportCombobox
                        label="TO"
                        value={destination}
                        blockedIata={origin}
                        autoOpen={autoOpenTo}
                        onChange={(code) => {
                          setDestination(code);
                          setAutoOpenTo(false);
                        }}
                        onSelectComplete={() => setAutoOpenTo(false)}
                      />
                    </div>
                  </div>
                </div>

                <div className="sf-travel-fields">
                  <label className="sf-field-group">
                    <span className="sf-field-label">Cabin class</span>
                    <select
                      value={searchForm.travel_class}
                      onChange={(e) => setSearchForm({ ...searchForm, travel_class: e.target.value })}
                      className="sf-form-control w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-bold bg-slate-50"
                    >
                      {opts.classes.map((cl) => (
                        <option key={cl} value={cl}>
                          {cl}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="sf-field-group">
                    <span className="sf-field-label">Days before departure</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={searchForm.days_left}
                      onChange={(e) => setSearchForm({ ...searchForm, days_left: e.target.value })}
                      className="sf-form-control w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-extrabold bg-slate-50"
                    />
                  </label>
                </div>
              </div>

              {/* Filters + Search CTA */}
              <div className="sf-search-controls pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="sf-search-filters flex flex-wrap gap-2">
                  <select
                    value={searchForm.departure_time}
                    onChange={(e) => setSearchForm({ ...searchForm, departure_time: e.target.value })}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold bg-slate-50"
                  >
                    {opts.departure_times.map((t) => (
                      <option key={t} value={t}>
                        Dep: {t.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                  <select
                    value={searchForm.airline_filter}
                    onChange={(e) => setSearchForm({ ...searchForm, airline_filter: e.target.value })}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold bg-slate-50"
                  >
                    <option value="ALL">All Airlines</option>
                    {opts.airlines.map((a) => (
                      <option key={a} value={a}>
                        {a.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                  <select
                    value={searchForm.max_stops}
                    onChange={(e) => setSearchForm({ ...searchForm, max_stops: e.target.value })}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold bg-slate-50"
                  >
                    <option value="">Any Stops</option>
                    <option value="0">Non-stop</option>
                    <option value="1">Up to 1 Stop</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={searching}
                  className="sf-primary-action inline-flex items-center gap-2 bg-gradient-to-r from-sky-600 to-blue-700 hover:from-sky-500 hover:to-blue-600 text-white font-extrabold py-3 px-7 rounded-2xl shadow-md cursor-pointer"
                >
                  <Plane className={searching ? "w-4 h-4 animate-bounce" : "w-4 h-4"} />
                  {searching ? "Fetching your flights..." : "SEARCH FLIGHTS"}
                </button>
              </div>
            </form>

            {searchError && (
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
                {searchError}
              </div>
            )}

            {/* Fare Trajectory Chart */}
            {trajectory.length > 0 && (
              <div className="sf-chart-card bg-white p-6 rounded-3xl shadow-xs border border-slate-200">
                <div className="flex items-center gap-2 mb-3">
                  <TrendingUp className="w-5 h-5 text-sky-600" />
                  <h3 className="text-base font-extrabold">
                    Fare Trajectory ({searchForm.source_city} to {searchForm.destination_city})
                  </h3>
                </div>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trajectory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="days_left" tickFormatter={(d) => d + "d"} stroke="#64748b" fontSize={12} />
                      <YAxis tickFormatter={(v) => "Rs." + v} stroke="#64748b" fontSize={12} width={76} />
                      <Tooltip formatter={(val) => ["Rs." + Number(val).toLocaleString("en-IN"), "Predicted Fare"]} />
                      <Area type="monotone" dataKey="predicted_fare_inr" stroke="#0284c7" strokeWidth={2.5} fill="#bae6fd" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Flight Search Results */}
            {flights.length > 0 && (
              <div className="sf-results-list space-y-3">
                <div className="sf-results-heading flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="sf-eyebrow">Your options</span>
                    <h3 className="text-lg font-extrabold">Predicted Flights ({flights.length})</h3>
                  </div>
                  <span className="text-xs text-amber-900 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
                    Disruption risk scores are illustrative/assumed unless real DGCA data is supplied.
                  </span>
                </div>
                {flights.map((f) => {
                  const safeAirline = String(f?.airline || "Flight"); const b = (typeof AIRLINE_BADGE !== "undefined" && AIRLINE_BADGE[safeAirline]) || { code: safeAirline.slice(0, 2).toUpperCase(), bg: "bg-slate-800" };
                  return (
                    <div
                      key={f.flight_id}
                      className="sf-flight-card bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3">
                        <AirlineBrandLogo airline={f.airline} />
                        <div>
                          <div className="font-extrabold text-slate-900">
                            {f.airline.replace("_", " ")}{" "}
                            {lowestFare === Number(f.predicted_fare_inr) && (
                              <span className="ml-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                Best Fare
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 font-mono">
                            {f.flight_id} • {f.travel_class}
                          </div>
                        </div>
                      </div>

                      <div className="text-sm font-bold text-slate-700 flex items-center gap-2">
                        <span>{f.source_city}</span>
                        <span className="text-sky-600">---&gt;</span>
                        <span>{f.destination_city}</span>
                        <span className="text-xs text-slate-400 font-normal">
                          • {f.stops_num === 0 ? "Non-stop" : f.stops_num + " stop"} • <Clock className="w-3 h-3 inline" />{" "}
                          {f.duration_hrs}h
                        </span>
                      </div>

                      <div className="space-y-1">
                        <RiskBadge
                          level={f.disruption?.risk_level || "Moderate"}
                          score={f.disruption?.disruption_risk_score ?? 0.22}
                        />
                        <div className="text-[11px] text-slate-400">
                          Illustrative delay ~{f.disruption?.avg_delay_mins_illustrative ?? 25}m • Cancel{" "}
                          {f.disruption?.cancel_rate_pct_illustrative ?? 1.8}%
                        </div>
                      </div>

                      <div className="flex items-center justify-between lg:justify-end gap-4">
                        <div className="sf-flight-price text-xl font-black text-slate-900">
                          Rs.{Number(f.predicted_fare_inr).toLocaleString("en-IN")}
                        </div>
                        <button
                          onClick={() => {
                            setSelectedFlight(f);
                            setBookingStatus("");
                          }}
                          className="sf-secondary-action px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-sky-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Book Now
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {/* Popular Places and Routes Cards */}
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
                      const u = { ...searchForm, source_city: r.from, destination_city: r.to, days_left: r.days, max_stops: r.stops };
                      setSearchForm(u);
                      runSearch(u);
                    }}
                    className="sf-route-card rounded-2xl border border-slate-200 bg-slate-50 hover:bg-sky-50/60 hover:border-sky-300 p-4 transition cursor-pointer flex items-center justify-between gap-4 text-left w-full"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={DESTINATION_MEDIA[r.to] || DESTINATION_MEDIA.Goa}
                        alt={r.to}
                        className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200"
                      />
                      <div className="space-y-1">
                        <span className="inline-block text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800">{r.tag}</span>
                        <div className="text-base font-black text-slate-900">{r.from} &rarr; {r.to}</div>
                        <p className="text-xs text-slate-600">{r.note}</p>
                      </div>
                    </div>
                    <span className="shrink-0 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">View Flights</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Colorful Offers & Fare Highlights Strip */}
            <section className="sf-offer-section bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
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
                        <span className={"text-[10px] font-extrabold px-2.5 py-0.5 rounded-full " + o.badgeCls}>
                          {o.badge}
                        </span>
                        <span className="text-[10px] font-mono font-bold text-slate-500">{o.code}</span>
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
                            days_left: o.action.days,
                            max_stops: o.action.stops,
                            travel_class: o.action.travelClass,
                          };
                          setSearchForm(u);
                          runSearch(u);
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

        {activeTab === "dgca" && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-5">
            <h2 className="text-xl font-extrabold flex items-center gap-2">
              <Scale className="w-5 h-5 text-sky-600" />
              DGCA Passenger Rights Assistant
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <select
                value={dgcaScenario}
                onChange={(e) => setDgcaScenario(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold bg-white"
              >
                <option value="delay">Flight Delay</option>
                <option value="cancellation">Flight Cancellation</option>
                <option value="denied_boarding">Denied Boarding (Overbooking)</option>
              </select>
              <input
                type="number"
                min={0}
                max={48}
                step={0.5}
                value={delayHours}
                onChange={(e) => setDelayHours(Number(e.target.value))}
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold"
              />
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
            <h2 className="text-xl font-extrabold">My Trips</h2>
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
                      {b.source_city} to {b.destination_city} •{" "}
                      <span className="text-sky-700">Rs.{Number(b.predicted_fare_inr).toLocaleString("en-IN")}</span>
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
                          onClick={() => downloadBookingPdf(b.pnr, token)}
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
            <ShowcaseAdsStrip onPick={() => { const el = document.getElementById("popular-routes"); if (el) el.scrollIntoView({ behavior: "smooth" }); }} />
            <div className="sf-support-grid grid grid-cols-1 xl:grid-cols-12 gap-5 items-start my-5">
              <div className="xl:col-span-4">
                <SmartFiltersSidebar fromCity={typeof origin === "string" && origin ? origin : "New Delhi"} toCity={typeof destination === "string" && destination ? destination : "Mumbai"} />
              </div>
              <div className="sf-comparison-column xl:col-span-8">
                <RoundTripComparisonBoard
        fromCode={typeof origin === "string" && origin ? origin : "DEL"}
        toCode={typeof destination === "string" && destination ? destination : "BOM"}
        departDate={typeof departureDate === "string" && departureDate ? departureDate : "2026-12-08"}
        returnDate={typeof returnDate === "string" && returnDate ? returnDate : "2026-12-09"}
        paxCount={typeof passengers === "number" ? passengers : 1}
        fareType={typeof fareType === "string" ? fareType : "Regular"}
        flights={enrichedFlights}
                />
                <div className="sf-price-intelligence mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-sky-600">
                  SmartFare Price Intelligence
                </p>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Round-Trip Combo ({activeOrigin} &harr; {activeDestination}) &bull; Rs.{liveRoundTrip.perAdult.toLocaleString("en-IN")}/adult &bull; Total Rs.{liveRoundTrip.total.toLocaleString("en-IN")}
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">
                  Base Rs.{liveRoundTrip.base.toLocaleString("en-IN")} + GST Rs.{liveRoundTrip.taxes.toLocaleString("en-IN")} + Fuel &amp; Fees Rs.{(liveRoundTrip.fuelSurcharge + liveRoundTrip.convenienceFee).toLocaleString("en-IN")} ({activeCabin}, {fareType}).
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
              </div>
            </div>
            <FAQSection />
          </section>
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
      {priceLocked && !fareValidationError && (
        <div className="sf-price-lock-notice fixed right-4 sm:right-6 z-40 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 shadow-xl text-xs text-emerald-950 flex items-center gap-2.5" role="status" aria-live="polite">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <div>
            <p className="font-extrabold">Fare Locked ({formattedLockTimer}) &bull; Rs.{animatedTotal.toLocaleString("en-IN")}</p>
            <p className="text-[11px] text-emerald-800">
              {activeOrigin} &harr; {activeDestination} &bull; Auto-releases if inputs change
            </p>
          </div>
        </div>
      )}
      {/* Bottom Sticky Round-Trip Combo Bar */}
      <div className="sf-sticky-bar fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur shadow-2xl" role="region" aria-label="Current round-trip fare">
        <div className="sf-sticky-content max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-sky-50 text-sky-700 border border-sky-200 px-2.5 py-1 text-xs font-extrabold">
              ROUND-TRIP COMBO
            </span>
            <div>
              <p className="sf-sticky-total text-xs sm:text-sm font-extrabold text-slate-900">
                <span className="sf-sticky-route">{activeOrigin} &harr; {activeDestination}</span>
                <span className="sf-sticky-per-adult">Rs.{animatedPerAdult.toLocaleString("en-IN")}/adult</span>
                <span className="sf-sticky-grand-total">Total Rs.{animatedTotal.toLocaleString("en-IN")}</span>
              </p>
              <p className="text-[11px] text-slate-600">
                {passengers} Pax ({fareType}, {activeCabin}) &bull; Depart: {departureDate || "2026-12-08"} &bull; Return: {returnDate || "2026-12-09"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleTogglePriceLock}
              aria-pressed={priceLocked}
              className={
                priceLocked
                  ? "rounded-xl border border-emerald-400 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-4 py-2.5 text-xs sm:text-sm shadow cursor-pointer transition"
                  : "rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold px-4 py-2.5 text-xs sm:text-sm cursor-pointer transition"
              }
            >
              {priceLocked ? `PRICE LOCKED (${formattedLockTimer}) ✓` : "LOCK PRICE"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (fareValidationError) {
                  setFareNotice(fareValidationError);
                  return;
                }
                const snap = priceLocked && fareLockRecord?.snapshot ? fareLockRecord.snapshot : liveRoundTrip;
                setSelectedFlight({
                  airline: "SmartFare_RoundTrip",
                  source_city: activeOrigin,
                  destination_city: activeDestination,
                  predicted_fare_inr: snap.total,
                  per_adult_inr: snap.perAdult,
                  base_inr: snap.base,
                  taxes_inr: snap.taxes,
                  fuel_surcharge_inr: snap.fuelSurcharge,
                  convenience_fee_inr: snap.convenienceFee,
                  breakdown: snap.breakdown,
                });
              }}
              className="sf-book-now rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold px-5 py-2.5 text-xs sm:text-sm shadow cursor-pointer"
            >
              BOOK NOW
            </button>
          </div>
        </div>
      </div>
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
                {selectedFlight.airline.replace("_", " ")} &bull; {selectedFlight.source_city} to{" "}
                {selectedFlight.destination_city} &bull; Rs.{Number(selectedFlight.predicted_fare_inr || liveRoundTrip.total).toLocaleString("en-IN")}
              </h3>
              <button type="button" aria-label="Close booking details" onClick={() => setSelectedFlight(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
              <div className="flex justify-between text-slate-600">
                <span>Per Adult Fare</span>
                <span className="font-semibold text-slate-900">Rs.{Number(selectedFlight.per_adult_inr || liveRoundTrip.perAdult).toLocaleString("en-IN")}</span>
              </div>
              {(Array.isArray(selectedFlight.breakdown) && selectedFlight.breakdown.length > 0 ? selectedFlight.breakdown : liveRoundTrip.breakdown).map((row) => (
                <div key={row.label} className="flex justify-between text-slate-600">
                  <span>{row.label}</span>
                  <span className="font-semibold text-slate-800">Rs.{Number(row.amount || 0).toLocaleString("en-IN")}</span>
                </div>
              ))}
              <div className="border-t border-slate-200 pt-1.5 flex justify-between font-extrabold text-sm text-slate-900">
                <span>Grand Total ({passengers} Pax)</span>
                <span>Rs.{Number(selectedFlight.predicted_fare_inr || liveRoundTrip.total).toLocaleString("en-IN")}</span>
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

      <footer className="bg-slate-900 text-slate-400 text-xs py-5 px-4 mt-auto">
        <div className="max-w-6xl mx-auto flex flex-wrap justify-between gap-2">
          <span>SmartFare • ML model trained on 2022 flight dataset</span>
          <span>Disruption scores are illustrative/assumed • DGCA guidance is educational only</span>
        </div>
      </footer>
      <FareAlertPanel
        open={fareAlertsOpen}
        onOpenChange={setFareAlertsOpen}
        origin={activeOrigin}
        destination={activeDestination}
        airline={searchForm?.airline_filter || "ALL"}
        tripType={tripType}
        currentFare={tripType === "round_trip" ? liveRoundTrip.total : liveOneWayFare}
        currentFareLabel={tripType === "round_trip" ? "Current round-trip total" : liveOneWayFareLabel}
      />
      <FareHistoryModal
        open={fareHistoryOpen}
        onClose={closeFareHistory}
        points={fareHistoryPoints}
        origin={activeOrigin}
        destination={activeDestination}
        airline={searchForm?.airline_filter || "ALL"}
        tripType={tripType}
        cabin={activeCabin}
        fareType={fareType}
        currentFare={currentFareForHistory}
      />
      {showSigninModal && !user && (
        <div className="sf-modal-backdrop fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <section className="sf-modal-card bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4" role="dialog" aria-modal="true" aria-labelledby="signin-modal-title">
            <div className="flex items-center justify-between">
              <h3 id="signin-modal-title" className="text-lg font-black text-slate-900">Sign In to SmartFare</h3>
              <button
                type="button"
                onClick={() => setShowSigninModal(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Continue as Guest
              </button>
            </div>
            <p className="text-xs text-slate-600">Sign in to save trips, view PNRs, and receive instant SMS + Airport Procedures PDF alerts.</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowSigninModal(false);
                  setActiveTab("auth");
                }}
                className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Go to Sign In / Register
              </button>
              <button
                type="button"
                onClick={() => setShowSigninModal(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                Later
              </button>
            </div>
          </section>
        </div>
      )}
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
