import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Creditor, CreditorStats } from "../types";
import { fetchCreditors, fetchCreditorStats } from "../api";

const CATEGORY_COLORS: Record<string, string> = {
  CreditCard: "var(--color-alert)",
  MedicalBill: "#7a6c4f",
  PersonalLoan: "#4f6d8b",
  StudentLoan: "#3d5a4c",
  Other: "var(--color-gray)",
};

function formatCurrency(n: number): string {
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export default function CreditorsPage() {
  const [creditors, setCreditors] = useState<Creditor[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [stats, setStats] = useState<CreditorStats | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  // Load creditor list on mount
  useEffect(() => {
    fetchCreditors()
      .then((data) => {
        setCreditors(data);
        // Default to the first creditor, but don't clobber a selection that a
        // ?creditor=<id> deep-link (from global search) already set.
        setSelectedId((prev) => prev ?? (data.length > 0 ? data[0].id : null));
      })
      .catch((err) => setError(err.message))
      .finally(() => setListLoading(false));
  }, []);

  // When global search sends us here with ?creditor=<id>, select that creditor.
  const creditorParam = searchParams.get("creditor");
  useEffect(() => {
    if (creditorParam === null) return;
    const id = Number(creditorParam);
    if (!Number.isNaN(id)) setSelectedId(id);
    setSearchParams({}, { replace: true });
  }, [creditorParam, setSearchParams]);

  // Load stats when selection changes
  useEffect(() => {
    if (selectedId === null) return;
    setDetailLoading(true);
    setStats(null);
    fetchCreditorStats(selectedId)
      .then(setStats)
      .catch((err) => setError(err.message))
      .finally(() => setDetailLoading(false));
  }, [selectedId]);

  return (
    <div className="app-body">
      {/* Left rail: creditor list */}
      <aside className="client-rail">
        <div className="client-rail__header">
          <p className="rail-section-label">Creditors</p>
        </div>
        {listLoading && <p className="rail-status">Loading creditors…</p>}
        {error && <p className="rail-status rail-status--error">{error}</p>}
        {!listLoading && creditors.length === 0 && (
          <p className="rail-status">No creditors yet. Add a debt to a client to create one.</p>
        )}
        <ul className="client-list">
          {creditors.map((c) => (
            <li key={c.id}>
              <button
                className={`client-list__item ${selectedId === c.id ? "client-list__item--active" : ""}`}
                onClick={() => setSelectedId(c.id)}
                aria-current={selectedId === c.id}
              >
                <span
                  className="client-list__status-dot"
                  style={{ backgroundColor: CATEGORY_COLORS[c.category] ?? "var(--color-gray)" }}
                />
                <span className="client-list__info">
                  <span className="client-list__name">{c.name}</span>
                  <span className="client-list__balance">{c.category}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* Main: creditor detail */}
      <main className="client-main">
        {detailLoading && <p className="detail-section__hint">Loading creditor details…</p>}

        {!detailLoading && stats && (
          <div className="client-detail">
            <div className="client-detail__header">
              <div>
                <p className="client-detail__eyebrow">Creditor</p>
                <h2 className="client-detail__name">{stats.creditor.name}</h2>
              </div>
              <span className="status-pill status-pill--active">{stats.creditor.category}</span>
            </div>

            {/* Contact info */}
            {(stats.creditor.phone || stats.creditor.website) && (
              <div className="creditor-contact">
                {stats.creditor.phone && (
                  <span className="creditor-contact__item">
                    <span className="creditor-contact__label">Phone</span>
                    <a href={`tel:${stats.creditor.phone}`} className="creditor-contact__value">
                      {stats.creditor.phone}
                    </a>
                  </span>
                )}
                {stats.creditor.website && (
                  <span className="creditor-contact__item">
                    <span className="creditor-contact__label">Website</span>
                    <a
                      href={stats.creditor.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="creditor-contact__value"
                    >
                      {stats.creditor.website}
                    </a>
                  </span>
                )}
              </div>
            )}

            {/* Portfolio stats */}
            <section className="summary-row">
              <div className="summary-stat">
                <span className="summary-stat__label">Clients affected</span>
                <span className="summary-stat__value mono">{stats.stats.clientCount}</span>
              </div>
              <div className="summary-stat">
                <span className="summary-stat__label">Total balance owed</span>
                <span className="summary-stat__value mono">{formatCurrency(stats.stats.totalBalance)}</span>
              </div>
              <div className="summary-stat">
                <span className="summary-stat__label">Avg. interest rate</span>
                <span className="summary-stat__value mono">{stats.stats.avgInterestRate.toFixed(2)}%</span>
              </div>
              <div className="summary-stat">
                <span className="summary-stat__label">Avg. balance per client</span>
                <span className="summary-stat__value mono">{formatCurrency(stats.stats.avgBalance)}</span>
              </div>
            </section>

            {/* Clients who owe this creditor */}
            <section className="detail-section">
              <h3 className="detail-section__title">Clients with this creditor</h3>
              {stats.debts.length === 0 ? (
                <p className="detail-section__hint">No active debts to this creditor.</p>
              ) : (
                <table className="debt-table">
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Status</th>
                      <th className="num">Balance</th>
                      <th className="num">APR</th>
                      <th className="num">Min. payment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.debts.map((debt) => (
                      <tr key={debt.id}>
                        <td>
                          {debt.client.firstName} {debt.client.lastName}
                        </td>
                        <td className="debt-table__type">{debt.client.status}</td>
                        <td className="num mono">{formatCurrency(debt.balance)}</td>
                        <td className="num mono">{debt.interestRate.toFixed(2)}%</td>
                        <td className="num mono">{formatCurrency(debt.minimumPayment)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        )}

        {!detailLoading && !stats && !listLoading && (
          <div className="empty-state">
            <p>Select a creditor to view details.</p>
          </div>
        )}
      </main>
    </div>
  );
}
