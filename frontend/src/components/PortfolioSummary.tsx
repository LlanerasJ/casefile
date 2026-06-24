import type { PortfolioMetrics } from "../types";

interface Props {
  metrics: PortfolioMetrics;
}

const STATUS_ORDER = ["Active", "OnHold", "Completed", "Dropped"];

export default function PortfolioSummary({ metrics }: Props) {
  return (
    <section className="dashboard-section">
      <h3 className="detail-section__title">Portfolio overview</h3>

      <div className="metric-grid">
        <div className="metric-card">
          <span className="metric-card__label">Total clients</span>
          <span className="metric-card__value mono">{metrics.totalClients}</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__label">Debt under management</span>
          <span className="metric-card__value mono">
            ${metrics.totalDebtUnderManagement.toLocaleString()}
          </span>
        </div>
        <div className="metric-card metric-card--accent">
          <span className="metric-card__label">Debt eliminated to date</span>
          <span className="metric-card__value mono">${metrics.totalDebtEliminated.toLocaleString()}</span>
          <span className="metric-card__hint">via plan revisions</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__label">Avg. disposable income</span>
          <span className="metric-card__value mono">
            ${metrics.averageDisposableIncome.toLocaleString()}/mo
          </span>
        </div>
      </div>

      <div className="status-breakdown">
        {STATUS_ORDER.filter((s) => metrics.clientsByStatus[s] !== undefined).map((status) => (
          <div key={status} className="status-breakdown__item">
            <span className={`status-breakdown__dot status-breakdown__dot--${status.toLowerCase()}`} />
            <span className="status-breakdown__label">{status}</span>
            <span className="status-breakdown__count mono">{metrics.clientsByStatus[status]}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
