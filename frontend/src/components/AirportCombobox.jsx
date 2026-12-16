import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { INDIAN_AIRPORTS } from "../js/data/airports.js";

const RECENT_STORAGE_KEY = "smartfare_recent_airports_v1";

function loadRecentAirports() {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const byIata = new Map(INDIAN_AIRPORTS.map((a) => [a.iata, a]));
    return parsed
      .map((code) => byIata.get(String(code).toUpperCase()))
      .filter(Boolean)
      .slice(0, 5);
  } catch {
    return [];
  }
}

function saveRecentAirport(airport) {
  if (!airport?.iata) return;
  try {
    const existing = loadRecentAirports().map((a) => a.iata);
    const next = [airport.iata, ...existing.filter((c) => c !== airport.iata)].slice(0, 5);
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

function isSubsequence(needle, haystack) {
  let nIdx = 0;
  for (let hIdx = 0; hIdx < haystack.length && nIdx < needle.length; hIdx += 1) {
    if (haystack[hIdx] === needle[nIdx]) nIdx += 1;
  }
  return nIdx === needle.length;
}

function scoreAirport(airport, rawQuery) {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;

  const iata = airport.iata.toLowerCase();
  const city = airport.city.toLowerCase();
  const state = airport.state.toLowerCase();
  const name = airport.name.toLowerCase();
  const aliases = (airport.aliases || []).map((al) => String(al).toLowerCase());

  if (iata === q) return 1000;
  if (iata.startsWith(q)) return 900;
  if (city.startsWith(q)) return 800;
  if (aliases.some((al) => al === q)) return 760;
  if (aliases.some((al) => al.startsWith(q))) return 720;
  if (city.includes(q)) return 650;
  if (name.startsWith(q)) return 600;
  if (name.includes(q) || aliases.some((al) => al.includes(q)) || state.includes(q)) return 520;
  if (q.length >= 2 && (isSubsequence(q, city) || isSubsequence(q, name) || isSubsequence(q, iata))) {
    return 350;
  }
  return -1;
}

function highlightMatch(text, query) {
  const str = String(text || "");
  const q = query.trim();
  if (!q) return str;
  const idx = str.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return str;
  return (
    <>
      {str.slice(0, idx)}
      <strong className="font-black text-slate-950 bg-amber-100/80 rounded-xs px-0.5">
        {str.slice(idx, idx + q.length)}
      </strong>
      {str.slice(idx + q.length)}
    </>
  );
}

export default function AirportCombobox({
  label = "FROM",
  value = "",
  blockedIata = "",
  placeholder = "City, airport or IATA",
  autoOpen = false,
  onAutoOpenChange,
  onChange,
  onSelectComplete,
  onFocusNext,
}) {
  const uid = useId();
  const listboxId = `${uid}-listbox`;
  const inputRef = useRef(null);
  const triggerRef = useRef(null);
  const containerRef = useRef(null);

  const [isManuallyOpen, setIsManuallyOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentAirports, setRecentAirports] = useState(() => loadRecentAirports());
  const isOpen = autoOpen || isManuallyOpen;

  const selectedAirport = useMemo(
    () => INDIAN_AIRPORTS.find((a) => a.iata.toUpperCase() === String(value || "").toUpperCase()) || null,
    [value]
  );

  const closeSelector = useCallback(() => {
    setIsManuallyOpen(false);
    setQuery("");
    setActiveIndex(0);
    onAutoOpenChange?.(false);
  }, [onAutoOpenChange]);

  const openSelector = useCallback(() => {
    setIsManuallyOpen(true);
    setQuery("");
    setActiveIndex(0);
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        closeSelector();
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
    };
  }, [closeSelector, isOpen]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  const popularAirports = useMemo(
    () => INDIAN_AIRPORTS.filter((a) => a.popular),
    []
  );

  const rankedResults = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }
    return INDIAN_AIRPORTS.map((airport) => ({
      airport,
      score: scoreAirport(airport, trimmed),
    }))
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score || a.airport.city.localeCompare(b.airport.city))
      .slice(0, 16)
      .map((item) => item.airport);
  }, [query]);

  const groupedSearchResults = useMemo(() => {
    const groups = [];
    const groupMap = new Map();
    for (const airport of rankedResults) {
      const key = airport.metroGroup || `__single_${airport.iata}`;
      if (!groupMap.has(key)) {
        const entry = {
          key,
          groupLabel: airport.metroGroup ? `${airport.metroGroup} Airports` : null,
          items: [airport],
        };
        groupMap.set(key, entry);
        groups.push(entry);
      } else {
        groupMap.get(key).items.push(airport);
      }
    }
    return groups;
  }, [rankedResults]);

  const flatSelectableItems = useMemo(() => {
    if (query.trim()) {
      return rankedResults;
    }
    const combined = [...recentAirports, ...popularAirports];
    const seen = new Set();
    return combined.filter((item) => {
      if (!item?.iata || seen.has(item.iata)) return false;
      seen.add(item.iata);
      return true;
    });
  }, [query, rankedResults, recentAirports, popularAirports]);

  const sameAirportConflict =
    Boolean(selectedAirport?.iata) &&
    Boolean(blockedIata) &&
    selectedAirport.iata.toUpperCase() === String(blockedIata).toUpperCase();

  const handlePickAirport = (airport) => {
    if (!airport) return;
    saveRecentAirport(airport);
    setRecentAirports(loadRecentAirports());
    if (onChange) {
      onChange(airport.iata, airport);
    }
    closeSelector();
    triggerRef.current?.focus();
    if (onSelectComplete) {
      onSelectComplete(airport);
    }
  };

  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openSelector();
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (flatSelectableItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatSelectableItems.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flatSelectableItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatSelectableItems.length) % flatSelectableItems.length);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = flatSelectableItems[activeIndex];
      if (target) {
        handlePickAirport(target);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeSelector();
      triggerRef.current?.focus();
    } else if (e.key === "Tab") {
      closeSelector();
      if (onFocusNext) {
        onFocusNext();
      }
    }
  };

  const activeOptionId =
    isOpen && flatSelectableItems[activeIndex]
      ? `${uid}-opt-${flatSelectableItems[activeIndex].iata}`
      : undefined;

  const selectableIndexByIata = useMemo(
    () => new Map(flatSelectableItems.map((airport, index) => [airport.iata, index])),
    [flatSelectableItems],
  );

  const renderAirportRow = (airport, compact = false) => {
    const isSelected = selectedAirport?.iata === airport.iata;
    const isBlocked =
      Boolean(blockedIata) && airport.iata.toUpperCase() === String(blockedIata).toUpperCase();
    const optionIndex = selectableIndexByIata.get(airport.iata);
    const isActive = optionIndex === activeIndex;

    return (
      <button
        key={airport.iata}
        id={`${uid}-opt-${airport.iata}`}
        type="button"
        role="option"
        aria-selected={isSelected}
        onClick={() => handlePickAirport(airport)}
        onMouseEnter={() => setActiveIndex(optionIndex ?? 0)}
        className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition cursor-pointer border-b border-slate-50 last:border-b-0 ${
          isActive
            ? "bg-sky-50"
            : isSelected
              ? "bg-sky-50/50"
              : "bg-white hover:bg-slate-50"
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="mt-0.5 w-7 h-7 rounded-lg bg-slate-100 text-sky-700 flex items-center justify-center text-xs font-black shrink-0">
            ✈
          </span>
          <div className="min-w-0">
            <div className="sf-airport-row-city truncate">
              {highlightMatch(airport.city, query)},{" "}
              <span className="font-semibold text-slate-600">{airport.state}</span>
            </div>
            {!compact && (
              <div className="sf-airport-row-name truncate">
                {highlightMatch(airport.name, query)}
              </div>
            )}
            {isBlocked && (
              <div className="text-xs font-bold text-rose-600 mt-0.5">
                Same as other leg — pick a different airport
              </div>
            )}
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-xs font-black tracking-wide shrink-0">
          {highlightMatch(airport.iata, query)}
        </span>
      </button>
    );
  };

  return (
    <div ref={containerRef} className="sf-airport-combobox relative w-full">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        onClick={openSelector}
        onKeyDown={handleKeyDown}
        className={`sf-airport-trigger w-full rounded-xl border bg-white px-3.5 py-2.5 text-left transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500 ${
          sameAirportConflict
            ? "border-rose-400 bg-rose-50/30"
            : isOpen
              ? "border-sky-600 ring-2 ring-sky-500/20"
              : "border-slate-200 hover:border-sky-300"
        }`}
      >
        {selectedAirport ? (
          <div className="min-w-0">
            <div className="sf-airport-city">
              {selectedAirport.city}
            </div>
            <div className="sf-airport-meta truncate">
              {selectedAirport.iata}, {selectedAirport.name}
            </div>
          </div>
        ) : (
          <div className="sf-airport-city text-slate-400">
            {placeholder}
          </div>
        )}
      </button>

      {sameAirportConflict && (
        <p className="mt-1 text-xs font-bold text-rose-600" role="alert">
          FROM and TO cannot be the same airport ({selectedAirport.iata}).
        </p>
      )}

      {isOpen && (
        <div
          className="sf-airport-dropdown fixed inset-x-0 bottom-0 z-50 max-h-[82vh] rounded-t-2xl bg-white border-t border-slate-200 shadow-2xl flex flex-col sm:static sm:inset-auto sm:z-40 sm:mt-2 sm:max-h-[420px] sm:rounded-xl sm:border sm:border-slate-200 sm:shadow-xl overflow-hidden"
        >
          <div className="p-3 border-b border-slate-100 bg-slate-50/80 flex items-center gap-2">
            <span className="text-sm font-black text-sky-700">🔍</span>
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Type city, airport, alias (bombay, blr) or IATA..."
              aria-label={`Search ${label} airport`}
              aria-autocomplete="list"
              aria-haspopup="listbox"
              aria-expanded={isOpen}
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              className="w-full bg-white border border-slate-200 focus:border-sky-500 rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={closeSelector}
              className="px-2.5 py-1.5 rounded-lg text-xs font-extrabold text-slate-500 hover:bg-slate-200/70 cursor-pointer shrink-0"
            >
              Esc
            </button>
          </div>

          <div
            id={listboxId}
            role="listbox"
            aria-label={`${label} options`}
            className="overflow-y-auto divide-y divide-slate-100"
          >
            {!query.trim() ? (
              <>
                {recentAirports.length > 0 && (
                  <div className="py-1.5">
                    <div className="px-3.5 py-1 text-xs font-normal uppercase tracking-wide text-slate-500">
                      Recent Searches
                    </div>
                    {recentAirports.map((airport) => {
                      return renderAirportRow(airport, true);
                    })}
                  </div>
                )}

                <div className="py-1.5">
                  <div className="px-3.5 py-1 text-xs font-normal uppercase tracking-wide text-slate-500">
                    Popular Cities
                  </div>
                  {popularAirports.map((airport) => {
                    return renderAirportRow(airport);
                  })}
                </div>
              </>
            ) : groupedSearchResults.length > 0 ? (
              groupedSearchResults.map((grp) => (
                <div key={grp.key} className="py-1">
                  {grp.groupLabel && (
                    <div className="px-3.5 py-1 bg-sky-50/70 text-xs font-normal uppercase tracking-wide text-slate-500">
                      {grp.groupLabel}
                    </div>
                  )}
                  {grp.items.map((airport) => {
                    return renderAirportRow(airport);
                  })}
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-xs font-semibold text-slate-500">
                No matching Indian airport found for &ldquo;{query}&rdquo;.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
