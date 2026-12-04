import { redirect } from "next/navigation";

/** Old WordShift online room setup: now Start a game night with WordShift. */
export default async function LegacyOnlinePlay({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const { setup } = await searchParams;
  const valid = setup === "phones" || setup === "tv" || setup === "remote";
  redirect(`/host?game=wordshift${valid ? `&setup=${setup}` : ""}`);
}
