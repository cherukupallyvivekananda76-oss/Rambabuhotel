import { NextRequest, NextResponse } from "next/server";
import { hasCashierSession } from "@/lib/cashier-auth";
import { getGuestCard, LoyaltyError } from "@/lib/loyalty";
import { jsonError } from "@/lib/http";
import { getPool } from "@/lib/db";

export async function GET(request: NextRequest) {
  if (!(await hasCashierSession())) return jsonError("Cashier sign-in required.", 401);
  try {
    const phone = request.nextUrl.searchParams.get("phone") || "";
    const account = await getGuestCard(phone);
    const lock = await getPool().query<{ pin_locked_until: Date | null }>("SELECT pin_locked_until FROM guests WHERE phone_e164 = $1", [account.guest.phone_e164]);
    const settings = await getPool().query<{ earn_percentage: string }>("SELECT earn_percentage FROM loyalty_settings WHERE id = 1");
    return NextResponse.json({ ...account, earn_percentage: Number(settings.rows[0]?.earn_percentage ?? 10), pin_locked_until: lock.rows[0]?.pin_locked_until ?? null });
  } catch (error) {
    if (error instanceof LoyaltyError) return jsonError(error.message, error.status);
    console.error("Cashier points lookup failed", error);
    return jsonError("Could not look up customer right now.", 503);
  }
}
