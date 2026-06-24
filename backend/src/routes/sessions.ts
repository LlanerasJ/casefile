import { Router } from "express";
import { prisma } from "../prismaClient";
import { optionalString, ValidationError } from "../lib/validation";

export const sessionsRouter = Router();

// GET /api/clients/:clientId/sessions
sessionsRouter.get("/clients/:clientId/sessions", async (req, res) => {
  try {
    const clientId = Number(req.params.clientId);
    if (Number.isNaN(clientId)) return res.status(400).json({ error: "Invalid client id." });

    const sessions = await prisma.session.findMany({
      where: { clientId, counselorId: req.counselor!.id },
      orderBy: { sessionDate: "desc" },
    });
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/clients/:clientId/sessions
sessionsRouter.post("/clients/:clientId/sessions", async (req, res) => {
  try {
    const clientId = Number(req.params.clientId);
    if (Number.isNaN(clientId)) return res.status(400).json({ error: "Invalid client id." });

    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (!client) return res.status(404).json({ error: "Client not found." });
    if (client.counselorId !== req.counselor!.id) {
      return res.status(403).json({ error: "You don't have access to this client." });
    }

    const body = req.body ?? {};
    const sessionDate = body.sessionDate ? new Date(body.sessionDate) : new Date();
    if (Number.isNaN(sessionDate.getTime())) {
      throw new ValidationError("sessionDate must be a valid date.");
    }

    const notes = optionalString(body.notes);
    const goalsDiscussed = optionalString(body.goalsDiscussed);
    const followUpNeeded = Boolean(body.followUpNeeded);
    const followUpDate = body.followUpDate ? new Date(body.followUpDate) : null;
    if (followUpDate && Number.isNaN(followUpDate.getTime())) {
      throw new ValidationError("followUpDate must be a valid date.");
    }

    const session = await prisma.session.create({
      data: {
        clientId,
        counselorId: req.counselor!.id,
        sessionDate,
        notes,
        goalsDiscussed,
        followUpNeeded,
        followUpDate,
      },
    });

    res.status(201).json(session);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// PUT /api/sessions/:id
sessionsRouter.put("/sessions/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid session id." });

    const existing = await prisma.session.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Session not found." });
    if (existing.counselorId !== req.counselor!.id) {
      return res.status(403).json({ error: "You don't have access to this session." });
    }

    const body = req.body ?? {};
    const sessionDate = body.sessionDate ? new Date(body.sessionDate) : existing.sessionDate;
    if (Number.isNaN(sessionDate.getTime())) {
      throw new ValidationError("sessionDate must be a valid date.");
    }

    const notes = optionalString(body.notes);
    const goalsDiscussed = optionalString(body.goalsDiscussed);
    const followUpNeeded = Boolean(body.followUpNeeded);
    const followUpDate = body.followUpDate ? new Date(body.followUpDate) : null;
    if (followUpDate && Number.isNaN(followUpDate.getTime())) {
      throw new ValidationError("followUpDate must be a valid date.");
    }

    const session = await prisma.session.update({
      where: { id },
      data: { sessionDate, notes, goalsDiscussed, followUpNeeded, followUpDate },
    });

    res.json(session);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// DELETE /api/sessions/:id
sessionsRouter.delete("/sessions/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ error: "Invalid session id." });

    const existing = await prisma.session.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Session not found." });
    if (existing.counselorId !== req.counselor!.id) {
      return res.status(403).json({ error: "You don't have access to this session." });
    }

    await prisma.session.delete({ where: { id } });
    res.status(204).send();
  } catch (err: any) {
    if (err?.code === "P2003") {
      return res.status(409).json({
        error: "This session can't be deleted because it produced an action plan that's part of this client's history.",
      });
    }
    res.status(500).json({ error: String(err) });
  }
});
