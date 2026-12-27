# Architecture — Krikbuzz Live

## Overview
- **Client (Vercel):** React, TypeScript, Tailwind CSS (`AuthBar`, `useMatchSocket`, live scoreboard, predictions, chat, grounded Q&A).
- **Server (Render):** Node.js, Express, WebSockets, JWT auth middleware, match simulator, scorecard service.
- **Database:** MongoDB / Mongoose (`Match`, `Ball`, `User`, chat/prediction collections).

## Data Flow
1. Admin/simulator posts deliveries -> `Ball` saved -> WebSocket broadcasts ball, commentary, and settlement events.
2. Authenticated users post predictions/chat/questions with Bearer JWT.
3. `POST /api/matches/:id/ask` runs scope validation before querying stored `Ball` records and returns `{ answer, grounded }`.

## Trade-offs & Next Steps
- Keyword/regex grounding guard prevents trivia hallucinations fast, but can over-refuse valid phrasing; next step is semantic retrieval + stricter schema validation.