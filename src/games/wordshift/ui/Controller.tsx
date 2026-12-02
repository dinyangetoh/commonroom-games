"use client";

import { useMemo } from "react";
import { Bell, Check, Pause, Play, ShieldAlert, Sparkles, Target, X } from "lucide-react";
import { Avatar } from "@/ui-kit/Avatar";
import { ReactionBar } from "@/ui-kit/session/ReactionBar";
import type { RoomClient } from "@/ui-kit/session/room-client";
import { effectiveRules } from "../core";
import { Scoreboard } from "../components/Scoreboard";
import { TurnTimer } from "../components/TurnTimer";
import { WordInput } from "../components/WordInput";
import { WordLadder } from "../components/WordLadder";
import { WordTiles } from "../components/WordTiles";
import { turnInfo, type WordShiftRoomSnapshot } from "./shared";

/** WordShift on a phone (or the one shared device): the word, the input on your turn, scores. */
export function WordShiftController({ client }: { client: RoomClient }) {
  const snapshot = client.snapshot as WordShiftRoomSnapshot;
  const game = snapshot.game;
  const { controls, myPlayerIds, isHost, local } = client;

  const mine = useMemo(
    () => snapshot.players.filter((p) => myPlayerIds.includes(p.id)),
    [snapshot.players, myPlayerIds]
  );
  const myPlaying = mine.filter((p) => p.role === "player");

  if (!game) return null;
  const { isArena, currentStep, onTurn, rules } = turnInfo(game);

  // Everyone on this phone is helping this game
  if (!local && myPlaying.length === 0) {
    const helping = mine[0];
    const partner = snapshot.players.find(
      (p) => p.deviceId === helping?.deviceId && p.role === "player"
    );
    return (
      <section className="mx-auto flex max-w-md flex-col items-center gap-5 py-8 text-center">
        <div className="flex items-center">
          {mine.map((p) => (
            <Avatar key={p.id} avatar={p.avatar} colorKey={p.id} size={72} />
          ))}
        </div>
        <h2 className="font-display text-3xl font-extrabold">
          {partner ? `${mine.map((p) => p.name).join(" & ")} ${mine.length > 1 ? "are" : "is"} helping` : "You're helping"}
        </h2>
        <p className="max-w-xs text-muted">
          WordShift is for ages 6 and up. Point and shout out letters to help, and cheer on whoever&apos;s playing.
        </p>
        <span className="rounded-full border-2 border-line bg-chip px-3 py-1 text-sm font-bold">
          Helpers don&apos;t score this game
        </span>
        <WordTiles word={currentStep.word} changedIndices={currentStep.changedAt} size="lg" />
        <ReactionBar onReact={controls.react} />
      </section>
    );
  }

  const myTurnSeat = onTurn ? myPlaying.find((p) => p.id === onTurn.id) ?? null : null;
  const arenaMe = isArena ? game.players.find((p) => myPlayerIds.includes(p.id)) ?? null : null;
  const arenaDone = Boolean(isArena && arenaMe && game.arenaSubmissions.some((s) => s.playerId === arenaMe.id));
  const canInput = !snapshot.paused && (isArena ? Boolean(arenaMe) && !arenaDone : Boolean(myTurnSeat));
  const actingId = myTurnSeat?.id ?? arenaMe?.id;

  const rulesFor = isArena && arenaMe
    ? effectiveRules(game.config, arenaMe, game.activeModifier, game.round, game.ladder.filter((s) => s.playerId).length)
    : rules;
  const actingPlayer = game.players.find((p) => p.id === actingId) ?? null;

  const nextUp =
    !isArena && onTurn && game.players.length > 1
      ? game.players[(game.turnIndex + game.turnDirection + game.players.length) % game.players.length]
      : null;
  const myTurnNext = !local && !myTurnSeat && nextUp && myPlayerIds.includes(nextUp.id);
  const challenge = game.pendingChallenge;
  const rejected = game.lastRejected;

  return (
    <section className="grid gap-3.5 lg:grid-cols-12 lg:gap-6">
      <div className="flex flex-col gap-3.5 lg:col-span-7">
        {/* Whose turn, and the clock */}
        <div className="sb-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            {isArena ? (
              <span className="font-display text-lg font-bold text-a-ws">
                Word {game.arenaWordIndex} of {game.config.end.value ?? 15}
              </span>
            ) : (
              onTurn && (
                <>
                  <Avatar avatar={onTurn.avatar} colorKey={onTurn.id} size={44} />
                  <div>
                    <div className="font-display text-xl font-bold">
                      {myTurnSeat && !local ? (mine.length > 1 ? `${onTurn.name}'s go` : "Your go!") : `${onTurn.name}'s go`}
                    </div>
                    <div className="text-xs font-bold text-muted">Round {game.round}</div>
                  </div>
                </>
              )
            )}
          </div>
          <div className="flex items-center gap-2">
            {rulesFor && (
              <TurnTimer
                endsAt={isArena && game.arenaGraceEndsAt ? game.arenaGraceEndsAt : game.turnEndsAt}
                totalSeconds={isArena && game.arenaGraceEndsAt ? 2 : rulesFor.turnSeconds}
                paused={snapshot.paused}
                isBombMode={game.config.mode === "bomb"}
              />
            )}
            {isHost && (
              <button
                type="button"
                onClick={snapshot.paused ? controls.resume : controls.pause}
                className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-line bg-card"
                aria-label={snapshot.paused ? "Resume" : "Pause"}
              >
                {snapshot.paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
              </button>
            )}
          </div>
        </div>

        {snapshot.paused && (
          <p className="rounded-2xl border-2 border-line bg-badge-gold px-4 py-3 text-center font-bold text-badge-gold-ink">
            Paused. {isHost ? "Tap play to carry on." : "Waiting for the host."}
          </p>
        )}

        {game.config.mode === "target" && game.config.targetWord && (
          <p className="flex items-center justify-between rounded-2xl border-2 border-line bg-badge-green px-4 py-2.5 font-bold text-badge-green-ink">
            <span className="inline-flex items-center gap-1.5">
              <Target className="h-4 w-4" /> Target: <span className="font-display text-lg">{game.config.targetWord}</span>
            </span>
            <span>Steps: {game.ladder.filter((s) => s.playerId).length}</span>
          </p>
        )}

        {game.activeModifier && (
          <p className="flex items-center gap-2 rounded-2xl border-2 border-line bg-badge-gold px-4 py-2.5 text-sm font-bold text-badge-gold-ink">
            <Sparkles className="h-4 w-4 shrink-0" /> {game.activeModifier.name}: {game.activeModifier.description}
          </p>
        )}

        {client.banner && (
          <p className="animate-pop rounded-2xl bg-inverse px-4 py-2.5 text-center font-bold text-on-inverse">
            {client.banner}
          </p>
        )}

        {challenge && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-line bg-badge-gold p-4 text-badge-gold-ink">
            <span className="flex items-center gap-2 font-bold">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              {challenge.playerName} says <strong className="font-display text-lg">{challenge.word}</strong> is a real word!
            </span>
            {isHost ? (
              <span className="flex gap-2">
                <button
                  type="button"
                  onClick={() => controls.host({ type: "resolveChallenge", approve: true })}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-line bg-a-ooo px-4 font-bold text-on-accent"
                >
                  <Check className="h-4 w-4" /> Allow it
                </button>
                <button
                  type="button"
                  onClick={() => controls.host({ type: "resolveChallenge", approve: false })}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-line bg-card px-4 font-bold text-ink"
                >
                  <X className="h-4 w-4" /> Not this time
                </button>
              </span>
            ) : (
              <span className="text-sm font-bold">Waiting for the host…</span>
            )}
          </div>
        )}

        {myTurnNext && (
          <p className="flex items-center justify-center gap-2 rounded-2xl border-2 border-line bg-a-ws/12 px-4 py-2.5 font-bold text-a-ws">
            <Bell className="h-4 w-4" /> Get ready, you&apos;re next!
          </p>
        )}

        <div className="sb-card p-4 sm:p-5">
          {canInput && rulesFor && actingPlayer ? (
            <div className="flex flex-col gap-3">
              <WordInput
                currentWord={currentStep.word}
                lettersPerTurn={rulesFor.lettersPerTurn}
                positionRule={rulesFor.position}
                lastChangedAt={currentStep.changedAt}
                hintIndex={game.activeHintPosition}
                hintsLeft={rulesFor.hintsUnlimited ? null : actingPlayer.hintsLeft}
                allowedInputs={game.config.allowedInputs}
                defaultInput={isArena || game.config.mode === "bomb" ? "grid" : game.config.preset === "easy" ? "draw" : "grid"}
                isCasualEasy={game.config.preset === "easy"}
                errorMessage={client.error}
                shakeKey={client.shakeKey}
                showHint={!isArena}
                showPass={!isArena}
                onSubmit={(word, meta) => {
                  client.clearError();
                  controls.action({ type: "submit", word, lucky: meta?.lucky }, actingId);
                }}
                onHint={() => controls.action({ type: "hint" }, actingId)}
                onPass={game.config.mode === "bomb" ? undefined : () => controls.action({ type: "pass" }, actingId)}
              />
              {rejected?.reason === "notAWord" && myPlayerIds.includes(rejected.playerId) && !challenge && (
                <button
                  type="button"
                  onClick={() => controls.action({ type: "challenge" }, rejected.playerId)}
                  className="mx-auto inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-line bg-badge-gold px-4 text-sm font-bold text-badge-gold-ink"
                >
                  <ShieldAlert className="h-4 w-4" /> Ask the host to allow &ldquo;{rejected.word}&rdquo;
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 py-4 text-center">
              <WordTiles word={currentStep.word} changedIndices={currentStep.changedAt} size="lg" />
              <p className="font-bold text-muted">
                {arenaDone ? "Locked in! Waiting for the others…" : `Watching ${onTurn?.name ?? "the others"}…`}
              </p>
              {!local && <ReactionBar onReact={controls.react} />}
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1 lg:sticky lg:top-6 lg:self-start">
        <div className="sb-card p-4">
          <h3 className="mb-2 font-display text-sm font-bold uppercase tracking-wider text-muted">Scores</h3>
          <Scoreboard
            players={game.players}
            activePlayerId={onTurn?.id}
            myPlayerId={local ? null : myPlayerIds[0]}
            isArena={isArena}
            compact
          />
        </div>
        <div className="sb-card max-h-[320px] overflow-y-auto p-4 lg:max-h-[420px]">
          <h3 className="mb-2 font-display text-sm font-bold uppercase tracking-wider text-muted">
            Word ladder ({game.ladder.length})
          </h3>
          <WordLadder ladder={game.ladder} />
        </div>
      </div>
    </section>
  );
}
