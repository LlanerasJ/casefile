import type { Client, Debt, Creditor, CreditorStats, Session, ActionPlan, PayoffProjection, AnalyticsResponse, SearchResults } from "./types";

// Requests go through Vite's dev proxy (see vite.config.ts), so "/api/..."
// is enough — no need to hardcode http://localhost:4000 here.

// Central fetch wrapper: injects the JWT from sessionStorage into every request.
// Reading directly from sessionStorage (rather than from React state) means this
// always has the most current token without needing context providers or prop drilling.
const TOKEN_KEY = "casefile_token";

async function apiFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = sessionStorage.getItem(TOKEN_KEY);
  return fetch(url, {
    ...options,
    headers: {
      ...(options.headers ?? {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    // If the server says our token is invalid, clear it so the app
    // redirects to login on the next AuthContext check.
    if (res.status === 401) {
      sessionStorage.removeItem(TOKEN_KEY);
    }
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? `Request failed: ${res.status}`);
  }
  // 204 No Content has no body to parse
  if (res.status === 204) return undefined as unknown as T;
  return res.json();
}

// --- Auth ---

export interface AuthPayload {
  token: string;
  counselor: { id: number; firstName: string; lastName: string; email: string };
}

export async function apiRegister(
  firstName: string, lastName: string, email: string, password: string
): Promise<AuthPayload> {
  const res = await fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ firstName, lastName, email, password }),
  });
  return handleResponse<AuthPayload>(res);
}

// Login can complete in one step, or — when the account has 2FA enabled —
// come back asking for a second factor. The caller inspects `twoFactorRequired`.
export type LoginResult = AuthPayload | { twoFactorRequired: true };

export async function apiLogin(
  email: string,
  password: string,
  totpToken?: string
): Promise<LoginResult> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, ...(totpToken ? { totpToken } : {}) }),
  });
  return handleResponse<LoginResult>(res);
}

// --- Two-factor authentication ---

export interface TwoFactorStatus {
  enabled: boolean;
  unusedBackupCodeCount: number;
}

export async function api2faStatus(): Promise<TwoFactorStatus> {
  const res = await apiFetch("/api/auth/2fa/status");
  return handleResponse<TwoFactorStatus>(res);
}

export interface TwoFactorSetup {
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
}

export async function api2faSetup(): Promise<TwoFactorSetup> {
  const res = await apiFetch("/api/auth/2fa/setup", { method: "POST" });
  return handleResponse<TwoFactorSetup>(res);
}

export async function api2faEnable(token: string): Promise<{ enabled: true; backupCodes: string[] }> {
  const res = await apiFetch("/api/auth/2fa/enable", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  return handleResponse(res);
}

export async function api2faDisable(password: string): Promise<{ enabled: false }> {
  const res = await apiFetch("/api/auth/2fa/disable", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  return handleResponse(res);
}

export async function api2faRegenerateBackupCodes(password: string): Promise<{ backupCodes: string[] }> {
  const res = await apiFetch("/api/auth/2fa/backup-codes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  return handleResponse(res);
}

export async function apiUpdateProfile(
  firstName: string, lastName: string, email: string
): Promise<AuthPayload> {
  const res = await apiFetch("/api/auth/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ firstName, lastName, email }),
  });
  return handleResponse<AuthPayload>(res);
}

export async function apiChangePassword(
  currentPassword: string, newPassword: string
): Promise<void> {
  const res = await apiFetch("/api/auth/password", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return handleResponse<void>(res);
}

export async function fetchClients(): Promise<Client[]> {
  const res = await apiFetch("/api/clients");
  return handleResponse<Client[]>(res);
}

export interface ClientInput {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  monthlyIncome: number;
  monthlyExpenses: number;
  status: Client["status"];
}

export async function createClient(input: ClientInput): Promise<Client> {
  const res = await apiFetch("/api/clients", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<Client>(res);
}

export async function updateClient(id: number, input: ClientInput): Promise<Client> {
  const res = await apiFetch(`/api/clients/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<Client>(res);
}

export async function deleteClient(id: number): Promise<void> {
  const res = await apiFetch(`/api/clients/${id}`, { method: "DELETE" });
  return handleResponse<void>(res);
}

// --- Creditors ---

export async function searchCreditors(query: string): Promise<Creditor[]> {
  if (!query.trim()) return [];
  const res = await apiFetch(`/api/creditors/search?q=${encodeURIComponent(query)}`);
  return handleResponse<Creditor[]>(res);
}

export async function fetchCreditors(): Promise<Creditor[]> {
  const res = await apiFetch("/api/creditors");
  return handleResponse<Creditor[]>(res);
}

export async function fetchCreditorStats(id: number): Promise<CreditorStats> {
  const res = await apiFetch(`/api/creditors/${id}/stats`);
  return handleResponse<CreditorStats>(res);
}

export interface CreditorInput {
  name: string;
  category?: string;
  phone?: string | null;
  website?: string | null;
}

export async function createCreditor(input: CreditorInput): Promise<Creditor> {
  const res = await apiFetch("/api/creditors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<Creditor>(res);
}

export async function updateCreditor(id: number, input: CreditorInput): Promise<Creditor> {
  const res = await apiFetch(`/api/creditors/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<Creditor>(res);
}

export async function deleteCreditor(id: number): Promise<void> {
  const res = await apiFetch(`/api/creditors/${id}`, { method: "DELETE" });
  return handleResponse<void>(res);
}

// --- Debts ---

// DebtInput uses creditorName rather than creditorId because the backend
// supports find-or-create: if a creditor with that name already exists, it
// reuses it; otherwise it creates a new one. This means the frontend debt
// form can work with a name (typed or selected from search results) without
// needing to know or pass the actual creditor id.
export interface DebtInput {
  creditorName: string;
  debtType: Debt["debtType"];
  balance: number;
  interestRate: number;
  minimumPayment: number;
}

export async function createDebt(clientId: number, input: DebtInput): Promise<Debt> {
  const res = await apiFetch(`/api/clients/${clientId}/debts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<Debt>(res);
}

export async function updateDebt(id: number, input: DebtInput): Promise<Debt> {
  const res = await apiFetch(`/api/debts/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<Debt>(res);
}

export async function deleteDebt(id: number): Promise<void> {
  const res = await apiFetch(`/api/debts/${id}`, { method: "DELETE" });
  return handleResponse<void>(res);
}

export async function fetchPayoffProjection(
  clientId: number,
  monthlyBudget?: number
): Promise<PayoffProjection> {
  const url = monthlyBudget
    ? `/api/clients/${clientId}/payoff-projection?monthlyBudget=${monthlyBudget}`
    : `/api/clients/${clientId}/payoff-projection`;

  const res = await apiFetch(url);
  return handleResponse<PayoffProjection>(res);
}

// --- Sessions ---

export interface SessionInput {
  sessionDate?: string; // ISO date string; defaults to now on the backend if omitted
  notes?: string | null;
  goalsDiscussed?: string | null;
  followUpNeeded: boolean;
  followUpDate?: string | null;
}

export async function fetchSessions(clientId: number): Promise<Session[]> {
  const res = await apiFetch(`/api/clients/${clientId}/sessions`);
  return handleResponse<Session[]>(res);
}

export async function createSession(clientId: number, input: SessionInput): Promise<Session> {
  const res = await apiFetch(`/api/clients/${clientId}/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<Session>(res);
}

export async function updateSession(id: number, input: SessionInput): Promise<Session> {
  const res = await apiFetch(`/api/sessions/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<Session>(res);
}

export async function deleteSession(id: number): Promise<void> {
  const res = await apiFetch(`/api/sessions/${id}`, { method: "DELETE" });
  return handleResponse<void>(res);
}

// --- Action Plans ---

export interface ActionPlanStepInput {
  debtId: number;
  payoffOrder: number;
  projectedPayoffMonth: number;
}

export interface ActionPlanInput {
  strategy: ActionPlan["strategy"];
  totalDebtAtCreation: number;
  projectedPayoffDate: string; // ISO date string
  totalInterestPaid: number;
  monthlyPaymentBudget: number;
  createdFromSessionId?: number | null;
  steps?: ActionPlanStepInput[];
}

export async function fetchActionPlans(clientId: number): Promise<ActionPlan[]> {
  const res = await apiFetch(`/api/clients/${clientId}/action-plans`);
  return handleResponse<ActionPlan[]>(res);
}

export async function createActionPlan(clientId: number, input: ActionPlanInput): Promise<ActionPlan> {
  const res = await apiFetch(`/api/clients/${clientId}/action-plans`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<ActionPlan>(res);
}

export async function deleteActionPlan(id: number): Promise<void> {
  const res = await apiFetch(`/api/action-plans/${id}`, { method: "DELETE" });
  return handleResponse<void>(res);
}


// --- Analytics ---

export async function fetchAnalytics(): Promise<AnalyticsResponse> {
  const res = await apiFetch("/api/analytics");
  return handleResponse<AnalyticsResponse>(res);
}

// --- Global search ---

export async function fetchSearch(query: string): Promise<SearchResults> {
  if (query.trim().length < 2) {
    return { clients: [], creditors: [], debts: [], sessions: [] };
  }
  const res = await apiFetch(`/api/search?q=${encodeURIComponent(query)}`);
  return handleResponse<SearchResults>(res);
}

// --- Payments ---

export async function fetchPayments(debtId: number): Promise<import("./types").Payment[]> {
  const res = await apiFetch(`/api/debts/${debtId}/payments`);
  return handleResponse(res);
}

export async function recordManualPayment(
  debtId: number,
  amount: number,
  note?: string,
  paymentDate?: string
): Promise<import("./types").Payment> {
  const res = await apiFetch(`/api/debts/${debtId}/payments/manual`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount, note, paymentDate }),
  });
  return handleResponse(res);
}

export async function createPaymentIntent(
  debtId: number,
  amount: number,
  note?: string
): Promise<import("./types").PaymentIntent> {
  const res = await apiFetch(`/api/debts/${debtId}/payments/intent`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount, note }),
  });
  return handleResponse(res);
}
