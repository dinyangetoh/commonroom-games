import type { Server, Socket } from "socket.io";
import { RateLimiter } from "@/lib/safety";
import { RoomManager } from "./room-manager";
import {
  AddSharedPlayerSchema,
  ChallengeResolveSchema,
  GamePlayerActionSchema,
  GameSubmitSchema,
  PlayerKickSchema,
  PlayerRenameSchema,
  ReactionSchema,
  RoomCreateSchema,
  RoomJoinSchema,
  RoomLockSchema,
  RoomUpdateConfigSchema,
} from "./schemas";

interface SocketData {
  roomCode?: string;
  isTv?: boolean;
}

export function attachSocketHandlers(io: Server, manager: RoomManager) {
  // Rate limits from Architecture Design Spec:
  // at most 5 submits/sec per socket, 10 joins/min per IP
  const submitLimiter = new RateLimiter(5, 1000);
  const joinLimiter = new RateLimiter(10, 60_000);

  io.on("connection", (socket: Socket) => {
    const data = socket.data as SocketData;
    const ip =
      (socket.handshake.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ||
      socket.handshake.address ||
      socket.id;

    const getCurrentRoom = () => {
      if (!data.roomCode) return undefined;
      return manager.getRoom(data.roomCode);
    };

    socket.on("room:create", (raw, ack?: (res: unknown) => void) => {
      if (!joinLimiter.allow(ip)) {
        ack?.({ ok: false, error: "Too many rooms created recently. Please wait a moment." });
        return;
      }
      const parsed = RoomCreateSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: "Invalid room settings." });
        return;
      }
      const { hostName, avatar, ageGroup, preset, setupType, config } = parsed.data;

      let roomCodeRef = "";
      const room = manager.createRoom(preset, setupType, config, {
        onStateChange: (snapshot) => {
          io.to(snapshot.code).emit("room:state", snapshot);
        },
        onGameEvents: (events) => {
          if (events.length > 0) {
            io.to(roomCodeRef).emit("game:event", events);
          }
        },
        onReaction: (payload) => {
          io.to(roomCodeRef).emit("room:reaction", payload);
        },
      });
      roomCodeRef = room.code;

      const joined = room.joinPlayer({
        socketId: socket.id,
        name: hostName,
        avatar,
        ageGroup,
      });

      if (!joined.ok) {
        manager.deleteRoom(room.code);
        ack?.({ ok: false, error: joined.error });
        return;
      }

      data.roomCode = room.code;
      data.isTv = false;
      socket.join(room.code);

      console.log(`[room:${room.code}] created by ${joined.seat.name} (${joined.seat.id})`);
      ack?.({
        ok: true,
        code: room.code,
        playerId: joined.seat.id,
        playerToken: joined.seat.token,
        snapshot: room.toSnapshot(),
      });
    });

    socket.on("room:join", (raw, ack?: (res: unknown) => void) => {
      if (!joinLimiter.allow(ip)) {
        ack?.({ ok: false, error: "Too many join attempts. Please slow down." });
        return;
      }
      const parsed = RoomJoinSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: "Invalid join details." });
        return;
      }
      const { code, name, avatar, ageGroup, playerToken, asTv } = parsed.data;
      const room = manager.getRoom(code);
      if (!room) {
        ack?.({ ok: false, error: `Room "${code.toUpperCase()}" not found.` });
        return;
      }

      // TV big screen joins as a read-only viewer (no player seat)
      if (asTv) {
        data.roomCode = room.code;
        data.isTv = true;
        socket.join(room.code);
        ack?.({
          ok: true,
          code: room.code,
          asTv: true,
          snapshot: room.toSnapshot(),
        });
        return;
      }

      const joined = room.joinPlayer({
        socketId: socket.id,
        name,
        avatar,
        ageGroup,
        playerToken,
      });

      if (!joined.ok) {
        ack?.({ ok: false, error: joined.error });
        return;
      }

      data.roomCode = room.code;
      data.isTv = false;
      socket.join(room.code);

      console.log(
        `[room:${room.code}] ${joined.reconnected ? "reconnected" : "joined"} ${joined.seat.name} (${joined.seat.id})`
      );
      ack?.({
        ok: true,
        code: room.code,
        playerId: joined.seat.id,
        playerToken: joined.seat.token,
        reconnected: joined.reconnected,
        snapshot: room.toSnapshot(),
      });
    });

    socket.on("room:add-shared-player", (raw, ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) {
        ack?.({ ok: false, error: "Not in a room." });
        return;
      }
      const parsed = AddSharedPlayerSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: "Invalid player details." });
        return;
      }
      const res = room.addSharedPlayer(socket.id, parsed.data);
      ack?.(res.ok ? { ok: true, playerId: res.seat.id } : res);
    });

    socket.on("room:update-config", (raw, ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = RoomUpdateConfigSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: "Invalid rule configuration." });
        return;
      }
      const res = room.updateConfig(socket.id, parsed.data.config, parsed.data.preset);
      ack?.(res);
    });

    socket.on("room:lock", (raw, ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = RoomLockSchema.safeParse(raw);
      if (!parsed.success) return;
      ack?.(room.setLocked(socket.id, parsed.data.locked));
    });

    socket.on("game:start", (ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const res = room.startGame(socket.id);
      if (typeof ack === "function") ack(res);
    });

    socket.on("game:return-lobby", (ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const res = room.returnToLobby(socket.id);
      if (typeof ack === "function") ack(res);
    });

    socket.on("game:pause", (ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const res = room.pauseGame(socket.id);
      if (typeof ack === "function") ack(res);
    });

    socket.on("game:resume", (ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const res = room.resumeGame(socket.id);
      if (typeof ack === "function") ack(res);
    });

    socket.on("game:submit", (raw, ack?: (res: unknown) => void) => {
      if (!submitLimiter.allow(socket.id)) {
        socket.emit("game:rejected", { reason: "rateLimit", message: "Slow down a touch!" });
        return;
      }
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = GameSubmitSchema.safeParse(raw);
      if (!parsed.success) return;

      const res = room.submitWord(
        socket.id,
        parsed.data.word,
        parsed.data.playerId,
        parsed.data.lucky
      );
      if (!res.ok) {
        socket.emit("game:rejected", { reason: res.reason, message: res.message });
      }
      if (typeof ack === "function") ack(res);
    });

    socket.on("game:hint", (raw, ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = GamePlayerActionSchema.safeParse(raw ?? {});
      const res = room.requestHint(socket.id, parsed.success ? parsed.data.playerId : undefined);
      if (!res.ok) {
        socket.emit("game:rejected", { reason: res.reason, message: res.message });
      }
      if (typeof ack === "function") ack(res);
    });

    socket.on("game:pass", (raw, ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = GamePlayerActionSchema.safeParse(raw ?? {});
      const res = room.passTurn(socket.id, parsed.success ? parsed.data.playerId : undefined);
      if (!res.ok) {
        socket.emit("game:rejected", { reason: res.reason, message: res.message });
      }
      if (typeof ack === "function") ack(res);
    });

    socket.on("game:challenge", (ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const res = room.requestChallenge(socket.id);
      if (typeof ack === "function") ack(res);
    });

    socket.on("game:challenge-resolve", (raw, ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = ChallengeResolveSchema.safeParse(raw);
      if (!parsed.success) return;
      const res = room.resolveChallenge(socket.id, parsed.data.approve);
      if (typeof ack === "function") ack(res);
    });

    socket.on("player:kick", (raw, ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = PlayerKickSchema.safeParse(raw);
      if (!parsed.success) return;
      ack?.(room.kickPlayer(socket.id, parsed.data.playerId));
    });

    socket.on("player:rename", (raw, ack?: (res: unknown) => void) => {
      const room = getCurrentRoom();
      if (!room) return;
      const parsed = PlayerRenameSchema.safeParse(raw);
      if (!parsed.success) return;
      ack?.(room.renamePlayer(socket.id, parsed.data.playerId, parsed.data.name));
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
      if (room && !data.isTv) {
        room.handleDisconnect(socket.id);
      }
    });
  });
}
