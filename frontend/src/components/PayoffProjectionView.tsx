import { useEffect, useState } from "react";
import type { PayoffProjection, PayoffResult } from "../types";
import { fetchPayoffProjection, createActionPlan, type ActionPlanInput } from "../api";
import Modal from "./Modal";
import CreatePlanForm from "./CreatePlanForm";

interface Props {
  clientId: number;
  totalDebt: number;
  onPlanCreated?: () => void;
}

type Strategy = "Snowball" | "Avalanche";

function formatPayoffDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long" });
}

function monthsToYearsAndMonths(totalMonths: number): string {
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  const parts: string[] = [];
  if (years > 0) parts.push(`${years} yr${years > 1 ? "s" : ""}`);
  if (months > 0 || years === 0) parts.push(`${months} mo`);
  return parts.join(" ");
}

export default function PayoffProjectionView({ clientId, totalDebt, onPlanCreated }: Props) {
  const [projection, setProjection] = useState<PayoffProjection | null>(null);
  const [activeTab, setActiveTab] = useState<Strategy>("Snowball");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreatePlan, setShowCreatePlan] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setProjection(null);

    fetchPayoffProjection(clientId)
      .then(setProjection)
      .catch((err) => setError(String(err.message ?? err)))
      .finally(() => setLoading(false));
  }, [clientId]);

  if (loading) {
    return <p className="detail-section__hint">Calculating payoff projection…</p>;
  }

  if (error) {
    return <p className="detail-section__hint detail-section__hint--error">Couldn't calculate a projection: {error}</p>;
  }

  if (!projection) {
    return null;
  }

  const active: PayoffResult = activeTab === "Snowball" ? projection.snowball : projection.avalanche;
  const other: PayoffResult = activeTab === "Snowball" ? projection.avalanche : projection.snowball;
  const interestSaved = other.totalInterestPaid - active.totalInterestPaid;

  async function handleCreatePlan(input: ActionPlanInput) {
    await createActionPlan(clientId, input);
    setShowCreatePlan(false);
    onPlanCreated?.();
  }

  return (
    <div className="payoff-projection">
      <div className="strategy-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={activeTab === "Snowball"}
          className={`strategy-tab ${activeTab === "Snowball" ? "strategy-tab--active" : ""}`}
          onClick={() => setActiveTab("Snowball")}
        >
          Snowball
        </button>
        <button
          role="tab"
          aria-selected={activeTab === "Avalanche"}
          className={`strategy-tab ${activeTab === "Avalanche" ? "strategy-tab--active" : ""}`}
          onClick={() => setActiveTab("Avalanche")}
        >
          Avalanche
        </button>
      </div>

      <p className="strategy-description">
        {activeTab === "Snowball"
          ? "Pays off the smallest balance first, then rolls that payment into the next smallest — built for quick, motivating wins."
          : "Pays off the highest interest rate first — minimizes total interest paid over the life of the plan."}
      </p>

      <div className="summary-row summary-row--compact">
        <div className="summary-stat">
          <span className="summary-stat__label">Payoff time</span>
          <span className="summary-stat__value mono">{monthsToYearsAndMonths(active.totalMonths)}</span>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Total interest</span>
          <span className="summary-stat__value mono">${active.totalInterestPaid.toLocaleString()}</span>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Debt-free by</span>
          <span className="summary-stat__value mono">{formatPayoffDate(active.projectedPayoffDate)}</span>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">vs. {activeTab === "Snowball" ? "Avalanche" : "Snowball"}</span>
          <span
            className={`summary-stat__value mono ${interestSaved > 0 ? "summary-stat__value--good" : interestSaved < 0 ? "summary-stat__value--bad" : ""}`}
          >
            {interestSaved === 0
              ? "Same interest"
              : interestSaved > 0
                ? `Saves $${interestSaved.toLocaleString()}`
                : `Costs $${Math.abs(interestSaved).toLocaleString()} more`}
          </span>
        </div>
      </div>

      <ol className="payoff-order">
        {active.steps.map((step) => (
          <li key={step.debtId} className="payoff-order__item">
            <span className="payoff-order__rank mono">{step.payoffOrder}</span>
            <span className="payoff-order__name">{step.creditorName}</span>
            <span className="payoff-order__month mono">Month {step.projectedPayoffMonth}</span>
          </li>
        ))}
      </ol>

      <div className="payoff-projection__actions">
        <button className="btn btn--primary" onClick={() => setShowCreatePlan(true)}>
          Use this {activeTab.toLowerCase()} plan
        </button>
      </div>

      {showCreatePlan && (
        <Modal title={`Save ${activeTab} plan`} onClose={() => setShowCreatePlan(false)}>
          <CreatePlanForm
            result={active}
            totalDebtAtCreation={totalDebt}
            onSubmit={handleCreatePlan}
            onCancel={() => setShowCreatePlan(false)}
          />
        </Modal>
      )}
    </div>
  );
}
