<p align="center">
  <img src="frontend/public/logo192.png" width="88" alt="Parley logo" />
</p>

<h1 align="center">Parley</h1>

<p align="center">
  <strong>Talk face to face, from anywhere.</strong><br />
  Browser video meetings with screen sharing, chat, host controls, local recording and scheduling.
</p>

<p align="center">
  React 18 · Node.js / Express · Socket.IO · WebRTC · MongoDB
</p>

![Parley landing page](docs/screenshots/01-landing-hero-light.png)

| Dashboard (light) | Dashboard (dark) |
| --- | --- |
| ![Dashboard, light theme](docs/screenshots/04-home-light.png) | ![Dashboard, dark theme](docs/screenshots/04-home-dark.png) |
| **Meeting with chat** | **Lobby with camera check** |
| ![A live call with the chat panel open](docs/screenshots/09-call-chat-dark.png) | ![The pre-join lobby](docs/screenshots/06-lobby-light.png) |

The full project report, with every screen in both themes, is in [docs/Parley-Project-Report.pdf](docs/Parley-Project-Report.pdf).

---

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [System design](#system-design)
- [Design system](#design-system)
- [Project structure](#project-structure)
- [API reference](#api-reference)
- [Testing](#testing)
- [Deployment](#deployment)
- [Limitations](#limitations)

## Features

**In the meeting**
- Lobby with a camera and microphone preview and device selection (microphone, camera, speaker)
- Grid and speaker layouts, pinning, and active-speaker highlight
- Screen sharing, one presenter at a time
- Chat with unread badge and clickable links, raise hand, emoji reactions
- Automatic reconnect if the server or network drops
- Keyboard shortcuts: `M` mic, `V` camera, `H` hand, `C` chat, `P` people

**Hosting**
- Waiting room, meeting lock, mute on entry
- Mute one person or everyone, turn off a camera, lower a hand, remove a participant
- Co-hosts, and automatic host hand-over if the host leaves
- Turn chat or screen sharing off, end the meeting for everyone
- Recording saved to the host's own device, with a visible `REC` indicator for everyone

**Accounts**
- Instant and scheduled meetings: edit, cancel, add to calendar (`.ics`)
- History with search, filters, participants and chat transcript
- Guests join from an invite link without an account

**Experience**
- Light and dark themes that follow the operating system, with a one-click toggle
- Responsive from 320 px phones to wide desktops, with a mobile menu and bottom-sheet dialogs
- Motion throughout: scroll reveals, staggered lists, count-up stats, animated brand gradients. All of it is switched off when the OS asks for reduced motion
- Accessible: keyboard focus rings, focus-trapped dialogs, ARIA roles and live regions

## Quick start

**You need:** Node.js 18 or newer, and a MongoDB database (local or [Atlas](https://www.mongodb.com/atlas)).

```bash
# 1. Install everything (root, backend and frontend)
npm run install:all

# 2. Create the environment files, then fill in backend/.env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

# 3. Start the backend and frontend together
npm run dev
```

| App | URL |
| --- | --- |
| Frontend | http://localhost:3000 |
| Backend API | http://localhost:8000 (health check at `/health`) |

### All commands (run from the project root)

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts backend (nodemon) and frontend (React dev server) together |
| `npm run dev:lan` | Same, but over HTTPS on your network so phones and other computers can join |
| `npm run dev:backend` | Backend only |
| `npm run dev:frontend` | Frontend only |
| `npm run build` | Production build of the frontend into `frontend/build` |
| `npm test` | Backend and frontend test suites |
| `npm run install:all` | Installs dependencies in all three packages (and enables the secret-blocking pre-commit hook) |
| `npm run check:security` | Scans everything Git would commit for secrets |

> **Camera access:** browsers only allow camera and microphone access on `localhost` or over **HTTPS**. To test from a phone or another computer, use `npm run dev:lan` (below).

### Testing with other devices (phone, second laptop)

```bash
npm run dev:lan
```

This serves the app over **HTTPS on your network address**, for example `https://192.168.1.14:3000`. The terminal prints it as "On Your Network". API and Socket.IO traffic goes through the dev server ([`src/setupProxy.js`](frontend/src/setupProxy.js)), so other devices only need that one address.

1. Connect both devices to the **same Wi-Fi**.
2. Open the "On Your Network" address on each device. The certificate is self-signed for development, so tap **Advanced → Proceed** once.
3. On Windows, allow Node.js through the firewall on **private networks** when asked.
4. In the lobby, use **Test speaker** and the microphone meter to confirm each device's sound before joining.

Two browsers on **one** computer share the same microphone and speakers. They pick up and cancel each other's sound, so use headphones or, better, two devices to test audio.

**Different networks (4G or another house)** need a public HTTPS address, either a tunnel (for example `cloudflared tunnel --url https://localhost:3000 --no-tls-verify`) or a deployment. They also need a TURN server (`TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` in `backend/.env`), because many mobile networks block direct peer-to-peer connections.

### Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `querySrv ENOTFOUND _mongodb._tcp...` | The Atlas cluster host in `MONGODB_URI` doesn't exist (deleted, paused or mistyped). Copy a fresh connection string from Atlas → Connect → Drivers, or use a local database: `mongodb://127.0.0.1:27017/parley` |
| `Missing required environment variables` | `backend/.env` is missing or incomplete. Copy it from `.env.example` |
| `Something is already running on port 3000` | Another dev server is still running. Close it, or accept the prompt to use another port |
| `Port 8000 is already in use` | Stop the other backend, or set `PORT` in `backend/.env` (and update `REACT_APP_API_URL`) |

## Configuration

### `backend/.env` (secret, never commit)

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | yes | Database connection string |
| `JWT_SECRET` | yes | Signs access tokens (32+ characters in production) |
| `JWT_REFRESH_SECRET` | yes | Signs refresh tokens (32+ characters in production) |
| `PORT` | | Default `8000` |
| `NODE_ENV` | | `development` or `production` |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | | Defaults `24h`, `7d` |
| `FRONTEND_URL`, `ALLOWED_ORIGINS` | in production | Origins allowed to call the API (comma separated) |
| `SOCKET_CORS_ORIGIN` | | Overrides socket origins. `*` is ignored in production |
| `STUN_SERVERS` | | Comma-separated STUN URLs |
| `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` | recommended in production | Relay for restrictive networks |
| `MAX_PARTICIPANTS` | | Default `12` |
| `AUTH_RATE_LIMIT` | | Sign-in/up attempts per IP per 15 minutes, default `30` |
| `TRUST_PROXY` | behind a proxy | Number of proxy hops, so rate limits see real client IPs |
| `SERVE_FRONTEND` | | `true`/`false`. Serve the built React app from this server. On by default in production |
| `FRONTEND_BUILD_DIR` | | Where the built app is, default `../frontend/build` |

### `frontend/.env` (public)

Everything prefixed `REACT_APP_` is compiled into the JavaScript that visitors download. **Never put secrets here.**

| Variable | Purpose |
| --- | --- |
| `REACT_APP_API_URL`, `REACT_APP_SOCKET_URL` | Backend address. Leave unset: development uses `http://localhost:8000`, and a hosted build uses its own address |
| `REACT_APP_NAME` | Product name shown in the UI (default `Parley`) |
| `REACT_APP_STUN_SERVER` | Fallback STUN server |

## System design

```mermaid
flowchart LR
    subgraph Browser A
        UA[React app] -->|getUserMedia| MA[(Camera / mic)]
    end
    subgraph Browser B
        UB[React app] -->|getUserMedia| MB[(Camera / mic)]
    end

    UA -- "REST /api/v1 (JWT)" --> API
    UB -- "REST /api/v1 (JWT)" --> API
    UA <-- "Socket.IO: rooms, chat, signalling" --> SIG
    UB <-- "Socket.IO: rooms, chat, signalling" --> SIG

    subgraph Node.js server
        API[Express routes<br/>auth · meetings · history]
        SIG[socketManager<br/>live room state in memory]
        STORE[meetingStore<br/>queued persistence]
        SIG --> STORE
    end

    API --> DB[(MongoDB<br/>users · meetings)]
    STORE --> DB

    UA <== "WebRTC media (peer to peer)" ==> UB
    UA -. "STUN / TURN" .- ICE((ICE servers))
    UB -. "STUN / TURN" .- ICE
```

**Three channels, three jobs**

1. **REST (Express, `/api/v1`)** handles everything that must persist: accounts, scheduling, history and meeting details. Access tokens are short-lived JWTs. Refresh tokens are stored only as SHA-256 hashes and are revoked on sign-out. The frontend's axios client refreshes tokens transparently and shares one in-flight refresh between concurrent requests.
2. **Socket.IO** carries the live meeting. Each room's state (participants, roles, waiting room, lock, hands, recording flag) lives in server memory inside `socketManager`. The server is the authority: identity and host permissions come from the verified token, never from what the browser claims. `meetingStore` persists participants, durations and chat through a per-meeting write queue with atomic updates, so concurrent events never overwrite each other and a database hiccup never interrupts the call.
3. **WebRTC** carries audio, video and screen share directly between browsers in a full mesh. The server only relays the signalling messages (offer, answer, ICE candidates). STUN discovers public addresses, and TURN (optional) relays media when a direct path is blocked. TURN credentials are only sent to participants who have been admitted.

**Frontend architecture**

| Layer | Files | Responsibility |
| --- | --- | --- |
| Routing and pages | `App.js`, `pages/` | Landing, auth, dashboard, history, the meeting route |
| Global state | `contexts/` | `AuthContext` (session), `ThemeContext` (light/dark), `ToastContext` (notifications) |
| Data | `api/` | axios client with token refresh, session storage, `useMeetings` polling hook |
| Meeting engine | `meeting/MediaController.js`, `RoomClient.js`, `Peer.js`, `Recorder.js` | Plain JavaScript classes, no React: devices and tracks, socket protocol, one `RTCPeerConnection` per peer, recording. Each exposes a subscribe/snapshot store |
| Meeting UI | `meeting/*.jsx` | Reads those stores with `useSyncExternalStore`: lobby, stage layout, control bar, chat and people panels |
| UI kit | `components/` | Buttons, fields, modal, menu, theme toggle, scroll reveal |

Keeping the WebRTC and socket logic in framework-free classes keeps React renders cheap during a call. It also makes the media code testable, and lets it survive re-renders and reconnects.

**Scaling notes:** live room state and rate limits are in memory, so run one backend instance. Scaling out would need a Socket.IO adapter (for example Redis) and sticky sessions. Mesh media suits about 12 people. Beyond that, an SFU (mediasoup, LiveKit) would replace peer-to-peer media.

## Design system

All visual decisions live in [`frontend/src/styles/base.css`](frontend/src/styles/base.css) as CSS custom properties.

| Token group | Examples |
| --- | --- |
| Surfaces and text | `--bg`, `--surface`, `--surface-2`, `--border`, `--text`, `--text-2`, `--text-3` |
| Brand | `--primary` (indigo `#5b47f0`), `--accent` (teal `#0fb5a6`), `--gradient`, `--gradient-text` |
| Status | `--success`, `--warning`, `--danger` and their `-soft` backgrounds |
| Shape and depth | `--radius-*`, `--shadow-sm`, `--shadow`, `--shadow-lg` |
| Motion | `--ease`, `--ease-spring`, utilities `.page-enter`, `.stagger`, `.reveal` |

- **Themes:** `:root` is the light theme and `:root[data-theme="dark"]` overrides the same tokens. `ThemeContext` follows the OS until the user picks a theme, then remembers it. A small inline script in `public/index.html` applies the theme before the first paint, so there is no flash.
- **Typography:** Plus Jakarta Sans, with fluid `clamp()` sizes for headings.
- **Motion:** entrance animations fill backwards only, so hover effects keep working afterwards. `prefers-reduced-motion` turns animations off globally.
- **Stylesheets:** `base.css` (tokens) → `components.css` (shared UI) → one file per area (`landing.css`, `auth.css`, `app.css`, `meeting.css`).

## Project structure

```
.
├── package.json              root scripts: dev, build, test, install:all
├── backend/
│   ├── src/
│   │   ├── app.js            startup: config → MongoDB → HTTP server, graceful shutdown
│   │   ├── server.js         Express app, security headers, CORS, routes, Socket.IO
│   │   ├── config.js         environment parsing and validation
│   │   ├── controllers/      user, meeting, socketManager (live rooms), meetingStore
│   │   ├── middleware/       JWT authentication, rate limiting
│   │   ├── models/           Mongoose schemas: User, Meeting
│   │   ├── routes/           /api/v1/users, /api/v1/meetings
│   │   └── utils/            JWT helpers, input validation
│   └── test/                 API and live-room integration tests
├── frontend/
│   ├── public/               index.html, manifest, icons
│   └── src/
│       ├── api/              axios client, session storage, useMeetings
│       ├── components/       UI kit, AppShell, dialogs, Reveal, ThemeToggle
│       ├── contexts/         Auth, Theme, Toast providers
│       ├── hooks/            useCountUp, useCopyLink
│       ├── meeting/          media engine and in-call UI
│       ├── pages/            landing, authentication, home, history, VideoMeet, notFound
│       ├── styles/           design tokens and stylesheets
│       └── utils/            meeting codes, formatting, calendar files, withAuth
├── docs/                     project report (PDF) and screenshots
├── scripts/check-security.ps1  pre-push secret scan
└── SECURITY.md
```

## API reference

All routes are under `/api/v1`. 🔒 requires `Authorization: Bearer <access token>`.

| Method and path | Description |
| --- | --- |
| `POST /users/register`, `POST /users/login` | Create an account or sign in |
| `POST /users/refresh-token`, `POST /users/logout` | Renew or revoke a session |
| `GET /users/profile` 🔒 | Current user |
| `GET /users/get_all_activity` 🔒 | Meeting history |
| `POST /users/add_to_activity` 🔒 | Add a code to history |
| `POST /meetings/create`, `POST /meetings/schedule` 🔒 | New instant or scheduled meeting |
| `GET /meetings/:code/preview` | Public lobby details |
| `GET` / `PUT` / `DELETE /meetings/:code` 🔒 | Details, update, delete |
| `POST /meetings/:code/end` 🔒 | End a meeting (owner) |
| `GET /health` | Health check |

### Socket events

Signed-in users connect with `auth: { token }`. Guests connect without it.

- **Client → server:** `room:join`, `room:leave`, `signal`, `media:state`, `hand`, `reaction`, `chat:send`, `recording`, `host:admit`, `host:admit-all`, `host:deny`, `host:mute`, `host:mute-all`, `host:stop-video`, `host:lower-hand`, `host:remove`, `host:role`, `host:settings`, `host:end`
- **Server → client:** `participant:joined`, `participant:updated`, `participant:left`, `signal`, `chat:message`, `reaction`, `room:state`, `room:admitted`, `room:denied`, `room:removed`, `room:ended`, `room:replaced`, `waiting:list`, `host:command`

## Testing

```bash
npm test                                        # everything
cd backend && npm test                          # API and live-room tests (node:test)
cd frontend && npm test -- --watchAll=false     # utility and layout tests (Jest)
```

Backend tests use a local MongoDB database named `parley_api_test` and drop it afterwards. They refuse to run against a database whose name doesn't end in `_test`. Point them elsewhere with `TEST_MONGODB_URI`.

Before pushing, run `npm run check:security`. A pre-commit hook (enabled by `npm install` in the root) also blocks commits that contain `.env` files or real secrets. See [SECURITY.md](SECURITY.md).

## Deployment

Parley is hosted as **one web service**. In production the Node server serves the built React app, the REST API and Socket.IO from the same HTTPS address, so there is no CORS setup, and camera and microphone work on every device.

### Render (free tier, one click)

1. Create a free database on [MongoDB Atlas](https://www.mongodb.com/atlas). Add a database user with a long random password, allow network access from `0.0.0.0/0`, and copy the connection string.
2. Push this repository to your own GitHub account.
3. On [Render](https://render.com), choose **New → Blueprint** and select the repository. [`render.yaml`](render.yaml) sets everything up.
4. When asked, paste `MONGODB_URI`. The JWT secrets are generated for you. Add TURN details if you have them (see below).
5. Open the `https://…onrender.com` address on any device and start a meeting.

### Any other Node host (Railway, Fly.io, a VPS)

```bash
# build
npm ci --prefix backend --omit=dev && npm ci --prefix frontend --include=dev && npm run build --prefix frontend
# start
npm start --prefix backend
```

Set `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET` and `JWT_REFRESH_SECRET` (each 32+ random characters), and `TRUST_PROXY=1` behind the host's proxy. The host must provide HTTPS and support WebSockets.

### Joining from different networks: add TURN

On the same Wi-Fi, devices connect directly. Across different networks (mobile data, offices, other homes) many connections need a **TURN relay**. Without one, people can join and chat but may not see or hear each other. Create a free TURN account, for example [Metered Open Relay](https://www.metered.ca/tools/openrelay/), and set `TURN_URLS`, `TURN_USERNAME` and `TURN_CREDENTIAL` on the host. They are only sent to participants who have been admitted to a meeting.

### Notes

- Run **one** server instance: live meetings are held in memory (see [scaling notes](#system-design)).
- Free Render services sleep when idle. The first visit after a pause takes about 30 seconds.
- To host the frontend separately (Vercel, Netlify), build it with `REACT_APP_API_URL` set to the backend's address, set `ALLOWED_ORIGINS` on the backend, and set `SERVE_FRONTEND=false`.

### Testing with two browsers on one computer

Run `npm run dev` and open `http://localhost:3000` in two **different** browsers (for example Chrome and Edge), then join the same meeting code. Audio and video flow both ways. This is checked automatically with Chrome and Edge.

- **Use headphones.** Both browsers share one microphone and one set of speakers. Without headphones, each browser's microphone picks up the other's speaker, which causes echo or feedback.
- **Camera:** some webcams can only be used by one app at a time. If the second browser says the camera is in use, it still joins with audio. Turn the camera on in the other browser to switch.
- **Quiet sound on Windows:** Windows lowers other apps' volume during calls by default. Open *Control Panel → Sound → Communications* and choose **Do nothing**.

## Limitations

- Media is peer to peer (mesh), so each participant uploads to every other participant. It suits small meetings. Large ones need a media server (SFU).
- Recording happens in the host's browser and is lost if that tab closes before recording stops.
- A removed guest is blocked for that browser tab. Lock the meeting to stop them rejoining another way.
- Sign-in tokens are kept in `localStorage`.

## License

ISC
