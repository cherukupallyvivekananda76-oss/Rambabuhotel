import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "rambabu_counter_session";
const SESSION_SECONDS = 12 * 60 * 60;

function secret() {
  const value = process.env.CASHIER_SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("CASHIER_SESSION_SECRET must contain at least 32 characters");
  return value;
}

function signature(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function verifyCashierPin(value: unknown): boolean {
  const configured = process.env.CASHIER_PIN;
  if (typeof value !== "string" || !configured || !/^\d{4}$/.test(configured) || !/^\d{4}$/.test(value)) return false;
  const expected = Buffer.from(configured);
  const actual = Buffer.from(value);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function startCashierSession() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + SESSION_SECONDS * 1000, nonce: randomBytes(16).toString("base64url") })).toString("base64url");
  const jar = await cookies();
  jar.set(COOKIE_NAME, `${payload}.${signature(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function endCashierSession() {
  const jar = await cookies();
  jar.set(COOKIE_NAME, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
}

export async function hasCashierSession(): Promise<boolean> {
  const jar = await cookies();
  const value = jar.get(COOKIE_NAME)?.value;
  if (!value) return false;
  const [payload, provided] = value.split(".");
  if (!payload || !provided) return false;
  try {
    const expected = Buffer.from(signature(payload));
    const actual = Buffer.from(provided);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: unknown };
    return typeof session.exp === "number" && session.exp > Date.now();
  } catch {
    return false;
  }
}
