import http from "http";
import express from "express";
import cors from "cors";
import { env } from "./config/env";
import { connectDb } from "./config/db";
import healthRouter from "./routes/health";
import authRouter from "./routes/auth";
import matchesRouter from "./routes/matches";
import { Match } from "./models/Match";
import { attachWebSocketHub } from "./ws/hub";
import { startDemoLoop } from "./services/simulator";
import engagementRouter from "./routes/engagement";

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api", healthRouter);
app.use("/api", authRouter);
app.use("/api", matchesRouter);
app.use("/api", engagementRouter);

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

  const server = http.createServer(app);
  attachWebSocketHub(server);

  server.listen(env.port, () => {
    console.log(`Server + WS running on http://localhost:${env.port}`);
    startDemoLoop(3000);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
