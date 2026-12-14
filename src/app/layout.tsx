import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Bricolage_Grotesque, Playpen_Sans, Space_Grotesk, Space_Mono } from "next/font/google";
import "./globals.css";
import { InkFilters } from "./ui";

const display = Bricolage_Grotesque({ subsets: ["latin"], weight: ["700", "800"], variable: "--font-display" });
const sans = Space_Grotesk({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--font-sans" });
const mono = Space_Mono({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-mono" });
const hand = Playpen_Sans({ subsets: ["latin"], weight: ["500"], variable: "--font-hand" });

const DESCRIPTION =
  "True shuffle for Spotify: every song equally likely, saved as a shuffled copy so your original is never touched. Works on Liked Songs, and can reshuffle automatically. Free.";

export const metadata: Metadata = {
  // Share previews (Reddit, iMessage, Discord) need absolute image URLs.
  metadataBase: new URL(process.env.APP_URL || "https://truffle.me.uk"),
  title: "truffle: true shuffle for Spotify",
  description: DESCRIPTION,
  openGraph: { title: "truffle: true shuffle for Spotify", description: DESCRIPTION, siteName: "truffle", type: "website", url: "/" },
  twitter: { card: "summary_large_image", title: "truffle: true shuffle for Spotify", description: DESCRIPTION },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable} ${hand.variable}`}>
      <body>
        <InkFilters />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
