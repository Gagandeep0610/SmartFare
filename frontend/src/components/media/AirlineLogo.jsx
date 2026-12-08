import ManifestImage from "./ManifestImage.jsx";
import useAssetManifest from "./useAssetManifest.js";

const AIRLINE_SLUGS = Object.freeze({
  airasia: "air-asia",
  airindia: "air-india",
  airindiaexpress: "air-india-express",
  akasaair: "akasa-air",
  gofirst: "go-first",
  indigo: "indigo",
  spicejet: "spicejet",
  vistara: "vistara",
});

const AIRLINE_CODES = Object.freeze({
  "6E": "indigo",
  AI: "air-india",
  I5: "air-asia",
  IX: "air-india-express",
  G8: "go-first",
  QP: "akasa-air",
  SG: "spicejet",
  UK: "vistara",
});

const AIRLINE_INITIALS = Object.freeze({
  "air-asia": "AA",
  "air-india": "AI",
  "air-india-express": "IX",
  "akasa-air": "AK",
  "go-first": "GF",
  indigo: "6E",
  spicejet: "SJ",
  vistara: "UK",
});

const AIRLINE_COLORS = Object.freeze({
  "air-asia": "var(--primary-600)",
  "air-india": "var(--danger)",
  "air-india-express": "var(--amber)",
  "akasa-air": "var(--badge-beta)",
  "go-first": "var(--dark-2)",
  indigo: "var(--primary)",
  spicejet: "var(--danger)",
  vistara: "var(--ink)",
});

function normalizeAirlineSlug(airline) {
  const normalized = String(airline || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return AIRLINE_SLUGS[normalized] || null;
}

export default function AirlineLogo({
  airline,
  flightCode = "",
  size = "default",
  className = "",
}) {
  const manifest = useAssetManifest();
  const code = String(flightCode).match(/^([A-Z0-9]{2})-/i)?.[1]?.toUpperCase();
  const slug = normalizeAirlineSlug(airline) || AIRLINE_CODES[code] || null;
  const asset = manifest.airlines.find((entry) => entry.slug === slug);
  const airlineLabel = String(airline || slug || "Airline").replace(/_/g, " ");
  const initials = AIRLINE_INITIALS[slug] || code || "SF";
  const fallback = (
    <span
      className={`sf-airline-logo sf-airline-logo--${size} ${className}`.trim()}
      style={{ "--airline-logo-color": AIRLINE_COLORS[slug] || "var(--primary)" }}
      role="img"
      aria-label={`${airlineLabel} logo`}
    >
      <span aria-hidden="true">{initials}</span>
    </span>
  );

  return (
    <ManifestImage
      asset={asset}
      alt={`${airlineLabel} logo`}
      className={`sf-airline-logo sf-airline-logo--${size} ${className}`.trim()}
      fallback={fallback}
    />
  );
}
