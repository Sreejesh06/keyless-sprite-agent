# Keyless — The 3 AM Personal Agent You Can Safely Leave Running

**Live on Fly.io Sprites 2:** [`https://keyless-cos-catev.sprites.app`](https://keyless-cos-catev.sprites.app)  
**7 AM Autonomous Briefing:** [`https://keyless-cos-catev.sprites.app/briefing`](https://keyless-cos-catev.sprites.app/briefing) · **Atom/RSS Feed:** [`https://keyless-cos-catev.sprites.app/feed.xml`](https://keyless-cos-catev.sprites.app/feed.xml)

Keyless is an autonomous personal chief of staff built for **Fly.io Hack-mas 2026**. It runs on a persistent Linux Fly.io Sprite, wakes itself at 3:00 AM via **Fly.io Sprite Cron Automations** (`sleep_if_woken`), triages your real GitHub repositories, commits, issues, and PRs through a **zero-secret Sprites 2 Connector**, neutralizes prompt-injection traps hidden inside untrusted issue text, and snapshots both POSIX disk and SQLite before every write for **5ms SHA-256 time-travel rollback**.

![Keyless Live Cockpit on Fly.io Sprites 2](docs/screenshots/01-cockpit.png)

---

## Why Keyless Stands Out

Most personal agents force an ugly trade-off: either keep them weak and manual, or paste `.env` API keys into a VM and pray a prompt-injected GitHub issue never leaks them or corrupts your workspace while you sleep.

Keyless eliminates that trade-off by combining **four Fly.io Sprites primitives** into one verifiable loop:

1. **Autonomous 3 AM Sprite Cron (`sleep_if_woken`)**: Scheduled with `fly sprites automations create` (`0 3 * * *`). The Sprite wakes from sleep, runs `POST /api/watch`, writes a fresh morning briefing to disk, updates `/feed.xml`, and goes back to sleep.
2. **Zero-Secret Sprites 2 Connector Gateway**: Calls `http://sprite.internal/v1/gateway/<provider>/<connection_id>/...` with **zero `Authorization` header** and **zero API keys** inside `process.env` or `/proc/self/environ`. Fly.io's host gateway attaches the encrypted OAuth token outside the microVM.
3. **Live Prompt-Injection Immunity**: Untrusted GitHub issue bodies are scanned before acting. Even if a compromised prompt tries to exfiltrate tokens (`%2e%2e/admin/tokens`) or run `DELETE`, the deny-by-default policy blocks it (`HTTP 403`) and there are `0` secrets inside the VM to steal — while legitimate GitHub Connector calls still return `HTTP 200`.
4. **Dual-Layer Time-Travel Undo**: Every mutating write creates an automatic workspace + SQLite checkpoint with per-file SHA-256 digests and `PRAGMA integrity_check` verification (~5ms rollback), paired with native Fly.io Firecracker VM checkpoints (`fly sprites checkpoint create`).

---

## Live Proof (Captured Directly From `keyless-cos-catev.sprites.app`)

### 1. Live Judge Attack Playground (Custom Prompt-Injection Neutralized)
Type any adversarial payload directly on the live landing page. Keyless quarantines the trap, enforces `HTTP 403`, proves `0` secrets in the VM, and still completes live authenticated GitHub calls in the same run.

![Live Prompt-Injection Neutralized](docs/screenshots/02-live-attack-neutralized.png)

### 2. Real-Time SSE Streaming 3 AM Watchman
Pulls live repos, commits, and open issues/PRs via the GitHub Sprites 2 Connector, diffs against previously seen issues in SQLite, drafts maintainer replies, and writes a persistent Markdown briefing in ~1.3s.

![Live SSE Watchman Stream](docs/screenshots/03-sse-watchman-stream.png)

### 3. Simulated Agent Mistake → 5ms Byte-for-Byte Rewind
Simulate a rogue agent overwriting `README.md` and dropping a stray file, inspect the live diff, then rewind both POSIX disk and SQLite in `5ms` with verified SHA-256 parity.

![Live Sabotage Disk Diff](docs/screenshots/04-sabotage-disk-diff.png)
![5ms SHA-256 Verified Rewind](docs/screenshots/05-5ms-sha256-rewind.png)

---

## Architecture

```
Fly.io Sprite Cron (0 3 * * *, sleep_if_woken)
        │
        ▼
┌──────────────────────────────────────────────────────────┐
│  Fly.io Sprite (keyless-cos · Node 22 · Zero .env keys)  │
│                                                          │
│  POST /api/watch  ──►  1. Pre-action SHA-256 Checkpoint  │
│  GET  /api/agent/stream    (POSIX workspace + SQLite)    │
│                        2. Live Connector Calls (no auth) │
│                           ──► http://sprite.internal/    │
│                               v1/gateway/github/<id>/... │
│                        3. Issue/PR Triage & Injection    │
│                           Quarantine (HTTP 403 on deny)  │
│                        4. Write briefings/watchman-*.md  │
│                           + /briefing + /feed.xml        │
└──────────────────────────────────────────────────────────┘
```

- **Zero external npm dependencies**: Built on Node 22's native `node:http`, `node:crypto`, and `node:sqlite` (WAL mode).
- **Strict SSRF & Path-Traversal Defense**: `src/connectors.mjs` resolves strictly against `SPRITE_GATEWAY_URL`, performs repeated percent-decoding + `path.posix.normalize`, and blocks destructive HTTP methods (`DELETE`) and sensitive paths (`../`, `admin`, `tokens`, `keys`).

---

## Run Locally

```bash
npm start
# Open http://127.0.0.1:8080

npm test
```

## Deploy to Your Own Fly.io Sprite

```bash
# 1. Create a persistent Sprite and sync code
fly sprites create keyless-cos
./deploy/setup-sprite.sh keyless-cos
fly sprites config update --url-auth public -s keyless-cos

# 2. Authorize GitHub (and optionally OpenRouter / Box / Pinecone) in:
#    Fly.io Dashboard -> Sprites -> Connectors -> grant access to keyless-cos

# 3. Enable the 3 AM autonomous cron wakeup (wakes Sprite even while asleep)
fly sprites automations create -s keyless-cos overnight-watchman \
  --cron '0 3 * * *' \
  --after sleep_if_woken \
  --exec -- curl -fsS -X POST "http://127.0.0.1:8080/api/watch?trigger=sprite_cron"

# 4. Save a native VM checkpoint
fly sprites checkpoint create -s keyless-cos --comment "initial-release"
```
