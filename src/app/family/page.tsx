"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Cloud, Copy, KeyRound, RefreshCw, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { deleteHousehold, startFresh } from "@/household/client";
import { cryptoAvailable } from "@/household/family-code";
import { NameThem } from "@/household/NameThem";
import { codeIsOutdated, familyCodeForDisplay, makeNewFamilyCode, subscribeNames, enterFamilyCode } from "@/household/names";
import { useSyncStatus } from "@/household/useSyncStatus";
import { useFamily } from "@/profiles/useFamily";
import { Avatar } from "@/ui-kit/Avatar";
import { ScreenShell } from "@/ui-kit/ScreenShell";

const card = "sb-card flex flex-col gap-3 p-5";
const primary = "inline-flex h-12 items-center justify-center gap-2 rounded-full border-2 border-line bg-inverse px-5 font-bold text-on-inverse disabled:opacity-50";
const secondary = "inline-flex h-12 items-center justify-center gap-2 rounded-full border-2 border-line bg-card px-5 font-bold text-ink disabled:opacity-50";

type Busy = null | "use" | "new" | "delete";

/** Where the family and progress are saved, the family code, and moving to another device. */
export default function FamilyPage() {
  const status = useSyncStatus();
  const { members, unnamed, name } = useFamily();
  const [code, setCode] = useState<string | null>(null);
  const [outdated, setOutdated] = useState(false);
  const [secure, setSecure] = useState(true);
  const [copied, setCopied] = useState(false);
  const [entry, setEntry] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [confirm, setConfirm] = useState<null | "new" | "delete">(null);

  useEffect(() => {
    const read = () => {
      setCode(familyCodeForDisplay());
      setOutdated(codeIsOutdated());
    };
    read();
    setSecure(cryptoAvailable());
    return subscribeNames(read);
  }, [status]);

  const run = async (what: Busy, fn: () => Promise<void>) => {
    setBusy(what);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage({ kind: "error", text: e instanceof Error ? e.message : "That didn't work." });
    } finally {
      setBusy(null);
      setConfirm(null);
      setCode(familyCodeForDisplay());
      setOutdated(codeIsOutdated());
    }
  };

  const savedOnline = status.household !== null;
  const signedOut = status.state === "signedOut";
  const needsCode = signedOut || outdated || (savedOnline && status.household!.hasRecoveryCode && !code);

  return (
    <ScreenShell width="wide" backHref="/">
      <div className="mb-6 max-w-3xl">
        <h1 className="mb-1 font-display text-[30px] font-extrabold leading-tight sm:text-[36px]">Your family</h1>
        <p className="text-muted sm:text-base">
          Pictures, ages, stars and streaks are saved online. <strong className="text-ink">Names stay on your devices</strong>: we only keep
          them locked with your family code, which we never see.{" "}
          <Link href="/privacy" className="font-bold text-ink underline">
            Privacy
          </Link>
        </p>
      </div>

      <div className="mb-5 flex flex-col gap-3">
        {needsCode && (
          <p role="alert" className="rounded-2xl bg-badge-gold px-4 py-3 font-bold text-badge-gold-ink">
            {signedOut
              ? "This device was signed out of your family (a new family code was made, or the data was deleted). Enter your family code below, or start fresh."
              : outdated
                ? "Your family code was changed on another device. Enter the new code below to keep names in step."
                : "Enter your family code below to bring names over from your other devices."}
          </p>
        )}
        {message && (
          <p role="status" className={`rounded-2xl px-4 py-3 font-bold ${message.kind === "ok" ? "bg-badge-green text-badge-green-ink" : "bg-a-ws/12 text-a-ws"}`}>
            {message.text}
          </p>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-5">

        <section className={card} aria-label="Saved">
          <div className="flex items-center gap-2 font-display text-lg font-bold">
            <Cloud className="h-5 w-5 text-a-ooo" />
            {status.state === "starting" || status.state === "saving"
              ? "Saving…"
              : status.state === "offline"
                ? "Offline right now"
                : status.state === "error"
                  ? "Not saved online yet"
                  : signedOut
                    ? "Signed out"
                    : savedOnline
                      ? "Saved online"
                      : "Nothing to save yet"}
          </div>
          <p className="text-sm text-muted">
            {status.state === "offline"
              ? "Everything is kept on this device and saved online when it reconnects."
              : savedOnline
                ? `Saved since ${new Date(status.household!.createdAt).toLocaleDateString()}. Changes on any of your devices are saved here too.`
                : "Add someone when you start playing, or play solo, and it's saved automatically. No sign-up."}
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
          {signedOut && (
            <button type="button" className={secondary} onClick={() => startFresh()}>
              Start fresh on this device
            </button>
          )}
        </section>

        <NameThem people={unnamed} onName={name} showCodeLink={false} />

        <section className={card} aria-label="Family code">
          <div className="flex items-center gap-2 font-display text-lg font-bold">
            <KeyRound className="h-5 w-5 text-a-spot" /> Your family code
          </div>
          {!secure ? (
            <p className="text-sm text-muted">Family codes need a secure connection (https). Open the app from its web address to use them.</p>
          ) : code && !outdated ? (
            <>
              <p className="text-sm text-muted">
                Enter it on another phone or tablet to bring your family over, names included, or here again after clearing this browser.
                Keep it safe, like a photo or a note: it&apos;s the only way to unlock your names.
              </p>
              <output className="rounded-2xl border-2 border-dashed border-line bg-chip px-3 py-3 text-center font-mono text-xl font-bold tracking-[0.08em] sm:text-2xl" data-testid="family-code">
                {code}
              </output>
              <button
                type="button"
                className={secondary}
                onClick={() => void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {})}
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy code"}
              </button>
              {confirm === "new" ? (
                <div className="flex flex-col gap-2 rounded-2xl bg-chip p-3 text-sm">
                  <p>
                    A new code stops the old one working and <strong>signs out your other devices</strong> until you enter the new code on them. Use
                    it if the code got out.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`${primary} flex-1`}
                      disabled={busy !== null}
                      onClick={() =>
                        run("new", async () => {
                          await makeNewFamilyCode();
                          setMessage({ kind: "ok", text: "New code made. Enter it on your other devices." });
                        })
                      }
                    >
                      {busy === "new" ? "Making…" : "Make a new code"}
                    </button>
                    <button type="button" className={secondary} onClick={() => setConfirm(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-bold text-muted underline" onClick={() => setConfirm("new")}>
                  <RefreshCw className="h-4 w-4" /> Make a new code
                </button>
              )}
            </>
          ) : (
            <p className="text-sm text-muted">
              {savedOnline || signedOut ? "Your family has a code, but this device doesn't know it yet. Enter it below." : "Your family gets a code as soon as something is saved."}
            </p>
          )}
        </section>
        </div>

        <div className="flex flex-col gap-5">
        {secure && (
          <section className={card} aria-label="Use a code">
            <div className="flex items-center gap-2 font-display text-lg font-bold">
              <Smartphone className="h-5 w-5 text-a-ws" /> Have a code from another device?
            </div>
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run("use", async () => {
                  await enterFamilyCode(entry);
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
                placeholder="XXXX-XXXX-XXXX-XXXX"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                className="h-14 rounded-[18px] border-2 border-dashed border-dash bg-card px-3 text-center font-mono text-lg font-bold tracking-[0.08em] text-ink placeholder:text-faint focus:border-solid focus:border-line focus:outline-none"
              />
              <button type="submit" className={secondary} disabled={busy !== null || entry.replace(/[^A-Za-z0-9]/g, "").length < 16}>
                {busy === "use" ? "Checking…" : "Use this code"}
              </button>
            </form>
          </section>
        )}

        <section className={card} aria-label="What we keep">
          <div className="flex items-center gap-2 font-display text-lg font-bold">
            <ShieldCheck className="h-5 w-5 text-a-ooo" /> What we keep
          </div>
          <ul className="list-disc pl-5 text-sm text-muted">
            <li>Online: each person&apos;s picture and age group, stars, streaks and words found, and names locked with your code.</li>
            <li>Only on your devices: names, your family&apos;s own words, and the family code.</li>
          </ul>
        </section>

        {savedOnline && (
          <section className={card} aria-label="Delete">
            <div className="flex items-center gap-2 font-display text-lg font-bold">
              <Trash2 className="h-5 w-5 text-a-ws" /> Delete our saved data
            </div>
            <p className="text-sm text-muted">
              Removes your family, stars and streaks from our servers and from this device, and gives this device a new anonymous id. This
              can&apos;t be undone.
            </p>
            {confirm === "delete" ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  className={`${primary} flex-1 bg-a-ws`}
                  disabled={busy !== null}
                  onClick={() =>
                    run("delete", async () => {
                      await deleteHousehold();
                      setMessage({ kind: "ok", text: "Deleted." });
                    })
                  }
                >
                  {busy === "delete" ? "Deleting…" : "Yes, delete everything"}
                </button>
                <button type="button" className={secondary} onClick={() => setConfirm(null)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button type="button" className={secondary} onClick={() => setConfirm("delete")}>
                Delete…
              </button>
            )}
          </section>
        )}
        </div>
      </div>
    </ScreenShell>
  );
}
