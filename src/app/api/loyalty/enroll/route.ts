import { NextResponse } from "next/server";
import { z } from "zod";
import { enrollGuest, LoyaltyError } from "@/lib/loyalty";
import { jsonError } from "@/lib/http";

const schema = z.object({ phone: z.string(), pin: z.string(), name: z.string().max(100).optional() });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a phone number and four-digit PIN.", 400);
  try { return NextResponse.json(await enrollGuest(parsed.data), { status: 201 }); }
  catch (error) {
    if (error instanceof LoyaltyError) return jsonError(error.message, error.status);
    console.error("Loyalty enrollment failed", error);
    return jsonError("Could not create your rewards card right now.", 503);
  }
}
