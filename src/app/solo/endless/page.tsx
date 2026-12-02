"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  applyMove,
  createConfigFromPreset,
  createGame,
  createPlayer,
  Dictionary,
  effectiveRules,
  type GameState,
  type WordLength,
} from "@/games/wordshift/core";
import {
  getTodayKey,
  loadClientDictionary,
  loadClientMeanings,
} from "@/games/wordshift/dictionary-client";
import {
  loadSoloProgress,
  recordDailyActivity,
  recordFoundWords,
  saveSoloProgress,
} from "@/lib/storage";
import { Navbar } from "@/ui-kit/Navbar";
import { WordLadder } from "@/games/wordshift/components/WordLadder";
import { TurnTimer } from "@/games/wordshift/components/TurnTimer";
import { WordInput } from "@/games/wordshift/components/WordInput";
import { ArrowLeft, BookOpen, Eye, EyeOff, Flame, RefreshCw, Trophy } from "lucide-react";

export default function EndlessSoloPage() {
  const [wordLength, setWordLength] = useState<WordLength>(4);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [dict, setDict] = useState<Dictionary | null>(null);
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [showMeanings, setShowMeanings] = useState(true);
  const [bestWords, setBestWords] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [missedSuggestions, setMissedSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const startNewRun = useCallback(async (len: WordLength) => {
    setLoading(true);
    setErrorMsg(null);
    setMissedSuggestions([]);
    const [loadedDict, loadedMeanings] = await Promise.all([
      loadClientDictionary("everyday", len),
      loadClientMeanings(),
    ]);
    setMeanings(loadedMeanings);
    setDict(loadedDict);

    const config = createConfigFromPreset("normal", {
      mode: "classic",
      playStyle: "solo",
      wordLength: len,
      turnSeconds: 30,
      hints: 3,
      end: { kind: "words", value: 9999 },
      shrinkTimerEvery: 5,
    });
    const player = createPlayer({
      id: "solo",
      name: "You",
      avatar: "🦊",
      ageGroup: "adult",
    });
    const seed = Math.floor(Math.random() * 1_000_000) || 42;
    setGameState(createGame(config, [player], loadedDict, seed, Date.now()));
    setLoading(false);
  }, []);

  useEffect(() => {
    setBestWords(loadSoloProgress().bestEndlessWords);
    startNewRun(wordLength);
  }, [wordLength, startNewRun]);

  const finishRun = useCallback(
    (finalState: GameState, activeDict: Dictionary) => {
      const lastStep = finalState.ladder[finalState.ladder.length - 1];
      const rules = effectiveRules(
        finalState.config,
        finalState.players[0],
        null,
        finalState.round,
        finalState.ladder.length - 1
      );
      const couldHaveUsed = activeDict
        .validNextWords(lastStep.word, finalState.usedWords, rules, lastStep.changedAt)
        .slice(0, 10);
      setMissedSuggestions(couldHaveUsed);

      const wordsBuilt = finalState.ladder.filter((s) => s.playerId !== null).length;
      const score = finalState.players[0]?.score ?? 0;

      let prog = recordFoundWords(finalState.ladder.map((s) => s.word));
      prog = recordDailyActivity(getTodayKey(), prog);
      prog.bestEndlessWords = Math.max(prog.bestEndlessWords, wordsBuilt);
      prog.bestEndlessScore = Math.max(prog.bestEndlessScore, score);
      saveSoloProgress(prog);
      setBestWords(prog.bestEndlessWords);
    },
    []
  );

  const handleMove = (move: Parameters<typeof applyMove>[1]) => {
    if (!gameState || !dict) return;
    const res = applyMove(gameState, move, dict);
    if (!res.ok) {
      setErrorMsg(res.message);
      setShakeKey((k) => k + 1);
      return;
    }
    setErrorMsg(null);
    setGameState(res.state);
    if (res.state.status === "finished") {
      finishRun(res.state, dict);
    } else if (move.type === "submit") {
      recordFoundWords([move.word.toUpperCase()]);
    }
  };

  const giveUp = () => {
    if (!gameState || !dict || gameState.status === "finished") return;
    const ended: GameState = {
      ...gameState,
      status: "finished",
      turnEndsAt: null,
      finishReason: "Run ended",
    };
    setGameState(ended);
    finishRun(ended, dict);
  };

  const player = gameState?.players[0];
  const currentStep = gameState?.ladder[gameState.ladder.length - 1];
  const wordsBuilt = gameState
    ? gameState.ladder.filter((s) => s.playerId !== null).length
    : 0;
  const rules =
    gameState && player
      ? effectiveRules(gameState.config, player, null, gameState.round, wordsBuilt)
      : null;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/solo"
              className="rounded-xl border border-[#DED5C5] bg-white p-2 text-[#5C5876] hover:text-[#1C1936]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1936]">
                Endless Chain
              </h1>
              <p className="text-xs text-[#5C5876]">
                Timer shrinks every 5 words · Chain multiplier ×1.5 at 5, ×2 at 10
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-xl border border-[#DED5C5] bg-white p-0.5 text-xs font-bold">
              {([3, 4, 5] as WordLength[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setWordLength(l)}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    wordLength === l ? "bg-[#1C1936] text-white" : "text-[#5C5876]"
                  }`}
                >
                  {l}L
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowMeanings((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#DED5C5] bg-white px-3 py-1.5 text-xs font-bold text-[#5C5876]"
            >
              {showMeanings ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              Meanings
            </button>
          </div>
        </div>

        {loading || !gameState || !player || !currentStep || !rules ? (
          <div className="py-16 text-center text-sm font-semibold text-[#5C5876]">
            Loading word graph…
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-4">
              {/* Stats Strip */}
              <div className="rounded-3xl border border-[#E8E0D2] bg-white p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div>
                    <div className="text-[11px] font-bold uppercase text-[#8A849E]">Chain</div>
                    <div className="font-display text-2xl font-bold text-[#1C1936]">
                      {wordsBuilt}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase text-[#8A849E]">Score</div>
                    <div className="font-display text-2xl font-bold text-[#0F766E]">
                      {player.score}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase text-[#8A849E]">Streak</div>
                    <div className="font-display text-2xl font-bold text-[#EE5A3B] flex items-center gap-1">
                      <Flame className="h-5 w-5" />
                      {player.streak}
                    </div>
                  </div>
                  <div className="hidden sm:block">
                    <div className="text-[11px] font-bold uppercase text-[#8A849E]">Best</div>
                    <div className="font-display text-2xl font-bold text-[#B45309] flex items-center gap-1">
                      <Trophy className="h-4 w-4" />
                      {bestWords}
                    </div>
                  </div>
                </div>

                {gameState.status === "playing" && (
                  <TurnTimer
                    endsAt={gameState.turnEndsAt}
                    totalSeconds={rules.turnSeconds}
                    onExpire={() => handleMove({ type: "timeout", at: Date.now() })}
                  />
                )}
              </div>

              {gameState.status === "playing" ? (
                <div className="rounded-3xl border border-[#E8E0D2] bg-white p-5 sm:p-6 space-y-4">
                  <WordInput
                    currentWord={currentStep.word}
                    lettersPerTurn={1}
                    positionRule={rules.position}
                    lastChangedAt={currentStep.changedAt}
                    hintIndex={gameState.activeHintPosition}
                    hintsLeft={player.hintsLeft}
                    errorMessage={errorMsg}
                    shakeKey={shakeKey}
                    showPass={false}
                    onSubmit={(word) =>
                      handleMove({
                        type: "submit",
                        playerId: "solo",
                        word,
                        at: Date.now(),
                      })
                    }
                    onHint={() =>
                      handleMove({ type: "hint", playerId: "solo", at: Date.now() })
                    }
                  />

                  <div className="text-center">
                    <button
                      type="button"
                      onClick={giveUp}
                      className="text-xs font-bold text-[#8A849E] hover:text-rose-600 underline"
                    >
                      Stuck? End run &amp; see possible words
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-3xl border border-[#E8E0D2] bg-white p-6 space-y-5 animate-pop">
                  <div className="text-center space-y-2">
                    <div className="text-xs font-extrabold uppercase tracking-widest text-[#EE5A3B]">
                      {gameState.finishReason}
                    </div>
                    <h2 className="font-display text-3xl font-bold text-[#1C1936]">
                      {wordsBuilt}-Word Chain · {player.score} pts
                    </h2>
                    <button
                      type="button"
                      onClick={() => startNewRun(wordLength)}
                      className="mt-2 inline-flex items-center gap-2 rounded-2xl bg-[#EE5A3B] px-6 py-3 font-display text-lg font-bold text-white tile-bevel-active"
                    >
                      <RefreshCw className="h-5 w-5" />
                      Play Again
                    </button>
                  </div>

                  {/* Words you could have used — key learning moment from spec! */}
                  {missedSuggestions.length > 0 && (
                    <div className="rounded-2xl border border-[#0F766E]/25 bg-[#CCFBF1]/30 p-4 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F766E]">
                        <BookOpen className="h-4 w-4" />
                        Words you could have played from {currentStep.word}:
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {missedSuggestions.map((w) => (
                          <div
                            key={w}
                            className="rounded-xl bg-white border border-[#0F766E]/20 px-3 py-1.5 text-sm font-display font-bold text-[#1C1936]"
                            title={meanings[w] ?? ""}
                          >
                            {w}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Word Ladder with meanings */}
            <div className="lg:col-span-5 rounded-3xl border border-[#E8E0D2] bg-white p-4 space-y-3 max-h-[540px] overflow-y-auto">
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#6D6885]">
                Your Ladder ({gameState.ladder.length})
              </h3>
              <WordLadder
                ladder={gameState.ladder}
                meanings={meanings}
                showMeanings={showMeanings}
                maxVisible={50}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
