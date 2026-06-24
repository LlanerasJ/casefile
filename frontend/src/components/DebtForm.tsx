import { useState, useEffect, useRef, type FormEvent } from "react";
import type { Debt, Creditor } from "../types";
import type { DebtInput } from "../api";
import { searchCreditors } from "../api";

interface Props {
  initial?: Debt;
  onSubmit: (input: DebtInput) => Promise<void>;
  onCancel: () => void;
}

const DEBT_TYPE_OPTIONS: Debt["debtType"][] = [
  "CreditCard",
  "MedicalBill",
  "PersonalLoan",
  "StudentLoan",
  "Other",
];

const debtTypeLabel: Record<string, string> = {
  CreditCard: "Credit Card",
  MedicalBill: "Medical Bill",
  PersonalLoan: "Personal Loan",
  StudentLoan: "Student Loan",
  Other: "Other",
};

export default function DebtForm({ initial, onSubmit, onCancel }: Props) {
  // Creditor name: pre-filled from the existing creditor if editing
  const [creditorName, setCreditorName] = useState(initial?.creditor?.name ?? "");
  const [creditorSuggestions, setCreditorSuggestions] = useState<Creditor[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [debtType, setDebtType] = useState<Debt["debtType"]>(initial?.debtType ?? "Other");
  const [balance, setBalance] = useState(initial?.balance?.toString() ?? "");
  const [interestRate, setInterestRate] = useState(initial?.interestRate?.toString() ?? "");
  const [minimumPayment, setMinimumPayment] = useState(initial?.minimumPayment?.toString() ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Close suggestions when clicking outside the input+dropdown
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleCreditorInput(value: string) {
    setCreditorName(value);
    setShowSuggestions(true);

    // Debounce search so we don't fire on every keystroke
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(async () => {
      if (value.trim().length >= 2) {
        const results = await searchCreditors(value);
        setCreditorSuggestions(results);
      } else {
        setCreditorSuggestions([]);
      }
    }, 250);
  }

  function selectSuggestion(creditor: Creditor) {
    setCreditorName(creditor.name);
    setCreditorSuggestions([]);
    setShowSuggestions(false);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const balanceNum = Number(balance);
    const rateNum = Number(interestRate);
    const minPaymentNum = Number(minimumPayment);

    if (!creditorName.trim()) {
      setError("Creditor name is required.");
      return;
    }
    if (Number.isNaN(balanceNum) || balanceNum < 0) {
      setError("Balance must be a valid, non-negative number.");
      return;
    }
    if (Number.isNaN(rateNum) || rateNum < 0 || rateNum > 100) {
      setError("Interest rate must be between 0 and 100.");
      return;
    }
    if (Number.isNaN(minPaymentNum) || minPaymentNum < 0) {
      setError("Minimum payment must be a valid, non-negative number.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        creditorName: creditorName.trim(),
        debtType,
        balance: balanceNum,
        interestRate: rateNum,
        minimumPayment: minPaymentNum,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <div className="form-field" ref={wrapperRef}>
        <span className="form-field__label">Creditor name</span>
        <input
          value={creditorName}
          onChange={(e) => handleCreditorInput(e.target.value)}
          onFocus={() => creditorSuggestions.length > 0 && setShowSuggestions(true)}
          placeholder="Type to search or enter a new creditor"
          autoComplete="off"
          required
        />
        {showSuggestions && creditorSuggestions.length > 0 && (
          <ul className="creditor-suggestions">
            {creditorSuggestions.map((c) => (
              <li
                key={c.id}
                className="creditor-suggestions__item"
                onMouseDown={() => selectSuggestion(c)}
              >
                <span className="creditor-suggestions__name">{c.name}</span>
                <span className="creditor-suggestions__category">{c.category}</span>
              </li>
            ))}
          </ul>
        )}
        {creditorName.trim().length >= 2 && creditorSuggestions.length === 0 && showSuggestions && (
          <p className="creditor-new-hint">New creditor — will be created on save</p>
        )}
      </div>

      <label className="form-field">
        <span className="form-field__label">Debt type</span>
        <select value={debtType} onChange={(e) => setDebtType(e.target.value as Debt["debtType"])}>
          {DEBT_TYPE_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {debtTypeLabel[t]}
            </option>
          ))}
        </select>
      </label>

      <div className="form-row">
        <label className="form-field">
          <span className="form-field__label">Balance ($)</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            required
          />
        </label>
        <label className="form-field">
          <span className="form-field__label">Interest rate (APR %)</span>
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={interestRate}
            onChange={(e) => setInterestRate(e.target.value)}
            required
          />
        </label>
      </div>

      <label className="form-field">
        <span className="form-field__label">Minimum payment ($/mo)</span>
        <input
          type="number"
          min="0"
          step="0.01"
          value={minimumPayment}
          onChange={(e) => setMinimumPayment(e.target.value)}
          required
        />
      </label>

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          {submitting ? "Saving…" : initial ? "Save changes" : "Add debt"}
        </button>
      </div>
    </form>
  );
}
