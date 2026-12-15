import { Armchair, Check } from "lucide-react";
import ManifestImage from "../media/ManifestImage.jsx";
import useAssetManifest from "../media/useAssetManifest.js";
import { formatINR } from "../../fare/fareEngine.js";
import { CABIN_CARDS } from "./cabins.js";

export default function CabinFareCards({ fares, activeCabin, onSelect }) {
  const manifest = useAssetManifest();

  return (
    <section className="sf-cabin-section" aria-labelledby="sf-cabin-heading">
      <h2 id="sf-cabin-heading">Choose your cabin</h2>
      <div className="sf-cabin-list">
        {CABIN_CARDS.map(({ name, slug }) => {
          const active = name.toLowerCase() === String(activeCabin).toLowerCase();
          const asset = manifest.cabins.find((item) => item.slug === slug);
          const fare = fares[name];
          return (
            <button
              key={name}
              type="button"
              disabled={!Number.isFinite(fare)}
              aria-pressed={active}
              className={`sf-cabin-card${active ? " is-active" : ""}`}
              onClick={() => onSelect(name)}
            >
              <span className="sf-cabin-image">
                <ManifestImage
                  asset={asset}
                  alt=""
                  className="sf-cabin-image-asset"
                  fallback={<span className="sf-cabin-image-fallback"><Armchair aria-hidden="true" /></span>}
                />
              </span>
              <span className="sf-cabin-copy">
                <strong>{name}</strong>
                <span>{Number.isFinite(fare) ? `From ${formatINR(fare)} /adult` : "Fare unavailable"}</span>
              </span>
              {active && <span className="sf-cabin-check" aria-label="Selected"><Check aria-hidden="true" /></span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
