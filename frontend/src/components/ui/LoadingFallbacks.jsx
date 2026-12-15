const MODAL_WIDTHS = {
  480: "sf-modal-shell--480",
  720: "sf-modal-shell--720",
  960: "sf-modal-shell--960",
};

export function ModalLoadingFallback({ maxWidth = 720, label = "Loading dialog" }) {
  return (
    <div className="sf-modal-overlay sf-loading-overlay" role="status" aria-label={label} aria-busy="true">
      <div className={`sf-modal-shell ${MODAL_WIDTHS[maxWidth] || MODAL_WIDTHS[720]}`}>
        <div className="sf-modal-drag-handle" aria-hidden="true"><span /></div>
        <div className="sf-modal-header">
          <div className="sf-loading-stack">
            <span className="sf-loading-line sf-loading-line--short" />
            <span className="sf-loading-line sf-loading-line--title" />
            <span className="sf-loading-line" />
          </div>
          <span className="sf-loading-close" />
        </div>
        <div className="sf-modal-body">
          <span className="sf-loading-block" />
          <span className="sf-loading-block" />
          <span className="sf-loading-block sf-loading-block--tall" />
        </div>
      </div>
    </div>
  );
}

export function PageLoadingFallback({ label = "Loading page" }) {
  return (
    <div className="sf-page-loading" role="status" aria-label={label} aria-busy="true">
      <span className="sf-loading-line sf-loading-line--title" />
      <span className="sf-loading-line" />
      <span className="sf-loading-block sf-loading-block--tall" />
    </div>
  );
}

export function FAQLoadingFallback() {
  return (
    <section className="sf-faq-loading" role="status" aria-label="Loading frequently asked questions" aria-busy="true">
      <span className="sf-loading-line sf-loading-line--title" />
      <span className="sf-loading-block" />
      <span className="sf-loading-block" />
      <span className="sf-loading-block" />
    </section>
  );
}

export function ChartLoadingFallback() {
  return (
    <div className="sf-chart-loading" role="status" aria-label="Loading fare chart" aria-busy="true">
      <span className="sf-loading-line sf-loading-line--short" />
      <span className="sf-chart-loading-grid" />
    </div>
  );
}
