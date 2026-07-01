// Two-factor authentication helpers built on TOTP (RFC 6238), the same
// scheme Google Authenticator, Authy, and 1Password use. Everything here is
// self-contained and free — no SMS provider or third-party service.

import { authenticator } from "otplib";
import QRCode from "qrcode";
import crypto from "crypto";
import bcrypt from "bcrypt";

// The label shown next to the account in the user's authenticator app.
const TOTP_ISSUER = "Casefile";

// Allow the code from one 30s step before/after the current one. This tolerates
// mild clock drift between the server and the user's phone without meaningfully
// weakening security.
authenticator.options = { window: 1 };

const BACKUP_CODE_COUNT = 10;
const BCRYPT_ROUNDS = 12;

/** Generate a new base32 TOTP secret to store against a counselor. */
export function generateTotpSecret(): string {
  return authenticator.generateSecret();
}

/**
 * Build the otpauth:// URI (what the QR code encodes) plus a data-URL PNG of
 * the QR code the frontend can drop straight into an <img src>.
 */
export async function buildTotpEnrollment(
  accountEmail: string,
  secret: string
): Promise<{ otpauthUrl: string; qrDataUrl: string }> {
  const otpauthUrl = authenticator.keyuri(accountEmail, TOTP_ISSUER, secret);
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl);
  return { otpauthUrl, qrDataUrl };
}

/** Verify a 6-digit TOTP code against the stored secret. */
export function verifyTotp(token: string, secret: string): boolean {
  // otplib throws on malformed input (e.g. non-numeric); treat that as invalid.
  try {
    return authenticator.verify({ token: token.trim(), secret });
  } catch {
    return false;
  }
}

/** True if a string looks like a 6-digit TOTP code (vs. a backup code). */
export function looksLikeTotp(value: string): boolean {
  return /^\d{6}$/.test(value.trim());
}

/**
 * Generate a fresh set of one-time backup codes. Returns both the plaintext
 * codes (shown to the user exactly once) and their bcrypt hashes (to store).
 * Format: "abcd-1234" — grouped for readability, drawn from an unambiguous
 * alphabet (no 0/O/1/l) to reduce transcription errors.
 */
export async function generateBackupCodes(): Promise<
  { plaintext: string[]; hashes: string[] }
> {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const plaintext: string[] = [];

  for (let i = 0; i < BACKUP_CODE_COUNT; i++) {
    const chars = crypto.randomBytes(8);
    let code = "";
    for (let j = 0; j < 8; j++) {
      if (j === 4) code += "-";
      code += alphabet[chars[j] % alphabet.length];
    }
    plaintext.push(code);
  }

  const hashes = await Promise.all(plaintext.map((c) => bcrypt.hash(c, BCRYPT_ROUNDS)));
  return { plaintext, hashes };
}

/** Normalize a backup code for comparison (lowercase, trimmed). */
export function normalizeBackupCode(code: string): string {
  return code.trim().toLowerCase();
}

export { BACKUP_CODE_COUNT };
