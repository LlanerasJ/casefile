import { useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { apiLogin, apiRegister } from "../api";

type Mode = "login" | "register";

export default function LoginPage() {
  const { login } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function switchMode(m: Mode) {
    setMode(m);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "register" && password !== confirmPassword) {
      setError("Passwords don't match.");
      return;
    }

    setSubmitting(true);
    try {
      const result =
        mode === "login"
          ? await apiLogin(email, password)
          : await apiRegister(firstName, lastName, email, password);

      login(result.token, result.counselor);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-card__header">
          <span className="app-header__mark">§</span>
          <h1 className="login-card__title">Casefile</h1>
          <p className="login-card__subtitle">Credit Counseling Workspace</p>
        </div>

        <div className="strategy-tabs" role="tablist" style={{ marginBottom: "1.5rem" }}>
          <button
            role="tab"
            aria-selected={mode === "login"}
            className={`strategy-tab ${mode === "login" ? "strategy-tab--active" : ""}`}
            onClick={() => switchMode("login")}
            type="button"
          >
            Sign in
          </button>
          <button
            role="tab"
            aria-selected={mode === "register"}
            className={`strategy-tab ${mode === "register" ? "strategy-tab--active" : ""}`}
            onClick={() => switchMode("register")}
            type="button"
          >
            Create account
          </button>
        </div>

        <form className="form" onSubmit={handleSubmit}>
          {mode === "register" && (
            <div className="form-row">
              <label className="form-field">
                <span className="form-field__label">First name</span>
                <input
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                  autoFocus
                />
              </label>
              <label className="form-field">
                <span className="form-field__label">Last name</span>
                <input value={lastName} onChange={(e) => setLastName(e.target.value)} required />
              </label>
            </div>
          )}

          <label className="form-field">
            <span className="form-field__label">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus={mode === "login"}
              autoComplete="email"
            />
          </label>

          <label className="form-field">
            <span className="form-field__label">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={8}
            />
          </label>

          {mode === "register" && (
            <label className="form-field">
              <span className="form-field__label">Confirm password</span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                autoComplete="new-password"
                minLength={8}
              />
            </label>
          )}

          {error && <p className="form-error">{error}</p>}

          <button type="submit" className="btn btn--primary" disabled={submitting} style={{ marginTop: "0.5rem" }}>
            {submitting
              ? mode === "login" ? "Signing in…" : "Creating account…"
              : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}
