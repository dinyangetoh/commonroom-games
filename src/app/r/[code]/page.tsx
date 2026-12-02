"use client";

import { use, useEffect, useMemo, useState } from "react";
import {
  AVATARS,
  effectiveRules,
  type AgeGroup,
  type GameConfig,
  type GameEvent,
} from "@/games/wordshift/core";
import { ResultHeadline } from "@/games/wordshift/components/ResultHeadline";
import { getSocket } from "@/lib/socket-client";
import { getRoomPlayerToken, setRoomPlayerToken } from "@/lib/storage";
import type { RoomSnapshot } from "@/engine/types";
import { describeWordShiftEvents, type WordShiftSnapshot } from "@/games/wordshift/protocol";
import { REACTION_EMOJIS } from "@/engine/schemas";
import { sendWordShiftAction, sendWordShiftHostCommand } from "@/games/wordshift/online";
import { useOnlineRoomStore } from "@/stores/online-room";
import { Navbar } from "@/ui-kit/Navbar";
import { QrCodeCard } from "@/ui-kit/QrCodeCard";
import { ConfigPanel } from "@/games/wordshift/components/ConfigPanel";
import { WordTiles } from "@/games/wordshift/components/WordTiles";
import { WordLadder } from "@/games/wordshift/components/WordLadder";
import { TurnTimer } from "@/games/wordshift/components/TurnTimer";
import { AwardsShowcase, Scoreboard } from "@/games/wordshift/components/Scoreboard";
import { WordInput } from "@/games/wordshift/components/WordInput";
import {
  Bell,
  Check,
  Crown,
  Lock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  Unlock,
  UserX,
  X,
} from "lucide-react";

export default function PhoneRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: rawCode } = use(params);
  const code = rawCode.toUpperCase();

  const {
    snapshot: rawSnapshot,
    myPlayerId,
    lastError,
    shakeKey,
    eventBanner,
    reactions,
    setConnected,
    setSnapshot,
    setMyPlayerId,
    setError,
    setBanner,
    pushReaction,
    clearBanner,
    reset,
  } = useOnlineRoomStore();
  const snapshot = rawSnapshot as WordShiftSnapshot | null;

  // Join form state
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState<string>(AVATARS[1]);
  const [ageGroup, setAgeGroup] = useState<AgeGroup>("adult");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [checkedReconnect, setCheckedReconnect] = useState(false);

  // Shared child seat state
  const [showAddChild, setShowAddChild] = useState(false);
  const [childName, setChildName] = useState("");
  const [childAvatar, setChildAvatar] = useState<string>(AVATARS[3]);

  // Countdown tick
  const [countdownNum, setCountdownNum] = useState<number>(3);

  useEffect(() => {
    const socket = getSocket();

    const onConnect = () => {
      setConnected(true);
      const token = getRoomPlayerToken(code);
      if (token) {
        socket.emit(
          "room:join",
          { code, playerToken: token },
          (res: {
            ok: boolean;
            playerId?: string;
            snapshot?: RoomSnapshot;
          }) => {
            if (res?.ok && res.snapshot) {
              setSnapshot(res.snapshot);
              if (res.playerId) setMyPlayerId(res.playerId);
            }
            setCheckedReconnect(true);
          }
        );
      } else {
        setCheckedReconnect(true);
      }
    };

    const onDisconnect = () => setConnected(false);
    const onRoomState = (next: RoomSnapshot) => {
      if (next.code === code) {
        setSnapshot(next);
      }
    };
    const onGameEvent = (events: GameEvent[]) => {
      const banner = describeWordShiftEvents(events);
      if (banner) setBanner(banner);
      setTimeout(() => clearBanner(), 4500);
    };
    const onRejected = (payload: { reason: string; message: string }) => {
      setError(payload.message, true);
    };
    const onReaction = (payload: { playerName: string; emoji: string; at: number }) => {
      pushReaction(payload);
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("room:state", onRoomState);
    socket.on("game:event", onGameEvent);
    socket.on("game:rejected", onRejected);
    socket.on("room:reaction", onReaction);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("room:state", onRoomState);
      socket.off("game:event", onGameEvent);
      socket.off("game:rejected", onRejected);
      socket.off("room:reaction", onReaction);
      reset();
    };
  }, [
    code,
    setConnected,
    setSnapshot,
    setMyPlayerId,
    setError,
    setBanner,
    pushReaction,
    clearBanner,
    reset,
  ]);

  // Countdown visual effect
  useEffect(() => {
    if (snapshot?.phase !== "COUNTDOWN" || !snapshot.countdownEndsAt) return;
    const endsAt = snapshot.countdownEndsAt;
    const id = setInterval(() => {
      const rem = Math.max(1, Math.ceil((endsAt - Date.now()) / 1000));
      setCountdownNum(rem);
    }, 100);
    return () => clearInterval(id);
  }, [snapshot?.phase, snapshot?.countdownEndsAt]);

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setJoining(true);
    setJoinError(null);
    const socket = getSocket();
    socket.emit(
      "room:join",
      { code, name: name.trim(), avatar, ageGroup },
      (res: {
        ok: boolean;
        playerId?: string;
        playerToken?: string;
        snapshot?: RoomSnapshot;
        error?: string;
      }) => {
        setJoining(false);
        if (!res?.ok || !res.snapshot) {
          setJoinError(res?.error ?? "Could not join room.");
          return;
        }
        if (res.playerToken) setRoomPlayerToken(code, res.playerToken);
        if (res.playerId) setMyPlayerId(res.playerId);
        setSnapshot(res.snapshot);
      }
    );
  };

  const handleAddSharedChild = (e: React.FormEvent) => {
    e.preventDefault();
    if (!childName.trim()) return;
    getSocket().emit(
      "room:add-shared-player",
      { name: childName.trim(), avatar: childAvatar, ageGroup: "junior" },
      (res: { ok: boolean; error?: string }) => {
        if (res?.ok) {
          setChildName("");
          setShowAddChild(false);
        } else if (res?.error) {
          setError(res.error);
        }
      }
    );
  };

  const mySeats = useMemo(() => {
    if (!snapshot || !myPlayerId) return [];
    return snapshot.players.filter(
      (p) => p.id === myPlayerId || p.sharedByPlayerId === myPlayerId
    );
  }, [snapshot, myPlayerId]);

  const isHost = Boolean(snapshot?.players.find((p) => p.id === myPlayerId)?.isHost);
  const game = snapshot?.game ?? null;
  const currentStep = game ? game.ladder[game.ladder.length - 1] : null;
  const activeTurnPlayer = game ? game.players[game.turnIndex] : null;
  const myActiveSeat =
    game && activeTurnPlayer
      ? mySeats.find((s) => s.id === activeTurnPlayer.id) ?? null
      : null;

  const isArena = game?.config.mode === "fastest";
  const alreadySubmittedArena = Boolean(
    isArena && game?.arenaSubmissions.some((s) => s.playerId === myPlayerId)
  );
  const canInputNow = Boolean(
    game &&
      !snapshot?.paused &&
      (isArena ? !alreadySubmittedArena : Boolean(myActiveSeat))
  );

  // Check if my turn is immediately next
  const isMyTurnNext = useMemo(() => {
    if (!game || isArena || myActiveSeat || game.players.length < 2) return false;
    const nextIdx =
      (game.turnIndex + game.turnDirection + game.players.length) % game.players.length;
    const nextPlayer = game.players[nextIdx];
    return mySeats.some((s) => s.id === nextPlayer?.id);
  }, [game, isArena, myActiveSeat, mySeats]);

  const activePlayerForRules = useMemo(() => {
    if (!game) return null;
    if (isArena) return game.players.find((p) => p.id === myPlayerId) ?? game.players[0];
    return activeTurnPlayer;
  }, [game, isArena, myPlayerId, activeTurnPlayer]);

  const activeRules = useMemo(() => {
    if (!game || !activePlayerForRules) return null;
    const wordsBuilt = game.ladder.filter((s) => s.playerId !== null).length;
    return effectiveRules(
      game.config,
      activePlayerForRules,
      game.activeModifier,
      game.round,
      wordsBuilt
    );
  }, [game, activePlayerForRules]);

  const handleUpdateConfig = (
    next: GameConfig,
    preset?: "easy" | "normal" | "hard" | "custom"
  ) => {
    getSocket().emit("room:update-config", {
      preset,
      config: {
        mode: next.mode,
        playStyle: next.playStyle,
        preset: next.preset,
        wordLength: next.wordLength,
        lettersPerTurn: next.lettersPerTurn,
        position: next.position,
        turnSeconds: next.turnSeconds,
        triesPerTurn: next.triesPerTurn,
        hints: next.hints,
        dictionary: next.dictionary,
        mistakePenalty: next.mistakePenalty,
        end: next.end,
        chainOption: next.chainOption,
        handicaps: next.handicaps,
        modifierCards: next.modifierCards,
        coop: next.coop,
        allowedInputs: next.allowedInputs,
      },
    });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        {/* Floating emoji reactions */}
        {reactions.length > 0 && (
          <div className="pointer-events-none fixed bottom-20 right-6 z-50 flex flex-col items-end gap-1">
            {reactions.slice(-4).map((r) => (
              <div
                key={r.id}
                className="animate-float-up rounded-full bg-white/95 border border-[#E8E0D2] px-3 py-1 shadow-md text-sm font-bold flex items-center gap-1.5"
              >
                <span className="text-xl">{r.emoji}</span>
                <span className="text-xs text-[#5C5876]">{r.playerName}</span>
              </div>
            ))}
          </div>
        )}

        {/* JOIN FORM (not yet seated in room) */}
        {!snapshot && (
          <div className="mx-auto max-w-md py-6">
            {!checkedReconnect ? (
              <div className="text-center py-12 text-sm font-semibold text-[#5C5876]">
                Connecting to room <span className="font-mono font-bold">{code}</span>...
              </div>
            ) : (
              <form
                onSubmit={handleJoinRoom}
                className="rounded-[2rem] border border-[#E8E0D2] bg-white p-6 sm:p-8 shadow-sm space-y-5"
              >
                <div className="text-center space-y-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF7F0] border border-[#E8E0D2] px-3 py-1 text-xs font-extrabold tracking-widest text-[#1C1936]">
                    ROOM {code}
                  </div>
                  <h1 className="font-display text-3xl font-bold text-[#1C1936]">
                    Join WordShift
                  </h1>
                  <p className="text-xs text-[#5C5876]">
                    No account needed — pick your name, avatar, and age group.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#5C5876] mb-1">
                    Your Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your name"
                    maxLength={16}
                    required
                    autoFocus
                    className="w-full rounded-2xl border-2 border-[#DED5C5] bg-[#FAF7F0] px-4 py-3 text-lg font-bold text-[#1C1936] focus:border-[#EE5A3B] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#5C5876] mb-1.5">
                    Avatar
                  </label>
                  <div className="grid grid-cols-8 gap-1.5">
                    {AVATARS.map((av) => (
                      <button
                        key={av}
                        type="button"
                        onClick={() => setAvatar(av)}
                        className={`h-9 w-9 rounded-xl text-xl flex items-center justify-center border transition ${
                          avatar === av
                            ? "border-[#EE5A3B] bg-[#FFF1EC] scale-110"
                            : "border-transparent hover:bg-[#FAF7F0]"
                        }`}
                      >
                        {av}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#5C5876] mb-1.5">
                    Age Group (Handicaps)
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: "junior", label: "Junior (6–9)", sub: "×2 time · hints" },
                        { id: "teen", label: "Teen (10–14)", sub: "×1.5 time" },
                        { id: "adult", label: "Adult", sub: "Standard" },
                        { id: "pro", label: "Pro", sub: "×0.5 time · hard" },
                      ] as const
                    ).map((ag) => (
                      <button
                        key={ag.id}
                        type="button"
                        onClick={() => setAgeGroup(ag.id)}
                        className={`rounded-xl border px-3 py-2 text-left transition ${
                          ageGroup === ag.id
                            ? "border-[#EE5A3B] bg-[#FFF4F1] text-[#1C1936]"
                            : "border-[#EAE2D4] bg-[#FAF7F0] text-[#5C5876]"
                        }`}
                      >
                        <div className="text-xs font-bold">{ag.label}</div>
                        <div className="text-[10px] opacity-75">{ag.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {joinError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-bold text-rose-700">
                    {joinError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={joining || !name.trim()}
                  className="w-full rounded-2xl bg-[#EE5A3B] py-3.5 font-display text-xl font-bold text-white tile-bevel-active hover:bg-[#DC4B2D] disabled:opacity-50 transition"
                >
                  {joining ? "Joining..." : "Join Room"}
                </button>
              </form>
            )}
          </div>
        )}

        {/* LOBBY PHASE */}
        {snapshot && snapshot.phase === "LOBBY" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: QR Code + Players */}
              <div className="lg:col-span-5 space-y-4">
                <QrCodeCard code={snapshot.code} />

                <div className="rounded-3xl border border-[#E8E0D2] bg-white p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-[#1C1936]">
                      Players ({snapshot.players.length})
                    </h2>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() =>
                          getSocket().emit("room:lock", { locked: !snapshot.locked })
                        }
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold ${
                          snapshot.locked
                            ? "border-amber-400 bg-amber-50 text-amber-800"
                            : "border-[#DED5C5] text-[#5C5876]"
                        }`}
                      >
                        {snapshot.locked ? (
                          <>
                            <Lock className="h-3.5 w-3.5" /> Locked
                          </>
                        ) : (
                          <>
                            <Unlock className="h-3.5 w-3.5" /> Open
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {snapshot.players.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-2xl border border-[#EAE2D4] bg-[#FAF7F0] px-3 py-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-2xl">{p.avatar}</span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-sm truncate text-[#1C1936]">
                                {p.name}
                                {p.id === myPlayerId ? " (You)" : ""}
                              </span>
                              {p.isHost && (
                                <Crown className="h-3.5 w-3.5 text-[#F5A623] shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-[#6D6885] capitalize">
                              {p.ageGroup}
                              {p.sharedByPlayerId ? " · Shared phone" : ""}
                              {!p.connected ? " · Reconnecting..." : ""}
                            </div>
                          </div>
                        </div>

                        {isHost && !p.isHost && (
                          <button
                            type="button"
                            onClick={() =>
                              getSocket().emit("player:kick", { playerId: p.id })
                            }
                            className="rounded-lg p-1.5 text-[#8A849E] hover:text-rose-600"
                            title="Remove player"
                          >
                            <UserX className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Share phone with a child */}
                  {!showAddChild ? (
                    <button
                      type="button"
                      onClick={() => setShowAddChild(true)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#CBBFA8] py-2 text-xs font-bold text-[#5C5876] hover:border-[#EE5A3B] hover:text-[#EE5A3B]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add a child sharing this phone
                    </button>
                  ) : (
                    <form
                      onSubmit={handleAddSharedChild}
                      className="rounded-2xl border border-[#E5DDD0] bg-[#FAF7F0] p-3 space-y-2"
                    >
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={childName}
                          onChange={(e) => setChildName(e.target.value)}
                          placeholder="Child's name"
                          maxLength={16}
                          className="w-full rounded-xl border border-[#DED5C5] bg-white px-3 py-1.5 text-sm font-semibold"
                        />
                        <button
                          type="submit"
                          className="rounded-xl bg-[#0F766E] px-3 py-1.5 text-xs font-bold text-white"
                        >
                          Add
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowAddChild(false)}
                          className="rounded-xl p-1.5 text-[#5C5876]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex gap-1">
                        {AVATARS.slice(0, 8).map((av) => (
                          <button
                            key={av}
                            type="button"
                            onClick={() => setChildAvatar(av)}
                            className={`h-7 w-7 rounded-lg text-base ${
                              childAvatar === av ? "bg-[#FFF1EC] border border-[#EE5A3B]" : ""
                            }`}
                          >
                            {av}
                          </button>
                        ))}
                      </div>
                    </form>
                  )}
                </div>
              </div>

              {/* Right: Host Config + Start */}
              <div className="lg:col-span-7 rounded-3xl border border-[#E8E0D2] bg-white p-5 space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-[#1C1936]">
                    Game Rules
                  </h2>
                  {!isHost && (
                    <span className="text-xs font-semibold text-[#6D6885]">
                      Waiting for host to start…
                    </span>
                  )}
                </div>

                <ConfigPanel
                  config={snapshot.config}
                  onChange={handleUpdateConfig}
                  disabled={!isHost}
                  allowArena
                />

                {isHost && (
                  <button
                    type="button"
                    onClick={() => getSocket().emit("game:start")}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#EE5A3B] py-4 font-display text-xl font-bold text-white tile-bevel-active hover:bg-[#DC4B2D] transition"
                  >
                    <Play className="h-5 w-5 fill-current" />
                    Start Game ({snapshot.players.length}{" "}
                    {snapshot.players.length === 1 ? "player" : "players"})
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* COUNTDOWN PHASE */}
        {snapshot && snapshot.phase === "COUNTDOWN" && (
          <div className="py-20 text-center space-y-4 animate-pop">
            <div className="text-sm font-extrabold uppercase tracking-widest text-[#EE5A3B]">
              Get Ready!
            </div>
            <div className="font-display text-8xl sm:text-9xl font-bold text-[#1C1936]">
              {countdownNum}
            </div>
            <p className="text-sm font-semibold text-[#5C5876]">
              Change one letter. Make a new word.
            </p>
          </div>
        )}

        {/* PLAYING PHASE */}
        {snapshot && snapshot.phase === "PLAYING" && game && currentStep && activeRules && (
          <div className="space-y-4">
            {/* Top Status Bar */}
            <div className="rounded-3xl border border-[#E8E0D2] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {isArena ? (
                  <span className="font-display text-lg font-bold text-[#EE5A3B]">
                    Arena Word {game.arenaWordIndex} / {game.config.end.value ?? 15}
                  </span>
                ) : (
                  <>
                    <span className="text-2xl">{activeTurnPlayer?.avatar}</span>
                    <div>
                      <div className="font-display text-lg font-bold text-[#1C1936]">
                        {myActiveSeat
                          ? myActiveSeat.id === myPlayerId
                            ? "Your turn!"
                            : `${myActiveSeat.name}'s turn (this phone)!`
                          : `${activeTurnPlayer?.name}'s turn`}
                      </div>
                      <div className="text-xs font-semibold text-[#6D6885]">
                        Round {game.round} · Room {snapshot.code}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-3">
                <TurnTimer
                  endsAt={
                    isArena && game.arenaGraceEndsAt
                      ? game.arenaGraceEndsAt
                      : game.turnEndsAt
                  }
                  totalSeconds={
                    isArena && game.arenaGraceEndsAt ? 2 : activeRules.turnSeconds
                  }
                  paused={snapshot.paused}
                  isBombMode={game.config.mode === "bomb"}
                />

                {isHost && (
                  <button
                    type="button"
                    onClick={() =>
                      getSocket().emit(snapshot.paused ? "game:resume" : "game:pause")
                    }
                    className="rounded-xl border border-[#DED5C5] bg-[#FAF7F0] p-2.5 text-[#1C1936] hover:bg-[#EFE8DB]"
                    title={snapshot.paused ? "Resume game" : "Pause game"}
                  >
                    {snapshot.paused ? (
                      <Play className="h-4 w-4" />
                    ) : (
                      <Pause className="h-4 w-4" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {snapshot.paused && (
              <div className="rounded-2xl bg-amber-100 border border-amber-300 px-4 py-3 text-center text-sm font-bold text-amber-900">
                Game paused by host.
              </div>
            )}

            {game.config.mode === "target" && game.config.targetWord && (
              <div className="rounded-2xl border border-[#0F766E]/30 bg-[#0F766E]/10 px-4 py-2.5 flex items-center justify-between text-sm font-bold text-[#0F766E]">
                <span className="inline-flex items-center gap-1.5">
                  <Target className="h-4 w-4" />
                  Target: <span className="font-display text-lg">{game.config.targetWord}</span>
                </span>
                <span>Steps: {game.ladder.filter((s) => s.playerId).length}</span>
              </div>
            )}

            {game.activeModifier && (
              <div className="rounded-2xl border border-[#F5A623]/50 bg-[#FEF3C7] px-4 py-2.5 flex items-center gap-2 text-xs font-bold text-[#92400E]">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>
                  {game.activeModifier.name}: {game.activeModifier.description}
                </span>
              </div>
            )}

            {eventBanner && (
              <div className="rounded-2xl bg-[#1C1936] px-4 py-2.5 text-center text-sm font-bold text-white animate-pop">
                {eventBanner}
              </div>
            )}

            {/* Pending Challenge Banner (Host Approve / Reject) */}
            {snapshot.game?.pendingChallenge && (
              <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
                  <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" />
                  <span>
                    {snapshot.game.pendingChallenge.playerName} challenges{" "}
                    <strong className="font-display text-base">
                      {snapshot.game.pendingChallenge.word}
                    </strong>{" "}
                    as a real word!
                  </span>
                </div>
                {isHost ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        sendWordShiftHostCommand({ type: "resolveChallenge", approve: true })
                      }
                      className="inline-flex items-center gap-1 rounded-xl bg-[#0F766E] px-3.5 py-1.5 text-xs font-bold text-white"
                    >
                      <Check className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        sendWordShiftHostCommand({ type: "resolveChallenge", approve: false })
                      }
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white"
                    >
                      <X className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                ) : (
                  <span className="text-xs font-semibold text-amber-800">
                    Waiting for host decision…
                  </span>
                )}
              </div>
            )}

            {isMyTurnNext && (
              <div className="rounded-2xl border border-[#EE5A3B]/40 bg-[#FFF4F1] px-4 py-2.5 flex items-center justify-center gap-2 text-sm font-bold text-[#EE5A3B]">
                <Bell className="h-4 w-4" />
                Heads up — your turn is next!
              </div>
            )}

            {/* Main Play Area */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-3xl border border-[#E8E0D2] bg-white p-5 sm:p-6 space-y-4">
                {canInputNow ? (
                  <>
                    <WordInput
                      currentWord={currentStep.word}
                      lettersPerTurn={activeRules.lettersPerTurn}
                      positionRule={activeRules.position}
                      lastChangedAt={currentStep.changedAt}
                      hintIndex={game.activeHintPosition}
                      hintsLeft={
                        activeRules.hintsUnlimited
                          ? null
                          : activePlayerForRules?.hintsLeft ?? 0
                      }
                      allowedInputs={game.config.allowedInputs}
                      defaultInput={
                        isArena || game.config.mode === "bomb"
                          ? "grid"
                          : game.config.preset === "easy"
                          ? "draw"
                          : "grid"
                      }
                      isCasualEasy={game.config.preset === "easy"}
                      errorMessage={lastError}
                      shakeKey={shakeKey}
                      showHint={!isArena}
                      showPass={!isArena}
                      onSubmit={(word, meta) => {
                        setError(null);
                        sendWordShiftAction(
                          { type: "submit", word, lucky: meta?.lucky },
                          myActiveSeat?.id ?? myPlayerId ?? undefined
                        );
                      }}
                      onHint={() =>
                        sendWordShiftAction({ type: "hint" }, myActiveSeat?.id ?? myPlayerId ?? undefined)
                      }
                      onPass={
                        game.config.mode === "bomb"
                          ? undefined
                          : () =>
                              sendWordShiftAction({ type: "pass" }, myActiveSeat?.id ?? myPlayerId ?? undefined)
                      }
                    />

                    {/* Challenge button when player's word was rejected as notAWord */}
                    {game.lastRejected?.reason === "notAWord" &&
                      mySeats.some((s) => s.id === game.lastRejected?.playerId) &&
                      !snapshot.game?.pendingChallenge && (
                        <div className="text-center">
                          <button
                            type="button"
                            onClick={() => sendWordShiftAction({ type: "challenge" })}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Challenge &ldquo;{game.lastRejected.word}&rdquo; with host
                          </button>
                        </div>
                      )}
                  </>
                ) : (
                  <div className="py-6 text-center space-y-5">
                    <WordTiles
                      word={currentStep.word}
                      changedIndices={currentStep.changedAt}
                      size="lg"
                    />
                    <p className="text-sm font-semibold text-[#5C5876]">
                      {isArena && alreadySubmittedArena
                        ? "Answer locked in! Waiting for the 2s grace window…"
                        : `Watching ${activeTurnPlayer?.name} make a move…`}
                    </p>

                    {/* Family-safe fixed emoji reactions */}
                    <div className="flex items-center justify-center gap-2 pt-2">
                      {REACTION_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() =>
                            getSocket().emit("room:reaction", { emoji: em })
                          }
                          className="h-11 w-11 rounded-2xl border border-[#EAE2D4] bg-[#FAF7F0] text-xl hover:scale-110 active:scale-95 transition"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Side: Scoreboard + Ladder */}
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-3xl border border-[#E8E0D2] bg-white p-4 space-y-3">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#6D6885]">
                    Live Scores
                  </h3>
                  <Scoreboard
                    players={game.players}
                    activePlayerId={isArena ? null : activeTurnPlayer?.id}
                    myPlayerId={myPlayerId}
                    isArena={isArena}
                    compact
                  />
                </div>

                <div className="rounded-3xl border border-[#E8E0D2] bg-white p-4 space-y-3 max-h-[320px] overflow-y-auto">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#6D6885]">
                    Word Ladder ({game.ladder.length})
                  </h3>
                  <WordLadder ladder={game.ladder} />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* GAME OVER PHASE */}
        {snapshot && snapshot.phase === "GAME_OVER" && game && (
          <div className="space-y-6 animate-pop">
            <div className="rounded-[2rem] border border-[#E8E0D2] bg-white p-6 sm:p-8 text-center space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-widest text-[#EE5A3B]">
                Final Whistle · Room {snapshot.code}
              </div>
              <ResultHeadline
                players={game.players}
                finishReason={game.finishReason}
                coop={game.config.coop}
              />
              {game.coopStars && (
                <div className="text-4xl">{"⭐".repeat(game.coopStars)}</div>
              )}

              {isHost ? (
                <div className="flex flex-wrap justify-center gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => getSocket().emit("game:start")}
                    className="inline-flex items-center gap-2 rounded-2xl bg-[#EE5A3B] px-6 py-3 font-display text-lg font-bold text-white tile-bevel-active"
                  >
                    <RefreshCw className="h-5 w-5" />
                    Play Again
                  </button>
                  <button
                    type="button"
                    onClick={() => getSocket().emit("game:return-lobby")}
                    className="inline-flex items-center gap-2 rounded-2xl border-2 border-[#DED5C5] bg-[#FAF7F0] px-5 py-3 font-display text-lg font-bold text-[#1C1936]"
                  >
                    Change Rules
                  </button>
                </div>
              ) : (
                <p className="text-xs font-semibold text-[#5C5876] pt-2">
                  Waiting for host to start another game…
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 space-y-5">
                <div className="rounded-3xl border border-[#E8E0D2] bg-white p-5 space-y-3">
                  <h3 className="font-display text-lg font-bold text-[#1C1936]">
                    Final Standings
                  </h3>
                  <Scoreboard players={game.players} myPlayerId={myPlayerId} isArena={isArena} />
                </div>
                <AwardsShowcase awards={snapshot.awards} />
              </div>

              <div className="lg:col-span-6 rounded-3xl border border-[#E8E0D2] bg-white p-5 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#1C1936]">
                  Full Word Ladder ({game.ladder.length})
                </h3>
                <WordLadder ladder={game.ladder} maxVisible={60} />
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
