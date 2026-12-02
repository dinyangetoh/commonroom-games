"use client";

import { useRouter } from "next/navigation";
import { ScreenShell } from "@/ui-kit/ScreenShell";
import { CodeEntry } from "@/ui-kit/session/CodeEntry";

export default function JoinPage() {
  const router = useRouter();
  return (
    <ScreenShell backHref="/">
      <h1 className="font-display text-[30px] font-extrabold">Join a game</h1>
      <p className="mb-5 text-muted">Type the code on the TV or the host&apos;s phone.</p>
      <CodeEntry onSubmit={(code) => router.push(`/play/${code}`)} />
      <p className="mt-5 text-center text-sm text-muted">Got a link or QR code? You&apos;ll skip this step.</p>
    </ScreenShell>
  );
}
