import type { Metadata } from "next";
export const metadata: Metadata = { title: "Rewards card", robots: { index: false, follow: false } };

export default function RetiredStampPage() {
  return <main className="portal-page"><a href="/stamp/card" className="portal-back">← View rewards card</a><p className="eyebrow">THE RAMBABU REWARDS CLUB</p><h1>Stamp cards have retired.</h1><p>Show your points rewards card at the counter for earning and redemption.</p></main>;
}
