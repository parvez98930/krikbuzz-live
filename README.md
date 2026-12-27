# Krikbuzz Live — Full-stack demo project

A mobile-first live cricket match centre with an always-running demo simulator, REST API, Socket.IO live fan-out, replay by sequence number, JWT auth, roles, predictions, leaderboard, fan chat/rate limiting, and grounded match Q&A. Data persists in `server/data.json`.

## Stack
- Frontend: React + Vite + CSS + Socket.IO client
- Backend: Node.js + Express + Socket.IO
- Persistence: JSON file store (zero database installation required for the demo)
- Auth: bcrypt password hashing + JWT bearer tokens
- AI: optional Gemini API for ball commentary; deterministic local commentary fallback. Ask-the-match deliberately answers only from stored match data.

## Requirements
Node.js 18+ and npm.

## Run locally
Open two terminals.

Terminal 1:
```bash
cd server
npm install
cp .env.example .env
npm start
```

Terminal 2:
```bash
cd client
npm install
npm run dev
```
Open the Vite URL shown (usually http://localhost:5173). Backend is http://localhost:4000.

## Admin account
By default, signing up with `admin@krikbuzz.demo` creates an admin. Set `ADMIN_EMAIL` in `server/.env` before starting the server to change it. The admin-only simulate endpoint is `POST /api/matches/demo/simulate` with a bearer token. The simulator already creates a ball every 3 seconds automatically.

## Optional Gemini commentary
Set `GEMINI_API_KEY` in `server/.env` and restart the server. Without a key, a local template commentary is generated from the delivery facts. The live feed never waits for AI commentary. Q&A uses deterministic queries against stored match data to avoid fabricated statistics.

## API contract
- `GET /api/health`
- `POST /api/auth/signup` `{email,password,name}`
- `POST /api/auth/login` `{email,password}`
- `GET /api/matches`
- `GET /api/matches/demo/balls?since=<seq>`
- Socket.IO connection to `/` then emit `joinMatch` `{matchId:"demo",since:<seq>}`. Server emits `ball` messages with increasing integer `seq`.
- `POST /api/matches/demo/predictions` `{innings,over,bucket}` (Bearer token)
- `GET /api/matches/demo/leaderboard`
- `GET /api/matches/demo/chat`
- `POST /api/matches/demo/chat` `{text}` (Bearer token)
- `POST /api/matches/demo/ask` `{question}`
- `POST /api/matches/demo/simulate` (admin Bearer token)

## Important demo notes / honest limitations
- This is a submission-ready local MVP, not a production system sized for 100,000 concurrent users.
- Persistence uses a JSON file for simple setup. For production, replace it with PostgreSQL and transactions/unique constraints.
- The chat moderation currently uses a small local blocklist, not a full AI moderation model. Add a moderation provider before claiming full AI moderation.
- Socket.IO is used (WebSocket transport with fallback); the frontend replays from the last sequence number. For production, use a durable event log and Redis adapter/pub-sub across multiple instances.
- Demo match/team/player data is synthetic. Do not present it as a real live cricket fixture.
- Prediction lock is enforced against the simulator's current over. The simplified scoring runs after six legal balls in that over.

## Suggested walkthrough
1. Open two browser windows to show live ball updates on both.
2. Sign up as a fan, then make a prediction at the start of an over.
3. Send a chat message and show the rate-limit/moderation behavior.
4. Ask “Who is the top scorer?” and “What is the current score?”
5. Explain reconnect: client remembers the last `seq`, sends it in `joinMatch`, and server replays every stored ball with a greater sequence number before subsequent live events.
6. Explain scale: multiple app instances + Redis Socket.IO adapter, PostgreSQL event storage, load balancer, caching, and backpressure/connection monitoring.
