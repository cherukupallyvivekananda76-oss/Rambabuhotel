import type { OrderDraft } from "./types";

/** v2 integration point for creating a Razorpay/UPI payment link. */
export async function onOrderReadyForPayment(_order: OrderDraft & { id: string; orderCode: string }): Promise<void> {
  // Intentionally empty in v1: payment is handled at the counter.
}

/** Future integration point for loyalty points after a WhatsApp order is verified as paid. */
export async function onOrderPaid(_orderId: string): Promise<void> {
  // Intentionally unwired: cashier payment confirmation does not award points in this release.
}
