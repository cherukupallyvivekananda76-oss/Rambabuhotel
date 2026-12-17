import { NextResponse } from "next/server";
import { z } from "zod";
import { hasCashierSession } from "@/lib/cashier-auth";
import { LoyaltyError, redeemPoints } from "@/lib/loyalty";
import { jsonError } from "@/lib/http";

export async function POST(request: Request) {
  if (!(await hasCashierSession())) return jsonError("Cashier sign-in required.", 401);
  const parsed = z.object({ phone: z.string(), points: z.number().int(), pin: z.string(), note: z.string().max(200).optional() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter customer phone, points, and four-digit PIN.", 400);
  try { return NextResponse.json(await redeemPoints(parsed.data)); }
  catch (error) {
    if (error instanceof LoyaltyError) return jsonError(error.message, error.status);
    console.error("Points redemption failed", error);
    return jsonError("Could not redeem points right now.", 503);
  }
}
