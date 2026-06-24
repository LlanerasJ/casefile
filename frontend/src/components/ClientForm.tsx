import { useState, type FormEvent } from "react";
import type { Client } from "../types";
import type { ClientInput } from "../api";

interface Props {
  initial?: Client;
  onSubmit: (input: ClientInput) => Promise<void>;
  onCancel: () => void;
}

const STATUS_OPTIONS: Client["status"][] = ["Active", "OnHold", "Completed", "Dropped"];

export default function ClientForm({ initial, onSubmit, onCancel }: Props) {
  const [firstName, setFirstName] = useState(initial?.firstName ?? "");
  const [lastName, setLastName] = useState(initial?.lastName ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [monthlyIncome, setMonthlyIncome] = useState(initial?.monthlyIncome?.toString() ?? "");
  const [monthlyExpenses, setMonthlyExpenses] = useState(initial?.monthlyExpenses?.toString() ?? "");
  const [status, setStatus] = useState<Client["status"]>(initial?.status ?? "Active");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const income = Number(monthlyIncome);
    const expenses = Number(monthlyExpenses);

    if (!firstName.trim() || !lastName.trim()) {
      setError("First and last name are required.");
      return;
    }
    if (Number.isNaN(income) || income < 0) {
      setError("Monthly income must be a valid, non-negative number.");
      return;
    }
    if (Number.isNaN(expenses) || expenses < 0) {
      setError("Monthly expenses must be a valid, non-negative number.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim() || null,
        phone: phone.trim() || null,
        monthlyIncome: income,
        monthlyExpenses: expenses,
        status,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <div className="form-row">
        <label className="form-field">
          <span className="form-field__label">First name</span>
          <input value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
        </label>
        <label className="form-field">
          <span className="form-field__label">Last name</span>
          <input value={lastName} onChange={(e) => setLastName(e.target.value)} required />
        </label>
      </div>

      <div className="form-row">
        <label className="form-field">
          <span className="form-field__label">Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="form-field">
          <span className="form-field__label">Phone</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
      </div>

      <div className="form-row">
        <label className="form-field">
          <span className="form-field__label">Monthly income</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={monthlyIncome}
            onChange={(e) => setMonthlyIncome(e.target.value)}
            required
          />
        </label>
        <label className="form-field">
          <span className="form-field__label">Monthly expenses</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={monthlyExpenses}
            onChange={(e) => setMonthlyExpenses(e.target.value)}
            required
          />
        </label>
      </div>

      <label className="form-field">
        <span className="form-field__label">Status</span>
        <select value={status} onChange={(e) => setStatus(e.target.value as Client["status"])}>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          {submitting ? "Saving…" : initial ? "Save changes" : "Add client"}
        </button>
      </div>
    </form>
  );
}
