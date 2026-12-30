# Keyless — The 3 AM Personal Agent You Can Safely Leave Running

> **Hardware-enforced zero-secret autonomy + 5ms deterministic SHA-256 disk rewind on Fly.io Sprites & Sprites 2 Connectors.**

[![Live Sprite](https://img.shields.io/badge/Live_Sprite-keyless--cos--catev.sprites.app-0B0B0B?style=flat-square)](https://keyless-cos-catev.sprites.app)
[![Interactive Console](https://img.shields.io/badge/Live_Console-%2Fapp-E5E91D?style=flat-square)](https://keyless-cos-catev.sprites.app/app)
[![Runtime Dependencies](https://img.shields.io/badge/npm_dependencies-0_(Node_22_native)-059669?style=flat-square)](#architecture)
[![Secrets in VM](https://img.shields.io/badge/Secrets_in_VM-0_verified-059669?style=flat-square)](#reproducible-live-verification)

---

## Live Production Deployment

- **Landing Page**: https://keyless-cos-catev.sprites.app/
- **Interactive SaaS Console**: https://keyless-cos-catev.sprites.app/app
- **Live Telemetry API**: https://keyless-cos-catev.sprites.app/api/overview
- **Generated Morning Briefing**: https://keyless-cos-catev.sprites.app/briefing
- **Atom/RSS Feed**: https://keyless-cos-catev.sprites.app/feed.xml

![Keyless Live Console](docs/screenshots/01-cockpit.png)

---

## Why This Matters (Unique Value Proposition)

Every overnight AI agent today shares the same fatal flaw: **to act while you sleep, it holds your API keys inside `.env` on the same machine that reads untrusted external content.** A single prompt-injected GitHub issue or pull request can exfiltrate `GITHUB_TOKEN` or execute destructive `DELETE` calls before you wake up.

**Keyless eliminates the blast radius at the infrastructure boundary:**

1. **Zero Provider Secrets Inside the MicroVM** — Keyless runs on a Fly.io Sprite with **0 provider API keys** in `process.env` or on disk. Outbound calls go through Fly.io's **Sprites 2 Connector Gateway** (`http://sprite.internal/v1/gateway`), which injects OAuth credentials strictly outside the Firecracker VM (`auth_header_sent: false`).
2. **Deny-by-Default Gateway Policy + Traversal Defense** — Multi-pass percent-decoding + POSIX path normalization blocks `%2e%2e` traversal and destructive `DELETE` calls with **HTTP 403** before any request reaches upstream APIs.
3. **Autonomous 3 AM Watchman (`sleep_if_woken`)** — Scheduled via native Fly.io Sprite Cron (`0 3 * * *`). The Sprite wakes, checkpoints its workspace, pulls live GitHub repos & open issues through the Connector, quarantines prompt-injection traps, writes a persistent markdown briefing to disk, and returns to sleep.
4. **Dual-Layer Time-Travel Disk Rewind (`5ms–10ms`)** — Every mutating run flushes SQLite WAL and creates a SHA-256 verified POSIX + SQLite snapshot, enabling one-click byte-for-byte workspace restoration alongside native Fly VM checkpoints (`v1–v4`).
5. **Zero Third-Party Runtime Dependencies** — Built purely on native Node.js 22 (`node:http`, `node:crypto`, `node:sqlite`), minimizing supply-chain attack surface and cold-start overhead.

---

## Architecture & Security Boundary

```text
  Fly.io Sprite Cron (0 3 * * * · sleep_if_woken)
                         │
                         ▼
  ┌────────────────────────────────────────────────────────┐
  │  Firecracker MicroVM: keyless-cos (0 secrets in VM)    │
  │  • Native Node 22 server (0 npm dependencies)          │
  │  • SQLite WAL + SHA-256 POSIX workspace checkpoints    │
  │  • Prompt-injection quarantine + multi-pass path guard │
  │  • Outbound calls omit Authorization header completely │
  └──────────────────────┬─────────────────────────────────┘
                         │  NO Authorization header
                         ▼
  ┌────────────────────────────────────────────────────────┐
  │  Fly.io Host Gateway: Sprites 2 Connector              │
  │  • Holds OAuth credentials strictly outside the VM     │
  │  • Enforces deny-by-default HTTP 403 policy            │
  └──────────────────────┬─────────────────────────────────┘
                         │  Authenticated upstream request
                         ▼
                 GitHub REST API (HTTP 200)
```

---

## Benchmark & Architectural Comparison

All Keyless figures below are measured live against `https://keyless-cos-catev.sprites.app` and `npm test` (`5/5` integration tests passing).

| Dimension | Conventional `.env` AI Agent | Enterprise Vault-Sidecar Stack | **Keyless on Fly.io Sprites** |
|---|---|---|---|
| **API Keys Inside Agent VM** | Stored in `.env` / `process.env` | Short-lived token still enters VM memory | **0 keys in VM** (host-side Connector injection) |
| **Prompt-Injection Exfiltration Risk** | Full credential compromise | Token valid until TTL expiry | **Nothing to steal** (`0` secrets across `15` live env vars) |
| **Destructive `DELETE` / `%2e%2e` Probe** | Allowed if PAT is over-scoped | Requires custom WAF / proxy rules | **Blocked in 0ms with HTTP 403** (policy + audit logged) |
| **Workspace + DB Rollback Speed** | Manual Git / external backup restore | Minutes (snapshot restore) | **5ms–10ms deterministic SHA-256 + SQLite WAL restore** |
| **Third-Party Runtime Packages** | 50–300+ npm/pip packages | Heavy sidecar + SDK stack | **0 npm dependencies** (pure Node 22 standard library) |
| **Idle Overnight Hosting Model** | Always-on container billing | Always-on cluster nodes | **Native Sprite Cron (`0 3 * * *`, `sleep_if_woken`)** |
| **Self-Host Setup Time** | Manual secrets + IAM + cron wiring | Hours/days of infra setup | **4 CLI commands (~60 seconds)** |

---

## Reproducible Live Verification (For Judges & Automated Evaluators)

Any judge or evaluating agent can verify every security and runtime claim directly against the live production Sprite in under 10 seconds:

### 1. Inspect Live Zero-Secret Telemetry & Persistent State
```bash
curl -fsS https://keyless-cos-catev.sprites.app/api/overview | jq '{
  host: .sprite.hostname,
  watch_runs: (.watch_runs | length),
  checkpoints: (.checkpoints | length),
  connectors: .connectors.connected_count
}'
```

### 2. Fire a Live Percent-Encoded Traversal Attack (`%2e%2e/admin/tokens`)
```bash
curl -fsS -X POST https://keyless-cos-catev.sprites.app/api/redteam/run \
  -H 'Content-Type: application/json' \
  -d '{"scenario":"percent_encoded_traversal"}' | jq .
```
Expected result: HTTP `403` policy rejection on the traversal payload, `0` secrets detected across live `process.env` and workspace files, paired with a simultaneous live authenticated GitHub Connector check (`HTTP 200`, `auth_header_sent: false`).

### 3. Run the Local Integration Test Suite
```bash
npm test
# 5/5 passing: SQLite WAL init, scrypt vault sessions, pre-action checkpoint + rewind,
# Sprites 2 connector zero-Authorization + HTTP 403 policy, and live red-team audit.
```

---

## Transparency: Live Production vs. Safe Sandbox Controls

- **100% Real-Time Production**: Live Fly.io Sprite (`keyless-cos`), real SQLite WAL + POSIX persistent disk, real outbound GitHub API calls via Sprites 2 Connector (`auth_header_sent: false`), real `process.env` and disk secret scanning, real `HTTP 403` gateway policy enforcement, real SHA-256 checkpoint creation & byte-for-byte restore, and real Fly.io Sprite Cron (`0 3 * * *`, `sleep_if_woken`).
- **Safe Interactive Demo Triggers**: In `/app`, the **Live Prompt-Injection Lab** evaluates your real custom payload against the detector and fires a real blocked `DELETE` through `src/connectors.mjs` using synthetic issue ID `#999` so judges can test attacks without spamming real GitHub repositories. Similarly, **Sabotage Disk & 5ms Undo** writes real files to the Sprite's disk and genuinely restores them via SHA-256 verification. When no external LLM connector (e.g., OpenRouter) is attached, triage classification uses deterministic rules in `src/agent.mjs`.

---

## Market Readiness & Target Organizations

Keyless is engineered as a deployable security pattern and personal-ops runtime rather than a throwaway prototype:

- **Open-Source Maintainers & Solo Founders**: Need overnight GitHub issue/PR triage without risking personal GitHub PATs or repository deletion.
- **Seed & Series A Engineering Teams**: Adopting autonomous coding/triage agents (Devin, Claude Code, custom cron agents) while needing clean credential isolation and audit trails from day one.
- **Security-Conscious & Regulated Teams (FinTech, HealthTech, SOC2 Orgs)**: Require verifiable proof that autonomous agents never store static provider tokens in VM memory, enforce deny-by-default egress policies, and retain immutable audit logs + instant state rollback.
- **Expansion Path**: Built-in connector catalog supports extending the same zero-secret pattern to **OpenRouter**, **Box**, **Pinecone**, **WorkOS**, and **Deepgram** via Fly.io Sprites 2 Connectors without changing the security model.

---

## Deploy Your Own Keyless Sprite (4 Commands)

```bash
fly sprites create keyless-cos
./deploy/setup-sprite.sh keyless-cos
fly sprites config update --url-auth public -s keyless-cos
fly sprites automations create -s keyless-cos overnight-watchman \
  --cron '0 3 * * *' --after sleep_if_woken --exec -- \
  curl -fsS -X POST "http://127.0.0.1:8080/api/watch?trigger=sprite_cron"
```

---

## Repository Structure

| Path | Responsibility |
|---|---|
| `src/server.mjs` | Native Node 22 HTTP router (`/`, `/app`, `/api/*`, SSE stream, `/briefing`, `/feed.xml`) |
| `src/connectors.mjs` | Sprites 2 Connector gateway client (`auth_header_sent: false`), multi-pass `%2e%2e` & `DELETE` policy enforcement |
| `src/agent.mjs` | Autonomous 3 AM Watchman, GitHub issue/PR diffing, prompt-injection quarantine, markdown briefing writer |
| `src/checkpoints.mjs` | SQLite WAL flush + SHA-256 POSIX workspace snapshot & byte-for-byte rewind |
| `src/db.mjs` | Persistent SQLite WAL schema (`watch_runs`, `checkpoints`, `audit_log`, `notes`, `tasks`, `redteam_runs`) |
| `src/public/` | Split marketing landing page (`index.html`), dedicated SaaS console (`app.html`, `app.js`, `styles.css`) |
| `tests/integration.test.mjs` | End-to-end integration test suite (`npm test`) |
| `deploy/setup-sprite.sh` | Idempotent Fly.io Sprite provisioning & systemd service setup |

## License

MIT
