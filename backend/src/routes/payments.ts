import { Router, type Request } from "express";
import Stripe from "stripe";
import { prisma } from "../prismaClient";
import { requireNumber, optionalString, ValidationError } from "../lib/validation";

export const paymentsRouter = Router();

function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set in .env");
  // Pin the API version the integration was written against (matches the
  // installed stripe SDK's default). Bump this together with the SDK.
  return new Stripe(key, { apiVersion: "2025-02-24.acacia" });
}

// GET /api/debts/:debtId/payments — list payment history for a debt
paymentsRouter.get("/debts/:debtId/payments", async (req, res) => {
  try {
    const debtId = Number(req.params.debtId);
    if (Number.isNaN(debtId)) return res.status(400).json({ error: "Invalid debt id." });

    const payments = await prisma.payment.findMany({
      where: { debtId },
      orderBy: { paymentDate: "desc" },
    });
    res.json(payments);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/debts/:debtId/payments/manual — record a payment without Stripe.
// Used when the client paid by check, cash, or directly to the creditor
// and the counselor just needs to log it and update the balance.
paymentsRouter.post("/debts/:debtId/payments/manual", async (req, res) => {
  try {
    const debtId = Number(req.params.debtId);
    if (Number.isNaN(debtId)) return res.status(400).json({ error: "Invalid debt id." });

    const debt = await prisma.debt.findUnique({
      where: { id: debtId },
      include: { client: true },
    });
    if (!debt) return res.status(404).json({ error: "Debt not found." });
    if (debt.client.counselorId !== req.counselor!.id) {
      return res.status(403).json({ error: "You don't have access to this debt." });
    }

    const body = req.body ?? {};
    const amount = requireNumber(body.amount, "amount", { min: 0.01 });
    const note = optionalString(body.note);
    const paymentDate = body.paymentDate ? new Date(body.paymentDate) : new Date();

    if (amount > debt.balance) {
      throw new ValidationError(`Payment amount ($${amount}) exceeds current balance ($${debt.balance}).`);
    }

    const balanceAfter = Math.round((debt.balance - amount) * 100) / 100;

    const [payment] = await prisma.$transaction([
      prisma.payment.create({
        data: { debtId, amount, balanceAfter, paymentDate, note },
      }),
      prisma.debt.update({
        where: { id: debtId },
        data: { balance: balanceAfter },
      }),
    ]);

    res.status(201).json(payment);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/debts/:debtId/payments/intent — create a Stripe PaymentIntent.
// Returns a client_secret the frontend passes to Stripe Elements to collect
// card details. The actual charge happens when the frontend confirms the intent.
// The database record is created here with status "processing" and updated
// to "succeeded" via the webhook once Stripe confirms payment.
paymentsRouter.post("/debts/:debtId/payments/intent", async (req, res) => {
  try {
    const debtId = Number(req.params.debtId);
    if (Number.isNaN(debtId)) return res.status(400).json({ error: "Invalid debt id." });

    const debt = await prisma.debt.findUnique({
      where: { id: debtId },
      include: { client: true, creditor: true },
    });
    if (!debt) return res.status(404).json({ error: "Debt not found." });
    if (debt.client.counselorId !== req.counselor!.id) {
      return res.status(403).json({ error: "You don't have access to this debt." });
    }

    const body = req.body ?? {};
    const amount = requireNumber(body.amount, "amount", { min: 0.01 });

    if (amount > debt.balance) {
      throw new ValidationError(`Payment amount ($${amount}) exceeds current balance ($${debt.balance}).`);
    }

    const stripe = getStripe();

    // Stripe amounts are in the smallest currency unit (cents for USD)
    const amountInCents = Math.round(amount * 100);

    const paymentIntent = await stripe.paymentIntents.create({
      amount: amountInCents,
      currency: "usd",
      description: `Payment toward ${debt.creditor.name} debt for ${debt.client.firstName} ${debt.client.lastName}`,
      metadata: {
        debtId: String(debtId),
        clientId: String(debt.clientId),
        counselorId: String(req.counselor!.id),
        amount: String(amount),
        balanceAfter: String(Math.round((debt.balance - amount) * 100) / 100),
      },
    });

    // Create a pending payment record immediately. The webhook will update
    // stripeStatus to "succeeded" once Stripe confirms the charge — this way
    // the database is always in sync with Stripe even if the user closes
    // their browser before the confirmation comes through.
    await prisma.payment.create({
      data: {
        debtId,
        amount,
        balanceAfter: Math.round((debt.balance - amount) * 100) / 100,
        stripePaymentIntentId: paymentIntent.id,
        stripeStatus: "processing",
        note: optionalString(body.note),
      },
    });

    res.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount,
      publishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/webhooks/stripe — Stripe calls this endpoint after payment events.
// This route must receive the raw request body (not JSON-parsed) so Stripe's
// signature verification can work. It's mounted separately in index.ts before
// the express.json() middleware so the raw body is preserved.
//
// IMPORTANT: This route is NOT protected by requireAuth — Stripe calls it
// directly, not the counselor's browser. Security comes from verifying the
// Stripe-Signature header instead.
export async function handleStripeWebhook(req: Request, res: any) {
  const sig = req.headers["stripe-signature"];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error("STRIPE_WEBHOOK_SECRET is not set — webhook verification skipped in dev");
    return res.status(400).json({ error: "Webhook secret not configured." });
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(
      (req as any).rawBody ?? req.body,
      sig as string,
      webhookSecret
    );
  } catch (err) {
    console.error("Webhook signature verification failed:", err);
    return res.status(400).send(`Webhook error: ${err}`);
  }

  // Handle the events we care about
  if (event.type === "payment_intent.succeeded") {
    const intent = event.data.object as Stripe.PaymentIntent;
    const { debtId, balanceAfter } = intent.metadata;

    try {
      await prisma.$transaction([
        // Mark the payment as succeeded
        prisma.payment.updateMany({
          where: { stripePaymentIntentId: intent.id },
          data: { stripeStatus: "succeeded" },
        }),
        // Update the actual debt balance
        prisma.debt.update({
          where: { id: Number(debtId) },
          data: { balance: Number(balanceAfter) },
        }),
      ]);
      console.log(`Payment succeeded: intent ${intent.id}, debt ${debtId} balance → ${balanceAfter}`);
    } catch (err) {
      console.error("Failed to process payment_intent.succeeded:", err);
      return res.status(500).json({ error: "Database update failed." });
    }
  }

  if (event.type === "payment_intent.payment_failed") {
    const intent = event.data.object as Stripe.PaymentIntent;
    try {
      await prisma.payment.updateMany({
        where: { stripePaymentIntentId: intent.id },
        data: { stripeStatus: "failed" },
      });
      console.log(`Payment failed: intent ${intent.id}`);
    } catch (err) {
      console.error("Failed to process payment_intent.payment_failed:", err);
    }
  }

  res.json({ received: true });
}