import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import type { SearchResults } from "../types";
import { fetchSearch } from "../api";

interface FlatResult {
  key: string;
  label: string;
  sublabel: string;
  onNavigate: () => void;
}

function truncate(str: string | null | undefined, max: number): string {
  if (!str) return "";
  return str.length > max ? str.slice(0, max) + "…" : str;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short", day: "numeric", year: "numeric",
  });
}

export default function GlobalSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigate = useNavigate();

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const clickedInside =
        inputRef.current?.contains(e.target as Node) ||
        dropdownRef.current?.contains(e.target as Node);
      if (!clickedInside) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Debounced search — fires 300ms after the user stops typing
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (query.trim().length < 2) {
      setResults(null);
      setOpen(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await fetchSearch(query);
        setResults(data);
        setOpen(true);
        setActiveIndex(-1);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  function close() {
    setOpen(false);
    setQuery("");
    setResults(null);
    setActiveIndex(-1);
  }

  // Build a single flat list for arrow-key navigation across all groups
  const flatResults = useCallback((): FlatResult[] => {
    if (!results) return [];
    const flat: FlatResult[] = [];

    results.clients.forEach((c) => flat.push({
      key: `client-${c.id}`,
      label: `${c.firstName} ${c.lastName}`,
      sublabel: `Client · ${c.status}${c.email ? ` · ${c.email}` : ""}`,
      onNavigate: () => { navigate(`/?client=${c.id}`); close(); },
    }));

    results.creditors.forEach((c) => flat.push({
      key: `creditor-${c.id}`,
      label: c.name,
      sublabel: `Creditor · ${c.category}`,
      onNavigate: () => { navigate(`/creditors?creditor=${c.id}`); close(); },
    }));

    results.debts.forEach((d) => flat.push({
      key: `debt-${d.id}`,
      label: `${d.creditor.name} — ${d.client.firstName} ${d.client.lastName}`,
      sublabel: `Debt · $${d.balance.toLocaleString()} at ${d.interestRate}%`,
      onNavigate: () => { navigate(`/?client=${d.client.id}`); close(); },
    }));

    results.sessions.forEach((s) => flat.push({
      key: `session-${s.id}`,
      label: `${s.client.firstName} ${s.client.lastName} — ${formatDate(s.sessionDate)}`,
      sublabel: `Session · ${truncate(s.notes ?? s.goalsDiscussed, 60)}`,
      onNavigate: () => { navigate(`/?client=${s.client.id}`); close(); },
    }));

    return flat;
  }, [results, navigate]);

  function handleKeyDown(e: React.KeyboardEvent) {
    const flat = flatResults();
    if (e.key === "Escape") { setOpen(false); return; }
    if (!open || flat.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex((i) => Math.min(i + 1, flat.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex((i) => Math.max(i - 1, -1)); }
    else if (e.key === "Enter" && activeIndex >= 0) { e.preventDefault(); flat[activeIndex]?.onNavigate(); }
  }

  const flat = flatResults();
  const isEmpty = results !== null && flat.length === 0 && query.trim().length >= 2;

  // Render one group within the dropdown, tracking globalIndex for keyboard nav
  function renderGroup(title: string, startIndex: number, items: FlatResult[]) {
    if (items.length === 0) return null;
    return (
      <div key={title} className="global-search__group">
        <p className="global-search__group-label">{title}</p>
        {items.map((item, i) => {
          const idx = startIndex + i;
          return (
            <button
              key={item.key}
              className={`global-search__result ${activeIndex === idx ? "global-search__result--active" : ""}`}
              onMouseDown={() => item.onNavigate()}
              onMouseEnter={() => setActiveIndex(idx)}
              role="option"
              aria-selected={activeIndex === idx}
            >
              <span className="global-search__result-label">{item.label}</span>
              <span className="global-search__result-sub">{item.sublabel}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const clientItems = flat.filter((f) => f.key.startsWith("client-"));
  const creditorItems = flat.filter((f) => f.key.startsWith("creditor-"));
  const debtItems = flat.filter((f) => f.key.startsWith("debt-"));
  const sessionItems = flat.filter((f) => f.key.startsWith("session-"));

  return (
    <div className="global-search">
      <div className="global-search__input-wrap">
        <span className="global-search__icon" aria-hidden="true">⌕</span>
        <input
          ref={inputRef}
          type="search"
          className="global-search__input"
          placeholder="Search clients, creditors, debts…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results && flat.length > 0 && setOpen(true)}
          onKeyDown={handleKeyDown}
          aria-label="Global search"
          aria-autocomplete="list"
          aria-expanded={open}
        />
        {loading && <span className="global-search__spinner" aria-hidden="true" />}
      </div>

      {open && (flat.length > 0 || isEmpty) && (
        <div className="global-search__dropdown" ref={dropdownRef} role="listbox">
          {isEmpty && <p className="global-search__empty">No results for "{query}"</p>}
          {renderGroup("Clients", 0, clientItems)}
          {renderGroup("Creditors", clientItems.length, creditorItems)}
          {renderGroup("Debts", clientItems.length + creditorItems.length, debtItems)}
          {renderGroup("Sessions", clientItems.length + creditorItems.length + debtItems.length, sessionItems)}
        </div>
      )}
    </div>
  );
}
