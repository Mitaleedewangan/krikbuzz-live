import { Router } from "express";
import { Prediction } from "../models/Prediction";
import { ChatMessage } from "../models/ChatMessage";
import { User } from "../models/User";
import { requireAuth } from "../middleware/auth";
import { settleOverPredictions } from "../services/settlement";
import { broadcastToMatch } from "../ws/hub";


const router = Router();
const VALID_BUCKETS = new Set(["0-5", "6-10", "11+"]);

// Submit or update an over-runs prediction
router.post("/matches/:id/predictions", requireAuth, async (req, res) => {
  const { innings = 1, over, bucket } = req.body as {
    innings?: number;
    over?: number;
    bucket?: string;
  };

  if (typeof over !== "number" || over < 0) {
    return res.status(400).json({ error: "over must be a non-negative number" });
  }
  if (!bucket || !VALID_BUCKETS.has(bucket)) {
    return res.status(400).json({ error: 'bucket must be one of "0-5", "6-10", "11+"' });
  }

  const userId = (req as any).user.id;
  const matchId = req.params.id;

  const prediction = await Prediction.findOneAndUpdate(
    { matchId, userId, innings, over },
    { $set: { bucket }, $setOnInsert: { pointsAwarded: 0 } },
    { upsert: true, new: true }
  );

  res.status(201).json({ prediction });
});

// List current user's predictions for a match
router.get("/matches/:id/predictions/me", requireAuth, async (req, res) => {
  const userId = (req as any).user.id;
  const predictions = await Prediction.find({
    matchId: req.params.id,
    userId,
  })
    .sort({ innings: -1, over: -1 })
    .lean();

  res.json({ predictions });
});

// Settle predictions for a completed over
router.post("/matches/:id/predictions/settle", requireAuth, async (req, res) => {
  const { innings = 1, over } = req.body as { innings?: number; over?: number };
  if (typeof over !== "number" || over < 0) {
    return res.status(400).json({ error: "over must be a non-negative number" });
  }

  const summary = await settleOverPredictions(req.params.id, innings, over);
  res.json(summary);
});

// Leaderboard
router.get("/leaderboard", async (_req, res) => {
  const rows = await Prediction.aggregate([
    { $group: { _id: "$userId", points: { $sum: "$pointsAwarded" }, picks: { $sum: 1 } } },
    { $sort: { points: -1, picks: -1 } },
    { $limit: 20 },
  ]);

  const userIds = rows.map((r) => r._id);
  const users = await User.find({ _id: { $in: userIds } }).select("name role").lean();
  const userMap = new Map(users.map((u: any) => [String(u._id), u]));

  const leaderboard = rows.map((r, idx) => ({
    rank: idx + 1,
    userId: String(r._id),
    name: userMap.get(String(r._id))?.name || "Fan",
    points: r.points,
    picks: r.picks,
  }));

  res.json({ leaderboard });
});

// Chat history
router.get("/matches/:id/chat", async (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 50) || 50, 100);
  const messages = await ChatMessage.find({ matchId: req.params.id })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  res.json({ messages: messages.reverse() });
});

// Post chat message
router.post("/matches/:id/chat", requireAuth, async (req, res) => {
  const { text } = req.body as { text?: string };
  if (!text || !text.trim()) {
    return res.status(400).json({ error: "text is required" });
  }

 const authUser = (req as any).user;
  const message = await ChatMessage.create({
    matchId: req.params.id,
    userId: authUser.id,
    userName: authUser.name || "Fan",
    text: text.trim().slice(0, 400),
  });

  broadcastToMatch(req.params.id, {
    type: "chat",
    message,
  });

  res.status(201).json({ message });
});



export default router;
