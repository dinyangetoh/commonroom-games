"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  applyMove,
  createConfigFromPreset,
  createGame,
  createPlayer,
  Dictionary,
  type GameState,
  type TargetPair,
} from "@/games/wordshift/core";
import {
  getTodayKey,
  loadClientDictionary,
  loadClientMeanings,
  loadClientTargets,
  pickDailyTarget,
} from "@/games/wordshift/dictionary-client";
import {
  loadSoloProgress,
  recordDailyActivity,
  recordFoundWords,
  saveSoloProgress,
} from "@/lib/storage";
import { Navbar } from "@/ui-kit/Navbar";
import { WordLadder } from "@/games/wordshift/components/WordLadder";
import { WordInput } from "@/games/wordshift/components/WordInput";
import { ArrowLeft, Check, Copy, RefreshCw, Share2, Target } from "lucide-react";

export default function DailyLadderPage() {
  const todayKey = getTodayKey();
  const [puzzle, setPuzzle] = useState<TargetPair | null>(null);
  const [dict, setDict] = useState<Dictionary | null>(null);
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [showSolution, setShowSolution] = useState(false);

  const initPuzzle = async () => {
    const [targets, loadedMeanings] = await Promise.all([
      loadClientTargets(),
      loadClientMeanings(),
    ]);
    setMeanings(loadedMeanings);
    const todayPuzzle = pickDailyTarget(targets, todayKey);
    if (!todayPuzzle) return;
    setPuzzle(todayPuzzle);

    const loadedDict = await loadClientDictionary("everyday", todayPuzzle.length);
    setDict(loadedDict);

    const config = createConfigFromPreset("normal", {
      mode: "target",
      playStyle: "solo",
      coop: true,
      wordLength: todayPuzzle.length,
      turnSeconds: null,
      hints: 3,
      startWord: todayPuzzle.start,
      targetWord: todayPuzzle.target,
      targetPar: todayPuzzle.par,
      end: { kind: "target" },
    });
    const player = createPlayer({
      id: "daily",
      name: "You",
      avatar: "🦊",
      ageGroup: "adult",
    });
    setGameState(createGame(config, [player], loadedDict, 2026, Date.now()));
    setErrorMsg(null);
    setShowSolution(false);
  };

  useEffect(() => {
    initPuzzle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleMove = (move: Parameters<typeof applyMove>[1]) => {
    if (!gameState || !dict || !puzzle) return;
    const res = applyMove(gameState, move, dict);
    if (!res.ok) {
      setErrorMsg(res.message);
      setShakeKey((k) => k + 1);
      return;
    }
    setErrorMsg(null);
    setGameState(res.state);

    if (res.state.status === "finished") {
      const steps = res.state.ladder.filter((s) => s.playerId !== null).length;
      const stars = res.state.coopStars ?? 1;
      let prog = recordFoundWords(res.state.ladder.map((s) => s.word));
      prog = recordDailyActivity(todayKey, prog);
      prog.dailyCompleted[todayKey] = {
        steps,
        par: puzzle.par,
        stars,
        ladder: res.state.ladder.map((s) => s.word),
      };
      saveSoloProgress(prog);
    }
  };

  const buildShareText = () => {
    if (!puzzle || !gameState) return "";
    const steps = gameState.ladder.filter((s) => s.playerId !== null).length;
    const stars = "⭐".repeat(gameState.coopStars ?? 1);
    const gridLines = gameState.ladder.slice(1).map((step) =>
      step.word
        .split("")
        .map((_, idx) => (step.changedAt.includes(idx) ? "🟧" : "⬜"))
        .join("")
    );
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/solo/daily`
        : process.env.NEXT_PUBLIC_SITE_URL
          ? `${process.env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "")}/solo/daily`
          : "";
    return [
      `WordShift Daily · ${todayKey}`,
      `${puzzle.start} → ${puzzle.target} in ${steps} steps (Par ${puzzle.par}) ${stars}`,
      ...gridLines,
      ...(shareUrl ? ["", shareUrl] : []),
    ].join("\n");
  };

  const copyResult = async () => {
    try {
      await navigator.clipboard.writeText(buildShareText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  const currentStep = gameState?.ladder[gameState.ladder.length - 1];
  const stepsUsed = gameState
    ? gameState.ladder.filter((s) => s.playerId !== null).length
    : 0;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-6 md:px-8 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/solo"
              className="rounded-xl border border-track bg-card p-2 text-muted hover:text-ink"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
                Daily Ladder
              </h1>
              <p className="text-xs font-semibold text-muted">{todayKey}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={initPuzzle}
            className="inline-flex items-center gap-1.5 rounded-xl border border-track bg-card px-3 py-1.5 text-xs font-bold text-muted hover:text-ink"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Restart
          </button>
        </div>

        {!puzzle || !gameState || !currentStep ? (
          <div className="py-16 text-center text-sm text-muted">
            Loading today&apos;s puzzle…
          </div>
        ) : (
          <div className="space-y-5">
            {/* Goal Banner */}
            <div className="rounded-3xl border border-a-ooo/30 bg-card p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-a-ooo/15 text-a-ooo">
                  <Target className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-a-ooo">
                    Today&apos;s Goal
                  </div>
                  <div className="font-display text-2xl font-bold text-ink tracking-wider">
                    {puzzle.start} → <span className="text-a-ws">{puzzle.target}</span>
                  </div>
                </div>
              </div>

              <div className="flex gap-4 text-center">
                <div>
                  <div className="text-[11px] font-bold uppercase text-faint">Steps</div>
                  <div className="font-display text-2xl font-bold text-ink">{stepsUsed}</div>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase text-faint">Par (3★)</div>
                  <div className="font-display text-2xl font-bold text-a-ooo">{puzzle.par}</div>
                </div>
              </div>
            </div>

            {gameState.status === "playing" ? (
              <div className="rounded-3xl border border-track bg-card p-5 sm:p-6 space-y-4">
                <WordInput
                  currentWord={currentStep.word}
                  lettersPerTurn={1}
                  positionRule="any"
                  lastChangedAt={currentStep.changedAt}
                  hintIndex={gameState.activeHintPosition}
                  hintsLeft={gameState.players[0].hintsLeft}
                  errorMessage={errorMsg}
                  shakeKey={shakeKey}
                  showPass={false}
                  onSubmit={(word) =>
                    handleMove({
                      type: "submit",
                      playerId: "daily",
                      word,
                      at: Date.now(),
                    })
                  }
                  onHint={() =>
                    handleMove({ type: "hint", playerId: "daily", at: Date.now() })
                  }
                />

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setShowSolution((v) => !v)}
                    className="text-xs font-bold text-faint hover:text-ink underline"
                  >
                    {showSolution ? "Hide par path" : "Need a peek? Show a par solution"}
                  </button>
                  {showSolution && (
                    <div className="mt-2 rounded-xl bg-page border border-track px-3 py-2 font-display text-sm font-bold text-ink">
                      {puzzle.samplePath.join(" → ")}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-3xl border border-a-ooo/40 bg-card p-6 text-center space-y-4 animate-pop">
                <div className="text-4xl">{"⭐".repeat(gameState.coopStars ?? 1)}</div>
                <h2 className="font-display text-3xl font-bold text-ink">
                  Solved in {stepsUsed} steps!
                </h2>
                <p className="text-sm text-muted">
                  Par was {puzzle.par} steps · Sample path: {puzzle.samplePath.join(" → ")}
                </p>

                <pre className="mx-auto max-w-xs rounded-2xl bg-page border border-track p-3 text-xs font-mono text-left whitespace-pre-wrap">
                  {buildShareText()}
                </pre>

                <button
                  type="button"
                  onClick={copyResult}
                  className="inline-flex items-center gap-2 rounded-2xl bg-a-ws px-6 py-3 font-display text-lg font-bold text-on-accent tile-bevel-active"
                >
                  {copied ? <Check className="h-5 w-5" /> : <Share2 className="h-5 w-5" />}
                  {copied ? "Copied to clipboard!" : "Share Daily Result"}
                </button>
              </div>
            )}

            <div className="rounded-3xl border border-track bg-card p-5 space-y-3">
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-muted">
                Your Path ({gameState.ladder.length})
              </h3>
              <WordLadder ladder={gameState.ladder} meanings={meanings} showMeanings />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
