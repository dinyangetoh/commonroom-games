"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { loadClientMeanings } from "@/games/wordshift/dictionary-client";
import { loadSoloProgress } from "@/lib/storage";
import { Navbar } from "@/ui-kit/Navbar";
import { BookOpen, Flame, Search } from "lucide-react";

export default function WordCollectionPage() {
  const [words, setWords] = useState<string[]>([]);
  const [customWords, setCustomWords] = useState<string[]>([]);
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");

  useEffect(() => {
    const prog = loadSoloProgress();
    setWords(prog.wordsFound);
    setCustomWords(prog.customFamilyWords ?? []);
    loadClientMeanings().then(setMeanings).catch(() => {});
  }, []);

  const filtered = words.filter((w) =>
    w.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-[#0F766E]">
              <BookOpen className="h-3.5 w-3.5" />
              Vocabulary Builder
            </div>
            <h1 className="font-display text-3xl font-bold text-[#1C1936]">
              Word Collection ({words.length})
            </h1>
            <p className="text-sm text-[#5C5876]">
              Every word you discover across Solo games is saved here with its meaning.
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-[#8A849E] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search words..."
              className="w-full rounded-2xl border border-[#DED5C5] bg-white pl-9 pr-3 py-2 text-sm font-semibold focus:border-[#0F766E] focus:outline-none"
            />
          </div>
        </div>

        {customWords.length > 0 && (
          <div className="rounded-3xl border border-amber-300 bg-amber-50/70 p-4 space-y-2">
            <h2 className="font-display text-sm font-bold text-amber-900">
              Family Approved Custom Words ({customWords.length})
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {customWords.map((cw) => (
                <span
                  key={cw}
                  className="rounded-xl bg-white border border-amber-200 px-3 py-1 font-display text-sm font-bold text-amber-950"
                >
                  {cw}
                </span>
              ))}
            </div>
          </div>
        )}

        {words.length === 0 ? (
          <div className="rounded-3xl border border-[#E8E0D2] bg-white p-10 text-center space-y-3">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF1EC] text-[#EE5A3B]">
              <Flame className="h-7 w-7" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#1C1936]">
              No words collected yet
            </h2>
            <p className="text-sm text-[#5C5876]">
              Play a Daily Ladder, Endless Chain, or Journey level to start filling your collection!
            </p>
            <Link
              href="/solo"
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#EE5A3B] px-5 py-2.5 font-display font-bold text-white tile-bevel-active"
            >
              Go to Solo Hub
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered.map((w) => (
              <div
                key={w}
                className="rounded-2xl border border-[#E8E0D2] bg-white p-4 space-y-1"
              >
                <div className="font-display text-xl font-bold tracking-wider text-[#1C1936]">
                  {w}
                </div>
                <p className="text-xs text-[#5C5876] leading-relaxed">
                  {meanings[w] ?? "Valid English word discovered in WordShift."}
                </p>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
