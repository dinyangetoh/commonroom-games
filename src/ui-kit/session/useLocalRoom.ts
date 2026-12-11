"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createLocalRoom, LOCAL_DEVICE } from "@/engine/local-room";
import type { Room } from "@/engine/room";
import type { HostResult, RoomSnapshot } from "@/engine/types";
import { localGameRegistry, prepareLocalGame } from "@/games/registry.local";
import { flushCheckpoints, trackCheckpoint } from "@/lib/analytics-client";
import type { PlayerDraft } from "../PlayerForm";
import type { LocalSetup } from "./local-setup";
import type { RoomClient, RoomControls } from "./room-client";
import { useSessionPresence } from "./useSessionPresence";
import { useRoomFeedback } from "./useRoomFeedback";

/** A game night on this one device: the same Room the server runs, living in the browser. */
export function useLocalRoom(setup: LocalSetup | null) {
  const roomRef = useRef<Room | null>(null);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const feedback = useRoomFeedback();
  useSessionPresence(snapshot?.sessionId ?? null);

  useEffect(() => {
    if (!setup) return;
    const created = createLocalRoom(
      localGameRegistry,
      {
        difficulty: setup.difficulty,
        playlist: setup.playlist,
        scoring: setup.scoring,
        roomType: setup.roomType,
        sessionId: setup.sessionId,
        clientId: setup.clientId,
      },
      setup.players,
      {
        // The one device sees everything its players may see
        onStateChange: () => {},
        onDeviceState: (_socketId, snap) => setSnapshot(snap),
        onGameEvents: (events) => feedback.onEvents(roomRef.current?.gameId ?? "", events),
        onReaction: () => {},
        onCheckpoint: trackCheckpoint,
      }
    );
    if (!created.ok) {
      setCreateError(created.error);
      return;
    }
    roomRef.current = created.room;
    setSnapshot(created.room.toSnapshot(created.room.devices[0]?.id));
    // Closing the tab mid-night: record where the family stopped
    const onPageHide = () => {
      created.room.drop("page_closed");
      flushCheckpoints(true);
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      created.room.drop("left_page");
      flushCheckpoints();
      created.room.clearTimers();
      roomRef.current = null;
    };
    // The setup is read once per visit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setup]);

  const run = useCallback(
    (fn: (room: Room) => HostResult | { ok: boolean; message?: string; reason?: string }) => {
      const room = roomRef.current;
      if (!room) return;
      const res = fn(room);
      if (!res.ok) {
        const message = "error" in res ? res.error : "message" in res ? res.message : undefined;
        feedback.setError(message ?? "That didn't work.", "reason" in res);
      }
    },
    [feedback]
  );

  /** Word lists and pictures load before the intro starts, so the game itself never waits. */
  const startWithData = useCallback(
    async (gameId?: string) => {
      const room = roomRef.current;
      if (!room) return;
      const id = gameId ?? room.session.playlist[room.session.nextIndex] ?? room.gameId;
      setLoading(true);
      try {
        await prepareLocalGame(id, room.configFor(id));
        run((r) => r.startGame(LOCAL_DEVICE, gameId));
      } catch {
        feedback.setError("Couldn't load that game. Check the connection and try again.");
      } finally {
        setLoading(false);
      }
    },
    [run, feedback]
  );

  const controls = useMemo<RoomControls>(
    () => ({
      action: (action, playerId) => run((r) => r.playerAction(LOCAL_DEVICE, action, playerId)),
      host: (command) => run((r) => r.hostCommand(LOCAL_DEVICE, command)),
      start: (gameId) => void startWithData(gameId),
      skipIntro: () => run((r) => r.skipIntro(LOCAL_DEVICE)),
      abandon: () => run((r) => r.abandonGame(LOCAL_DEVICE)),
      pause: () => run((r) => r.pauseGame(LOCAL_DEVICE)),
      resume: () => run((r) => r.resumeGame(LOCAL_DEVICE)),
      ready: () => run((r) => r.ready(LOCAL_DEVICE)),
      champions: () => run((r) => r.showChampions(LOCAL_DEVICE)),
      endSession: () => run((r) => r.endSession(LOCAL_DEVICE)),
      newSession: () => run((r) => r.newSession(LOCAL_DEVICE)),
      updateConfig: (config, preset, gameId) => run((r) => r.updateConfig(LOCAL_DEVICE, config, preset, gameId)),
      setPlaylist: (playlist) => run((r) => r.setPlaylist(LOCAL_DEVICE, playlist)),
      setAnswerer: (deviceId, playerId) => run((r) => r.setAnswerer(LOCAL_DEVICE, deviceId, playerId)),
      lock: () => {},
      lateJoiners: () => {},
      kick: (playerId) => run((r) => r.kickPlayer(LOCAL_DEVICE, playerId)),
      react: () => {},
    }),
    [run, startWithData]
  );

  const addPlayer = useCallback(
    (draft: PlayerDraft, done: (error?: string) => void) => {
      const room = roomRef.current;
      if (!room) return done("The game session isn't ready.");
      const res = room.addPlayer(LOCAL_DEVICE, draft);
      done(res.ok ? undefined : res.error);
    },
    []
  );

  const client: RoomClient | null = useMemo(() => {
    if (!snapshot) return null;
    return {
      snapshot,
      myDeviceId: snapshot.devices[0]?.id ?? null,
      myPlayerIds: snapshot.players.map((p) => p.id),
      isHost: true,
      local: true,
      controls,
      error: feedback.error,
      shakeKey: feedback.shakeKey,
      banner: feedback.banner,
      clearError: () => feedback.setError(null),
    };
  }, [snapshot, controls, feedback]);

  return { client, createError, loading, addPlayer };
}
