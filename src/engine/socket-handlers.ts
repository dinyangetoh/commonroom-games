import type { Server, Socket } from "socket.io";
import { RateLimiter } from "@/lib/safety";
import type { Room } from "./room";
import { RoomManager } from "./room-manager";
import {
  AddPlayerSchema,
  GameActionSchema,
  GameHostSchema,
  PlayerKickSchema,
  PlayerRenameSchema,
  ReactionSchema,
  RoomCreateSchema,
  ScreenRoomSchema,
  LateJoinersSchema,
  RoomJoinSchema,
  RoomLockSchema,
  RoomUpdateConfigSchema,
  SetAnswererSchema,
  SetPlaylistSchema,
  StartGameSchema,
} from "./schemas";
import type { HostResult } from "./types";

interface SocketData {
  roomCode?: string;
  isTv?: boolean;
}

type Ack = (res: unknown) => void;

/** Screens with no players (the TV) listen here for the public view. */
const tvChannel = (code: string) => `${code}:tv`;

/**
 * Socket.IO events. Every handler checks its input with Zod; the Room checks permissions.
 * Room events: room:create, room:join, room:add-player, room:update-config, room:set-playlist,
 * room:set-answerer, room:lock, room:reaction. Session events: game:start, game:skip-intro,
 * game:abandon, game:pause, game:resume, game:ready, session:champions, session:end,
 * session:new. Play: game:action (player) and game:host (host command).
 */
/** How a room talks to its screens: the TV gets the public view, each phone only what its players may see */
function callbacksFor(io: Server, code: () => string) {
  return {
    onStateChange: (snapshot: { code: string }) => {
      io.to(tvChannel(snapshot.code)).emit("room:state", snapshot);
    },
    onDeviceState: (socketId: string, snapshot: unknown) => {
      io.to(socketId).emit("room:state", snapshot);
    },
    onGameEvents: (events: unknown[]) => {
      if (events.length > 0) io.to(code()).emit("game:event", events);
    },
    onReaction: (payload: unknown) => {
      io.to(code()).emit("room:reaction", payload);
    },
  };
}

export function attachSocketHandlers(io: Server, manager: RoomManager) {
  // Rate limits from the architecture spec:
  // game actions per socket; joins per IP. A whole family on one home Wi-Fi shares an IP,
  // so the join limit is generous and reconnects from phones already in the room don't count.
  // (10/sec so a fast pair of hands in Color & Shape Hunt isn't throttled)
  const actionLimiter = new RateLimiter(10, 1000);
  const joinLimiter = new RateLimiter(40, 60_000);

  io.on("connection", (socket: Socket) => {
    const data = socket.data as SocketData;
    const ip =
      (socket.handshake.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ||
      socket.handshake.address ||
      socket.id;

    const getCurrentRoom = () => (data.roomCode ? manager.getRoom(data.roomCode) : undefined);

    /** Registers a host/room command that takes no payload or a validated one. */
    const command = <T>(
      event: string,
      run: (room: Room, payload: T) => HostResult,
      schema?: { safeParse: (raw: unknown) => { success: true; data: T } | { success: false } }
    ) => {
      socket.on(event, (...args: unknown[]) => {
        const ack = typeof args[args.length - 1] === "function" ? (args.pop() as Ack) : undefined;
        const room = getCurrentRoom();
        if (!room) {
          ack?.({ ok: false, error: "Not in a room." });
          return;
        }
        let payload = undefined as T;
        if (schema) {
          const parsed = schema.safeParse(args[0] ?? {});
          if (!parsed.success) {
            ack?.({ ok: false, error: "That request wasn't understood." });
            return;
          }
          payload = parsed.data;
        }
        ack?.(run(room, payload));
      });
    };

    socket.on("room:create", (raw, ack?: Ack) => {
      if (!joinLimiter.allow(ip)) {
        ack?.({ ok: false, error: "Too many rooms created recently. Please wait a moment." });
        return;
      }
      const parsed = RoomCreateSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: "Invalid room settings." });
        return;
      }
      const { playlist, hostName, avatar, ageGroup, difficulty, setupType, roomType, scoring, configs, sessionId, clientId, lateJoiners } = parsed.data;

      let roomCodeRef = "";
      const created = manager.createRoom(
        { playlist, difficulty, setupType, roomType, scoring, configs, sessionId, clientId, lateJoiners },
        callbacksFor(io, () => roomCodeRef)
      );
      if (!created.ok) {
        ack?.({ ok: false, error: created.error });
        return;
      }
      const room = created.room;
      roomCodeRef = room.code;

      const joined = room.joinPlayer({ socketId: socket.id, name: hostName, avatar, ageGroup });
      if (!joined.ok) {
        manager.deleteRoom(room.code);
        ack?.({ ok: false, error: joined.error });
        return;
      }

      data.roomCode = room.code;
      data.isTv = false;
      socket.join(room.code);
      room.announce();

      // Ids only: names never go into server logs
      console.log(`[room:${room.code}] created by ${joined.player.id}`);
      ack?.({
        ok: true,
        code: room.code,
        playerId: joined.player.id,
        deviceId: joined.device.id,
        deviceToken: joined.device.token,
        snapshot: room.toSnapshot(joined.device.id),
      });
    });

    // A night started on the TV (or a laptop): no players yet; the first phone to join hosts
    socket.on("room:create-screen", (raw, ack?: Ack) => {
      if (!joinLimiter.allow(ip)) {
        ack?.({ ok: false, error: "Too many rooms created recently. Please wait a moment." });
        return;
      }
      const parsed = ScreenRoomSchema.safeParse(raw ?? {});
      if (!parsed.success) {
        ack?.({ ok: false, error: "Invalid room settings." });
        return;
      }
      let roomCodeRef = "";
      const created = manager.createRoom(
        {
          playlist: parsed.data.playlist,
          difficulty: "easy",
          setupType: "tv",
          roomType: parsed.data.roomType,
          sessionId: parsed.data.sessionId,
          clientId: parsed.data.clientId,
          lateJoiners: parsed.data.lateJoiners,
        },
        callbacksFor(io, () => roomCodeRef)
      );
      if (!created.ok) {
        ack?.({ ok: false, error: created.error });
        return;
      }
      roomCodeRef = created.room.code;
      console.log(`[room:${created.room.code}] created on a screen`);
      ack?.({ ok: true, code: created.room.code });
    });

    socket.on("room:join", (raw, ack?: Ack) => {
      const parsed = RoomJoinSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: "Invalid join details." });
        return;
      }
      const { code, name, avatar, ageGroup, deviceToken, asTv, clientId } = parsed.data;
      const room = manager.getRoom(code);
      const reconnecting = Boolean(deviceToken && room?.devices.some((d) => d.token === deviceToken));
      if (!reconnecting && !joinLimiter.allow(ip)) {
        ack?.({ ok: false, error: "Too many join attempts. Please slow down." });
        return;
      }
      if (!room) {
        ack?.({ ok: false, error: `Room "${code.toUpperCase()}" not found.` });
        return;
      }

      // The TV joins as a viewer with no players
      if (asTv) {
        data.roomCode = room.code;
        data.isTv = true;
        socket.join(room.code);
        socket.join(tvChannel(room.code));
        room.attachScreen(socket.id);
        ack?.({ ok: true, code: room.code, asTv: true, snapshot: room.toSnapshot() });
        return;
      }

      // A device token alone means "reconnect me"; it must not create a new player
      if (deviceToken && !name) {
        const known = room.devices.some((d) => d.token === deviceToken);
        if (!known) {
          ack?.({ ok: false, error: "This phone isn't in the room yet." });
          return;
        }
      }

      const joined = room.joinPlayer({ socketId: socket.id, name, avatar, ageGroup, deviceToken, clientId });
      if (!joined.ok) {
        // "wait": a game is on and late joiners are allowed; the phone tries again when it ends
        ack?.({ ok: false, error: joined.error, reason: joined.reason });
        return;
      }

      data.roomCode = room.code;
      data.isTv = false;
      socket.join(room.code);
      // A night started on a screen is "opened" when its first player arrives
      room.announce();

      console.log(
        `[room:${room.code}] ${joined.reconnected ? "reconnected" : "joined"} ${joined.player.id}`
      );
      ack?.({
        ok: true,
        code: room.code,
        playerId: joined.player.id,
        deviceId: joined.device.id,
        deviceToken: joined.device.token,
        reconnected: joined.reconnected,
        snapshot: room.toSnapshot(joined.device.id),
      });
    });

    socket.on("room:add-player", (raw, ack?: Ack) => {
      const room = getCurrentRoom();
      if (!room) {
        ack?.({ ok: false, error: "Not in a room." });
        return;
      }
      const parsed = AddPlayerSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: "Invalid player details." });
        return;
      }
      const res = room.addPlayer(socket.id, parsed.data);
      ack?.(res.ok ? { ok: true, playerId: res.player.id } : res);
    });

    command("room:update-config", (room, p) => room.updateConfig(socket.id, p.config, p.preset, p.gameId), RoomUpdateConfigSchema);
    command("room:set-playlist", (room, p) => room.setPlaylist(socket.id, p.playlist), SetPlaylistSchema);
    command("room:set-answerer", (room, p) => room.setAnswerer(socket.id, p.deviceId, p.playerId), SetAnswererSchema);
    command("room:lock", (room, p) => room.setLocked(socket.id, p.locked), RoomLockSchema);
    command("room:late-joiners", (room, p) => room.setLateJoiners(socket.id, p.allow), LateJoinersSchema);
    command("player:kick", (room, p) => room.kickPlayer(socket.id, p.playerId), PlayerKickSchema);
    command("player:rename", (room, p) => room.renamePlayer(socket.id, p.playerId, p.name), PlayerRenameSchema);

    command("game:start", (room, p) => room.startGame(socket.id, p.gameId), StartGameSchema);
    command("game:skip-intro", (room) => room.skipIntro(socket.id));
    command("game:abandon", (room) => room.abandonGame(socket.id));
    command("game:pause", (room) => room.pauseGame(socket.id));
    command("game:resume", (room) => room.resumeGame(socket.id));
    command("game:ready", (room) => room.ready(socket.id));
    command("session:champions", (room) => room.showChampions(socket.id));
    command("session:end", (room) => room.endSession(socket.id));
    command("session:new", (room) => room.newSession(socket.id));

    socket.on("game:action", (raw, ack?: Ack) => {
      if (!actionLimiter.allow(socket.id)) {
        socket.emit("game:rejected", { reason: "rateLimit", message: "Slow down a touch!" });
        return;
      }
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = GameActionSchema.safeParse(raw);
      if (!parsed.success) return;
      const res = room.playerAction(socket.id, parsed.data.action, parsed.data.playerId);
      if (!res.ok) socket.emit("game:rejected", { reason: res.reason, message: res.message });
      if (typeof ack === "function") ack(res);
    });

    socket.on("game:host", (raw, ack?: Ack) => {
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = GameHostSchema.safeParse(raw);
      if (!parsed.success) return;
      const res = room.hostCommand(socket.id, parsed.data.command);
      if (typeof ack === "function") ack(res);
    });

    socket.on("room:reaction", (raw) => {
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = ReactionSchema.safeParse(raw);
      if (!parsed.success) return;
      room.sendReaction(socket.id, parsed.data.emoji);
    });

    socket.on("disconnect", () => {
      const room = getCurrentRoom();
      if (room && data.isTv) room.detachScreen(socket.id);
      else if (room) room.handleDisconnect(socket.id);
    });
  });
}
