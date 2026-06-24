import { Router } from "express";
import { prisma } from "../prismaClient";
import { DebtType } from "../constants";
import { requireString, requireNumber, requireOneOf, ValidationError } from "../lib/validation";

export const debtsRouter = Router();

const DEBT_TYPES = Object.values(DebtType);

// Helper: find an existing creditor by name or create a new one.
// This "find or create" pattern is the key mechanic for the shared-creditor
// model: typing "Capital One" into the debt form doesn't create a duplicate
// Creditor row if one already exists — it reuses the existing one.
async function findOrCreateCreditor(name: string, category?: string): Promise<number> {
  const existing = await prisma.creditor.findFirst({
    where: { name: { equals: name } },
  });
  if (existing) return existing.id;

  const created = await prisma.creditor.create({
    data: { name, category: category ?? "Other" },
  });
  return created.id;
}

// GET /api/clients/:clientId/debts — list debts for a client, with creditor info
debtsRouter.get("/clients/:clientId/debts", async (req, res) => {
  try {
    const clientId = Number(req.params.clientId);
    if (Number.isNaN(clientId)) return res.status(400).json({ error: "Invalid client id." });

    const debts = await prisma.debt.findMany({
      where: { clientId },
      include: { creditor: true },
      orderBy: { createdAt: "asc" },
    });
    res.json(debts);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/clients/:clientId/debts — add a debt to a client.
// Accepts either creditorId (selecting an existing creditor) or creditorName
// (which triggers find-or-create). This lets the frontend offer both a
// dropdown of known creditors and a free-text fallback for new ones.
debtsRouter.post("/clients/:clientId/debts", async (req, res) => {
  try {
    const clientId = Number(req.params.clientId);
    if (Number.isNaN(clientId)) return res.status(400).json({ error: "Invalid client id." });

    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (!client) return res.status(404).json({ error: "Client not found." });

    const body = req.body ?? {};
    const debtType = body.debtType ? requireOneOf(body.debtType, "debtType", DEBT_TYPES) : "Other";
    const balance = requireNumber(body.balance, "balance", { min: 0 });
    const interestRate = requireNumber(body.interestRate, "interestRate", { min: 0, max: 100 });
    const minimumPayment = requireNumber(body.minimumPayment, "minimumPayment", { min: 0 });

    let creditorId: number;
    if (body.creditorId) {
      creditorId = requireNumber(body.creditorId, "creditorId");
      const creditor = await prisma.creditor.findUnique({ where: { id: creditorId } });
      if (!creditor) throw new ValidationError("Creditor not found.");
    } else {
      const creditorName = requireString(body.creditorName, "creditorName");
      creditorId = await findOrCreateCreditor(creditorName, body.category);
    }

    const debt = await prisma.debt.create({
      data: { clientId, creditorId, debtType, balance, interestRate, minimumPayment },
      include: { creditor: true },
    });

    res.status(201).json(debt);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// PUT /api/debts/:id — update an existing debt
debtsRouter.put("/debts/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid debt id." });

    const existing = await prisma.debt.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Debt not found." });

    const body = req.body ?? {};
    const debtType = requireOneOf(body.debtType, "debtType", DEBT_TYPES);
    const balance = requireNumber(body.balance, "balance", { min: 0 });
    const interestRate = requireNumber(body.interestRate, "interestRate", { min: 0, max: 100 });
    const minimumPayment = requireNumber(body.minimumPayment, "minimumPayment", { min: 0 });

    let creditorId: number;
    if (body.creditorId) {
      creditorId = requireNumber(body.creditorId, "creditorId");
      const creditor = await prisma.creditor.findUnique({ where: { id: creditorId } });
      if (!creditor) throw new ValidationError("Creditor not found.");
    } else {
      const creditorName = requireString(body.creditorName, "creditorName");
      creditorId = await findOrCreateCreditor(creditorName, body.category);
    }

    const debt = await prisma.debt.update({
      where: { id },
      data: { creditorId, debtType, balance, interestRate, minimumPayment },
      include: { creditor: true },
    });

    res.json(debt);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// DELETE /api/debts/:id
debtsRouter.delete("/debts/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid debt id." });

    const existing = await prisma.debt.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Debt not found." });

    await prisma.debt.delete({ where: { id } });
    res.status(204).send();
  } catch (err: any) {
    if (err?.code === "P2003") {
      return res.status(409).json({
        error: "This debt can't be deleted because it's referenced by an existing action plan's history.",
      });
    }
    res.status(500).json({ error: String(err) });
  }
});
