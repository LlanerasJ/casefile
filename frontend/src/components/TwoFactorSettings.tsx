import { useEffect, useState } from "react";
import {
  api2faStatus, api2faSetup, api2faEnable, api2faDisable, api2faRegenerateBackupCodes,
  type TwoFactorStatus, type TwoFactorSetup,
} from "../api";

type Phase = "loading" | "idle" | "enrolling";

// Small presentational block for the one-time backup codes. Shown once, right
// after enabling or regenerating — the plaintext codes never come back again.
function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard?.writeText(codes.join("\n")).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="twofa-backup">
      <p className="settings-section__desc">
        <strong>Save these backup codes now.</strong> Each one works once if you lose access
        to your authenticator app. They won't be shown again.
      </p>
      <ul className="twofa-backup__grid">
        {codes.map((c) => <li key={c} className="twofa-backup__code mono">{c}</li>)}
      </ul>
      <div className="form-actions" style={{ gap: "0.5rem" }}>
        <button type="button" className="btn btn--ghost" onClick={copy}>
          {copied ? "Copied!" : "Copy codes"}
        </button>
        <button type="button" className="btn btn--primary" onClick={onDone}>
          I've saved them
        </button>
      </div>
    </div>
  );
}

export default function TwoFactorSettings() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Enrollment
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [code, setCode] = useState("");

  // One-time codes to display after enable / regenerate
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  // Password-gated actions (disable / regenerate)
  const [disablePw, setDisablePw] = useState("");
  const [regenPw, setRegenPw] = useState("");
  const [showDisable, setShowDisable] = useState(false);
  const [showRegen, setShowRegen] = useState(false);

  async function refreshStatus() {
    try {
      const s = await api2faStatus();
      setStatus(s);
      setPhase("idle");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase("idle");
    }
  }

  useEffect(() => { refreshStatus(); }, []);

  async function startSetup() {
    setError(null);
    setBusy(true);
    try {
      const s = await api2faSetup();
      setSetup(s);
      setCode("");
      setPhase("enrolling");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmEnable() {
    setError(null);
    setBusy(true);
    try {
      const res = await api2faEnable(code.trim());
      setBackupCodes(res.backupCodes);
      setSetup(null);
      setPhase("idle");
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setError(null);
    setBusy(true);
    try {
      await api2faDisable(disablePw);
      setDisablePw("");
      setShowDisable(false);
      setBackupCodes(null);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function regenerate() {
    setError(null);
    setBusy(true);
    try {
      const res = await api2faRegenerateBackupCodes(regenPw);
      setRegenPw("");
      setShowRegen(false);
      setBackupCodes(res.backupCodes);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-section">
      <div className="settings-section__header">
        <div>
          <h3 className="settings-section__title">Two-factor authentication</h3>
          <p className="settings-section__desc">
            Add a second step at login using an authenticator app (Google Authenticator,
            Authy, 1Password, etc.). Free and works offline.
          </p>
        </div>
        {status && (
          <span className={`status-pill ${status.enabled ? "status-pill--active" : ""}`}>
            {status.enabled ? "Enabled" : "Disabled"}
          </span>
        )}
      </div>

      {phase === "loading" && <p className="settings-section__desc">Loading…</p>}

      {error && <p className="form-error" style={{ marginBottom: "0.75rem" }}>{error}</p>}

      {/* One-time backup codes take over the section when present */}
      {backupCodes ? (
        <BackupCodes codes={backupCodes} onDone={() => setBackupCodes(null)} />
      ) : (
        <>
          {/* Disabled + not enrolling → offer to enable */}
          {phase === "idle" && status && !status.enabled && (
            <button className="btn btn--primary" onClick={startSetup} disabled={busy}>
              {busy ? "Starting…" : "Enable two-factor authentication"}
            </button>
          )}

          {/* Enrollment: scan QR, confirm a code */}
          {phase === "enrolling" && setup && (
            <div className="twofa-enroll">
              <ol className="twofa-enroll__steps">
                <li>Scan this QR code with your authenticator app.</li>
                <li>Enter the 6-digit code it shows to finish.</li>
              </ol>
              <div className="twofa-enroll__body">
                <img className="twofa-enroll__qr" src={setup.qrDataUrl} alt="2FA QR code" />
                <div className="twofa-enroll__manual">
                  <p className="pref-item__desc">Can't scan? Enter this key manually:</p>
                  <code className="twofa-enroll__secret mono">{setup.secret}</code>
                </div>
              </div>
              <label className="form-field" style={{ maxWidth: "220px" }}>
                <span className="form-field__label">6-digit code</span>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoFocus
                  autoComplete="one-time-code"
                  placeholder="123456"
                />
              </label>
              <div className="form-actions" style={{ gap: "0.5rem" }}>
                <button className="btn btn--primary" onClick={confirmEnable} disabled={busy || code.trim().length === 0}>
                  {busy ? "Verifying…" : "Verify & enable"}
                </button>
                <button className="btn btn--ghost" onClick={() => { setPhase("idle"); setSetup(null); setError(null); }} disabled={busy}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Enabled → manage */}
          {phase === "idle" && status && status.enabled && (
            <div className="twofa-manage">
              <p className="settings-section__desc">
                {status.unusedBackupCodeCount} backup code{status.unusedBackupCodeCount === 1 ? "" : "s"} remaining.
              </p>

              <div className="twofa-manage__actions">
                {/* Regenerate backup codes */}
                {!showRegen ? (
                  <button className="btn btn--ghost" onClick={() => { setShowRegen(true); setShowDisable(false); setError(null); }}>
                    Regenerate backup codes
                  </button>
                ) : (
                  <div className="twofa-passform">
                    <label className="form-field">
                      <span className="form-field__label">Confirm your password to regenerate</span>
                      <input type="password" value={regenPw} onChange={(e) => setRegenPw(e.target.value)} autoComplete="current-password" />
                    </label>
                    <div className="form-actions" style={{ gap: "0.5rem" }}>
                      <button className="btn btn--primary" onClick={regenerate} disabled={busy || !regenPw}>Regenerate</button>
                      <button className="btn btn--ghost" onClick={() => { setShowRegen(false); setRegenPw(""); }}>Cancel</button>
                    </div>
                  </div>
                )}

                {/* Disable */}
                {!showDisable ? (
                  <button className="btn btn--danger-solid" onClick={() => { setShowDisable(true); setShowRegen(false); setError(null); }}>
                    Disable
                  </button>
                ) : (
                  <div className="twofa-passform">
                    <label className="form-field">
                      <span className="form-field__label">Confirm your password to disable</span>
                      <input type="password" value={disablePw} onChange={(e) => setDisablePw(e.target.value)} autoComplete="current-password" />
                    </label>
                    <div className="form-actions" style={{ gap: "0.5rem" }}>
                      <button className="btn btn--danger-solid" onClick={disable} disabled={busy || !disablePw}>Disable 2FA</button>
                      <button className="btn btn--ghost" onClick={() => { setShowDisable(false); setDisablePw(""); }}>Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
