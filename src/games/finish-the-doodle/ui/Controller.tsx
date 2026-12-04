"use client";

import { useMemo, useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";
import { getCatalogEntry } from "@/games/catalog";
import { Avatar } from "@/ui-kit/Avatar";
import { GameHeader } from "@/ui-kit/game/GameHeader";
import { HelpingNotice, PlayerBanner } from "@/ui-kit/game/PlayerBanner";
import { PromptCard } from "@/ui-kit/game/PromptCard";
import { phoneShouldSpeak } from "@/ui-kit/game/speech";
import { ReactionBar } from "@/ui-kit/session/ReactionBar";
import type { RoomClient } from "@/ui-kit/session/room-client";
import { AWARDS, type DoodleSnapshot } from "../protocol";
import { DrawCanvas } from "./DrawCanvas";
import { DrawingView } from "./DrawingView";

const ACCENT = "bg-a-doodle text-on-accent";

export function DoodleController({ client }: { client: RoomClient }) {
  const snapshot = client.snapshot as DoodleSnapshot;
  const game = snapshot.game;
  const entry = getCatalogEntry("finish-the-doodle")!;
  const { controls, isHost, local } = client;
  const mine = useMemo(() => snapshot.players.filter((p) => client.myPlayerIds.includes(p.id)), [snapshot.players, client.myPlayerIds]);
  const [picked, setPicked] = useState<string | null>(null);
  if (!game) return null;

  const name = (id: string) => snapshot.players.find((p) => p.id === id)?.name ?? "";
  const playing = mine.filter((p) => p.role === "player");

  if (!local && playing.length === 0) {
    const partner = snapshot.players.find((p) => p.deviceId === mine[0]?.deviceId && p.role === "player");
    return <HelpingNotice helpers={mine} partner={partner} gameTitle="Finish the Doodle" why="Help with ideas and colours, and cheer at the gallery!" />;
  }

  if (game.phase === "draw") {
    const drawer = local ? snapshot.players.find((p) => p.id === game.turn) : playing[0];
    const done = drawer ? game.submittedIds.includes(drawer.id) : true;
    return (
      <section className="mx-auto flex max-w-xl flex-col gap-3.5">
        <GameHeader game={entry} subtitle={drawer ? `${drawer.name}'s drawing` : "Drawing time"} endsAt={game.phaseEndsAt} totalSeconds={snapshot.config.drawSeconds} paused={snapshot.paused} />
        {drawer && !done && <PlayerBanner player={drawer} helpers={mine.filter((p) => p.role === "helper")} />}
        <PromptCard text={`${game.prompt.icon} ${game.prompt.text}`} speak={phoneShouldSpeak(client)} speakKey={drawer?.id} accentClass={ACCENT} />
        {drawer && !done ? (
          <DrawCanvas key={drawer.id} outline={game.prompt.outline} endsAt={game.phaseEndsAt} onDone={(strokes) => controls.action({ type: "submit", strokes }, drawer.id)} />
        ) : (
          <div className="sb-card flex flex-col items-center gap-2 p-6 text-center">
            <Check className="h-12 w-12 text-a-ooo" strokeWidth={3} />
            <p className="font-display text-2xl font-extrabold">Your drawing is in!</p>
            <p className="text-muted">
              {game.submittedIds.length} of {game.players.length} done. {snapshot.setupType === "tv" ? "Watch the TV for the gallery." : ""}
            </p>
          </div>
        )}
      </section>
    );
  }

  if (game.phase === "gallery") {
    return (
      <section className="mx-auto flex max-w-xl flex-col gap-4">
        <GameHeader game={entry} subtitle={`Drawing ${game.shown} of ${game.total}`} endsAt={game.phaseEndsAt} totalSeconds={snapshot.config.gallerySeconds} />
        {game.current && (
          <figure className="flex flex-col items-center gap-2">
            <DrawingView strokes={game.current.strokes} outline={game.prompt.outline} size={300} />
            <figcaption className="font-display text-2xl font-bold">by {name(game.current.ownerId)}</figcaption>
          </figure>
        )}
        {isHost && (
          <div className="flex flex-col gap-2.5">
            {game.upcoming.length > 0 && <h3 className="font-display text-lg font-bold">Up next (only you can see these)</h3>}
            {game.upcoming.map((u) => (
              <div key={u.ownerId} className={`sb-card flex items-center gap-3 p-2.5 ${u.hidden ? "opacity-60" : ""}`}>
                <DrawingView strokes={u.strokes} outline={game.prompt.outline} size={72} />
                <span className="flex-1 font-display font-bold">{name(u.ownerId)}&apos;s</span>
                <button
                  type="button"
                  onClick={() => controls.host({ type: "hide", ownerId: u.ownerId, hidden: !u.hidden })}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-line bg-card px-3.5 font-bold"
                >
                  {u.hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  {u.hidden ? "Show it" : "Hide"}
                </button>
              </div>
            ))}
            <button type="button" onClick={() => controls.host({ type: "next" })} className="sb-button min-h-[60px] bg-inverse text-xl text-on-inverse">
              Next drawing
            </button>
          </div>
        )}
        {!local && <ReactionBar onReact={controls.react} />}
      </section>
    );
  }

  if (game.phase === "awards") {
    const awarder = local ? snapshot.players.find((p) => p.role === "player") : playing[0];
    if (!awarder) return null;
    const given = game.myGiven[awarder.id] ?? {};
    const usedCount = Object.keys(given).length;
    const finished = game.doneIds.includes(awarder.id);
    const others = game.entries.filter((e) => local || e.ownerId !== awarder.id);
    return (
      <section className="mx-auto flex max-w-2xl flex-col gap-4">
        <GameHeader game={entry} subtitle="Award time" endsAt={game.phaseEndsAt} totalSeconds={snapshot.config.awardSeconds} />
        <h2 className="font-display text-2xl font-extrabold">{local ? "Give an award to each drawing" : `${awarder.name}, give ${game.tokens} ${game.tokens === 1 ? "award" : "awards"}`}</h2>
        <p className="text-muted">
          Tap an award, then tap a drawing.{local ? "" : " You can't award your own."} {usedCount} of {game.tokens} given.
        </p>
        {finished ? (
          <p className="sb-card p-4 text-center font-display text-xl font-bold">Thanks! Waiting for everyone else…</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Awards">
              {AWARDS.map((a) => {
                const to = given[a.id];
                return (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={picked === a.id}
                    onClick={() => setPicked(picked === a.id ? null : a.id)}
                    className={`sb-tile inline-flex min-h-12 items-center gap-1.5 rounded-full px-3.5 font-display font-bold ${
                      picked === a.id ? `sb-pressed ${ACCENT}` : "bg-card"
                    }`}
                  >
                    <span aria-hidden>{a.icon}</span> {a.title}
                    {to && <span className="text-xs font-bold opacity-80">→ {name(to)}</span>}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {others.map((e) => (
                <button
                  key={e.ownerId}
                  type="button"
                  disabled={!picked}
                  onClick={() => {
                    if (!picked) return;
                    controls.action({ type: "award", awardId: picked, ownerId: e.ownerId }, awarder.id);
                    setPicked(null);
                  }}
                  className="flex flex-col items-center gap-1 rounded-[22px] p-1 disabled:cursor-default"
                >
                  <DrawingView strokes={e.strokes} outline={game.prompt.outline} size={150} className="h-auto w-full" />
                  <span className="font-display font-bold">{name(e.ownerId)}&apos;s</span>
                  <span className="text-lg">
                    {Object.entries(given)
                      .filter(([, owner]) => owner === e.ownerId)
                      .map(([awardId]) => AWARDS.find((a) => a.id === awardId)?.icon)
                      .join(" ")}
                  </span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => controls.action({ type: "doneAwarding" }, awarder.id)} className="sb-button min-h-[60px] bg-a-doodle text-xl text-on-accent">
              Done giving awards
            </button>
          </>
        )}
        <p className="text-center text-sm text-muted">Any drawing still without an award gets &ldquo;Brave Artist&rdquo;.</p>
        {isHost && !local && (
          <button type="button" onClick={() => controls.host({ type: "next" })} className="min-h-11 text-sm font-bold underline">
            Finish awards now
          </button>
        )}
      </section>
    );
  }
  return (
    <section className="flex flex-col items-center gap-3 py-10">
      {mine.map((p) => (
        <Avatar key={p.id} avatar={p.avatar} colorKey={p.id} size={64} />
      ))}
    </section>
  );
}
