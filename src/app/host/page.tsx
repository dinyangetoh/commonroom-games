"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronLeft, Monitor, Pencil, Plus, Smartphone, Users, Video, X } from "lucide-react";
import { AGE_ORDER, type Preset, type ScoringStyle, type SetupType } from "@/engine/types";
import { getCatalogEntry, READY_GAMES } from "@/games/catalog";
import { ROOM_NAME } from "@/lib/brand";
import { getSocket } from "@/lib/socket-client";
import { setDeviceToken } from "@/lib/storage";
import { useFamily } from "@/profiles/useFamily";
import type { Member } from "@/profiles/types";
import { Avatar } from "@/ui-kit/Avatar";
import { AGE_LABEL } from "@/ui-kit/people";
import { PlayerForm, type PlayerDraft } from "@/ui-kit/PlayerForm";
import { ScreenShell } from "@/ui-kit/ScreenShell";
import { saveLocalSetup } from "@/ui-kit/session/local-setup";
import { PlaylistEditor } from "@/ui-kit/session/PlaylistEditor";

const SETUPS: Array<{ id: SetupType; title: string; note: string; icon: typeof Smartphone }> = [
  { id: "local", title: "One device", note: "Pass it round", icon: Smartphone },
  { id: "phones", title: "Phones only", note: "Everyone on their own", icon: Users },
  { id: "tv", title: "TV + phones", note: "Big screen board", icon: Monitor },
  { id: "remote", title: "Remote", note: "Over a video call", icon: Video },
];

type Person = PlayerDraft & { key: string };

function isSetup(value: string | null): value is SetupType {
  return value === "local" || value === "phones" || value === "tv" || value === "remote";
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ id: T; label: string; disabled?: boolean }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 font-display text-lg font-bold">{label}</legend>
      <div className="grid grid-cols-3 gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            disabled={o.disabled}
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
            className={`min-h-[56px] rounded-2xl border-2 border-line font-display text-lg font-bold transition disabled:opacity-40 ${
              value === o.id ? "bg-inverse text-on-inverse" : "bg-card text-ink"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function StartGameNight() {
  const router = useRouter();
  const params = useSearchParams();
  const presetSetup = params.get("setup");
  const presetGame = getCatalogEntry(params.get("game") ?? "")?.id;

  const [step, setStep] = useState(isSetup(presetSetup) ? 2 : 1);
  const [setup, setSetup] = useState<SetupType>(isSetup(presetSetup) ? presetSetup : "tv");
  const { members, save, remove } = useFamily();
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [addingGuest, setAddingGuest] = useState(false);
  const [playlist, setPlaylist] = useState<string[]>(presetGame ? [presetGame] : READY_GAMES.map((g) => g.id));
  const [difficulty, setDifficulty] = useState<Preset>("easy");
  const [scoring, setScoring] = useState<ScoringStyle>("solo");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const local = setup === "local";
  const people: Person[] = useMemo(
    () => [
      ...picked
        .map((id) => members.find((m) => m.id === id))
        .filter((m): m is Member => !!m)
        .map((m) => ({ key: m.id, name: m.name, avatar: m.avatar, ageGroup: m.ageGroup })),
    ],
    [picked, members]
  );
  // The host is the first adult picked (or whoever was picked first)
  const host = people.find((p) => AGE_ORDER[p.ageGroup] >= AGE_ORDER.adult) ?? people[0];
  const ordered = host ? [host, ...people.filter((p) => p.key !== host.key)] : people;
  const youngest = people.reduce<Person | undefined>(
    (y, p) => (!y || AGE_ORDER[p.ageGroup] < AGE_ORDER[y.ageGroup] ? p : y),
    undefined
  );

  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const surprise = () => {
    const age = youngest ? AGE_ORDER[youngest.ageGroup] : AGE_ORDER.adult;
    const suited = READY_GAMES.filter((g) => AGE_ORDER[g.minAge] <= age);
    const pool = suited.length > 0 ? suited : READY_GAMES;
    const picks = Array.from({ length: 3 }, (_, i) => pool[(i + Math.floor(Math.random() * pool.length)) % pool.length].id);
    setPlaylist(picks);
  };

  const open = () => {
    if (!host || playlist.length === 0) return;
    setError(null);

    if (local) {
      saveLocalSetup({
        players: ordered.map(({ name, avatar, ageGroup }) => ({ name, avatar, ageGroup })),
        playlist,
        difficulty,
        scoring,
      });
      router.push("/local");
      return;
    }

    setBusy(true);
    const socket = getSocket();
    const others = ordered.slice(1);
    socket.emit(
      "room:create",
      {
        playlist,
        hostName: host.name,
        avatar: host.avatar,
        ageGroup: host.ageGroup,
        difficulty,
        setupType: setup,
        scoring,
      },
      async (res: { ok: boolean; code?: string; deviceToken?: string; error?: string }) => {
        if (!res.ok || !res.code) {
          setBusy(false);
          setError(res.error ?? "Couldn't open the room. Try again.");
          return;
        }
        if (res.deviceToken) setDeviceToken(res.code, res.deviceToken);
        // Everyone else picked here shares the host's phone
        for (const p of others) {
          await new Promise<void>((done) =>
            socket.emit("room:add-player", { name: p.name, avatar: p.avatar, ageGroup: p.ageGroup }, () => done())
          );
        }
        router.push(`/play/${res.code}`);
      }
    );
  };

  return (
    <ScreenShell backHref={step === 1 ? "/" : undefined} width="medium">
      {step > 1 && (
        <button type="button" onClick={() => setStep(step - 1)} className="-mt-2 mb-2 inline-flex min-h-11 items-center gap-1 font-bold">
          <ChevronLeft className="h-5 w-5" /> Back
        </button>
      )}
      <p className="text-sm font-bold uppercase tracking-wider text-muted">Start a game night · {step} of 3</p>

      {step === 1 && (
        <section className="mt-2 flex flex-col gap-4">
          <h1 className="font-display text-[30px] font-extrabold">Where are you playing?</h1>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {SETUPS.map(({ id, title, note, icon: Icon }, i) => (
              <button
                key={id}
                type="button"
                aria-pressed={setup === id}
                onClick={() => setSetup(id)}
                className={`sb-card flex min-h-[150px] flex-col items-start justify-between gap-2 p-4 text-left transition ${
                  setup === id ? "sb-pressed !bg-a-spot !text-ink-fixed" : ""
                } ${i % 2 ? "sb-card-alt" : ""}`}
              >
                <Icon className="h-9 w-9" />
                <span>
                  <span className="block font-display text-xl font-bold">{title}</span>
                  <span className="block text-sm opacity-80">{note}</span>
                </span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setStep(2)} className="sb-button min-h-[66px] w-full bg-a-ws text-[22px] text-on-accent md:mx-auto md:max-w-md">
            Next: who&apos;s playing?
          </button>
        </section>
      )}

      {step === 2 && (
        <section className="mt-2 flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h1 className="font-display text-[30px] font-extrabold">{local ? "Who's playing?" : "Who's on this phone?"}</h1>
            <span className="flex items-center gap-3">
              <span className="font-bold text-muted">{people.length} picked</span>
              {members.length > 0 && (
                <button
                  type="button"
                  aria-pressed={editing}
                  onClick={() => setEditing((v) => !v)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-line bg-card px-3.5 font-bold"
                >
                  {editing ? <Check className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
                  {editing ? "Done" : "Edit family"}
                </button>
              )}
            </span>
          </div>
          <p className="-mt-2 text-muted">
            {editing
              ? "Tap someone to forget them on this device."
              : "Tap someone to add them, tap again to take them out."}
          </p>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
            {members.map((m) => {
              const on = picked.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={editing ? undefined : on}
                  aria-label={editing ? `Forget ${m.name}` : on ? `${m.name} is playing. Tap to take out` : `Add ${m.name}`}
                  onClick={() => {
                    if (editing) {
                      remove(m.id);
                      setPicked((list) => list.filter((x) => x !== m.id));
                    } else {
                      toggle(m.id);
                    }
                  }}
                  className={`relative flex flex-col items-center gap-1 rounded-2xl border-2 p-2.5 transition ${
                    editing
                      ? "border-dashed border-a-ws bg-card"
                      : on
                        ? "sb-pressed border-line bg-badge-green text-badge-green-ink"
                        : "border-line/30 bg-card opacity-80 hover:opacity-100"
                  }`}
                >
                  {editing ? (
                    <span className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-line bg-a-ws text-on-accent">
                      <X className="h-4 w-4" />
                    </span>
                  ) : (
                    on && (
                      <span className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-line bg-a-spot text-ink-fixed">
                        <Check className="h-4 w-4" />
                      </span>
                    )
                  )}
                  <Avatar avatar={m.avatar} colorKey={m.id} size={60} dimmed={!on && !editing} />
                  <span className="font-display font-bold">{m.name}</span>
                  <span className="text-xs">
                    {editing ? "Forget" : on ? `${AGE_LABEL[m.ageGroup]}${host?.key === m.id ? " · host" : ""}` : "Tap to add"}
                  </span>
                </button>
              );
            })}
            {!editing && (
              <button
                type="button"
                onClick={() => setAddingGuest(true)}
                className="flex min-h-[120px] flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-dash bg-card p-2.5"
              >
                <Plus className="h-8 w-8" />
                <span className="font-display font-bold">Add {members.length ? "someone" : "a player"}</span>
                <span className="text-xs text-muted">no sign-in</span>
              </button>
            )}
          </div>

          {addingGuest && (
            <div className="sb-card p-4">
              <PlayerForm
                submitLabel="Add to tonight"
                onCancel={() => setAddingGuest(false)}
                onSubmit={(draft) => {
                  // Saved to this device's family so next time it's one tap
                  const member = save(draft);
                  setPicked((list) => [...list, member.id]);
                  setAddingGuest(false);
                }}
              />
            </div>
          )}

          {!local && (
            <p className="text-muted">
              Others join from their own phones once {ROOM_NAME} is open. Pick yourself, and anyone sharing your phone
              (like a little one).
            </p>
          )}
          <button
            type="button"
            disabled={people.length === 0 || editing}
            onClick={() => setStep(3)}
            className="sb-button min-h-[66px] w-full bg-a-ws text-[22px] text-on-accent md:mx-auto md:max-w-md disabled:opacity-50"
          >
            Next: what shall we play?
          </button>
        </section>
      )}

      {step === 3 && (
        <section className="mt-2 flex flex-col gap-5">
          <h1 className="font-display text-[30px] font-extrabold">What shall we play?</h1>
          <div className="grid grid-cols-2 gap-2">
            <span className="rounded-2xl border-2 border-line bg-inverse py-3 text-center font-display text-lg font-bold text-on-inverse">
              Party
            </span>
            <span className="rounded-2xl border-2 border-dashed border-dash py-3 text-center font-display text-lg font-bold text-faint">
              Family Journey · soon
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-2 md:gap-8">
            <div className="flex flex-col gap-4">
              <PlaylistEditor playlist={playlist} onChange={setPlaylist} />
              <button type="button" onClick={surprise} className="sb-button min-h-[56px] bg-card text-lg text-ink">
                Surprise us{youngest ? ` (picks for ${youngest.name})` : ""}
              </button>
            </div>
            <div className="flex flex-col gap-5">
              <Segmented<Preset>
                label="How hard?"
                value={difficulty}
                onChange={setDifficulty}
                options={[
                  { id: "easy", label: "Easy" },
                  { id: "normal", label: "Normal" },
                  { id: "hard", label: "Hard" },
                ]}
              />
              <Segmented<ScoringStyle | "teams">
                label="How do we score?"
                value={scoring}
                onChange={(v) => v !== "teams" && setScoring(v)}
                options={[
                  { id: "solo", label: "Everyone" },
                  { id: "teams", label: "Teams", disabled: true },
                  { id: "coop", label: "Co-op" },
                ]}
              />
            </div>
          </div>

          {error && <p className="rounded-2xl bg-a-ws/12 px-4 py-2 font-bold text-a-ws">{error}</p>}
          <button
            type="button"
            disabled={busy || playlist.length === 0 || !host}
            onClick={open}
            className="sb-button min-h-[66px] w-full bg-a-ws text-[22px] text-on-accent md:mx-auto md:max-w-md disabled:opacity-50"
          >
            {busy ? "Opening…" : local ? "Start playing" : "Open the Common Room"}
          </button>
        </section>
      )}
    </ScreenShell>
  );
}

export default function HostPage() {
  return (
    <Suspense>
      <StartGameNight />
    </Suspense>
  );
}
