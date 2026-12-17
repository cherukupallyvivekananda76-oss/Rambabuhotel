import type { Pool, PoolClient } from "pg";
import { getPool, withTransaction } from "@/lib/db";

const allowedFilters = new Set(["AWAITING_PAYMENT", "PAID", "CONFIRMED", "COMPLETED", "CANCELLED"]);
export type OrderFilter = "ALL" | "AWAITING_PAYMENT" | "PAID" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
export type OrderAction = "mark_paid" | "complete" | "cancel";
type OrderQuery = Pick<Pool, "query">;
type TransactionRunner = typeof withTransaction;

export class OrderActionError extends Error {
  constructor(message: string, public status: number) { super(message); this.name = "OrderActionError"; }
}

export function isOrderFilter(value: string): value is OrderFilter {
  return value === "ALL" || allowedFilters.has(value);
}

export async function listWhatsAppOrders(filter: OrderFilter, queryable: OrderQuery = getPool()) {
  const result = await queryable.query(
    `SELECT id, order_code, phone_e164, items_json, total_amount_inr, fulfillment_note,
            payment_status, order_status, created_at
     FROM whatsapp_orders WHERE ($1::text IS NULL OR order_status = $1 OR payment_status = $1)
     ORDER BY created_at DESC LIMIT 100`, [filter === "ALL" ? null : filter],
  );
  return result.rows;
}

export async function updateWhatsAppOrder(orderCode: string, action: OrderAction, runTransaction: TransactionRunner = withTransaction) {
  return runTransaction(async (client: PoolClient) => {
    const found = await client.query<{ id: string; payment_status: string; order_status: string }>(
      "SELECT id, payment_status, order_status FROM whatsapp_orders WHERE order_code = $1 FOR UPDATE", [orderCode],
    );
    const order = found.rows[0];
    if (!order) throw new OrderActionError("Order not found.", 404);
    if (action === "mark_paid") {
      if (order.order_status !== "AWAITING_PAYMENT") throw new OrderActionError("Only an awaiting-payment order can be marked paid.", 409);
      await client.query("UPDATE whatsapp_orders SET payment_status = 'PAID', order_status = 'CONFIRMED' WHERE id = $1", [order.id]);
    } else if (action === "complete") {
      if (order.payment_status !== "PAID" || order.order_status !== "CONFIRMED") throw new OrderActionError("Only a paid, confirmed order can be completed.", 409);
      await client.query("UPDATE whatsapp_orders SET order_status = 'COMPLETED' WHERE id = $1", [order.id]);
    } else {
      if (["COMPLETED", "CANCELLED"].includes(order.order_status)) throw new OrderActionError("This order is already closed.", 409);
      await client.query("UPDATE whatsapp_orders SET order_status = 'CANCELLED' WHERE id = $1", [order.id]);
    }
    return { ok: true as const };
  });
}
