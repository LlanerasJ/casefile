import { Router } from "express";
import { prisma } from "../prismaClient";
import { getAnalytics } from "../lib/analytics";

export const analyticsRouter = Router();

// GET /api/analytics — aggregated portfolio metrics, per-client debt
// trajectories, and counselor productivity stats for the dashboard.
// All three are computed together since the dashboard renders them together;
// splitting into three round-trips would just add latency for no benefit.
analyticsRouter.get("/analytics", async (_req, res) => {
  try {
    const data = await getAnalytics(prisma);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});
