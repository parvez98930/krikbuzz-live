# Krikbuzz Live --- Architecture

## 1. Overview

Krikbuzz Live is a full-stack cricket match-centre demo. It provides a
React web interface, an Express REST API, real-time updates through
Socket.IO, account authentication, over-run predictions, a fan chat, a
leaderboard, and deterministic questions about the stored demo match.

**Important scope note:** The match and player information are synthetic
demo data. The application simulates deliveries automatically; it is not
connected to an official cricket data provider and should not be
described as a real live-score service.

## 2. Technology stack

  -----------------------------------------------------------------------
  Layer                   Technology              Responsibility
  ----------------------- ----------------------- -----------------------
  Web client              React 18, Vite, CSS     User interface and
                                                  client-side state

  Icons                   lucide-react            Interface icons

  HTTP client             Browser `fetch`         Calls the REST API

  Realtime client         socket.io-client        Receives ball,
                                                  commentary, chat, and
                                                  leaderboard events

  API server              Node.js, Express        REST endpoints and
                                                  application rules

  Realtime server         Socket.IO               Match room and event
                                                  broadcasts

  Authentication          bcryptjs, jsonwebtoken  Password hashing and
                                                  JWT bearer tokens

  Persistence             JSON file               Stores users, balls,
                          (`server/data.json`)    chats, predictions, and
                                                  sequence counter

  Optional AI             Google Gemini API       Generates commentary
                                                  when `GEMINI_API_KEY`
                                                  is configured
  -----------------------------------------------------------------------

## 3. High-level architecture

``` mermaid
flowchart LR
    U[Fan / Admin browser] --> FE[React + Vite client]
    FE -->|HTTP JSON + Bearer JWT| API[Express REST API]
    FE <-->|Socket.IO events| RT[Socket.IO server]
    API --> AUTH[JWT verification / role check]
    API --> LOGIC[Match, prediction, chat and Q&A logic]
    RT --> LOGIC
    LOGIC <--> DB[(server/data.json)]
    LOGIC -->|Optional commentary request| GEM[Gemini API]
```

The Express application and Socket.IO server share the same Node.js HTTP
server and in-memory data object. The JSON file is read when the server
starts and rewritten when application data changes.

## 4. Frontend structure and behavior

The frontend entry point is `client/src/main.jsx`.

-   React renders the single-page application and maintains UI state
    with React hooks.
-   `VITE_API_URL` selects the backend base URL. If it is not set, the
    client uses `http://localhost:4000`.
-   REST requests use `fetch` and send `Authorization: Bearer <token>`
    when a user is signed in.
-   The JWT and public user profile are stored in browser `localStorage`
    under `kb-token` and `kb-user`.
-   Socket.IO connects to the same API base URL and emits `joinMatch`
    for the `demo` match.
-   The interface has Live Centre, Predictions, Fan Zone, Ask AI, and
    Leaderboard views.

## 5. Backend modules and data flow

The backend entry point is `server/src/index.js`.

1.  Express parses JSON request bodies and exposes the REST API.
2.  Authentication middleware verifies JWT bearer tokens and attaches
    the decoded user to the request.
3.  Admin middleware checks the JWT role for the simulation endpoint.
4.  Match logic calculates the score from stored delivery records.
5.  The simulator creates a synthetic delivery every three seconds.
6.  The server saves changed data to `server/data.json`.
7.  Socket.IO broadcasts updates to clients joined to `match:demo`.

### Realtime events

  -----------------------------------------------------------------------
  Event                   Direction               Purpose
  ----------------------- ----------------------- -----------------------
  `joinMatch`             Client → server         Join the `demo` match
                                                  room and request
                                                  deliveries after a
                                                  sequence number

  `ball`                  Server → client         Broadcast a new
                                                  delivery and current
                                                  score

  `commentary`            Server → client         Send the generated
                                                  commentary for a
                                                  delivery

  `chat`                  Server → client         Broadcast a newly
                                                  accepted fan message

  `leaderboard`           Server → client         Broadcast updated
                                                  prediction totals

  `chatHistory`           Server → client         Send recent chat
                                                  history when joining a
                                                  match
  -----------------------------------------------------------------------

The REST ball-history endpoint accepts a `since` sequence number. The
Socket.IO join handler also replays stored deliveries with a greater
`seq` value. This supports basic catch-up after a client reconnects.

## 6. Data model

The JSON store is initialized with these top-level collections:

``` json
{
  "users": [],
  "balls": [],
  "chats": [],
  "predictions": [],
  "nextSeq": 1
}
```

The records below describe the fields created and used by the current
server implementation.

### User

  -----------------------------------------------------------------------
  Field                               Description
  ----------------------------------- -----------------------------------
  `id`                                String identifier created from the
                                      current timestamp

  `email`                             Lowercase email address

  `name`                              Display name

  `role`                              `admin` or `fan`

  `password`                          bcrypt password hash; the
                                      plain-text password is not stored
  -----------------------------------------------------------------------

### Ball / delivery

  -----------------------------------------------------------------------
  Field                               Description
  ----------------------------------- -----------------------------------
  `seq`                               Increasing delivery sequence number

  `matchId`                           Demo match identifier (`demo`)

  `innings`                           Innings number

  `over`, `ballInOver`                Over and delivery position

  `batter`, `bowler`                  Synthetic player names

  `runs`, `totalRuns`                 Runs recorded for the delivery

  `wicket`                            Whether the delivery resulted in a
                                      wicket

  `extraType`                         `none` or `wide` in the simulator

  `timestamp`                         ISO timestamp

  `commentary`                        Commentary text, initially null and
                                      filled after generation
  -----------------------------------------------------------------------

### Chat message

  Field         Description
  ------------- ------------------------------
  `id`          Generated numeric identifier
  `user`        Sender display name
  `text`        Message text
  `createdAt`   ISO timestamp

### Prediction

  Field                  Description
  ---------------------- ---------------------------------------------
  `userId`, `userName`   User identity and display name
  `innings`, `over`      Innings and over being predicted
  `bucket`               Selected run range: `0-5`, `6-10`, or `11+`
  `points`               Awarded score
  `scored`               Whether the over has been evaluated

The leaderboard aggregates prediction points by user name and returns
the top 20 entries.

## 7. REST API

All paths below are relative to the backend origin.

  --------------------------------------------------------------------------------------------
  Method            Endpoint                               Authentication    Purpose
  ----------------- -------------------------------------- ----------------- -----------------
  GET               `/api/health`                          No                Health check

  POST              `/api/auth/signup`                     No                Create account
                                                                             and return JWT

  POST              `/api/auth/login`                      No                Verify
                                                                             credentials and
                                                                             return JWT

  GET               `/api/matches`                         No                Return demo match
                                                                             and current score

  GET               `/api/matches/:id/balls?since=<seq>`   No                Read deliveries
                                                                             after a sequence
                                                                             number

  POST              `/api/matches/:id/predictions`         Bearer JWT        Submit one
                                                                             prediction for an
                                                                             eligible over

  GET               `/api/matches/:id/leaderboard`         No                Read leaderboard

  GET               `/api/matches/:id/chat`                No                Read recent chat
                                                                             messages

  POST              `/api/matches/:id/chat`                Bearer JWT        Submit a
                                                                             moderated,
                                                                             rate-limited chat
                                                                             message

  POST              `/api/matches/:id/ask`                 No                Ask a
                                                                             deterministic
                                                                             question about
                                                                             stored match data

  POST              `/api/matches/:id/simulate`            Admin JWT         Trigger a
                                                                             simulated
                                                                             delivery
  --------------------------------------------------------------------------------------------

Prediction buckets are `0-5`, `6-10`, and `11+`. The server allows one
prediction per user, innings, and over, and only accepts it at the
beginning of the current over. Exact bucket matches earn 10 points; an
adjacent bucket earns 3; otherwise 0.

Chat messages must contain 1--300 characters. The server applies a small
local blocked-word list and limits each authenticated user to five
messages per ten seconds.

## 8. Authentication and security behavior

-   Signup requires a name, email, and password of at least six
    characters.
-   Passwords are hashed with bcryptjs (cost factor 10).
-   Successful signup and login return a JWT that expires after seven
    days.
-   Protected REST routes expect `Authorization: Bearer <token>`.
-   The simulation route additionally requires the JWT role to be
    `admin`.
-   The frontend stores the token in `localStorage`.

**Deployment/security work required before production use:**

1.  Set a long, random `JWT_SECRET` in the hosting provider's
    environment settings. The current source contains a demo fallback
    secret and must not rely on it in a public deployment.
2.  Review and change the current admin-role assignment. In the
    inspected source, signup grants the `admin` role to `ADMIN_EMAIL`,
    falling back to the public demo address `admin@krikbuzz.demo` when
    the variable is absent. Remove that fallback and explicitly
    configure a private admin email, or implement a separate controlled
    admin-provisioning process. Do not advertise the demo email as a
    safe admin credential.
3.  Restrict Express CORS and Socket.IO origins to the deployed frontend
    domain instead of allowing broad origins.
4.  Add stronger validation, login rate limiting, secure token
    lifecycle/logout handling, and robust error handling.
5.  Do not commit `.env` files, real API keys, or private user data.
    Keep `.env.example` limited to placeholder values.
6.  Because the JSON file contains user records and password hashes,
    protect it from public access and backups. Prefer a managed database
    for deployed use.

## 9. Configuration

The inspected `server/.env.example` defines:

  Variable           Purpose
  ------------------ -------------------------------------------------
  `PORT`             Backend listening port; defaults to `4000`
  `JWT_SECRET`       Secret used to sign and verify JWTs
  `GEMINI_API_KEY`   Optional key for Gemini-generated commentary
  `ADMIN_EMAIL`      Email address assigned the admin role at signup

The frontend optionally uses `VITE_API_URL` to point to the deployed
backend. Vite exposes `VITE_` variables to browser code, so never put
secrets in frontend environment variables.

## 10. Trade-offs and current limitations

  -----------------------------------------------------------------------
  Current choice          Benefit                 Limitation / next step
  ----------------------- ----------------------- -----------------------
  JSON file persistence   Very easy local setup;  Whole-file writes, no
                          no database service     transactions, weak
                          required                concurrent-write
                                                  guarantees, and
                                                  unsuitable for
                                                  multi-instance
                                                  production. Move to
                                                  PostgreSQL.

  One Node.js process     Simple deployment and   State and Socket.IO
                          shared in-memory state  room broadcasts are
                                                  process-local. Use a
                                                  Socket.IO Redis adapter
                                                  and shared persistent
                                                  storage when scaling
                                                  horizontally.

  Synthetic match         Demonstrates score      Not real cricket data.
  simulator               updates and realtime UI Integrate a licensed,
                          without an external     reliable cricket data
                          feed                    provider for real
                                                  fixtures.

  Local chat blocklist    Demonstrates basic      Small blocklist is easy
                          moderation and rate     to bypass and is not
                          limiting                comprehensive
                                                  moderation.

  Optional Gemini         Commentary still works  AI output can fail or
  commentary with local   without an API key      vary. Validate output
  fallback                                        and keep it grounded in
                                                  delivery facts.

  Deterministic           Avoids inventing match  Only recognizes a small
  Ask-the-match answers   statistics              set of question
                                                  patterns; it is not a
                                                  general-purpose AI
                                                  assistant.

  JWT stored in           Simple browser          Exposed to script
  localStorage            implementation          injection if the site
                                                  has an XSS
                                                  vulnerability. Consider
                                                  an HttpOnly, Secure,
                                                  SameSite cookie design.
  -----------------------------------------------------------------------

## 11. Local development

Requirements: Node.js 18+ and npm.

Backend:

``` bash
cd server
npm install
cp .env.example .env
npm start
```

Frontend, in a second terminal:

``` bash
cd client
npm install
npm run dev
```

Open the Vite development URL shown in the terminal. By default, the
backend listens on port `4000` and the frontend uses
`http://localhost:4000` as its API URL.

## 12. Deployment notes

-   Deploy the backend as a persistent Node.js web service because it
    runs an HTTP server, maintains Socket.IO connections, and starts a
    recurring simulator interval.
-   Configure backend environment variables (`PORT` as required by the
    host, `JWT_SECRET`, and any optional `GEMINI_API_KEY` /
    `ADMIN_EMAIL`).
-   Configure the frontend build with `VITE_API_URL` set to the deployed
    backend origin, then build the `client` directory using
    `npm run build`.
-   Configure backend CORS and Socket.IO origins to allow the deployed
    frontend domain.
-   The current JSON file store may be ephemeral on many hosting
    platforms. Use a persistent disk where supported for a demo, or
    migrate to a managed database before relying on deployed data.
-   Verify `/api/health`, signup/login, a live Socket.IO update, chat,
    and prediction flows from an incognito browser after deployment.