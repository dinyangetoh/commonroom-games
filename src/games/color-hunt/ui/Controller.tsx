"use client";

import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { getCatalogEntry } from "@/games/catalog";
import { speakText } from "@/lib/speech";
import { Avatar } from "@/ui-kit/Avatar";
import { GameHeader } from "@/ui-kit/game/GameHeader";
import { HelpingNotice, PlayerBanner } from "@/ui-kit/game/PlayerBanner";
import { phoneShouldSpeak } from "@/ui-kit/game/speech";
import { ReactionBar } from "@/ui-kit/session/ReactionBar";
import type { RoomClient } from "@/ui-kit/session/room-client";
import { ruleText, type HuntSnapshot } from "../protocol";
import { RuleCard, ShapeIcon } from "./Shapes";

const ORDINAL = ["1st", "2nd", "3rd"];

export function ColorHuntController({ client }: { client: RoomClient }) {
  const snapshot = client.snapshot as HuntSnapshot;
  const game = snapshot.game;
  const entry = getCatalogEntry("color-hunt")!;
  const { controls, isHost, local } = client;
  const mine = useMemo(() => snapshot.players.filter((p) => client.myPlayerIds.includes(p.id)), [snapshot.players, client.myPlayerIds]);
  const [shake, setShake] = useState<number | null>(null);

  const hunter = game ? (local ? snapshot.players.find((p) => p.id === game.turn) : mine.find((p) => p.role === "player")) : undefined;
  const grid = game && hunter ? game.myGrids[hunter.id] : undefined;
  const speak = phoneShouldSpeak(client);
  const rule = grid ? ruleText(grid.rule) : "";

  useEffect(() => {
    if (speak && rule && game?.phase === "hunt") speakText(`${hunter?.name ?? ""}, ${rule}!`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speak, rule, game?.round, hunter?.id, game?.phase]);

  if (!game) return null;
  const subtitle = `Round ${game.round} of ${game.totalRounds}`;

  if (!local && !mine.some((p) => p.role === "player")) {
    const partner = snapshot.players.find((p) => p.deviceId === mine[0]?.deviceId && p.role === "player");
    return <HelpingNotice helpers={mine} partner={partner} gameTitle="Color & Shape Hunt" why="Help spot the matching tiles, and cheer them on!" />;
  }

  if (game.phase === "hunt" && grid && hunter) {
    const helpers = mine.filter((p) => p.role === "helper");
    const progress = game.progress[hunter.id];
    return (
      <section className="mx-auto flex max-w-xl flex-col gap-3.5">
        <GameHeader game={entry} subtitle={subtitle} endsAt={game.phaseEndsAt} totalSeconds={snapshot.config.roundSeconds} paused={snapshot.paused} />
        <PlayerBanner player={hunter} helpers={helpers} />
        <RuleCard rule={grid.rule} label="Tap" />
        <p className="flex items-center justify-between font-bold">
          <span>
            Found {grid.found.length} of {grid.targets}
          </span>
          {!grid.penalty && <span className="text-sm text-muted">No penalty for wrong taps</span>}
        </p>
        {grid.finished ? (
          <div className="sb-card flex flex-col items-center gap-2 p-6 text-center">
            <Check className="h-14 w-14 text-a-ooo" strokeWidth={3} />
            <p className="font-display text-3xl font-extrabold">
              {grid.stopped && grid.found.length < grid.targets ? `Done! You found ${grid.found.length} of ${grid.targets}` : "You found them all!"}
            </p>
            {!local && <p className="text-muted">Waiting for everyone else to finish…</p>}
            {progress?.finishOrder !== null && progress.finishOrder < 3 && (
              <p className="text-lg font-bold">
                {ORDINAL[progress.finishOrder]} to finish · +{[5, 3, 1][progress.finishOrder]} bonus
              </p>
            )}
          </div>
        ) : (
          <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${grid.side}, minmax(0, 1fr))` }}>
            {grid.tiles.map((tile, i) => {
              const found = grid.found.includes(i);
              const wrong = grid.wrong.includes(i);
              return (
                <button
                  key={`${game.round}-${i}`}
                  type="button"
                  aria-label={`${tile.colour} ${tile.shape}`}
                  disabled={found}
                  onClick={() => {
                    if (!found && !wrong) {
                      const hit = (!grid.rule.colour || grid.rule.colour === tile.colour) && (!grid.rule.shape || grid.rule.shape === tile.shape);
                      if (!hit) setShake(i);
                    }
                    controls.action({ type: "tap", index: i }, hunter.id);
                  }}
                  className={`sb-tile relative flex aspect-square min-h-16 items-center justify-center rounded-[18px] transition ${
                    found ? "sb-pressed !bg-badge-green" : "bg-[#F3EBDD]"
                  } ${wrong ? "opacity-45" : ""} ${shake === i ? "animate-shake" : ""}`}
                  onAnimationEnd={() => setShake(null)}
                >
                  <ShapeIcon shape={tile.shape} colour={tile.colour} size={grid.side >= 5 ? 44 : 56} />
                  {found && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-line bg-a-ooo text-on-accent">
                      <Check className="h-4 w-4" strokeWidth={3} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {!grid.finished && (
          <button
            type="button"
            onClick={() => controls.action({ type: "done" }, hunter.id)}
            className="sb-button min-h-[60px] bg-a-hunt text-xl text-on-accent"
          >
            I&apos;m done
          </button>
        )}
      </section>
    );
  }

  if (game.phase === "reveal" && game.results) {
    const shown = local ? snapshot.players.filter((p) => p.role === "player") : mine.filter((p) => p.role === "player");
    return (
      <section className="mx-auto flex max-w-xl flex-col gap-4">
        <GameHeader game={entry} subtitle={`${subtitle} · done!`} endsAt={game.phaseEndsAt} totalSeconds={snapshot.config.revealSeconds} />
        {shown.map((p) => {
          const r = game.results![p.id];
          return (
            <div key={p.id} className="sb-card flex items-center gap-3 p-3">
              <Avatar avatar={p.avatar} colorKey={p.id} size={44} />
              <span className="flex-1">
                <span className="block font-display text-xl font-bold">{p.name}</span>
                <span className="block text-sm text-muted">
                  {r.correct} found{r.bonus ? ` · +${r.bonus} finish bonus` : ""}
                  {r.wrong ? ` · ${r.wrong} wrong` : ""}
                </span>
              </span>
              <span className="font-display text-2xl font-extrabold">+{r.points}</span>
            </div>
          );
        })}
        {isHost && (
          <button type="button" onClick={() => controls.host({ type: "next" })} className="sb-button min-h-[60px] bg-inverse text-xl text-on-inverse">
            {game.round >= game.totalRounds ? "Finish" : "Next round"}
          </button>
        )}
        {!local && <ReactionBar onReact={controls.react} />}
      </section>
    );
  }

  return (
    <section className="flex flex-col items-center gap-3 py-10 text-center">
      <p className="font-display text-2xl font-bold">Hunting…</p>
      {!local && <ReactionBar onReact={controls.react} />}
    </section>
  );
}
