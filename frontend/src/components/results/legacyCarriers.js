export function isLegacyCarrier(flight) {
  const airline = String(flight?.airline || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const flightId = String(flight?.flight_id || flight?.flight_number || "").toUpperCase();
  return airline === "gofirst" || airline === "vistara" || /^(G8|UK)-/.test(flightId);
}
