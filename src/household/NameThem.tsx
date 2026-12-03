"use client";

import { useState } from "react";
import Link from "next/link";
import type { UnnamedMember } from "@/profiles/types";
import { Avatar } from "@/ui-kit/Avatar";
import { AGE_LABEL } from "@/ui-kit/people";

/**
 * People from the family this device has no name for (names never leave a device unencrypted).
 * Name them here, or enter the family code to bring the names over.
 */
export function NameThem({ people, onName, showCodeLink = true }: { people: UnnamedMember[]; onName: (id: string, name: string) => void; showCodeLink?: boolean }) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  if (people.length === 0) return null;
  return (
    <div className="sb-card flex flex-col gap-3 p-4" data-testid="name-them">
      <div>
        <p className="font-display text-lg font-bold">Who&apos;s this?</p>
        <p className="text-sm text-muted">
          {people.length === 1 ? "Someone" : `${people.length} people`} from your family {people.length === 1 ? "hasn't" : "haven't"} been named on this device. Names
          stay on your devices; we never see them.
          {showCodeLink && (
            <>
              {" "}
              <Link href="/family" className="font-bold text-ink underline">
                Enter your family code
              </Link>{" "}
              to bring them over.
            </>
          )}
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {people.map((p) => {
          const value = drafts[p.id] ?? "";
          return (
            <li key={p.id}>
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (value.trim()) onName(p.id, value.trim());
                }}
              >
                <Avatar avatar={p.avatar} colorKey={p.id} size={40} />
                <input
                  value={value}
                  onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value.slice(0, 24) }))}
                  placeholder={`Name (${AGE_LABEL[p.ageGroup]})`}
                  aria-label={`Name for the ${AGE_LABEL[p.ageGroup].toLowerCase()} with ${p.avatar}`}
                  className="h-11 min-w-0 flex-1 rounded-full border-2 border-line bg-card px-4 text-ink"
                />
                <button type="submit" disabled={!value.trim()} className="h-11 rounded-full border-2 border-line bg-inverse px-4 font-bold text-on-inverse disabled:opacity-50">
                  Save
                </button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
