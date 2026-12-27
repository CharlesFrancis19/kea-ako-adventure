import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kiki's Ako Adventure — a learning game for kids",
  description:
    "A goofy 2D learning game for kids aged 3-10: letters, spelling, counting and maths, words and colours — with Kiki the Kea and a very silly dress-up shop.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#6ec3f5",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
