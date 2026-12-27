import { useEffect, useRef, useState } from "react";

const RAW_API_URL =
  import.meta.env.VITE_API_URL || "https://krikbuzz-live-piwp.onrender.com";
const API_BASE = RAW_API_URL.replace(/\/+$/, "");

const WS_BASE = (import.meta.env.VITE_WS_URL || API_BASE)
  .replace(/\/+$/, "")
  .replace(/^https:/i, "wss:")
  .replace(/^http:/i, "ws:");

export interface BallEvent {
  seq: number;
  innings: number;
  over: number;
  ballInOver?: number;
  runs: number;
  extra?: string;
  wicket?: boolean;
  commentary?: string;
}

export interface ChatMsg {
  _id: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface SettlementEvent {
  settled: boolean;
  matchId: string;
  innings: number;
  over: number;
  totalRuns: number;
  winningBucket: string;
  winners: number;
}

export function useMatchSocket(matchId: string, resetVersion = 0) {
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [liveChats, setLiveChats] = useState<ChatMsg[]>([]);
  const [lastSettlement, setLastSettlement] = useState<SettlementEvent | null>(null);
  const [connected, setConnected] = useState(false);
  const lastSeqRef = useRef<number>(-1);

  useEffect(() => {
    setLiveChats([]);
    setLastSettlement(null);
  }, [resetVersion]);

  useEffect(() => {
    setBalls([]);
    setLiveChats([]);
    setLastSettlement(null);
    lastSeqRef.current = -1;

    let ws: WebSocket;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let closedByUser = false;

    const syncMissedBalls = async () => {
      try {
        const since = lastSeqRef.current;
        const res = await fetch(
          `${API_BASE}/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`
        );
        if (!res.ok) return;
        const data = await res.json();
        const missed: BallEvent[] = Array.isArray(data.balls) ? data.balls : [];
        if (!missed.length) return;

        lastSeqRef.current = Math.max(
          lastSeqRef.current,
          ...missed.map((b) => Number(b.seq ?? -1))
        );

        setBalls((prev) => {
          const bySeq = new Map<number, BallEvent>();
          for (const b of prev) bySeq.set(b.seq, b);
          for (const b of missed) bySeq.set(b.seq, b);
          return Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
        });
      } catch {
        // ignore transient sync failure
      }
    };

    const connect = () => {
      const since = lastSeqRef.current;
      const url = `${WS_BASE}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;

      ws = new WebSocket(url);

      ws.onopen = () => {
        setConnected(true);
        syncMissedBalls();
      };

      ws.onclose = () => {
        setConnected(false);
        if (!closedByUser) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };

      ws.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload.type === "ball" && payload.ball) {
            const b: BallEvent = payload.ball;
            lastSeqRef.current = Math.max(lastSeqRef.current, b.seq ?? -1);
            setBalls((prev) => {
              if (prev.some((x) => x.seq === b.seq)) return prev;
              return [...prev, b].sort((a, b2) => a.seq - b2.seq);
            });
          } else if (payload.type === "chat" && payload.message) {
            const m: ChatMsg = payload.message;
            setLiveChats((prev) => (prev.some((x) => x._id === m._id) ? prev : [...prev, m]));
          } else if (payload.type === "settlement" && payload.summary) {
            setLastSettlement(payload.summary);
          }
        } catch {
          // ignore malformed frames
        }
      };
    };

    connect();
    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [matchId]);

  return { balls, liveChats, lastSettlement, connected };
}