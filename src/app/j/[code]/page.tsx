import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ROOM_NAME, SUITE_NAME } from "@/lib/brand";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const code = (await params).code.toUpperCase();
  return {
    title: `Join room ${code}`,
    description: `Tap to join ${ROOM_NAME} (code ${code}) and play together — no app download or sign-up needed.`,
    openGraph: {
      title: `Join ${ROOM_NAME} · ${code}`,
      description: `Tap to play together on ${SUITE_NAME}. No app to download and no sign-up.`,
      images: [{ url: "/brand/home-hero.webp", width: 1400, height: 850, alt: SUITE_NAME }],
    },
    robots: { index: false, follow: false },
  };
}

/** Invite links and QR codes land here. */
export default async function JoinLink({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  redirect(`/play/${code.toUpperCase()}`);
}
