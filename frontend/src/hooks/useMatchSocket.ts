import { useEffect, useRef, useState } from "react";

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

export function useMatchSocket(matchId: string) {
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [liveChats, setLiveChats] = useState<ChatMsg[]>([]);
  const [lastSettlement, setLastSettlement] = useState<SettlementEvent | null>(null);
  const [connected, setConnected] = useState(false);
  const lastSeqRef = useRef<number>(-1);

  useEffect(() => {
    setBalls([]);
    setLiveChats([]);
    setLastSettlement(null);
    lastSeqRef.current = -1;

    let ws: WebSocket;
    let closedByUser = false;

    const connect = () => {
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      const since = lastSeqRef.current;
      const url = `${protocol}://${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;

      ws = new WebSocket(url);

      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        if (!closedByUser) setTimeout(connect, 2000);
      };

      ws.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload.type === "ball" && payload.ball) {
            const b: BallEvent = payload.ball;
            lastSeqRef.current = Math.max(lastSeqRef.current, b.seq ?? -1);
            setBalls((prev) => (prev.some((x) => x.seq === b.seq) ? prev : [...prev, b]));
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
      ws?.close();
    };
  }, [matchId]);

  return { balls, liveChats, lastSettlement, connected };
}