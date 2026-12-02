import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WordShift — Change One Letter. Keep the Chain Going.",
  description:
    "A tactile word-ladder game for families, friends, events, and solo players. Play on one phone, everyone's phones, or a TV big screen.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#FAF7F0",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-[#EE5A3B]/20">
        {children}
      </body>
    </html>
  );
}
