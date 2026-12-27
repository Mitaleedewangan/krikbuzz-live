import { useEffect, useMemo, useState, useRef } from "react";
import { ApiError, apiFetch, getToken, setToken } from "./api/client";
import { useMatchSocket, type ChatMsg } from "./hooks/useMatchSocket";
import { AuthBar, type AuthUser } from "./components/AuthBar";

type Bucket = "0-5" | "6-10" | "11+";

interface LeaderRow {
  rank: number;
  userId: string;
  name: string;
  points: number;
  picks: number;
}

interface AskResponse {
  answer: string;
  grounded?: boolean;
}

const ASK_PRESETS = [
  "Who is the top scorer?",
  "What is the current score and run rate?",
  "Summary of the latest over",
];

export default function App() {
  const matchId = "demo";
  const [socketResetKey, setSocketResetKey] = useState(0);
  const { balls, liveChats, lastSettlement, connected } = useMatchSocket(
    matchId,
    socketResetKey,
  );

  const [tab, setTab] = useState<"live" | "leaderboard">("live");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getToken()));
  const [currentUserId, setCurrentUserId] = useState("");

  const authBarRef = useRef<HTMLDivElement | null>(null);

  const [over, setOver] = useState(6);
  const [bucket, setBucket] = useState<Bucket>("6-10");
  const [predStatus, setPredStatus] = useState("");
  const [predError, setPredError] = useState("");
  const [showToast, setShowToast] = useState(false);

  const [historyChats, setHistoryChats] = useState<ChatMsg[]>([]);
  const [chatText, setChatText] = useState("");
  const [chatError, setChatError] = useState("");
  const [retryAfterSec, setRetryAfterSec] = useState(0);

  const [question, setQuestion] = useState(ASK_PRESETS[0]);
  const [askAnswer, setAskAnswer] = useState("");
  const [askGrounded, setAskGrounded] = useState<boolean | null>(null);
  const [asking, setAsking] = useState(false);

  const [leaderboard, setLeaderboard] = useState<LeaderRow[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);

  const isAuthenticated = Boolean(user || hasToken);

  const stats = useMemo(() => {
    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;

    for (const b of balls as any[]) {
      const extraType = b.extraType ?? b.extra ?? "none";
      const isExtraWideOrNo = extraType === "wide" || extraType === "noball";
      const isWicket = Boolean(b.isWicket ?? b.wicket);
      const isLegal =
        b.isLegal !== undefined ? Boolean(b.isLegal) : !isExtraWideOrNo;

      runs += Number(b.runs || 0);
      if (isWicket) wickets += 1;
      if (isLegal) legalBalls += 1;
    }

    const oversFloat = legalBalls / 6;
    const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
    const crr = oversFloat > 0 ? (runs / oversFloat).toFixed(2) : "0.00";
    return { runs, wickets, overs, crr };
  }, [balls]);

  const chats = useMemo(() => {
    const map = new Map<string, ChatMsg>();
    for (const m of historyChats) map.set(m._id, m);
    for (const m of liveChats) map.set(m._id, m);
    return Array.from(map.values());
  }, [historyChats, liveChats]);

  async function loadLeaderboard() {
    setLoadingBoard(true);
    try {
      const res = await apiFetch<{ leaderboard: LeaderRow[] }>(
        `/matches/${matchId}/leaderboard`,
      );
      setLeaderboard(res.leaderboard);
    } catch {
      const fallback = await apiFetch<{ leaderboard: LeaderRow[] }>(
        "/leaderboard",
      );
      setLeaderboard(fallback.leaderboard);
    } finally {
      setLoadingBoard(false);
    }
  }

  async function loadChats() {
    const res = await apiFetch<{ messages: ChatMsg[] }>(
      `/matches/${matchId}/chat`,
    );
    setHistoryChats(res.messages);
  }

  useEffect(() => {
    loadChats().catch(() => {});
    loadLeaderboard().catch(() => {});
  }, [matchId]);

  useEffect(() => {
    if (!lastSettlement) return;
    setShowToast(true);
    loadLeaderboard().catch(() => {});

    const timer = setTimeout(() => setShowToast(false), 6000);
    return () => clearTimeout(timer);
  }, [lastSettlement]);

  useEffect(() => {
    if (retryAfterSec <= 0) return;
    const id = setInterval(() => {
      setRetryAfterSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [retryAfterSec]);

  function handleAuthChange(nextUser: AuthUser | null) {
    setUser(nextUser);
    const tokenPresent = Boolean(getToken());
    setHasToken(tokenPresent);
    const id =
      (nextUser as (AuthUser & { _id?: string }) | null)?.id ||
      (nextUser as (AuthUser & { _id?: string }) | null)?._id ||
      "";
    setCurrentUserId(id);

    if (nextUser || tokenPresent) {
      loadChats().catch(() => {});
      loadLeaderboard().catch(() => {});
    }
  }

  function handleLogout() {
    setToken("");
    setHasToken(false);
    setUser(null);
    setCurrentUserId("");
    setHistoryChats([]);
    setPredStatus("");
    setPredError("");
    setChatError("");
    setRetryAfterSec(0);
    setAskAnswer("");
    setAskGrounded(null);
    setSocketResetKey((k) => k + 1);
  }

  async function submitPrediction(selected: Bucket) {
    setBucket(selected);
    setPredStatus("");
    setPredError("");
    try {
      await apiFetch(`/matches/${matchId}/predictions`, {
        method: "POST",
        body: JSON.stringify({ innings: 1, over, bucket: selected }),
      });
      setPredStatus(`Saved ${selected} for Over ${over}`);
    } catch (err: any) {
      setPredError(err?.message || "Could not save prediction");
    }
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatText.trim() || retryAfterSec > 0) return;

    if (!isAuthenticated) {
      setChatError(
        "Please login or sign up first to send messages in Fan Chat.",
      );
      authBarRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      return;
    }

    setChatError("");
    try {
      await apiFetch(`/matches/${matchId}/chat`, {
        method: "POST",
        body: JSON.stringify({ text: chatText.trim() }),
      });
      setChatText("");
    } catch (err: any) {
      const isAuthErr =
        err instanceof ApiError && (err.status === 401 || err.status === 403);
      const msg = isAuthErr
        ? "Session expired or missing token — please login again to send messages."
        : err?.message || "Failed to send message";
      setChatError(msg);
      if (err instanceof ApiError && err.status === 429) {
        setRetryAfterSec(err.retryAfterSec ?? 10);
      }
    }
  }

  async function handleAsk(overrideQuestion?: string) {
    const q = (overrideQuestion ?? question).trim();
    if (!q) return;

    if (!isAuthenticated) {
      setAskAnswer("Please login or sign up first to use Ask the Match.");
      setAskGrounded(false);
      authBarRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      return;
    }

    setAsking(true);
    setAskAnswer("");
    setAskGrounded(null);
    try {
      const res = await apiFetch<AskResponse>(`/matches/${matchId}/ask`, {
        method: "POST",
        body: JSON.stringify({ question: q }),
      });
      setAskAnswer(res.answer);
      setAskGrounded(Boolean(res.grounded));
    } catch (err: any) {
      const isAuthErr =
        err instanceof ApiError && (err.status === 401 || err.status === 403);
      setAskAnswer(
        isAuthErr
          ? "Session expired or missing token — please login again to ask the match."
          : err?.message || "Unable to answer right now.",
      );
      setAskGrounded(false);
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold tracking-tight text-emerald-400">
              Krikbuzz Live
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                connected
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-rose-500/20 text-rose-300"
              }`}
            >
              {connected ? "LIVE WS" : "RECONNECTING"}
            </span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setTab("live")}
              className={`rounded-lg px-3 py-1.5 text-sm ${
                tab === "live"
                  ? "bg-emerald-500 font-semibold text-slate-950"
                  : "bg-slate-800 hover:bg-slate-700"
              }`}
            >
              Match
            </button>
            <button
              onClick={() => {
                setTab("leaderboard");
                loadLeaderboard().catch(() => {});
              }}
              className={`rounded-lg px-3 py-1.5 text-sm ${
                tab === "leaderboard"
                  ? "bg-emerald-500 font-semibold text-slate-950"
                  : "bg-slate-800 hover:bg-slate-700"
              }`}
            >
              Leaderboard
            </button>
            {isAuthenticated && (
              <button
                onClick={handleLogout}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-700"
              >
                Logout
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 p-4">
        {showToast && lastSettlement && (
          <div
            role="status"
            className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-sm text-emerald-200"
          >
            <span>
              <strong>Over {lastSettlement.over} Settled!</strong>{" "}
              {lastSettlement.totalRuns} runs (
              <span className="font-semibold text-amber-300">
                {lastSettlement.winningBucket}
              </span>
              ) — {lastSettlement.winners} winner(s) awarded points.
            </span>
            <button
              onClick={() => setShowToast(false)}
              className="ml-4 text-xs text-emerald-300 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {!isAuthenticated && (
          <div ref={authBarRef}>
            <AuthBar user={user} onAuthChange={handleAuthChange} />
          </div>
        )}

        {tab === "live" ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-slate-400">
                      Match: {matchId}
                    </p>
                    <h1 className="text-3xl font-extrabold tabular-nums">
                      {stats.runs}/{stats.wickets}
                    </h1>
                  </div>
                  <div className="text-right text-sm text-slate-300 tabular-nums">
                    <p>
                      Overs:{" "}
                      <span className="font-semibold">{stats.overs}</span>
                    </p>
                    <p className="text-xs text-slate-400">CRR: {stats.crr}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(balls as any[]).slice(-12).map((b) => {
                    const isWicket = Boolean(b.isWicket ?? b.wicket);
                    const extraType = b.extraType ?? b.extra ?? "none";
                    const hasExtra = extraType && extraType !== "none";
                    return (
                      <span
                        key={b.seq}
                        className={`rounded-md px-2 py-1 text-xs font-semibold tabular-nums ${
                          isWicket
                            ? "bg-rose-600 text-white"
                            : b.runs >= 4
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-800 text-slate-200"
                        }`}
                      >
                        {isWicket
                          ? "W"
                          : hasExtra
                            ? `${b.runs}${String(extraType)[0].toUpperCase()}`
                            : b.runs}
                      </span>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">Over Runs Prediction</h2>
                  <label className="text-xs text-slate-400">
                    Over:
                    <input
                      type="number"
                      min={0}
                      value={over}
                      onChange={(e) =>
                        setOver(Math.max(0, Number(e.target.value)))
                      }
                      className="ml-2 w-16 rounded bg-slate-800 px-2 py-1 text-slate-100 tabular-nums"
                    />
                  </label>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {(["0-5", "6-10", "11+"] as Bucket[]).map((b) => (
                    <button
                      key={b}
                      onClick={() => submitPrediction(b)}
                      className={`rounded-lg py-2.5 text-sm font-semibold transition ${
                        bucket === b
                          ? "bg-emerald-500 text-slate-950"
                          : "bg-slate-800 hover:bg-slate-700"
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
                {predStatus && (
                  <p className="mt-2 text-xs text-emerald-300">{predStatus}</p>
                )}
                {predError && (
                  <p role="alert" className="mt-2 text-xs text-rose-300">
                    {predError}
                  </p>
                )}
              </section>

              <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">Ask the Match (Grounded AI)</h2>
                  {askGrounded !== null && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        askGrounded
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {askGrounded ? "Grounded" : "Refused / Limited"}
                    </span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ASK_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setQuestion(preset);
                        handleAsk(preset);
                      }}
                      className="rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="mt-2.5 flex gap-2">
                  <input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask from stored match data..."
                    className="flex-1 rounded-lg bg-slate-800 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={asking}
                    onClick={() => handleAsk()}
                    className="rounded-lg bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
                  >
                    {asking ? "Asking..." : "Ask"}
                  </button>
                </div>
                {askAnswer && (
                  <p className="mt-2.5 rounded-lg bg-slate-800/80 p-2.5 text-sm text-slate-200">
                    {askAnswer}
                  </p>
                )}
              </section>

              <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <h2 className="mb-2 font-semibold">Commentary</h2>
                <div className="max-h-56 space-y-1.5 overflow-y-auto text-sm">
                  {balls.length === 0 ? (
                    <p className="text-slate-400">
                      Waiting for live deliveries...
                    </p>
                  ) : (
                    [...balls]
                      .reverse()
                      .slice(0, 15)
                      .map((b) => (
                        <div
                          key={b.seq}
                          className="border-b border-slate-800/70 pb-1.5 text-slate-300"
                        >
                          <span className="mr-2 font-mono text-xs text-emerald-400">
                            #{b.seq}
                          </span>
                          {b.commentary || `Over ${b.over}: ${b.runs} runs`}
                        </div>
                      ))
                  )}
                </div>
              </section>
            </div>

            <aside className="flex h-[560px] flex-col rounded-xl border border-slate-800 bg-slate-900 p-4">
              <h2 className="mb-2 font-semibold">Fan Chat</h2>
              <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-sm">
                {chats.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No chat messages yet.
                  </p>
                ) : (
                  chats.map((m) => (
                    <div key={m._id} className="rounded-lg bg-slate-800/80 p-2">
                      <span className="text-xs font-semibold text-emerald-300">
                        {m.userName}
                      </span>
                      <p className="text-slate-100">{m.text}</p>
                    </div>
                  ))
                )}
              </div>

              {chatError && (
                <div
                  role="alert"
                  className="mt-2 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-xs text-rose-200"
                >
                  {chatError}
                  {retryAfterSec > 0 && ` (Retry in ${retryAfterSec}s)`}
                </div>
              )}

              <form onSubmit={sendChat} className="mt-2 flex gap-2">
                <input
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder={
                    isAuthenticated
                      ? "Type message..."
                      : "Type message (login required to send)..."
                  }
                  className="flex-1 rounded-lg bg-slate-800 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={retryAfterSec > 0}
                  className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {retryAfterSec > 0 ? `${retryAfterSec}s` : "Send"}
                </button>
              </form>
            </aside>
          </div>
        ) : (
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Leaderboard</h2>
              <button
                onClick={() => loadLeaderboard().catch(() => {})}
                className="rounded-lg bg-slate-800 px-3 py-1 text-xs text-slate-200 hover:bg-slate-700"
              >
                {loadingBoard ? "Refreshing..." : "Refresh"}
              </button>
            </div>
            {leaderboard.length === 0 ? (
              <p className="text-sm text-slate-400">
                No predictions settled yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-800">
                {leaderboard.map((row) => {
                  const isMe = currentUserId && row.userId === currentUserId;
                  return (
                    <div
                      key={row.userId}
                      className={`flex items-center justify-between px-2 py-2.5 text-sm ${
                        isMe ? "rounded-lg bg-emerald-500/10" : ""
                      }`}
                    >
                      <div>
                        <span className="mr-3 font-bold text-emerald-400">
                          #{row.rank}
                        </span>
                        <span className="font-medium">{row.name}</span>
                        {isMe && (
                          <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            You
                          </span>
                        )}
                        <span className="ml-2 text-xs text-slate-400">
                          ({row.picks} picks)
                        </span>
                      </div>
                      <span className="font-bold text-amber-300 tabular-nums">
                        {row.points} pts
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
