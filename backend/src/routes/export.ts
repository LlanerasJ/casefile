import { Router } from "express";
import { prisma } from "../prismaClient";

export const exportRouter = Router();

// GET /api/export/json — full JSON export of the counselor's data.
// Streams back a JSON file with all clients, their debts (including creditor
// info), sessions, and action plans. Useful for backups or migration.
exportRouter.get("/export/json", async (req, res) => {
  try {
    const counselorId = req.counselor!.id;

    const clients = await prisma.client.findMany({
      where: { counselorId },
      include: {
        debts: { include: { creditor: true } },
        sessions: true,
        actionPlans: { include: { steps: true } },
      },
      orderBy: { lastName: "asc" },
    });

    const creditors = await prisma.creditor.findMany({
      orderBy: { name: "asc" },
    });

    const exportData = {
      exportedAt: new Date().toISOString(),
      counselor: {
        id: req.counselor!.id,
        firstName: req.counselor!.firstName,
        lastName: req.counselor!.lastName,
        email: req.counselor!.email,
      },
      summary: {
        totalClients: clients.length,
        totalDebts: clients.reduce((sum, c) => sum + c.debts.length, 0),
        totalSessions: clients.reduce((sum, c) => sum + c.sessions.length, 0),
        totalActionPlans: clients.reduce((sum, c) => sum + c.actionPlans.length, 0),
        totalCreditors: creditors.length,
      },
      creditors,
      clients,
    };

    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="casefile-export-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.json(exportData);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// GET /api/export/csv — flat CSV of clients with summary debt stats.
// One row per client: name, status, income, expenses, total debt,
// number of debts, number of sessions, active plan strategy if any.
exportRouter.get("/export/csv", async (req, res) => {
  try {
    const counselorId = req.counselor!.id;

    const clients = await prisma.client.findMany({
      where: { counselorId },
      include: {
        debts: true,
        sessions: true,
        actionPlans: { where: { isActive: true } },
      },
      orderBy: { lastName: "asc" },
    });

    const headers = [
      "Last Name",
      "First Name",
      "Email",
      "Phone",
      "Status",
      "Monthly Income",
      "Monthly Expenses",
      "Disposable Income",
      "Total Debt",
      "Debt Count",
      "Session Count",
      "Active Plan Strategy",
      "Active Plan Monthly Budget",
      "Active Plan Payoff Date",
    ];

    function escapeCsv(value: string | number | null | undefined): string {
      if (value === null || value === undefined) return "";
      const str = String(value);
      // Wrap in quotes if the value contains commas, quotes, or newlines
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    }

    const rows = clients.map((client) => {
      const totalDebt = client.debts.reduce((sum, d) => sum + d.balance, 0);
      const activePlan = client.actionPlans[0] ?? null;
      return [
        escapeCsv(client.lastName),
        escapeCsv(client.firstName),
        escapeCsv(client.email),
        escapeCsv(client.phone),
        escapeCsv(client.status),
        escapeCsv(client.monthlyIncome),
        escapeCsv(client.monthlyExpenses),
        escapeCsv(client.monthlyIncome - client.monthlyExpenses),
        escapeCsv(totalDebt.toFixed(2)),
        escapeCsv(client.debts.length),
        escapeCsv(client.sessions.length),
        escapeCsv(activePlan?.strategy ?? ""),
        escapeCsv(activePlan?.monthlyPaymentBudget?.toFixed(2) ?? ""),
        escapeCsv(activePlan ? new Date(activePlan.projectedPayoffDate).toISOString().slice(0, 10) : ""),
      ].join(",");
    });

    const csv = [headers.join(","), ...rows].join("\n");

    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="casefile-clients-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});
