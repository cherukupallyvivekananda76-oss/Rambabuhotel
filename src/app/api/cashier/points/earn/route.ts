import { NextResponse } from "next/server";
import { z } from "zod";
import { hasCashierSession } from "@/lib/cashier-auth";
import { earnPoints, LoyaltyError } from "@/lib/loyalty";
import { jsonError } from "@/lib/http";

export async function POST(request: Request) {
  if (!(await hasCashierSession())) return jsonError("Cashier sign-in required.", 401);
  const parsed = z.object({ phone: z.string(), billAmount: z.number(), note: z.string().max(200).optional() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a customer phone and bill amount.", 400);
  try { return NextResponse.json(await earnPoints(parsed.data), { status: 201 }); }
  catch (error) {
    if (error instanceof LoyaltyError) return jsonError(error.message, error.status);
    console.error("Points earn failed", error);
    return jsonError("Could not add points right now.", 503);
  }
}
