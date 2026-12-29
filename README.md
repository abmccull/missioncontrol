# Mission Control

Real-time dashboard for monitoring an AI agent squad. The React UI shows agent status, a kanban-style mission queue, a live activity feed, and squad metrics. The Express API reads those signals from a local `clawd` filesystem and pushes updates over WebSocket.

This repository is currently an alpha dashboard. Local development uses the sample data in `fixtures/clawd` unless you point `CLAWD_PATH` at a real installation.

## Requirements

- Node.js 20 or newer
- [pnpm](https://pnpm.io/) 10 (the lockfile is `pnpm-lock.yaml`)

## Setup

```bash
git clone https://github.com/abmccull/missioncontrol.git
cd missioncontrol
pnpm install
cp .env.example .env
```

`.env` is optional. The API process loads `.env` from the repo root on startup and leaves already-exported variables unchanged. The defaults below are enough to run the app locally:

| Variable | Default | Purpose |
|----------|---------|---------|
| `CLAWD_PATH` | `fixtures/clawd` when that directory exists | Root of agents, memory, and mission files |
| `PORT` | `3001` | API + WebSocket port |
| `HOST` | `0.0.0.0` | Bind address |
| `CORS_ORIGINS` | localhost Vite origins | Browser origins allowed to call the API |
| `MISSIONCONTROL_API_TOKEN` | unset | When set, `/api/*` except `/api/health` and `/ws` require this token |
| `VITE_API_URL` | same origin | Override the frontend API base URL |
| `VITE_WS_URL` | same-origin `/ws` | Override the frontend WebSocket URL |
| `VITE_API_TOKEN` | unset | Token the UI sends when the API requires one |

To use a real clawd tree instead of fixtures:

```bash
CLAWD_PATH=/path/to/clawd pnpm start
```

## Run locally

Start the API and the Vite dev server together:

```bash
pnpm start
```

Then open [http://localhost:3000](http://localhost:3000).

You can also run the two processes separately:

```bash
pnpm run server   # API + WebSocket on port 3001
pnpm run dev      # UI on port 3000, proxies /api and /ws to 3001
```

Production-style local run (API serves the built UI):

```bash
pnpm run build
pnpm run server
# open http://localhost:3001
```

## Scripts

| Command | What it does |
|---------|----------------|
| `pnpm start` | API and Vite together |
| `pnpm run dev` | Vite UI only |
| `pnpm run server` | Express API and WebSocket |
| `pnpm run build` | Production frontend build into `dist/` |
| `pnpm run preview` | Preview the production frontend |
| `pnpm run lint` | ESLint |
| `pnpm run typecheck` | TypeScript `checkJs` over server and shared libs |
| `pnpm test` | Vitest unit and API tests |

## Architecture

```
├── src/                      React frontend
│   ├── components/           Dashboard panels, modals, markdown renderer
│   ├── hooks/useWebSocket.js Reconnecting WebSocket client
│   ├── lib/                  API URL helpers and safe markdown parsing
│   └── App.jsx
├── server/
│   ├── index.js              HTTP server, WebSocket, file watchers
│   ├── app.js                Express routes
│   └── lib/                  Parsers, path safety, auth, config
├── fixtures/clawd/           Sample agents, missions, and backlog
├── tests/                    Unit and API tests
├── docs/AUDIT-2026-12.md     December 2026 health audit
├── .github/workflows/
│   ├── ci.yml                Lint, typecheck, test, build
│   └── deploy.yml            Existing Vercel deploy workflow
└── vercel.json
```

The API never talks to a database. It reads markdown and JSON from `CLAWD_PATH`:

- `memory/{agent}/WORKING.md` — agent activity and current task
- `dashboard/state.json` — optional status cache
- `agents/{agent}/SOUL.md` — agent identity excerpt
- `mission-control/active/*.md` — open missions
- `mission-control/completed/*.md` — completed missions
- `backlog/priorities.md` — ranked backlog

## API

| Endpoint | Description |
|----------|-------------|
| `GET /api/health` | Liveness check |
| `GET /api/agents` | Agent roster with status |
| `GET /api/agents/:name` | Agent profile |
| `GET /api/agents/:name/tasks` | Missions assigned to an agent |
| `GET /api/agents/:name/crons` | Cron jobs mentioning an agent |
| `GET /api/missions` | Missions grouped by status |
| `POST /api/missions` | Create a mission markdown file |
| `POST /api/missions/:id/complete` | Move a mission to `completed/` |
| `GET /api/feed` | Recent activity from `WORKING.md` |
| `GET /api/metrics` | Squad metrics |
| `GET /api/system` | Host memory, disk, and load |
| `GET /api/backlog` | Parsed `backlog/priorities.md` |
| `GET /api/crons` | Cron jobs from `~/.clawdbot/cron/jobs.json` |
| `GET /api/alerts` | Alerts and escalations |
| `GET /api/logs` | Log file listing or tail |
| `GET /api/git` | Git status for `CLAWD_PATH` |
| `GET /api/prs` | Open PRs for the configured GitHub repos (`gh` CLI) |
| `GET /api/builds` | Build notes under `mission-control/builds/` |
| `WS /ws` | Live agent, mission, feed, and stats events |

If `MISSIONCONTROL_API_TOKEN` is set, send `Authorization: Bearer <token>` on API calls. Browser WebSocket clients can pass `?token=<token>`.

## Data layout for a real clawd install

```
$CLAWD_PATH/
  agents/{agent}/SOUL.md
  memory/{agent}/WORKING.md
  dashboard/state.json
  mission-control/active/*.md
  mission-control/completed/*.md
  mission-control/alerts/*.md
  mission-control/escalations/*.md
  mission-control/builds/*.md
  backlog/priorities.md
  logs/
```

## CI

GitHub Actions workflow `.github/workflows/ci.yml` runs on pushes and pull requests to `main`:

1. `pnpm install --frozen-lockfile`
2. `pnpm run lint`
3. `pnpm run typecheck`
4. `pnpm test`
5. `pnpm run build`

`.github/workflows/deploy.yml` still handles Vercel preview and production deploys. Those jobs need `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID` repository secrets. This health-pass change does not deploy anything.

## Security notes for operators

- Set `MISSIONCONTROL_API_TOKEN` before exposing the API beyond localhost.
- Restrict `CORS_ORIGINS` to the dashboard origin you actually use.
- `CLAWD_PATH` should point at a directory the server is allowed to read. Mission create/complete writes markdown files under `mission-control/`.
- `/api/logs`, `/api/git`, `/api/system`, and `/api/prs` expose operational data. Keep the token enabled on any shared host.

## License

MIT
