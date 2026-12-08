import { INDIAN_AIRPORTS } from "../../js/data/airports.js";
import ManifestImage from "./ManifestImage.jsx";
import useAssetManifest from "./useAssetManifest.js";

export default function CityImage({ iata, className = "" }) {
  const manifest = useAssetManifest();
  const code = String(iata || "").toUpperCase();
  const city = INDIAN_AIRPORTS.find((airport) => airport.iata === code)?.city || code;
  const asset = manifest.cities.find((entry) => entry.slug === code.toLowerCase());
  const fallback = (
    <div
      className={`sf-city-image-fallback ${className}`.trim()}
      role="img"
      aria-label={city}
    >
      <span>{city}</span>
    </div>
  );

  return (
    <ManifestImage
      asset={asset}
      alt={city}
      className={`sf-city-image ${className}`.trim()}
      fallback={fallback}
    />
  );
}
