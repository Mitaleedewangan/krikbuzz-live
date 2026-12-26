import "dotenv/config";
import mongoose from "mongoose";
import { Match } from "../models/Match";
import { Ball } from "../models/Ball";
import { Prediction } from "../models/Prediction";
import { ChatMessage } from "../models/ChatMessage";

async function run() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    throw new Error("Missing MONGODB_URI / MONGO_URI in .env");
  }

  await mongoose.connect(uri);
  const matchId = "demo";

  await Promise.all([
    Ball.deleteMany({ matchId }),
    Prediction.deleteMany({ matchId }),
    ChatMessage.deleteMany({ matchId }),
  ]);

  await Match.findOneAndUpdate(
    { matchId },
    {
      $set: {
        matchId,
        title: "India vs Australia (Live Demo)",
        status: "LIVE",
        currentInnings: 1,
        currentOver: 0,
        lastSeq: 0,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
      },
    },
    { upsert: true, new: true }
  );

  console.log("Reset complete for match:", matchId);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error("Reset failed:", err);
  process.exit(1);
});