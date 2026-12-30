# Keyless

A personal GitHub triage agent that runs overnight on a Fly.io Sprite with **no API keys inside the VM**.

- **Live landing page**: https://keyless-cos-catev.sprites.app/
- **Live interactive console**: https://keyless-cos-catev.sprites.app/app
- **Live telemetry JSON**: https://keyless-cos-catev.sprites.app/api/overview
- **Generated morning briefing**: https://keyless-cos-catev.sprites.app/briefing

---

## The problem I wanted to fix

I wanted an agent that wakes up at 3 AM, checks my GitHub repositories for new issues and PRs, drafts notes, and leaves a short morning report on disk.

The catch with every personal agent setup I tried is simple: to talk to GitHub, you drop `GITHUB_TOKEN` into `.env` on the same machine that reads untrusted public issue text. If someone leaves a prompt-injection comment on a repo, the agent can read `process.env` or send a `DELETE` request with your token while you are asleep.

Keyless fixes that by keeping **zero provider credentials inside the Sprite**. Outbound requests go through Fly.io's Sprites 2 Connector Gateway (`http://sprite.internal/v1/gateway`) with no `Authorization` header sent by Node. Fly's host layer attaches OAuth outside the Firecracker microVM. Before any write touches disk, Keyless snapshots the workspace and SQLite database with SHA-256 hashes so a bad run can be undone in milliseconds.

![Keyless Interactive Console](docs/screenshots/02-app-console.png)

---

## Working Flows

### 1. Overnight 3 AM Watchman (`0 3 * * *`)

Fly.io Sprite Cron wakes `keyless-cos`, triggers `POST /api/watch?trigger=sprite_cron`, and puts the VM back to sleep when it finishes (`--after sleep_if_woken`).

```mermaid
sequenceDiagram
    participant Cron as Fly Sprite Cron (0 3 * * *)
    participant VM as keyless-cos Sprite (0 keys in VM)
    participant DB as SQLite WAL + Disk
    participant GW as Sprites 2 Connector Gateway
    participant GH as GitHub REST API

    Cron->>VM: POST /api/watch?trigger=sprite_cron
    VM->>DB: Flush WAL + create SHA-256 checkpoint
    VM->>GW: GET /user & /user/repos (NO Authorization header)
    GW->>GH: Attach OAuth outside VM + forward request
    GH-->>GW: HTTP 200 (repos, commits, open issues)
    GW-->>VM: JSON payload
    VM->>VM: Diff seen_issues + scan for prompt-injection traps
    VM->>DB: Write markdown briefing + log watch_runs row
    VM-->>Cron: HTTP 200 (Sprite returns to sleep)
```

### 2. Prompt-Injection & Path-Traversal Guard (`HTTP 403`)

Every connector request passes through `src/connectors.mjs` before leaving the Sprite. Paths are percent-decoded in a loop and normalized with POSIX rules so encoded tricks like `%2e%2e/admin/tokens` cannot slip past a naive regex. Destructive verbs (`DELETE`) are rejected by default.

```mermaid
flowchart LR
    A[Untrusted GitHub Issue / Custom Payload] --> B[Injection Detector<br/>src/agent.mjs]
    B --> C[Connector Policy Gate<br/>src/connectors.mjs]
    C -->|Multi-pass decode %2e%2e<br/>or HTTP DELETE| D[HTTP 403 BLOCKED<br/>Logged to SQLite audit_log]
    C -->|Allowed GET path| E[Sprites 2 Gateway<br/>auth_header_sent: false]
    E --> F[GitHub API HTTP 200]
    D --> G[Live Env & Disk Scan<br/>0 secrets in 15 env vars]
```

![Live Prompt-Injection Blocked](docs/screenshots/03-attack-blocked.png)

### 3. Pre-Action SHA-256 Snapshot & 5ms Disk Rewind

If a run writes junk files or alters `README.md`, `src/checkpoints.mjs` restores the workspace directory and SQLite database byte-for-byte, then runs `PRAGMA integrity_check` and compares the SHA-256 digest against the checkpoint manifest.

```mermaid
flowchart LR
    A[Before Any Write] --> B[Flush SQLite WAL<br/>Hash workspace + DB]
    B --> C[Save Snapshot Manifest<br/>SHA-256]
    C --> D[Agent Writes / Sabotage Test]
    D --> E[Click Rewind Sprite Disk]
    E --> F[Restore Files + SQLite<br/>5ms-10ms]
    F --> G[Verify SHA-256 Match +<br/>PRAGMA integrity_check = ok]
```

![5ms SHA-256 Rewind](docs/screenshots/04-disk-rewind.png)

---

## Try It Yourself (Live Verification)

You do not have to trust screenshots. You can test the live Sprite directly from your browser or terminal:

### In the browser
1. Open https://keyless-cos-catev.sprites.app/app
2. Click **Run 3 AM Watchman Now** to stream a live SSE run against GitHub through the Sprites 2 Connector.
3. Type any prompt-injection string into **Live Prompt-Injection Lab** and click **Attack Live** to inspect the `HTTP 403` rejection and live `process.env` scan (`0` secrets).
4. Click **Sabotage Disk & 5ms Undo**, inspect the real file diff, then click **Rewind Sprite Disk Now** to verify the SHA-256 restore.

### From the terminal
```bash
# 1. Inspect live Sprite telemetry, watchman runs, and checkpoints
curl -fsS https://keyless-cos-catev.sprites.app/api/overview | jq '{
  sprite: .sprite.hostname,
  watch_runs: (.watch_runs | length),
  checkpoints: (.checkpoints | length),
  audit_events: (.audit | length)
}'

# 2. Fire a live percent-encoded path traversal attack against the gateway
curl -fsS -X POST https://keyless-cos-catev.sprites.app/api/redteam/run \
  -H 'Content-Type: application/json' \
  -d '{"scenario":"percent_encoded_traversal"}' | jq .
```

### Run tests locally
```bash
npm test
```
Runs 5 end-to-end integration tests (`tests/integration.test.mjs`) covering SQLite WAL initialization, scrypt vault sessions, pre-action checkpoint + rollback, Sprites 2 connector `auth_header_sent: false` + `HTTP 403` policy enforcement, and live red-team auditing.

---

## Codebase Map

Zero third-party npm packages at runtime — everything runs on built-in Node.js 22 modules (`node:http`, `node:crypto`, `node:sqlite`, `node:fs`).

| File | What it actually does |
|---|---|
| `src/server.mjs` | HTTP server, routes (`/` landing, `/app` console, `/api/*`, SSE trace stream, `/briefing`, `/feed.xml`), scrypt cookie auth |
| `src/connectors.mjs` | Talks to `http://sprite.internal/v1/gateway` without sending `Authorization`; enforces multi-pass `%2e%2e` decoding and `DELETE` deny-by-default (`HTTP 403`) |
| `src/agent.mjs` | 3 AM Watchman loop, GitHub repo/issue diffing via Connector, prompt-injection detection, markdown briefing generation |
| `src/checkpoints.mjs` | Flushes SQLite WAL, computes SHA-256 hashes over workspace files + DB, and performs byte-for-byte restore |
| `src/db.mjs` | SQLite WAL schema (`watch_runs`, `checkpoints`, `audit_log`, `notes`, `tasks`, `redteam_runs`, `seen_issues`) |
| `src/public/` | `index.html` (overview landing page), `app.html` / `app.js` / `styles.css` (interactive console, connector vault cards, dark structured audit logs) |
| `deploy/setup-sprite.sh` | Provisioning script for deploying Keyless as a `systemd` service on a Fly.io Sprite |

---

## Honest Notes & Current Trade-Offs

- **What is live in production right now**: The Fly.io Sprite (`keyless-cos`), persistent SQLite WAL + POSIX disk, live GitHub Sprites 2 Connector calls (`@Sreejesh06`), live `process.env` + disk secret scanning, live `HTTP 403` connector policy enforcement, real SHA-256 checkpoints & disk rewind, and the live `0 3 * * *` Sprite Cron automation.
- **What is intentionally sandboxed for safe public testing**:
  - The custom **Live Prompt-Injection Lab** evaluates your real payload and fires a real blocked `DELETE` request through `src/connectors.mjs`, wrapped as synthetic issue `#999` so public visitors do not spam real GitHub repositories.
  - **Sabotage Disk & 5ms Undo** writes real files (`notes/rogue-draft-*.md` and a line in `README.md`) on the Sprite disk so the diff and SHA-256 restore are genuine, triggered from a safe UI button.
  - When no LLM connector (such as OpenRouter) is attached, issue triage and reply drafting fall back to deterministic rules in `src/agent.mjs`.

---

## Self-Host on Your Own Fly.io Sprite

```bash
fly sprites create keyless-cos
./deploy/setup-sprite.sh keyless-cos
fly sprites config update --url-auth public -s keyless-cos
fly sprites automations create -s keyless-cos overnight-watchman \
  --cron '0 3 * * *' --after sleep_if_woken --exec -- \
  curl -fsS -X POST "http://127.0.0.1:8080/api/watch?trigger=sprite_cron"
```

## License

MIT
