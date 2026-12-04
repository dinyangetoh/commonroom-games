"use client";

import { useEffect, useState } from "react";
import { Sparkles, Target, Volume2, VolumeX } from "lucide-react";
import type { RoomSnapshot } from "@/engine/types";
import { speakText } from "@/lib/speech";
import { Avatar } from "@/ui-kit/Avatar";
import { Scoreboard } from "../components/Scoreboard";
import { TurnTimer } from "../components/TurnTimer";
import { WordLadder } from "../components/WordLadder";
import { WordTiles } from "../components/WordTiles";
import { turnInfo, type WordShiftRoomSnapshot } from "./shared";

/** WordShift on the big screen: the word, whose go it is, the ladder and the scores. */
export function WordShiftTv({ snapshot: raw, banner }: { snapshot: RoomSnapshot; banner: string | null }) {
  const snapshot = raw as WordShiftRoomSnapshot;
  const game = snapshot.game;
  const [readAloud, setReadAloud] = useState(true);

  const word = game?.ladder[game.ladder.length - 1]?.word;
  const onTurnName = game && game.config.mode !== "fastest" ? game.players[game.turnIndex]?.name : null;
  useEffect(() => {
    if (!readAloud || !word) return;
    speakText(onTurnName ? `${word}. ${onTurnName}'s go.` : `New word: ${word}.`);
  }, [readAloud, word, onTurnName]);

  if (!game) return null;
  const { isArena, currentStep, onTurn, rules } = turnInfo(game);
  const helpers = onTurn
    ? snapshot.players.filter((p) => p.deviceId === snapshot.players.find((q) => q.id === onTurn.id)?.deviceId && p.role === "helper")
    : [];

  return (
    <div className="grid grid-cols-12 items-start gap-10">
      <div className="col-span-8 flex flex-col gap-8">
        <div className="sb-card flex flex-col gap-8 p-10 text-center">
          <div className="flex items-center justify-between gap-6">
            {isArena ? (
              <span className="rounded-full bg-a-ws px-6 py-2 font-display text-[34px] font-bold text-on-accent">
                Word {game.arenaWordIndex} of {game.config.end.value ?? 15}
              </span>
            ) : (
              onTurn && (
                <div className="flex items-center gap-5 text-left">
                  <Avatar avatar={onTurn.avatar} colorKey={onTurn.id} size={88} />
                  <div>
                    <div className="font-display text-[54px] font-extrabold leading-none">{onTurn.name}&apos;s go</div>
                    <div className="mt-2 text-[26px] font-bold text-muted">
                      Round {game.round}
                      {helpers.length > 0 && ` · + ${helpers.map((h) => h.name).join(" & ")} helps`}
                    </div>
                  </div>
                </div>
              )
            )}
            {rules && (
              <div className="w-80">
                <TurnTimer
                  endsAt={isArena && game.arenaGraceEndsAt ? game.arenaGraceEndsAt : game.turnEndsAt}
                  totalSeconds={isArena && game.arenaGraceEndsAt ? 2 : rules.turnSeconds}
                  paused={snapshot.paused}
                  isBombMode={game.config.mode === "bomb"}
                  dark
                />
              </div>
            )}
          </div>

          <WordTiles word={currentStep.word} changedIndices={currentStep.changedAt} hintIndex={game.activeHintPosition} size="tv" dark />

          {game.config.mode === "target" && game.config.targetWord && (
            <p className="mx-auto inline-flex items-center gap-3 rounded-full bg-badge-green px-7 py-3 text-[30px] font-bold text-badge-green-ink">
              <Target className="h-8 w-8" /> Goal: <span className="font-display tracking-widest">{game.config.targetWord}</span>
            </p>
          )}
          {game.activeModifier && (
            <p className="mx-auto inline-flex items-center gap-3 rounded-full bg-badge-gold px-7 py-3 text-[26px] font-bold text-badge-gold-ink">
              <Sparkles className="h-7 w-7" /> {game.activeModifier.name}: {game.activeModifier.description}
            </p>
          )}
          {banner && (
            <p className="animate-pop rounded-3xl bg-a-ws px-6 py-4 font-display text-[40px] font-bold text-on-accent">{banner}</p>
          )}
          {snapshot.paused && <p className="font-display text-[44px] font-bold text-a-spot">Paused</p>}
        </div>

        <div className="sb-card p-7">
          <h2 className="mb-4 font-display text-[28px] font-bold text-muted">Word ladder</h2>
          <WordLadder ladder={game.ladder} dark maxVisible={5} />
        </div>
      </div>

      <div className="col-span-4 flex flex-col gap-5">
        <div className="sb-card p-7">
          <h2 className="mb-4 font-display text-[32px] font-bold text-a-spot">{isArena ? "Top 10" : "Scores"}</h2>
          <Scoreboard players={game.players} activePlayerId={onTurn?.id} isArena={isArena} dark />
        </div>
        <button
          type="button"
          onClick={() => setReadAloud((v) => !v)}
          className="inline-flex items-center gap-2 self-end rounded-full border-2 border-line bg-card px-5 py-2.5 text-lg font-bold text-muted"
        >
          {readAloud ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          Read aloud {readAloud ? "on" : "off"}
        </button>
      </div>
    </div>
  );
}
