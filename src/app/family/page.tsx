"use client";

import { useState } from "react";
import { Check, Cloud, Copy, KeyRound, Smartphone, Trash2 } from "lucide-react";
import { createRecoveryCode, deleteHousehold, restoreHousehold } from "@/household/client";
import { useSyncStatus } from "@/household/useSyncStatus";
import { Avatar } from "@/ui-kit/Avatar";
import { ScreenShell } from "@/ui-kit/ScreenShell";
import { useFamily } from "@/profiles/useFamily";

const card = "sb-card flex flex-col gap-3 p-5";
const primary = "inline-flex h-12 items-center justify-center gap-2 rounded-full border-2 border-line bg-inverse px-5 font-bold text-on-inverse disabled:opacity-50";
const secondary = "inline-flex h-12 items-center justify-center gap-2 rounded-full border-2 border-line bg-card px-5 font-bold text-ink disabled:opacity-50";

/** Where the family and progress are saved, and how to get them on another device. */
export default function FamilyPage() {
  const status = useSyncStatus();
  const { members } = useFamily();
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [entry, setEntry] = useState("");
  const [busy, setBusy] = useState<null | "code" | "restore" | "delete">(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = async (what: "code" | "restore" | "delete", fn: () => Promise<void>) => {
    setBusy(what);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage({ kind: "error", text: e instanceof Error ? e.message : "That didn't work." });
    } finally {
      setBusy(null);
    }
  };

  const savedOnline = status.household !== null;

  return (
    <ScreenShell width="narrow" backHref="/">
      <h1 className="mb-1 font-display text-[30px] font-extrabold leading-tight">Your family</h1>
      <p className="mb-5 text-muted">Your family, stars and streaks are saved online, so they&apos;re safe if this phone is lost or its browser is cleared.</p>

      <div className="flex flex-col gap-4">
        <section className={card} aria-label="Saved">
          <div className="flex items-center gap-2 font-display text-lg font-bold">
            <Cloud className="h-5 w-5 text-a-ooo" />
            {status.state === "starting" || status.state === "saving"
              ? "Saving…"
              : status.state === "offline"
                ? "Offline right now"
                : status.state === "error"
                  ? "Not saved online yet"
                  : savedOnline
                    ? "Saved online"
                    : "Nothing to save yet"}
          </div>
          <p className="text-sm text-muted">
            {status.state === "offline"
              ? "Everything is kept on this device and saved online when it reconnects."
              : savedOnline
                ? `Saved since ${new Date(status.household!.createdAt).toLocaleDateString()}. Changes on any of your devices are saved here too.`
                : "Add someone on Start a game night, or play solo, and it's saved automatically. No sign-up."}
          </p>
          {members.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Family">
              {members.map((m) => (
                <li key={m.id} className="flex items-center gap-1.5 rounded-full border-2 border-line/30 bg-card py-1 pl-1 pr-3 text-sm font-bold">
                  <Avatar avatar={m.avatar} colorKey={m.id} size={28} />
                  {m.name}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={card} aria-label="Recovery code">
          <div className="flex items-center gap-2 font-display text-lg font-bold">
            <KeyRound className="h-5 w-5 text-a-spot" /> Your family code
          </div>
          <p className="text-sm text-muted">
            Use it to bring your family to another phone or tablet, or back after clearing this browser. Keep it somewhere safe, like a
            photo or a note. Anyone with the code can see your family&apos;s names.
          </p>
          {code ? (
            <div className="flex flex-col gap-2">
              <output className="rounded-2xl border-2 border-dashed border-line bg-chip px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.12em]" data-testid="recovery-code">
                {code}
              </output>
              <button
                type="button"
                className={secondary}
                onClick={() => {
                  void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {});
                }}
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy code"}
              </button>
              <p className="text-xs text-muted">We only show it once. Making a new code stops this one working.</p>
            </div>
          ) : (
            <button
              type="button"
              className={primary}
              disabled={busy !== null || (!savedOnline && members.length === 0)}
              onClick={() => run("code", async () => setCode(await createRecoveryCode()))}
            >
              <KeyRound className="h-4 w-4" />
              {busy === "code" ? "Making a code…" : status.household?.hasRecoveryCode ? "Make a new code" : "Get our family code"}
            </button>
          )}
        </section>

        <section className={card} aria-label="Use a code">
          <div className="flex items-center gap-2 font-display text-lg font-bold">
            <Smartphone className="h-5 w-5 text-a-ws" /> Have a code from another device?
          </div>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run("restore", async () => {
                await restoreHousehold(entry);
                setEntry("");
                setMessage({ kind: "ok", text: "Done! Your family and progress are on this device now." });
              });
            }}
          >
            <label htmlFor="family-code" className="text-sm text-muted">
              Enter it here. Anyone already saved on this device is added to that family.
            </label>
            <input
              id="family-code"
              value={entry}
              onChange={(e) => setEntry(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX-XXXX"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="h-14 rounded-[18px] border-2 border-dashed border-dash bg-card px-4 text-center font-mono text-xl font-bold tracking-[0.12em] text-ink placeholder:text-faint focus:border-solid focus:border-line focus:outline-none"
            />
            <button type="submit" className={secondary} disabled={busy !== null || entry.replace(/[^A-Za-z0-9]/g, "").length < 12}>
              {busy === "restore" ? "Checking…" : "Use this code"}
            </button>
          </form>
        </section>

        {message && (
          <p role="status" className={`rounded-2xl px-4 py-3 font-bold ${message.kind === "ok" ? "bg-badge-green text-badge-green-ink" : "bg-a-ws/12 text-a-ws"}`}>
            {message.text}
          </p>
        )}

        {savedOnline && (
          <section className={card} aria-label="Delete">
            <div className="flex items-center gap-2 font-display text-lg font-bold">
              <Trash2 className="h-5 w-5 text-a-ws" /> Delete our saved data
            </div>
            <p className="text-sm text-muted">Removes your family, stars and streaks from our servers and from this device. This can&apos;t be undone.</p>
            {confirmDelete ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  className={`${primary} flex-1 bg-a-ws`}
                  disabled={busy !== null}
                  onClick={() =>
                    run("delete", async () => {
                      await deleteHousehold();
                      setConfirmDelete(false);
                      setCode(null);
                      setMessage({ kind: "ok", text: "Deleted." });
                    })
                  }
                >
                  {busy === "delete" ? "Deleting…" : "Yes, delete everything"}
                </button>
                <button type="button" className={secondary} onClick={() => setConfirmDelete(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button type="button" className={secondary} onClick={() => setConfirmDelete(true)}>
                Delete…
              </button>
            )}
          </section>
        )}
      </div>
    </ScreenShell>
  );
}
