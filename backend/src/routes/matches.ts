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
  const ball = await simulateNextBall(req.params.id);
  if (!ball) {
    return res.status(404).json({ error: "Match not found" });
  }
  res.status(201).json({ ball });
});

export default router;
