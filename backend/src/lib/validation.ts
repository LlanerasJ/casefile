// Small shared validation helpers for route handlers. Kept simple and
// dependency-free rather than pulling in a schema validation library,
// since the goal here is to demonstrate clear, deliberate validation
// logic rather than hide it behind a library's DSL.

export class ValidationError extends Error {}

export function requireString(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError(`${fieldName} is required and must be a non-empty string.`);
  }
  return value.trim();
}

export function optionalString(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new ValidationError("Expected a string value.");
  }
  return value.trim();
}

export function requireNumber(value: unknown, fieldName: string, opts?: { min?: number; max?: number }): number {
  const num = typeof value === "string" ? Number(value) : value;
  if (typeof num !== "number" || Number.isNaN(num)) {
    throw new ValidationError(`${fieldName} must be a number.`);
  }
  if (opts?.min !== undefined && num < opts.min) {
    throw new ValidationError(`${fieldName} must be at least ${opts.min}.`);
  }
  if (opts?.max !== undefined && num > opts.max) {
    throw new ValidationError(`${fieldName} must be at most ${opts.max}.`);
  }
  return num;
}

export function requireOneOf<T extends string>(value: unknown, fieldName: string, allowed: readonly T[]): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new ValidationError(`${fieldName} must be one of: ${allowed.join(", ")}.`);
  }
  return value as T;
}
