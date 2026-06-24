import type { CounselorProductivity } from "../types";

interface Props {
  productivity: CounselorProductivity;
}

export default function ProductivityPanel({ productivity }: Props) {
  const hasOverdue = productivity.clientsWithOverdueFollowUp > 0;

  return (
    <section className="dashboard-section">
      <h3 className="detail-section__title">Counselor activity</h3>

      <div className="metric-grid">
        <div className="metric-card">
          <span className="metric-card__label">Sessions this week</span>
          <span className="metric-card__value mono">{productivity.sessionsThisWeek}</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__label">Sessions this month</span>
          <span className="metric-card__value mono">{productivity.sessionsThisMonth}</span>
        </div>
        <div className={`metric-card ${hasOverdue ? "metric-card--alert" : ""}`}>
          <span className="metric-card__label">Overdue follow-ups</span>
          <span className="metric-card__value mono">{productivity.clientsWithOverdueFollowUp}</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__label">Due within 7 days</span>
          <span className="metric-card__value mono">{productivity.clientsWithUpcomingFollowUp}</span>
        </div>
      </div>

      <p className="detail-section__hint">
        {productivity.averageDaysBetweenSessions !== null
          ? `Clients are seen roughly every ${productivity.averageDaysBetweenSessions} days on average.`
          : "Not enough session history yet to calculate an average cadence."}
      </p>
    </section>
  );
}
