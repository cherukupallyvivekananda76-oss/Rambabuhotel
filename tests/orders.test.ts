import test from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { isOrderFilter, listWhatsAppOrders, OrderActionError, updateWhatsAppOrder } from "@/lib/orders";

type Runner = <T>(work: (client: PoolClient) => Promise<T>) => Promise<T>;

test("cashier order filters return the newest WhatsApp order rows and reject unsupported filters", async () => {
  let sql = "";
  let params: unknown[] = [];
  const queryable = { query: async (query: string, values: unknown[] = []) => {
    sql = query.toLowerCase(); params = values;
    return { rows: [{ order_code: "RB-1001", order_status: "AWAITING_PAYMENT" }], rowCount: 1 };
  } };
  assert.equal(isOrderFilter("PAID"), true);
  assert.equal(isOrderFilter("REFUNDED"), false);
  const orders = await listWhatsAppOrders("AWAITING_PAYMENT", queryable as never);
  assert.equal(orders[0].order_code, "RB-1001");
  assert.equal(params[0], "AWAITING_PAYMENT");
  assert.match(sql, /order by created_at desc/);
});

test("cashier order actions lock a row and enforce awaiting → paid → complete transitions", async () => {
  const state = { payment_status: "PENDING_PAYMENT", order_status: "AWAITING_PAYMENT" };
  let lockSql = "";
  const runner: Runner = async (work) => work({ query: async (sql: string) => {
    const q = sql.toLowerCase();
    if (q.includes("select id, payment_status, order_status")) { lockSql = q; return { rows: [{ id: "order", ...state }], rowCount: 1 }; }
    if (q.includes("set payment_status = 'paid'")) { state.payment_status = "PAID"; state.order_status = "CONFIRMED"; return { rows: [], rowCount: 1 }; }
    if (q.includes("set order_status = 'completed'")) { state.order_status = "COMPLETED"; return { rows: [], rowCount: 1 }; }
    if (q.includes("set order_status = 'cancelled'")) { state.order_status = "CANCELLED"; return { rows: [], rowCount: 1 }; }
    throw new Error(`Unexpected SQL: ${q}`);
  } } as unknown as PoolClient);
  await updateWhatsAppOrder("RB-1001", "mark_paid", runner);
  assert.match(lockSql, /for update/);
  assert.deepEqual(state, { payment_status: "PAID", order_status: "CONFIRMED" });
  await updateWhatsAppOrder("RB-1001", "complete", runner);
  assert.equal(state.order_status, "COMPLETED");
  await assert.rejects(() => updateWhatsAppOrder("RB-1001", "cancel", runner), (error: unknown) => error instanceof OrderActionError && error.status === 409);
});
