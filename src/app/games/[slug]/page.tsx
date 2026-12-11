import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GAME_CATALOG, getCatalogEntry } from "@/games/catalog";
import { getGameGuide } from "@/games/guides";
import { GameGuideView } from "@/ui-kit/GameGuideView";

export function generateStaticParams() {
  // WordShift has its own dedicated interactive showcase page at /games/wordshift
  return GAME_CATALOG.filter((g) => g.id !== "wordshift").map((g) => ({ slug: g.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const game = getCatalogEntry(slug);
  const guide = getGameGuide(slug);
  if (!game || !guide) return { title: "Game Guide" };
  return {
    title: `How to Play ${game.title}`,
    description: `${game.tagline} Full rules, difficulty presets, host settings, and age-fairness guide for ${game.title}.`,
  };
}

export default async function GameGuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const game = getCatalogEntry(slug);
  const guide = getGameGuide(slug);
  if (!game || !guide) notFound();
  return <GameGuideView game={game} guide={guide} />;
}
