"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  applyMove,
  createConfigFromPreset,
  createGame,
  createPlayer,
  Dictionary,
  effectiveRules,
  JOURNEY_WORLD_1,
  type GameState,
} from "@/games/wordshift/core";
import {
  getTodayKey,
  loadClientDictionary,
  loadClientMeanings,
} from "@/games/wordshift/dictionary-client";
import {
  recordDailyActivity,
  recordFoundWords,
  saveSoloProgress,
} from "@/lib/storage";
import { Navbar } from "@/ui-kit/Navbar";
import { WordLadder } from "@/games/wordshift/components/WordLadder";
import { TurnTimer } from "@/games/wordshift/components/TurnTimer";
import { WordInput } from "@/games/wordshift/components/WordInput";
import { ArrowLeft, ArrowRight, RefreshCw, Sparkles, Star, Target } from "lucide-react";

export default function JourneyLevelPage({
  params,
}: {
  params: Promise<{ world: string; level: string }>;
}) {
  const { world: worldStr, level: levelStr } = use(params);
  const worldNum = Number(worldStr);
  const levelNum = Number(levelStr);
  const levelDef = JOURNEY_WORLD_1.find(
    (l) => l.world === worldNum && l.level === levelNum
  );

  const [gameState, setGameState] = useState<GameState | null>(null);
  const [dict, setDict] = useState<Dictionary | null>(null);
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [earnedStars, setEarnedStars] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const startLevel = useCallback(async () => {
    if (!levelDef) return;
    setErrorMsg(null);
    setEarnedStars(0);

    const preset =
      levelDef.config.preset && levelDef.config.preset !== "custom"
        ? levelDef.config.preset
        : "normal";
    const config = createConfigFromPreset(preset, {
      ...levelDef.config,
      playStyle: "solo",
    });

    const [loadedDict, loadedMeanings] = await Promise.all([
      loadClientDictionary(config.dictionary, config.wordLength),
      loadClientMeanings(),
    ]);
    setDict(loadedDict);
    setMeanings(loadedMeanings);

    const player = createPlayer({
      id: "journey",
      name: "You",
      avatar: "🦊",
      ageGroup: "adult",
    });
    const seed = worldNum * 100 + levelNum;
    setGameState(createGame(config, [player], loadedDict, seed, Date.now()));
  }, [levelDef, worldNum, levelNum]);

  useEffect(() => {
    startLevel();
  }, [startLevel]);

  const computeStars = (state: GameState): number => {
    if (!levelDef) return 0;
    const wordsBuilt = state.ladder.filter((s) => s.playerId !== null).length;
    if (levelDef.starGoals.metric === "steps") {
      if (state.coopStars) return state.coopStars;
      if (wordsBuilt <= levelDef.starGoals.threeStar) return 3;
      if (wordsBuilt <= levelDef.starGoals.twoStar) return 2;
      return 1;
    }
    if (wordsBuilt >= levelDef.starGoals.threeStar) return 3;
    if (wordsBuilt >= levelDef.starGoals.twoStar) return 2;
    if (wordsBuilt >= levelDef.starGoals.oneStar) return 1;
    return 0;
  };

  const handleMove = (move: Parameters<typeof applyMove>[1]) => {
    if (!gameState || !dict || !levelDef) return;
    const res = applyMove(gameState, move, dict);
    if (!res.ok) {
      setErrorMsg(res.message);
      setShakeKey((k) => k + 1);
      return;
    }
    setErrorMsg(null);
    setGameState(res.state);

    if (res.state.status === "finished") {
      const stars = computeStars(res.state);
      setEarnedStars(stars);
      let prog = recordFoundWords(res.state.ladder.map((s) => s.word));
      prog = recordDailyActivity(getTodayKey(), prog);
      const key = `${levelDef.world}-${levelDef.level}`;
      prog.journeyStars[key] = Math.max(prog.journeyStars[key] ?? 0, stars);
      saveSoloProgress(prog);
    }
  };

  if (!levelDef) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="mx-auto max-w-xl py-16 px-4 text-center space-y-4">
          <h1 className="font-display text-3xl font-bold">Level not found</h1>
          <Link href="/solo/journey" className="text-a-ws font-bold underline">
            Return to Journey Map
          </Link>
        </main>
      </div>
    );
  }

  const currentStep = gameState?.ladder[gameState.ladder.length - 1];
  const player = gameState?.players[0];
  const wordsBuilt = gameState
    ? gameState.ladder.filter((s) => s.playerId !== null).length
    : 0;
  const rules =
    gameState && player
      ? effectiveRules(gameState.config, player, gameState.activeModifier, gameState.round, wordsBuilt)
      : null;
  const nextLevel = JOURNEY_WORLD_1.find(
    (l) => l.world === worldNum && l.level === levelNum + 1
  );

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-6 md:px-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/solo/journey"
              className="rounded-xl border border-track bg-card p-2 text-muted"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="text-xs font-extrabold uppercase tracking-widest text-a-ws">
                World {levelDef.world} · Level {levelDef.level}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
                {levelDef.title}
              </h1>
            </div>
          </div>

          <div className="rounded-2xl bg-badge-gold border border-a-spot/40 px-3.5 py-1.5 text-xs font-bold text-badge-gold-ink">
            3★ Goal: {levelDef.starGoals.label}
          </div>
        </div>

        {gameState && player && currentStep && rules && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-3xl border border-track bg-card p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                  <div>
                    <div className="text-[11px] font-bold uppercase text-faint">
                      {levelDef.starGoals.metric === "steps" ? "Steps" : "Words"}
                    </div>
                    <div className="font-display text-2xl font-bold text-ink">
                      {wordsBuilt}
                      {levelDef.config.end?.value ? ` / ${levelDef.config.end.value}` : ""}
                    </div>
                  </div>
                  {gameState.config.targetWord && (
                    <div className="inline-flex items-center gap-1.5 rounded-xl bg-a-ooo/15 px-3 py-1.5 text-sm font-bold text-a-ooo">
                      <Target className="h-4 w-4" />
                      {gameState.config.targetWord}
                    </div>
                  )}
                </div>

                {gameState.status === "playing" && (
                  <TurnTimer
                    endsAt={gameState.turnEndsAt}
                    totalSeconds={rules.turnSeconds}
                    onExpire={() => handleMove({ type: "timeout", at: Date.now() })}
                  />
                )}
              </div>

              {gameState.activeModifier && (
                <div className="rounded-2xl border border-a-spot/50 bg-badge-gold px-4 py-2.5 flex items-center gap-2 text-xs font-bold text-badge-gold-ink">
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>
                    {gameState.activeModifier.name}: {gameState.activeModifier.description}
                  </span>
                </div>
              )}

              {gameState.status === "playing" ? (
                <div className="rounded-3xl border border-track bg-card p-5 sm:p-6">
                  <WordInput
                    currentWord={currentStep.word}
                    lettersPerTurn={rules.lettersPerTurn}
                    positionRule={rules.position}
                    lastChangedAt={currentStep.changedAt}
                    hintIndex={gameState.activeHintPosition}
                    hintsLeft={rules.hintsUnlimited ? null : player.hintsLeft}
                    errorMessage={errorMsg}
                    shakeKey={shakeKey}
                    showPass={false}
                    onSubmit={(word) =>
                      handleMove({
                        type: "submit",
                        playerId: "journey",
                        word,
                        at: Date.now(),
                      })
                    }
                    onHint={() =>
                      handleMove({ type: "hint", playerId: "journey", at: Date.now() })
                    }
                  />
                </div>
              ) : (
                <div className="rounded-3xl border border-track bg-card p-6 text-center space-y-4 animate-pop">
                  <div className="flex justify-center gap-1.5">
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        className={`h-10 w-10 ${
                          earnedStars >= s
                            ? "fill-a-spot text-a-spot"
                            : "text-track"
                        }`}
                      />
                    ))}
                  </div>
                  <h2 className="font-display text-3xl font-bold text-ink">
                    {earnedStars >= 1 ? "Level Complete!" : "Nice Try!"}
                  </h2>
                  <p className="text-sm text-muted">
                    {gameState.finishReason} · {wordsBuilt} words · {player.score} pts
                  </p>
                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={startLevel}
                      className="inline-flex items-center gap-1.5 rounded-2xl border-2 border-track bg-page px-5 py-3 font-display text-base font-bold text-ink"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Replay
                    </button>
                    {earnedStars >= 1 && nextLevel && (
                      <Link
                        href={`/solo/journey/${nextLevel.world}/${nextLevel.level}`}
                        className="inline-flex items-center gap-1.5 rounded-2xl bg-a-ws px-6 py-3 font-display text-base font-bold text-on-accent tile-bevel-active"
                      >
                        Next: Level {nextLevel.level}
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 rounded-3xl border border-track bg-card p-4 space-y-3 max-h-[500px] overflow-y-auto">
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-muted">
                Level Ladder ({gameState.ladder.length})
              </h3>
              <WordLadder ladder={gameState.ladder} meanings={meanings} showMeanings />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
