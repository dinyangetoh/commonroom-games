"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useFamily } from "@/profiles/useFamily";
import { Avatar } from "../Avatar";
import { AGE_LABEL } from "../people";
import { PlayerForm, type PlayerDraft } from "../PlayerForm";

/** Bottom sheet: pick a saved family member, or add someone new. */
export function AddPlayerSheet({
  title,
  excludeNames = [],
  onAdd,
  onClose,
}: {
  title: string;
  /** Hide members already in the room */
  excludeNames?: string[];
  onAdd: (draft: PlayerDraft, done: (error?: string) => void) => void;
  onClose: () => void;
}) {
  const { members, save } = useFamily();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const available = members.filter((m) => !excludeNames.includes(m.name));

  const add = (draft: PlayerDraft, remember: boolean) => {
    setBusy(true);
    setError(null);
    onAdd(draft, (err) => {
      setBusy(false);
      if (err) {
        setError(err);
        return;
      }
      if (remember) save(draft);
      onClose();
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal aria-label={title}>
      <div className="sb-card max-h-[92vh] w-full max-w-md overflow-y-auto !rounded-b-none p-5 sm:!rounded-[24px]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-line">
            <X className="h-5 w-5" />
          </button>
        </div>
        {available.length > 0 && (
          <div className="mb-5">
            <p className="mb-2 font-bold text-muted">From your family</p>
            <div className="grid grid-cols-3 gap-2.5">
              {available.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={busy}
                  onClick={() => add({ name: m.name, avatar: m.avatar, ageGroup: m.ageGroup }, false)}
                  className="flex flex-col items-center gap-1 rounded-2xl border-2 border-line/30 bg-card p-2 hover:border-line"
                >
                  <Avatar avatar={m.avatar} colorKey={m.id} size={56} />
                  <span className="font-display font-bold">{m.name}</span>
                  <span className="text-xs text-muted">{AGE_LABEL[m.ageGroup]}</span>
                </button>
              ))}
            </div>
            <p className="mt-4 font-bold text-muted">Or someone new</p>
          </div>
        )}
        <PlayerForm submitLabel="Add" busy={busy} error={error} onSubmit={(d) => add(d, true)} />
      </div>
    </div>
  );
}
