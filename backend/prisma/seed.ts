import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import { ClientStatus, DebtType, PayoffStrategy } from "../src/constants";

const prisma = new PrismaClient();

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
  await prisma.debt.deleteMany();
  await prisma.creditor.deleteMany();
  await prisma.client.deleteMany();
  await prisma.counselor.deleteMany();

  // --- Counselor ---
  // Password is "password123" — change after seeding in any real environment.
  const passwordHash = await bcrypt.hash("password123", 12);
  const counselor = await prisma.counselor.create({
    data: {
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

  console.log("Seed complete:");
  console.log(`  Counselor: ${counselor.firstName} ${counselor.lastName} (${counselor.email})`);
  console.log(`  Client: ${jordan.firstName} ${jordan.lastName} — 1 active plan, 3 debts`);
  console.log(`  Client: ${priya.firstName} ${priya.lastName} — 2 plans (1 superseded), 3 debts`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
