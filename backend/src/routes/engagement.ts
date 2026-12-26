import { Router } from "express";
import { Prediction } from "../models/Prediction";
import { ChatMessage } from "../models/ChatMessage";
import { User } from "../models/User";
import { Match } from "../models/Match";
import { requireAuth } from "../middleware/auth";
import { settleOverPredictions } from "../services/settlement";
import { broadcastToMatch } from "../ws/hub";

const router = Router();
const VALID_BUCKETS = new Set(["0-5", "6-10", "11+"]);

const CHAT_RATE_MAX = 5;
const CHAT_RATE_WINDOW_MS = 10_000;
const chatBuckets = new Map<string, number[]>();

const BANNED_WORDS = ["stupid", "idiot", "spam", "abuse", "hate"];
const BANNED_REGEX = new RegExp(`\\b(?:${BANNED_WORDS.join("|")})\\b`, "i");

function checkChatRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const recent = (chatBuckets.get(key) ?? []).filter((t) => now - t < CHAT_RATE_WINDOW_MS);

  if (recent.length >= CHAT_RATE_MAX) {
    chatBuckets.set(key, recent);
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((CHAT_RATE_WINDOW_MS - (now - oldest)) / 1000));
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  chatBuckets.set(key, recent);
  return { allowed: true, retryAfterSec: 0 };
}

async function buildLeaderboard(matchId?: string) {
  const matchFilter = matchId ? [{ $match: { matchId } }] : [];
  const rows = await Prediction.aggregate([
    ...matchFilter,
    { $group: { _id: "$userId", points: { $sum: "$pointsAwarded" }, picks: { $sum: 1 } } },
    { $sort: { points: -1, picks: -1 } },
    { $limit: 20 },
  ]);

  const userIds = rows.map((r) => r._id);
  const users = await User.find({ _id: { $in: userIds } }).select("name role").lean();
  const userMap = new Map(users.map((u: any) => [String(u._id), u]));

  return rows.map((r, idx) => ({
    rank: idx + 1,
    userId: String(r._id),
    name: userMap.get(String(r._id))?.name || "Fan",
    points: r.points,
    picks: r.picks,
  }));
}

// Submit or update an over-runs prediction (locked once over has started)
router.post("/matches/:id/predictions", requireAuth, async (req, res) => {
  try {
    const { innings = 1, over, bucket } = req.body as {
      innings?: number;
      over?: number;
      bucket?: string;
    };

    if (typeof over !== "number" || !Number.isInteger(over) || over < 0) {
      return res.status(400).json({ error: "over must be a non-negative integer" });
    }
    if (!bucket || !VALID_BUCKETS.has(bucket)) {
      return res.status(400).json({ error: 'bucket must be one of "0-5", "6-10", "11+"' });
    }

    const matchId = req.params.id;
    const match = await Match.findOne({ matchId }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const currentInnings = Number((match as any).currentInnings ?? 1);
    const currentOver = Number((match as any).currentOver ?? 0);
    const status = String((match as any).status ?? "LIVE").toUpperCase();

    if (
      status === "COMPLETED" ||
      innings < currentInnings ||
      (innings === currentInnings && over <= currentOver)
    ) {
      return res.status(409).json({
        error: `Predictions for innings ${innings}, over ${over} are locked`,
      });
    }

    const userId = (req as any).user.id;
    const prediction = await Prediction.findOneAndUpdate(
      { matchId, userId, innings, over },
      { $set: { bucket }, $setOnInsert: { pointsAwarded: 0 } },
      { upsert: true, new: true }
    );

    return res.status(201).json({ prediction });
  } catch (err) {
    console.error("Prediction error:", err);
    return res.status(500).json({ error: "Failed to save prediction" });
  }
});

// List current user's predictions for a match
router.get("/matches/:id/predictions/me", requireAuth, async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const predictions = await Prediction.find({
      matchId: req.params.id,
      userId,
    })
      .sort({ innings: -1, over: -1 })
      .lean();

    return res.json({ predictions });
  } catch (err) {
    console.error("List predictions error:", err);
    return res.status(500).json({ error: "Failed to fetch predictions" });
  }
});

// Settle predictions for a completed over
router.post("/matches/:id/predictions/settle", requireAuth, async (req, res) => {
  try {
    const { innings = 1, over } = req.body as { innings?: number; over?: number };
    if (typeof over !== "number" || over < 0) {
      return res.status(400).json({ error: "over must be a non-negative number" });
    }

    const summary = await settleOverPredictions(req.params.id, innings, over);
    return res.json(summary);
  } catch (err) {
    console.error("Settlement error:", err);
    return res.status(500).json({ error: "Failed to settle predictions" });
  }
});

// Leaderboard (global + contract alias per match)
router.get("/leaderboard", async (_req, res) => {
  try {
    const leaderboard = await buildLeaderboard();
    return res.json({ leaderboard });
  } catch (err) {
    console.error("Leaderboard error:", err);
    return res.status(500).json({ error: "Failed to load leaderboard" });
  }
});

router.get("/matches/:id/leaderboard", async (req, res) => {
  try {
    const leaderboard = await buildLeaderboard(req.params.id);
    return res.json({ leaderboard });
  } catch (err) {
    console.error("Match leaderboard error:", err);
    return res.status(500).json({ error: "Failed to load match leaderboard" });
  }
});

// Chat history
router.get("/matches/:id/chat", async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 100);
    const messages = await ChatMessage.find({ matchId: req.params.id })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return res.json({ messages: messages.reverse() });
  } catch (err) {
    console.error("Chat history error:", err);
    return res.status(500).json({ error: "Failed to load chat history" });
  }
});

// Post chat message
router.post("/matches/:id/chat", requireAuth, async (req, res) => {
  try {
    const { text } = req.body as { text?: string };
    if (!text || !text.trim()) {
      return res.status(400).json({ error: "text is required" });
    }

    const authUser = (req as any).user;
    const rateCheck = checkChatRateLimit(`${req.params.id}:${authUser.id}`);
    if (!rateCheck.allowed) {
      res.setHeader("Retry-After", String(rateCheck.retryAfterSec));
      return res.status(429).json({
        error: "Rate limit exceeded: max 5 messages per 10 seconds",
        retryAfterSec: rateCheck.retryAfterSec,
      });
    }

    const cleanText = text.trim().slice(0, 400);
    if (BANNED_REGEX.test(cleanText)) {
      return res.status(422).json({ error: "Message rejected by moderation policy" });
    }

    const message = await ChatMessage.create({
      matchId: req.params.id,
      userId: authUser.id,
      userName: authUser.name || "Fan",
      text: cleanText,
    });

    broadcastToMatch(req.params.id, {
      type: "chat",
      message,
    });

    return res.status(201).json({ message });
  } catch (err) {
    console.error("Chat post error:", err);
    return res.status(500).json({ error: "Failed to post chat message" });
  }
});

export default router;