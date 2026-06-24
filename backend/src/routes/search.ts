import { Router } from "express";
import { prisma } from "../prismaClient";

export const searchRouter = Router();

// GET /api/search?q=... — global search across clients, creditors, debts, and sessions.
// Returns grouped results so the frontend can render each category distinctly.
// All four queries run in parallel via Promise.all for minimum latency.
searchRouter.get("/search", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

    if (q.length < 2) {
      return res.json({ clients: [], creditors: [], debts: [], sessions: [] });
    }

    const [clients, creditors, debts, sessions] = await Promise.all([
      // Clients: match on first name, last name, email, or phone
      prisma.client.findMany({
        where: {
          OR: [
            { firstName: { contains: q } },
            { lastName: { contains: q } },
            { email: { contains: q } },
            { phone: { contains: q } },
          ],
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          status: true,
        },
        take: 5,
      }),

      // Creditors: match on name or category
      prisma.creditor.findMany({
        where: {
          OR: [
            { name: { contains: q } },
            { category: { contains: q } },
          ],
        },
        select: {
          id: true,
          name: true,
          category: true,
        },
        take: 5,
      }),

      // Debts: match on creditor name (via relation) or debtType
      // Also surfaces the client the debt belongs to, so the frontend
      // can navigate to that client's casefile directly.
      prisma.debt.findMany({
        where: {
          OR: [
            { creditor: { name: { contains: q } } },
            { debtType: { contains: q } },
          ],
        },
        select: {
          id: true,
          balance: true,
          interestRate: true,
          debtType: true,
          creditor: { select: { id: true, name: true } },
          client: { select: { id: true, firstName: true, lastName: true } },
        },
        take: 5,
      }),

      // Sessions: match on notes or goals discussed
      prisma.session.findMany({
        where: {
          OR: [
            { notes: { contains: q } },
            { goalsDiscussed: { contains: q } },
          ],
        },
        select: {
          id: true,
          sessionDate: true,
          notes: true,
          goalsDiscussed: true,
          client: { select: { id: true, firstName: true, lastName: true } },
        },
        take: 5,
        orderBy: { sessionDate: "desc" },
      }),
    ]);

    res.json({ clients, creditors, debts, sessions });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});
