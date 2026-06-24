import { useState, type FormEvent } from "react";
import type { PayoffResult } from "../types";
import type { ActionPlanInput } from "../api";

interface Props {
  result: PayoffResult;
  totalDebtAtCreation: number;
  onSubmit: (input: ActionPlanInput) => Promise<void>;
  onCancel: () => void;
}

export default function CreatePlanForm({ result, totalDebtAtCreation, onSubmit, onCancel }: Props) {
  // Pre-filled directly from the calculator's output for whichever strategy
  // tab was active when "Use this plan" was clicked. All fields stay editable,
  // since the counselor should be able to round, adjust, or override based
  // on judgment the algorithm doesn't have visibility into.
  const [totalInterestPaid, setTotalInterestPaid] = useState(result.totalInterestPaid.toString());
  const [projectedPayoffDate, setProjectedPayoffDate] = useState(
    new Date(result.projectedPayoffDate).toISOString().slice(0, 10)
  );
  const [monthlyPaymentBudget, setMonthlyPaymentBudget] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const interest = Number(totalInterestPaid);
    const budget = Number(monthlyPaymentBudget);

    if (Number.isNaN(interest) || interest < 0) {
      setError("Total interest paid must be a valid, non-negative number.");
      return;
    }
    if (Number.isNaN(budget) || budget <= 0) {
      setError("Monthly payment budget must be a positive number.");
      return;
    }
    const payoffDate = new Date(projectedPayoffDate);
    if (Number.isNaN(payoffDate.getTime())) {
      setError("Projected payoff date must be valid.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        strategy: result.strategy,
        totalDebtAtCreation,
        projectedPayoffDate: payoffDate.toISOString(),
        totalInterestPaid: interest,
        monthlyPaymentBudget: budget,
        steps: result.steps.map((s) => ({
          debtId: s.debtId,
          payoffOrder: s.payoffOrder,
          projectedPayoffMonth: s.projectedPayoffMonth,
        })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <p className="confirm-text">
        This will save a <strong>{result.strategy}</strong> plan based on the projection shown. If this
        client already has an active plan, it will be marked as superseded and preserved in their history.
      </p>

      <label className="form-field">
        <span className="form-field__label">Monthly payment budget ($)</span>
        <input
          type="number"
          min="0"
          step="0.01"
          value={monthlyPaymentBudget}
          onChange={(e) => setMonthlyPaymentBudget(e.target.value)}
          placeholder="e.g. 450"
          required
        />
      </label>

      <div className="form-row">
        <label className="form-field">
          <span className="form-field__label">Total interest paid ($)</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={totalInterestPaid}
            onChange={(e) => setTotalInterestPaid(e.target.value)}
          />
        </label>
        <label className="form-field">
          <span className="form-field__label">Projected payoff date</span>
          <input
            type="date"
            value={projectedPayoffDate}
            onChange={(e) => setProjectedPayoffDate(e.target.value)}
          />
        </label>
      </div>

      <p className="form-hint">
        These numbers are pre-filled from the {result.strategy.toLowerCase()} projection — adjust them if needed.
      </p>

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          {submitting ? "Saving…" : "Save as active plan"}
        </button>
      </div>
    </form>
  );
}
