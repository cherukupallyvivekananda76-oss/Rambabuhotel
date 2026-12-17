import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function jsonError(message: string, status = 400, details?: unknown) {
  return NextResponse.json({ error: message, ...(details ? { details } : {}) }, { status });
}

export function validationError(error: unknown) {
  if (error instanceof ZodError) return jsonError(error.issues[0]?.message || "Invalid request.", 400);
  return null;
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}
