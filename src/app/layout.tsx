import type { Metadata } from "next";
import { Bricolage_Grotesque, Playpen_Sans, Space_Grotesk, Space_Mono } from "next/font/google";
import "./globals.css";
import { InkFilters } from "./ui";

const display = Bricolage_Grotesque({ subsets: ["latin"], weight: ["700", "800"], variable: "--font-display" });
const sans = Space_Grotesk({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--font-sans" });
const mono = Space_Mono({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-mono" });
const hand = Playpen_Sans({ subsets: ["latin"], weight: ["500"], variable: "--font-hand" });

export const metadata: Metadata = {
  title: "truffle",
  description: "Truffle: a true, seeded shuffle for your Spotify playlists, every day.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable} ${hand.variable}`}>
      <body>
        <InkFilters />
        {children}
      </body>
    </html>
  );
}
