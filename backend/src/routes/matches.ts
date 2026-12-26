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

router.post("/matches/:id/ask", requireAuth, async (req, res) => {
  try {
    const { question } = req.body as { question?: string };
    if (!question || !question.trim()) {
      return res.status(400).json({ error: "question is required" });
    }

    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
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

    for (const b of balls as any[]) {
      totalRuns += Number(b.runs ?? 0);
      if (b.isWicket) wickets += 1;
      if (b.batter) {
        runsByBatter.set(b.batter, (runsByBatter.get(b.batter) ?? 0) + Number(b.runs ?? 0));
      }
    }

    const topBatter = [...runsByBatter.entries()].sort((a, b) => b[1] - a[1])[0];
    const q = question.toLowerCase();

    let answer = `Current score for ${match.matchId}: ${totalRuns}/${wickets} in ${balls.length} deliveries.`;
    if (q.includes("top scorer") || q.includes("most runs")) {
      answer = topBatter
        ? `Top scorer so far is ${topBatter[0]} with ${topBatter[1]} runs (grounded in ${balls.length} balls).`
        : "Batter stats are not available in the current match records.";
    }

    return res.status(200).json({ answer, grounded: true });
  } catch (err) {
    console.error("Ask error:", err);
    return res.status(500).json({ error: "Failed to answer match question" });
  }
});

export default router;