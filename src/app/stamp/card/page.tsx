import type { Metadata } from "next";
import { GuestPortal } from "@/components/card-forms";

export const metadata: Metadata = { title: "Hotel Rambabu Rewards Card", description: "Check your Hotel Rambabu points balance or create a rewards card.", robots: { index: false, follow: false } };

export default function StampCardPage() { return <GuestPortal />; }
