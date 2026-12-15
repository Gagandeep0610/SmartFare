import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { formatINR } from "../../fare/fareEngine.js";

export default function DatePairCarousel({
  pairs,
  departureDate,
  returnDate,
  onSelect,
}) {
  const listRef = useRef(null);

  if (pairs.length === 0) return null;

  const move = (direction) => {
    listRef.current?.scrollBy({ left: direction * 316, behavior: "smooth" });
  };

  const lowestIndex = pairs.reduce(
    (lowest, pair, index) => pair.fare < (pairs[lowest]?.fare ?? Number.POSITIVE_INFINITY) ? index : lowest,
    -1,
  );

  return (
    <section className="sf-date-carousel-section" aria-label="Nearby date fares">
      <button type="button" className="sf-date-arrow" aria-label="Earlier dates" onClick={() => move(-1)}>
        <ChevronLeft aria-hidden="true" />
      </button>
      <div className="sf-date-carousel" ref={listRef}>
        {pairs.map((pair, index) => {
          const active = pair.departureDate === departureDate && pair.returnDate === returnDate;
          const lowest = index === lowestIndex;
          return (
            <button
              key={`${pair.departureDate}-${pair.returnDate}`}
              type="button"
              aria-pressed={active}
              className={`sf-date-pair${active ? " is-active" : ""}`}
              onClick={() => onSelect(pair.departureDate, pair.returnDate)}
            >
              <span className="sf-date-pair-date">{pair.label}</span>
              <span className="sf-date-pair-fare">{formatINR(pair.fare)} /adult</span>
              {lowest && <span className="sf-date-lowest">Lowest</span>}
            </button>
          );
        })}
      </div>
      <button type="button" className="sf-date-arrow" aria-label="Later dates" onClick={() => move(1)}>
        <ChevronRight aria-hidden="true" />
      </button>
    </section>
  );
}
