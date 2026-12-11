"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSessionCopy } from "@/lib/day-part";
import { ScreenShell } from "@/ui-kit/ScreenShell";
import { AddPlayerSheet } from "@/ui-kit/session/AddPlayerSheet";
import { SessionPhone } from "@/ui-kit/session/SessionPhone";
import { loadLocalSetup, type LocalSetup } from "@/ui-kit/session/local-setup";
import { useLocalRoom } from "@/ui-kit/session/useLocalRoom";

/** A game night on one phone or tablet, passed round the room. */
export default function LocalSessionPage() {
  const copy = useSessionCopy();
  const [setup, setSetup] = useState<LocalSetup | null | undefined>(undefined);
  useEffect(() => setSetup(loadLocalSetup()), []);
  const { client, createError, loading, addPlayer } = useLocalRoom(setup ?? null);
  const [adding, setAdding] = useState(false);
  // The night was set up on the previous screen: go straight into the first game
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!client || autoStarted.current) return;
    if (client.snapshot.phase === "LOBBY" && client.snapshot.session.games.length === 0) {
      autoStarted.current = true;
      client.controls.start();
    }
  }, [client]);

  if (setup === null || createError) {
    return (
      <ScreenShell backHref="/">
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <span className="text-6xl">📱</span>
          <h1 className="font-display text-3xl font-extrabold">Who&apos;s playing?</h1>
          <p className="text-muted">{createError ?? "Pick the players and games first."}</p>
          <Link href="/host?setup=local" className="sb-button min-h-[56px] bg-a-ws px-6 text-lg text-on-accent">
            {copy.setupCta}
          </Link>
        </div>
      </ScreenShell>
    );
  }

  if (!client) {
    return (
      <ScreenShell>
        <p className="py-20 text-center font-display text-2xl font-bold">Getting the games ready…</p>
      </ScreenShell>
    );
  }

  const canAdd = ["LOBBY", "BETWEEN_GAMES"].includes(client.snapshot.phase);
  return (
    <ScreenShell width="wide">
      <SessionPhone client={client} onAddPlayer={canAdd ? () => setAdding(true) : undefined} />
      {loading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-page/80">
          <p className="font-display text-2xl font-bold">Loading the words…</p>
        </div>
      )}
      {adding && (
        <AddPlayerSheet
          title="Add a player"
          excludeNames={client.snapshot.players.map((p) => p.name)}
          onAdd={addPlayer}
          onClose={() => setAdding(false)}
        />
      )}
    </ScreenShell>
  );
}
