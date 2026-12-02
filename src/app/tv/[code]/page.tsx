"use client";

import { use, useEffect, useState } from "react";
import { effectiveRules, type GameEvent } from "@/games/wordshift/core";
import { ResultHeadline } from "@/games/wordshift/components/ResultHeadline";
import { getSocket } from "@/lib/socket-client";
import { speakText } from "@/lib/speech";
import type { RoomSnapshot } from "@/engine/types";
import { describeWordShiftEvents, type WordShiftSnapshot } from "@/games/wordshift/protocol";
import { useOnlineRoomStore } from "@/stores/online-room";
import { QrCodeCard } from "@/ui-kit/QrCodeCard";
import { WordTiles } from "@/games/wordshift/components/WordTiles";
import { WordLadder } from "@/games/wordshift/components/WordLadder";
import { TurnTimer } from "@/games/wordshift/components/TurnTimer";
import { AwardsShowcase, Scoreboard } from "@/games/wordshift/components/Scoreboard";
import { Sparkles, Target, Volume2, VolumeX } from "lucide-react";

export default function TvBigScreenPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: rawCode } = use(params);
  const code = rawCode.toUpperCase();

  const {
    snapshot: rawSnapshot,
    eventBanner,
    reactions,
    setSnapshot,
    setBanner,
    pushReaction,
    clearBanner,
    reset,
  } = useOnlineRoomStore();
  const snapshot = rawSnapshot as WordShiftSnapshot | null;

  const [readAloud, setReadAloud] = useState(false);
  const [countdownNum, setCountdownNum] = useState(3);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const socket = getSocket();

    const joinAsTv = () => {
      socket.emit(
        "room:join",
        { code, asTv: true },
        (res: { ok: boolean; snapshot?: RoomSnapshot; error?: string }) => {
          if (res?.ok && res.snapshot) {
            setSnapshot(res.snapshot);
            setError(null);
          } else {
            setError(res?.error ?? `Room ${code} not found.`);
          }
        }
      );
    };

    const onRoomState = (next: RoomSnapshot) => {
      if (next.code === code) setSnapshot(next);
    };
    const onGameEvent = (events: GameEvent[]) => {
      const banner = describeWordShiftEvents(events);
      if (banner) setBanner(banner);
      setTimeout(() => clearBanner(), 4500);
    };
    const onReaction = (payload: { playerName: string; emoji: string; at: number }) => {
      pushReaction(payload);
    };

    socket.on("connect", joinAsTv);
    socket.on("room:state", onRoomState);
    socket.on("game:event", onGameEvent);
    socket.on("room:reaction", onReaction);

    if (socket.connected) joinAsTv();

    return () => {
      socket.off("connect", joinAsTv);
      socket.off("room:state", onRoomState);
      socket.off("game:event", onGameEvent);
      socket.off("room:reaction", onReaction);
      reset();
    };
  }, [code, setSnapshot, setBanner, pushReaction, clearBanner, reset]);

  // Read aloud on word/turn changes when enabled
  const currentWord = snapshot?.game?.ladder[snapshot.game.ladder.length - 1]?.word;
  const activePlayerName =
    snapshot?.game && snapshot.game.config.mode !== "fastest"
      ? snapshot.game.players[snapshot.game.turnIndex]?.name
      : null;

  useEffect(() => {
    if (!readAloud || !currentWord) return;
    const msg = activePlayerName
      ? `${currentWord}. ${activePlayerName}'s turn.`
      : `New word: ${currentWord}.`;
    speakText(msg, true);
  }, [readAloud, currentWord, activePlayerName]);

  useEffect(() => {
    if (snapshot?.phase !== "COUNTDOWN" || !snapshot.countdownEndsAt) return;
    const endsAt = snapshot.countdownEndsAt;
    const id = setInterval(() => {
      setCountdownNum(Math.max(1, Math.ceil((endsAt - Date.now()) / 1000)));
    }, 100);
    return () => clearInterval(id);
  }, [snapshot?.phase, snapshot?.countdownEndsAt]);

  const game = snapshot?.game ?? null;
  const currentStep = game ? game.ladder[game.ladder.length - 1] : null;
  const activeTurnPlayer = game ? game.players[game.turnIndex] : null;
  const isArena = game?.config.mode === "fastest";
  const activeRules =
    game && activeTurnPlayer
      ? effectiveRules(
          game.config,
          activeTurnPlayer,
          game.activeModifier,
          game.round,
          game.ladder.filter((s) => s.playerId).length
        )
      : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F172A] via-[#171A3A] to-[#0F172A] text-white flex flex-col">
      {/* TV Top Bar */}
      <header className="flex items-center justify-between px-6 sm:px-10 py-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="flex gap-1">
            <span className="font-display h-9 w-9 rounded-xl bg-[#FAF7F0] text-[#1C1936] font-bold flex items-center justify-center text-lg">
              W
            </span>
            <span className="font-display h-9 w-9 rounded-xl bg-[#EE5A3B] text-white font-bold flex items-center justify-center text-lg">
              S
            </span>
          </div>
          <span className="font-display text-2xl font-bold tracking-tight">WordShift</span>
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-extrabold tracking-widest uppercase">
            TV · {code}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setReadAloud((v) => !v)}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${
            readAloud
              ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
              : "border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
          }`}
        >
          {readAloud ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          Read-Aloud {readAloud ? "ON" : "OFF"}
        </button>
      </header>

      {/* Floating Reactions */}
      {reactions.length > 0 && (
        <div className="pointer-events-none fixed bottom-10 right-10 z-50 flex flex-col items-end gap-2">
          {reactions.slice(-5).map((r) => (
            <div
              key={r.id}
              className="animate-float-up rounded-full bg-white/15 backdrop-blur-md border border-white/20 px-4 py-2 text-lg font-bold flex items-center gap-2"
            >
              <span className="text-3xl">{r.emoji}</span>
              <span className="text-sm">{r.playerName}</span>
            </div>
          ))}
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 sm:px-10 py-8 flex flex-col justify-center">
        {error && (
          <div className="text-center space-y-2">
            <h1 className="font-display text-3xl font-bold text-rose-300">{error}</h1>
            <p className="text-slate-400">Create a room on your phone first, then open TV view.</p>
          </div>
        )}

        {!snapshot && !error && (
          <div className="text-center text-slate-300 font-display text-2xl">
            Connecting TV to room {code}…
          </div>
        )}

        {/* TV LOBBY */}
        {snapshot && snapshot.phase === "LOBBY" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5">
              <QrCodeCard code={snapshot.code} dark showTvButton={false} />
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div>
                <div className="text-sm font-extrabold uppercase tracking-widest text-[#F5A623]">
                  Waiting for players to join
                </div>
                <h1 className="font-display text-4xl sm:text-5xl font-bold mt-1">
                  Scan QR or enter <span className="text-[#EE5A3B]">{snapshot.code}</span>
                </h1>
                <p className="text-slate-300 mt-2">
                  Mode: <strong className="capitalize">{snapshot.config.mode}</strong> ·{" "}
                  {snapshot.config.wordLength}-letter words ·{" "}
                  <span className="capitalize">{snapshot.config.preset}</span> preset
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {snapshot.players.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 flex items-center gap-3 animate-pop"
                  >
                    <span className="text-3xl">{p.avatar}</span>
                    <div className="min-w-0">
                      <div className="font-display font-bold text-lg truncate">{p.name}</div>
                      <div className="text-xs text-slate-300 capitalize">{p.ageGroup}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TV COUNTDOWN */}
        {snapshot && snapshot.phase === "COUNTDOWN" && (
          <div className="text-center space-y-4 animate-pop">
            <div className="text-lg font-extrabold uppercase tracking-widest text-[#F5A623]">
              Phones ready!
            </div>
            <div className="font-display text-[10rem] leading-none font-bold text-white">
              {countdownNum}
            </div>
          </div>
        )}

        {/* TV PLAYING */}
        {snapshot && snapshot.phase === "PLAYING" && game && currentStep && activeRules && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Center-Left Big Tiles & Turn */}
            <div className="lg:col-span-8 space-y-6">
              <div className="rounded-[2rem] border border-white/15 bg-white/5 backdrop-blur-md p-8 text-center space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {isArena ? (
                      <span className="rounded-full bg-[#EE5A3B] px-4 py-1.5 font-display text-lg font-bold">
                        ARENA · Word {game.arenaWordIndex}/{game.config.end.value ?? 15}
                      </span>
                    ) : (
                      <>
                        <span className="text-4xl">{activeTurnPlayer?.avatar}</span>
                        <div className="text-left">
                          <div className="text-xs uppercase tracking-widest text-slate-400 font-bold">
                            Now Playing · Round {game.round}
                          </div>
                          <div className="font-display text-3xl font-bold">
                            {activeTurnPlayer?.name}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  <TurnTimer
                    endsAt={
                      isArena && game.arenaGraceEndsAt
                        ? game.arenaGraceEndsAt
                        : game.turnEndsAt
                    }
                    totalSeconds={
                      isArena && game.arenaGraceEndsAt ? 2 : activeRules.turnSeconds
                    }
                    paused={snapshot.paused}
                    isBombMode={game.config.mode === "bomb"}
                    dark
                  />
                </div>

                {/* Giant TV Word Tiles */}
                <div className="py-4">
                  <WordTiles
                    word={currentStep.word}
                    changedIndices={currentStep.changedAt}
                    hintIndex={game.activeHintPosition}
                    size="tv"
                    dark
                  />
                </div>

                {game.config.mode === "target" && game.config.targetWord && (
                  <div className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 px-5 py-2.5 text-lg font-bold text-emerald-200">
                    <Target className="h-5 w-5" />
                    Goal: <span className="font-display text-2xl tracking-widest">{game.config.targetWord}</span>
                  </div>
                )}

                {game.activeModifier && (
                  <div className="inline-flex items-center gap-2 rounded-2xl bg-amber-500/20 border border-amber-400/40 px-5 py-2 text-sm font-bold text-amber-200">
                    <Sparkles className="h-4 w-4" />
                    {game.activeModifier.name}: {game.activeModifier.description}
                  </div>
                )}

                {eventBanner && (
                  <div className="rounded-2xl bg-[#EE5A3B] px-5 py-3 font-display text-xl font-bold text-white animate-pop">
                    {eventBanner}
                  </div>
                )}
              </div>

              {/* Recent Ladder Strip */}
              <div className="rounded-3xl border border-white/10 bg-white/5 p-5 space-y-3">
                <h2 className="font-display text-sm font-bold uppercase tracking-widest text-slate-400">
                  Word Ladder ({game.ladder.length} words)
                </h2>
                <WordLadder ladder={game.ladder} dark maxVisible={6} />
              </div>
            </div>

            {/* Right Scoreboard */}
            <div className="lg:col-span-4 rounded-3xl border border-white/10 bg-white/5 p-5 space-y-4">
              <h2 className="font-display text-lg font-bold text-amber-300">
                {isArena ? "Top 10 Leaderboard" : "Scoreboard"}
              </h2>
              <Scoreboard
                players={game.players}
                activePlayerId={isArena ? null : activeTurnPlayer?.id}
                isArena={isArena}
                dark
              />
            </div>
          </div>
        )}

        {/* TV GAME OVER */}
        {snapshot && snapshot.phase === "GAME_OVER" && game && (
          <div className="space-y-8 animate-pop">
            <div className="text-center space-y-2">
              <div className="text-sm font-extrabold uppercase tracking-widest text-[#F5A623]">
                Game Over
              </div>
              <ResultHeadline
                players={game.players}
                finishReason={game.finishReason}
                coop={game.config.coop}
                variant="tv"
              />
              {game.coopStars && (
                <div className="text-5xl pt-2">{"⭐".repeat(game.coopStars)}</div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-6 rounded-3xl border border-white/15 bg-white/5 p-6 space-y-4">
                <h2 className="font-display text-2xl font-bold text-amber-300">
                  Final Standings
                </h2>
                <Scoreboard players={game.players} isArena={isArena} dark />
              </div>
              <div className="lg:col-span-6 space-y-4">
                <AwardsShowcase awards={snapshot.awards} dark />
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
