import { Router } from "express";
import { Match } from "../models/Match";
import { Ball } from "../models/Ball";
import { computeScorecard } from "../services/scorecard";
import { requireAuth, requireRole } from "../middleware/auth";
import { simulateNextBall } from "../services/simulator";

const router = Router();

router.get("/matches", async (_req, res) => {
  const matches = await Match.find().sort({ createdAt: -1 }).lean();
  const enriched = await Promise.all(
    matches.map(async (m) => {
      const balls = await Ball.find({ matchId: m.matchId }).sort({ seq: 1 }).lean();
      return {
        ...m,
        scorecard: computeScorecard(balls as any, m.currentInnings),
      };
    })
  );
  res.json({ matches: enriched });
});

router.get("/matches/:id/balls", async (req, res) => {
  const since = Number(req.query.since ?? -1);
  const filter: Record<string, unknown> = { matchId: req.params.id };
  if (!Number.isNaN(since) && since >= 0) {
    filter.seq = { $gt: since };
  }
  const balls = await Ball.find(filter).sort({ seq: 1 }).lean();
  res.json({ balls });
});

router.post("/matches/:id/simulate", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const ball = await simulateNextBall(req.params.id);
    if (!ball) {
      return res.status(404).json({ error: "Match not found or completed" });
    }
    return res.status(201).json({ ball });
  } catch (err) {
    console.error("Simulate error:", err);
    return res.status(500).json({ error: "Failed to simulate next ball" });
  }
});

const MATCH_KEYWORDS = [
  "score",
  "runs",
  "wicket",
  "wickets",
  "over",
  "overs",
  "run rate",
  "crr",
  "scorer",
  "batter",
  "batsman",
  "bowler",
  "ball",
  "balls",
  "delivery",
  "deliveries",
  "boundary",
  "four",
  "six",
  "wide",
  "no-ball",
  "noball",
  "extra",
  "extras",
  "commentary",
  "latest",
  "current",
  "summary",
  "match",
  "demo",
];

const OUT_OF_SCOPE_PATTERNS = [
  /\bworld cup\b/i,
  /\bipl\b/i,
  /\bhistory\b/i,
  /\bpresident\b/i,
  /\bcapital\b/i,
  /\bmovie\b/i,
  /\bweather\b/i,
  /\b20\d\d\b/, // e.g., 2011, 2023 trivia
];

function isMatchGroundedQuestion(question: string): boolean {
  const q = question.toLowerCase();
  if (OUT_OF_SCOPE_PATTERNS.some((re) => re.test(q))) return false;
  return MATCH_KEYWORDS.some((kw) => q.includes(kw));
}

router.post("/matches/:id/ask", requireAuth, async (req, res) => {
  try {
    const { question } = req.body as { question?: string };
    if (!question || !question.trim()) {
      return res.status(400).json({ error: "question is required", grounded: false });
    }

    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found", grounded: false });
    }

    // Out-of-scope / trivia refusal
    if (!isMatchGroundedQuestion(question)) {
      return res.status(200).json({
        answer: "I can only answer questions from the stored demo match data.",
        grounded: false,
      });
    }

    const balls = await Ball.find({ matchId: req.params.id }).sort({ seq: 1 }).lean();
    if (!balls.length) {
      return res.status(200).json({
        answer: "No ball-by-ball data is available yet for this match.",
        grounded: true,
      });
    }

    const runsByBatter = new Map<string, number>();
    let totalRuns = 0;
    let wickets = 0;
    let legalBalls = 0;

    for (const b of balls as any[]) {
      const extraType = b.extraType ?? b.extra ?? "none";
      const isExtraWideOrNo = extraType === "wide" || extraType === "noball";
      const isLegal = b.isLegal !== undefined ? Boolean(b.isLegal) : !isExtraWideOrNo;
      const r = Number(b.runs ?? 0);

      totalRuns += r;
      if (b.isWicket) wickets += 1;
      if (isLegal) legalBalls += 1;
      if (b.batter) {
        runsByBatter.set(b.batter, (runsByBatter.get(b.batter) ?? 0) + r);
      }
    }

    const oversFloat = legalBalls / 6;
    const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
    const crr = oversFloat > 0 ? (totalRuns / oversFloat).toFixed(2) : "0.00";
    const topBatter = [...runsByBatter.entries()].sort((a, b) => b[1] - a[1])[0];
    const latestBall = balls[balls.length - 1] as any;
    const q = question.toLowerCase();

    let answer = `Current score for ${match.matchId}: ${totalRuns}/${wickets} in ${overs} overs (CRR: ${crr}, ${balls.length} deliveries).`;
    if (q.includes("top scorer") || q.includes("most runs")) {
      answer = topBatter
        ? `Top scorer so far is ${topBatter[0]} with ${topBatter[1]} runs (grounded in ${balls.length} balls).`
        : "Batter stats are not available in the current match records.";
    } else if (q.includes("latest") || q.includes("summary")) {
      answer = `Latest delivery #${latestBall.seq} (Over ${latestBall.over}): ${
        latestBall.commentary || `${latestBall.runs} runs`
      }. Current score: ${totalRuns}/${wickets} in ${overs} overs.`;
    }

    return res.status(200).json({ answer, grounded: true });
  } catch (err) {
    console.error("Ask error:", err);
    return res.status(500).json({ error: "Failed to answer match question", grounded: false });
  }
});

export default router;