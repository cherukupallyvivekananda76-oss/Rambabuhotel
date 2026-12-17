import { findMenuItem, formatMenuText, whatsappCategories, whatsappMenu } from "./menu";
import type { BotSession, CartData, FlowTransition, OrderDraft, ReplyPlan, WhatsAppButtonMessage, WhatsAppListMessage, WhatsAppMessage } from "./types";

const emptySession = (): BotSession => ({ step: "menu", cart: { items: {} }, fulfillmentNote: null });
const priceLabel = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

function listMessage(body: string, button: string, title: string, rows: WhatsAppListMessage["interactive"]["action"]["sections"][number]["rows"]): WhatsAppListMessage {
  return { type: "interactive", interactive: { type: "list", body: { text: body }, action: { button, sections: [{ title, rows }] } } };
}

function buttonMessage(body: string, buttons: Array<{ id: string; title: string }>): WhatsAppButtonMessage {
  return {
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body },
      action: { buttons: buttons.slice(0, 3).map(({ id, title }) => ({ type: "reply", reply: { id, title } })) },
    },
  };
}

function reply(text: string, interactive?: WhatsAppMessage, fallbackText = text): ReplyPlan {
  return { messages: interactive ? [interactive] : [{ type: "text", text: { body: text } }], fallbackText };
}

function categoryPrompt(greeting = "Welcome to Hotel Rambabu! 🌿\nChoose a menu category below."): ReplyPlan {
  const interactive = listMessage(greeting, "Browse menu", "Categories", whatsappCategories.map((category) => ({
    id: `category:${category.id}`,
    title: category.label,
  })));
  return reply(greeting, interactive, `${greeting}\n\n${formatMenuText()}\n\nType an item number/code with quantity, e.g. 1 x 2, 4 x 1.`);
}

function categoryItems(category: "breakfast" | "lunch", page = 1): ReplyPlan {
  const items = whatsappMenu.filter((item) => item.category === category);
  const pageSize = items.length > 10 ? 9 : 10;
  const start = (page - 1) * pageSize;
  const pageItems = items.slice(start, start + pageSize);
  const hasMore = start + pageSize < items.length;
  const rows = pageItems.map((item) => ({
    id: `item:${item.code}`,
    title: `${item.code} ${item.name}`.slice(0, 24),
    description: `${item.name} · ${priceLabel(item.price)}`.slice(0, 72),
  }));
  if (hasMore) rows.push({ id: `page:${category}:${page + 1}`, title: "More items →", description: "View the next menu items" });
  const label = category === "breakfast" ? "Breakfast / Tiffin" : "Lunch";
  const body = `${label}\nChoose an item to add one, or type item numbers/codes and quantities such as 1 x 2, 4 x 1.`;
  const fullText = `${body}\n\n${formatMenuText(category)}\n\nUse “More items” for the rest of the menu.`;
  return reply(body, listMessage(body, "Choose an item", label.slice(0, 24), rows), fullText);
}

function cartTotal(cart: CartData): number {
  return whatsappMenu.reduce((sum, item) => sum + item.price * (cart.items[item.code] ?? 0), 0);
}

function cartText(cart: CartData): string {
  const lines = whatsappMenu
    .filter((item) => (cart.items[item.code] ?? 0) > 0)
    .map((item) => `${item.name} × ${cart.items[item.code]} — ${priceLabel(item.price * cart.items[item.code])}`);
  return lines.length ? `Your cart\n${lines.join("\n")}\n\nTotal: ${priceLabel(cartTotal(cart))}` : "Your cart is empty. Choose a menu item to get started.";
}

function cartActions(cart: CartData, text = cartText(cart)): ReplyPlan {
  return reply(text, buttonMessage(text, [
    { id: "command:menu", title: "Add more" },
    { id: "command:cart", title: "View cart" },
    { id: "command:checkout", title: "Checkout" },
  ]), text + "\n\nReply MENU to add more, CART to review, or CHECKOUT to continue.");
}

function isGreeting(text: string): boolean {
  return /^(hi|hello|hey|menu|order|start)$/i.test(text.trim());
}

function parseItemQuantities(text: string): Array<{ itemCode: string; quantity: number }> | null {
  const parts = text.split(",").map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return null;
  const result: Array<{ itemCode: string; quantity: number }> = [];
  for (const part of parts) {
    const match = part.match(/^([a-z]\d{2}|\d+)\s*[x×]\s*(\d+)$/i);
    if (!match) return null;
    const item = findMenuItem(match[1]);
    const quantity = Number(match[2]);
    if (!item || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return null;
    result.push({ itemCode: item.code, quantity });
  }
  return result;
}

function fulfillmentPrompt(session: BotSession): ReplyPlan {
  const body = "Where should we prepare your order? Choose Table, Room, or Takeaway.";
  return reply(body, buttonMessage(body, [
    { id: "fulfillment:table", title: "Table" },
    { id: "fulfillment:room", title: "Room" },
    { id: "fulfillment:takeaway", title: "Takeaway" },
  ]), body + " Reply TABLE, ROOM, or TAKEAWAY.");
}

function makeOrderDraft(session: BotSession, notes: string): OrderDraft {
  const items = whatsappMenu
    .filter((item) => (session.cart.items[item.code] ?? 0) > 0)
    .map((item) => {
      const quantity = session.cart.items[item.code];
      return { code: item.code, name: item.name, quantity, unit_price_inr: item.price, line_total_inr: item.price * quantity };
    });
  const totalAmountInr = items.reduce((total, item) => total + item.line_total_inr, 0);
  const fulfillmentType = session.cart.fulfillmentType ?? "takeaway";
  const fulfillmentPlace = session.fulfillmentNote || (fulfillmentType === "table" ? `Table ${session.cart.location}`
    : fulfillmentType === "room" ? `Room ${session.cart.location}` : "Takeaway");
  const fulfillmentNote = [fulfillmentPlace, notes.trim() && notes.trim().toLowerCase() !== "skip" ? `Notes: ${notes.trim()}` : ""].filter(Boolean).join("; ");
  return { items, totalAmountInr, fulfillmentNote };
}

function finalizeTransition(session: BotSession, notes: string): FlowTransition {
  const orderDraft = makeOrderDraft(session, notes);
  const summary = `Order received!\n${orderDraft.items.map((item) => `${item.name} × ${item.quantity} — ${priceLabel(item.line_total_inr)}`).join("\n")}\n\nTotal: ${priceLabel(orderDraft.totalAmountInr)}\n${orderDraft.fulfillmentNote}\n\nPayment is pending. Your order code is being prepared.`;
  return { session: emptySession(), reply: reply(summary), orderDraft };
}

export function transitionOrder(current: BotSession | null, input: { text?: string; interactiveId?: string }): FlowTransition {
  let session = current ?? emptySession();
  const originalText = (input.text ?? "").trim();
  const text = originalText.toLowerCase();
  const selected = input.interactiveId?.trim() ?? "";

  if (text === "cancel" || text === "reset" || selected === "command:cancel" || selected === "command:reset") {
    session = emptySession();
    return { session, reply: categoryPrompt("Your cart has been cleared. Welcome back to Hotel Rambabu! Choose a menu category.") };
  }
  if (!current || isGreeting(originalText) || selected === "command:menu") {
    const fresh = { ...session, step: "menu" as const };
    return { session: fresh, reply: categoryPrompt() };
  }
  if (selected === "command:cart" || text === "cart") return { session, reply: cartActions(session.cart) };
  if (selected === "command:checkout" || text === "checkout") {
    if (!Object.values(session.cart.items).some((quantity) => quantity > 0)) {
      return { session: { ...session, step: "menu" }, reply: categoryPrompt("Your cart is empty. Choose a category to start your order.") };
    }
    const next = { ...session, step: "fulfillment_type" as const };
    return { session: next, reply: fulfillmentPrompt(next) };
  }

  const categoryMatch = selected.match(/^category:(breakfast|lunch)$/);
  if (categoryMatch) {
    const category = categoryMatch[1] as "breakfast" | "lunch";
    const next: BotSession = { ...session, step: "items", cart: { ...session.cart, category, page: 1 } };
    return { session: next, reply: categoryItems(category) };
  }
  const pageMatch = selected.match(/^page:(breakfast|lunch):(\d+)$/);
  if (pageMatch) {
    const category = pageMatch[1] as "breakfast" | "lunch";
    const page = Number(pageMatch[2]);
    const next = { ...session, step: "items" as const, cart: { ...session.cart, category, page } };
    return { session: next, reply: categoryItems(category, page) };
  }

  const itemSelection = selected.match(/^item:([a-z]\d{2})$/i);
  const requestedItems = itemSelection
    ? [{ itemCode: itemSelection[1].toUpperCase(), quantity: 1 }]
    : parseItemQuantities(originalText);
  if (requestedItems) {
    const nextItems = { ...session.cart.items };
    for (const requested of requestedItems) {
      const item = findMenuItem(requested.itemCode);
      if (!item || (nextItems[item.code] ?? 0) + requested.quantity > 99) {
        const invalid = "Please check the item number/code and quantity (1–99), then try again. Example: 1 x 2, 4 x 1.";
        return { session, reply: reply(invalid) };
      }
      nextItems[item.code] = (nextItems[item.code] ?? 0) + requested.quantity;
    }
    const cart = { ...session.cart, items: nextItems };
    const next = { ...session, step: "menu" as const, cart };
    return { session: next, reply: cartActions(cart, `${cartText(cart)}\n\nAdded to your cart.`) };
  }

  if (session.step === "fulfillment_type") {
    const type = selected.replace("fulfillment:", "") || text;
    if (type === "table" || type === "room") {
      const next: BotSession = { ...session, step: "fulfillment_location", fulfillmentNote: type === "table" ? "Table" : "Room", cart: { ...session.cart, fulfillmentType: type } };
      const prompt = `What is your ${type} number?`;
      return { session: next, reply: reply(prompt) };
    }
    if (type === "takeaway") {
      const next: BotSession = { ...session, step: "notes", fulfillmentNote: "Takeaway", cart: { ...session.cart, fulfillmentType: "takeaway" } };
      const prompt = "Any cooking notes? Type them now, or reply SKIP.";
      return { session: next, reply: reply(prompt) };
    }
  }

  if (session.step === "fulfillment_location") {
    if (!originalText || originalText.length > 60) return { session, reply: reply("Please send a valid table or room number (up to 60 characters).") };
    const next: BotSession = { ...session, step: "notes", fulfillmentNote: `${session.cart.fulfillmentType === "table" ? "Table" : "Room"} ${originalText}`, cart: { ...session.cart, location: originalText } };
    return { session: next, reply: reply("Any cooking notes? Type them now, or reply SKIP.") };
  }

  if (session.step === "notes") {
    if (originalText.length > 300) return { session, reply: reply("Please keep cooking notes to 300 characters or fewer.") };
    return finalizeTransition(session, originalText);
  }

  if (/^(add more|more|back)$/i.test(originalText)) return { session: { ...session, step: "menu" }, reply: categoryPrompt("Choose a category to add more items.") };
  if (isGreeting(originalText) || text === "menu") return { session, reply: categoryPrompt() };
  return { session, reply: cartActions(session.cart, `${cartText(session.cart)}\n\nType item numbers and quantities (e.g. 1 x 2, 4 x 1), MENU, CART, or CHECKOUT.`) };
}
