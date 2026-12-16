import { useMemo, useState } from "react";
import { ChevronDown, HelpCircle, Search } from "lucide-react";

const FAQ_ITEMS = [
  {
    id: "fare-estimates",
    category: "Fares & pricing",
    question: "How are SmartFare estimates calculated?",
    answer:
      "Displayed per-adult fares use one deterministic fare engine: route distance, travel date (including days left), airline, cabin, and fare type determine the estimate; passenger mix determines the trip total. Modelled GST, fuel surcharge, and convenience fees are included once. Stops, duration, and time buckets filter or describe flight options but do not change this formula. XGBoost predictions are a separate forecast, not the card, sticky-bar, alert, or history fare. Estimates are not live airline quotes or guaranteed checkout prices.",
  },
  {
    id: "fare-history",
    category: "Fares & pricing",
    question: "Are the Fare History prices recorded ticket prices?",
    answer:
      "No. Fare History is generated from fare-engine estimates for nearby departure dates. It is not a record of past tickets or live prices.",
  },
  {
    id: "fare-alerts",
    category: "Fares & pricing",
    question: "How do Fare Alerts and the watchlist work?",
    answer:
      "Alerts compare your target with SmartFare's current matching estimate and show an in-app notice when it reaches the target. Alert settings are stored in this browser; no email or push notification is sent.",
  },
  {
    id: "fare-lock",
    category: "Fares & pricing",
    question: "What does the 15-minute fare lock do?",
    answer:
      "The 15-minute lock is a client-side simulation. It stores a fare snapshot and expiry in this browser, but does not reserve a seat or bind an airline fare. It releases on expiry or when fare-defining search inputs change.",
  },
  {
    id: "search-filters",
    category: "Search & booking",
    question: "How do I refine a flight search?",
    answer:
      "Choose airports and dates, then set passengers, cabin, airline, stops, and departure-time preferences. Round-trip return options are modelled estimates, not confirmed schedules. GO FIRST and Vistara entries are legacy labels from the 2022 dataset; those airlines no longer operate under those names.",
  },
  {
    id: "booking-receipt",
    category: "Search & booking",
    question: "Where can I find my PNR and ticket receipt?",
    answer:
      "After confirming a booking, use My Trips to see its PNR and download the booking PDF. Airport-procedure documents appear only when the booking response includes a link.",
  },
  {
    id: "risk-rights",
    category: "Travel & rights",
    question: "Are disruption risk scores and DGCA guidance real-time?",
    answer:
      "Disruption scores and delay or cancellation examples are illustrative. DGCA guidance is educational information, not legal advice or a guarantee of eligibility; check current regulator guidance and airline terms.",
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
