import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import { normalizeWhatsAppSender } from "@/whatsapp-bot/phone";
import { transitionOrder } from "@/whatsapp-bot/orderFlow";
import { processInboundMessage, type TransactionRunner } from "@/whatsapp-bot/repository";
import { extractInboundMessages, verifyMetaSignature } from "@/whatsapp-bot/meta";
import { handleWhatsAppWebhookPost, verifyWebhookChallenge } from "@/whatsapp-bot/webhook";
import type { BotSession } from "@/whatsapp-bot/types";

test("Meta Indian sender IDs use the shared E.164 normalization", () => {
  const expected = "+919876543210";
  assert.equal(normalizeWhatsAppSender("919876543210"), expected);
  assert.equal(normalizeWhatsAppSender("+919876543210"), expected);
  assert.equal(normalizeWhatsAppSender("9876543210"), expected);
  assert.equal(normalizeWhatsAppSender("09876543210"), expected);
});

test("menu interactive rows stay within Meta limits and breakfast is paged", () => {
  const breakfast = transitionOrder({ step: "menu", cart: { items: {} }, fulfillmentNote: null }, { interactiveId: "category:breakfast" });
  const list = breakfast.reply.messages[0];
  assert.equal(list.type, "interactive");
  if (list.type !== "interactive" || list.interactive.type !== "list") throw new Error("Expected a list message");
  const rows = list.interactive.action.sections.flatMap((section) => section.rows);
  assert.equal(rows.length, 10);
  assert.ok(rows.every((row) => row.title.length <= 24 && (row.description?.length ?? 0) <= 72));
  assert.equal(rows.at(-1)?.id, "page:breakfast:2");
});

type FakeStore = {
  sessions: Map<string, BotSession>;
  seen: Map<string, { phone: string; reply_json: unknown; delivery_status: string }>;
  orders: Array<{ code: string; params: unknown[] }>;
};

function transactionFor(store: FakeStore): TransactionRunner {
  return async (work) => {
    const query = async (sql: string, params: unknown[] = []) => {
      const normalized = sql.replace(/\s+/g, " ").trim().toLowerCase();
      if (normalized.startsWith("insert into whatsapp_inbound_messages")) {
        const [wamid, phone] = params as [string, string];
        if (store.seen.has(wamid)) return { rows: [], rowCount: 0 };
        store.seen.set(wamid, { phone, reply_json: null, delivery_status: "processing" });
        return { rows: [{ wamid }], rowCount: 1 };
      }
      if (normalized.startsWith("select reply_json, delivery_status from whatsapp_inbound_messages")) {
        const prior = store.seen.get(String(params[0]));
        return { rows: prior ? [{ reply_json: prior.reply_json, delivery_status: prior.delivery_status }] : [], rowCount: prior ? 1 : 0 };
      }
      if (normalized.startsWith("insert into whatsapp_sessions") && normalized.includes("do nothing")) {
        const phone = String(params[0]);
        if (!store.sessions.has(phone)) store.sessions.set(phone, { step: "menu", cart: { items: {} }, fulfillmentNote: null });
        return { rows: [], rowCount: 0 };
      }
      if (normalized.startsWith("select step, cart_json, fulfillment_note from whatsapp_sessions")) {
        const session = store.sessions.get(String(params[0]));
        return { rows: session ? [{ step: session.step, cart_json: session.cart, fulfillment_note: session.fulfillmentNote }] : [], rowCount: session ? 1 : 0 };
      }
      if (normalized.startsWith("insert into whatsapp_orders")) {
        const code = `RB-${1000 + store.orders.length + 1}`;
        store.orders.push({ code, params });
        return { rows: [{ order_code: code }], rowCount: 1 };
      }
      if (normalized.startsWith("insert into whatsapp_sessions") && normalized.includes("do update")) {
        store.sessions.set(String(params[0]), {
          step: params[1] as BotSession["step"],
          cart: JSON.parse(String(params[2])) as BotSession["cart"],
          fulfillmentNote: params[3] as string | null,
        });
        return { rows: [], rowCount: 1 };
      }
      if (normalized.startsWith("update whatsapp_inbound_messages set reply_json")) {
        const row = store.seen.get(String(params[0]));
        if (row) {
          row.reply_json = JSON.parse(String(params[1]));
          row.delivery_status = "pending";
        }
        return { rows: [], rowCount: row ? 1 : 0 };
      }
      throw new Error(`Unexpected SQL in test fake: ${normalized}`);
    };
    return work({ query } as unknown as PoolClient);
  };
}

test("conversation persists cart, saves one order, and a duplicate wamid never repeats the write", async () => {
  const store: FakeStore = { sessions: new Map(), seen: new Map(), orders: [] };
  const runTransaction = transactionFor(store);
  const phone = "+919876543210";
  const receive = (wamid: string, text?: string, interactiveId?: string) =>
    processInboundMessage({ wamid, sender: "919876543210", text, interactiveId }, phone, runTransaction);

  await receive("wamid-hi", "Hi");
  await receive("wamid-category", undefined, "category:breakfast");
  await receive("wamid-items", "1 x 2, 12 x 1");
  assert.deepEqual(store.sessions.get(phone)?.cart.items, { B01: 2, L01: 1 });
  await receive("wamid-checkout", "checkout");
  await receive("wamid-takeaway", undefined, "fulfillment:table");
  await receive("wamid-table", "4");
  const finalized = await receive("wamid-notes", "no onions");
  assert.equal(store.orders.length, 1);
  assert.equal(store.sessions.get(phone)?.cart.items && Object.keys(store.sessions.get(phone)!.cart.items).length, 0);
  assert.equal((store.orders[0].params[2] as number), 160);
  assert.equal(store.orders[0].params[3], "Table 4; Notes: no onions");
  assert.equal(finalized.reply?.messages[0]?.type, "text");
  assert.match(finalized.reply?.messages[0]?.type === "text" ? finalized.reply.messages[0].text.body : "", /RB-1001/);

  const retry = await receive("wamid-notes", "no onions");
  assert.equal(store.orders.length, 1);
  assert.deepEqual(store.sessions.get(phone)?.cart.items, {});
  assert.equal(retry.shouldSend, true); // The pending response is replayed; order/session writes are not repeated.
});

test("cancel clears the cart and invalid item quantities are rejected", () => {
  const session: BotSession = { step: "menu", cart: { items: { B01: 2 } }, fulfillmentNote: null };
  const invalid = transitionOrder(session, { text: "1 x 0" });
  assert.deepEqual(invalid.session.cart.items, { B01: 2 });
  const cleared = transitionOrder(session, { text: "cancel" });
  assert.deepEqual(cleared.session.cart.items, {});
  assert.equal(cleared.session.step, "menu");
});

test("webhook HMAC validation uses the raw payload bytes", () => {
  const body = '{"object":"whatsapp_business_account"}';
  const secret = "test-secret";
  const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  assert.equal(verifyMetaSignature(body, signature, secret), true);
  assert.equal(verifyMetaSignature(body + " ", signature, secret), false);
  assert.equal(verifyMetaSignature(body, "sha256=invalid", secret), false);
});

test("verification challenge returns the raw challenge only for a configured matching token", async () => {
  const previous = process.env.WHATSAPP_VERIFY_TOKEN;
  process.env.WHATSAPP_VERIFY_TOKEN = "verify-me";
  try {
    const ok = verifyWebhookChallenge(new URL("https://local.test/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345"));
    assert.equal(ok.status, 200);
    assert.equal(await ok.text(), "12345");
    const denied = verifyWebhookChallenge(new URL("https://local.test/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=no&hub.challenge=12345"));
    assert.equal(denied.status, 403);
  } finally {
    if (previous === undefined) delete process.env.WHATSAPP_VERIFY_TOKEN;
    else process.env.WHATSAPP_VERIFY_TOKEN = previous;
  }
});

test("status updates are acknowledged; unconfigured or invalid inbound webhooks cannot write", async () => {
  const oldSecret = process.env.WHATSAPP_APP_SECRET;
  const oldAccess = process.env.WHATSAPP_ACCESS_TOKEN;
  const oldPhone = process.env.WHATSAPP_PHONE_NUMBER_ID;
  try {
    delete process.env.WHATSAPP_APP_SECRET;
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    const statusBody = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: "wamid-status", status: "delivered" }] } }] }] });
    const statusResponse = await handleWhatsAppWebhookPost(new Request("https://local.test/api/webhooks/whatsapp", { method: "POST", body: statusBody }));
    assert.equal(statusResponse.status, 200);

    const inboundBody = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id: "wamid-in", from: "919876543210", type: "text", text: { body: "Hi" } }] } }] }] });
    const unconfigured = await handleWhatsAppWebhookPost(new Request("https://local.test/api/webhooks/whatsapp", { method: "POST", body: inboundBody }));
    assert.equal(unconfigured.status, 503);

    process.env.WHATSAPP_APP_SECRET = "test-secret";
    const signature = `sha256=${createHmac("sha256", "test-secret").update(inboundBody).digest("hex")}`;
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    const noOutbound = await handleWhatsAppWebhookPost(new Request("https://local.test/api/webhooks/whatsapp", { method: "POST", body: inboundBody, headers: { "x-hub-signature-256": signature } }));
    assert.equal(noOutbound.status, 503);

    process.env.WHATSAPP_ACCESS_TOKEN = "test-access";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "test-phone-id";
    const invalid = await handleWhatsAppWebhookPost(new Request("https://local.test/api/webhooks/whatsapp", { method: "POST", body: inboundBody, headers: { "x-hub-signature-256": "sha256=" + "0".repeat(64) } }));
    assert.equal(invalid.status, 401);
  } finally {
    if (oldSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
    else process.env.WHATSAPP_APP_SECRET = oldSecret;
    if (oldAccess === undefined) delete process.env.WHATSAPP_ACCESS_TOKEN;
    else process.env.WHATSAPP_ACCESS_TOKEN = oldAccess;
    if (oldPhone === undefined) delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    else process.env.WHATSAPP_PHONE_NUMBER_ID = oldPhone;
  }
});

test("interactive webhook reply selections are extracted", () => {
  const messages = extractInboundMessages({
    entry: [{ changes: [{ value: { messages: [{ id: "wamid-1", from: "919876543210", interactive: { list_reply: { id: "category:breakfast" } } }] } }] }],
  });
  assert.deepEqual(messages, [{ wamid: "wamid-1", sender: "919876543210", text: undefined, interactiveId: "category:breakfast" }]);
});
