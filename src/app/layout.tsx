import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";

const sans = Figtree({ subsets: ["latin"], weight: ["400", "500", "600", "700", "900"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "shufflify",
  description: "A true, seeded shuffle for your Spotify playlists, every day.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}
