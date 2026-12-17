import { NextRequest, NextResponse } from "next/server";
import { getGuestCard, LoyaltyError } from "@/lib/loyalty";
import { jsonError } from "@/lib/http";

export async function GET(request: NextRequest) {
  try { return NextResponse.json(await getGuestCard(request.nextUrl.searchParams.get("phone") || "")); }
  catch (error) {
    if (error instanceof LoyaltyError) return jsonError(error.message, error.status);
    console.error("Loyalty card lookup failed", error);
    return jsonError("Could not look up your rewards card right now.", 503);
  }
}
