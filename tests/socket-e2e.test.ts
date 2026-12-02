import { afterAll, beforeAll, describe, expect, it } from "vitest";
import http from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { io as createClient, type Socket as ClientSocket } from "socket.io-client";
import { initServerDictionaries } from "@/games/wordshift/dictionary-server";
import { RoomManager } from "@/engine/room-manager";
import { gameRegistry } from "@/games/registry.server";
import { attachSocketHandlers } from "@/engine/socket-handlers";
import type { RoomSnapshot } from "@/engine/room";

describe("Socket.IO multiplayer room integration", () => {
  let httpServer: http.Server;
  let io: SocketIOServer;
  let manager: RoomManager;
  let port: number;

  beforeAll(async () => {
    initServerDictionaries();
    httpServer = http.createServer();
    io = new SocketIOServer(httpServer, { path: "/socket.io" });
    manager = new RoomManager(gameRegistry);
    attachSocketHandlers(io, manager);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => {
        const addr = httpServer.address();
        port = typeof addr === "object" && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    manager.dispose();
    await new Promise<void>((resolve) => io.close(() => resolve()));
    httpServer.close();
  });

  it("creates a room, joins a second phone + TV screen, and broadcasts room state", async () => {
    const url = `http://127.0.0.1:${port}`;
    const host: ClientSocket = createClient(url, { path: "/socket.io", transports: ["websocket"] });
    const guest: ClientSocket = createClient(url, { path: "/socket.io", transports: ["websocket"] });
    const tv: ClientSocket = createClient(url, { path: "/socket.io", transports: ["websocket"] });

    await Promise.all([
      new Promise<void>((r) => host.on("connect", () => r())),
      new Promise<void>((r) => guest.on("connect", () => r())),
      new Promise<void>((r) => tv.on("connect", () => r())),
    ]);

    const created = await new Promise<{
      ok: boolean;
      code: string;
      playerId: string;
      playerToken: string;
      snapshot: RoomSnapshot;
    }>((resolve) => {
      host.emit(
        "room:create",
        {
          hostName: "Mum",
          avatar: "🦉",
          ageGroup: "adult",
          preset: "normal",
          setupType: "tv",
        },
        resolve
      );
    });

    expect(created.ok).toBe(true);
    expect(created.code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}$/);

    const tvJoin = await new Promise<{ ok: boolean; asTv: boolean; snapshot: RoomSnapshot }>(
      (resolve) => {
        tv.emit("room:join", { code: created.code, asTv: true }, resolve);
      }
    );
    expect(tvJoin.ok).toBe(true);
    expect(tvJoin.asTv).toBe(true);

    const guestJoin = await new Promise<{
      ok: boolean;
      playerId: string;
      snapshot: RoomSnapshot;
    }>((resolve) => {
      guest.emit(
        "room:join",
        { code: created.code, name: "Ada", avatar: "🦊", ageGroup: "junior" },
        resolve
      );
    });
    expect(guestJoin.ok).toBe(true);
    expect(guestJoin.snapshot.players).toHaveLength(2);

    host.disconnect();
    guest.disconnect();
    tv.disconnect();
  });
});
