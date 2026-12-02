"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AVATARS,
  createConfigFromPreset,
  type AgeGroup,
  type GameConfig,
} from "@/games/wordshift/core";
import { getSocket } from "@/lib/socket-client";
import { setRoomPlayerToken } from "@/lib/storage";
import { Navbar } from "@/ui-kit/Navbar";
import { ConfigPanel } from "@/games/wordshift/components/ConfigPanel";
import { Globe, Monitor, Play, Users } from "lucide-react";

function CreateOnlineRoomForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialSetup =
    (searchParams.get("setup") as "phones" | "tv" | "remote" | null) ?? "phones";

  const [setupType, setSetupType] = useState<"phones" | "tv" | "remote">(initialSetup);
  const [hostName, setHostName] = useState("");
  const [avatar, setAvatar] = useState<string>(AVATARS[0]);
  const [ageGroup, setAgeGroup] = useState<AgeGroup>("adult");
  const [config, setConfig] = useState<GameConfig>(() =>
    createConfigFromPreset("normal")
  );
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostName.trim()) {
      setError("Enter your host name first.");
      return;
    }
    setCreating(true);
    setError(null);

    const socket = getSocket();
    const presetToSend =
      config.preset === "custom" ? "normal" : config.preset;

    socket.emit(
      "room:create",
      {
        hostName: hostName.trim(),
        avatar,
        ageGroup,
        preset: presetToSend,
        setupType,
        config: {
          mode: config.mode,
          playStyle: config.playStyle,
          preset: config.preset,
          wordLength: config.wordLength,
          lettersPerTurn: config.lettersPerTurn,
          position: config.position,
          turnSeconds: config.turnSeconds,
          triesPerTurn: config.triesPerTurn,
          hints: config.hints,
          dictionary: config.dictionary,
          mistakePenalty: config.mistakePenalty,
          end: config.end,
          chainOption: config.chainOption,
          handicaps: config.handicaps,
          modifierCards: config.modifierCards,
          coop: config.coop,
          allowedInputs: config.allowedInputs,
        },
      },
      (res: { ok: boolean; code?: string; playerToken?: string; error?: string }) => {
        setCreating(false);
        if (!res?.ok || !res.code) {
          setError(res?.error ?? "Could not create room. Is the server running?");
          return;
        }
        if (res.playerToken) {
          setRoomPlayerToken(res.code, res.playerToken);
        }
        router.push(`/r/${res.code}`);
      }
    );
  };

  return (
    <form onSubmit={handleCreate} className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink">
          Host an Online Room
        </h1>
        <p className="text-sm text-muted">
          Get an instant 4-letter code, invite link, and QR code. Works for 2 to 100 players.
        </p>
      </div>

      {/* Setup selector */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(
          [
            {
              id: "phones",
              title: "Phones Only",
              desc: "Everyone watches & plays on their own phone",
              icon: Users,
            },
            {
              id: "tv",
              title: "TV + Phones",
              desc: "Big screen displays the board; phones are controllers",
              icon: Monitor,
            },
            {
              id: "remote",
              title: "Remote Call",
              desc: "Share the invite link over Zoom, FaceTime, or WhatsApp",
              icon: Globe,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = setupType === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSetupType(item.id)}
              className={`rounded-2xl border p-4 text-left transition ${
                active
                  ? "border-a-ws bg-a-ws/12 text-ink"
                  : "border-track bg-card text-ink hover:border-track"
              }`}
            >
              <Icon className={`h-5 w-5 mb-2 ${active ? "text-a-ws" : "text-muted"}`} />
              <div className="font-display font-bold text-base">{item.title}</div>
              <p className="text-xs text-muted mt-0.5">{item.desc}</p>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Host Profile Card */}
        <div className="lg:col-span-5 rounded-3xl border border-track bg-card p-5 space-y-4">
          <h2 className="font-display text-lg font-bold text-ink">
            Your Host Seat
          </h2>

          <div>
            <label className="block text-xs font-bold text-muted mb-1">
              Your Name
            </label>
            <input
              type="text"
              value={hostName}
              onChange={(e) => setHostName(e.target.value)}
              placeholder="e.g. Mum, David, Coach..."
              maxLength={16}
              required
              className="w-full rounded-2xl border border-track bg-page px-4 py-3 text-base font-bold text-ink focus:border-a-ws focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-muted mb-1.5">
              Pick an Avatar
            </label>
            <div className="grid grid-cols-8 gap-1.5">
              {AVATARS.map((av) => (
                <button
                  key={av}
                  type="button"
                  onClick={() => setAvatar(av)}
                  className={`h-9 w-9 rounded-xl text-xl flex items-center justify-center border transition ${
                    avatar === av
                      ? "border-a-ws bg-a-ws/12 scale-110"
                      : "border-transparent hover:bg-page"
                  }`}
                >
                  {av}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-muted mb-1.5">
              Age Group (for Handicaps)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(["junior", "teen", "adult", "pro"] as AgeGroup[]).map((ag) => (
                <button
                  key={ag}
                  type="button"
                  onClick={() => setAgeGroup(ag)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold capitalize ${
                    ageGroup === ag
                      ? "border-ink bg-inverse text-on-accent"
                      : "border-track bg-page text-muted"
                  }`}
                >
                  {ag}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Game Rules */}
        <div className="lg:col-span-7 rounded-3xl border border-track bg-card p-5 space-y-5">
          <ConfigPanel config={config} onChange={(next) => setConfig(next)} allowArena />

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-bold text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={creating}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-a-ws py-4 font-display text-xl font-bold text-on-accent tile-bevel-active hover:bg-a-ws disabled:opacity-50 transition"
          >
            <Play className="h-5 w-5 fill-current" />
            {creating ? "Creating Room..." : "Create Room & Get Code"}
          </button>
        </div>
      </div>
    </form>
  );
}

export default function PlayOnlinePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:py-8">
        <Suspense fallback={<div className="py-12 text-center text-sm text-muted">Loading...</div>}>
          <CreateOnlineRoomForm />
        </Suspense>
      </main>
    </div>
  );
}
