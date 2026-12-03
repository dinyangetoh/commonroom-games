"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GameEventLike, PresetChoice, RoomSnapshot } from "@/engine/types";
import { getClientId } from "@/lib/analytics-client";
import { getSocket } from "@/lib/socket-client";
import { useGameNightPresence } from "./useGameNightPresence";
import { getDeviceToken, setDeviceToken } from "@/lib/storage";
import type { PlayerDraft } from "../PlayerForm";
import type { RoomClient, RoomControls } from "./room-client";
import { useRoomFeedback } from "./useRoomFeedback";

type Status = "connecting" | "needsJoin" | "joined" | "notFound";

interface JoinAck {
  ok: boolean;
  error?: string;
  /** "wait": a game is on; this phone can join when it ends */
  reason?: string;
  playerId?: string;
  deviceId?: string;
  deviceToken?: string;
  snapshot?: RoomSnapshot;
}

/** A phone in an online room: joins (or rejoins with this phone's token) and exposes a RoomClient. */
export function useOnlineRoom(code: string) {
  const [status, setStatus] = useState<Status>("connecting");
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [myDeviceId, setMyDeviceId] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  /** Waiting for the current game to end before joining (late joiners allowed) */
  const [waiting, setWaiting] = useState(false);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [connected, setConnected] = useState(true);
  const feedback = useRoomFeedback();
  const gameIdRef = useRef<string>("");
  gameIdRef.current = snapshot?.gameId ?? "";

  const applyJoin = useCallback(
    (res: JoinAck) => {
      if (!res.ok || !res.snapshot) return false;
      if (res.deviceToken) setDeviceToken(code, res.deviceToken);
      setMyDeviceId(res.deviceId ?? null);
      setSnapshot(res.snapshot);
      setStatus("joined");
      return true;
    },
    [code]
  );

  useEffect(() => {
    const socket = getSocket();

    const rejoin = () => {
      setConnected(true);
      const token = getDeviceToken(code);
      if (!token) {
        // Not joined yet: check the room exists by asking as a viewer would
        setStatus((s) => (s === "connecting" ? "needsJoin" : s));
        return;
      }
      socket.emit("room:join", { code, deviceToken: token, clientId: getClientId() }, (res: JoinAck) => {
        if (!applyJoin(res)) setStatus(res.error?.includes("not found") ? "notFound" : "needsJoin");
      });
    };

    const onState = (next: RoomSnapshot) => {
      if (next.code === code) setSnapshot(next);
    };
    const onEvents = (events: GameEventLike[]) => feedback.onEvents(gameIdRef.current, events);
    const onRejected = (p: { message: string }) => feedback.setError(p.message, true);
    const onDisconnect = () => setConnected(false);

    socket.on("connect", rejoin);
    socket.on("disconnect", onDisconnect);
    socket.on("room:state", onState);
    socket.on("game:event", onEvents);
    socket.on("game:rejected", onRejected);
    socket.on("room:reaction", feedback.onReaction);
    if (socket.connected) rejoin();

    return () => {
      socket.off("connect", rejoin);
      socket.off("disconnect", onDisconnect);
      socket.off("room:state", onState);
      socket.off("game:event", onEvents);
      socket.off("game:rejected", onRejected);
      socket.off("room:reaction", feedback.onReaction);
    };
  }, [code, applyJoin, feedback.onEvents, feedback.onReaction, feedback.setError]);

  const join = useCallback(
    (draft: PlayerDraft) => {
      setJoinError(null);
      if (retryRef.current) clearTimeout(retryRef.current);
      const attempt = () =>
        getSocket().emit("room:join", { code, ...draft, clientId: getClientId() }, (res: JoinAck) => {
          if (applyJoin(res)) {
            setWaiting(false);
            return;
          }
          if (res.reason === "wait") {
            // Late arrivals: keep trying quietly until the current game ends
            setWaiting(true);
            retryRef.current = setTimeout(attempt, 4000);
            return;
          }
          setWaiting(false);
          setJoinError(res.error ?? "Couldn't join that room.");
        });
      attempt();
    },
    [code, applyJoin]
  );

  const cancelWaiting = useCallback(() => {
    if (retryRef.current) clearTimeout(retryRef.current);
    setWaiting(false);
  }, []);

  useEffect(
    () => () => {
      if (retryRef.current) clearTimeout(retryRef.current);
    },
    []
  );

  const addPlayer = useCallback((draft: PlayerDraft, done: (error?: string) => void) => {
    getSocket().emit("room:add-player", draft, (res: { ok: boolean; error?: string }) => {
      done(res.ok ? undefined : res.error ?? "Couldn't add that player.");
    });
  }, []);

  const controls = useMemo<RoomControls>(() => {
    const emit = (event: string, payload?: unknown) => {
      const socket = getSocket();
      const ack = (res: { ok: boolean; error?: string }) => {
        if (res && !res.ok && res.error) feedback.setError(res.error);
      };
      if (payload === undefined) socket.emit(event, ack);
      else socket.emit(event, payload, ack);
    };
    return {
      action: (action, playerId) => getSocket().emit("game:action", { action, playerId }),
      host: (command) => emit("game:host", { command }),
      start: (gameId) => emit("game:start", gameId ? { gameId } : {}),
      skipIntro: () => emit("game:skip-intro"),
      abandon: () => emit("game:abandon"),
      pause: () => emit("game:pause"),
      resume: () => emit("game:resume"),
      ready: () => emit("game:ready"),
      champions: () => emit("session:champions"),
      endSession: () => emit("session:end"),
      newSession: () => emit("session:new"),
      updateConfig: (config: unknown, preset?: PresetChoice, gameId?: string) =>
        emit("room:update-config", { config, preset, gameId }),
      setPlaylist: (playlist) => emit("room:set-playlist", { playlist }),
      setAnswerer: (deviceId, playerId) => emit("room:set-answerer", { deviceId, playerId }),
      lock: (locked) => emit("room:lock", { locked }),
      lateJoiners: (allow) => emit("room:late-joiners", { allow }),
      kick: (playerId) => emit("player:kick", { playerId }),
      react: (emoji) => getSocket().emit("room:reaction", { emoji }),
    };
  }, [feedback.setError]);

  useGameNightPresence(status === "joined" ? snapshot?.sessionId ?? null : null);

  const client: RoomClient | null = useMemo(() => {
    if (!snapshot || status !== "joined") return null;
    const myPlayerIds = snapshot.players.filter((p) => p.deviceId === myDeviceId).map((p) => p.id);
    return {
      snapshot,
      myDeviceId,
      myPlayerIds,
      isHost: snapshot.players.some((p) => p.isHost && p.deviceId === myDeviceId),
      local: false,
      controls,
      error: feedback.error,
      shakeKey: feedback.shakeKey,
      banner: feedback.banner,
      clearError: () => feedback.setError(null),
    };
  }, [snapshot, status, myDeviceId, controls, feedback]);

  return { status, client, snapshot, join, joinError, waiting, cancelWaiting, addPlayer, connected, reactions: feedback.reactions };
}

/** The TV: a viewer with no players. */
export function useTvRoom(code: string) {
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const feedback = useRoomFeedback();
  const gameIdRef = useRef<string>("");
  gameIdRef.current = snapshot?.gameId ?? "";

  useEffect(() => {
    const socket = getSocket();
    const join = () =>
      socket.emit("room:join", { code, asTv: true, clientId: getClientId() }, (res: JoinAck) => {
        if (res.ok && res.snapshot) {
          setSnapshot(res.snapshot);
          setError(null);
        } else {
          setError(res.error ?? `Room ${code} not found.`);
        }
      });
    const onState = (next: RoomSnapshot) => {
      if (next.code === code) setSnapshot(next);
    };
    const onEvents = (events: GameEventLike[]) => feedback.onEvents(gameIdRef.current, events);
    socket.on("connect", join);
    socket.on("room:state", onState);
    socket.on("game:event", onEvents);
    socket.on("room:reaction", feedback.onReaction);
    if (socket.connected) join();
    return () => {
      socket.off("connect", join);
      socket.off("room:state", onState);
      socket.off("game:event", onEvents);
      socket.off("room:reaction", feedback.onReaction);
    };
  }, [code, feedback.onEvents, feedback.onReaction]);

  useGameNightPresence(snapshot?.sessionId ?? null);

  return { snapshot, error, banner: feedback.banner, reactions: feedback.reactions };
}
