import { useState } from "react";

export default function ManifestImage({
  asset,
  alt = "",
  className = "",
  fallback = null,
  loading = "lazy",
  decoding = "async",
  fetchPriority = "auto",
  srcSet,
  sizes,
}) {
  const [failedSource, setFailedSource] = useState(null);

  if (!asset?.src || failedSource === asset.src) {
    return fallback;
  }

  return (
    <img
      key={asset.src}
      src={asset.src}
      srcSet={srcSet}
      sizes={sizes}
      alt={alt}
      width={asset.w || undefined}
      height={asset.h || undefined}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      className={className}
      onError={() => setFailedSource(asset.src)}
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth === 0 || event.currentTarget.naturalHeight === 0) {
          setFailedSource(asset.src);
        }
      }}
    />
  );
}
