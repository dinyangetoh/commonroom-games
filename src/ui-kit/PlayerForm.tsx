"use client";

import { useState } from "react";
import type { AgeGroup } from "@/engine/types";
import { AGE_CHOICES, AVATAR_CHOICES, pastelFor } from "./people";

export interface PlayerDraft {
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
}

/** Name, picture and age (as pictures). Used for guests, joining and the family list. */
export function PlayerForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  busy,
  error,
}: {
  initial?: Partial<PlayerDraft>;
  submitLabel: string;
  onSubmit: (draft: PlayerDraft) => void;
  onCancel?: () => void;
  busy?: boolean;
  error?: string | null;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [avatar, setAvatar] = useState(initial?.avatar ?? AVATAR_CHOICES[0]);
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(initial?.ageGroup ?? "adult");
  const trimmed = name.trim();

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed) onSubmit({ name: trimmed, avatar, ageGroup });
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="font-display text-lg font-bold">Name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={16}
          placeholder="Who's this?"
          autoComplete="off"
          className="h-14 rounded-[18px] border-2 border-line bg-card px-4 text-lg font-bold text-ink placeholder:text-faint focus:outline-none focus:ring-4 focus:ring-a-spot/40"
        />
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 font-display text-lg font-bold">Pick a picture</legend>
        <div className="grid grid-cols-6 gap-2">
          {AVATAR_CHOICES.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setAvatar(a)}
              aria-pressed={avatar === a}
              aria-label={`Picture ${a}`}
              className={`flex aspect-square items-center justify-center rounded-full border-2 text-2xl transition ${
                avatar === a ? "sb-pressed border-line" : "border-line/30 hover:border-line"
              }`}
              style={{ background: pastelFor(a) }}
            >
              {a}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 font-display text-lg font-bold">How old?</legend>
        <div className="grid grid-cols-4 gap-2">
          {AGE_CHOICES.map((age) => (
            <button
              key={age.id}
              type="button"
              onClick={() => setAgeGroup(age.id)}
              aria-pressed={ageGroup === age.id}
              className={`flex min-h-[72px] flex-col items-center justify-center gap-0.5 rounded-2xl border-2 border-line font-bold transition ${
                ageGroup === age.id ? "bg-inverse text-on-inverse" : "bg-card text-ink"
              }`}
            >
              <span className="text-2xl" aria-hidden>
                {age.emoji}
              </span>
              <span className="text-sm">{age.range}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {error && <p className="rounded-2xl bg-a-ws/12 px-4 py-2 text-sm font-bold text-a-ws">{error}</p>}

      <div className="flex gap-2.5">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="sb-button min-h-[56px] flex-1 bg-card px-4 text-lg text-ink"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={!trimmed || busy}
          className="sb-button min-h-[56px] flex-[2] bg-a-ooo px-4 text-lg text-on-accent disabled:opacity-50"
        >
          {busy ? "One moment…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
