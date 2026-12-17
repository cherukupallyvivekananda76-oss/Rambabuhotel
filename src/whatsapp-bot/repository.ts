import type { PoolClient } from "pg";
import { getPool, withTransaction } from "@/lib/db";
import { transitionOrder } from "./orderFlow";
import type { BotSession, OrderDraft } from "./types";
import type { InboundWhatsAppMessage, StoredReply } from "./meta";

type SessionRow = { step: BotSession["step"]; cart_json: BotSession["cart"]; fulfillment_note: string | null };
type DedupeRow = { reply_json: StoredReply | null; delivery_status: "processing" | "pending" | "sent" };

export type InboundProcessResult = { shouldSend: boolean; reply: StoredReply | null };
export type TransactionRunner = <T>(work: (client: PoolClient) => Promise<T>) => Promise<T>;

async function persistSession(client: PoolClient, phone: string, session: BotSession): Promise<void> {
  await client.query(
    `INSERT INTO whatsapp_sessions (phone_e164, step, cart_json, fulfillment_note, updated_at)
     VALUES ($1, $2, $3::jsonb, $4, now())
     ON CONFLICT (phone_e164) DO UPDATE SET step = EXCLUDED.step, cart_json = EXCLUDED.cart_json,
       fulfillment_note = EXCLUDED.fulfillment_note, updated_at = now()`,
    [phone, session.step, JSON.stringify(session.cart), session.fulfillmentNote]
  );
}

function withOrderCode(reply: StoredReply, code: string): StoredReply {
  const replace = (body: string) => body.replace("Your order code is being prepared.", `Your order code is ${code}.`);
  const messages = reply.messages.map((message) => {
    if (message.type === "text") return { ...message, text: { ...message.text, body: replace(message.text.body) } };
    if (message.interactive.type === "list") {
      return { ...message, interactive: { ...message.interactive, body: { text: replace(message.interactive.body.text) } } };
    }
    return { ...message, interactive: { ...message.interactive, body: { text: replace(message.interactive.body.text) } } };
  });
  return { messages, fallbackText: replace(reply.fallbackText) };
}

async function createOrder(client: PoolClient, phone: string, wamid: string, draft: OrderDraft): Promise<string> {
  const result = await client.query<{ order_code: string }>(
    `INSERT INTO whatsapp_orders
       (phone_e164, items_json, total_amount_inr, fulfillment_note, payment_status, order_status, last_wamid)
     VALUES ($1, $2::jsonb, $3, $4, 'PENDING_PAYMENT', 'AWAITING_PAYMENT', $5)
     RETURNING order_code`,
    [phone, JSON.stringify(draft.items), draft.totalAmountInr, draft.fulfillmentNote, wamid]
  );
  if (!result.rows[0]) throw new Error("Order insert did not return an order code");
  return result.rows[0].order_code;
}

export async function processInboundMessage(
  message: InboundWhatsAppMessage,
  phone: string,
  runTransaction: TransactionRunner = withTransaction
): Promise<InboundProcessResult> {
  return runTransaction(async (client) => {
    const inserted = await client.query<{ wamid: string }>(
      `INSERT INTO whatsapp_inbound_messages (wamid, phone_e164, delivery_status)
       VALUES ($1, $2, 'processing') ON CONFLICT (wamid) DO NOTHING RETURNING wamid`,
      [message.wamid, phone]
    );

    if (!inserted.rowCount) {
      const existing = await client.query<DedupeRow>(
        "SELECT reply_json, delivery_status FROM whatsapp_inbound_messages WHERE wamid = $1",
        [message.wamid]
      );
      const prior = existing.rows[0];
      return { shouldSend: prior?.delivery_status === "pending" && Boolean(prior.reply_json), reply: prior?.reply_json ?? null };
    }

    await client.query(
      `INSERT INTO whatsapp_sessions (phone_e164, step, cart_json)
       VALUES ($1, 'menu', '{"items":{}}'::jsonb) ON CONFLICT (phone_e164) DO NOTHING`,
      [phone]
    );
    const sessionResult = await client.query<SessionRow>(
      "SELECT step, cart_json, fulfillment_note FROM whatsapp_sessions WHERE phone_e164 = $1 FOR UPDATE",
      [phone]
    );
    const row = sessionResult.rows[0];
    if (!row) throw new Error("WhatsApp session could not be loaded");

    const session: BotSession = {
      step: row.step,
      cart: row.cart_json && typeof row.cart_json === "object" ? row.cart_json : { items: {} },
      fulfillmentNote: row.fulfillment_note,
    };
    const transition = transitionOrder(session, { text: message.text, interactiveId: message.interactiveId });
    let storedReply: StoredReply = transition.reply;
    if (transition.orderDraft) {
      const orderCode = await createOrder(client, phone, message.wamid, transition.orderDraft);
      storedReply = withOrderCode(storedReply, orderCode);
    }

    await persistSession(client, phone, transition.session);
    await client.query(
      `UPDATE whatsapp_inbound_messages SET reply_json = $2::jsonb, delivery_status = 'pending'
       WHERE wamid = $1`,
      [message.wamid, JSON.stringify(storedReply)]
    );
    return { shouldSend: true, reply: storedReply };
  });
}

export async function markInboundDelivered(wamid: string): Promise<void> {
  await getPool().query(
    `UPDATE whatsapp_inbound_messages SET delivery_status = 'sent', sent_at = now()
     WHERE wamid = $1 AND delivery_status = 'pending'`,
    [wamid]
  );
}
