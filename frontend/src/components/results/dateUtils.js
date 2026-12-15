import { getDaysUntilDeparture, getTripPricing } from "../../fare/fareEngine.js";

export function shiftIsoDate(dateString, offsetDays) {
  const date = new Date(`${dateString}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

export function formatShortDate(dateString) {
  const date = new Date(`${dateString}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function formatWeekdayDate(dateString) {
  const date = new Date(`${dateString}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function buildDatePairs({
  origin,
  destination,
  departureDate,
  returnDate,
  cabin,
  fareType,
  adults,
  children,
  infants,
  airlineFilter,
  outboundFlights,
  returnFlights,
}) {
  const departureDays = getDaysUntilDeparture(departureDate);
  const returnDays = getDaysUntilDeparture(returnDate);
  const latestOffset = 60 - returnDays;
  let firstOffset = Math.max(-3, -departureDays);
  if (firstOffset + 6 > latestOffset) firstOffset = latestOffset - 6;

  return Array.from({ length: 7 }, (_, index) => {
    const offset = firstOffset + index;
    const dep = shiftIsoDate(departureDate, offset);
    const ret = shiftIsoDate(returnDate, offset);
    if (!dep || !ret || getDaysUntilDeparture(dep) < 0 || getDaysUntilDeparture(ret) > 60 || ret < dep) {
      return null;
    }

    const pricing = getTripPricing({
      origin,
      destination,
      departureDate: dep,
      returnDate: ret,
      cabin,
      fareType,
      adults,
      children,
      infants,
      airlineFilter,
      tripType: "round_trip",
      outboundFlight: outboundFlights[0],
      returnFlight: returnFlights[0],
      availableOutboundFlights: outboundFlights,
      availableReturnFlights: returnFlights,
    });

    return {
      departureDate: dep,
      returnDate: ret,
      label: `${formatShortDate(dep)} - ${formatShortDate(ret)}`,
      fare: pricing.currentCheapestFare,
    };
  }).filter((pair) => pair && Number.isFinite(pair.fare) && pair.fare > 0);
}
