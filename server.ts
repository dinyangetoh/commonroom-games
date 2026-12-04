import http from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { initServerDictionaries } from "./src/games/wordshift/dictionary-server";
import { RoomManager } from "./src/engine/room-manager";
import { attachSocketHandlers } from "./src/engine/socket-handlers";
import { gameRegistry } from "./src/games/registry.server";
import { SUITE_NAME } from "./src/lib/brand";
import { checkpointToEvent, createTracker, handleAnalyticsRoute } from "./src/analytics/server";
import { createHouseholdStore, handleHouseholdRoute } from "./src/household/server";

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

async function bootstrap() {
  initServerDictionaries();

  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();

  await app.prepare();

  const tracker = await createTracker();
  const households = await createHouseholdStore();

  // Retention, once at start and then daily: analytics events after 13 months, households no
  // device has opened for 18 months
  const days = (name: string, fallback: number) => Math.max(1, Number(process.env[name]) || fallback);
  const retention = async () => {
    const now = Date.now();
    try {
      await tracker.sink.prune(new Date(now - days("ANALYTICS_RETENTION_DAYS", 395) * 86_400_000));
      const gone = await households.pruneInactive(new Date(now - days("HOUSEHOLD_RETENTION_DAYS", 548) * 86_400_000));
      if (gone) console.log(`> Retention: removed ${gone} inactive households`);
    } catch (err) {
      console.error("[retention]", err instanceof Error ? err.message : err);
    }
  };
  void retention();
  setInterval(retention, 24 * 60 * 60 * 1000).unref();
  const roomManager = new RoomManager(gameRegistry, checkpointToEvent(tracker));

  const httpServer = http.createServer(async (req, res) => {
    if (req.url?.startsWith("/api/events") || req.url?.startsWith("/api/admin/")) {
      if (await handleAnalyticsRoute(req, res, tracker)) return;
    }
    if (req.url?.startsWith("/api/household")) {
      if (await handleHouseholdRoute(req, res, households)) return;
    }
    if (req.url === "/api/health") {
      const stats = roomManager.getStats();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          service: "common-room-games",
          uptimeSec: Math.round(process.uptime()),
          ...stats,
        })
      );
      return;
    }
    handle(req, res);
  });

  const io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  attachSocketHandlers(io, roomManager);

  httpServer.listen(port, hostname, () => {
    console.log(`> ${SUITE_NAME} ready on http://localhost:${port} (${dev ? "dev" : "prod"})`);
  });

  const shutdown = async () => {
    roomManager.dispose();
    await tracker.close().catch(() => {});
    io.close();
    httpServer.close(() => process.exit(0));
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((err) => {
  console.error(`Failed to start the ${SUITE_NAME} server:`, err);
  process.exit(1);
});
