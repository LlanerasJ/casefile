import { useEffect, useState } from "react";
import type { Session } from "../types";
import { fetchSessions, createSession, deleteSession, type SessionInput } from "../api";
import Modal from "./Modal";
import SessionForm from "./SessionForm";

interface Props {
  clientId: number;
  onSessionLogged?: () => void;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export default function SessionLog({ clientId, onSessionLogged }: Props) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  async function load() {
    setLoading(true);
    try {
      const data = await fetchSessions(clientId);
      setSessions(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  async function handleAdd(input: SessionInput) {
    await createSession(clientId, input);
    await load();
    setShowAdd(false);
    onSessionLogged?.();
  }

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await deleteSession(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      <div className="detail-section__header">
        <h3 className="detail-section__title">Session log</h3>
        <button className="btn btn--primary btn--small" onClick={() => setShowAdd(true)}>
          + Log session
        </button>
      </div>

      {loading && <p className="detail-section__hint">Loading sessions…</p>}
      {error && <p className="detail-section__hint detail-section__hint--error">{error}</p>}

      {!loading && !error && sessions.length === 0 && (
        <p className="detail-section__hint">No sessions logged yet.</p>
      )}

      {!loading && sessions.length > 0 && (
        <ul className="session-log">
          {sessions.map((session) => (
            <li key={session.id} className="session-log__item">
              <div className="session-log__header">
                <span className="session-log__date">{formatDate(session.sessionDate)}</span>
                <div className="session-log__header-right">
                  {session.followUpNeeded && session.followUpDate && (
                    <span className="session-log__followup">
                      Follow-up by {formatDate(session.followUpDate)}
                    </span>
                  )}
                  {session.resultingActionPlanId && (
                    <span className="session-log__plan-tag">Produced a plan</span>
                  )}
                  <button
                    className="btn btn--ghost btn--small btn--danger"
                    onClick={() => handleDelete(session.id)}
                    disabled={deletingId === session.id}
                  >
                    {deletingId === session.id ? "Removing…" : "Delete"}
                  </button>
                </div>
              </div>
              {session.notes && <p className="session-log__notes">{session.notes}</p>}
              {session.goalsDiscussed && (
                <p className="session-log__goals">
                  <span className="session-log__goals-label">Goals: </span>
                  {session.goalsDiscussed}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {showAdd && (
        <Modal title="Log a session" onClose={() => setShowAdd(false)}>
          <SessionForm onSubmit={handleAdd} onCancel={() => setShowAdd(false)} />
        </Modal>
      )}
    </div>
  );
}
