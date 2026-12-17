import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { endCashierSession, hasCashierSession, startCashierSession, verifyCashierPin } from "@/lib/cashier-auth";
import { isPinAttemptBlocked, registerPinAttempt } from "@/lib/cashier-rate-limit";
import { jsonError } from "@/lib/http";

const pinSchema = z.object({ pin: z.string().regex(/^\d{4}$/) });

function clientAddress(request: NextRequest) {
  return request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export async function GET() {
  const authenticated = await hasCashierSession();
  return NextResponse.json({ authenticated });
}

export async function POST(request: NextRequest) {
  try {
    if (!process.env.CASHIER_PIN || !/^\d{4}$/.test(process.env.CASHIER_PIN) || !process.env.CASHIER_SESSION_SECRET || process.env.CASHIER_SESSION_SECRET.length < 32) {
      return jsonError("Cashier sign-in is not configured.", 503);
    }
    const body = pinSchema.safeParse(await request.json());
    if (!body.success) return jsonError("Enter the four-digit PIN.", 400);
    const ip = clientAddress(request);
    if (await isPinAttemptBlocked(ip)) return jsonError("Too many PIN attempts. Try again in 15 minutes.", 429);
    const correct = verifyCashierPin(body.data.pin);
    if (!correct) {
      await registerPinAttempt(ip, false);
      return jsonError("That PIN is not correct.", 401);
    }
    await registerPinAttempt(ip, true);
    await startCashierSession();
    return NextResponse.json({ authenticated: true });
  } catch (error) {
    console.error("Cashier sign-in failed", error);
    return jsonError("Cashier sign-in is not configured.", 503);
  }
}

export async function DELETE() {
  await endCashierSession();
  return NextResponse.json({ authenticated: false });
}
