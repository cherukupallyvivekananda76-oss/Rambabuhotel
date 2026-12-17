import type { Metadata } from "next";
import { CashierDashboard } from "@/components/cashier-dashboard";

export const metadata: Metadata = { title: "Cashier counter · Points & Online Orders", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default function CashierPage() { return <CashierDashboard />; }
