import { Ball } from "../models/Ball";
import { Match } from "../models/Match";
import { settleOverPredictions } from "./settlement";

const BATTERS = ["Virat K.", "Rohit S.", "Suryakumar Y.", "Hardik P."];
const BOWLERS = ["Pat C.", "Mitchell S.", "Josh H.", "Adam Z."];

type BroadcastFn = (matchId: string, payload: unknown) => void;
let broadcastBall: BroadcastFn | null = null;
const settledOvers = new Set<string>();
const activeSimulations = new Map<string, Promise<unknown>>();

export function setBallBroadcaster(fn: BroadcastFn) {
  broadcastBall = fn;
}

export async function simulateNextBall(matchId: string) {
  const existing = activeSimulations.get(matchId);
  if (existing) {
    return existing as ReturnType<typeof runSimulation>;
  }

  const task = runSimulation(matchId).finally(() => {
    activeSimulations.delete(matchId);
  });
  activeSimulations.set(matchId, task);
  return task;
}

async function runSimulation(matchId: string) {
  const match = await Match.findOne({ matchId });
  if (!match) return null;
  if (match.status === "completed") return null;

  const lastBall = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
  const nextSeq = lastBall ? lastBall.seq + 1 : 0;

  const prevLegalCount = await Ball.countDocuments({
    matchId,
    innings: match.currentInnings,
    isLegal: true,
  });

  const roll = Math.random();
  let extraType: "none" | "wide" | "noball" | "bye" | "legbye" = "none";
  let isLegal = true;
  let runs = 0;
  let isWicket = false;

  if (roll < 0.06) {
    extraType = "wide";
    isLegal = false;
  } else if (roll < 0.1) {
    extraType = "noball";
    isLegal = false;
    runs = 1;
  } else if (roll < 0.18) {
    isWicket = true;
  } else if (roll < 0.38) {
    runs = 0;
  } else if (roll < 0.65) {
    runs = 1;
  } else if (roll < 0.78) {
    runs = 2;
  } else if (roll < 0.92) {
    runs = 4;
  } else {
    runs = 6;
  }

  const effectiveLegal = isLegal ? prevLegalCount : Math.max(0, prevLegalCount - 1);
  const over = Math.floor(effectiveLegal / 6);
  const ballInOver = isLegal ? (prevLegalCount % 6) + 1 : prevLegalCount % 6;

  const batter = BATTERS[nextSeq % BATTERS.length];
  const bowler = BOWLERS[Math.floor(nextSeq / 6) % BOWLERS.length];

  const commentary = isWicket
    ? `WICKET! ${bowler} removes ${batter}.`
    : runs === 6
      ? `SIX! ${batter} launches ${bowler} into the stands.`
      : runs === 4
        ? `FOUR! Crisp boundary by ${batter}.`
        : `${bowler} to ${batter}, ${extraType !== "none" ? extraType : `${runs} run(s)`}.`;

  const ball = await Ball.create({
    matchId,
    seq: nextSeq,
    innings: match.currentInnings,
    over,
    ballInOver,
    isLegal,
    runs,
    extraType,
    isWicket,
    batter,
    bowler,
    commentary,
  });

  broadcastBall?.(matchId, { type: "ball", seq: ball.seq, ball });

  if (isLegal && ballInOver === 6) {
    const settleKey = `${matchId}:${match.currentInnings}:${over}`;
    if (!settledOvers.has(settleKey)) {
      settledOvers.add(settleKey);
      try {
        const summary = await settleOverPredictions(matchId, match.currentInnings, over);
        if (summary?.settled) {
          broadcastBall?.(matchId, { type: "settlement", summary });
        }
      } catch (err) {
        settledOvers.delete(settleKey);
        console.error(`Auto-settlement failed for ${settleKey}:`, err);
      }
    }
  }

  return ball;
}

export function startDemoLoop(intervalMs = 3000) {
  setInterval(async () => {
    try {
      await simulateNextBall("demo");
    } catch (err) {
      console.error("Demo simulator tick error:", err);
    }
  }, intervalMs);
}