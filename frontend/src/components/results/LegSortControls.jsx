import { ArrowDown, ArrowUp } from "lucide-react";

const SORT_OPTIONS = [
  { id: "departure", label: "Departure" },
  { id: "arrival", label: "Arrival" },
  { id: "duration", label: "Duration" },
  { id: "price", label: "Price" },
];

export default function LegSortControls({ sortBy, direction, onSortChange }) {
  return (
    <div className="sf-leg-sort-tabs" role="group" aria-label="Sort flights">
      {SORT_OPTIONS.map(({ id, label }) => {
        const active = sortBy === id;
        const Arrow = direction === "asc" ? ArrowUp : ArrowDown;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            className={active ? "is-active" : ""}
            onClick={() => onSortChange(id)}
          >
            {label}
            {active && <Arrow aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
