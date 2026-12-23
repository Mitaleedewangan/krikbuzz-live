import { useEffect, useMemo, useState } from "react";
import { apiFetch, getToken, setToken } from "./api/client";
import { useMatchSocket, type ChatMsg } from "./hooks/useMatchSocket";

type Bucket = "0-5" | "6-10" | "11+";

interface LeaderRow {
  rank: number;
  userId: string;
  name: string;
  points: number;
  picks: number;
}

export default function App() {
  const matchId = "demo";
  const { balls, liveChats, lastSettlement, connected } = useMatchSocket(matchId);

  const [tab, setTab] = useState<"live" | "leaderboard">("live");
  const [email, setEmail] = useState("fan@example.com");
  const [password, setPassword] = useState("Password123!");
  const [loggedIn, setLoggedIn] = useState(Boolean(getToken()));
  const [authMsg, setAuthMsg] = useState("");

  const [over, setOver] = useState(6);
  const [bucket, setBucket] = useState<Bucket>("6-10");
  const [predStatus, setPredStatus] = useState("");
  const [showToast, setShowToast] = useState(false);

  const [historyChats, setHistoryChats] = useState<ChatMsg[]>([]);
  const [chatText, setChatText] = useState("");
  const [leaderboard, setLeaderboard] = useState<LeaderRow[]>([]);

  const stats = useMemo(() => {
    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;

    for (const b of balls as any[]) {
      const extraType = b.extraType ?? b.extra ?? "none";
      const isExtraWideOrNo = extraType === "wide" || extraType === "noball";
      const isWicket = Boolean(b.isWicket ?? b.wicket);
      const isLegal = b.isLegal !== undefined ? Boolean(b.isLegal) : !isExtraWideOrNo;

      runs += Number(b.runs || 0) + (isExtraWideOrNo ? 1 : 0);
      if (isWicket) wickets += 1;
      if (isLegal) legalBalls += 1;
    }

    const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
    return { runs, wickets, overs };
  }, [balls]);

  const chats = useMemo(() => {
    const map = new Map<string, ChatMsg>();
    for (const m of historyChats) map.set(m._id, m);
    for (const m of liveChats) map.set(m._id, m);
    return Array.from(map.values());
  }, [historyChats, liveChats]);

  async function loadLeaderboard() {
    const res = await apiFetch<{ leaderboard: LeaderRow[] }>("/leaderboard");
    setLeaderboard(res.leaderboard);
  }

  async function loadChats() {
    const res = await apiFetch<{ messages: ChatMsg[] }>(`/matches/${matchId}/chat`);
    setHistoryChats(res.messages);
  }

  useEffect(() => {
    loadChats().catch(() => {});
    loadLeaderboard().catch(() => {});
  }, []);

  useEffect(() => {
    if (!lastSettlement) return;
    setShowToast(true);
    loadLeaderboard().catch(() => {});

    const timer = setTimeout(() => setShowToast(false), 6000);
    return () => clearTimeout(timer);
  }, [lastSettlement]);

async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthMsg("");
    try {
      const res = await apiFetch<{ token: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setToken(res.token);
      setLoggedIn(true);
      setAuthMsg("Logged in");
    } catch (err: any) {
      setAuthMsg(err.message);
    }
  }

  async function submitPrediction(selected: Bucket) {
    setBucket(selected);
    try {
      await apiFetch(`/matches/${matchId}/predictions`, {
        method: "POST",
        body: JSON.stringify({ innings: 1, over, bucket: selected }),
      });
      setPredStatus(`Saved ${selected} for Over ${over}`);
    } catch (err: any) {
      setPredStatus(err.message);
    }
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatText.trim()) return;
    try {
      await apiFetch(`/matches/${matchId}/chat`, {
        method: "POST",
        body: JSON.stringify({ text: chatText.trim() }),
      });
      setChatText("");
    } catch (err: any) {
      setPredStatus(err.message);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold tracking-tight text-emerald-400">Krikbuzz Live</span>
            <span className={`rounded-full px-2 py-0.5 text-xs ${connected ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"}`}>
              {connected ? "LIVE WS" : "RECONNECTING"}
            </span>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setTab("live")} className={`rounded-lg px-3 py-1.5 text-sm ${tab === "live" ? "bg-emerald-500 text-slate-950 font-semibold" : "bg-slate-800"}`}>
              Match
            </button>
            <button
              onClick={() => { setTab("leaderboard"); loadLeaderboard().catch(() => {}); }}
              className={`rounded-lg px-3 py-1.5 text-sm ${tab === "leaderboard" ? "bg-emerald-500 text-slate-950 font-semibold" : "bg-slate-800"}`}
            >
              Leaderboard
            </button>
            {loggedIn && (
              <button
                onClick={() => {
                  setToken("");
                  setLoggedIn(false);
                  setAuthMsg("Logged out — please login again");
                }}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-700"
              >
                Logout
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 p-4">
        {showToast && lastSettlement && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-sm text-emerald-200">
            <span>
              <strong>Over {lastSettlement.over} Settled!</strong> {lastSettlement.totalRuns} runs (
              <span className="font-semibold text-amber-300">{lastSettlement.winningBucket}</span>) —{" "}
              {lastSettlement.winners} winner(s) awarded +10 pts.
            </span>
            <button onClick={() => setShowToast(false)} className="ml-4 text-xs text-emerald-300 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {!loggedIn && (
          <form onSubmit={handleLogin} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3">
            <input value={email} onChange={(e) => setEmail(e.target.value)} className="rounded bg-slate-800 px-3 py-1.5 text-sm" placeholder="Email" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="rounded bg-slate-800 px-3 py-1.5 text-sm" placeholder="Password" />
            <button className="rounded bg-emerald-500 px-3 py-1.5 text-sm font-semibold text-slate-950">Login</button>
            {authMsg && <span className="text-xs text-amber-300">{authMsg}</span>}
          </form>
        )}

        {tab === "live" ? (
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-4 md:col-span-2">
              <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-baseline justify-between">
                  <div>
                    <p className="text-xs uppercase text-slate-400">Match: {matchId}</p>
                    <h1 className="text-3xl font-extrabold">{stats.runs}/{stats.wickets}</h1>
                  </div>
                  <p className="text-sm text-slate-300">Overs: <span className="font-semibold">{stats.overs}</span></p>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(balls as any[]).slice(-12).map((b) => {
                    const isWicket = Boolean(b.isWicket ?? b.wicket);
                    const extraType = b.extraType ?? b.extra ?? "none";
                    const hasExtra = extraType && extraType !== "none";
                    return (
                      <span
                        key={b.seq}
                        className={`rounded-md px-2 py-1 text-xs font-semibold ${
                          isWicket ? "bg-rose-600 text-white" : b.runs >= 4 ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-200"
                        }`}
                      >
                        {isWicket ? "W" : hasExtra ? `${b.runs}${String(extraType)[0].toUpperCase()}` : b.runs}
                      </span>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">Over Runs Prediction (+10 pts)</h2>
                  <label className="text-xs text-slate-400">
                    Over:
                    <input type="number" min={0} value={over} onChange={(e) => setOver(Number(e.target.value))} className="ml-2 w-16 rounded bg-slate-800 px-2 py-1 text-slate-100" />
                  </label>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {(["0-5", "6-10", "11+"] as Bucket[]).map((b) => (
                    <button
                      key={b}
                      onClick={() => submitPrediction(b)}
                      className={`rounded-lg py-2.5 text-sm font-semibold transition ${bucket === b ? "bg-emerald-500 text-slate-950" : "bg-slate-800 hover:bg-slate-700"}`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
                {predStatus && <p className="mt-2 text-xs text-emerald-300">{predStatus}</p>}
              </section>

              <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <h2 className="mb-2 font-semibold">Commentary</h2>
                <div className="max-h-56 space-y-1.5 overflow-y-auto text-sm">
                  {[...balls].reverse().slice(0, 15).map((b) => (
                    <div key={b.seq} className="border-b border-slate-800/70 pb-1.5 text-slate-300">
                      <span className="mr-2 font-mono text-xs text-emerald-400">#{b.seq}</span>
                      {b.commentary || `Over ${b.over}: ${b.runs} runs`}
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <aside className="flex h-[520px] flex-col rounded-xl border border-slate-800 bg-slate-900 p-4">
              <h2 className="mb-2 font-semibold">Fan Chat</h2>
              <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-sm">
                {chats.map((m) => (
                  <div key={m._id} className="rounded-lg bg-slate-800/80 p-2">
                    <span className="text-xs font-semibold text-emerald-300">{m.userName}</span>
                    <p className="text-slate-100">{m.text}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={sendChat} className="mt-2 flex gap-2">
                <input value={chatText} onChange={(e) => setChatText(e.target.value)} placeholder="Type message..." className="flex-1 rounded-lg bg-slate-800 px-3 py-2 text-sm" />
                <button className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950">Send</button>
              </form>
            </aside>
          </div>
        ) : (
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <h2 className="mb-3 text-lg font-semibold">Leaderboard</h2>
            <div className="divide-y divide-slate-800">
              {leaderboard.map((row) => (
                <div key={row.userId} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <span className="mr-3 font-bold text-emerald-400">#{row.rank}</span>
                    <span className="font-medium">{row.name}</span>
                    <span className="ml-2 text-xs text-slate-400">({row.picks} picks)</span>
                  </div>
                  <span className="font-bold text-amber-300">{row.points} pts</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}