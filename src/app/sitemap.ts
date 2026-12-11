import type { MetadataRoute } from "next";

const PUBLIC_PATHS = [
  "",
  "/host",
  "/join",
  "/tv",
  "/games",
  "/games/wordshift",
  "/games/odd-one-out",
  "/games/spot-the-missing",
  "/games/color-hunt",
  "/games/finish-the-doodle",
  "/solo",
  "/solo/daily",
  "/solo/journey",
  "/solo/endless",
  "/solo/practice",
  "/privacy",
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") || "https://commonroom.games";
  const lastModified = new Date();
  return PUBLIC_PATHS.map((p) => ({
    url: `${base}${p || "/"}`,
    lastModified,
    changeFrequency: p === "/solo/daily" ? "daily" : "weekly",
    priority: p === "" ? 1 : p === "/host" || p === "/solo" ? 0.8 : 0.6,
  }));
}
