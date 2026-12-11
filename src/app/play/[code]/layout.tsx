import type { Metadata } from "next";
import { ROOM_NAME, SUITE_NAME } from "@/lib/brand";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const code = (await params).code.toUpperCase();
  return {
    title: `Room ${code}`,
    description: `Join ${ROOM_NAME} (code ${code}) and play party games together — no sign-up needed.`,
    openGraph: {
      title: `Join ${ROOM_NAME} · ${code}`,
      description: `Tap to play together on ${SUITE_NAME}. No app to download and no sign-up.`,
      images: [{ url: "/brand/home-hero.webp", width: 1400, height: 850, alt: SUITE_NAME }],
    },
    robots: { index: false, follow: false },
  };
}

export default function PlayCodeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
