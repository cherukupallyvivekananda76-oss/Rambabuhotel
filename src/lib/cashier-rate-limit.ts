import { createHmac } from "node:crypto";
import { withTransaction } from "@/lib/db";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const BLOCK_MS = 15 * 60 * 1000;

function ipHash(ip: string) {
  const secret = process.env.CASHIER_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("CASHIER_SESSION_SECRET must contain at least 32 characters");
  return createHmac("sha256", secret).update(ip || "unknown").digest("hex");
}

export async function registerPinAttempt(ip: string, success: boolean) {
  const key = ipHash(ip);
  return withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
    const row = await client.query<{ attempts: number; window_started_at: Date; blocked_until: Date | null }>(
      "SELECT attempts, window_started_at, blocked_until FROM cashier_login_attempts WHERE ip_hash = $1 FOR UPDATE", [key]
    );
    const current = row.rows[0];
    const now = Date.now();
    if (current?.blocked_until && new Date(current.blocked_until).getTime() > now) return false;
    const inWindow = current && now - new Date(current.window_started_at).getTime() < WINDOW_MS;
    if (success) {
      await client.query("DELETE FROM cashier_login_attempts WHERE ip_hash = $1", [key]);
      return true;
    }
    const attempts = (inWindow ? current.attempts : 0) + 1;
    const blockedUntil = attempts >= MAX_ATTEMPTS ? new Date(now + BLOCK_MS) : null;
    await client.query(
      `INSERT INTO cashier_login_attempts (ip_hash, attempts, window_started_at, blocked_until)
       VALUES ($1, $2, CASE WHEN $3 THEN $4 ELSE now() END, $5)
       ON CONFLICT (ip_hash) DO UPDATE SET attempts = EXCLUDED.attempts,
         window_started_at = EXCLUDED.window_started_at, blocked_until = EXCLUDED.blocked_until`,
      [key, attempts, Boolean(inWindow), current?.window_started_at ?? new Date(now), blockedUntil]
    );
    return false;
  });
}

export async function isPinAttemptBlocked(ip: string) {
  const key = ipHash(ip);
  return withTransaction(async (client) => {
    const row = await client.query<{ blocked_until: Date | null }>("SELECT blocked_until FROM cashier_login_attempts WHERE ip_hash = $1", [key]);
    return Boolean(row.rows[0]?.blocked_until && new Date(row.rows[0].blocked_until).getTime() > Date.now());
  });
}
