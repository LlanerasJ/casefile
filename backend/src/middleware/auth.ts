import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

// Extend Express's Request type so TypeScript knows about req.counselor
// downstream in any route handler that uses this middleware.
declare global {
  namespace Express {
    interface Request {
      counselor?: {
        id: number;
        email: string;
        firstName: string;
        lastName: string;
      };
    }
  }
}

export interface JwtPayload {
  counselorId: number;
  email: string;
  firstName: string;
  lastName: string;
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET environment variable is not set. Set it in your .env file.");
  }
  return secret;
}

/**
 * Middleware that verifies the JWT in the Authorization header.
 * Attaches the decoded counselor identity to req.counselor so
 * route handlers can use it without an extra database call.
 *
 * Rejects with 401 if the token is missing, malformed, or expired.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required. Please log in." });
  }

  const token = authHeader.slice(7); // strip "Bearer "

  try {
    const payload = jwt.verify(token, getJwtSecret()) as JwtPayload;
    req.counselor = {
      id: payload.counselorId,
      email: payload.email,
      firstName: payload.firstName,
      lastName: payload.lastName,
    };
    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ error: "Session expired. Please log in again." });
    }
    return res.status(401).json({ error: "Invalid token. Please log in again." });
  }
}

/**
 * Signs a new JWT for the given counselor. Used in the login and register routes.
 */
export function signToken(payload: JwtPayload): string {
  const expiresIn = process.env.JWT_EXPIRES_IN ?? "8h";
  return jwt.sign(payload, getJwtSecret(), { expiresIn } as jwt.SignOptions);
}