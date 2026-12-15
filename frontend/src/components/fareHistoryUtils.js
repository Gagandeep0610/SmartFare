export function getAverageFare(points) {
  const fares = Array.isArray(points)
    ? points.map((point) => point?.fare).filter((fare) => Number.isFinite(fare) && fare > 0)
    : [];
  return fares.length > 0
    ? fares.reduce((total, fare) => total + fare, 0) / fares.length
    : null;
}
