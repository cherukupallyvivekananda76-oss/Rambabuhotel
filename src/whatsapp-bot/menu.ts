import { menu as siteMenu } from "@/lib/menu";

export type WhatsAppMenuItem = {
  code: string;
  number: number;
  category: "breakfast" | "lunch";
  name: string;
  price: number;
  description: string;
};

const categories = [
  { id: "breakfast", label: "Breakfast / Tiffin", prefix: "B" },
  { id: "lunch", label: "Lunch", prefix: "L" },
] as const;

export const whatsappMenu: WhatsAppMenuItem[] = categories.flatMap((category) =>
  siteMenu[category.id].map((item, index) => ({
    code: `${category.prefix}${String(index + 1).padStart(2, "0")}`,
    number: 0,
    category: category.id,
    name: item.name,
    price: item.price,
    description: item.description,
  }))
).map((item, index) => ({ ...item, number: index + 1 }));

export const whatsappCategories = categories.map(({ id, label }) => ({ id, label }));

export function findMenuItem(input: string): WhatsAppMenuItem | undefined {
  const normalized = input.trim().toUpperCase();
  if (/^\d+$/.test(normalized)) return whatsappMenu.find((item) => item.number === Number(normalized));
  return whatsappMenu.find((item) => item.code === normalized);
}

export function formatMenuText(category?: WhatsAppMenuItem["category"]): string {
  const items = whatsappMenu.filter((item) => !category || item.category === category);
  return items.map((item) => `${item.number}. ${item.code} — ${item.name} · ₹${item.price}`).join("\n");
}
