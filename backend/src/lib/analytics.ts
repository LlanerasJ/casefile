import { PrismaClient } from "@prisma/client";

// Analytics aggregation logic, separated from the route handler for the same
// reason payoffCalculator.ts is separate: this is real business logic
// (deciding what "debt eliminated" or "follow-up overdue" actually means),
// not just a database query, so it deserves to be testable and readable
// on its own rather than buried inline in an Express handler.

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
  clientsWithUpcomingFollowUp: number; // due within the next 7 days
  averageDaysBetweenSessions: number | null; // null if not enough data
}

export interface AnalyticsResponse {
  portfolio: PortfolioMetrics;
  trajectories: ClientTrajectory[];
  productivity: CounselorProductivity;
}

function startOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0 = Sunday
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}

function startOfMonth(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), 1);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Portfolio-wide metrics: a snapshot of the entire caseload.
 *
 * "Debt eliminated" is defined as the sum of totalDebtAtCreation across every
 * superseded plan (isActive: false) minus the totalDebtAtCreation of whatever
 * plan replaced it. This isn't the same as "debt paid off" in a strict
 * accounting sense — it's a proxy based on how much smaller each new plan's
 * starting balance was compared to what it replaced, which is the only data
 * actually captured in the snapshots. That distinction matters and is worth
 * being able to explain if asked: this is a designed approximation, not a
 * precise ledger of every dollar paid.
 */
export async function getPortfolioMetrics(prisma: PrismaClient): Promise<PortfolioMetrics> {
  const clients = await prisma.client.findMany({
    select: { id: true, status: true, monthlyIncome: true, monthlyExpenses: true },
  });

  const clientsByStatus: Record<string, number> = {};
  let totalDisposableIncome = 0;
  for (const client of clients) {
    clientsByStatus[client.status] = (clientsByStatus[client.status] ?? 0) + 1;
    totalDisposableIncome += client.monthlyIncome - client.monthlyExpenses;
  }

  const debts = await prisma.debt.findMany({ select: { balance: true } });
  const totalDebtUnderManagement = debts.reduce((sum, d) => sum + d.balance, 0);

  // Debt eliminated: for every plan that was superseded, find what replaced
  // it and credit the difference. A superseded plan with no successor
  // (shouldn't normally happen, since supersession always implies a successor
  // exists) is skipped defensively rather than causing a crash.
  const supersededPlans = await prisma.actionPlan.findMany({
    where: { isActive: false },
    select: { id: true, totalDebtAtCreation: true },
  });

  let totalDebtEliminated = 0;
  if (supersededPlans.length > 0) {
    const supersededIds = supersededPlans.map((p) => p.id);
    const successors = await prisma.actionPlan.findMany({
      where: { supersedesPlanId: { in: supersededIds } },
      select: { supersedesPlanId: true, totalDebtAtCreation: true },
    });
    const successorByPredecessorId = new Map(
      successors.map((s) => [s.supersedesPlanId as number, s.totalDebtAtCreation])
    );

    for (const plan of supersededPlans) {
      const successorDebt = successorByPredecessorId.get(plan.id);
      if (successorDebt !== undefined) {
        totalDebtEliminated += Math.max(0, plan.totalDebtAtCreation - successorDebt);
      }
    }
  }

  return {
    totalClients: clients.length,
    clientsByStatus,
    totalDebtUnderManagement: Math.round(totalDebtUnderManagement * 100) / 100,
    totalDebtEliminated: Math.round(totalDebtEliminated * 100) / 100,
    averageDisposableIncome:
      clients.length > 0 ? Math.round((totalDisposableIncome / clients.length) * 100) / 100 : 0,
  };
}

/**
 * Per-client debt trajectory: for each client, their plan history sorted
 * oldest to newest, showing how totalDebtAtCreation changed across
 * revisions. This is the direct visual payoff of the version-history design
 * — data we've had since the schema was built, just not graphed yet.
 */
export async function getClientTrajectories(prisma: PrismaClient): Promise<ClientTrajectory[]> {
  const clients = await prisma.client.findMany({
    select: {
      id: true,
      firstName: true,
      lastName: true,
      actionPlans: {
        select: { id: true, createdAt: true, strategy: true, totalDebtAtCreation: true, isActive: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  return clients
    .filter((c) => c.actionPlans.length > 0)
    .map((c) => ({
      clientId: c.id,
      clientName: `${c.firstName} ${c.lastName}`,
      trajectory: c.actionPlans.map((p) => ({
        planId: p.id,
        createdAt: p.createdAt.toISOString(),
        strategy: p.strategy,
        totalDebtAtCreation: p.totalDebtAtCreation,
        isActive: p.isActive,
      })),
    }));
}

/**
 * Counselor productivity: activity-based metrics rather than outcome-based.
 * Useful for a counselor or supervisor checking on caseload health day to day.
 */
export async function getCounselorProductivity(prisma: PrismaClient): Promise<CounselorProductivity> {
  const now = new Date();
  const weekStart = startOfWeek(now);
  const monthStart = startOfMonth(now);
  const sevenDaysFromNow = new Date(now);
  sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

  const [sessionsThisWeek, sessionsThisMonth, overdueFollowUps, upcomingFollowUps, allSessions] =
    await Promise.all([
      prisma.session.count({ where: { sessionDate: { gte: weekStart } } }),
      prisma.session.count({ where: { sessionDate: { gte: monthStart } } }),
      prisma.session.findMany({
        where: { followUpNeeded: true, followUpDate: { lt: now } },
        select: { clientId: true },
        distinct: ["clientId"],
      }),
      prisma.session.findMany({
        where: { followUpNeeded: true, followUpDate: { gte: now, lte: sevenDaysFromNow } },
        select: { clientId: true },
        distinct: ["clientId"],
      }),
      prisma.session.findMany({
        select: { clientId: true, sessionDate: true },
        orderBy: [{ clientId: "asc" }, { sessionDate: "asc" }],
      }),
    ]);

  // Average days between sessions, computed per-client then averaged across
  // clients with at least two sessions (a single session has no "gap" to measure).
  const sessionsByClient = new Map<number, Date[]>();
  for (const s of allSessions) {
    const list = sessionsByClient.get(s.clientId) ?? [];
    list.push(s.sessionDate);
    sessionsByClient.set(s.clientId, list);
  }

  const gapsInDays: number[] = [];
  for (const dates of sessionsByClient.values()) {
    for (let i = 1; i < dates.length; i++) {
      const gapMs = dates[i].getTime() - dates[i - 1].getTime();
      gapsInDays.push(gapMs / (1000 * 60 * 60 * 24));
    }
  }

  const averageDaysBetweenSessions =
    gapsInDays.length > 0
      ? Math.round((gapsInDays.reduce((sum, g) => sum + g, 0) / gapsInDays.length) * 10) / 10
      : null;

  return {
    sessionsThisWeek,
    sessionsThisMonth,
    clientsWithOverdueFollowUp: overdueFollowUps.length,
    clientsWithUpcomingFollowUp: upcomingFollowUps.length,
    averageDaysBetweenSessions,
  };
}

export async function getAnalytics(prisma: PrismaClient): Promise<AnalyticsResponse> {
  const [portfolio, trajectories, productivity] = await Promise.all([
    getPortfolioMetrics(prisma),
    getClientTrajectories(prisma),
    getCounselorProductivity(prisma),
  ]);

  return { portfolio, trajectories, productivity };
}
