"use client";

import { useRouter } from "next/navigation";
import { ScreenShell } from "@/ui-kit/ScreenShell";
import { CodeEntry } from "@/ui-kit/session/CodeEntry";

/** Open this on the TV or laptop, then type the code from the host's phone. */
export default function TvEntryPage() {
  const router = useRouter();
  return (
    <ScreenShell backHref="/">
      <h1 className="font-display text-[30px] font-extrabold">Use this screen as the TV</h1>
      <p className="mb-5 text-muted">Type the room code from the host&apos;s phone.</p>
      <CodeEntry buttonLabel="Show the game here" onSubmit={(code) => router.push(`/tv/${code}`)} />
    </ScreenShell>
  );
}
