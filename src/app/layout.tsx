import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shufflify",
  description: "A true, seeded shuffle for your Spotify playlists, every day.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
