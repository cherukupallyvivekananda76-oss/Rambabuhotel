import { NextResponse } from "next/server";
import { z } from "zod";
import { LoyaltyError, resetPin } from "@/lib/loyalty";
import { jsonError } from "@/lib/http";

export async function POST(request: Request) {
  const parsed = z.object({ phone: z.string(), otp: z.string(), newPin: z.string() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter your phone, six-digit code, and new four-digit PIN.", 400);
  try { return NextResponse.json(await resetPin(parsed.data)); }
  catch (error) {
    if (error instanceof LoyaltyError) return jsonError(error.message, error.status);
    console.error("PIN reset failed", error);
    return jsonError("Could not reset your PIN right now.", 503);
  }
}
