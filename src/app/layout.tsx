import type { Metadata, Viewport } from "next";
import { Andika, Grandstander } from "next/font/google";
import { SUITE_NAME, SUITE_SHORT_NAME, SUITE_TAGLINE } from "@/lib/brand";
import { AppRuntime } from "@/ui-kit/AppRuntime";
import { THEME_BOOT_SCRIPT } from "@/ui-kit/theme";
import "./globals.css";

const grandstander = Grandstander({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-grandstander",
  display: "swap",
});

const andika = Andika({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-andika",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: SUITE_NAME,
    template: `%s · ${SUITE_NAME}`,
  },
  description: `${SUITE_TAGLINE} Play on one phone, everyone's phones, or a TV.`,
  manifest: "/manifest.json",
  applicationName: SUITE_NAME,
  // iPhone/iPad "Add to Home Screen": opens full screen with its own name and icon
  appleWebApp: { capable: true, title: SUITE_SHORT_NAME, statusBarStyle: "default" },
  formatDetection: { telephone: false },
  // Older iPhones only go full screen with the apple- prefixed tag
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F1E8D8" },
    { media: "(prefers-color-scheme: dark)", color: "#15142E" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="auto"
      className={`${grandstander.variable} ${andika.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Applies the saved Light/Dark choice before first paint */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased selection:bg-a-ws/20">
        <AppRuntime />
        {children}
      </body>
    </html>
  );
}
