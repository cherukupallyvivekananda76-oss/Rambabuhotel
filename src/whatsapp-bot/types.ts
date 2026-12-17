export type FulfillmentType = "table" | "room" | "takeaway";

export type CartData = {
  items: Record<string, number>;
  category?: "breakfast" | "lunch";
  page?: number;
  fulfillmentType?: FulfillmentType;
  location?: string;
};

export type BotSession = {
  step: "menu" | "items" | "fulfillment_type" | "fulfillment_location" | "notes";
  cart: CartData;
  fulfillmentNote: string | null;
};

export type WhatsAppTextMessage = {
  type: "text";
  text: { body: string; preview_url?: boolean };
};

export type WhatsAppListMessage = {
  type: "interactive";
  interactive: {
    type: "list";
    body: { text: string };
    action: {
      button: string;
      sections: Array<{
        title: string;
        rows: Array<{ id: string; title: string; description?: string }>;
      }>;
    };
  };
};

export type WhatsAppButtonMessage = {
  type: "interactive";
  interactive: {
    type: "button";
    body: { text: string };
    action: {
      buttons: Array<{ type: "reply"; reply: { id: string; title: string } }>;
    };
  };
};

export type WhatsAppMessage = WhatsAppTextMessage | WhatsAppListMessage | WhatsAppButtonMessage;

export type ReplyPlan = {
  messages: WhatsAppMessage[];
  fallbackText: string;
};

export type OrderItemSnapshot = {
  code: string;
  name: string;
  quantity: number;
  unit_price_inr: number;
  line_total_inr: number;
};

export type OrderDraft = {
  items: OrderItemSnapshot[];
  totalAmountInr: number;
  fulfillmentNote: string;
};

export type FlowTransition = {
  session: BotSession;
  reply: ReplyPlan;
  orderDraft?: OrderDraft;
};
