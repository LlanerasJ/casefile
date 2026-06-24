import type { Client } from "../types";

interface Props {
  clients: Client[];
  selectedClientId: number | null;
  onSelect: (id: number) => void;
}

const statusColor: Record<Client["status"], string> = {
  Active: "var(--color-accent)",
  OnHold: "var(--color-alert)",
  Completed: "var(--color-gray)",
  Dropped: "var(--color-gray)",
};

function totalBalance(client: Client): number {
  return client.debts.reduce((sum, d) => sum + d.balance, 0);
}

export default function ClientList({ clients, selectedClientId, onSelect }: Props) {
  if (clients.length === 0) {
    return (
      <div className="empty-state">
        <p>No clients yet.</p>
        <p className="empty-state__hint">Run the seed script to load sample cases.</p>
      </div>
    );
  }

  return (
    <ul className="client-list">
      {clients.map((client) => {
        const isSelected = client.id === selectedClientId;
        return (
          <li key={client.id}>
            <button
              className={`client-list__item ${isSelected ? "client-list__item--active" : ""}`}
              onClick={() => onSelect(client.id)}
              aria-current={isSelected}
            >
              <span
                className="client-list__status-dot"
                style={{ backgroundColor: statusColor[client.status] }}
                aria-hidden="true"
              />
              <span className="client-list__info">
                <span className="client-list__name">
                  {client.firstName} {client.lastName}
                </span>
                <span className="client-list__balance mono">
                  ${totalBalance(client).toLocaleString()}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
