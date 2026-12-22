export interface BallDoc {
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  runs: number;
  extraType: "none" | "wide" | "noball" | "bye" | "legbye";
  isWicket: boolean;
  batter: string;
  bowler: string;
  commentary?: string;
}

export function computeScorecard(balls: BallDoc[], innings = 1) {
  const innBalls = balls.filter((b) => b.innings === innings);
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  for (const b of innBalls) {
    runs += b.runs;
    if (b.extraType === "wide" || b.extraType === "noball") {
      runs += 1;
    }
    if (b.isWicket) wickets += 1;
    if (b.isLegal) legalBalls += 1;
  }

  const completedOvers = Math.floor(legalBalls / 6);
  const remBalls = legalBalls % 6;
  const oversDisplay = `${completedOvers}.${remBalls}`;
  const oversDecimal = legalBalls / 6;
  const runRate = oversDecimal > 0 ? Number((runs / oversDecimal).toFixed(2)) : 0;

  return {
    innings,
    runs,
    wickets,
    legalBalls,
    overs: oversDisplay,
    runRate,
    lastSeq: balls.length ? balls[balls.length - 1].seq : 0,
  };
}
