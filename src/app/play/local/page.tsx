"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyMove,
  AVATARS,
  computeAwards,
  createConfigFromPreset,
  createGame,
  createPlayer,
  Dictionary,
  effectiveRules,
  type AgeGroup,
  type GameConfig,
  type GameState,
} from "@/games/wordshift/core";
import {
  loadClientDictionary,
  loadClientMeanings,
  loadClientTargets,
} from "@/games/wordshift/dictionary-client";
import {
  loadSavedLocalPlayers,
  loadSoloProgress,
  saveLocalPlayers,
  saveSoloProgress,
  type SavedLocalPlayer,
} from "@/lib/storage";
import { speakText } from "@/lib/speech";
import { Navbar } from "@/ui-kit/Navbar";
import { ConfigPanel } from "@/games/wordshift/components/ConfigPanel";
import { WordLadder } from "@/games/wordshift/components/WordLadder";
import { TurnTimer } from "@/games/wordshift/components/TurnTimer";
import { AwardsShowcase, Scoreboard } from "@/games/wordshift/components/Scoreboard";
import { WordInput } from "@/games/wordshift/components/WordInput";
import { ResultHeadline } from "@/games/wordshift/components/ResultHeadline";
import {
  CheckCircle2,
  Play,
  Plus,
  RefreshCw,
  Shuffle,
  Sparkles,
  Target,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";

const AGE_GROUPS: Array<{ id: AgeGroup; label: string; sub: string }> = [
  { id: "junior", label: "Junior (6–9)", sub: "×2 time · unlimited hints" },
  { id: "teen", label: "Teen (10–14)", sub: "×1.5 time · 3 hints" },
  { id: "adult", label: "Adult", sub: "Standard rules" },
  { id: "pro", label: "Pro", sub: "×0.5 time · last letter" },
];

export default function LocalPlayPage() {
  const [stage, setStage] = useState<"setup" | "handoff" | "playing" | "gameover">("setup");
  const [players, setPlayers] = useState<SavedLocalPlayer[]>([
    { id: "loc_1", name: "Ada", avatar: "🦊", ageGroup: "junior" },
    { id: "loc_2", name: "Dad", avatar: "🦁", ageGroup: "adult" },
  ]);
  const [savedRoster, setSavedRoster] = useState<SavedLocalPlayer[]>([]);
  const [newName, setNewName] = useState("");
  const [newAvatar, setNewAvatar] = useState<string>(AVATARS[2]);
  const [newAge, setNewAge] = useState<AgeGroup>("adult");

  const [config, setConfig] = useState<GameConfig>(() =>
    createConfigFromPreset("normal")
  );
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [dict, setDict] = useState<Dictionary | null>(null);
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [customWords, setCustomWords] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [readAloud, setReadAloud] = useState(false);
  const [lastTurnStepNote, setLastTurnStepNote] = useState<string | null>(null);

  const customWordsRef = useRef<string[]>([]);
  customWordsRef.current = customWords;

  useEffect(() => {
    const saved = loadSavedLocalPlayers();
    if (saved.length > 0) {
      setSavedRoster(saved);
    }
    const solo = loadSoloProgress();
    setCustomWords(solo.customFamilyWords ?? []);
    loadClientMeanings().then(setMeanings).catch(() => {});
  }, []);

  const addPlayer = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = newName.trim().slice(0, 16);
    if (!cleaned || players.length >= 8) return;
    const created: SavedLocalPlayer = {
      id: `loc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleaned,
      avatar: newAvatar,
      ageGroup: newAge,
    };
    const next = [...players, created];
    setPlayers(next);
    setNewName("");
    setNewAvatar(AVATARS[(next.length + 1) % AVATARS.length]);

    // Save to quick-tap family roster
    const mergedRoster = [
      ...savedRoster.filter((r) => r.name.toLowerCase() !== cleaned.toLowerCase()),
      created,
    ].slice(-12);
    setSavedRoster(mergedRoster);
    saveLocalPlayers(mergedRoster);
  };

  const quickAddSaved = (saved: SavedLocalPlayer) => {
    if (players.length >= 8) return;
    if (players.some((p) => p.name.toLowerCase() === saved.name.toLowerCase())) return;
    setPlayers((prev) => [...prev, { ...saved, id: `loc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}` }]);
  };

  const removePlayer = (id: string) => {
    if (players.length <= 1) return;
    setPlayers((prev) => prev.filter((p) => p.id !== id));
  };

  const shufflePlayers = () => {
    setPlayers((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
  };

  const startLocalGame = async () => {
    setLoading(true);
    setErrorMsg(null);
    setBanner(null);
    setLastTurnStepNote(null);

    try {
      const loadedDict = await loadClientDictionary(
        config.dictionary,
        config.wordLength,
        customWordsRef.current
      );
      let activeConfig: GameConfig = { ...config, playStyle: players.length === 2 ? "duel" : "circle" };

      if (activeConfig.mode === "target" && !activeConfig.targetWord) {
        const allTargets = await loadClientTargets();
        const matching = allTargets.filter(
          (t) => t.length === activeConfig.wordLength && t.level === activeConfig.dictionary
        );
        const pool =
          matching.length > 0
            ? matching
            : allTargets.filter((t) => t.length === activeConfig.wordLength);
        if (pool.length > 0) {
          const picked = pool[Math.floor(Math.random() * pool.length)];
          activeConfig = {
            ...activeConfig,
            startWord: picked.start,
            targetWord: picked.target,
            targetPar: picked.par,
          };
        }
      }

      const seed = Math.floor(Math.random() * 1_000_000) || 42;
      const corePlayers = players.map((p) =>
        createPlayer({
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          ageGroup: p.ageGroup,
        })
      );

      const initial = createGame(activeConfig, corePlayers, loadedDict, seed, Date.now());
      setDict(loadedDict);
      setGameState(initial);

      // Pause clock on handoff screen so passing the phone never costs time!
      if (players.length > 1) {
        setStage("handoff");
      } else {
        setStage("playing");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load dictionary.");
    } finally {
      setLoading(false);
    }
  };

  const beginTurnFromHandoff = () => {
    if (!gameState) return;
    const now = Date.now();
    const activePlayer = gameState.players[gameState.turnIndex];
    const wordsBuilt = gameState.ladder.filter((s) => s.playerId !== null).length;
    const rules = effectiveRules(
      gameState.config,
      activePlayer,
      gameState.activeModifier,
      gameState.round,
      wordsBuilt
    );

    const nextEndsAt = rules.turnSeconds ? now + rules.turnSeconds * 1000 : null;

    // Pass the Bomb: the fuse stops while the device is being passed. turnStartedAt is when the
    // previous move happened, so the fuse left at that moment carries over to this turn.
    const bombExplodesAt =
      gameState.config.mode === "bomb" && gameState.bombExplodesAt !== null
        ? now + Math.max(1000, gameState.bombExplodesAt - gameState.turnStartedAt)
        : gameState.bombExplodesAt;

    setGameState({
      ...gameState,
      turnStartedAt: now,
      turnEndsAt: nextEndsAt,
      bombExplodesAt,
    });
    setStage("playing");

    const currWord = gameState.ladder[gameState.ladder.length - 1].word;
    speakText(`${activePlayer.name}'s turn. Current word is ${currWord}.`, readAloud);
  };

  const applyLocalMove = useCallback(
    (move: Parameters<typeof applyMove>[1]) => {
      if (!gameState || !dict) return;
      const prevTurnIdx = gameState.turnIndex;
      const res = applyMove(gameState, move, dict);

      if (!res.ok) {
        setErrorMsg(res.message);
        setShakeKey((k) => k + 1);
        if (res.state) {
          setGameState(res.state);
          if (res.state.status === "finished") {
            setStage("gameover");
          } else if (res.state.turnIndex !== prevTurnIdx && res.state.players.length > 1) {
            setLastTurnStepNote(res.message);
            setStage("handoff");
          }
        }
        return;
      }

      setErrorMsg(null);
      setGameState(res.state);

      let note: string | null = null;
      const nameOf = (id: string) => gameState.players.find((p) => p.id === id)?.name ?? "";
      for (const ev of res.events) {
        if (ev.type === "scored") {
          note = `${nameOf(ev.playerId)} played ${ev.word} (+${ev.points} pts)${
            ev.bonuses.length ? ` · ${ev.bonuses.join(" ")}` : ""
          }`;
        } else if (ev.type === "checkmate") {
          setBanner(`Checkmate! +${ev.bonus} bonus! New word: ${ev.newWord}`);
        } else if (ev.type === "modifierDrawn") {
          setBanner(`Modifier Card: ${ev.card.name} — ${ev.card.description}`);
        } else if (ev.type === "bombExploded") {
          setBanner(`BOOM! Fuse ran out! (${ev.livesLeft} lives left)`);
        } else if (ev.type === "turnPassed") {
          if (gameState.config.mode === "sprint") {
            note = `Time's up! ${nameOf(ev.playerId)}'s sprint is over.`;
          } else {
            note =
              ev.reason === "timeout"
                ? `Time ran out. ${nameOf(ev.playerId)}'s turn passed.`
                : `${nameOf(ev.playerId)} passed.`;
          }
        } else if (ev.type === "targetReached") {
          setBanner(`Target reached in ${ev.steps} steps! ${"⭐".repeat(ev.stars ?? 3)}`);
        }
      }

      if (res.state.status === "finished") {
        setStage("gameover");
        return;
      }

      if (res.state.turnIndex !== prevTurnIdx && res.state.players.length > 1) {
        setLastTurnStepNote(note);
        setStage("handoff");
      }
    },
    [gameState, dict]
  );

  // Pass the Bomb: there is no turn timer, so the hidden fuse needs its own alarm.
  // It only runs while someone is playing; the handoff screen pauses it (see beginTurnFromHandoff).
  const bombExplodesAt =
    stage === "playing" && gameState?.config.mode === "bomb" ? gameState.bombExplodesAt : null;
  useEffect(() => {
    if (bombExplodesAt === null) return;
    const id = setTimeout(
      () => applyLocalMove({ type: "timeout", at: Date.now() }),
      Math.max(0, bombExplodesAt - Date.now())
    );
    return () => clearTimeout(id);
  }, [bombExplodesAt, applyLocalMove]);

  const approveLastRejectedWord = async () => {
    if (!gameState?.lastRejected) return;
    const word = gameState.lastRejected.word.toUpperCase();
    const playerId = gameState.lastRejected.playerId;

    const updatedCustom = Array.from(new Set([...customWords, word]));
    setCustomWords(updatedCustom);
    const solo = loadSoloProgress();
    saveSoloProgress({ ...solo, customFamilyWords: updatedCustom });

    const nextDict = await loadClientDictionary(
      gameState.config.dictionary,
      gameState.config.wordLength,
      updatedCustom
    );
    setDict(nextDict);

    const res = applyMove(
      gameState,
      { type: "approveChallenge", word, playerId, at: Date.now() },
      nextDict
    );
    if (res.ok) {
      setErrorMsg(null);
      setBanner(`Approved "${word}" and saved to your family word list!`);
      setGameState(res.state);
      if (res.state.status === "finished") setStage("gameover");
      else if (res.state.players.length > 1) {
        setLastTurnStepNote(`${word} approved!`);
        setStage("handoff");
      }
    }
  };

  const currentPlayer = gameState ? gameState.players[gameState.turnIndex] : null;
  const currentStep = gameState ? gameState.ladder[gameState.ladder.length - 1] : null;
  const wordsBuilt = gameState
    ? gameState.ladder.filter((s) => s.playerId !== null).length
    : 0;
  const activeRules =
    gameState && currentPlayer
      ? effectiveRules(
          gameState.config,
          currentPlayer,
          gameState.activeModifier,
          gameState.round,
          wordsBuilt
        )
      : null;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:py-8">
        {/* SETUP STAGE */}
        {stage === "setup" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-3xl font-bold text-[#1C1936]">
                  Pass &amp; Play (One Device)
                </h1>
                <p className="text-sm text-[#5C5876]">
                  Add players at the table. Passing the phone never costs timer seconds.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReadAloud((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                  readAloud
                    ? "border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]"
                    : "border-[#DED5C5] bg-white text-[#5C5876]"
                }`}
              >
                {readAloud ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                Read-aloud {readAloud ? "ON" : "OFF"}
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Players Panel */}
              <div className="lg:col-span-5 rounded-3xl border border-[#E8E0D2] bg-white p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-[#1C1936]">
                    Players ({players.length}/8)
                  </h2>
                  <button
                    type="button"
                    onClick={shufflePlayers}
                    disabled={players.length < 2}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#DED5C5] px-2.5 py-1 text-xs font-bold text-[#5C5876] hover:bg-[#FAF7F0] disabled:opacity-40"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    Shuffle
                  </button>
                </div>

                {/* Current player list */}
                <div className="space-y-2">
                  {players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-2xl border border-[#EAE2D4] bg-[#FAF7F0] px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="text-2xl">{p.avatar}</span>
                        <div>
                          <div className="font-bold text-sm text-[#1C1936]">{p.name}</div>
                          <div className="text-[11px] font-semibold text-[#6D6885] capitalize">
                            {p.ageGroup}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removePlayer(p.id)}
                        disabled={players.length <= 1}
                        className="rounded-lg p-1.5 text-[#8A849E] hover:text-rose-600 disabled:opacity-30"
                        title="Remove player"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Quick-tap saved family names */}
                {savedRoster.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#8A849E]">
                      Saved Family Quick-Tap
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {savedRoster.map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => quickAddSaved(sp)}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E5DDD0] bg-white px-2.5 py-1 text-xs font-bold text-[#1C1936] hover:border-[#EE5A3B]"
                        >
                          <span>{sp.avatar}</span>
                          <span>{sp.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Add player form */}
                <form onSubmit={addPlayer} className="space-y-3 pt-2 border-t border-[#EFE8DB]">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Add player name..."
                      maxLength={16}
                      className="w-full rounded-xl border border-[#DED5C5] bg-[#FAF7F0] px-3 py-2 text-sm font-semibold text-[#1C1936] focus:border-[#EE5A3B] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!newName.trim() || players.length >= 8}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#1C1936] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                      Add
                    </button>
                  </div>

                  {/* Avatar picker */}
                  <div className="flex flex-wrap gap-1">
                    {AVATARS.slice(0, 12).map((av) => (
                      <button
                        key={av}
                        type="button"
                        onClick={() => setNewAvatar(av)}
                        className={`h-8 w-8 rounded-xl text-lg flex items-center justify-center border transition ${
                          newAvatar === av
                            ? "border-[#EE5A3B] bg-[#FFF1EC] scale-110"
                            : "border-transparent hover:bg-[#FAF7F0]"
                        }`}
                      >
                        {av}
                      </button>
                    ))}
                  </div>

                  {/* Age group selector */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {AGE_GROUPS.map((ag) => (
                      <button
                        key={ag.id}
                        type="button"
                        onClick={() => setNewAge(ag.id)}
                        className={`rounded-xl border px-2.5 py-1.5 text-left transition ${
                          newAge === ag.id
                            ? "border-[#EE5A3B] bg-[#FFF4F1] text-[#1C1936]"
                            : "border-[#EAE2D4] bg-white text-[#5C5876]"
                        }`}
                      >
                        <div className="text-xs font-bold">{ag.label}</div>
                        <div className="text-[10px] opacity-75">{ag.sub}</div>
                      </button>
                    ))}
                  </div>
                </form>
              </div>

              {/* Rules Config Panel */}
              <div className="lg:col-span-7 rounded-3xl border border-[#E8E0D2] bg-white p-5 space-y-5">
                <ConfigPanel
                  config={config}
                  onChange={(next) => setConfig(next)}
                  allowArena={false}
                />

                <button
                  type="button"
                  disabled={loading || players.length < 1}
                  onClick={startLocalGame}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#EE5A3B] py-4 font-display text-xl font-bold text-white tile-bevel-active hover:bg-[#DC4B2D] disabled:opacity-50 transition"
                >
                  <Play className="h-5 w-5 fill-current" />
                  {loading ? "Loading Word Graph..." : "Start Game"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* HANDOFF CURTAIN STAGE ("Pass to Ada") */}
        {stage === "handoff" && gameState && currentPlayer && (
          <div className="mx-auto max-w-md py-8 text-center space-y-6 animate-pop">
            {lastTurnStepNote && (
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0F766E]/10 border border-[#0F766E]/30 px-4 py-1.5 text-sm font-bold text-[#0F766E]">
                <CheckCircle2 className="h-4 w-4" />
                {lastTurnStepNote}
              </div>
            )}

            <div className="rounded-[2rem] border border-[#E8E0D2] bg-white p-8 shadow-sm space-y-5">
              <div className="text-xs font-extrabold uppercase tracking-widest text-[#8A849E]">
                Round {gameState.round} · Pass the device
              </div>

              <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-3xl bg-[#FFF1EC] text-6xl shadow-inner">
                {currentPlayer.avatar}
              </div>

              <div>
                <h2 className="font-display text-3xl font-bold text-[#1C1936]">
                  Pass to {currentPlayer.name}
                </h2>
                {gameState.config.handicaps && currentPlayer.ageGroup !== "adult" && (
                  <p className="mt-1 text-xs font-bold text-[#0F766E] capitalize">
                    {currentPlayer.ageGroup} handicap active (
                    {activeRules?.turnSeconds ? `${activeRules.turnSeconds}s` : "No timer"} ·{" "}
                    {activeRules?.position === "any" ? "Any letter" : activeRules?.position})
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-[#FAF7F0] p-3 text-xs font-semibold text-[#5C5876]">
                Current word:{" "}
                <span className="font-display text-base font-bold text-[#1C1936] tracking-wider">
                  {currentStep?.word}
                </span>
                {gameState.config.targetWord && (
                  <>
                    {" "}
                    → Target:{" "}
                    <span className="font-display text-base font-bold text-[#EE5A3B] tracking-wider">
                      {gameState.config.targetWord}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={beginTurnFromHandoff}
                className="w-full rounded-2xl bg-[#EE5A3B] py-4 font-display text-xl font-bold text-white tile-bevel-active hover:bg-[#DC4B2D] active:translate-y-0.5 transition"
              >
                I&apos;m ready!
              </button>
            </div>
          </div>
        )}

        {/* PLAYING STAGE */}
        {stage === "playing" && gameState && currentPlayer && currentStep && activeRules && (
          <div className="space-y-5">
            {/* Top Status Bar */}
            <div className="rounded-3xl border border-[#E8E0D2] bg-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF1EC] text-3xl">
                  {currentPlayer.avatar}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-xl font-bold text-[#1C1936]">
                      {currentPlayer.name}&apos;s turn
                    </span>
                    <span className="rounded-full bg-[#EFE8DB] px-2.5 py-0.5 text-xs font-bold text-[#5C5876]">
                      Round {gameState.round}
                      {gameState.config.end.kind === "rounds" && gameState.config.end.value
                        ? ` / ${gameState.config.end.value}`
                        : ""}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[#6D6885]">
                    {activeRules.position === "any"
                      ? "Any position"
                      : activeRules.position === "last"
                      ? "Last letter only"
                      : activeRules.position === "first"
                      ? "First letter only"
                      : activeRules.position === "firstOrLast"
                      ? "First or last letter"
                      : "Different position from last move"}
                    {activeRules.lettersPerTurn === 2 ? " · Wild Shift (1–2 letters)" : ""}
                  </div>
                </div>
              </div>

              <TurnTimer
                endsAt={gameState.turnEndsAt}
                totalSeconds={activeRules.turnSeconds}
                isBombMode={gameState.config.mode === "bomb"}
                onExpire={() => applyLocalMove({ type: "timeout", at: Date.now() })}
              />
            </div>

            {/* Target Ladder Goal or Modifier Card Banner */}
            {gameState.config.mode === "target" && gameState.config.targetWord && (
              <div className="rounded-2xl border border-[#0F766E]/30 bg-[#0F766E]/10 px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F766E]">
                  <Target className="h-5 w-5" />
                  Target word:{" "}
                  <span className="font-display text-lg tracking-widest">
                    {gameState.config.targetWord}
                  </span>
                </div>
                <span className="text-xs font-bold text-[#0F766E]">
                  Steps: {wordsBuilt}
                  {gameState.config.targetPar ? ` (Par ${gameState.config.targetPar})` : ""}
                </span>
              </div>
            )}

            {gameState.activeModifier && (
              <div className="rounded-2xl border border-[#F5A623]/50 bg-[#FEF3C7] px-4 py-2.5 flex items-center gap-2 text-xs font-bold text-[#92400E]">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>
                  Modifier Card: <strong>{gameState.activeModifier.name}</strong> —{" "}
                  {gameState.activeModifier.description}
                </span>
              </div>
            )}

            {banner && (
              <div className="rounded-2xl bg-[#1C1936] px-4 py-2.5 text-center text-sm font-bold text-[#FAF7F0] animate-pop">
                {banner}
              </div>
            )}

            {/* Main Board & Input */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-3xl border border-[#E8E0D2] bg-white p-5 sm:p-6 space-y-4">
                <WordInput
                  currentWord={currentStep.word}
                  lettersPerTurn={activeRules.lettersPerTurn}
                  positionRule={activeRules.position}
                  lastChangedAt={currentStep.changedAt}
                  hintIndex={gameState.activeHintPosition}
                  hintsLeft={activeRules.hintsUnlimited ? null : currentPlayer.hintsLeft}
                  allowedInputs={gameState.config.allowedInputs}
                  defaultInput={gameState.config.preset === "easy" ? "draw" : "grid"}
                  isCasualEasy={gameState.config.preset === "easy"}
                  errorMessage={errorMsg}
                  shakeKey={shakeKey}
                  onSubmit={(word, meta) =>
                    applyLocalMove({
                      type: "submit",
                      playerId: currentPlayer.id,
                      word,
                      at: Date.now(),
                      lucky: meta?.lucky,
                    })
                  }
                  onHint={() =>
                    applyLocalMove({
                      type: "hint",
                      playerId: currentPlayer.id,
                      at: Date.now(),
                    })
                  }
                  onPass={
                    gameState.config.mode === "bomb"
                      ? undefined
                      : () =>
                          applyLocalMove({
                            type: "pass",
                            playerId: currentPlayer.id,
                            at: Date.now(),
                          })
                  }
                />

                {/* Host Challenge Approval for rejected dictionary words */}
                {gameState.lastRejected?.reason === "notAWord" && (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-amber-900">
                      Think <strong>{gameState.lastRejected.word}</strong> is a real word in your family?
                    </span>
                    <button
                      type="button"
                      onClick={approveLastRejectedWord}
                      className="rounded-xl bg-amber-600 px-3 py-1.5 font-bold text-white hover:bg-amber-700"
                    >
                      Challenge &amp; Allow Word
                    </button>
                  </div>
                )}
              </div>

              {/* Side: Live Scoreboard + Ladder */}
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-3xl border border-[#E8E0D2] bg-white p-4 space-y-3">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#6D6885]">
                    Scoreboard
                  </h3>
                  <Scoreboard
                    players={gameState.players}
                    activePlayerId={currentPlayer.id}
                    compact
                  />
                </div>

                <div className="rounded-3xl border border-[#E8E0D2] bg-white p-4 space-y-3 max-h-[360px] overflow-y-auto">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#6D6885]">
                    Word Ladder ({gameState.ladder.length})
                  </h3>
                  <WordLadder ladder={gameState.ladder} meanings={meanings} />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* GAME OVER STAGE */}
        {stage === "gameover" && gameState && (
          <div className="space-y-6 animate-pop">
            <div className="rounded-[2rem] border border-[#E8E0D2] bg-white p-6 sm:p-8 text-center space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-widest text-[#EE5A3B]">
                Game Complete
              </div>
              <ResultHeadline
                players={gameState.players}
                finishReason={gameState.finishReason}
                coop={gameState.config.coop}
              />
              {gameState.coopStars && (
                <div className="text-4xl">{"⭐".repeat(gameState.coopStars)}</div>
              )}

              <div className="flex flex-wrap justify-center gap-3 pt-3">
                <button
                  type="button"
                  onClick={startLocalGame}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#EE5A3B] px-6 py-3 font-display text-lg font-bold text-white tile-bevel-active"
                >
                  <RefreshCw className="h-5 w-5" />
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={() => setStage("setup")}
                  className="inline-flex items-center gap-2 rounded-2xl border-2 border-[#DED5C5] bg-[#FAF7F0] px-5 py-3 font-display text-lg font-bold text-[#1C1936]"
                >
                  Change Rules
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 space-y-5">
                <div className="rounded-3xl border border-[#E8E0D2] bg-white p-5 space-y-3">
                  <h3 className="font-display text-lg font-bold text-[#1C1936]">
                    Final Standings
                  </h3>
                  <Scoreboard players={gameState.players} />
                </div>
                <AwardsShowcase awards={computeAwards(gameState)} />
              </div>

              <div className="lg:col-span-6 rounded-3xl border border-[#E8E0D2] bg-white p-5 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#1C1936]">
                  Full Word Ladder ({gameState.ladder.length} words)
                </h3>
                <WordLadder
                  ladder={gameState.ladder}
                  meanings={meanings}
                  showMeanings
                  maxVisible={60}
                />
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
