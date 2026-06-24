import { useEffect, useState } from "react";
import type { AnalyticsResponse } from "../types";
import { fetchAnalytics } from "../api";
import PortfolioSummary from "../components/PortfolioSummary";
import DebtTrajectoryChart from "../components/DebtTrajectoryChart";
import ProductivityPanel from "../components/ProductivityPanel";

export default function DashboardPage() {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAnalytics()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="dashboard-page">
        <p className="detail-section__hint">Loading dashboard…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="dashboard-page">
        <p className="detail-section__hint detail-section__hint--error">Couldn't load the dashboard: {error}</p>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="dashboard-page">
      <PortfolioSummary metrics={data.portfolio} />

      <section className="dashboard-section">
        <h3 className="detail-section__title">Debt trajectory by client</h3>
        <p className="strategy-description">
          Each line tracks a client's total debt at the time each action plan was created — a direct view
          of progress (or setbacks) across plan revisions.
        </p>
        <DebtTrajectoryChart trajectories={data.trajectories} />
      </section>

      <ProductivityPanel productivity={data.productivity} />
    </div>
  );
}
