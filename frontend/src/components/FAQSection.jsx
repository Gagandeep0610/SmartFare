import { useMemo, useState } from "react";
import { ChevronDown, HelpCircle, Search } from "lucide-react";

const FAQ_ITEMS = [
  {
    id: "fare-estimates",
    category: "Fares & pricing",
    question: "How are SmartFare estimates calculated?",
    answer:
      "SmartFare uses one deterministic fare engine for route distance, travel date, airline, cabin, fare type, passenger mix, taxes, and fees. Estimates are for comparison and may differ from an airline's final checkout price.",
  },
  {
    id: "fare-history",
    category: "Fares & pricing",
    question: "Are the Fare History prices recorded ticket prices?",
    answer:
      "No. The trend view generates deterministic estimates for nearby departure-date windows and shows the cheapest fare for your current route, dates, trip type, cabin, passenger mix, and airline filter. It is not a feed of past airline bookings or live market prices.",
  },
  {
    id: "fare-alerts",
    category: "Fares & pricing",
    question: "How do Fare Alerts and the watchlist work?",
    answer:
      "Create a target for the selected route, dates, trip type, cabin, and airline filter. SmartFare shows the cheapest fare right now from the matching results and an in-app indicator when it reaches your target. Alerts are saved in this browser and are not emailed or sent as push notifications.",
  },
  {
    id: "fare-lock",
    category: "Fares & pricing",
    question: "What does the 15-minute fare lock do?",
    answer:
      "It keeps the current round-trip fare snapshot visible for up to 15 minutes. The lock expires automatically or releases when fare inputs such as route, dates, cabin, passenger mix, fare type, or airline change.",
  },
  {
    id: "search-filters",
    category: "Search & booking",
    question: "How do I refine a flight search?",
    answer:
      "Choose your airports and travel dates, then set passengers, cabin, airline, stops, and departure-time preferences before searching. Days before departure is derived from your local calendar date. Popular routes and fare modes can also prefill search options.",
  },
  {
    id: "booking-receipt",
    category: "Search & booking",
    question: "Where can I find my PNR and ticket receipt?",
    answer:
      "Sign in before booking. After confirmation, open My Trips to view the PNR and download the booking PDF. Airport-procedure documents are shown when the booking response provides a link.",
  },
  {
    id: "risk-rights",
    category: "Travel & rights",
    question: "Are disruption risk scores and DGCA guidance real-time?",
    answer:
      "Disruption scores and example delay/cancellation figures are illustrative unless operational data is connected. The DGCA Rights section is informational and is not legal advice; confirm current rules with the airline or regulator.",
  },
];

const TOPICS = ["All topics", "Fares & pricing", "Search & booking", "Travel & rights"];

export default function FAQSection({
  openQuestionId = "fare-estimates",
  onOpenQuestionChange = () => {},
}) {
  const [query, setQuery] = useState("");
  const [activeTopic, setActiveTopic] = useState("All topics");

  const visibleItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      const matchesTopic = activeTopic === "All topics" || item.category === activeTopic;
      const matchesQuery =
        !normalizedQuery ||
        `${item.question} ${item.answer} ${item.category}`.toLowerCase().includes(normalizedQuery);
      return matchesTopic && matchesQuery;
    });
  }, [activeTopic, query]);

  return (
    <section className="sf-section sf-faq-section" id="faqs" aria-labelledby="faq-heading">
      <div className="sf-section-heading">
        <div>
          <div className="sf-eyebrow">
            <HelpCircle className="h-4 w-4" />
            Help centre
          </div>
          <h2 id="faq-heading">Good to know before you fly</h2>
          <p>Clear answers on fares, booking, and passenger support.</p>
        </div>
        <span className="sf-faq-count">{visibleItems.length} answers</span>
      </div>

      <div className="sf-faq-tools">
        <label className="sf-faq-search">
          <Search className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Search frequently asked questions</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search fares, booking, or travel rights"
          />
        </label>
        <div className="sf-faq-topics" role="group" aria-label="Filter FAQs by topic">
          {TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              aria-pressed={activeTopic === topic}
              onClick={() => setActiveTopic(topic)}
              className={activeTopic === topic ? "is-active" : ""}
            >
              {topic}
            </button>
          ))}
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <p className="sf-faq-empty" role="status">
          No answers match that search. Try another word or choose All topics.
        </p>
      ) : (
        <div className="sf-faq-list">
          {visibleItems.map((item) => {
            const isOpen = openQuestionId === item.id;
            const answerId = `faq-answer-${item.id}`;
            return (
              <article className={`sf-faq-item${isOpen ? " is-open" : ""}`} key={item.id}>
                <button
                  type="button"
                  className="sf-faq-question"
                  aria-expanded={isOpen}
                  aria-controls={answerId}
                  onClick={() => onOpenQuestionChange(isOpen ? "" : item.id)}
                >
                  <span>
                    <span className="sf-faq-category">{item.category}</span>
                    <span className="sf-faq-question-text">{item.question}</span>
                  </span>
                  <ChevronDown className="sf-faq-chevron h-5 w-5 shrink-0" aria-hidden="true" />
                </button>
                <div
                  className={`sf-faq-answer${isOpen ? " is-open" : ""}`}
                  id={answerId}
                  role="region"
                  aria-label={item.question}
                  aria-hidden={!isOpen}
                >
                  <div className="sf-faq-answer-inner">
                    <p>{item.answer}</p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
