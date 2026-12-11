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
import { closePrisma } from "./src/server/db";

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
    // One bad request must never take the process (and every live room) down with it
    try {
      await route(req, res);
    } catch (err) {
      console.error("[http]", req.method, req.url?.split("?")[0], err instanceof Error ? err.stack ?? err.message : err);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ ok: false }));
      } else {
        res.destroy();
      }
    }
  });

  const route = async (req: http.IncomingMessage, res: http.ServerResponse) => {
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
    await handle(req, res);
  };

  const configuredOrigins = (process.env.APP_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (!dev && configuredOrigins.length === 0) {
    console.warn("[socket.io] Set APP_ORIGIN (or NEXT_PUBLIC_SITE_URL) in production to restrict WebSocket CORS origins.");
  }

  const io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    maxHttpBufferSize: 128 * 1024,
    cors: {
      origin: configuredOrigins.length > 0 ? configuredOrigins : "*",
      methods: ["GET", "POST"],
    },
  });

  attachSocketHandlers(io, roomManager);

  httpServer.listen(port, hostname, () => {
    console.log(`> ${SUITE_NAME} ready on http://localhost:${port} (${dev ? "dev" : "prod"})`);
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceExit = setTimeout(() => process.exit(0), 5000);
    forceExit.unref();
    roomManager.dispose();
    // Last checkpoints out first, then the database connections
    await tracker.close().catch(() => {});
    await closePrisma().catch(() => {});
    io.close();
    httpServer.close(() => process.exit(0));
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

// A promise that fails with nobody listening shouldn't end every live game night: log it and carry on
process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason instanceof Error ? reason.stack ?? reason.message : reason);
});

bootstrap().catch((err) => {
  console.error(`Failed to start the ${SUITE_NAME} server:`, err);
  process.exit(1);
});
