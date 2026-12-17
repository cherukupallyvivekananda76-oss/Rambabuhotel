import { handleWhatsAppWebhookPost, verifyWebhookChallenge } from "@/whatsapp-bot/webhook";

export const runtime = "nodejs";

export function GET(request: Request): Response {
  return verifyWebhookChallenge(new URL(request.url));
}

export function POST(request: Request): Promise<Response> {
  return handleWhatsAppWebhookPost(request);
}
