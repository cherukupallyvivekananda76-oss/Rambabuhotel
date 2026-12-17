import { createHmac, timingSafeEqual } from "node:crypto";
import type { WhatsAppMessage } from "./types";

export type InboundWhatsAppMessage = {
  wamid: string;
  sender: string;
  text?: string;
  interactiveId?: string;
};

type MetaMessage = {
  id?: unknown;
  from?: unknown;
  type?: unknown;
  text?: { body?: unknown };
  interactive?: {
    button_reply?: { id?: unknown };
    list_reply?: { id?: unknown };
  };
};

export type MetaWebhookPayload = {
  entry?: Array<{ changes?: Array<{ value?: { messages?: MetaMessage[]; statuses?: unknown[] } }> }>;
};

export type StoredReply = {
  messages: WhatsAppMessage[];
  fallbackText: string;
};

export function verifyMetaSignature(rawBody: string, signatureHeader: string | null, appSecret: string): boolean {
  if (!signatureHeader) return false;
  const match = signatureHeader.match(/^sha256=([a-f\d]{64})$/i);
  if (!match) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const received = Buffer.from(match[1], "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export function extractInboundMessages(payload: MetaWebhookPayload): InboundWhatsAppMessage[] {
  const messages: InboundWhatsAppMessage[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const message of change.value?.messages ?? []) {
        if (typeof message.id !== "string" || typeof message.from !== "string") continue;
        const interactiveId = typeof message.interactive?.button_reply?.id === "string"
          ? message.interactive.button_reply.id
          : typeof message.interactive?.list_reply?.id === "string"
            ? message.interactive.list_reply.id
            : undefined;
        const text = typeof message.text?.body === "string" ? message.text.body : undefined;
        messages.push({ wamid: message.id, sender: message.from, text, interactiveId });
      }
    }
  }
  return messages;
}

export function metaMessageRequest(to: string, message: WhatsAppMessage) {
  return { messaging_product: "whatsapp", to: to.replace(/^\+/, ""), ...message };
}

export async function sendMetaMessage(accessToken: string, phoneNumberId: string, to: string, message: WhatsAppMessage): Promise<boolean> {
  const apiVersion = "v27.0";
  let response: Response;
  try {
    response = await fetch(`https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(metaMessageRequest(to, message)),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error("WhatsApp Cloud API is unavailable");
  }
  if (!response.ok) throw new Error("WhatsApp Cloud API rejected the message");
  return true;
}

/** Send a Meta-approved AUTHENTICATION template with a COPY_CODE OTP button. */
export async function sendAuthenticationCode(to: string, code: string): Promise<void> {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const templateName = process.env.WHATSAPP_PIN_RESET_TEMPLATE_NAME;
  const language = process.env.WHATSAPP_PIN_RESET_TEMPLATE_LANGUAGE;
  if (!accessToken || !phoneNumberId || !templateName || !language) throw new Error("WhatsApp PIN reset template is not configured");
  const response = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(authenticationCodePayload(to, code, templateName, language)),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("WhatsApp authentication template send failed");
}

export function authenticationCodePayload(to: string, code: string, templateName: string, language: string) {
  return {
    messaging_product: "whatsapp",
    to: to.replace(/^\+/, ""),
    type: "template",
    template: {
      name: templateName,
      language: { code: language },
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        // Meta represents an Authentication COPY_CODE template as a URL-type button at send time.
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
      ],
    },
  };
}

export async function sendStoredReply(accessToken: string, phoneNumberId: string, to: string, reply: StoredReply): Promise<void> {
  try {
    for (const message of reply.messages) await sendMetaMessage(accessToken, phoneNumberId, to, message);
  } catch (error) {
    const interactive = reply.messages.some((message) => message.type === "interactive");
    if (!interactive) throw error;
    await sendMetaMessage(accessToken, phoneNumberId, to, { type: "text", text: { body: reply.fallbackText } });
  }
}
