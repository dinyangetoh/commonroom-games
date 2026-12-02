"use client";

import { useState } from "react";

/** Type the room code (consonants only, like the codes the room makes). */
export function CodeEntry({ onSubmit, buttonLabel = "Join" }: { onSubmit: (code: string) => void; buttonLabel?: string }) {
  const [code, setCode] = useState("");
  const clean = code.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean.length >= 4) onSubmit(clean);
      }}
    >
      <label htmlFor="code" className="sr-only">
        Room code
      </label>
      <input
        id="code"
        value={clean}
        onChange={(e) => setCode(e.target.value)}
        autoFocus
        autoCapitalize="characters"
        autoComplete="off"
        inputMode="text"
        placeholder="KOLA"
        className="h-24 rounded-[24px] border-[2.5px] border-line bg-card text-center font-display text-[56px] font-extrabold tracking-[0.3em] text-ink placeholder:text-faint/50 focus:outline-none focus:ring-4 focus:ring-a-spot/40"
      />
      <button
        type="submit"
        disabled={clean.length < 4}
        className="sb-button min-h-[66px] bg-inverse text-[23px] text-on-inverse disabled:opacity-50"
      >
        {buttonLabel}
      </button>
    </form>
  );
}
