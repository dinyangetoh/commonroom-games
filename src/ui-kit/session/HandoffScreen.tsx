"use client";

import { useEffect } from "react";
import type { PublicRoomPlayer, TurnSummary } from "@/engine/types";
import { speakText } from "@/lib/speech";
import { Avatar } from "../Avatar";
import { pastelFor } from "../people";
import { TurnResult } from "./TurnResult";

/** One device: "Pass to Ada". The clock waits until she taps I'm ready. */
export function HandoffScreen({
  player,
  helpers,
  context,
  onReady,
  speak,
  lastTurn,
  lastPlayer,
}: {
  player: PublicRoomPlayer;
  helpers: PublicRoomPlayer[];
  context: string;
  onReady: () => void;
  speak?: boolean;
  /** How the go before went, so its player sees the result before passing the device on */
  lastTurn?: TurnSummary | null;
  lastPlayer?: PublicRoomPlayer;
}) {
  useEffect(() => {
    if (speak) speakText(`Pass to ${player.name}.`);
  }, [speak, player.name]);

  return (
    <section
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 overflow-y-auto px-6 py-6 text-center text-ink-fixed"
      style={{ background: pastelFor(player.id) }}
    >
      {lastTurn && lastTurn.playerId !== player.id && (
        <div className="w-full max-w-sm">
          <TurnResult summary={lastTurn} player={lastPlayer} variant="handoff" />
        </div>
      )}
      <p className="font-bold uppercase tracking-widest opacity-80">{context}</p>
      <Avatar avatar={player.avatar} colorKey={player.id} size={lastTurn ? 140 : 200} className="bg-white/40" />
      <h1 className="font-display text-[46px] font-extrabold leading-none">Pass to {player.name}</h1>
      {helpers.length > 0 && (
        <p className="inline-flex items-center gap-2 rounded-full border-2 border-[#2E2420] bg-white/60 px-3 py-1.5 font-bold">
          {helpers.map((h) => (
            <span key={h.id} className="inline-flex items-center gap-1.5">
              <Avatar avatar={h.avatar} colorKey={h.id} size={26} /> {h.name} can help
            </span>
          ))}
        </p>
      )}
      <p className="max-w-xs text-lg">The clock waits until {player.name} taps the button.</p>
      <button
        type="button"
        onClick={onReady}
        className="sb-button min-h-[80px] w-full max-w-sm bg-a-ooo px-6 text-[26px] text-on-accent"
        style={{ borderColor: "#2E2420", boxShadow: "0 6px 0 #2E2420" }}
        autoFocus
      >
        I&apos;m ready!
      </button>
    </section>
  );
}
