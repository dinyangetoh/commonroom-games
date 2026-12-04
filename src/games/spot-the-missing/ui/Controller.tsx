"use client";

import { useMemo } from "react";
import { Eye } from "lucide-react";
import { getCatalogEntry } from "@/games/catalog";
import { Avatar } from "@/ui-kit/Avatar";
import { GameHeader } from "@/ui-kit/game/GameHeader";
import { pictureLabel, PictureCard } from "@/ui-kit/game/Picture";
import { PictureChoice } from "@/ui-kit/game/PictureChoice";
import { HelpingNotice, PlayerBanner } from "@/ui-kit/game/PlayerBanner";
import { PromptCard } from "@/ui-kit/game/PromptCard";
import { SceneGrid } from "@/ui-kit/game/SceneGrid";
import { phoneShouldSpeak } from "@/ui-kit/game/speech";
import { ReactionBar } from "@/ui-kit/session/ReactionBar";
import type { RoomClient } from "@/ui-kit/session/room-client";
import type { SpotSnapshot } from "../protocol";

const ACCENT = "bg-a-spot text-ink-fixed";

export function SpotController({ client }: { client: RoomClient }) {
  const snapshot = client.snapshot as SpotSnapshot;
  const game = snapshot.game;
  const entry = getCatalogEntry("spot-the-missing")!;
  const { controls, isHost, local } = client;
  const mine = useMemo(() => snapshot.players.filter((p) => client.myPlayerIds.includes(p.id)), [snapshot.players, client.myPlayerIds]);
  if (!game) return null;

  const hasTv = snapshot.setupType === "tv";
  const playing = mine.filter((p) => p.role === "player");
  const answerer = local ? snapshot.players.find((p) => p.id === game.turn) : playing[0];
  const helpers = mine.filter((p) => p.role === "helper" && p.id !== answerer?.id);
  const subtitle = `Round ${game.round} of ${game.totalRounds} · ${game.sceneName}`;
  const speak = phoneShouldSpeak(client);

  if (!local && playing.length === 0) {
    const partner = snapshot.players.find((p) => p.deviceId === mine[0]?.deviceId && p.role === "player");
    return <HelpingNotice helpers={mine} partner={partner} gameTitle="Spot the Missing Piece" why="Remember the pictures together, then help point at the missing one!" />;
  }

  if (game.phase === "look") {
    return (
      <section className="mx-auto flex max-w-2xl flex-col gap-4">
        <GameHeader game={entry} subtitle={subtitle} endsAt={game.phaseEndsAt} totalSeconds={snapshot.config.lookSeconds} paused={snapshot.paused} />
        {game.perTurn && answerer && <PlayerBanner player={answerer} helpers={[]} text={`${answerer.name}, look closely!`} />}
        <PromptCard text="Remember everything!" speak={speak} speakKey={`look-${game.round}-${answerer?.id}`} accentClass={ACCENT} />
        {hasTv && !local ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <Eye className="h-20 w-20 text-a-spot" />
            <p className="font-display text-3xl font-extrabold">Look at the TV!</p>
          </div>
        ) : (
          <SceneGrid slots={game.scene} size={game.scene.length > 6 ? 76 : 96} />
        )}
      </section>
    );
  }

  if (game.phase === "answer") {
    const choices = answerer ? game.myChoices[answerer.id] ?? [] : [];
    const picked = answerer ? game.myAnswers[answerer.id] : undefined;
    return (
      <section className="mx-auto flex max-w-2xl flex-col gap-4">
        <GameHeader
          game={entry}
          subtitle={subtitle}
          endsAt={game.phaseEndsAt}
          totalSeconds={snapshot.config.answerSeconds + (answerer?.ageGroup === "little" ? 5 : 0)}
          paused={snapshot.paused}
        />
        {answerer && <PlayerBanner player={answerer} helpers={helpers} />}
        <PromptCard text="What's missing?" speak={speak} speakKey={`answer-${game.round}-${answerer?.id}`} accentClass={ACCENT} />
        {(!hasTv || local) && <SceneGrid slots={game.scene} size={game.scene.length > 6 ? 56 : 68} gapIndex={game.gapIndex} />}
        <PictureChoice
          choices={choices}
          accentClass={ACCENT}
          stateOf={(id) => (id === picked ? "selected" : "idle")}
          onPick={(id) => controls.action({ type: "answer", choiceId: id }, answerer?.id)}
        />
        {picked && !local && <p className="text-center font-bold text-muted">Locked in! You can change it until time runs out.</p>}
      </section>
    );
  }

  if (game.phase === "reveal" && game.reveal) {
    const { missingId, results, forPlayer, showAnswer } = game.reveal;
    const everyone = local ? snapshot.players.filter((p) => p.role === "player") : playing;
    const shown = forPlayer ? everyone.filter((p) => p.id === forPlayer) : everyone;
    // One device, per turn: who has the next go this round
    const nextUp = game.perTurn ? everyone.find((p) => !game.answeredIds.includes(p.id)) : undefined;
    const nextLabel = nextUp ? `Pass to ${nextUp.name}` : game.round >= game.totalRounds ? "Finish" : "Next round";
    const goer = snapshot.players.find((p) => p.id === forPlayer);

    if (!showAnswer || !missingId) {
      return (
        <section className="mx-auto flex max-w-2xl flex-col gap-4">
          <GameHeader game={entry} subtitle={subtitle} endsAt={game.phaseEndsAt} totalSeconds={3} />
          <div className="sb-card flex flex-col items-center gap-3 p-6 text-center">
            {goer && <Avatar avatar={goer.avatar} colorKey={goer.id} size={72} />}
            <p className="font-display text-3xl font-extrabold">Not quite{goer ? `, ${goer.name}` : ""}!</p>
            {nextUp && (
              <p className="text-lg">
                Pass it to <strong>{nextUp.name}</strong>: the same pictures, moved around. Can they spot what&apos;s missing?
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
          <PictureCard id={missingId} size={96} label={false} />
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-muted">It was the…</p>
            <p className="font-display text-3xl font-bold">{pictureLabel(missingId)}</p>
          </div>
        </div>
        {(!hasTv || local) && game.gapIndex !== null && (
          <SceneGrid
            slots={game.scene.map((sl, i) => (i === game.gapIndex ? { ...sl, itemId: missingId } : sl))}
            size={game.scene.length > 6 ? 56 : 68}
            highlightIndex={game.gapIndex}
          />
        )}
        <div className="flex flex-wrap justify-center gap-2">
          {shown.map((p) => {
            const r = results[p.id];
            return (
              <span key={p.id} className="inline-flex items-center gap-2 rounded-full border-2 border-line bg-card py-1 pl-1 pr-3 font-bold">
                <Avatar avatar={p.avatar} colorKey={p.id} size={30} />
                {p.name}: {r?.correct ? `+${r.points}` : r?.choiceId ? `picked ${pictureLabel(r.choiceId).toLowerCase()}` : "no answer"}
              </span>
            );
          })}
        </div>
        {(isHost || local) && (
          <button type="button" onClick={() => controls.host({ type: "next" })} className="sb-button min-h-[60px] bg-inverse text-xl text-on-inverse">
            {nextLabel}
          </button>
        )}
        {!local && <ReactionBar onReact={controls.react} />}
      </section>
    );
  }
  return null;
}
