"use client";

import { useMemo } from "react";
import { getCatalogEntry } from "@/games/catalog";
import { Avatar } from "@/ui-kit/Avatar";
import { GameHeader } from "@/ui-kit/game/GameHeader";
import { pictureLabel, PictureCard } from "@/ui-kit/game/Picture";
import { PictureChoice } from "@/ui-kit/game/PictureChoice";
import { HelpingNotice, PlayerBanner } from "@/ui-kit/game/PlayerBanner";
import { PromptCard } from "@/ui-kit/game/PromptCard";
import { phoneShouldSpeak } from "@/ui-kit/game/speech";
import { ReactionBar } from "@/ui-kit/session/ReactionBar";
import type { RoomClient } from "@/ui-kit/session/room-client";
import type { OddOneOutSnapshot } from "../protocol";

const PROMPT = "Which one doesn't belong?";

export function OddOneOutController({ client }: { client: RoomClient }) {
  const snapshot = client.snapshot as OddOneOutSnapshot;
  const game = snapshot.game;
  const entry = getCatalogEntry("odd-one-out")!;
  const { controls, isHost, local } = client;
  const mine = useMemo(() => snapshot.players.filter((p) => client.myPlayerIds.includes(p.id)), [snapshot.players, client.myPlayerIds]);
  if (!game) return null;

  const playing = mine.filter((p) => p.role === "player");
  // One device: whoever's quick turn it is. Phones: this phone's answerer.
  const answerer = local ? snapshot.players.find((p) => p.id === game.turn) : playing[0];
  const helpers = mine.filter((p) => p.role === "helper" && p.id !== answerer?.id);
  const subtitle = `Round ${game.round} of ${game.totalRounds}`;
  const totalSeconds = snapshot.config.roundSeconds + (answerer?.ageGroup === "little" ? 10 : 0);

  if (!local && playing.length === 0) {
    const partner = snapshot.players.find((p) => p.deviceId === mine[0]?.deviceId && p.role === "player");
    return (
      <HelpingNotice
        helpers={mine}
        partner={partner}
        gameTitle="Odd One Out"
        why="Point at the picture you think is the odd one out, and help explain why!"
      />
    );
  }

  if (game.phase === "question") {
    const myChoices = answerer ? game.myChoices[answerer.id] ?? [] : [];
    const picked = answerer ? game.myAnswers[answerer.id] : undefined;
    return (
      <section className="mx-auto flex max-w-2xl flex-col gap-4">
        <GameHeader game={entry} subtitle={subtitle} endsAt={game.phaseEndsAt} totalSeconds={totalSeconds} paused={snapshot.paused} />
        {answerer && <PlayerBanner player={answerer} helpers={helpers} />}
        <PromptCard text={PROMPT} speak={phoneShouldSpeak(client)} speakKey={`${game.round}-${answerer?.id}`} />
        <PictureChoice
          choices={myChoices}
          stateOf={(id) => (id === picked ? "selected" : "idle")}
          onPick={(id) => controls.action({ type: "answer", choiceId: id }, answerer?.id)}
        />
        {picked && !local && (
          <p className="text-center font-bold text-muted">Got it! Tap another to change your mind.</p>
        )}
        {!local && (
          <p className="text-center text-sm text-muted">
            {game.answeredIds.length} of {game.players.length} answered
          </p>
        )}
      </section>
    );
  }

  if (game.phase === "reveal" && game.reveal) {
    const { oddId, reason, results, allowed, alternatives, forPlayer, showAnswer } = game.reveal;
    const everyone = local ? snapshot.players.filter((p) => p.role === "player") : playing;
    const shownPlayers = forPlayer ? everyone.filter((p) => p.id === forPlayer) : everyone;
    // One device, per turn: who has the next go this round
    const nextUp = game.perTurn ? everyone.find((p) => !game.answeredIds.includes(p.id)) : undefined;
    const nextLabel = nextUp ? `Pass to ${nextUp.name}` : game.round >= game.totalRounds ? "Finish" : "Next round";
    const goer = snapshot.players.find((p) => p.id === forPlayer);

    if (!showAnswer || !oddId) {
      return (
        <section className="mx-auto flex max-w-2xl flex-col gap-4">
          <GameHeader game={entry} subtitle={subtitle} endsAt={game.phaseEndsAt} totalSeconds={3} />
          <div className="sb-card flex flex-col items-center gap-3 p-6 text-center">
            {goer && <Avatar avatar={goer.avatar} colorKey={goer.id} size={72} />}
            <p className="font-display text-3xl font-extrabold">Not quite{goer ? `, ${goer.name}` : ""}!</p>
            {nextUp && (
              <p className="text-lg">
                Pass it to <strong>{nextUp.name}</strong> for a try: the same pictures, mixed up.
              </p>
            )}
          </div>
          <button type="button" onClick={() => controls.host({ type: "next" })} className="sb-button min-h-[60px] bg-inverse text-xl text-on-inverse">
            {nextLabel}
          </button>
        </section>
      );
    }

    return (
      <section className="mx-auto flex max-w-2xl flex-col gap-4">
        <GameHeader game={entry} subtitle={`${subtitle} · the answer`} endsAt={game.phaseEndsAt} totalSeconds={snapshot.config.revealSeconds} />
        <div className="sb-card flex items-center gap-4 p-4">
          <PictureCard id={oddId} size={96} label={false} />
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-muted">The odd one out</p>
            <p className="font-display text-2xl font-bold">{pictureLabel(oddId)}</p>
            <p className="text-lg">{reason}</p>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          {shownPlayers.map((p) => {
            const r = results[p.id];
            return (
              <span key={p.id} className="inline-flex items-center gap-2 rounded-full border-2 border-line bg-card py-1 pl-1 pr-3 font-bold">
                <Avatar avatar={p.avatar} colorKey={p.id} size={30} />
                {p.name}:{" "}
                {r?.correct ? `+${r.points}` : r?.allowed ? `+${r.points} (allowed!)` : r?.choiceId ? "not this time" : "no answer"}
              </span>
            );
          })}
        </div>

        <p className="animate-pop text-center font-display text-2xl font-bold text-a-ooo">Tell the room why!</p>

        {isHost && (
          <div className="flex flex-col gap-2.5">
            <p className="text-sm text-muted">
              If the family makes a good case for another picture, tap <strong>Allow</strong>.
            </p>
            {game.board.map((id) => {
              const pickers = game.players.filter((p) => results[p.id]?.choiceId === id);
              const isOdd = id === oddId;
              const isAllowed = allowed.includes(id);
              const alt = alternatives.find((a) => a.id === id);
              return (
                <div key={id} className="sb-card flex items-center gap-3 p-2.5">
                  <PictureCard id={id} size={56} label={false} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-display font-bold">{pictureLabel(id)}</span>
                    <span className="block text-sm text-muted">
                      {pickers.length ? pickers.map((p) => p.name).join(", ") : "nobody"}
                      {alt ? ` · "${alt.reason}"` : ""}
                    </span>
                  </span>
                  {isOdd ? (
                    <span className="rounded-full bg-badge-green px-3 py-1 text-sm font-bold text-badge-green-ink">Correct</span>
                  ) : (
                    <button
                      type="button"
                      aria-pressed={isAllowed}
                      onClick={() => controls.host({ type: "allow", choiceId: id, allowed: !isAllowed })}
                      className={`min-h-11 rounded-full border-2 border-line px-4 font-bold ${isAllowed ? "bg-a-ooo text-on-accent" : "bg-card"}`}
                    >
                      {isAllowed ? "Allowed" : "Allow"}
                    </button>
                  )}
                </div>
              );
            })}
            <button type="button" onClick={() => controls.host({ type: "next" })} className="sb-button min-h-[60px] bg-inverse text-xl text-on-inverse">
              {nextLabel}
            </button>
          </div>
        )}
        {!local && <ReactionBar onReact={controls.react} />}
      </section>
    );
  }
  return null;
}
