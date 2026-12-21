import express from "express";
import cors from "cors";
import { env } from "./config/env";
import { connectDb } from "./config/db";
import healthRouter from "./routes/health";
import authRouter from "./routes/auth";
import { Match } from "./models/Match";

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api", healthRouter);
app.use("/api", authRouter);

async function ensureDemoMatch() {
  await Match.updateOne(
    { matchId: "demo" },
    {
      $setOnInsert: {
        matchId: "demo",
        title: "Demo Live Match: India XI vs Australia XI",
        status: "live",
        currentInnings: 1,
        totalOvers: 20,
      },
    },
    { upsert: true }
  );
}

async function start() {
  await connectDb();
  await ensureDemoMatch();
  app.listen(env.port, () => {
    console.log(`Server running on http://localhost:${env.port}`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});