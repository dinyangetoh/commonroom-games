import http from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { initServerDictionaries } from "./src/lib/dictionary-server";
import { RoomManager } from "./src/rooms/room-manager";
import { attachSocketHandlers } from "./src/rooms/socket-handlers";

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

async function bootstrap() {
  initServerDictionaries();

  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();

  await app.prepare();

  const roomManager = new RoomManager();

  const httpServer = http.createServer((req, res) => {
    if (req.url === "/api/health") {
      const stats = roomManager.getStats();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          service: "wordshift",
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
    console.log(`> WordShift ready on http://localhost:${port} (${dev ? "dev" : "prod"})`);
  });

  const shutdown = () => {
    roomManager.dispose();
    io.close();
    httpServer.close(() => process.exit(0));
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((err) => {
  console.error("Failed to start WordShift server:", err);
  process.exit(1);
});
