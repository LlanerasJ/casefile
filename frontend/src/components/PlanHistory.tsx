import { useEffect, useState } from "react";
import type { ActionPlan } from "../types";
import { fetchActionPlans } from "../api";

interface Props {
  clientId: number;
  refreshKey: number;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export default function PlanHistory({ clientId, refreshKey }: Props) {
  const [plans, setPlans] = useState<ActionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchActionPlans(clientId)
      .then(setPlans)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoading(false));
  }, [clientId, refreshKey]);

  if (loading) return <p className="detail-section__hint">Loading plan history…</p>;
  if (error) return <p className="detail-section__hint detail-section__hint--error">{error}</p>;
  if (plans.length === 0) {
    return (
      <p className="detail-section__hint">
        No action plans yet. Use a payoff projection above to create the first one.
      </p>
    );
  }

  return (
    <ol className="plan-ledger">
      {plans.map((plan) => (
        <li
          key={plan.id}
          className={`plan-ledger__entry ${plan.isActive ? "plan-ledger__entry--active" : "plan-ledger__entry--closed"}`}
        >
          <div className="plan-ledger__marker" aria-hidden="true" />
          <div className="plan-ledger__content">
            <div className="plan-ledger__top-row">
              <span className="plan-ledger__strategy">{plan.strategy}</span>
              {plan.isActive ? (
                <span className="plan-ledger__badge plan-ledger__badge--active">Active</span>
              ) : (
                <span className="plan-ledger__badge plan-ledger__badge--closed">Superseded</span>
              )}
            </div>
            <div className="plan-ledger__stats">
              <span className="mono">${plan.totalDebtAtCreation.toLocaleString()} debt</span>
              <span className="plan-ledger__sep">·</span>
              <span className="mono">${plan.totalInterestPaid.toLocaleString()} interest</span>
              <span className="plan-ledger__sep">·</span>
              <span className="mono">${plan.monthlyPaymentBudget.toLocaleString()}/mo</span>
            </div>
            <p className="plan-ledger__meta">
              Created {formatDate(plan.createdAt)} · debt-free by {formatDate(plan.projectedPayoffDate)}
              {plan.createdFromSessionId && " · from a logged session"}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
