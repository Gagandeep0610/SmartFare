export const HOME_ROUTES = [
  { from: "BLR", to: "DEL" },
  { from: "DEL", to: "BOM" },
  { from: "BLR", to: "BOM" },
  { from: "HYD", to: "DEL" },
  { from: "MAA", to: "BLR" },
  { from: "CCU", to: "DEL" },
];

export const HOME_CITY_PARTNERS = [
  { from: "BLR", to: "DEL" },
  { from: "DEL", to: "BOM" },
  { from: "BOM", to: "BLR" },
  { from: "CCU", to: "DEL" },
  { from: "HYD", to: "DEL" },
  { from: "MAA", to: "BLR" },
];

export const HOME_HIGHLIGHTS = [
  {
    badge: "FARE INSIGHT",
    badgeTone: "amber",
    title: "Book Early to Beat Last-Minute Spikes",
    desc: "Review XGBoost forecast checkpoints from 45 days down to 1 day before departure.",
    code: "XGBOOST R2 .945 (2022)",
    cta: "Try 30d Window",
    action: { stops: "", travelClass: "Economy", daysAhead: 30 },
    tone: "primary",
  },
  {
    badge: "NON-STOP PICK",
    badgeTone: "blue",
    title: "Direct Flights With Lower Layover Time",
    desc: "Filter straight to 0-stop flights and compare estimated INR fares side by side.",
    code: "0-STOP FILTER",
    cta: "Filter Non-Stop",
    action: { stops: "0", travelClass: "Economy" },
    tone: "amber",
  },
  {
    badge: "PASSENGER SHIELD",
    badgeTone: "green",
    title: "Know Your DGCA Delay & Refund Rights",
    desc: "Check scenario-based guidance for delays, cancellations, and denied boarding.",
    code: "DGCA CHARTER",
    cta: "Open DGCA Guide",
    tab: "dgca",
    tone: "green",
  },
];
