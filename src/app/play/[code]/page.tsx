"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useFamily } from "@/profiles/useFamily";
import { Avatar } from "@/ui-kit/Avatar";
import { FloatingReactions } from "@/ui-kit/FloatingReactions";
import { AGE_LABEL } from "@/ui-kit/people";
import { PlayerForm } from "@/ui-kit/PlayerForm";
import { ScreenShell } from "@/ui-kit/ScreenShell";
import { AddPlayerSheet } from "@/ui-kit/session/AddPlayerSheet";
import { SessionPhone } from "@/ui-kit/session/SessionPhone";
import { useOnlineRoom } from "@/ui-kit/session/useOnlineRoom";

/** A phone in a game night: join ("Who are you?"), then the controller for every phase. */
export default function PlayPage({ params }: { params: Promise<{ code: string }> }) {
  const code = use(params).code.toUpperCase();
  const room = useOnlineRoom(code);
  const { members, save } = useFamily();
  const [adding, setAdding] = useState(false);

  const reconnecting = !room.connected && (
    <p className="mx-auto mt-3 max-w-md rounded-2xl border-2 border-line bg-badge-gold px-4 py-2 text-center font-bold text-badge-gold-ink">
      Reconnecting… hang on a moment.
    </p>
  );

  if (room.status === "connecting") {
    return (
      <ScreenShell code={code}>
        <p className="py-20 text-center font-display text-2xl font-bold">Finding room {code}…</p>
      </ScreenShell>
    );
  }

  if (room.status === "notFound") {
    return (
      <ScreenShell code={code}>
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <span className="text-6xl">🚪</span>
          <h1 className="font-display text-3xl font-extrabold">That room has closed</h1>
          <p className="text-muted">Rooms close after 30 quiet minutes (or a few minutes after everyone leaves). Ask the host for a new code.</p>
          <Link href="/join" className="sb-button min-h-[56px] bg-inverse px-6 text-lg text-on-inverse">
            Type a new code
          </Link>
        </div>
      </ScreenShell>
    );
  }

  if (room.waiting && !room.client) {
    return (
      <ScreenShell code={code} banner={reconnecting}>
        <div className="flex flex-col items-center gap-4 py-10 text-center" role="status" data-testid="join-waiting">
          <span className="text-6xl" aria-hidden>
            ⏳
          </span>
          <h1 className="font-display text-[28px] font-extrabold">A game is on right now</h1>
          <p className="text-muted">Hang on: you&apos;ll join as soon as this game finishes, ready for the next one.</p>
          <button type="button" onClick={room.cancelWaiting} className="min-h-11 rounded-full border-2 border-line bg-card px-5 font-bold">
            Cancel
          </button>
        </div>
      </ScreenShell>
    );
  }

  if (room.status === "needsJoin" || !room.client) {
    return (
      <ScreenShell code={code} banner={reconnecting}>
        <p className="text-sm font-bold uppercase tracking-wider text-muted">Joining {code}</p>
        <h1 className="mb-4 font-display text-[30px] font-extrabold">Who are you?</h1>
        {members.length > 0 && (
          <div className="mb-5 grid grid-cols-3 gap-2.5">
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => room.join({ name: m.name, avatar: m.avatar, ageGroup: m.ageGroup })}
                className="flex flex-col items-center gap-1 rounded-2xl border-2 border-line/30 bg-card p-2.5 hover:border-line"
              >
                <Avatar avatar={m.avatar} colorKey={m.id} size={60} />
                <span className="font-display font-bold">{m.name}</span>
                <span className="text-xs text-muted">{AGE_LABEL[m.ageGroup]}</span>
              </button>
            ))}
          </div>
        )}
        <PlayerForm
          submitLabel="I'm in!"
          error={room.joinError}
          onSubmit={(draft) => {
            save(draft);
            room.join(draft);
          }}
        />
      </ScreenShell>
    );
  }

  const client = room.client;
  const canAdd = ["LOBBY", "BETWEEN_GAMES", "GAME_OVER"].includes(client.snapshot.phase);

  return (
    <ScreenShell code={code} banner={reconnecting} width="wide">
      <SessionPhone client={client} onAddPlayer={canAdd ? () => setAdding(true) : undefined} />
      {adding && (
        <AddPlayerSheet
          title="Add a player on this phone"
          excludeNames={client.snapshot.players.map((p) => p.name)}
          onAdd={room.addPlayer}
          onClose={() => setAdding(false)}
        />
      )}
      <FloatingReactions reactions={room.reactions} />
    </ScreenShell>
  );
}
