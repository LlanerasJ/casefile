import { useState, type FormEvent } from "react";
import type { SessionInput } from "../api";

interface Props {
  onSubmit: (input: SessionInput) => Promise<void>;
  onCancel: () => void;
}

function todayInputValue(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function SessionForm({ onSubmit, onCancel }: Props) {
  const [sessionDate, setSessionDate] = useState(todayInputValue());
  const [notes, setNotes] = useState("");
  const [goalsDiscussed, setGoalsDiscussed] = useState("");
  const [followUpNeeded, setFollowUpNeeded] = useState(false);
  const [followUpDate, setFollowUpDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (followUpNeeded && !followUpDate) {
      setError("Pick a follow-up date, or turn off the follow-up toggle.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        sessionDate: new Date(sessionDate).toISOString(),
        notes: notes.trim() || null,
        goalsDiscussed: goalsDiscussed.trim() || null,
        followUpNeeded,
        followUpDate: followUpNeeded && followUpDate ? new Date(followUpDate).toISOString() : null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <label className="form-field">
        <span className="form-field__label">Session date</span>
        <input type="date" value={sessionDate} onChange={(e) => setSessionDate(e.target.value)} required />
      </label>

      <label className="form-field">
        <span className="form-field__label">Notes</span>
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="What was discussed in this session?"
        />
      </label>

      <label className="form-field">
        <span className="form-field__label">Goals discussed</span>
        <textarea
          rows={2}
          value={goalsDiscussed}
          onChange={(e) => setGoalsDiscussed(e.target.value)}
          placeholder="Any goals the client committed to?"
        />
      </label>

      <label className="form-checkbox">
        <input
          type="checkbox"
          checked={followUpNeeded}
          onChange={(e) => setFollowUpNeeded(e.target.checked)}
        />
        <span>This client needs a follow-up</span>
      </label>

      {followUpNeeded && (
        <label className="form-field">
          <span className="form-field__label">Follow-up date</span>
          <input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
        </label>
      )}

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          {submitting ? "Saving…" : "Log session"}
        </button>
      </div>
    </form>
  );
}
