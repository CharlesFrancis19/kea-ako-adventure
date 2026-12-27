import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kiki's Ako Adventure — a learning game for kids",
  description:
    "A storybook running adventure for kids aged 3-10: dash with Kiki the Kea through the beach, bush and mountains, leap for stars, and burst through question gates — letters, spelling, counting and maths, words and colours — plus a very silly dress-up shop.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#14532d",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
