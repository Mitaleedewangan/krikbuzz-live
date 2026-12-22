import { Server as HttpServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { Ball } from "../models/Ball";
import { setBallBroadcaster } from "../services/simulator";

interface ClientMeta {
  ws: WebSocket;
  matchId: string;
}

const clients = new Set<ClientMeta>();

export function broadcastToMatch(matchId: string, payload: unknown) {
  const msg = JSON.stringify(payload);
  for (const client of clients) {
    if (client.matchId === matchId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(msg);
    }
  }
}

export function attachWebSocketHub(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: "/ws" });

  setBallBroadcaster((matchId, payload) => {
    broadcastToMatch(matchId, payload);
  });

  wss.on("connection", async (ws, req) => {
    const url = new URL(req.url || "/ws", "http://localhost");
    const matchId = url.searchParams.get("matchId") || "demo";
    const sinceParam = url.searchParams.get("since");
    const since = sinceParam !== null ? Number(sinceParam) : -1;

    const meta: ClientMeta = { ws, matchId };
    clients.add(meta);

    try {
      const filter: Record<string, unknown> = { matchId };
      if (!Number.isNaN(since) && since >= 0) {
        filter.seq = { $gt: since };
      }
      const missedBalls = await Ball.find(filter).sort({ seq: 1 }).lean();
      for (const ball of missedBalls) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ball", seq: ball.seq, ball }));
        }
      }
    } catch (err) {
      console.error("WS replay error:", err);
    }

    ws.on("close", () => {
      clients.delete(meta);
    });
  });
}