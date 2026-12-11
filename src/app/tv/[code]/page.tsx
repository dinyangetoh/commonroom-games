"use client";

import { use } from "react";
import { useSessionCopy } from "@/lib/day-part";
import { FloatingReactions } from "@/ui-kit/FloatingReactions";
import { SessionTv } from "@/ui-kit/session/SessionTv";
import { useTvRoom } from "@/ui-kit/session/useOnlineRoom";
import { Wordmark } from "@/ui-kit/Wordmark";

/** The big screen (1920×1080, read from across the room). Always the night theme. */
export default function TvPage({ params }: { params: Promise<{ code: string }> }) {
  const code = use(params).code.toUpperCase();
  const copy = useSessionCopy();
  const { snapshot, error, banner, reactions } = useTvRoom(code);

  return (
    <div className="tv flex min-h-screen flex-col px-[112px] py-[56px]">
      {snapshot && snapshot.phase !== "LOBBY" && (
        <header className="mb-5 flex items-center justify-between">
          <Wordmark className="h-[80px]" />
          <span className="rounded-full border-2 border-line bg-card px-6 py-2 font-display text-[30px] font-bold tracking-[0.2em]">
            {code}
          </span>
        </header>
      )}
      <main className="flex flex-1 flex-col justify-center">
        {error && (
          <div className="text-center">
            <h1 className="font-display text-[64px] font-extrabold">Room {code} isn&apos;t open</h1>
            <p className="mt-4 text-[30px] text-muted">{copy.startOnPhoneHint}</p>
          </div>
        )}
        {!snapshot && !error && <p className="text-center font-display text-[44px] font-bold">Connecting to {code}…</p>}
        {snapshot && <SessionTv snapshot={snapshot} banner={banner} />}
      </main>
      <FloatingReactions reactions={reactions} tv />
    </div>
  );
}
