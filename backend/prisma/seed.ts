import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import { ClientStatus, DebtType, PayoffStrategy } from "../src/constants";

const prisma = new PrismaClient();

// All "recent activity" dates are computed relative to whenever the seed runs,
// so the dashboard always shows data landing over the past few days/weeks.
const NOW = new Date();
function daysAgo(n: number): Date {
  const d = new Date(NOW);
  d.setDate(d.getDate() - n);
  return d;
}
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// Creates a plausible payment history for a single debt, ending at its current
// balance. `entries` are oldest-first; balanceAfter is back-computed so the most
// recent payment leaves the debt at exactly `currentBalance`.
async function addPaymentHistory(
  debtId: number,
  currentBalance: number,
  entries: { amount: number; daysAgo: number; note?: string; stripe?: boolean }[]
) {
  const total = entries.reduce((s, e) => s + e.amount, 0);
  let bal = currentBalance + total; // balance before the first of these payments
  for (const e of entries) {
    bal -= e.amount;
    await prisma.payment.create({
      data: {
        debtId,
        amount: e.amount,
        balanceAfter: round2(bal),
        paymentDate: daysAgo(e.daysAgo),
        note: e.note ?? null,
        stripeStatus: e.stripe ? "succeeded" : null,
        stripePaymentIntentId: e.stripe ? `pi_seed_${debtId}_${e.daysAgo}` : null,
      },
    });
  }
}

async function main() {
  console.log("Seeding database...");

  // Clear existing data so this script is safely re-runnable.
  // The Session<->ActionPlan circular reference (Session.resultingActionPlanId
  // and ActionPlan.createdFromSessionId) means we can't simply delete in
  // dependency order — both sides have Restrict behavior. The fix is to null
  // out both FK columns first, breaking the cycle, then delete in order.
  await prisma.session.updateMany({ data: { resultingActionPlanId: null } });
  await prisma.actionPlan.updateMany({ data: { createdFromSessionId: null, supersedesPlanId: null } });
  await prisma.actionPlanStep.deleteMany();
  await prisma.actionPlan.deleteMany();
  await prisma.session.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.debt.deleteMany();
  await prisma.creditor.deleteMany();
  await prisma.client.deleteMany();
  // NOTE: the counselor is intentionally NOT deleted here. It's upserted by
  // email below so its id stays stable across reseeds — otherwise every reseed
  // hands the counselor a new id and invalidates any existing login token.

  // --- Counselor ---
  // Password is "password123" — change after seeding in any real environment.
  const passwordHash = await bcrypt.hash("password123", 12);
  // Upsert by email (a unique field) so the counselor keeps the same id every
  // time this script runs. That way a browser session stays valid after a
  // reseed instead of pointing at a now-deleted counselor.
  const counselor = await prisma.counselor.upsert({
    where: { email: "maria.alvarez@example.com" },
    update: {
      firstName: "Maria",
      lastName: "Alvarez",
      passwordHash,
    },
    create: {
      firstName: "Maria",
      lastName: "Alvarez",
      email: "maria.alvarez@example.com",
      passwordHash,
    },
  });

  // --- Creditors ---
  // Created once each, then referenced by id from every debt below — this is
  // the "shared creditor" model: if two clients both owed Visa Platinum, both
  // of their debts would point at this same row rather than each having their
  // own separate copy of "Visa Platinum."
  const creditorData = [
    { name: "Visa Platinum", category: DebtType.CreditCard, phone: "1-800-847-2911", website: "https://www.visa.com" },
    { name: "Regional Medical Center", category: DebtType.MedicalBill, phone: "555-0199", website: null },
    { name: "SoFi", category: DebtType.PersonalLoan, phone: "1-855-456-7634", website: "https://www.sofi.com" },
    { name: "Chase Sapphire", category: DebtType.CreditCard, phone: "1-800-432-3117", website: "https://www.chase.com" },
    { name: "Discover It", category: DebtType.CreditCard, phone: "1-800-347-2683", website: "https://www.discover.com" },
    { name: "Federal Student Aid", category: DebtType.StudentLoan, phone: "1-800-433-3243", website: "https://studentaid.gov" },
    { name: "Capital One Quicksilver", category: DebtType.CreditCard, phone: "1-800-227-4825", website: "https://www.capitalone.com" },
    { name: "Amex Gold", category: DebtType.CreditCard, phone: "1-800-528-4800", website: "https://www.americanexpress.com" },
    { name: "Citi Double Cash", category: DebtType.CreditCard, phone: "1-800-950-5114", website: "https://www.citi.com" },
    { name: "Navient", category: DebtType.StudentLoan, phone: "1-800-722-1300", website: "https://www.navient.com" },
    { name: "Wells Fargo Auto", category: DebtType.Other, phone: "1-800-289-8004", website: "https://www.wellsfargo.com" },
    { name: "County Hospital", category: DebtType.MedicalBill, phone: "555-0147", website: null },
    { name: "LendingClub", category: DebtType.PersonalLoan, phone: "1-888-596-3157", website: "https://www.lendingclub.com" },
  ];

  const creditors: Record<string, { id: number }> = {};
  for (const c of creditorData) {
    const created = await prisma.creditor.create({ data: c });
    creditors[c.name] = created;
  }

  // --- Client 1: Jordan, with a single active plan (straightforward case) ---
  const jordan = await prisma.client.create({
    data: {
      counselorId: counselor.id,
      firstName: "Jordan",
      lastName: "Reyes",
      email: "jordan.reyes@example.com",
      phone: "555-0101",
      monthlyIncome: 4200,
      monthlyExpenses: 3100,
      status: ClientStatus.Active,
    },
  });

  const jordanDebts = await Promise.all([
    prisma.debt.create({
      data: {
        clientId: jordan.id,
        creditorId: creditors["Visa Platinum"].id,
        debtType: DebtType.CreditCard,
        balance: 4200,
        interestRate: 24.99,
        minimumPayment: 110,
      },
    }),
    prisma.debt.create({
      data: {
        clientId: jordan.id,
        creditorId: creditors["Regional Medical Center"].id,
        debtType: DebtType.MedicalBill,
        balance: 1800,
        interestRate: 0,
        minimumPayment: 60,
      },
    }),
    prisma.debt.create({
      data: {
        clientId: jordan.id,
        creditorId: creditors["SoFi"].id,
        debtType: DebtType.PersonalLoan,
        balance: 6500,
        interestRate: 11.5,
        minimumPayment: 180,
      },
    }),
  ]);

  // Initial intake session for Jordan, which produces the first action plan.
  const jordanIntakeSession = await prisma.session.create({
    data: {
      clientId: jordan.id,
      counselorId: counselor.id,
      sessionDate: new Date("2026-03-10"),
      notes:
        "Initial intake. Reviewed all debts and monthly budget. Client wants quick wins to stay motivated, so recommending the snowball method starting with the smallest balance.",
      goalsDiscussed: "Pay off medical bill within 6 months; build momentum before tackling larger debts.",
      followUpNeeded: true,
      followUpDate: new Date("2026-04-10"),
    },
  });

  const jordanPlan = await prisma.actionPlan.create({
    data: {
      clientId: jordan.id,
      createdFromSessionId: jordanIntakeSession.id,
      strategy: PayoffStrategy.Snowball,
      totalDebtAtCreation: 12500,
      projectedPayoffDate: new Date("2028-01-10"),
      totalInterestPaid: 1860,
      monthlyPaymentBudget: 450,
      isActive: true,
    },
  });

  // Link the session back to the plan it produced (the bidirectional relationship).
  await prisma.session.update({
    where: { id: jordanIntakeSession.id },
    data: { resultingActionPlanId: jordanPlan.id },
  });

  // Snowball order: smallest balance first, regardless of interest rate.
  await prisma.actionPlanStep.createMany({
    data: [
      { actionPlanId: jordanPlan.id, debtId: jordanDebts[1].id, payoffOrder: 1, projectedPayoffMonth: 6 },  // Medical bill, $1,800
      { actionPlanId: jordanPlan.id, debtId: jordanDebts[0].id, payoffOrder: 2, projectedPayoffMonth: 14 }, // Visa, $4,200
      { actionPlanId: jordanPlan.id, debtId: jordanDebts[2].id, payoffOrder: 3, projectedPayoffMonth: 22 }, // SoFi, $6,500
    ],
  });

  // --- Client 2: Priya, with plan history (a superseded plan + a current revision) ---
  const priya = await prisma.client.create({
    data: {
      counselorId: counselor.id,
      firstName: "Priya",
      lastName: "Nair",
      email: "priya.nair@example.com",
      phone: "555-0102",
      monthlyIncome: 5100,
      monthlyExpenses: 3900,
      status: ClientStatus.Active,
    },
  });

  const priyaDebts = await Promise.all([
    prisma.debt.create({
      data: {
        clientId: priya.id,
        creditorId: creditors["Chase Sapphire"].id,
        debtType: DebtType.CreditCard,
        balance: 8900,
        interestRate: 27.49,
        minimumPayment: 220,
      },
    }),
    prisma.debt.create({
      data: {
        clientId: priya.id,
        creditorId: creditors["Discover It"].id,
        debtType: DebtType.CreditCard,
        balance: 3100,
        interestRate: 19.99,
        minimumPayment: 90,
      },
    }),
    prisma.debt.create({
      data: {
        clientId: priya.id,
        creditorId: creditors["Federal Student Aid"].id,
        debtType: DebtType.StudentLoan,
        balance: 14200,
        interestRate: 5.5,
        minimumPayment: 150,
      },
    }),
  ]);

  // Priya's first session and plan: avalanche strategy targeting highest interest first.
  const priyaIntakeSession = await prisma.session.create({
    data: {
      clientId: priya.id,
      counselorId: counselor.id,
      sessionDate: new Date("2026-01-15"),
      notes:
        "Initial intake. Client is comfortable with a longer-term strategy and wants to minimize total interest paid, so recommending the avalanche method.",
      goalsDiscussed: "Minimize total interest paid across all debts.",
      followUpNeeded: false,
    },
  });

  const priyaPlanV1 = await prisma.actionPlan.create({
    data: {
      clientId: priya.id,
      createdFromSessionId: priyaIntakeSession.id,
      strategy: PayoffStrategy.Avalanche,
      totalDebtAtCreation: 26200,
      projectedPayoffDate: new Date("2029-06-15"),
      totalInterestPaid: 5400,
      monthlyPaymentBudget: 500,
      isActive: false, // superseded below
    },
  });

  await prisma.session.update({
    where: { id: priyaIntakeSession.id },
    data: { resultingActionPlanId: priyaPlanV1.id },
  });

  await prisma.actionPlanStep.createMany({
    data: [
      { actionPlanId: priyaPlanV1.id, debtId: priyaDebts[0].id, payoffOrder: 1, projectedPayoffMonth: 18 }, // Chase, 27.49%
      { actionPlanId: priyaPlanV1.id, debtId: priyaDebts[1].id, payoffOrder: 2, projectedPayoffMonth: 26 }, // Discover, 19.99%
      { actionPlanId: priyaPlanV1.id, debtId: priyaDebts[2].id, payoffOrder: 3, projectedPayoffMonth: 40 }, // Student loan, 5.5%
    ],
  });

  // A follow-up session a few months later: Priya's income increased, so the
  // counselor revises the plan with a higher monthly budget. This produces a
  // NEW ActionPlan row rather than editing the old one, preserving history.
  const priyaFollowUpSession = await prisma.session.create({
    data: {
      clientId: priya.id,
      counselorId: counselor.id,
      sessionDate: new Date("2026-05-02"),
      notes:
        "Client received a raise. Revising the plan with a higher monthly payment budget to accelerate payoff.",
      goalsDiscussed: "Increase monthly payment from $500 to $700 to shorten payoff timeline.",
      followUpNeeded: true,
      followUpDate: new Date("2026-08-02"),
    },
  });

  const priyaPlanV2 = await prisma.actionPlan.create({
    data: {
      clientId: priya.id,
      createdFromSessionId: priyaFollowUpSession.id,
      supersedesPlanId: priyaPlanV1.id,
      strategy: PayoffStrategy.Avalanche,
      totalDebtAtCreation: 24100, // reflects payments made since the first plan
      projectedPayoffDate: new Date("2028-09-02"),
      totalInterestPaid: 3950,
      monthlyPaymentBudget: 700,
      isActive: true,
    },
  });

  await prisma.session.update({
    where: { id: priyaFollowUpSession.id },
    data: { resultingActionPlanId: priyaPlanV2.id },
  });

  await prisma.actionPlanStep.createMany({
    data: [
      { actionPlanId: priyaPlanV2.id, debtId: priyaDebts[0].id, payoffOrder: 1, projectedPayoffMonth: 11 },
      { actionPlanId: priyaPlanV2.id, debtId: priyaDebts[1].id, payoffOrder: 2, projectedPayoffMonth: 17 },
      { actionPlanId: priyaPlanV2.id, debtId: priyaDebts[2].id, payoffOrder: 3, projectedPayoffMonth: 28 },
    ],
  });

  // --- Payment history for the two original clients ---
  // Gives their debt-trajectory charts something to plot.
  await addPaymentHistory(jordanDebts[1].id, 1800, [
    { amount: 300, daysAgo: 25, note: "Snowball target — extra toward medical bill" },
    { amount: 300, daysAgo: 12 },
    { amount: 150, daysAgo: 3, note: "Partial mid-month payment" },
  ]);
  await addPaymentHistory(jordanDebts[0].id, 4200, [
    { amount: 110, daysAgo: 20, note: "Minimum payment" },
    { amount: 110, daysAgo: 5 },
  ]);

  await addPaymentHistory(priyaDebts[0].id, 8900, [
    { amount: 700, daysAgo: 22, note: "Avalanche target — Chase Sapphire", stripe: true },
    { amount: 700, daysAgo: 8, stripe: true },
  ]);
  await addPaymentHistory(priyaDebts[1].id, 3100, [
    { amount: 90, daysAgo: 18 },
    { amount: 90, daysAgo: 4 },
  ]);

  // --- Client 3: Marcus — brand-new active case (onboarded ~2.5 weeks ago) ---
  const marcus = await prisma.client.create({
    data: {
      counselorId: counselor.id,
      firstName: "Marcus",
      lastName: "Bell",
      email: "marcus.bell@example.com",
      phone: "555-0103",
      monthlyIncome: 3800,
      monthlyExpenses: 2900,
      status: ClientStatus.Active,
      createdAt: daysAgo(18),
    },
  });
  const marcusDebts = await Promise.all([
    prisma.debt.create({ data: { clientId: marcus.id, creditorId: creditors["Capital One Quicksilver"].id, debtType: DebtType.CreditCard, balance: 2600, interestRate: 26.99, minimumPayment: 75 } }),
    prisma.debt.create({ data: { clientId: marcus.id, creditorId: creditors["Amex Gold"].id, debtType: DebtType.CreditCard, balance: 5400, interestRate: 22.24, minimumPayment: 140 } }),
    prisma.debt.create({ data: { clientId: marcus.id, creditorId: creditors["Wells Fargo Auto"].id, debtType: DebtType.Other, balance: 11200, interestRate: 8.9, minimumPayment: 320 } }),
  ]);
  const marcusSession = await prisma.session.create({
    data: {
      clientId: marcus.id,
      counselorId: counselor.id,
      sessionDate: daysAgo(16),
      notes: "Initial intake. Two credit cards plus an auto loan. Client prefers quick wins, so recommending snowball starting with the Capital One card.",
      goalsDiscussed: "Knock out the smallest card first, then roll payments into the Amex.",
      followUpNeeded: true,
      followUpDate: daysAgo(-14), // ~two weeks out
    },
  });
  const marcusPlan = await prisma.actionPlan.create({
    data: { clientId: marcus.id, createdFromSessionId: marcusSession.id, strategy: PayoffStrategy.Snowball, totalDebtAtCreation: 19200, projectedPayoffDate: daysAgo(-1000), totalInterestPaid: 3200, monthlyPaymentBudget: 600, isActive: true },
  });
  await prisma.session.update({ where: { id: marcusSession.id }, data: { resultingActionPlanId: marcusPlan.id } });
  await prisma.actionPlanStep.createMany({
    data: [
      { actionPlanId: marcusPlan.id, debtId: marcusDebts[0].id, payoffOrder: 1, projectedPayoffMonth: 5 },
      { actionPlanId: marcusPlan.id, debtId: marcusDebts[1].id, payoffOrder: 2, projectedPayoffMonth: 16 },
      { actionPlanId: marcusPlan.id, debtId: marcusDebts[2].id, payoffOrder: 3, projectedPayoffMonth: 30 },
    ],
  });
  await addPaymentHistory(marcusDebts[0].id, 2600, [
    { amount: 250, daysAgo: 14, note: "First snowball payment" },
    { amount: 250, daysAgo: 1 },
  ]);
  await addPaymentHistory(marcusDebts[2].id, 11200, [{ amount: 320, daysAgo: 6, note: "Auto loan — minimum" }]);

  // --- Client 4: Elena — active, avalanche, medical + personal loan ---
  const elena = await prisma.client.create({
    data: {
      counselorId: counselor.id,
      firstName: "Elena",
      lastName: "Vasquez",
      email: "elena.vasquez@example.com",
      phone: "555-0104",
      monthlyIncome: 6200,
      monthlyExpenses: 4300,
      status: ClientStatus.Active,
      createdAt: daysAgo(11),
    },
  });
  const elenaDebts = await Promise.all([
    prisma.debt.create({ data: { clientId: elena.id, creditorId: creditors["County Hospital"].id, debtType: DebtType.MedicalBill, balance: 4700, interestRate: 0, minimumPayment: 100 } }),
    prisma.debt.create({ data: { clientId: elena.id, creditorId: creditors["LendingClub"].id, debtType: DebtType.PersonalLoan, balance: 9300, interestRate: 14.75, minimumPayment: 260 } }),
    prisma.debt.create({ data: { clientId: elena.id, creditorId: creditors["Citi Double Cash"].id, debtType: DebtType.CreditCard, balance: 3900, interestRate: 21.49, minimumPayment: 95 } }),
  ]);
  const elenaSession = await prisma.session.create({
    data: {
      clientId: elena.id,
      counselorId: counselor.id,
      sessionDate: daysAgo(9),
      notes: "Initial intake after an unexpected medical bill. Client has strong income and wants to minimize interest, so recommending avalanche targeting the LendingClub loan and Citi card first.",
      goalsDiscussed: "Minimize total interest; keep the 0% medical bill on a steady minimum.",
      followUpNeeded: true,
      followUpDate: daysAgo(-21),
    },
  });
  const elenaPlan = await prisma.actionPlan.create({
    data: { clientId: elena.id, createdFromSessionId: elenaSession.id, strategy: PayoffStrategy.Avalanche, totalDebtAtCreation: 17900, projectedPayoffDate: daysAgo(-720), totalInterestPaid: 2100, monthlyPaymentBudget: 900, isActive: true },
  });
  await prisma.session.update({ where: { id: elenaSession.id }, data: { resultingActionPlanId: elenaPlan.id } });
  await prisma.actionPlanStep.createMany({
    data: [
      { actionPlanId: elenaPlan.id, debtId: elenaDebts[1].id, payoffOrder: 1, projectedPayoffMonth: 10 },
      { actionPlanId: elenaPlan.id, debtId: elenaDebts[2].id, payoffOrder: 2, projectedPayoffMonth: 15 },
      { actionPlanId: elenaPlan.id, debtId: elenaDebts[0].id, payoffOrder: 3, projectedPayoffMonth: 22 },
    ],
  });
  await addPaymentHistory(elenaDebts[1].id, 9300, [{ amount: 600, daysAgo: 8, note: "Avalanche target", stripe: true }]);
  await addPaymentHistory(elenaDebts[0].id, 4700, [{ amount: 100, daysAgo: 2, note: "Medical minimum" }]);

  // --- Client 5: David — on hold (lost hours at work, plan paused) ---
  const david = await prisma.client.create({
    data: {
      counselorId: counselor.id,
      firstName: "David",
      lastName: "Okafor",
      email: "david.okafor@example.com",
      phone: "555-0105",
      monthlyIncome: 3300,
      monthlyExpenses: 3200,
      status: ClientStatus.OnHold,
      createdAt: daysAgo(42),
    },
  });
  const davidDebts = await Promise.all([
    prisma.debt.create({ data: { clientId: david.id, creditorId: creditors["Discover It"].id, debtType: DebtType.CreditCard, balance: 6100, interestRate: 23.99, minimumPayment: 165 } }),
    prisma.debt.create({ data: { clientId: david.id, creditorId: creditors["Navient"].id, debtType: DebtType.StudentLoan, balance: 18400, interestRate: 6.8, minimumPayment: 210 } }),
  ]);
  const davidIntake = await prisma.session.create({
    data: { clientId: david.id, counselorId: counselor.id, sessionDate: daysAgo(38), notes: "Initial intake. Recommended snowball on the Discover card.", goalsDiscussed: "Pay down the credit card before tackling the student loan.", followUpNeeded: true, followUpDate: daysAgo(8) },
  });
  const davidPlan = await prisma.actionPlan.create({
    data: { clientId: david.id, createdFromSessionId: davidIntake.id, strategy: PayoffStrategy.Snowball, totalDebtAtCreation: 24500, projectedPayoffDate: daysAgo(-1200), totalInterestPaid: 4800, monthlyPaymentBudget: 450, isActive: true },
  });
  await prisma.session.update({ where: { id: davidIntake.id }, data: { resultingActionPlanId: davidPlan.id } });
  await prisma.actionPlanStep.createMany({
    data: [
      { actionPlanId: davidPlan.id, debtId: davidDebts[0].id, payoffOrder: 1, projectedPayoffMonth: 14 },
      { actionPlanId: davidPlan.id, debtId: davidDebts[1].id, payoffOrder: 2, projectedPayoffMonth: 34 },
    ],
  });
  // Recent check-in where the client asked to pause payments — no new plan produced.
  await prisma.session.create({
    data: { clientId: david.id, counselorId: counselor.id, sessionDate: daysAgo(5), notes: "Client lost hours at work and can't sustain the payment budget this month. Moving to On Hold and will revisit once income stabilizes.", goalsDiscussed: "Pause plan; reassess in 60 days.", followUpNeeded: true, followUpDate: daysAgo(-55) },
  });
  await addPaymentHistory(davidDebts[0].id, 6100, [{ amount: 165, daysAgo: 30, note: "Minimum before pause" }]);

  // --- Client 6: Nathan — freshly onboarded this week ---
  const nathan = await prisma.client.create({
    data: {
      counselorId: counselor.id,
      firstName: "Nathan",
      lastName: "Cole",
      email: "nathan.cole@example.com",
      phone: "555-0106",
      monthlyIncome: 4600,
      monthlyExpenses: 3400,
      status: ClientStatus.Active,
      createdAt: daysAgo(3),
    },
  });
  const nathanDebts = await Promise.all([
    prisma.debt.create({ data: { clientId: nathan.id, creditorId: creditors["Visa Platinum"].id, debtType: DebtType.CreditCard, balance: 7300, interestRate: 25.49, minimumPayment: 195 } }),
    prisma.debt.create({ data: { clientId: nathan.id, creditorId: creditors["Federal Student Aid"].id, debtType: DebtType.StudentLoan, balance: 22000, interestRate: 4.99, minimumPayment: 240 } }),
  ]);
  const nathanSession = await prisma.session.create({
    data: { clientId: nathan.id, counselorId: counselor.id, sessionDate: daysAgo(2), notes: "Initial intake this week. High-interest Visa balance is the priority; student loan stays on its standard schedule.", goalsDiscussed: "Attack the Visa aggressively via avalanche.", followUpNeeded: true, followUpDate: daysAgo(-28) },
  });
  const nathanPlan = await prisma.actionPlan.create({
    data: { clientId: nathan.id, createdFromSessionId: nathanSession.id, strategy: PayoffStrategy.Avalanche, totalDebtAtCreation: 29300, projectedPayoffDate: daysAgo(-1400), totalInterestPaid: 3600, monthlyPaymentBudget: 700, isActive: true },
  });
  await prisma.session.update({ where: { id: nathanSession.id }, data: { resultingActionPlanId: nathanPlan.id } });
  await prisma.actionPlanStep.createMany({
    data: [
      { actionPlanId: nathanPlan.id, debtId: nathanDebts[0].id, payoffOrder: 1, projectedPayoffMonth: 12 },
      { actionPlanId: nathanPlan.id, debtId: nathanDebts[1].id, payoffOrder: 2, projectedPayoffMonth: 38 },
    ],
  });

  // --- Client 7: Sophie — completed (paid everything off) ---
  const sophie = await prisma.client.create({
    data: {
      counselorId: counselor.id,
      firstName: "Sophie",
      lastName: "Tran",
      email: "sophie.tran@example.com",
      phone: "555-0107",
      monthlyIncome: 5400,
      monthlyExpenses: 3300,
      status: ClientStatus.Completed,
      createdAt: daysAgo(210),
    },
  });
  const sophieDebt = await prisma.debt.create({
    data: { clientId: sophie.id, creditorId: creditors["Chase Sapphire"].id, debtType: DebtType.CreditCard, balance: 0, interestRate: 21.99, minimumPayment: 0 },
  });
  const sophieSession = await prisma.session.create({
    data: { clientId: sophie.id, counselorId: counselor.id, sessionDate: daysAgo(200), notes: "Single credit card balance. Aggressive snowball plan.", goalsDiscussed: "Clear the Chase card within a year.", followUpNeeded: false },
  });
  const sophiePlan = await prisma.actionPlan.create({
    data: { clientId: sophie.id, createdFromSessionId: sophieSession.id, strategy: PayoffStrategy.Snowball, totalDebtAtCreation: 5200, projectedPayoffDate: daysAgo(20), totalInterestPaid: 640, monthlyPaymentBudget: 500, isActive: false },
  });
  await prisma.session.update({ where: { id: sophieSession.id }, data: { resultingActionPlanId: sophiePlan.id } });
  await prisma.actionPlanStep.create({ data: { actionPlanId: sophiePlan.id, debtId: sophieDebt.id, payoffOrder: 1, projectedPayoffMonth: 11 } });
  // Payments walking the balance all the way down to zero, ending recently.
  await addPaymentHistory(sophieDebt.id, 0, [
    { amount: 500, daysAgo: 120 },
    { amount: 500, daysAgo: 90 },
    { amount: 500, daysAgo: 60 },
    { amount: 500, daysAgo: 35 },
    { amount: 700, daysAgo: 20, note: "Final payment — card cleared 🎉" },
  ]);

  // --- Client 8: Aisha — dropped out of the program ---
  const aisha = await prisma.client.create({
    data: {
      counselorId: counselor.id,
      firstName: "Aisha",
      lastName: "Bello",
      email: "aisha.bello@example.com",
      phone: "555-0108",
      monthlyIncome: 2900,
      monthlyExpenses: 2850,
      status: ClientStatus.Dropped,
      createdAt: daysAgo(75),
    },
  });
  const aishaDebt = await prisma.debt.create({
    data: { clientId: aisha.id, creditorId: creditors["Capital One Quicksilver"].id, debtType: DebtType.CreditCard, balance: 4100, interestRate: 28.49, minimumPayment: 120 },
  });
  await prisma.session.create({
    data: { clientId: aisha.id, counselorId: counselor.id, sessionDate: daysAgo(70), notes: "Initial intake. Client was hesitant about the budget commitment.", goalsDiscussed: "Build a starter budget.", followUpNeeded: true, followUpDate: daysAgo(40) },
  });
  await prisma.session.create({
    data: { clientId: aisha.id, counselorId: counselor.id, sessionDate: daysAgo(40), notes: "Missed the follow-up budget targets and stopped responding to outreach. Marking as Dropped; welcome back anytime.", goalsDiscussed: "N/A — disengaged.", followUpNeeded: false },
  });
  await addPaymentHistory(aishaDebt.id, 4100, [{ amount: 120, daysAgo: 65 }]);

  console.log("Seed complete:");
  console.log(`  Counselor: ${counselor.firstName} ${counselor.lastName} (${counselor.email})`);
  console.log(`  Client: ${jordan.firstName} ${jordan.lastName} — Active, 1 plan, 3 debts, payments`);
  console.log(`  Client: ${priya.firstName} ${priya.lastName} — Active, 2 plans (1 superseded), 3 debts, payments`);
  console.log(`  Client: ${marcus.firstName} ${marcus.lastName} — Active, snowball, 3 debts, recent payments`);
  console.log(`  Client: ${elena.firstName} ${elena.lastName} — Active, avalanche, 3 debts, recent payments`);
  console.log(`  Client: ${david.firstName} ${david.lastName} — OnHold, plan paused, 2 debts`);
  console.log(`  Client: ${nathan.firstName} ${nathan.lastName} — Active, onboarded this week, 2 debts`);
  console.log(`  Client: ${sophie.firstName} ${sophie.lastName} — Completed, card paid off`);
  console.log(`  Client: ${aisha.firstName} ${aisha.lastName} — Dropped`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
