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

const siteUrl = (() => {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return undefined;
  try {
    return new URL(raw);
  } catch {
    return undefined;
  }
})();

const description = `${SUITE_TAGLINE} Play on one phone, everyone's phones, or a TV. No app to download and no sign-up.`;

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: siteUrl } : {}),
  title: {
    default: SUITE_NAME,
    template: `%s · ${SUITE_NAME}`,
  },
  description,
  manifest: "/manifest.json",
  applicationName: SUITE_NAME,
  openGraph: {
    type: "website",
    siteName: SUITE_NAME,
    title: SUITE_NAME,
    description,
    images: [
      {
        url: "/brand/home-hero.webp",
        width: 1400,
        height: 850,
        alt: "A family laughing together on the sofa playing Common Room Games on the TV",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SUITE_NAME,
    description,
    images: ["/brand/home-hero.webp"],
  },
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
