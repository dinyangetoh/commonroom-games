"use client";

import { useEffect, useMemo, useState } from "react";
import type { InputMethod, PositionRule } from "@/games/wordshift/core";
import { WordTiles } from "@/games/wordshift/components/WordTiles";
import { DrawPad } from "./DrawPad";
import { Grid3X3, Keyboard, Lightbulb, PenTool, Send, SkipForward, RotateCcw } from "lucide-react";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

interface WordInputProps {
  currentWord: string;
  lettersPerTurn: 1 | 2;
  positionRule: PositionRule;
  lastChangedAt: number[];
  hintIndex: number | null;
  hintsLeft: number | null; // null = unlimited
  allowedInputs?: InputMethod[];
  defaultInput?: InputMethod;
  isCasualEasy?: boolean;
  errorMessage?: string | null;
  shakeKey?: number;
  disabled?: boolean;
  showPass?: boolean;
  showHint?: boolean;
  onSubmit: (word: string, meta?: { lucky?: boolean }) => void;
  onHint?: () => void;
  onPass?: () => void;
}

export function WordInput({
  currentWord,
  lettersPerTurn,
  positionRule,
  lastChangedAt,
  hintIndex,
  hintsLeft,
  allowedInputs = ["grid", "draw", "keyboard"],
  defaultInput = "grid",
  isCasualEasy = false,
  errorMessage = null,
  shakeKey = 0,
  disabled = false,
  showPass = true,
  showHint = true,
  onSubmit,
  onHint,
  onPass,
}: WordInputProps) {
  const [method, setMethod] = useState<InputMethod>(
    allowedInputs.includes(defaultInput) ? defaultInput : allowedInputs[0] ?? "grid"
  );
  const [draft, setDraft] = useState<(string | null)[]>(() =>
    currentWord.toUpperCase().split("")
  );
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [keyboardText, setKeyboardText] = useState("");
  const [isShaking, setIsShaking] = useState(false);
  const [showTileNudge, setShowTileNudge] = useState(false);

  // Reset draft whenever currentWord changes
  useEffect(() => {
    setDraft(currentWord.toUpperCase().split(""));
    setSelectedIndex(null);
    setKeyboardText("");
    setShowTileNudge(false);
  }, [currentWord]);

  // Auto-select hinted slot when hint appears
  useEffect(() => {
    if (hintIndex !== null) {
      setSelectedIndex(hintIndex);
    }
  }, [hintIndex]);

  // Shake animation on rejected word
  useEffect(() => {
    if (shakeKey === 0) return;
    setIsShaking(true);
    const t = setTimeout(() => setIsShaking(false), 400);
    return () => clearTimeout(t);
  }, [shakeKey]);

  const lockedIndices = useMemo(() => {
    const locked: number[] = [];
    const len = currentWord.length;
    for (let i = 0; i < len; i++) {
      if (positionRule === "first" && i !== 0) locked.push(i);
      if (positionRule === "last" && i !== len - 1) locked.push(i);
      if (positionRule === "firstOrLast" && i !== 0 && i !== len - 1) locked.push(i);
      if (positionRule === "notSameAsLast" && lastChangedAt.includes(i)) locked.push(i);
    }
    return locked;
  }, [currentWord.length, positionRule, lastChangedAt]);

  // Auto-select the only valid tile if positionRule is first or last
  useEffect(() => {
    if (positionRule === "first") setSelectedIndex(0);
    else if (positionRule === "last") setSelectedIndex(currentWord.length - 1);
  }, [positionRule, currentWord]);

  const orig = currentWord.toUpperCase().split("");
  const changedIndices = draft
    .map((ch, i) => (ch && ch !== orig[i] ? i : -1))
    .filter((i) => i >= 0);

  const handleSelectTile = (idx: number) => {
    if (disabled || lockedIndices.includes(idx)) return;
    setSelectedIndex(idx);
    setShowTileNudge(false);
    // In 1-letter mode, tapping a different tile restores the old tile so you never accidentally change 2
    if (lettersPerTurn === 1) {
      const reset = [...orig];
      reset[idx] = "";
      setDraft(reset);
    } else {
      const next = [...draft];
      next[idx] = "";
      setDraft(next);
    }
  };

  /**
   * Puts a letter into the selected tile. It never guesses a tile: with nothing selected it asks
   * the player to tap one, so a stray tap can't change the first letter and submit.
   * Only Easy auto-submits (single-letter changes); everywhere else the player presses Submit,
   * so a mis-tap never costs points, tries or a life.
   */
  const applyLetterToSelected = (letter: string, autoSubmit = false) => {
    if (disabled) return;
    const idx = selectedIndex;
    if (idx === null) {
      setShowTileNudge(true);
      return;
    }

    const next = lettersPerTurn === 1 ? [...orig] : draft.map((c, i) => (c ? c : orig[i]));
    next[idx] = letter.toUpperCase();
    setDraft(next);

    const candidate = next.join("");
    if (autoSubmit && candidate !== currentWord.toUpperCase()) {
      onSubmit(candidate);
    }
  };

  const autoSubmitLetters = isCasualEasy && lettersPerTurn === 1;

  const resetDraft = () => {
    setDraft(orig);
    setSelectedIndex(null);
    setKeyboardText("");
  };

  const handleSubmitDraft = () => {
    if (disabled) return;
    const candidate =
      method === "keyboard"
        ? keyboardText.trim().toUpperCase()
        : draft.map((c, i) => (c && c.length === 1 ? c : orig[i])).join("");
    if (candidate.length === currentWord.length) {
      onSubmit(candidate);
    }
  };

  // Physical keyboard shortcut when in grid mode too
  useEffect(() => {
    if (method === "keyboard" || disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[a-zA-Z]$/.test(e.key) && selectedIndex !== null) {
        e.preventDefault();
        applyLetterToSelected(e.key.toUpperCase());
      } else if (e.key === "Enter" && changedIndices.length > 0) {
        e.preventDefault();
        handleSubmitDraft();
      } else if (e.key === "Escape") {
        resetDraft();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const canUseHint = showHint && (hintsLeft === null || hintsLeft > 0);

  return (
    <div className="space-y-4">
      {/* Interactive Word Tiles */}
      <div className="flex flex-col items-center gap-2">
        <WordTiles
          word={currentWord}
          draftLetters={
            method === "keyboard" && keyboardText.length > 0
              ? orig.map((ch, i) => keyboardText.toUpperCase()[i] ?? ch)
              : draft
          }
          selectedIndex={method === "keyboard" ? null : selectedIndex}
          hintIndex={hintIndex}
          lockedIndices={lockedIndices}
          onSelectIndex={method === "keyboard" ? undefined : handleSelectTile}
          size="lg"
          shake={isShaking}
        />

        <p className="text-xs font-semibold text-[#6D6885] text-center">
          {method === "keyboard"
            ? `Type a ${currentWord.length}-letter word (${lettersPerTurn === 1 ? "change 1 letter" : "change 1–2 letters"})`
            : selectedIndex === null
            ? "Tap the letter you want to change"
            : `Replacing position #${selectedIndex + 1} (${orig[selectedIndex]}) — ${
                method === "draw" ? "draw the new letter below" : "tap a letter below"
              }`}
        </p>

        {showTileNudge && selectedIndex === null && method !== "keyboard" && (
          <div className="rounded-xl bg-[#FEF3C7] border border-[#F5A623]/50 px-3.5 py-1.5 text-xs font-bold text-[#92400E] animate-pop">
            First tap the tile you want to change, then pick its new letter.
          </div>
        )}

        {errorMessage && (
          <div className="rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] px-3.5 py-1.5 text-xs font-bold text-[#B91C1C] animate-pop">
            {errorMessage}
          </div>
        )}
      </div>

      {/* Input method switcher */}
      {allowedInputs.length > 1 && (
        <div className="flex items-center justify-center gap-1.5">
          {allowedInputs.includes("grid") && (
            <button
              type="button"
              onClick={() => setMethod("grid")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                method === "grid"
                  ? "bg-[#1C1936] text-white"
                  : "bg-[#EFE8DB] text-[#5C5876] hover:bg-[#E5DCCB]"
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              Letter Grid
            </button>
          )}
          {allowedInputs.includes("draw") && (
            <button
              type="button"
              onClick={() => setMethod("draw")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                method === "draw"
                  ? "bg-[#1C1936] text-white"
                  : "bg-[#EFE8DB] text-[#5C5876] hover:bg-[#E5DCCB]"
              }`}
            >
              <PenTool className="h-3.5 w-3.5" />
              Draw Letter
            </button>
          )}
          {allowedInputs.includes("keyboard") && (
            <button
              type="button"
              onClick={() => setMethod("keyboard")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                method === "keyboard"
                  ? "bg-[#1C1936] text-white"
                  : "bg-[#EFE8DB] text-[#5C5876] hover:bg-[#E5DCCB]"
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" />
              Keyboard
            </button>
          )}
        </div>
      )}

      {/* Active Input Surface */}
      {method === "grid" && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-7 sm:grid-cols-9 gap-1.5 max-w-md mx-auto">
            {ALPHABET.map((letter) => (
              <button
                key={letter}
                type="button"
                disabled={disabled}
                onClick={() => applyLetterToSelected(letter, autoSubmitLetters)}
                className="font-display h-11 rounded-xl border border-[#DFD6C7] bg-white text-lg font-bold text-[#1C1936] tile-bevel hover:border-[#EE5A3B] hover:bg-[#FFF5F2] active:translate-y-0.5 disabled:opacity-40 transition"
              >
                {letter}
              </button>
            ))}
          </div>
        </div>
      )}

      {method === "draw" && (
        <DrawPad
          disabled={disabled}
          autoSubmitIfConfident={autoSubmitLetters}
          onPickLetter={(letter) => applyLetterToSelected(letter, autoSubmitLetters)}
        />
      )}

      {/* Preview + Submit: every change outside Easy needs an explicit Submit */}
      {method !== "keyboard" && !autoSubmitLetters && (
        <div className="flex justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={resetDraft}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DED5C5] bg-white px-4 py-2 text-xs font-bold text-[#5C5876]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            disabled={disabled || changedIndices.length === 0}
            onClick={handleSubmitDraft}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE5A3B] px-5 py-2 text-sm font-bold text-white tile-bevel-active disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
            Submit {draft.map((c, i) => c || orig[i]).join("")}
          </button>
        </div>
      )}

      {method === "keyboard" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmitDraft();
          }}
          className="flex items-center justify-center gap-2 max-w-sm mx-auto"
        >
          <input
            type="text"
            value={keyboardText}
            onChange={(e) =>
              setKeyboardText(
                e.target.value
                  .replace(/[^a-zA-Z]/g, "")
                  .toUpperCase()
                  .slice(0, currentWord.length)
              )
            }
            placeholder={`e.g. ${currentWord}`}
            maxLength={currentWord.length}
            disabled={disabled}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="font-display w-full rounded-2xl border-2 border-[#DED5C5] bg-white px-4 py-3 text-center text-2xl font-bold tracking-[0.25em] uppercase text-[#1C1936] focus:border-[#EE5A3B] focus:outline-none"
          />
          <button
            type="submit"
            disabled={disabled || keyboardText.length !== currentWord.length}
            className="inline-flex h-13 items-center gap-1.5 rounded-2xl bg-[#EE5A3B] px-5 font-display text-base font-bold text-white tile-bevel-active disabled:opacity-40 shrink-0"
          >
            <Send className="h-4 w-4" />
            Go
          </button>
        </form>
      )}

      {/* Action Bar: Hint & Pass */}
      {(showHint || showPass) && (
        <div className="flex items-center justify-center gap-2.5 pt-1">
          {showHint && onHint && (
            <button
              type="button"
              disabled={disabled || !canUseHint}
              onClick={onHint}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F5A623]/50 bg-[#FEF3C7] px-3.5 py-2 text-xs font-bold text-[#92400E] hover:bg-[#FDE68A] disabled:opacity-40 transition"
            >
              <Lightbulb className="h-4 w-4" />
              Hint (−3 pts)
              {hintsLeft !== null && <span className="opacity-75">· {hintsLeft} left</span>}
            </button>
          )}
          {showPass && onPass && (
            <button
              type="button"
              disabled={disabled}
              onClick={onPass}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DED5C5] bg-white px-3.5 py-2 text-xs font-bold text-[#5C5876] hover:bg-[#F5EFE6] disabled:opacity-40 transition"
            >
              <SkipForward className="h-4 w-4" />
              Pass turn
            </button>
          )}
        </div>
      )}
    </div>
  );
}
