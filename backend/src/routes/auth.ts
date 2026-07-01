import { Router } from "express";
import bcrypt from "bcrypt";
import { prisma } from "../prismaClient";
import { requireString, ValidationError } from "../lib/validation";
import { signToken, requireAuth } from "../middleware/auth";
import {
  generateTotpSecret,
  buildTotpEnrollment,
  verifyTotp,
  looksLikeTotp,
  generateBackupCodes,
  normalizeBackupCode,
} from "../lib/totp";

export const authRouter = Router();

const BCRYPT_ROUNDS = 12; // high enough to be secure, low enough not to block the event loop

/**
 * Verify a submitted second factor for a counselor with 2FA enabled.
 * Accepts either a 6-digit TOTP code or a one-time backup code. Backup codes
 * are single-use: the first successful match is marked used so it can't be
 * replayed. Returns true if the factor is valid.
 */
async function verifySecondFactor(counselorId: number, secret: string, submitted: string): Promise<boolean> {
  if (looksLikeTotp(submitted)) {
    return verifyTotp(submitted, secret);
  }

  // Otherwise treat it as a backup code: compare against each unused hash.
  const normalized = normalizeBackupCode(submitted);
  const codes = await prisma.backupCode.findMany({
    where: { counselorId, usedAt: null },
  });
  for (const code of codes) {
    if (await bcrypt.compare(normalized, code.codeHash)) {
      await prisma.backupCode.update({ where: { id: code.id }, data: { usedAt: new Date() } });
      return true;
    }
  }
  return false;
}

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

    // Second factor gate. Only enforced when the account has 2FA enabled and a
    // secret on file. If no code was supplied, tell the client to prompt for one
    // (200, no token issued). If a code was supplied, it must be valid.
    if (counselor.totpEnabled && counselor.totpSecret) {
      const submitted = typeof body.totpToken === "string" ? body.totpToken : "";
      if (!submitted) {
        return res.json({ twoFactorRequired: true });
      }
      const ok = await verifySecondFactor(counselor.id, counselor.totpSecret, submitted);
      if (!ok) {
        return res.status(401).json({ twoFactorRequired: true, error: "Invalid authentication code." });
      }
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

// ---- Two-factor authentication (TOTP) ----

// GET /api/auth/2fa/status — whether 2FA is on, and how many backup codes remain.
authRouter.get("/auth/2fa/status", requireAuth, async (req, res) => {
  try {
    const counselor = await prisma.counselor.findUnique({ where: { id: req.counselor!.id } });
    if (!counselor) return res.status(404).json({ error: "Counselor not found." });

    const unusedBackupCodeCount = counselor.totpEnabled
      ? await prisma.backupCode.count({ where: { counselorId: counselor.id, usedAt: null } })
      : 0;

    res.json({ enabled: counselor.totpEnabled, unusedBackupCodeCount });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/auth/2fa/setup — begin enrollment. Generates a secret (stored as
// pending: totpEnabled stays false) and returns the QR code to scan. Calling
// this again before enabling simply rotates the pending secret.
authRouter.post("/auth/2fa/setup", requireAuth, async (req, res) => {
  try {
    const counselor = await prisma.counselor.findUnique({ where: { id: req.counselor!.id } });
    if (!counselor) return res.status(404).json({ error: "Counselor not found." });
    if (counselor.totpEnabled) {
      return res.status(400).json({ error: "Two-factor authentication is already enabled." });
    }

    const secret = generateTotpSecret();
    await prisma.counselor.update({
      where: { id: counselor.id },
      data: { totpSecret: secret, totpEnabled: false },
    });

    const { otpauthUrl, qrDataUrl } = await buildTotpEnrollment(counselor.email, secret);
    res.json({ secret, otpauthUrl, qrDataUrl });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/auth/2fa/enable — confirm enrollment with a code from the app.
// On success, enables 2FA and returns one-time backup codes (shown once).
authRouter.post("/auth/2fa/enable", requireAuth, async (req, res) => {
  try {
    const body = req.body ?? {};
    const token = requireString(body.token, "token");

    const counselor = await prisma.counselor.findUnique({ where: { id: req.counselor!.id } });
    if (!counselor) return res.status(404).json({ error: "Counselor not found." });
    if (counselor.totpEnabled) {
      return res.status(400).json({ error: "Two-factor authentication is already enabled." });
    }
    if (!counselor.totpSecret) {
      return res.status(400).json({ error: "Start setup first — no pending secret to confirm." });
    }
    if (!verifyTotp(token, counselor.totpSecret)) {
      return res.status(400).json({ error: "That code isn't valid. Check your authenticator app and try again." });
    }

    const { plaintext, hashes } = await generateBackupCodes();

    // Enable 2FA and replace any existing backup codes with the fresh set.
    await prisma.$transaction([
      prisma.counselor.update({ where: { id: counselor.id }, data: { totpEnabled: true } }),
      prisma.backupCode.deleteMany({ where: { counselorId: counselor.id } }),
      prisma.backupCode.createMany({
        data: hashes.map((codeHash) => ({ counselorId: counselor.id, codeHash })),
      }),
    ]);

    res.json({ enabled: true, backupCodes: plaintext });
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/auth/2fa/disable — turn 2FA off. Requires the account password as
// re-authentication so a walk-up attacker on an open session can't disable it.
authRouter.post("/auth/2fa/disable", requireAuth, async (req, res) => {
  try {
    const body = req.body ?? {};
    const password = requireString(body.password, "password");

    const counselor = await prisma.counselor.findUnique({ where: { id: req.counselor!.id } });
    if (!counselor) return res.status(404).json({ error: "Counselor not found." });

    const valid = await bcrypt.compare(password, counselor.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: "Password is incorrect." });
    }

    await prisma.$transaction([
      prisma.counselor.update({
        where: { id: counselor.id },
        data: { totpEnabled: false, totpSecret: null },
      }),
      prisma.backupCode.deleteMany({ where: { counselorId: counselor.id } }),
    ]);

    res.json({ enabled: false });
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});

// POST /api/auth/2fa/backup-codes — regenerate backup codes (invalidates old
// ones). Requires the password as re-authentication. Returns the new codes once.
authRouter.post("/auth/2fa/backup-codes", requireAuth, async (req, res) => {
  try {
    const body = req.body ?? {};
    const password = requireString(body.password, "password");

    const counselor = await prisma.counselor.findUnique({ where: { id: req.counselor!.id } });
    if (!counselor) return res.status(404).json({ error: "Counselor not found." });
    if (!counselor.totpEnabled) {
      return res.status(400).json({ error: "Enable two-factor authentication first." });
    }

    const valid = await bcrypt.compare(password, counselor.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: "Password is incorrect." });
    }

    const { plaintext, hashes } = await generateBackupCodes();
    await prisma.$transaction([
      prisma.backupCode.deleteMany({ where: { counselorId: counselor.id } }),
      prisma.backupCode.createMany({
        data: hashes.map((codeHash) => ({ counselorId: counselor.id, codeHash })),
      }),
    ]);

    res.json({ backupCodes: plaintext });
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: String(err) });
  }
});