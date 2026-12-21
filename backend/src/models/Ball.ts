import mongoose from "mongoose";

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    seq: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    isLegal: { type: Boolean, default: true },
    runs: { type: Number, default: 0 },
    extraType: { type: String, enum: ["none", "wide", "noball", "bye", "legbye"], default: "none" },
    isWicket: { type: Boolean, default: false },
    batter: { type: String, required: true },
    bowler: { type: String, required: true },
    commentary: { type: String, default: "" },
  },
  { timestamps: true }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

export const Ball = mongoose.model("Ball", ballSchema);