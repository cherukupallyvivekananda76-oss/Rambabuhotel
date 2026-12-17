import { timingSafeEqual } from "node:crypto";
import { normalizeWhatsAppSender } from "./phone";
import { extractInboundMessages, sendStoredReply, verifyMetaSignature, type MetaWebhookPayload } from "./meta";
import { markInboundDelivered, processInboundMessage } from "./repository";

const jsonResponse = (body: unknown, status = 200) => Response.json(body, { status });

function constantTimeTextEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function verifyWebhookChallenge(url: URL): Response {
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (expected && mode === "subscribe" && token && constantTimeTextEqual(token, expected) && challenge !== null) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return new Response("Forbidden", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

function hasStatuses(payload: MetaWebhookPayload): boolean {
  return (payload.entry ?? []).some((entry) => (entry.changes ?? []).some((change) => (change.value?.statuses?.length ?? 0) > 0));
}

export async function handleWhatsAppWebhookPost(request: Request): Promise<Response> {
  const rawBody = await request.text();
  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaWebhookPayload;
  } catch {
    return jsonResponse({ error: "Invalid webhook payload" }, 400);
  }

  const messages = extractInboundMessages(payload);
  if (!messages.length) return jsonResponse({ received: hasStatuses(payload) });

  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) return jsonResponse({ error: "WhatsApp webhook is not configured" }, 503);
  if (!verifyMetaSignature(rawBody, request.headers.get("x-hub-signature-256"), appSecret)) {
    return jsonResponse({ error: "Invalid webhook signature" }, 401);
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!accessToken || !phoneNumberId) return jsonResponse({ error: "WhatsApp outbound messaging is not configured" }, 503);

  for (const message of messages) {
    let phone: string;
    try {
      phone = normalizeWhatsAppSender(message.sender);
    } catch {
      // Invalid/non-Indian sender IDs are not orderable by this India-first bot.
      continue;
    }

    try {
      const processed = await processInboundMessage(message, phone);
      if (!processed.shouldSend || !processed.reply) continue;
      await sendStoredReply(accessToken, phoneNumberId, phone, processed.reply);
      await markInboundDelivered(message.wamid);
    } catch (error) {
      console.error("WhatsApp webhook processing failed", error instanceof Error ? error.message : "Unknown error");
      return jsonResponse({ error: "Message could not be processed or delivered" }, 503);
    }
  }

  return jsonResponse({ received: true });
}
