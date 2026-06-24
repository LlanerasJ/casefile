export interface Creditor {
  id: number;
  name: string;
  category: string;
  phone: string | null;
  website: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreditorDebtRow {
  id: number;
  balance: number;
  interestRate: number;
  minimumPayment: number;
  clientId: number;
  client: { firstName: string; lastName: string; status: string };
}

export interface CreditorStats {
  creditor: Creditor;
  stats: {
    clientCount: number;
    totalBalance: number;
    avgInterestRate: number;
    avgBalance: number;
  };
  debts: CreditorDebtRow[];
}

// --- Global search ---

export interface SearchClientResult {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  status: string;
}

export interface SearchCreditorResult {
  id: number;
  name: string;
  category: string;
}

export interface SearchDebtResult {
  id: number;
  balance: number;
  interestRate: number;
  debtType: string;
  creditor: { id: number; name: string };
  client: { id: number; firstName: string; lastName: string };
}

export interface SearchSessionResult {
  id: number;
  sessionDate: string;
  notes: string | null;
  goalsDiscussed: string | null;
  client: { id: number; firstName: string; lastName: string };
}

export interface SearchResults {
  clients: SearchClientResult[];
  creditors: SearchCreditorResult[];
  debts: SearchDebtResult[];
  sessions: SearchSessionResult[];
}

export interface Debt {
  id: number;
  clientId: number;
  creditorId: number;
  creditor: Creditor;
  debtType: "CreditCard" | "MedicalBill" | "PersonalLoan" | "StudentLoan" | "Other";
  balance: number;
  interestRate: number;
  minimumPayment: number;
  createdAt: string;
  updatedAt: string;
}

export interface Client {
  id: number;
  counselorId: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  monthlyIncome: number;
  monthlyExpenses: number;
  status: "Active" | "OnHold" | "Completed" | "Dropped";
  createdAt: string;
  updatedAt: string;
  debts: Debt[];
}

export interface ActionPlanStep {
  id: number;
  actionPlanId: number;
  debtId: number;
  payoffOrder: number;
  projectedPayoffMonth: number;
}

export interface ActionPlan {
  id: number;
  clientId: number;
  createdFromSessionId: number | null;
  supersedesPlanId: number | null;
  strategy: "Snowball" | "Avalanche";
  totalDebtAtCreation: number;
  projectedPayoffDate: string;
  totalInterestPaid: number;
  monthlyPaymentBudget: number;
  isActive: boolean;
  createdAt: string;
  steps?: ActionPlanStep[];
}

export interface Session {
  id: number;
  clientId: number;
  counselorId: number;
  resultingActionPlanId: number | null;
  sessionDate: string;
  notes: string | null;
  goalsDiscussed: string | null;
  followUpNeeded: boolean;
  followUpDate: string | null;
  createdAt: string;
}

// --- Payoff projection (snowball/avalanche calculator response) ---

export interface PayoffStep {
  debtId: number;
  creditorName: string;
  payoffOrder: number;
  projectedPayoffMonth: number;
}

export interface PayoffResult {
  strategy: "Snowball" | "Avalanche";
  totalMonths: number;
  totalInterestPaid: number;
  projectedPayoffDate: string;
  steps: PayoffStep[];
}

export interface PayoffProjection {
  clientId: number;
  monthlyBudget: number;
  snowball: PayoffResult;
  avalanche: PayoffResult;
}

// --- Analytics dashboard ---

export interface PortfolioMetrics {
  totalClients: number;
  clientsByStatus: Record<string, number>;
  totalDebtUnderManagement: number;
  totalDebtEliminated: number;
  averageDisposableIncome: number;
}

export interface ClientDebtTrajectoryPoint {
  planId: number;
  createdAt: string;
  strategy: string;
  totalDebtAtCreation: number;
  isActive: boolean;
}

export interface ClientTrajectory {
  clientId: number;
  clientName: string;
  trajectory: ClientDebtTrajectoryPoint[];
}

export interface CounselorProductivity {
  sessionsThisWeek: number;
  sessionsThisMonth: number;
  clientsWithOverdueFollowUp: number;
  clientsWithUpcomingFollowUp: number;
  averageDaysBetweenSessions: number | null;
}

export interface AnalyticsResponse {
  portfolio: PortfolioMetrics;
  trajectories: ClientTrajectory[];
  productivity: CounselorProductivity;
}



// --- Payments ---

export interface Payment {
  id: number;
  debtId: number;
  amount: number;
  balanceAfter: number;
  paymentDate: string;
  note: string | null;
  stripePaymentIntentId: string | null;
  stripeStatus: string | null;
  createdAt: string;
}

export interface PaymentIntent {
  clientSecret: string;
  paymentIntentId: string;
  amount: number;
  publishableKey: string;
}
