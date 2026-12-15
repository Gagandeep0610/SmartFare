import { Copy, Pencil } from "lucide-react";
import { formatShortDate } from "./dateUtils.js";

export default function ModifySearchBar({
  origin,
  destination,
  departureDate,
  returnDate,
  roundTrip,
  travellerCount,
  cabin,
  cityNameFor,
  editing,
  onEdit,
  onCopyLink,
}) {
  return (
    <div className="sf-modify-bar">
      <div className="sf-modify-inner page-container">
        <div className="sf-modify-summary">
          <div className="sf-modify-cities">
            <strong>{cityNameFor(origin)}</strong>
            <span aria-hidden="true">→</span>
            <strong>{cityNameFor(destination)}</strong>
          </div>
          <div className="sf-modify-details">
            <span>{formatShortDate(departureDate)}{roundTrip ? ` - ${formatShortDate(returnDate)}` : ""}</span>
            <span>{travellerCount} Traveller{travellerCount === 1 ? "" : "s"}</span>
            <span>{cabin}</span>
          </div>
        </div>
        <div className="sf-modify-actions">
          <button
            type="button"
            onClick={onCopyLink}
            aria-label="Copy link"
            title="Copy link"
            className="sf-modify-edit sf-modify-copy"
          >
            <Copy aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onEdit}
            aria-expanded={editing}
            aria-label={editing ? "Close search editor" : "Edit search"}
            className="sf-modify-edit"
          >
            <Pencil aria-hidden="true" />
            <span>{editing ? "Close" : "Edit"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
