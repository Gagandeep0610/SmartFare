export default function ResultsPageHeading({ origin, destination, roundTrip }) {
  return (
    <h1 className="sf-results-page-heading">
      Flights from <strong>{origin}</strong> to <strong>{destination}</strong>
      {roundTrip && <>, and back</>}
    </h1>
  );
}
