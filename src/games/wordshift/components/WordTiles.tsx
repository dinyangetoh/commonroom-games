"use client";

interface WordTilesProps {
  word: string;
  draftLetters?: (string | null)[];
  selectedIndex?: number | null;
  changedIndices?: number[];
  hintIndex?: number | null;
  lockedIndices?: number[];
  onSelectIndex?: (index: number) => void;
  size?: "sm" | "md" | "lg" | "tv";
  shake?: boolean;
  dark?: boolean;
}

export function WordTiles({
  word,
  draftLetters,
  selectedIndex = null,
  changedIndices = [],
  hintIndex = null,
  lockedIndices = [],
  onSelectIndex,
  size = "lg",
  shake = false,
  dark = false,
}: WordTilesProps) {
  const letters = word.toUpperCase().split("");

  const sizeClass =
    size === "tv"
      ? "h-24 w-20 sm:h-32 sm:w-28 md:h-36 md:w-32 text-5xl sm:text-7xl rounded-3xl"
      : size === "lg"
      ? "h-16 w-14 sm:h-20 sm:w-18 text-3xl sm:text-4xl rounded-2xl"
      : size === "md"
      ? "h-12 w-11 text-2xl rounded-xl"
      : "h-9 w-8 text-lg rounded-lg";

  return (
    <div
      className={`flex items-center justify-center gap-2 sm:gap-3 ${
        shake ? "animate-shake" : ""
      }`}
    >
      {letters.map((origChar, idx) => {
        const draftChar = draftLetters ? draftLetters[idx] : undefined;
        const hasDraftChange =
          draftChar !== undefined && draftChar !== null && draftChar !== origChar;
        const isCleared = draftChar === "";
        const displayChar = isCleared ? "" : draftChar ?? origChar;

        const isSelected = selectedIndex === idx;
        const isChanged = changedIndices.includes(idx) || hasDraftChange;
        const isHint = hintIndex === idx;
        const isLocked = lockedIndices.includes(idx);

        let tileColors = dark
          ? "bg-[#FAF7F0] text-[#1C1936] border-2 border-[#E2D9C8] tile-bevel-dark"
          : "bg-white text-[#1C1936] border-2 border-[#DED5C5] tile-bevel";

        if (isSelected) {
          tileColors =
            "bg-[#FFF1EC] text-[#EE5A3B] border-[3px] border-[#EE5A3B] tile-bevel-active -translate-y-1";
        } else if (isChanged) {
          tileColors = dark
            ? "bg-[#EE5A3B] text-white border-2 border-[#FF8F76] tile-bevel-dark"
            : "bg-[#EE5A3B] text-white border-2 border-[#D44426] tile-bevel-active";
        } else if (isHint) {
          tileColors =
            "bg-[#FEF3C7] text-[#92400E] border-[3px] border-[#F5A623] tile-bevel animate-pulse";
        } else if (isLocked) {
          tileColors = dark
            ? "bg-slate-800/70 text-slate-400 border-2 border-slate-700"
            : "bg-[#F3EFE6] text-[#9B95AA] border-2 border-[#E5DEC9]";
        }

        const Tag = onSelectIndex && !isLocked ? "button" : "div";

        return (
          <Tag
            key={idx}
            type={Tag === "button" ? "button" : undefined}
            onClick={Tag === "button" ? () => onSelectIndex?.(idx) : undefined}
            aria-label={`Letter ${idx + 1}: ${displayChar || "blank"}${
              isChanged ? " (changed)" : ""
            }${isHint ? " (hint)" : ""}`}
            className={`relative font-display font-bold select-none flex items-center justify-center transition-all duration-150 ${sizeClass} ${tileColors} ${
              Tag === "button" ? "cursor-pointer active:translate-y-0.5" : ""
            }`}
          >
            {/* Colour-blind friendly indicator: diamond badge + bottom bar for changed letter */}
            {isChanged && (
              <>
                <span
                  aria-hidden
                  className={`absolute -top-2 left-1/2 -translate-x-1/2 rotate-45 rounded-[2px] ${
                    size === "tv" ? "h-3.5 w-3.5" : "h-2.5 w-2.5"
                  } bg-[#F5A623] border border-white`}
                />
                <span
                  aria-hidden
                  className="absolute bottom-1.5 left-1/2 -translate-x-1/2 h-1 w-1/2 rounded-full bg-white/80"
                />
              </>
            )}

            {/* Hint sparkle dot */}
            {isHint && !isSelected && (
              <span
                aria-hidden
                className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-[#F5A623] px-1.5 py-0.5 text-[10px] font-sans font-extrabold uppercase tracking-wider text-white shadow"
              >
                Hint
              </span>
            )}

            {/* Active blank cursor */}
            {isSelected && isCleared ? (
              <span className="h-7 w-0.5 rounded-full bg-[#EE5A3B] animate-pulse" />
            ) : (
              <span>{displayChar}</span>
            )}

            {/* Small original letter ghost when edited */}
            {hasDraftChange && (
              <span className="absolute bottom-1 right-1.5 text-[10px] font-sans font-bold opacity-80">
                {origChar}→
              </span>
            )}
          </Tag>
        );
      })}
    </div>
  );
}
