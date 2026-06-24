import { useState, useEffect, type FormEvent } from "react";
import { loadStripe, type Stripe, type StripeElements } from "@stripe/stripe-js";
import type { Debt, Payment } from "../types";
import { recordManualPayment, createPaymentIntent, fetchPayments } from "../api";
import Modal from "./Modal";

interface Props {
  debt: Debt;
  onClose: () => void;
  onPaymentRecorded: (updatedBalance: number) => void;
}

type PaymentMode = "manual" | "stripe";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short", day: "numeric", year: "numeric",
  });
}

export default function PaymentModal({ debt, onClose, onPaymentRecorded }: Props) {
  const [mode, setMode] = useState<PaymentMode>("manual");
  const [amount, setAmount] = useState(debt.minimumPayment.toString());
  const [note, setNote] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Stripe state
  const [stripe, setStripe] = useState<Stripe | null>(null);
  const [elements, setElements] = useState<StripeElements | null>(null);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [clientSecret, setClientSecret] = useState<string | null>(null);

  // Payment history
  const [payments, setPayments] = useState<Payment[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  useEffect(() => {
    fetchPayments(debt.id)
      .then(setPayments)
      .catch(() => {})
      .finally(() => setHistoryLoading(false));
  }, [debt.id]);

  // Initialize Stripe Elements when switching to Stripe mode
  async function initStripeElements(intentAmount: number) {
    setStripeLoading(true);
    setError(null);
    try {
      const intentData = await createPaymentIntent(debt.id, intentAmount, note || undefined);
      setClientSecret(intentData.clientSecret);

      const stripeInstance = await loadStripe(intentData.publishableKey);
      if (!stripeInstance) throw new Error("Failed to load Stripe.");
      setStripe(stripeInstance);

      // Mount Stripe Elements into the DOM
      const els = stripeInstance.elements({ clientSecret: intentData.clientSecret });
      const paymentElement = els.create("payment");
      setElements(els);

      // Small timeout to ensure the container div is rendered
      setTimeout(() => {
        const container = document.getElementById("stripe-payment-element");
        if (container) paymentElement.mount("#stripe-payment-element");
      }, 100);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setMode("manual");
    } finally {
      setStripeLoading(false);
    }
  }

  async function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const amountNum = Number(amount);
    if (Number.isNaN(amountNum) || amountNum <= 0) {
      setError("Enter a valid payment amount.");
      return;
    }
    setSubmitting(true);
    try {
      await recordManualPayment(debt.id, amountNum, note || undefined, paymentDate);
      setSuccess(true);
      onPaymentRecorded(Math.round((debt.balance - amountNum) * 100) / 100);
      // Refresh history
      const updated = await fetchPayments(debt.id);
      setPayments(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStripeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || !clientSecret) return;
    setError(null);
    setSubmitting(true);
    try {
      const { error: stripeError } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: window.location.href, // redirect back here on 3DS
        },
        redirect: "if_required",
      });

      if (stripeError) {
        setError(stripeError.message ?? "Payment failed.");
      } else {
        // Payment confirmed — balance update comes via webhook, but we
        // optimistically update the UI so the counselor sees the change.
        const amountNum = Number(amount);
        setSuccess(true);
        onPaymentRecorded(Math.round((debt.balance - amountNum) * 100) / 100);
        const updated = await fetchPayments(debt.id);
        setPayments(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  function handleModeSwitch(newMode: PaymentMode) {
    setMode(newMode);
    setError(null);
    setClientSecret(null);
    setStripe(null);
    setElements(null);
    if (newMode === "stripe") {
      const amountNum = Number(amount);
      if (!Number.isNaN(amountNum) && amountNum > 0) {
        initStripeElements(amountNum);
      }
    }
  }

  return (
    <Modal title={`Payment — ${debt.creditor.name}`} onClose={onClose}>
      <div className="payment-modal">
        {success ? (
          <div className="payment-success">
            <p className="settings-success" style={{ fontSize: "1rem" }}>
              Payment recorded successfully.
            </p>
            <p className="detail-section__hint">
              New balance: ${(Math.round((debt.balance - Number(amount)) * 100) / 100).toLocaleString()}
            </p>
            <div className="form-actions" style={{ marginTop: "1rem" }}>
              <button className="btn btn--primary" onClick={onClose}>Done</button>
            </div>
          </div>
        ) : (
          <>
            {/* Mode tabs */}
            <div className="strategy-tabs" style={{ marginBottom: "1.25rem" }} role="tablist">
              <button
                role="tab"
                aria-selected={mode === "manual"}
                className={`strategy-tab ${mode === "manual" ? "strategy-tab--active" : ""}`}
                onClick={() => handleModeSwitch("manual")}
                type="button"
              >
                Manual entry
              </button>
              <button
                role="tab"
                aria-selected={mode === "stripe"}
                className={`strategy-tab ${mode === "stripe" ? "strategy-tab--active" : ""}`}
                onClick={() => handleModeSwitch("stripe")}
                type="button"
              >
                Pay with card
              </button>
            </div>

            {/* Current balance info */}
            <div className="payment-balance-info">
              <span className="form-field__label">Current balance</span>
              <span className="mono" style={{ fontWeight: 500 }}>
                ${debt.balance.toLocaleString()}
              </span>
            </div>

            {/* Amount field — shared between modes */}
            <label className="form-field" style={{ marginBottom: "0.85rem" }}>
              <span className="form-field__label">Payment amount ($)</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                max={debt.balance}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </label>

            {mode === "manual" && (
              <form className="form" onSubmit={handleManualSubmit}>
                <label className="form-field">
                  <span className="form-field__label">Payment date</span>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span className="form-field__label">Note (optional)</span>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Paid by check, partial payment..."
                  />
                </label>
                {error && <p className="form-error">{error}</p>}
                <div className="form-actions">
                  <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
                  <button type="submit" className="btn btn--primary" disabled={submitting}>
                    {submitting ? "Recording…" : "Record payment"}
                  </button>
                </div>
              </form>
            )}

            {mode === "stripe" && (
              <form className="form" onSubmit={handleStripeSubmit}>
                {stripeLoading && (
                  <p className="detail-section__hint">Loading payment form…</p>
                )}
                {/* Stripe Elements mounts here */}
                <div id="stripe-payment-element" style={{ marginBottom: "1rem" }} />

                {error && <p className="form-error">{error}</p>}

                {!stripeLoading && clientSecret && (
                  <div className="form-actions">
                    <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
                    <button type="submit" className="btn btn--primary" disabled={submitting || !stripe}>
                      {submitting ? "Processing…" : `Pay $${Number(amount).toLocaleString()}`}
                    </button>
                  </div>
                )}

                <p className="form-hint" style={{ marginTop: "0.5rem" }}>
                  Payments are processed securely by Stripe. Card details never touch this server.
                </p>
              </form>
            )}
          </>
        )}

        {/* Payment history */}
        <div style={{ marginTop: "1.5rem", borderTop: "1px solid var(--color-border)", paddingTop: "1rem" }}>
          <h4 style={{ fontFamily: "var(--font-display)", fontSize: "0.95rem", margin: "0 0 0.75rem 0" }}>
            Payment history
          </h4>
          {historyLoading && <p className="detail-section__hint">Loading…</p>}
          {!historyLoading && payments.length === 0 && (
            <p className="detail-section__hint">No payments recorded yet.</p>
          )}
          {payments.map((p) => (
            <div key={p.id} className="payment-history-item">
              <div>
                <span className="payment-history-item__amount mono">-${p.amount.toLocaleString()}</span>
                <span className="payment-history-item__date">{formatDate(p.paymentDate)}</span>
                {p.stripePaymentIntentId && (
                  <span className="payment-history-item__badge">Stripe</span>
                )}
                {p.stripeStatus === "processing" && (
                  <span className="payment-history-item__badge payment-history-item__badge--pending">
                    Pending
                  </span>
                )}
              </div>
              <span className="payment-history-item__balance mono">
                → ${p.balanceAfter.toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
