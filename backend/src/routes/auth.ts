import { Router } from "express";
import bcrypt from "bcrypt";
import { prisma } from "../prismaClient";
import { requireString, ValidationError } from "../lib/validation";
import { signToken, requireAuth } from "../middleware/auth";

export const authRouter = Router();

const BCRYPT_ROUNDS = 12; // high enough to be secure, low enough not to block the event loop

// POST /api/auth/register — create a new counselor account.
// In a real multi-tenant deployment you'd probably want invite codes or
// admin approval here. For this app, open registration is fine since
// it's a single-organization tool and the first counselor created owns the data.
authRouter.post("/auth/register", async (req, res) => {
  try {
    const body = req.body ?? {};
    const firstName = requireString(body.firstName, "firstName");
    const lastName = requireString(body.lastName, "lastName");
    const email = requireString(body.email, "email").toLowerCase();
    const password = requireString(body.password, "password");

    if (password.length < 8) {
      throw new ValidationError("Password must be at least 8 characters.");
    }

    const existing = await prisma.counselor.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ error: "An account with that email already exists." });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const counselor = await prisma.counselor.create({
      data: { firstName, lastName, email, passwordHash },
    });

    const token = signToken({
      counselorId: counselor.id,
      email: counselor.email,
      firstName: counselor.firstName,
      lastName: counselor.lastName,
    });

    res.status(201).json({
      token,
      counselor: {
        id: counselor.id,
        firstName: counselor.firstName,
        lastName: counselor.lastName,
        email: counselor.email,
      },
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/auth/login
authRouter.post("/auth/login", async (req, res) => {
  try {
    const body = req.body ?? {};
    const email = requireString(body.email, "email").toLowerCase();
    const password = requireString(body.password, "password");

    const counselor = await prisma.counselor.findUnique({ where: { email } });

    // Use a constant-time comparison even when the counselor doesn't exist,
    // to avoid timing attacks that could confirm whether an email is registered.
    const passwordHash = counselor?.passwordHash ?? "$2b$12$invalidhashtopreventtimingattack";
    const valid = await bcrypt.compare(password, passwordHash);

    if (!counselor || !valid) {
      return res.status(401).json({ error: "Incorrect email or password." });
    }

    const token = signToken({
      counselorId: counselor.id,
      email: counselor.email,
      firstName: counselor.firstName,
      lastName: counselor.lastName,
    });

    res.json({
      token,
      counselor: {
        id: counselor.id,
        firstName: counselor.firstName,
        lastName: counselor.lastName,
        email: counselor.email,
      },
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// GET /api/auth/me — verify the current token and return the counselor's identity.
// Used by the frontend on app load to check whether a stored token is still valid
// without requiring the user to log in again.
authRouter.get("/auth/me", requireAuth, (req, res) => {
  res.json({ counselor: req.counselor });
});

// PUT /api/auth/profile — update name or email
authRouter.put("/auth/profile", requireAuth, async (req, res) => {
  try {
    const body = req.body ?? {};
    const firstName = requireString(body.firstName, "firstName");
    const lastName = requireString(body.lastName, "lastName");
    const email = requireString(body.email, "email").toLowerCase();

    // Check email uniqueness if it's changing
    if (email !== req.counselor!.email) {
      const existing = await prisma.counselor.findUnique({ where: { email } });
      if (existing) {
        return res.status(409).json({ error: "That email is already in use by another account." });
      }
    }

    const updated = await prisma.counselor.update({
      where: { id: req.counselor!.id },
      data: { firstName, lastName, email },
    });

    // Issue a fresh token since the payload (name/email) changed
    const token = signToken({
      counselorId: updated.id,
      email: updated.email,
      firstName: updated.firstName,
      lastName: updated.lastName,
    });

    res.json({
      token,
      counselor: {
        id: updated.id,
        firstName: updated.firstName,
        lastName: updated.lastName,
        email: updated.email,
      },
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// PUT /api/auth/password — change password
authRouter.put("/auth/password", requireAuth, async (req, res) => {
  try {
    const body = req.body ?? {};
    const currentPassword = requireString(body.currentPassword, "currentPassword");
    const newPassword = requireString(body.newPassword, "newPassword");

    if (newPassword.length < 8) {
      throw new ValidationError("New password must be at least 8 characters.");
    }

    const counselor = await prisma.counselor.findUnique({ where: { id: req.counselor!.id } });
    if (!counselor) return res.status(404).json({ error: "Counselor not found." });

    const valid = await bcrypt.compare(currentPassword, counselor.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: "Current password is incorrect." });
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await prisma.counselor.update({
      where: { id: counselor.id },
      data: { passwordHash },
    });

    res.json({ message: "Password updated successfully." });
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});