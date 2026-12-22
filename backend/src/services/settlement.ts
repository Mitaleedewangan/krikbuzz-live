import { Ball } from "../models/Ball";
import { Prediction } from "../models/Prediction";

export function getRunsBucket(runs: number): "0-5" | "6-10" | "11+" {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export async function settleOverPredictions(
  matchId: string,
  innings: number,
  over: number
) {
  const balls = await Ball.find({ matchId, innings, over }).lean();
  if (!balls.length) {
    return { settled: false, reason: "No balls found for this over", totalRuns: 0, winningBucket: null, winners: 0 };
  }

  // Runs + extras count (wide/noball extra adjust if your Ball schema stores runs/extras separately)
  const totalRuns = balls.reduce((sum: number, b: any) => {
    const runs = Number(b.runs ?? 0);
    const extra = b.extra === "wide" || b.extra === "noball" ? 1 : 0;
    return sum + runs + extra;
  }, 0);

  const winningBucket = getRunsBucket(totalRuns);

  // Only award points once (pointsAwarded: 0)
  const result = await Prediction.updateMany(
    { matchId, innings, over, bucket: winningBucket, pointsAwarded: 0 },
    { $set: { pointsAwarded: 10 } }
  );

  return {
    settled: true,
    matchId,
    innings,
    over,
    totalRuns,
    winningBucket,
    winners: result.modifiedCount ?? 0,
  };
}
