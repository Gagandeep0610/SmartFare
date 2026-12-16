import { useEffect, useState } from "react";
import ManifestImage from "./ManifestImage.jsx";
import useAssetManifest from "./useAssetManifest.js";

function FlightPathArtwork() {
  return (
    <svg
      className="sf-hero-flight-path-art"
      viewBox="0 0 1200 380"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <path d="M-30 290C210 70 398 348 610 144S982 31 1230 208" />
      <path d="M-30 350C260 126 415 382 681 195S1001 111 1230 263" />
      <path d="M-20 220C180 28 430 245 600 93S1008 34 1218 150" />
      <circle cx="185" cy="170" r="3" />
      <circle cx="610" cy="144" r="3" />
      <circle cx="982" cy="72" r="3" />
      <circle cx="1030" cy="221" r="3" />
    </svg>
  );
}

export default function HeroBackground({ className = "" }) {
  const manifest = useAssetManifest();
  const heroes = manifest.hero || [];
  const [activeIndex, setActiveIndex] = useState(0);
  const [isVisible, setIsVisible] = useState(() => !document.hidden);
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreferences = () => {
      setIsVisible(!document.hidden);
      setReducedMotion(motionPreference.matches);
    };
    document.addEventListener("visibilitychange", updatePreferences);
    motionPreference.addEventListener("change", updatePreferences);
    return () => {
      document.removeEventListener("visibilitychange", updatePreferences);
      motionPreference.removeEventListener("change", updatePreferences);
    };
  }, []);

  useEffect(() => {
    if (heroes.length < 2 || !isVisible || reducedMotion) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % heroes.length);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [heroes.length, isVisible, reducedMotion]);

  return (
    <div className={`sf-hero-background ${className}`.trim()} aria-hidden="true">
      <div className="sf-hero-background-fallback">
        <FlightPathArtwork />
      </div>
      {heroes.map((hero, index) => {
        const srcSet = hero.src640 && hero.src960
          ? `${hero.src640} 640w, ${hero.src960} 960w, ${hero.src} ${hero.w}w`
          : undefined;
        return (
          <ManifestImage
            key={hero.slug || hero.src}
            asset={hero}
            alt=""
            className={`sf-hero-background-image${index === activeIndex ? " is-active" : ""}`}
            loading={index === 0 ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={index === 0 ? "high" : "auto"}
            srcSet={srcSet}
            sizes="100vw"
          />
        );
      })}
      <div className="sf-hero-background-overlay" />
    </div>
  );
}
