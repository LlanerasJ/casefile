import { Router } from "express";
import { prisma } from "../prismaClient";
import { requireString, optionalString, ValidationError } from "../lib/validation";

export const creditorsRouter = Router();

// GET /api/creditors/search?q=... — search creditors by name.
// Used by the debt form's creditor picker to suggest existing creditors
// as the counselor types, before falling back to "create new."
// Must be defined BEFORE /:id to avoid Express matching "search" as an id.
creditorsRouter.get("/creditors/search", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q) return res.json([]);

    const creditors = await prisma.creditor.findMany({
      where: {
        name: { contains: q },
      },
      orderBy: { name: "asc" },
      take: 10,
    });
    res.json(creditors);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// GET /api/creditors — list all creditors (for a full dropdown)
creditorsRouter.get("/creditors", async (_req, res) => {
  try {
    const creditors = await prisma.creditor.findMany({
      orderBy: { name: "asc" },
    });
    res.json(creditors);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// GET /api/creditors/:id/stats — creditor-level aggregate stats.
// This is the data that powers the creditor screen we discussed:
// how many clients owe this creditor, total balance across the portfolio,
// average interest rate charged, and average balance per client.
creditorsRouter.get("/creditors/:id/stats", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid creditor id." });

    const creditor = await prisma.creditor.findUnique({ where: { id } });
    if (!creditor) return res.status(404).json({ error: "Creditor not found." });

    const debts = await prisma.debt.findMany({
      where: { creditorId: id },
      select: {
        id: true,
        balance: true,
        interestRate: true,
        minimumPayment: true,
        clientId: true,
        client: { select: { firstName: true, lastName: true, status: true } },
      },
    });

    const totalBalance = debts.reduce((sum, d) => sum + d.balance, 0);
    const avgInterestRate =
      debts.length > 0
        ? debts.reduce((sum, d) => sum + d.interestRate, 0) / debts.length
        : 0;
    const avgBalance = debts.length > 0 ? totalBalance / debts.length : 0;

    res.json({
      creditor,
      stats: {
        clientCount: debts.length,
        totalBalance: Math.round(totalBalance * 100) / 100,
        avgInterestRate: Math.round(avgInterestRate * 100) / 100,
        avgBalance: Math.round(avgBalance * 100) / 100,
      },
      debts,
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// GET /api/creditors/:id
creditorsRouter.get("/creditors/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid creditor id." });

    const creditor = await prisma.creditor.findUnique({
      where: { id },
      include: { debts: { include: { client: true } } },
    });
    if (!creditor) return res.status(404).json({ error: "Creditor not found." });
    res.json(creditor);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/creditors — create a creditor directly (vs. via the debt form's find-or-create)
creditorsRouter.post("/creditors", async (req, res) => {
  try {
    const body = req.body ?? {};
    const name = requireString(body.name, "name");
    const category = optionalString(body.category) ?? "Other";
    const phone = optionalString(body.phone);
    const website = optionalString(body.website);

    const creditor = await prisma.creditor.create({
      data: { name, category, phone, website },
    });
    res.status(201).json(creditor);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// PUT /api/creditors/:id
creditorsRouter.put("/creditors/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid creditor id." });

    const existing = await prisma.creditor.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Creditor not found." });

    const body = req.body ?? {};
    const name = requireString(body.name, "name");
    const category = optionalString(body.category) ?? "Other";
    const phone = optionalString(body.phone);
    const website = optionalString(body.website);

    const creditor = await prisma.creditor.update({
      where: { id },
      data: { name, category, phone, website },
    });
    res.json(creditor);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// DELETE /api/creditors/:id
// Restrict in the schema means this will fail with P2003 if any debts
// still reference this creditor — surfaced as a 409 with a clear message.
creditorsRouter.delete("/creditors/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid creditor id." });

    const existing = await prisma.creditor.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Creditor not found." });

    await prisma.creditor.delete({ where: { id } });
    res.status(204).send();
  } catch (err: any) {
    if (err?.code === "P2003") {
      return res.status(409).json({
        error: "This creditor can't be deleted because active debts still reference it. Remove those debts first.",
      });
    }
    res.status(500).json({ error: String(err) });
  }
});
