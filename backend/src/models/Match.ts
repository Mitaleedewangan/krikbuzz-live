import mongoose from "mongoose";

const matchSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    status: { type: String, enum: ["live", "completed"], default: "live" },
    currentInnings: { type: Number, default: 1 },
    totalOvers: { type: Number, default: 20 },
  },
  { timestamps: true }
);

export const Match = mongoose.model("Match", matchSchema);