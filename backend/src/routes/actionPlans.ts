import { Router } from "express";
import { prisma } from "../prismaClient";
import { PayoffStrategy } from "../constants";
import { requireNumber, requireOneOf, ValidationError } from "../lib/validation";

export const actionPlansRouter = Router();

const STRATEGIES = Object.values(PayoffStrategy);

// GET /api/clients/:clientId/action-plans — full plan history for a client,
// newest first. The frontend can walk supersedesPlanId client-side if it
// wants the explicit chain, but returning all of them sorted is enough for
// a simple history list.
actionPlansRouter.get("/clients/:clientId/action-plans", async (req, res) => {
  try {
    const clientId = Number(req.params.clientId);
    if (Number.isNaN(clientId)) return res.status(400).json({ error: "Invalid client id." });

    const plans = await prisma.actionPlan.findMany({
      where: { clientId },
      include: { steps: true },
      orderBy: { createdAt: "desc" },
    });
    res.json(plans);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/clients/:clientId/action-plans — create a new plan for a client.
//
// This is the one CRUD operation in the whole app with real business logic
// beyond basic validation: if the client already has an active plan, this
// new plan supersedes it. Both the "deactivate old plan" and "create new
// plan" writes happen inside a single Prisma transaction so the two can
// never get out of sync (e.g. if the server crashed between the two writes,
// you'd otherwise risk ending up with either two active plans or zero).
actionPlansRouter.post("/clients/:clientId/action-plans", async (req, res) => {
  try {
    const clientId = Number(req.params.clientId);
    if (Number.isNaN(clientId)) return res.status(400).json({ error: "Invalid client id." });

    const client = await prisma.client.findUnique({ where: { id: clientId }, include: { debts: true } });
    if (!client) return res.status(404).json({ error: "Client not found." });

    const body = req.body ?? {};

    const strategy = requireOneOf(body.strategy, "strategy", STRATEGIES);
    const totalDebtAtCreation = requireNumber(body.totalDebtAtCreation, "totalDebtAtCreation", { min: 0 });
    const totalInterestPaid = requireNumber(body.totalInterestPaid, "totalInterestPaid", { min: 0 });
    const monthlyPaymentBudget = requireNumber(body.monthlyPaymentBudget, "monthlyPaymentBudget", { min: 0 });

    const projectedPayoffDate = new Date(body.projectedPayoffDate);
    if (Number.isNaN(projectedPayoffDate.getTime())) {
      throw new ValidationError("projectedPayoffDate must be a valid date.");
    }

    // createdFromSessionId is optional: a plan can be created standalone,
    // without going through a logged session first.
    let createdFromSessionId: number | null = null;
    if (body.createdFromSessionId !== undefined && body.createdFromSessionId !== null) {
      createdFromSessionId = requireNumber(body.createdFromSessionId, "createdFromSessionId");
      const session = await prisma.session.findUnique({ where: { id: createdFromSessionId } });
      if (!session || session.clientId !== clientId) {
        throw new ValidationError("createdFromSessionId must refer to an existing session for this client.");
      }
    }

    // steps: array of { debtId, payoffOrder, projectedPayoffMonth }, expected
    // to come from the calculator's output for the chosen strategy. Validated
    // loosely here — the calculator already guarantees correctness of order;
    // this just guards against malformed input reaching the database.
    const stepsInput: Array<{ debtId: number; payoffOrder: number; projectedPayoffMonth: number }> =
      Array.isArray(body.steps) ? body.steps : [];

    for (const step of stepsInput) {
      if (
        typeof step.debtId !== "number" ||
        typeof step.payoffOrder !== "number" ||
        typeof step.projectedPayoffMonth !== "number"
      ) {
        throw new ValidationError("Each step must include numeric debtId, payoffOrder, and projectedPayoffMonth.");
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const currentActivePlan = await tx.actionPlan.findFirst({
        where: { clientId, isActive: true },
      });

      if (currentActivePlan) {
        await tx.actionPlan.update({
          where: { id: currentActivePlan.id },
          data: { isActive: false },
        });
      }

      const newPlan = await tx.actionPlan.create({
        data: {
          clientId,
          createdFromSessionId,
          supersedesPlanId: currentActivePlan?.id ?? null,
          strategy,
          totalDebtAtCreation,
          projectedPayoffDate,
          totalInterestPaid,
          monthlyPaymentBudget,
          isActive: true,
          steps: {
            create: stepsInput.map((s) => ({
              debtId: s.debtId,
              payoffOrder: s.payoffOrder,
              projectedPayoffMonth: s.projectedPayoffMonth,
            })),
          },
        },
        include: { steps: true },
      });

      // If this plan came from a session, link the session back to it.
      if (createdFromSessionId !== null) {
        await tx.session.update({
          where: { id: createdFromSessionId },
          data: { resultingActionPlanId: newPlan.id },
        });
      }

      return newPlan;
    });

    res.status(201).json(result);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// DELETE /api/action-plans/:id
// Deliberately does NOT attempt to "restore" the previous plan's isActive
// status — deleting a plan is treated as a correction (e.g. it was created
// by mistake), not as undoing a supersede. If the deleted plan was active,
// the client is simply left without an active plan until a new one is created.
// Restrict in the schema also prevents deleting a plan that's superseded BY
// another plan (i.e. you can't delete a plan that's in the middle of the
// history chain — only the most recent, "tip" plan in any chain).
actionPlansRouter.delete("/action-plans/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid action plan id." });

    const existing = await prisma.actionPlan.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Action plan not found." });

    await prisma.actionPlan.delete({ where: { id } });
    res.status(204).send();
  } catch (err: any) {
    if (err?.code === "P2003") {
      return res.status(409).json({
        error: "This plan can't be deleted because a newer plan in this client's history supersedes it. Delete the newer plan first.",
      });
    }
    res.status(500).json({ error: String(err) });
  }
});
