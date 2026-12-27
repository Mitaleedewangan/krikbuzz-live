# Krikbuzz Live

Real-time cricket match platform with JWT authentication, live WebSocket ball/commentary sync, over-runs predictions, leaderboards, fan chat, and grounded match Q&A.

## Architecture
- **Frontend:** React, TypeScript, Tailwind CSS (deployed on Vercel)
- **Backend:** Node.js, Express, TypeScript, MongoDB/Mongoose, WebSockets (deployed on Render)

## Features
- **Auth:** `/api/auth/signup` and `/api/auth/login` with JWT + `AuthBar` password visibility toggle
- **Live Match Feed:** WebSocket sync (`useMatchSocket`) with score, overs, CRR, ball badges, and commentary
- **Auth-Gated Actions:** Smooth-scroll login/signup prompt on unauthenticated Fan Chat and Ask the Match requests
- **Predictions & Leaderboard:** Over-runs predictions with settlement toast and live leaderboard
- **Grounded AI (`/api/matches/:id/ask`):** Answers from stored match deliveries and refuses out-of-scope trivia with `grounded: false`

## Local Setup
1. **Backend:** install dependencies, configure MongoDB/JWT env vars, and start the Express + WS server.
2. **Frontend:** set the Render API & WebSocket URLs in env, then run `npm install` and `npm run dev`.
