import { normalizePhone } from "@/lib/phone";

/** Meta's Indian wa_id is usually digits without a leading plus. Keep parsing in the shared phone utility. */
export function normalizeWhatsAppSender(waId: string): string {
  const value = waId.trim();
  if (/^91[6-9]\d{9}$/.test(value)) return normalizePhone(`+${value}`);
  return normalizePhone(value);
}
