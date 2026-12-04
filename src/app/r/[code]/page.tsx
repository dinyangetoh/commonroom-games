import { redirect } from "next/navigation";

/** Old WordShift room links now open the game-night controller. */
export default async function LegacyRoom({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  redirect(`/play/${code.toUpperCase()}`);
}
