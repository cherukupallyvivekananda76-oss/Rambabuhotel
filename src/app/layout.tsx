import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Hotel Rambabu | South Indian Village Kitchen", template: "%s | Hotel Rambabu" },
  description: "South Indian cooking, served on a banana leaf. Visit Hotel Rambabu for tiffin and lunch, and earn points with the Rambabu Rewards Card.",
  openGraph: {
    type: "website",
    siteName: "Hotel Rambabu",
    title: "Hotel Rambabu | South Indian Village Kitchen",
    description: "South Indian cooking, served on a banana leaf. Come for a meal, stay for the warmth.",
    url: siteUrl,
    images: [{ url: "/assets/hotel-verandah.png", width: 1200, height: 630, alt: "Hotel Rambabu village verandah" }],
  },
  twitter: { card: "summary_large_image", title: "Hotel Rambabu", description: "South Indian cooking, served on a banana leaf." },
};

export const viewport: Viewport = { themeColor: "#111f17", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
