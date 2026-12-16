import { Plane } from "lucide-react";

function FooterLink({ children, onClick }) {
  return (
    <button type="button" className="sf-home-footer-link" onClick={onClick}>
      {children}
    </button>
  );
}

export default function HomeFooter({ hasStickyFareBar, onNavigate, onOpenFaq }) {
  return (
    <footer className={`sf-home-footer${hasStickyFareBar ? " has-sticky-fare-bar" : ""}`}>
      <div className="page-container">
        <div className="sf-home-footer-main">
          <div className="sf-home-footer-brand">
            <div className="sf-home-footer-brand-title">
              <span className="sf-home-footer-mark" aria-hidden="true">
                <Plane />
              </span>
              <strong>SmartFare</strong>
            </div>
            <p>Flight fare intelligence and DGCA guidance for domestic travel in India.</p>
          </div>

          <nav className="sf-home-footer-column" aria-label="Product">
            <h2>Product</h2>
            <FooterLink onClick={() => onNavigate("flights")}>Flights</FooterLink>
            <FooterLink onClick={() => onNavigate("trends")}>Fare Trends</FooterLink>
            <FooterLink onClick={() => onNavigate("alerts")}>Price Alerts</FooterLink>
            <FooterLink onClick={() => onNavigate("dgca")}>DGCA Rights</FooterLink>
            <FooterLink onClick={() => onNavigate("trips")}>My Trips</FooterLink>
          </nav>

          <nav className="sf-home-footer-column" aria-label="Learn">
            <h2>Learn</h2>
            <FooterLink onClick={() => onOpenFaq("")}>FAQ</FooterLink>
            <FooterLink onClick={() => onOpenFaq("fare-estimates")}>
              How fares are estimated
            </FooterLink>
            <FooterLink onClick={() => onOpenFaq("fare-lock")}>
              Fare lock explained
            </FooterLink>
          </nav>

          <div className="sf-home-footer-column sf-home-footer-about">
            <h2>About</h2>
            <p>Academic project</p>
            <p>XGBoost forecast trained on a 2022 domestic flight dataset</p>
            <p>Built with React, Vite and a Python backend</p>
          </div>
        </div>

        <div className="sf-home-footer-disclaimer">
          <p>
            Displayed fares use SmartFare’s deterministic fare engine and are not live airline prices.
            XGBoost trajectory values are separate model forecasts.
            Disruption scores are illustrative; DGCA guidance is educational only.
            Airline names and logos are trademarks of their respective owners. SmartFare
            is not affiliated with any airline.
          </p>
        </div>

        <div className="sf-home-footer-bottom">
          <span>(c) 2026 SmartFare</span>
          <button
            type="button"
            className="sf-home-footer-back-top"
            onClick={() => {
              const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
            }}
          >
            Back to top <span aria-hidden="true">↑</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
