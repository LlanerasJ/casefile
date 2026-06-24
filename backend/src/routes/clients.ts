import { Router } from "express";
import { prisma } from "../prismaClient";
import { ClientStatus } from "../constants";
import { requireString, optionalString, requireNumber, requireOneOf, ValidationError } from "../lib/validation";

export const clientsRouter = Router();

const CLIENT_STATUSES = Object.values(ClientStatus);

// Every route here is already protected by requireAuth in index.ts.
// req.counselor is guaranteed to exist and be verified.

// GET /api/clients — list only the authenticated counselor's clients
clientsRouter.get("/", async (req, res) => {
  try {
    const clients = await prisma.client.findMany({
      where: { counselorId: req.counselor!.id },
      include: { debts: { include: { creditor: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json(clients);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// GET /api/clients/:id
clientsRouter.get("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid client id." });

    const client = await prisma.client.findUnique({
      where: { id },
      include: { debts: { include: { creditor: true } } },
    });

    if (!client) return res.status(404).json({ error: "Client not found." });

    // Ensure ownership — a counselor can only access their own clients
    if (client.counselorId !== req.counselor!.id) {
      return res.status(403).json({ error: "You don't have access to this client." });
    }

    res.json(client);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/clients — counselorId now comes from the verified JWT, not a DB lookup
clientsRouter.post("/", async (req, res) => {
  try {
    const body = req.body ?? {};
    const firstName = requireString(body.firstName, "firstName");
    const lastName = requireString(body.lastName, "lastName");
    const email = optionalString(body.email);
    const phone = optionalString(body.phone);
    const monthlyIncome = requireNumber(body.monthlyIncome, "monthlyIncome", { min: 0 });
    const monthlyExpenses = requireNumber(body.monthlyExpenses, "monthlyExpenses", { min: 0 });
    const status = body.status ? requireOneOf(body.status, "status", CLIENT_STATUSES) : ClientStatus.Active;

    const client = await prisma.client.create({
      data: {
        counselorId: req.counselor!.id, // real identity from JWT
        firstName, lastName, email, phone, monthlyIncome, monthlyExpenses, status,
      },
      include: { debts: { include: { creditor: true } } },
    });

    res.status(201).json(client);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// PUT /api/clients/:id
clientsRouter.put("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid client id." });

    const existing = await prisma.client.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Client not found." });
    if (existing.counselorId !== req.counselor!.id) {
      return res.status(403).json({ error: "You don't have access to this client." });
    }

    const body = req.body ?? {};
    const firstName = requireString(body.firstName, "firstName");
    const lastName = requireString(body.lastName, "lastName");
    const email = optionalString(body.email);
    const phone = optionalString(body.phone);
    const monthlyIncome = requireNumber(body.monthlyIncome, "monthlyIncome", { min: 0 });
    const monthlyExpenses = requireNumber(body.monthlyExpenses, "monthlyExpenses", { min: 0 });
    const status = requireOneOf(body.status, "status", CLIENT_STATUSES);

    const client = await prisma.client.update({
      where: { id },
      data: { firstName, lastName, email, phone, monthlyIncome, monthlyExpenses, status },
      include: { debts: { include: { creditor: true } } },
    });

    res.json(client);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// DELETE /api/clients/:id
clientsRouter.delete("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid client id." });

    const existing = await prisma.client.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Client not found." });
    if (existing.counselorId !== req.counselor!.id) {
      return res.status(403).json({ error: "You don't have access to this client." });
    }

    await prisma.client.delete({ where: { id } });
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});
