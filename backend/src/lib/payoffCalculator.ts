// Debt payoff calculator: simulates paying off a set of debts month by month
// under either the "snowball" (smallest balance first) or "avalanche"
// (highest interest rate first) strategy.
//
// Core mechanic for both strategies:
//   1. Apply each debt's minimum payment.
//   2. Apply whatever's left of the monthly budget entirely to the current
//      "target" debt (the one at the front of the priority order).
//   3. Accrue interest on every remaining balance.
//   4. When the target debt hits zero, it drops out of rotation and its
//      minimum payment gets rolled into the extra payment going forward —
//      this is the "snowball" effect that gives the strategy its name,
//      and it applies to avalanche too, just with a different target order.
//   5. Repeat until every debt is paid off.

export interface DebtInput {
  id: number;
  creditorName: string;
  balance: number;
  interestRate: number; // APR as a percentage, e.g. 24.99
  minimumPayment: number;
}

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
  projectedPayoffDate: string; // ISO date string
  steps: PayoffStep[];
}

interface SimDebt {
  id: number;
  creditorName: string;
  balance: number;
  monthlyRate: number; // interestRate / 100 / 12
  minimumPayment: number;
  paidOffMonth: number | null;
}

const MAX_MONTHS = 600; // 50-year safety cap so a misconfigured budget can't loop forever

/**
 * Orders debts by priority for a given strategy.
 * Snowball: smallest balance first. Avalanche: highest interest rate first.
 * Ties broken by debt id for stable, deterministic ordering.
 */
function priorityOrder(debts: SimDebt[], strategy: "Snowball" | "Avalanche"): SimDebt[] {
  const remaining = debts.filter((d) => d.balance > 0);
  return remaining.sort((a, b) => {
    if (strategy === "Snowball") {
      if (a.balance !== b.balance) return a.balance - b.balance;
    } else {
      if (a.monthlyRate !== b.monthlyRate) return b.monthlyRate - a.monthlyRate;
    }
    return a.id - b.id;
  });
}

/**
 * Runs the month-by-month simulation for a single strategy.
 *
 * Throws if monthlyBudget is less than the sum of all minimum payments,
 * since the debts would never be paid off (or would even grow) — that's
 * a real input-validation error, not something to silently miscalculate.
 */
export function calculatePayoffPlan(
  debts: DebtInput[],
  monthlyBudget: number,
  strategy: "Snowball" | "Avalanche",
  startDate: Date = new Date()
): PayoffResult {
  if (debts.length === 0) {
    throw new Error("Cannot calculate a payoff plan with no debts.");
  }

  const totalMinimums = debts.reduce((sum, d) => sum + d.minimumPayment, 0);
  if (monthlyBudget < totalMinimums) {
    throw new Error(
      `Monthly budget ($${monthlyBudget.toFixed(2)}) is less than the sum of minimum payments ($${totalMinimums.toFixed(2)}). Debts cannot be paid off under this budget.`
    );
  }

  const sim: SimDebt[] = debts.map((d) => ({
    id: d.id,
    creditorName: d.creditorName,
    balance: d.balance,
    monthlyRate: d.interestRate / 100 / 12,
    minimumPayment: d.minimumPayment,
    paidOffMonth: null,
  }));

  let totalInterestPaid = 0;
  let month = 0;

  while (sim.some((d) => d.balance > 0)) {
    month++;
    if (month > MAX_MONTHS) {
      throw new Error(
        "Payoff projection exceeded 50 years — check that the monthly budget and debt details are realistic."
      );
    }

    // Step 1: accrue this month's interest on every remaining balance.
    for (const debt of sim) {
      if (debt.balance > 0) {
        const interest = debt.balance * debt.monthlyRate;
        debt.balance += interest;
        totalInterestPaid += interest;
      }
    }

    // Step 2: pay minimums on every remaining debt.
    let leftoverBudget = monthlyBudget;
    for (const debt of sim) {
      if (debt.balance <= 0) continue;
      const payment = Math.min(debt.minimumPayment, debt.balance);
      debt.balance -= payment;
      leftoverBudget -= payment;
    }

    // Step 3: whatever's left of the budget (minimums + freed-up "snowball"
    // amounts from already-paid-off debts) goes entirely to the current
    // top-priority debt.
    const ordered = priorityOrder(sim, strategy);
    if (ordered.length > 0 && leftoverBudget > 0) {
      const target = ordered[0];
      const extraPayment = Math.min(leftoverBudget, target.balance);
      target.balance -= extraPayment;
    }

    // Step 4: record any debts that hit zero this month.
    for (const debt of sim) {
      if (debt.balance <= 0.005 && debt.paidOffMonth === null) {
        debt.balance = 0;
        debt.paidOffMonth = month;
      }
    }
  }

  // Build the step list in the order each debt was actually paid off.
  const steps: PayoffStep[] = sim
    .slice()
    .sort((a, b) => (a.paidOffMonth ?? Infinity) - (b.paidOffMonth ?? Infinity))
    .map((debt, index) => ({
      debtId: debt.id,
      creditorName: debt.creditorName,
      payoffOrder: index + 1,
      projectedPayoffMonth: debt.paidOffMonth ?? month,
    }));

  const payoffDate = new Date(startDate);
  payoffDate.setMonth(payoffDate.getMonth() + month);

  return {
    strategy,
    totalMonths: month,
    totalInterestPaid: Math.round(totalInterestPaid * 100) / 100,
    projectedPayoffDate: payoffDate.toISOString(),
    steps,
  };
}

/**
 * Convenience wrapper: runs both strategies and returns them side by side,
 * so the API can serve both in a single request and let the frontend
 * tab between them without a second round-trip.
 */
export function calculateBothStrategies(
  debts: DebtInput[],
  monthlyBudget: number,
  startDate: Date = new Date()
): { snowball: PayoffResult; avalanche: PayoffResult } {
  return {
    snowball: calculatePayoffPlan(debts, monthlyBudget, "Snowball", startDate),
    avalanche: calculatePayoffPlan(debts, monthlyBudget, "Avalanche", startDate),
  };
}
