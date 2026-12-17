import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hasCashierSession } from "@/lib/cashier-auth";
import { OrderActionError, isOrderFilter, listWhatsAppOrders, updateWhatsAppOrder } from "@/lib/orders";
import { jsonError } from "@/lib/http";

export async function GET(request: NextRequest) {
  if (!(await hasCashierSession())) return jsonError("Cashier sign-in required.", 401);
  const filter = request.nextUrl.searchParams.get("status");
  if (filter && !isOrderFilter(filter)) return jsonError("Choose a valid order status.", 400);
  try {
    return NextResponse.json({ orders: await listWhatsAppOrders((filter || "ALL") as Parameters<typeof listWhatsAppOrders>[0]) });
  } catch (error) {
    console.error("Cashier orders list failed", error);
    return jsonError("Could not load online orders right now.", 503);
  }
}

export async function PATCH(request: Request) {
  if (!(await hasCashierSession())) return jsonError("Cashier sign-in required.", 401);
  const parsed = z.object({ orderCode: z.string().min(1).max(32), action: z.enum(["mark_paid", "complete", "cancel"]) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose an order and a valid action.", 400);
  try {
    return NextResponse.json(await updateWhatsAppOrder(parsed.data.orderCode, parsed.data.action));
  } catch (error) {
    if (error instanceof OrderActionError) return jsonError(error.message, error.status);
    console.error("Cashier order update failed", error);
    return jsonError("Could not update this order right now.", 503);
  }
}
