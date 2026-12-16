import { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import "./modal-shell.css";

const WIDTH_CLASSES = {
  480: "sf-modal-shell--480",
  720: "sf-modal-shell--720",
  960: "sf-modal-shell--960",
};

function getFocusableElements(dialog) {
  if (!dialog) return [];
  return Array.from(
    dialog.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => {
    const style = window.getComputedStyle(element);
    return (
      !element.closest('[hidden], [aria-hidden="true"]') &&
      style.display !== "none" &&
      style.visibility !== "hidden"
    );
  });
}

export default function ModalShell({
  eyebrow,
  eyebrowIcon: EyebrowIcon,
  title,
  subtitle,
  children,
  footer,
  onClose,
  maxWidth = 720,
  isPending = false,
  initialFocusRef,
}) {
  const titleId = useId();
  const subtitleId = useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  const pendingRef = useRef(isPending);

  useLayoutEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    pendingRef.current = isPending;
  }, [isPending]);

  useLayoutEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    const currentPadding = Number.parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${currentPadding + scrollbarWidth}px`;

    const focusTarget =
      initialFocusRef?.current ||
      dialogRef.current?.querySelector("[autofocus]") ||
      getFocusableElements(dialogRef.current)[0] ||
      dialogRef.current;
    focusTarget?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!pendingRef.current) closeRef.current?.();
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = getFocusableElements(dialogRef.current);
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    const handleFocusIn = (event) => {
      if (dialogRef.current && !dialogRef.current.contains(event.target)) {
        (getFocusableElements(dialogRef.current)[0] || dialogRef.current).focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("focusin", handleFocusIn, true);

    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("focusin", handleFocusIn, true);
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [initialFocusRef]);

  return createPortal(
    <div
      className="sf-modal-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isPending) onClose?.();
      }}
    >
      <section
        ref={dialogRef}
        className={`sf-modal-shell ${WIDTH_CLASSES[maxWidth] || WIDTH_CLASSES[720]}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
      >
        <div className="sf-modal-drag-handle" aria-hidden="true"><span /></div>
        <header className="sf-modal-header">
          <div className="sf-modal-heading">
            {eyebrow && (
              <span className="sf-modal-eyebrow">
                {EyebrowIcon && <EyebrowIcon aria-hidden="true" />}
                {eyebrow}
              </span>
            )}
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p id={subtitleId}>{subtitle}</p>}
          </div>
          <button
            type="button"
            className="sf-modal-close"
            aria-label="Close dialog"
            disabled={isPending}
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </button>
        </header>
        <div className="sf-modal-body">{children}</div>
        {footer && <footer className="sf-modal-footer">{footer}</footer>}
      </section>
    </div>,
    document.body,
  );
}
