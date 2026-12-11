"use client";

import { ArrowUp, BookOpen, Plus, X } from "lucide-react";
import { getCatalogEntry, READY_GAMES } from "@/games/catalog";
import { useSessionCopy } from "@/lib/day-part";
import { accentFill } from "../tokens";

/** Tonight's games, in order: add, remove, move up. */
export function PlaylistEditor({
  playlist,
  onChange,
  fromIndex = 0,
}: {
  playlist: string[];
  onChange: (next: string[]) => void;
  /** Games before this index have been played and aren't shown */
  fromIndex?: number;
}) {
  const copy = useSessionCopy();
  const upcoming = playlist.slice(fromIndex);
  const minutes = upcoming.reduce((sum, id) => sum + (getCatalogEntry(id)?.minutes ?? 0), 0);
  const update = (next: string[]) => onChange(next);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between">
        <h3 className="font-display text-lg font-bold">{copy.gamesHeading}</h3>
        {minutes > 0 && <span className="text-sm font-bold text-muted">~{minutes} min</span>}
      </div>
      {upcoming.length === 0 && <p className="text-sm text-muted">No games left in the playlist. Add one below.</p>}
      <ol className="flex flex-col gap-2">
        {upcoming.map((id, i) => {
          const game = getCatalogEntry(id);
          if (!game) return null;
          return (
            <li key={`${id}-${i}`} className="sb-card flex items-center gap-3 px-3 py-2">
              <span className="w-5 text-center font-display font-bold text-muted">{i + 1}</span>
              <span className={`sb-tile flex h-10 w-10 items-center justify-center rounded-xl text-xl ${accentFill[game.accent]}`}>
                {game.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display font-bold">{game.title}</span>
                <span className="block text-xs text-muted">~{game.minutes} min · {game.ageLabel}</span>
              </span>
              <a
                href={`/games/${game.id}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`How to play ${game.title}`}
                title={`How to play ${game.title}`}
                className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-line/40 text-muted hover:text-ink"
              >
                <BookOpen className="h-4 w-4" />
              </a>
              {i > 0 && (
                <button
                  type="button"
                  aria-label={`Move ${game.title} up`}
                  onClick={() => {
                    const next = [...upcoming];
                    [next[i - 1], next[i]] = [next[i], next[i - 1]];
                    update(next);
                  }}
                  className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-line/40"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              )}
              {upcoming.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove ${game.title}`}
                  onClick={() => update(upcoming.filter((_, j) => j !== i))}
                  className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-line/40"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-2">
        {READY_GAMES.map((game) => (
          <button
            key={game.id}
            type="button"
            onClick={() => update([...upcoming, game.id])}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-dashed border-dash bg-card px-3.5 text-sm font-bold"
          >
            <Plus className="h-4 w-4" /> {game.title}
          </button>
        ))}
      </div>
    </div>
  );
}
