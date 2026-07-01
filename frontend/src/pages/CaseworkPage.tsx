import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Client } from "../types";
import { fetchClients, createClient, type ClientInput } from "../api";
import ClientList from "../components/ClientList";
import ClientDetail from "../components/ClientDetail";
import Modal from "../components/Modal";
import ClientForm from "../components/ClientForm";

export default function CaseworkPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddClient, setShowAddClient] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  // When the global search sends us here with ?client=<id>, open that client.
  // We clear the param afterward so the URL stays clean and re-selecting the
  // same client from search (null -> id) still re-triggers this effect.
  const clientParam = searchParams.get("client");
  useEffect(() => {
    if (clientParam === null) return;
    const id = Number(clientParam);
    if (!Number.isNaN(id)) setSelectedClientId(id);
    setSearchParams({}, { replace: true });
  }, [clientParam, setSearchParams]);

  const loadClients = useCallback(
    async (preferredSelectionId?: number) => {
      const data = await fetchClients();
      setClients(data);

      // Keep the current selection if it still exists; otherwise fall back
      // to the preferred id (e.g. a newly created client) or the first client.
      setSelectedClientId((current) => {
        if (preferredSelectionId !== undefined) return preferredSelectionId;
        if (current !== null && data.some((c) => c.id === current)) return current;
        return data.length > 0 ? data[0].id : null;
      });

      return data;
    },
    []
  );

  useEffect(() => {
    loadClients()
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, [loadClients]);

  async function handleAddClient(input: ClientInput) {
    const newClient = await createClient(input);
    await loadClients(newClient.id);
    setShowAddClient(false);
  }

  const selectedClient = clients.find((c) => c.id === selectedClientId) ?? null;

  return (
    <div className="app-body">
      <aside className="client-rail">
        <div className="client-rail__header">
          <button className="btn btn--primary btn--block" onClick={() => setShowAddClient(true)}>
            + Add client
          </button>
        </div>
        {loading && <p className="rail-status">Loading clients…</p>}
        {error && <p className="rail-status rail-status--error">Couldn't load clients: {error}</p>}
        {!loading && !error && (
          <ClientList
            clients={clients}
            selectedClientId={selectedClientId}
            onSelect={setSelectedClientId}
          />
        )}
      </aside>

      <main className="client-main">
        {selectedClient ? (
          <ClientDetail
            client={selectedClient}
            onRefresh={() => { loadClients(selectedClient.id); }}
            onClientDeleted={() => { loadClients(); }}
          />
        ) : (
          !loading && (
            <div className="empty-state">
              <p>No client selected.</p>
              <p className="empty-state__hint">
                {clients.length === 0
                  ? "Add a client to get started."
                  : "Choose a name from the list to open their case."}
              </p>
            </div>
          )
        )}
      </main>

      {showAddClient && (
        <Modal title="Add a new client" onClose={() => setShowAddClient(false)}>
          <ClientForm onSubmit={handleAddClient} onCancel={() => setShowAddClient(false)} />
        </Modal>
      )}
    </div>
  );
}
