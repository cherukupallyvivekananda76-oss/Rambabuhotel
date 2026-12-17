import { NextResponse } from "next/server";
import { z } from "zod";
import { LoyaltyError, requestPinReset } from "@/lib/loyalty";
import { jsonError } from "@/lib/http";

export async function POST(request: Request) {
  const parsed = z.object({ phone: z.string() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a valid phone number.", 400);
  try { await requestPinReset(parsed.data.phone); return NextResponse.json({ sent: true }); }
  catch (error) {
    if (error instanceof LoyaltyError) return jsonError(error.message, error.status);
    console.error("PIN reset OTP request failed", error);
    return jsonError("Could not send a WhatsApp code right now.", 503);
  }
}
