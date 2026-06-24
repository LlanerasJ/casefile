import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { prisma } from "./prismaClient";
import { calculateBothStrategies } from "./lib/payoffCalculator";
import { requireAuth } from "./middleware/auth";
import { authRouter } from "./routes/auth";
import { clientsRouter } from "./routes/clients";
import { debtsRouter } from "./routes/debts";
import { sessionsRouter } from "./routes/sessions";
import { actionPlansRouter } from "./routes/actionPlans";
import { analyticsRouter } from "./routes/analytics";
import { creditorsRouter } from "./routes/creditors";
import { searchRouter } from "./routes/search";
import { exportRouter } from "./routes/export";
import { paymentsRouter, handleStripeWebhook } from "./routes/payments";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());

// Stripe webhook needs the raw body for signature verification.
// We handle this by using express.raw() only on the webhook route,
// rather than a custom stream reader that breaks all other routes.
app.post(
  "/api/webhooks/stripe",
  express.raw({ type: "application/json" }),
  (req, res) => {
    (req as any).rawBody = req.body;
    handleStripeWebhook(req, res);
  }
);

// Standard JSON parsing for all other routes
app.use(express.json());

// ---- Public routes (no auth required) ----

app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", database: "connected" });
  } catch (err) {
    res.status(500).json({ status: "error", database: "unreachable", error: String(err) });
  }
});

// Auth: register, login, me, profile update, password change
app.use("/api", authRouter);

// ---- Protected routes (JWT required from here down) ----
// requireAuth middleware runs on every request to /api/* below this point,
// verifies the JWT, and attaches req.counselor for use in route handlers.

app.use("/api", requireAuth);

app.use("/api/clients", clientsRouter);
app.use("/api", debtsRouter);
app.use("/api", sessionsRouter);
app.use("/api", actionPlansRouter);
app.use("/api", analyticsRouter);
app.use("/api", creditorsRouter);
app.use("/api", searchRouter);
app.use("/api", exportRouter);
app.use("/api", paymentsRouter);

// Payoff projection endpoint — protected, and now uses req.counselor to
// confirm the client belongs to the requesting counselor before computing.
app.get("/api/clients/:id/payoff-projection", async (req, res) => {
  try {
    const clientId = Number(req.params.id);
    if (Number.isNaN(clientId)) {
      return res.status(400).json({ error: "Invalid client id." });
    }

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      include: { debts: { include: { creditor: true } } },
    });

    if (!client) {
      return res.status(404).json({ error: "Client not found." });
    }

    // Ensure the client belongs to the authenticated counselor
    if (client.counselorId !== req.counselor!.id) {
      return res.status(403).json({ error: "You don't have access to this client." });
    }

    if (client.debts.length === 0) {
      return res.status(400).json({ error: "This client has no debts on file to project a payoff plan for." });
    }

    const totalMinimums = client.debts.reduce((sum, d) => sum + d.minimumPayment, 0);
    const monthlyBudget = req.query.monthlyBudget
      ? Number(req.query.monthlyBudget)
      : totalMinimums + 150;

    if (Number.isNaN(monthlyBudget) || monthlyBudget <= 0) {
      return res.status(400).json({ error: "monthlyBudget must be a positive number." });
    }

    const debtInputs = client.debts.map((d) => ({
      id: d.id,
      creditorName: d.creditor.name,
      balance: d.balance,
      interestRate: d.interestRate,
      minimumPayment: d.minimumPayment,
    }));

    const results = calculateBothStrategies(debtInputs, monthlyBudget);
    res.json({ clientId, monthlyBudget, ...results });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});