import { useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { apiUpdateProfile, apiChangePassword } from "../api";
import TwoFactorSettings from "../components/TwoFactorSettings";
import {
  loadPrefs, savePrefs, applyTheme,
  type AppPreferences, DEFAULT_PREFS,
} from "../lib/prefs";

export default function SettingsPage() {
  const { counselor, updateCounselor, logout } = useAuth();

  // --- Profile ---
  const [firstName, setFirstName] = useState(counselor?.firstName ?? "");
  const [lastName, setLastName] = useState(counselor?.lastName ?? "");
  const [email, setEmail] = useState(counselor?.email ?? "");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // --- Password ---
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // --- Preferences ---
  const [prefs, setPrefs] = useState<AppPreferences>(loadPrefs);
  const [prefsSaved, setPrefsSaved] = useState(false);

  // --- Danger zone ---
  const [confirmDanger, setConfirmDanger] = useState("");
  const [dangerMsg, setDangerMsg] = useState<string | null>(null);

  function updatePref<K extends keyof AppPreferences>(key: K, value: AppPreferences[K]) {
    const updated = { ...prefs, [key]: value };
    setPrefs(updated);
    savePrefs(updated);
    if (key === "theme") applyTheme(value as AppPreferences["theme"]);
    setPrefsSaved(true);
    setTimeout(() => setPrefsSaved(false), 2000);
  }

  function resetPrefs() {
    setPrefs(DEFAULT_PREFS);
    savePrefs(DEFAULT_PREFS);
    applyTheme(DEFAULT_PREFS.theme);
    setPrefsSaved(true);
    setTimeout(() => setPrefsSaved(false), 2000);
  }

  async function handleProfileSave(e: FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const result = await apiUpdateProfile(firstName, lastName, email);
      updateCounselor(result.counselor, result.token);
      setProfileMsg({ type: "success", text: "Profile updated successfully." });
    } catch (err) {
      setProfileMsg({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setProfileSaving(false);
    }
  }

  async function handlePasswordSave(e: FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (newPw !== confirmPw) { setPwMsg({ type: "error", text: "New passwords don't match." }); return; }
    setPwSaving(true);
    try {
      await apiChangePassword(currentPw, newPw);
      setCurrentPw(""); setNewPw(""); setConfirmPw("");
      setPwMsg({ type: "success", text: "Password changed successfully." });
    } catch (err) {
      setPwMsg({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div className="settings-page">
      <div className="settings-content">
        <h2 className="settings-page__title">Settings</h2>

        {/* ---- Profile ---- */}
        <section className="settings-section">
          <h3 className="settings-section__title">Profile</h3>
          <p className="settings-section__desc">Your name and email are used for login and shown in the app header.</p>
          <form className="form settings-form" onSubmit={handleProfileSave}>
            <div className="form-row">
              <label className="form-field">
                <span className="form-field__label">First name</span>
                <input value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
              </label>
              <label className="form-field">
                <span className="form-field__label">Last name</span>
                <input value={lastName} onChange={(e) => setLastName(e.target.value)} required />
              </label>
            </div>
            <label className="form-field">
              <span className="form-field__label">Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            {profileMsg && <p className={profileMsg.type === "success" ? "settings-success" : "form-error"}>{profileMsg.text}</p>}
            <div className="form-actions">
              <button type="submit" className="btn btn--primary" disabled={profileSaving}>
                {profileSaving ? "Saving…" : "Save profile"}
              </button>
            </div>
          </form>
        </section>

        {/* ---- Password ---- */}
        <section className="settings-section">
          <h3 className="settings-section__title">Password</h3>
          <p className="settings-section__desc">Must be at least 8 characters.</p>
          <form className="form settings-form" onSubmit={handlePasswordSave}>
            <label className="form-field">
              <span className="form-field__label">Current password</span>
              <input type="password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} required autoComplete="current-password" />
            </label>
            <div className="form-row">
              <label className="form-field">
                <span className="form-field__label">New password</span>
                <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} required minLength={8} autoComplete="new-password" />
              </label>
              <label className="form-field">
                <span className="form-field__label">Confirm new password</span>
                <input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} required autoComplete="new-password" />
              </label>
            </div>
            {pwMsg && <p className={pwMsg.type === "success" ? "settings-success" : "form-error"}>{pwMsg.text}</p>}
            <div className="form-actions">
              <button type="submit" className="btn btn--primary" disabled={pwSaving}>
                {pwSaving ? "Changing…" : "Change password"}
              </button>
            </div>
          </form>
        </section>

        {/* ---- Two-factor authentication ---- */}
        <TwoFactorSettings />

        {/* ---- App preferences ---- */}
        <section className="settings-section">
          <div className="settings-section__header">
            <div>
              <h3 className="settings-section__title">App preferences</h3>
              <p className="settings-section__desc">Stored locally in your browser — applies to this device only.</p>
            </div>
            {prefsSaved && <span className="settings-saved-badge">Saved</span>}
          </div>

          <div className="prefs-grid">
            {/* Theme */}
            <div className="pref-item">
              <label className="pref-item__label" htmlFor="pref-theme">Theme</label>
              <p className="pref-item__desc">Controls the color scheme across the whole app.</p>
              <select id="pref-theme" value={prefs.theme} onChange={(e) => updatePref("theme", e.target.value as AppPreferences["theme"])}>
                <option value="system">System default</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>

            {/* Date format */}
            <div className="pref-item">
              <label className="pref-item__label" htmlFor="pref-date">Date format</label>
              <p className="pref-item__desc">How dates display throughout the app.</p>
              <select id="pref-date" value={prefs.dateFormat} onChange={(e) => updatePref("dateFormat", e.target.value as AppPreferences["dateFormat"])}>
                <option value="MM/DD/YYYY">MM/DD/YYYY (US)</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY (International)</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
              </select>
            </div>

            {/* Default strategy */}
            <div className="pref-item">
              <label className="pref-item__label" htmlFor="pref-strategy">Default payoff strategy</label>
              <p className="pref-item__desc">Which tab is pre-selected when viewing a payoff projection.</p>
              <select id="pref-strategy" value={prefs.defaultStrategy} onChange={(e) => updatePref("defaultStrategy", e.target.value as AppPreferences["defaultStrategy"])}>
                <option value="Snowball">Snowball — smallest balance first</option>
                <option value="Avalanche">Avalanche — highest interest first</option>
              </select>
            </div>

            {/* Budget increment */}
            <div className="pref-item">
              <label className="pref-item__label" htmlFor="pref-increment">Default budget increment ($)</label>
              <p className="pref-item__desc">Extra monthly amount added on top of minimum payments in projections.</p>
              <input id="pref-increment" type="number" min="0" step="10" value={prefs.defaultBudgetIncrement}
                onChange={(e) => updatePref("defaultBudgetIncrement", Number(e.target.value))} />
            </div>

            {/* Toggle: compact table */}
            <label className="pref-item pref-item--toggle">
              <div>
                <span className="pref-item__label">Compact debt table</span>
                <p className="pref-item__desc">Reduces row padding for denser viewing.</p>
              </div>
              <input type="checkbox" checked={prefs.compactDebtTable}
                onChange={(e) => updatePref("compactDebtTable", e.target.checked)} />
            </label>

            {/* Toggle: follow-up badge */}
            <label className="pref-item pref-item--toggle">
              <div>
                <span className="pref-item__label">Show follow-up badges on sessions</span>
                <p className="pref-item__desc">Highlights sessions with upcoming or overdue follow-ups.</p>
              </div>
              <input type="checkbox" checked={prefs.showFollowUpBadge}
                onChange={(e) => updatePref("showFollowUpBadge", e.target.checked)} />
            </label>

            {/* Toggle: highlight overdue */}
            <label className="pref-item pref-item--toggle">
              <div>
                <span className="pref-item__label">Highlight overdue follow-ups in red</span>
                <p className="pref-item__desc">Visually flags overdue follow-ups on the dashboard.</p>
              </div>
              <input type="checkbox" checked={prefs.highlightOverdueFollowUps}
                onChange={(e) => updatePref("highlightOverdueFollowUps", e.target.checked)} />
            </label>

            {/* Follow-up warning days */}
            <div className="pref-item">
              <label className="pref-item__label" htmlFor="pref-followup">Follow-up warning threshold (days)</label>
              <p className="pref-item__desc">Dashboard counts follow-ups due within this many days as "upcoming".</p>
              <input id="pref-followup" type="number" min="1" max="30" step="1" value={prefs.followUpWarningDays}
                onChange={(e) => updatePref("followUpWarningDays", Number(e.target.value))} />
            </div>
          </div>

          <button className="btn btn--ghost" onClick={resetPrefs} style={{ marginTop: "1rem" }}>
            Reset to defaults
          </button>
        </section>

        {/* ---- Session template ---- */}
        <section className="settings-section">
          <h3 className="settings-section__title">Session template</h3>
          <p className="settings-section__desc">
            Pre-fill the notes and goals fields whenever you log a new session. Saves repetitive typing
            if you follow a consistent session structure.
          </p>
          <div className="form settings-form" style={{ gap: "1rem" }}>
            <label className="form-field">
              <span className="form-field__label">Default session notes</span>
              <textarea
                rows={4}
                value={prefs.sessionNotesTemplate}
                onChange={(e) => updatePref("sessionNotesTemplate", e.target.value)}
                placeholder="e.g. Reviewed current balances. Discussed budget adjustments..."
              />
            </label>
            <label className="form-field">
              <span className="form-field__label">Default goals discussed</span>
              <textarea
                rows={3}
                value={prefs.sessionGoalsTemplate}
                onChange={(e) => updatePref("sessionGoalsTemplate", e.target.value)}
                placeholder="e.g. Client to reduce discretionary spending by..."
              />
            </label>
            {prefsSaved && <p className="settings-success">Template saved.</p>}
          </div>
        </section>

        {/* ---- Data export ---- */}
        <section className="settings-section">
          <h3 className="settings-section__title">Data export</h3>
          <p className="settings-section__desc">
            Download all your client data. Useful for backups or migrating to another system.
          </p>
          <div className="export-actions">
            <div className="export-action">
              <div>
                <p className="danger-action__label">Export all data as JSON</p>
                <p className="danger-action__desc">Complete export of clients, debts, sessions, and action plans.</p>
              </div>
              <a href="/api/export/json" download="casefile-export.json" className="btn btn--primary">
                Download JSON
              </a>
            </div>
            <div className="export-action">
              <div>
                <p className="danger-action__label">Export clients as CSV</p>
                <p className="danger-action__desc">Flat spreadsheet of all clients and their current debt totals.</p>
              </div>
              <a href="/api/export/csv" download="casefile-clients.csv" className="btn btn--ghost">
                Download CSV
              </a>
            </div>
          </div>
        </section>

        {/* ---- Danger zone ---- */}
        <section className="settings-section settings-section--danger">
          <h3 className="settings-section__title settings-section__title--danger">Danger zone</h3>
          <p className="settings-section__desc">
            Type <strong>DELETE</strong> to confirm before any action below.
          </p>
          <input className="danger-confirm-input" placeholder="Type DELETE to confirm"
            value={confirmDanger} onChange={(e) => { setConfirmDanger(e.target.value); setDangerMsg(null); }} />
          {dangerMsg && <p className="form-error" style={{ marginBottom: "0.75rem" }}>{dangerMsg}</p>}
          <div className="danger-actions">
            <div className="danger-action">
              <div>
                <p className="danger-action__label">Sign out everywhere</p>
                <p className="danger-action__desc">Clears your session and returns to the login screen.</p>
              </div>
              <button className="btn btn--danger-solid" onClick={() => {
                if (confirmDanger !== "DELETE") { setDangerMsg("Type DELETE to confirm."); return; }
                logout();
              }}>Sign out</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
