import { useState } from "react";
import { Eye, EyeOff, FileDown, Plane, Ticket } from "lucide-react";

export default function SignInPage({
  authMode,
  onModeChange,
  authForm,
  onFormChange,
  authError,
  authMessage,
  isSubmitting,
  onSubmit,
}) {
  const [showPassword, setShowPassword] = useState(false);
  const isRegister = authMode === "register";

  return (
    <section className="sf-auth-card" aria-label={isRegister ? "Register for SmartFare" : "Sign in to SmartFare"}>
      <aside className="sf-auth-hero">
        <div className="sf-auth-arcs" aria-hidden="true" />
        <div className="sf-auth-brand">
          <span><Plane aria-hidden="true" /></span>
          <strong>SmartFare</strong>
        </div>
        <div className="sf-auth-hero-copy">
          <p className="sf-auth-eyebrow">Flight fare intelligence</p>
          <h2>Welcome to SmartFare</h2>
          <p>Access your account for demo bookings and saved trip records.</p>
        </div>
        <ul className="sf-auth-benefits">
          <li><Ticket aria-hidden="true" /><span>Create demo booking records with a PNR.</span></li>
          <li><FileDown aria-hidden="true" /><span>View saved bookings and download their PDFs in My Trips.</span></li>
        </ul>
        <p className="sf-auth-project-note">An academic fare-intelligence project.</p>
      </aside>

      <div className="sf-auth-form-panel">
        <div className="sf-auth-mobile-brand">
          <span><Plane aria-hidden="true" /></span>
          <strong>SmartFare</strong>
        </div>
        <div className="sf-auth-segment" role="tablist" aria-label="Account action">
          <button
            type="button"
            role="tab"
            aria-selected={!isRegister}
            className={!isRegister ? "is-active" : ""}
            onClick={() => onModeChange("login")}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isRegister}
            className={isRegister ? "is-active" : ""}
            onClick={() => onModeChange("register")}
          >
            Register
          </button>
        </div>

        <div className="sf-auth-intro">
          <h1>{isRegister ? "Create your account" : "Sign in to your account"}</h1>
          <p>{isRegister ? "Save and manage your demo bookings." : "Continue to your SmartFare trips."}</p>
        </div>

        {authError && <p className="sf-auth-message is-error" role="alert">{authError}</p>}
        {authMessage && <p className="sf-auth-message is-success" role="status">{authMessage}</p>}

        <form className="sf-auth-form" onSubmit={onSubmit}>
          {isRegister && (
            <label className="sf-auth-field">
              <span>Full name</span>
              <input
                autoFocus
                autoComplete="name"
                type="text"
                required
                value={authForm.name}
                onChange={(event) => onFormChange({ ...authForm, name: event.target.value })}
              />
            </label>
          )}
          <label className="sf-auth-field">
            <span>Email address</span>
            <input
              autoFocus={!isRegister}
              autoComplete="email"
              type="email"
              required
              value={authForm.email}
              onChange={(event) => onFormChange({ ...authForm, email: event.target.value })}
            />
          </label>
          <label className="sf-auth-field">
            <span>Password</span>
            <span className="sf-auth-password">
              <input
                autoComplete={isRegister ? "new-password" : "current-password"}
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                value={authForm.password}
                onChange={(event) => onFormChange({ ...authForm, password: event.target.value })}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button>
            </span>
            <small>Use at least 6 characters.</small>
          </label>

          <button className="sf-auth-submit btn-grad" type="submit" disabled={isSubmitting}>
            {isSubmitting && <span className="sf-button-spinner" aria-hidden="true" />}
            {isSubmitting ? "Please wait…" : isRegister ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="sf-auth-academic-note">
          By continuing you agree this is an academic demo project.
        </p>
      </div>
    </section>
  );
}
