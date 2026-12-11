"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, Monitor, Pencil, Play, Plus, Smartphone, Users, Video, X } from "lucide-react";
import { AGE_ORDER, ROOM_TYPES, type Preset, type RoomType, type ScoringStyle, type SetupType } from "@/engine/types";
import { getCatalogEntry, READY_GAMES } from "@/games/catalog";
import { getClientId, newSessionId, trackCheckpoint } from "@/lib/analytics-client";
import { ROOM_NAME } from "@/lib/brand";
import { useSessionCopy } from "@/lib/day-part";
import { getSocket } from "@/lib/socket-client";
import { setDeviceToken } from "@/lib/storage";
import { readLocal, writeLocal } from "@/household/client";
import type { LastNightDoc } from "@/household/docs";
import { NameThem } from "@/household/NameThem";
import { SaveStatus } from "@/household/SaveStatus";
import { useFamily } from "@/profiles/useFamily";
import type { Member } from "@/profiles/types";
import { Avatar } from "@/ui-kit/Avatar";
import { AGE_LABEL } from "@/ui-kit/people";
import { PlayerForm } from "@/ui-kit/PlayerForm";
import { ScreenShell } from "@/ui-kit/ScreenShell";
import { saveLocalSetup } from "@/ui-kit/session/local-setup";
import { PlaylistEditor } from "@/ui-kit/session/PlaylistEditor";

const SETUPS: Array<{ id: SetupType; title: string; note: string; icon: typeof Smartphone }> = [
  { id: "local", title: "One device", note: "Pass it round", icon: Smartphone },
  { id: "tv", title: "TV + phones", note: "Big screen", icon: Monitor },
  { id: "phones", title: "Phones only", note: "Everyone's own", icon: Users },
  { id: "remote", title: "Remote", note: "Video call", icon: Video },
];

/** What this household chose last time, so the next session is one tap (saved with the family). */
type LastNight = Pick<LastNightDoc, "picked" | "playlist" | "roomType"> & { setup?: SetupType; difficulty?: Preset };

function loadLastNight(): LastNight {
  return readLocal("last_night");
}

function isSetup(value: unknown): value is SetupType {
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
      <legend className="mb-1 font-display text-base font-bold">{label}</legend>
      <div className={`grid gap-2 ${options.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            disabled={o.disabled}
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
            className={`min-h-12 rounded-2xl border-2 border-line font-display font-bold transition disabled:opacity-40 ${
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

function Section({ n, title, aside, children }: { n: number; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl font-extrabold">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-inverse text-sm text-on-inverse">{n}</span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Start a game night on one page: where, who, what, then one Start button. */
function StartGameSession() {
  const router = useRouter();
  const params = useSearchParams();
  const copy = useSessionCopy();
  const presetGame = getCatalogEntry(params.get("game") ?? "")?.id;
  const { members, unnamed, loaded, save, name, remove } = useFamily();

  const [setup, setSetup] = useState<SetupType>("local");
  const [roomType, setRoomType] = useState<RoomType | undefined>(undefined);
  const [picked, setPicked] = useState<string[]>([]);
  const [playlist, setPlaylist] = useState<string[]>(READY_GAMES.map((g) => g.id));
  const [difficulty, setDifficulty] = useState<Preset>("easy");
  const [scoring, setScoring] = useState<ScoringStyle>("solo");
  /** New phones may join after the first game starts */
  const [lateJoiners, setLateJoiners] = useState(false);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ids] = useState(() => ({ sessionId: newSessionId(), clientId: undefined as string | undefined }));

  // Remember last night's choices; a game picked on Home goes first
  useEffect(() => {
    if (!loaded) return;
    const last = loadLastNight();
    const urlSetup = params.get("setup");
    setSetup(isSetup(urlSetup) ? urlSetup : isSetup(last.setup) ? last.setup : "local");
    if (last.roomType) setRoomType(last.roomType);
    setPicked((last.picked ?? []).filter((id) => members.some((m) => m.id === id)));
    if (presetGame) setPlaylist([presetGame]);
    else if (last.playlist?.length) setPlaylist(last.playlist.filter((id) => getCatalogEntry(id)?.status === "ready"));
    if (last.difficulty) setDifficulty(last.difficulty);
    ids.clientId = getClientId();
    trackCheckpoint({ kind: "setup_started", sessionId: ids.sessionId, clientId: ids.clientId, data: { fromGame: presetGame ?? "" } });
    // Runs once the saved family has loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const local = setup === "local";
  const people = useMemo(
    () => picked.map((id) => members.find((m) => m.id === id)).filter((m): m is Member => !!m),
    [picked, members]
  );
  // The host is the first adult picked (or whoever was picked first)
  const host = people.find((p) => AGE_ORDER[p.ageGroup] >= AGE_ORDER.adult) ?? people[0];
  const ordered = host ? [host, ...people.filter((p) => p.id !== host.id)] : people;
  const youngest = people.reduce<Member | undefined>((y, p) => (!y || AGE_ORDER[p.ageGroup] < AGE_ORDER[y.ageGroup] ? p : y), undefined);
  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const surprise = () => {
    const age = youngest ? AGE_ORDER[youngest.ageGroup] : AGE_ORDER.adult;
    const suited = READY_GAMES.filter((g) => AGE_ORDER[g.minAge] <= age);
    const pool = suited.length > 0 ? suited : READY_GAMES;
    setPlaylist(Array.from({ length: 3 }, (_, i) => pool[(i + Math.floor(Math.random() * pool.length)) % pool.length].id));
  };

  const start = () => {
    if (!host || playlist.length === 0) return;
    setError(null);
    writeLocal("last_night", { setup, roomType, picked, playlist, difficulty, updatedAt: Date.now() });

    if (local) {
      saveLocalSetup({
        players: ordered.map(({ name, avatar, ageGroup }) => ({ name, avatar, ageGroup })),
        playlist,
        difficulty,
        scoring,
        roomType,
        sessionId: ids.sessionId,
        clientId: ids.clientId,
      });
      router.push("/local");
      return;
    }

    setBusy(true);
    const socket = getSocket();
    socket.timeout(8000).emit(
      "room:create",
      {
        playlist,
        hostName: host.name,
        avatar: host.avatar,
        ageGroup: host.ageGroup,
        difficulty,
        setupType: setup,
        roomType,
        scoring,
        lateJoiners,
        sessionId: ids.sessionId,
        clientId: ids.clientId,
      },
      async (err: Error | null, res?: { ok: boolean; code?: string; deviceToken?: string; error?: string }) => {
        if (err) {
          setBusy(false);
          setError("Couldn't reach the server. Check your connection and try again.");
          return;
        }
        if (!res?.ok || !res.code) {
          setBusy(false);
          setError(res?.error ?? "Couldn't open the room. Try again.");
          return;
        }
        if (res.deviceToken) setDeviceToken(res.code, res.deviceToken);
        // Everyone else picked here shares the host's phone
        for (const p of ordered.slice(1)) {
          await new Promise<void>((done) =>
            socket.timeout(5000).emit("room:add-player", { name: p.name, avatar: p.avatar, ageGroup: p.ageGroup }, () => done())
          );
        }
        router.push(`/play/${res.code}`);
      }
    );
  };

  const canStart = people.length > 0 && playlist.length > 0 && !editing && !busy;

  return (
    <ScreenShell backHref="/" width="medium">
      <h1 className="mb-5 font-display text-[30px] font-extrabold">{copy.startHeading}</h1>

      <div className="flex flex-col gap-7">
        <Section n={1} title="Where are you playing?">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="radiogroup" aria-label="Where are you playing?">
            {SETUPS.map(({ id, title, note, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={setup === id}
                onClick={() => setSetup(id)}
                className={`flex min-h-[64px] items-center gap-2.5 rounded-2xl border-2 border-line px-3 text-left transition ${
                  setup === id ? "sb-pressed bg-a-spot text-ink-fixed" : "bg-card"
                }`}
              >
                <Icon className="h-6 w-6 shrink-0" />
                <span>
                  <span className="block font-display font-bold leading-tight">{title}</span>
                  <span className="block text-xs opacity-75">{note}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-1.5 pt-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">Which room? (optional)</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Which room? (optional)">
              {ROOM_TYPES.map((r) => {
                const active = roomType === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setRoomType(active ? undefined : r.id)}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 px-3 text-sm font-bold transition ${
                      active ? "border-line bg-inverse text-on-inverse" : "border-line/30 bg-card text-ink hover:border-line"
                    }`}
                  >
                    <span aria-hidden>{r.icon}</span> {r.label}
                  </button>
                );
              })}
            </div>
          </div>
        </Section>

        <Section
          n={2}
          title={local ? "Who's playing?" : "Who's on this phone?"}
          aside={
            members.length > 0 && (
              <span className="flex items-center gap-3">
                <span className="font-bold text-muted">{people.length} picked</span>
                <button
                  type="button"
                  aria-pressed={editing}
                  onClick={() => setEditing((v) => !v)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-line bg-card px-3.5 text-sm font-bold"
                >
                  {editing ? <Check className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
                  {editing ? "Done" : "Edit family"}
                </button>
              </span>
            )
          }
        >
          <p className="-mt-1 text-sm text-muted">
            {editing
              ? "Tap someone to remove them from your family (on every device)."
              : local
                ? "Tap to add or take out."
                : `Pick yourself and anyone sharing your phone. Others join from their own phones once ${ROOM_NAME} is open.`}
          </p>
          {!editing && <NameThem people={unnamed} onName={name} />}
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
                    } else toggle(m.id);
                  }}
                  className={`relative flex flex-col items-center gap-1 rounded-2xl border-2 p-2.5 transition ${
                    editing
                      ? "border-dashed border-a-ws bg-card"
                      : on
                        ? "sb-pressed border-line bg-badge-green text-badge-green-ink"
                        : "border-line/30 bg-card opacity-80 hover:opacity-100"
                  }`}
                >
                  {(editing || on) && (
                    <span
                      className={`absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-line ${
                        editing ? "bg-a-ws text-on-accent" : "bg-a-spot text-ink-fixed"
                      }`}
                    >
                      {editing ? <X className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                    </span>
                  )}
                  <Avatar avatar={m.avatar} colorKey={m.id} size={56} dimmed={!on && !editing} />
                  <span className="font-display font-bold">{m.name}</span>
                  <span className="text-xs">
                    {editing ? "Forget" : on ? `${AGE_LABEL[m.ageGroup]}${host?.id === m.id ? " · host" : ""}` : "Tap to add"}
                  </span>
                </button>
              );
            })}
            {!editing && (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="flex min-h-[112px] flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-dash bg-card p-2.5"
              >
                <Plus className="h-7 w-7" />
                <span className="font-display font-bold">Add {members.length ? "someone" : "a player"}</span>
                <span className="text-xs text-muted">no sign-in</span>
              </button>
            )}
          </div>
          {adding && (
            <div className="sb-card p-4">
              <PlayerForm
                submitLabel={copy.addToSession}
                onCancel={() => setAdding(false)}
                onSubmit={(draft) => {
                  // Saved to the family (online) so next time it's one tap, on any device
                  const member = save(draft);
                  setPicked((list) => [...list, member.id]);
                  setAdding(false);
                }}
              />
            </div>
          )}
          {(members.length > 0 || unnamed.length > 0) && <SaveStatus className="self-start" />}
        </Section>

        <Section n={3} title="What shall we play?">
          <PlaylistEditor playlist={playlist} onChange={setPlaylist} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={surprise} className="min-h-11 rounded-full border-2 border-line bg-card px-4 font-bold">
              Surprise us{youngest ? ` (picks for ${youngest.name})` : ""}
            </button>
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore((v) => !v)}
              className="inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-line bg-card px-4 font-bold"
            >
              More options <ChevronDown className={`h-4 w-4 transition ${more ? "rotate-180" : ""}`} />
            </button>
          </div>
          {more && (
            <div className="grid gap-4 sm:grid-cols-2">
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
              <Segmented<ScoringStyle>
                label="How do we score?"
                value={scoring}
                onChange={setScoring}
                options={[
                  { id: "solo", label: "Everyone" },
                  { id: "coop", label: "Co-op" },
                ]}
              />
              {!local && (
                <Segmented<"closed" | "open">
                  label="Late arrivals"
                  value={lateJoiners ? "open" : "closed"}
                  onChange={(v) => setLateJoiners(v === "open")}
                  options={[
                    { id: "closed", label: "Room closes at start" },
                    { id: "open", label: "Can join between games" },
                  ]}
                />
              )}
            </div>
          )}
        </Section>
      </div>

      {error && <p className="mt-5 rounded-2xl bg-a-ws/12 px-4 py-2 font-bold text-a-ws">{error}</p>}
      <div className="sticky bottom-0 -mx-5 mt-6 bg-gradient-to-t from-page via-page to-transparent px-5 pb-4 pt-6 md:-mx-8 md:px-8">
        <button
          type="button"
          disabled={!canStart}
          onClick={start}
          className="sb-button min-h-[66px] w-full bg-a-ws text-[22px] text-on-accent disabled:opacity-50 md:mx-auto md:flex md:max-w-md"
        >
          <Play className="h-6 w-6 fill-current" />
          {busy ? "Opening…" : !people.length ? "Pick who's playing" : local ? "Start playing" : "Open the Common Room"}
        </button>
      </div>
    </ScreenShell>
  );
}

export default function HostPage() {
  return (
    <Suspense>
      <StartGameSession />
    </Suspense>
  );
}
