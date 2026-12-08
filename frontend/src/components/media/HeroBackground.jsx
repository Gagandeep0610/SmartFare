import ManifestImage from "./ManifestImage.jsx";
import useAssetManifest from "./useAssetManifest.js";

export default function HeroBackground({ slug, className = "" }) {
  const manifest = useAssetManifest();
  const heroes = manifest.hero;
  const requestedSlug = String(slug || "").toLowerCase();
  const hero = heroes.find((entry) => entry.slug === requestedSlug) || heroes[0];
  const fallback = (
    <div className="sf-hero-background-fallback" aria-hidden="true" />
  );
  const srcSet = hero?.src960
    ? `${hero.src960} 960w, ${hero.src} 1920w`
    : undefined;

  return (
    <div className={`sf-hero-background ${className}`.trim()} aria-hidden="true">
      <ManifestImage
        asset={hero}
        alt=""
        className="sf-hero-background-image"
        fallback={fallback}
        loading="eager"
        decoding="async"
        srcSet={srcSet}
        sizes="100vw"
      />
      <div className="sf-hero-background-overlay" />
    </div>
  );
}
