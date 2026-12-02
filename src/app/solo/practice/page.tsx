"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  applyMove,
  createConfigFromPreset,
  createGame,
  createPlayer,
  Dictionary,
  type DictLevel,
  type GameState,
  type PositionRule,
  type WordLength,
} from "@/games/wordshift/core";
import { loadClientDictionary, loadClientMeanings } from "@/games/wordshift/dictionary-client";
import { recordFoundWords } from "@/lib/storage";
import { Navbar } from "@/ui-kit/Navbar";
import { WordLadder } from "@/games/wordshift/components/WordLadder";
import { WordInput } from "@/games/wordshift/components/WordInput";
import { ArrowLeft, RefreshCw } from "lucide-react";

export default function PracticeSoloPage() {
  const [wordLength, setWordLength] = useState<WordLength>(4);
  const [position, setPosition] = useState<PositionRule>("any");
  const [lettersPerTurn, setLettersPerTurn] = useState<1 | 2>(1);
  const [dictLevel, setDictLevel] = useState<DictLevel>("everyday");

  const [gameState, setGameState] = useState<GameState | null>(null);
  const [dict, setDict] = useState<Dictionary | null>(null);
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const startPractice = useCallback(async () => {
    setErrorMsg(null);
    const [loadedDict, loadedMeanings] = await Promise.all([
      loadClientDictionary(dictLevel, wordLength),
      loadClientMeanings(),
    ]);
    setDict(loadedDict);
    setMeanings(loadedMeanings);

    const config = createConfigFromPreset("easy", {
      mode: "classic",
      playStyle: "solo",
      wordLength,
      position,
      lettersPerTurn,
      dictionary: dictLevel,
      turnSeconds: null,
      hints: null,
      end: { kind: "words", value: 9999 },
    });
    const player = createPlayer({
      id: "practice",
      name: "You",
      avatar: "🦉",
      ageGroup: "adult",
    });
    const seed = Math.floor(Math.random() * 1_000_000) || 7;
    setGameState(createGame(config, [player], loadedDict, seed, Date.now()));
  }, [dictLevel, wordLength, position, lettersPerTurn]);

  useEffect(() => {
    startPractice();
  }, [startPractice]);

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
    if (move.type === "submit") {
      recordFoundWords([move.word.toUpperCase()]);
    }
  };

  const currentStep = gameState?.ladder[gameState.ladder.length - 1];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/solo"
              className="rounded-xl border border-[#DED5C5] bg-white p-2 text-[#5C5876]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1936]">
                Practice Sandbox
              </h1>
              <p className="text-xs text-[#5C5876]">
                No timer · Unlimited hints · Try any combination of rules
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={startPractice}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1936] px-3.5 py-2 text-xs font-bold text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            New Start Word
          </button>
        </div>

        {/* Rule Controls */}
        <div className="rounded-3xl border border-[#E8E0D2] bg-white p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="font-bold text-[#6D6885] block mb-1">Length</label>
            <select
              value={wordLength}
              onChange={(e) => setWordLength(Number(e.target.value) as WordLength)}
              className="w-full rounded-xl border border-[#DED5C5] bg-[#FAF7F0] px-2.5 py-2 font-bold"
            >
              <option value={3}>3 letters</option>
              <option value={4}>4 letters</option>
              <option value={5}>5 letters</option>
              <option value={6}>6 letters</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-[#6D6885] block mb-1">Position</label>
            <select
              value={position}
              onChange={(e) => setPosition(e.target.value as PositionRule)}
              className="w-full rounded-xl border border-[#DED5C5] bg-[#FAF7F0] px-2.5 py-2 font-bold"
            >
              <option value="any">Any</option>
              <option value="first">First only</option>
              <option value="last">Last only</option>
              <option value="firstOrLast">First or last</option>
              <option value="notSameAsLast">Not same as last</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-[#6D6885] block mb-1">Letters</label>
            <select
              value={lettersPerTurn}
              onChange={(e) => setLettersPerTurn(Number(e.target.value) as 1 | 2)}
              className="w-full rounded-xl border border-[#DED5C5] bg-[#FAF7F0] px-2.5 py-2 font-bold"
            >
              <option value={1}>Exactly 1</option>
              <option value={2}>1 or 2 (Wild Shift)</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-[#6D6885] block mb-1">Dictionary</label>
            <select
              value={dictLevel}
              onChange={(e) => setDictLevel(e.target.value as DictLevel)}
              className="w-full rounded-xl border border-[#DED5C5] bg-[#FAF7F0] px-2.5 py-2 font-bold"
            >
              <option value="kids">Kids</option>
              <option value="everyday">Everyday</option>
              <option value="full">Full</option>
            </select>
          </div>
        </div>

        {gameState && currentStep && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-3xl border border-[#E8E0D2] bg-white p-5 sm:p-6">
              <WordInput
                currentWord={currentStep.word}
                lettersPerTurn={lettersPerTurn}
                positionRule={position}
                lastChangedAt={currentStep.changedAt}
                hintIndex={gameState.activeHintPosition}
                hintsLeft={null}
                errorMessage={errorMsg}
                shakeKey={shakeKey}
                showPass={false}
                onSubmit={(word) =>
                  handleMove({
                    type: "submit",
                    playerId: "practice",
                    word,
                    at: Date.now(),
                  })
                }
                onHint={() =>
                  handleMove({ type: "hint", playerId: "practice", at: Date.now() })
                }
              />
            </div>

            <div className="lg:col-span-5 rounded-3xl border border-[#E8E0D2] bg-white p-4 space-y-3 max-h-[500px] overflow-y-auto">
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#6D6885]">
                Practice Chain ({gameState.ladder.length})
              </h3>
              <WordLadder
                ladder={gameState.ladder}
                meanings={meanings}
                showMeanings
                maxVisible={50}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
