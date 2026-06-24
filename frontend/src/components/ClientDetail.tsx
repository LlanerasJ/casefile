import { useState } from "react";
import type { Client, Debt } from "../types";
import {
  updateClient,
  deleteClient,
  createDebt,
  updateDebt,
  deleteDebt,
  type ClientInput,
  type DebtInput,
} from "../api";
import PayoffProjectionView from "./PayoffProjectionView";
import PlanHistory from "./PlanHistory";
import SessionLog from "./SessionLog";
import Modal from "./Modal";
import ClientForm from "./ClientForm";
import DebtForm from "./DebtForm";
import PaymentModal from "./PaymentModal";

interface Props {
  client: Client;
  onRefresh: () => Promise<void> | void;
  onClientDeleted: () => Promise<void> | void;
}

const debtTypeLabel: Record<string, string> = {
  CreditCard: "Credit Card",
  MedicalBill: "Medical Bill",
  PersonalLoan: "Personal Loan",
  StudentLoan: "Student Loan",
  Other: "Other",
};

type DebtModalState = { mode: "add" } | { mode: "edit"; debt: Debt } | null;

export default function ClientDetail({ client, onRefresh, onClientDeleted }: Props) {
  const [showEditClient, setShowEditClient] = useState(false);
  const [confirmDeleteClient, setConfirmDeleteClient] = useState(false);
  const [debtModal, setDebtModal] = useState<DebtModalState>(null);
  const [debtError, setDebtError] = useState<string | null>(null);
  const [deletingDebtId, setDeletingDebtId] = useState<number | null>(null);
  const [paymentDebt, setPaymentDebt] = useState<Debt | null>(null);
  const [planHistoryRefreshKey, setPlanHistoryRefreshKey] = useState(0);

  const totalBalance = client.debts.reduce((sum, d) => sum + d.balance, 0);
  const totalMinPayment = client.debts.reduce((sum, d) => sum + d.minimumPayment, 0);
  const disposableIncome = client.monthlyIncome - client.monthlyExpenses;

  async function handleEditClient(input: ClientInput) {
    await updateClient(client.id, input);
    await onRefresh();
    setShowEditClient(false);
  }

  async function handleDeleteClient() {
    await deleteClient(client.id);
    setConfirmDeleteClient(false);
    await onClientDeleted();
  }

  async function handleDebtSubmit(input: DebtInput) {
    if (debtModal?.mode === "edit") {
      await updateDebt(debtModal.debt.id, input);
    } else {
      await createDebt(client.id, input);
    }
    await onRefresh();
    setDebtModal(null);
  }

  async function handleDeleteDebt(debt: Debt) {
    setDebtError(null);
    setDeletingDebtId(debt.id);
    try {
      await deleteDebt(debt.id);
      await onRefresh();
    } catch (err) {
      setDebtError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingDebtId(null);
    }
  }

  function handlePlanCreated() {
    setPlanHistoryRefreshKey((k) => k + 1);
  }

  return (
    <div className="client-detail">
      <div className="client-detail__header">
        <div>
          <p className="client-detail__eyebrow">Case file</p>
          <h2 className="client-detail__name">
            {client.firstName} {client.lastName}
          </h2>
        </div>
        <div className="client-detail__header-actions">
          <span className={`status-pill status-pill--${client.status.toLowerCase()}`}>
            {client.status}
          </span>
          <button className="btn btn--ghost btn--small" onClick={() => setShowEditClient(true)}>
            Edit
          </button>
          <button
            className="btn btn--ghost btn--small btn--danger"
            onClick={() => setConfirmDeleteClient(true)}
          >
            Delete
          </button>
        </div>
      </div>

      <section className="summary-row">
        <div className="summary-stat">
          <span className="summary-stat__label">Total debt</span>
          <span className="summary-stat__value mono">${totalBalance.toLocaleString()}</span>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Monthly income</span>
          <span className="summary-stat__value mono">${client.monthlyIncome.toLocaleString()}</span>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Disposable income</span>
          <span className="summary-stat__value mono">${disposableIncome.toLocaleString()}</span>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Min. payments due</span>
          <span className="summary-stat__value mono">${totalMinPayment.toLocaleString()}</span>
        </div>
      </section>

      <section className="detail-section">
        <div className="detail-section__header">
          <h3 className="detail-section__title">Debts on file</h3>
          <button className="btn btn--primary btn--small" onClick={() => setDebtModal({ mode: "add" })}>
            + Add debt
          </button>
        </div>

        {debtError && <p className="form-error">{debtError}</p>}

        {client.debts.length === 0 ? (
          <p className="detail-section__hint">No debts on file yet.</p>
        ) : (
          <table className="debt-table">
            <thead>
              <tr>
                <th>Creditor</th>
                <th>Type</th>
                <th className="num">Balance</th>
                <th className="num">APR</th>
                <th className="num">Min. payment</th>
                <th className="debt-table__actions-col"></th>
              </tr>
            </thead>
            <tbody>
              {client.debts.map((debt) => (
                <tr key={debt.id}>
                  <td>{debt.creditor.name}</td>
                  <td className="debt-table__type">{debtTypeLabel[debt.debtType] ?? debt.debtType}</td>
                  <td className="num mono">${debt.balance.toLocaleString()}</td>
                  <td className="num mono">{debt.interestRate.toFixed(2)}%</td>
                  <td className="num mono">${debt.minimumPayment.toLocaleString()}</td>
                  <td className="debt-table__actions">
                    <button
                      className="btn btn--primary btn--small"
                      onClick={() => setPaymentDebt(debt)}
                    >
                      Pay
                    </button>
                    <button
                      className="btn btn--ghost btn--small"
                      onClick={() => setDebtModal({ mode: "edit", debt })}
                    >
                      Edit
                    </button>
                    <button
                      className="btn btn--ghost btn--small btn--danger"
                      onClick={() => handleDeleteDebt(debt)}
                      disabled={deletingDebtId === debt.id}
                    >
                      {deletingDebtId === debt.id ? "Removing…" : "Delete"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="detail-section">
        <h3 className="detail-section__title">Payoff projection</h3>
        {client.debts.length > 0 ? (
          <PayoffProjectionView
            clientId={client.id}
            totalDebt={totalBalance}
            onPlanCreated={handlePlanCreated}
            key={client.id}
          />
        ) : (
          <p className="detail-section__hint">Add a debt to this client to generate a payoff projection.</p>
        )}
      </section>

      <section className="detail-section">
        <h3 className="detail-section__title">Action plan history</h3>
        <PlanHistory clientId={client.id} refreshKey={planHistoryRefreshKey} key={`history-${client.id}`} />
      </section>

      <section className="detail-section">
        <SessionLog clientId={client.id} key={`sessions-${client.id}`} />
      </section>

      {showEditClient && (
        <Modal title="Edit client" onClose={() => setShowEditClient(false)}>
          <ClientForm initial={client} onSubmit={handleEditClient} onCancel={() => setShowEditClient(false)} />
        </Modal>
      )}

      {confirmDeleteClient && (
        <Modal title="Delete client?" onClose={() => setConfirmDeleteClient(false)}>
          <p className="confirm-text">
            This will permanently delete {client.firstName} {client.lastName} along with all of their debts,
            sessions, and action plan history. This can't be undone.
          </p>
          <div className="form-actions">
            <button className="btn btn--ghost" onClick={() => setConfirmDeleteClient(false)}>
              Cancel
            </button>
            <button className="btn btn--danger-solid" onClick={handleDeleteClient}>
              Delete permanently
            </button>
          </div>
        </Modal>
      )}

      {paymentDebt && (
        <PaymentModal
          debt={paymentDebt}
          onClose={() => setPaymentDebt(null)}
          onPaymentRecorded={() => {
            setPaymentDebt(null);
            // Wait 1.5s for the Stripe webhook to update the balance
            // before re-fetching, so the user sees the updated balance
            // without needing to manually refresh.
            setTimeout(() => onRefresh(), 1500);
          }}
        />
      )}

      {debtModal && (
        <Modal
          title={debtModal.mode === "edit" ? "Edit debt" : "Add a debt"}
          onClose={() => setDebtModal(null)}
        >
          <DebtForm
            initial={debtModal.mode === "edit" ? debtModal.debt : undefined}
            onSubmit={handleDebtSubmit}
            onCancel={() => setDebtModal(null)}
          />
        </Modal>
      )}
    </div>
  );
}
