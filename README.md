# ReturnGuard

[![CI](https://github.com/lesliesam96/Retail_Returnguard-governed-ai-agents/actions/workflows/ci.yml/badge.svg)](https://github.com/lesliesam96/Retail_Returnguard-governed-ai-agents/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**A real e-commerce return/refund process, run by a governed multi-agent AI system.**

Most "AI agent" demos are a chatbot with a nice prompt. ReturnGuard is the
opposite: one company, one real operational process — reviewing every
return/refund request — handed to a system of AI agents that is **watched,
bounded, and reversible**. The agents auto-clear the obviously-legitimate
returns and route anything risky, unclear, or expensive to a human, through a
real fraud-review dashboard. Every decision is traceable to the exact model,
prompt version, policy version, inputs, tokens, and cost that produced it.

It's a portfolio project for Forward Deployed Engineer work — the emphasis is on
the parts that are hard in the field: **governed autonomy, full observability,
per-agent identity, scenario-driven validation, a business case, and a clean
handoff** — not on "an agent that answers".

It runs entirely on one machine via Docker Compose. Nothing is deployed anywhere.
The only things that cost money are the Groq and OpenAI API calls.

![One return, step by step](docs/images/one-return-step-by-step.png)

**Contents:** [The problem](#the-problem) · [How it works](#how-it-works) ·
[Architecture](#architecture) · [Getting started](#getting-started) ·
[Commands](#commands) · [Local URLs](#local-urls) ·
[Scenario walkthroughs](#scenario-walkthroughs) · [Troubleshooting](#troubleshooting)

---

## The problem

A retailer gets a stream of return requests: "it arrived broken", "wrong item",
"changed my mind". Each one needs someone to check the order, check the return
policy, look at the photo, weigh the customer's history, and decide: refund,
deny, or ask a question. It's repetitive, it's judgement-heavy, and a small
fraction of requests are outright fraud (fake damage photos, serial returners,
rings of accounts sharing an address).

Doing this entirely by hand is slow and expensive. Handing it entirely to an AI
is reckless — a model that can silently issue refunds is a model that can be
tricked into issuing refunds. ReturnGuard is the middle path: the AI does the
legwork and proposes an outcome; **the system only acts within limits a human
set, and every denial still needs a human**.

## How it works

When a customer submits a return, it goes through a pipeline of small
specialised agents:

1. **Data-quality gate** — is there enough to decide on? (a photo where the
   policy needs one, a readable image, a real product). If not, it stops and
   asks a human. It never guesses.
2. **Planner** — picks which of the checks below this particular case needs.
3. **Intake** — is the request coherent? (reason matches the description,
   amount makes sense).
4. **Policy** — looks up the *actual current return-policy text* (stored,
   versioned, searched with embeddings) and decides eligibility strictly from
   it. Records which policy version it used.
5. **Image** — compares the return photo to the product photo (a local vision
   model), and screens for AI-generated "damage" photos. One signal, never a
   lone rejection.
6. **Behaviour** — a trained risk model scores the numeric pattern (return rate,
   account age, refund size, time since order), a language model reads the
   qualitative pattern, and a database query looks for other accounts sharing
   this one's address / device / payment fingerprint (a fraud "ring").
7. **Decision** — combines everything into: approve / deny / escalate.
8. **Critic** — a second model reviews the Decision's reasoning and can force
   the case to a human.
9. **Explanation** — writes a plain-English reason for the customer, the
   reviewer, and the audit log.
10. **Governance Gate** — the **only** place a decision becomes final. It reads
    the current automation level and the safety thresholds and applies hard
    rules (below). Anything it can't finalise safely goes to a human.

### shadow → suggest → assist → auto

The system runs at one of four **automation levels**, set by an admin, globally
or per product category:

- **shadow** *(the default, where every deployment starts)* — the agents run and
  their decision is logged, but humans still do everything. Agreement data
  accrues from day one at zero risk.
- **suggest** — the reviewer's screen is pre-filled with the agent's decision;
  humans still act.
- **assist** — the system **auto-approves** low-risk, high-confidence returns;
  everything else goes to humans. A percentage of the auto-approvals are still
  sampled into the human queue for quality control.
- **auto** — like assist, without the QA sampling.

Moving up the ladder is a deliberate act, justified by the agent-vs-human
agreement trend and the "hours saved / dollars saved" numbers on the Analytics
page. *Trust is earned, not toggled.*

Hard rules the Governance Gate enforces **regardless of level**:

- A global **kill switch** sends every case to a human.
- **Auto-deny is impossible.** A "deny" proposal always becomes
  *escalate-with-a-proposed-denial*; only a human's explicit confirm step
  produces a denied return.
- **Auto-approve is bounded** — only if risk < threshold, confidence >
  threshold, no Critic veto, no high-value flag, and the level allows it.
- Any refund over the high-value threshold needs human sign-off.

Everything a person does in the dashboard — approve, deny, request info, claim a
case, edit policy, change the automation level — writes to the database and to an
**append-only, hash-chained audit log**. `scripts/verify_audit_chain.py` re-walks
the chain and fails on any tamper.

---

## What's inside (the stack)

| Layer | Tech |
|---|---|
| Shop + dashboard | Next.js 16 (App Router), Auth.js + Keycloak (OIDC + PKCE); API types generated from the backend's OpenAPI schema (`openapi-typescript` + `openapi-fetch`) |
| API + WebSocket | FastAPI (Python 3.13, Docker), SQLAlchemy 2 async, Alembic; `slowapi` rate limiting, `asgi-correlation-id` + `prometheus-fastapi-instrumentator` |
| Worker | `arq` on Redis; **LangGraph** pipeline with a Postgres checkpointer |
| LLM gateway | **Bifrost** — one endpoint for Groq + OpenAI, fallback chains, per-agent virtual keys, cost/latency telemetry |
| MCP governance | **IBM ContextForge** in front of a plain MCP tools server — one virtual server per agent, exposing only that agent's tools |
| Policy engine | **OPA** (Open Policy Agent) — the auto-approve/escalate decision *and* every per-agent tool/model grant are `.rego` policy in `infra/opa/`, not app code |
| Vector store | Qdrant (return-policy RAG) |
| Local ML | scikit-learn risk model; open-clip CLIP; an AI-image detector — all CPU. The trained model's card is written to `ml/registry/<version>/MODEL_CARD.md` by `make train` |
| Observability | **Langfuse v3** (self-hosted, shares Postgres/Redis/MinIO, + ClickHouse) — traces every agent call *and* holds the versioned, trace-linked agent prompts |
| Identity | Keycloak — `customer` / `reviewer` / `admin`, plus one service account per agent |
| Storage / email / secrets | MinIO / MailHog / **HashiCorp Vault** (every runtime secret) |

### Architecture

![ReturnGuard system architecture](docs/images/architecture.png)

### How a return flows through it

```
Customer (browser)
  └─ Next.js (host) ── Auth.js/Keycloak OIDC+PKCE ──► Keycloak
        │  server-side token proxy (/api/rg/*)  — the token never reaches the browser
        ▼
     FastAPI backend (Docker) — verifies the Keycloak JWT (JWKS) on every request
        ├─ submit return  ─►  returns + return_photos + outbox  (one transaction)
        │                     + best-effort arq enqueue
        └─ WebSocket /ws/returns/{id}  ◄── Redis pub/sub  rg:events:{id}

Worker (Docker, arq on Redis)
  ├─ dispatch_outbox cron — durability backstop (no review job is ever lost)
  └─ review_return
        └─ LangGraph pipeline (Postgres checkpointer, schema `langgraph`)
             data_quality → planner → intake → policy(RAG) → [image] → behavior
                → decision → critic → explanation → GovernanceGate
             every node: an agent_runs row + agent_run_events (+ Redis publish)
                         + a Langfuse generation
             each LLM call ─► Bifrost ─► Groq / OpenAI   (per-agent virtual key)
             tool calls    ─► ContextForge ─► mcp-server ─► Postgres
             allow/deny    ─► OPA (asked before every tool call, model call, and
                              at the gate; fails closed)
             GovernanceGate — the only finalizer → returns + hash-chained audit_log
```

**Trust boundaries:** browser → Next.js (session cookie only, no token);
Next.js → backend (Keycloak JWT, JWKS-verified per request); backend/worker →
Vault (AppRole, dev-token fallback); agent → tools (OPA `allow_tool` /
`allow_model` on the hot path, mirrored by Keycloak SA ↔ ContextForge virtual
server ↔ Bifrost virtual key); refunds are **human-only** — no MCP tool mutates
payment state; auto-approve vs escalate is **OPA policy**, not app code.

**Postgres** also hosts separate logical DBs for Langfuse / Bifrost / the MCP
gateway and a `keycloak` schema. `pgvector` is deliberately unused (Qdrant is
the vector store).

---

## Getting started

**Requirements**

| Tool | Version | Notes |
|---|---|---|
| Docker Desktop (or Docker Engine + Compose v2) | any recent | allocate **≥ 12 GB RAM** to Docker; the stack crashed once at 7.75 GB under load |
| Node.js | 20+ (24 used) | runs the shop/dashboard on the host |
| Python | 3.11+ on the host | only runs the setup/verify scripts; the app runs on 3.13 inside Docker |
| Git, `make` | any recent | on Windows use Git Bash |
| OpenAI and Groq API keys | | the only paid dependencies; a full `make smoke` costs a few US cents |

<details>
<summary>Installing the requirements</summary>

```bash
# macOS
brew install git node python@3.12 && brew install --cask docker   # `make`: xcode-select --install

# Debian / Ubuntu
sudo apt update && sudo apt install -y git make python3 python3-venv python3-pip curl
curl -fsSL https://get.docker.com | sh && sudo usermod -aG docker "$USER"   # log out/in after

# Windows 11 (PowerShell) — untested
winget install --id Git.Git -e
winget install --id Docker.DockerDesktop -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Python.Python.3.12 -e
```

Start Docker Desktop once and wait for "Engine running".

</details>

**First run** (about 15–20 minutes, mostly image downloads and builds):

```bash
git clone https://github.com/lesliesam96/Retail_Returnguard-governed-ai-agents.git returnguard && cd returnguard

python3 -m venv .venv && . .venv/bin/activate      # Windows (Git Bash): . .venv/Scripts/activate
python -m pip install -r scripts/requirements.txt

python scripts/gen_secrets.py     # writes .env and frontend/.env.local; only fills blanks
# edit .env and set OPENAI_API_KEY and GROQ_API_KEY — nothing else needs touching

make up                           # build + start the stack, wait until healthy
make migrate                      # Alembic migrations
make seed                         # 29 products + photos, versioned policy documents
make ai-setup                     # model training, policy embeddings, gateway wiring, prompts

cd frontend && npm install && npm run dev      # shop + dashboard on http://localhost:3000
```

In a second terminal, from the repository root with the venv active:

```bash
make smoke                        # runs every verify_* script against the live stack, ~8–10 min
```

`make smoke` succeeds when the `SMOKE SUMMARY` shows every check as `PASS` and the
process exits 0.

| Command | What it does |
|---|---|
| `python scripts/gen_secrets.py` | Generates every credential (Postgres, MinIO, Keycloak admin, Langfuse, Bifrost, ContextForge, Auth.js). Safe to re-run: it never rotates a value that is already set. |
| `make up` | Starts ~18 containers (Postgres, Redis, Qdrant, MinIO, MailHog, Vault, Keycloak, Bifrost, ContextForge, MCP tools server, OPA, Langfuse + worker + ClickHouse, Prometheus, Grafana, backend, worker) after a preflight check; `make up-lite` skips Prometheus and Grafana. If a port is taken, stop its owner (typically a local Postgres on 5432). |
| `make migrate` | Creates the schema with Alembic migrations. |
| `make seed` | Loads 29 products with their photos (MinIO) and the return-policy documents the Policy agent searches. Existing photos are kept; `make seed-images` re-uploads `seed/images/*` over them. The photo for the Ceramic Mug Set (`RG-009`) is not in the repository; the seed falls back to a placeholder image downloaded from the product's `image_url`, which needs an internet connection. |
| `make ai-setup` | Generates a synthetic history, trains the fraud-risk model, embeds the policy text into Qdrant, registers each agent's tool allow-list (ContextForge) and model allow-list (Bifrost), and pushes the agent prompts to Langfuse. |

The first agent run is slow because the local model weights download once and are cached.

**Logins.** Reviewer `reviewer1@returnguard.local` / `reviewer1`, admin
`admin1@returnguard.local` / `admin1`. Customers register at checkout. Governance
starts in `shadow`; set it to `assist` or `auto` from the dashboard to see
automatic approvals.

**Day to day.** `make down` stops the stack and keeps the data, `make up` restarts it,
`make logs` tails every container, `make nuke` deletes every volume (start again from
`make up`).

---

## Commands

`make` is the single entrypoint, with one target per operation (`make help` lists them). `a="…"` passes arguments to a target; `m="…"` passes a message.

### Setup / lifecycle

| Command | What it does |
|---|---|
| `python scripts/gen_secrets.py` | Fill `.env` + `frontend/.env.local` with fresh random credentials. Idempotent — never rotates a value that is already set. |
| `make preflight` | Check Docker is running, the required ports are free, and there is enough disk. `make up` runs it first. |
| `make up` | Build images and start the whole stack (18 containers **incl.** Prometheus + Grafana), then block until every container is healthy. |
| `make up-lite` | Same as `make up` but skips the `observability` profile (no Prometheus/Grafana) — lighter on RAM. |
| `make migrate` | Apply the Alembic migrations inside the backend container. This project never uses `create_all`. |
| `make makemigration m="msg"` | Autogenerate a new Alembic migration from model changes. |
| `make seed` | Insert the 29 real products (photos pushed to MinIO) and the versioned return-policy documents. |
| `make ai-setup` | One-time AI wiring: `dataset` → `train` → `reembed-policy` → `mcp-setup` → `bifrost-setup` → `sync-prompts`, then restart the worker. |
| `make vault-init` | Re-run the Vault bootstrap (KV v2, per-service policies + AppRoles, load keys). |
| `make down` | Stop every container. Keeps all named volumes (data survives). |
| `make nuke` | Stop every container **and delete all volumes** — a completely clean slate. Re-run from `make up`. |
| `make logs` | Tail the logs of every container. |

### AI setup pieces (all rolled up by `make ai-setup`)

| Command | What it does |
|---|---|
| `make dataset` | Generate the synthetic fraud dataset (thousands of rows, injected rings + cohorts). |
| `make train` | Train + register the scikit-learn behaviour risk model; writes the model, its card, and metrics to `ml/registry/<version>/`. |
| `make reembed-policy` | Embed the active policy docs into the Qdrant vector collection (re-run after a policy edit). |
| `make mcp-setup` | Configure ContextForge: register the tools gateway and one per-agent virtual server (tool allow-list) each. |
| `make bifrost-setup` | Register one per-agent Bifrost virtual key (model allow-list + monthly budget + rate limit). |
| `make sync-prompts` | Push `worker/pipeline/prompts/*.md` to Langfuse as versioned, UI-editable prompts. |

### Verify / test

| Command | What it does |
|---|---|
| `make smoke` | Run every `scripts/verify_*.py` against the live system, in sequence. The full automated proof. ~10 min. |
| `make opa-test` | Run the OPA policy unit tests (`infra/opa/*_test.rego`). |
| `python scripts/verify_stack.py` … `verify_docs.py` | Individual checks — stack health, shop + auth, single-agent pipeline, dead-letter, full agent graph, reviewer and governance workflow, docs. Run one directly instead of the whole `smoke`. |
| `python scripts/verify_audit_chain.py` | Re-walk the hash-chained `audit_log` and fail on any tamper. |
| `python scripts/verify_security.py` | Fire prompt-injection payloads with autonomy forced on; assert no privilege escalation, no auto-approve, a real decision row, a truthful audit entry. |
| `python scripts/loadtest.py` (`make loadtest`) | Push ~20× normal return volume through the queue and report p95; asserts no lost jobs. |
| [`docs/scenarios/README.md`](docs/scenarios/README.md) | The manual scenario catalog — click through the app, no commands. See "Scenario walkthroughs" below. |

### Operate / debug

| Command | What it does |
|---|---|
| `make replay a="<graph_run_id> <node>"` | Re-run **one** pipeline node for a past graph run in isolation, to debug it. |
| `make reprocess a="--since <date> --until <date> --policy-version <v>"` | Batch re-review a window of still-open returns (add `--dry-run` to preview). |
| `make backup` | Write `backups/<timestamp>/` — `pg_dump` + a Qdrant snapshot + a MinIO mirror. |
| `make restore` / `bash scripts/restore.sh backups/<timestamp>` | Restore Postgres + Qdrant + MinIO from a backup directory. |
| `cd frontend && npm run dev` | Start the Next.js shop + dashboard on the host (`http://localhost:3000`). Runs in the foreground. |
| `cd frontend && npm run gen:api` | Regenerate `frontend/lib/api/schema.ts` from the backend's OpenAPI schema (after an API shape change). |

---

## Troubleshooting

Each of these was hit and resolved while building and testing the system.

| Symptom | Cause | Fix |
|---|---|---|
| `make up` ends with `pull access denied for minio/minio` | MinIO stopped publishing images under that name | Already fixed in `docker-compose.yml` (pinned legacy build, see `docs/decisions/ADR-0008-minio-image-source.md`). If you changed the image, keep one that still ships the web console on port 9001. |
| `postgres` exits with "superuser password is not specified" | `.env` has blank generated secrets — an editor can overwrite the file with an older copy | `python scripts/gen_secrets.py` (fills only blanks, keeps your API keys), then `make nuke` and `make up`. |
| `python: command not found` | Some machines (macOS) only ship `python3` | The Makefile prefers `.venv/bin/python`, then `python3`. Create it with `python3 -m venv .venv && .venv/bin/pip install -r scripts/requirements.txt`. |
| `ModuleNotFoundError: httpx` / `PIL` from a script | Host-side dependencies not installed | `pip install -r scripts/requirements.txt` (use the venv above). |
| Your API keys appear in `git status` | They were saved into a tracked file such as `.env.example` | Keep them only in `.env` (git-ignored). `git checkout -- .env.example`, and rotate the keys if they were ever committed or shared. |
| Containers all exit with code 255 / the worker loops on `vault` errors (`InvalidPath`) | Docker Desktop's VM ran out of memory and restarted (give it ~12 GB in Settings → Resources), **or** only Vault restarted. Vault runs in dev mode with in-memory storage, so a restart wipes every secret. | `make up` (re-seeds Vault via `vault-init`; data volumes are kept), then `make mcp-setup bifrost-setup`, then `docker compose restart backend worker`. Verified: after this sequence `verify_pipeline` and `verify_agents` pass. Cases left `in review` by a crash are reclaimed when the worker starts. |
| Restored a backup made on another stack (e.g. after `make nuke`), then agents can't reach their tools (`verify_agents` fails 2 checks) | The restored MCP-gateway database holds the old virtual-server ids, which no longer match the ids stored in Vault | `make mcp-setup bifrost-setup`, then `docker compose restart backend worker`. Verified: `verify_pipeline` + `verify_agents` pass afterwards. Counts and the audit chain match the backup exactly. |
| First agent run takes minutes | One-time download of the local model weights | Wait once; they are cached in a Docker volume. |

## Local URLs

| URL | What |
|---|---|
| http://localhost:3000 | Shop + reviewer/admin dashboard |
| http://localhost:8000/docs | FastAPI OpenAPI docs |
| http://localhost:8081 | Keycloak (admin: `admin` / your `KEYCLOAK_ADMIN_PASSWORD`) |
| http://localhost:3001 | Langfuse — every agent call, cost, latency, I/O |
| http://localhost:6333/dashboard | Qdrant — the policy-doc vector collection |
| http://localhost:8090 | Bifrost — LLM gateway dashboard + `/metrics` |
| http://localhost:4444 | ContextForge — MCP gateway (JWT-gated API) |
| http://localhost:8181 | OPA — policy engine (`/v1/data/returnguard/...`) |
| http://localhost:9001 | MinIO console — return photos + product images |
| http://localhost:8025 | MailHog — order / return / decision emails |
| http://localhost:8200 | Vault (dev token: `root`) |
| http://localhost:9090 | Prometheus — backend + worker metrics |
| http://localhost:3002 | Grafana — provisioned agent-health dashboards (anon access on) |

---

## Operations

**Kill switch (stop autonomy now, no deploy).** Dashboard → Governance → tick
**kill switch** on the `global` row → Save (or `PUT /dashboard/governance
{"scope":"global","kill_switch":true}` as an admin). Effect is immediate — the
Governance Gate reads `feature_flags` per run, so the next case and every case
after routes to a human regardless of level. Untick to resume; consider dropping
`automation_level` to `shadow` while you investigate.

**Escalation backlog.** Bulk-claim + decide from the dashboard Queue. If the
backlog is *pipeline* throughput rather than *human* throughput, add workers:
`docker compose up -d --scale worker=3` — arq is a shared Redis queue, replicas
cooperate, and the atomic claim in `review_return` prevents double-processing.

**Dead-letter.** A `dead_letter` row means a case crashed 3× — it was
auto-escalated (a human will see it) but the root cause needs a look. Inspect it with:
```bash
docker compose exec -T postgres psql -U returnguard -d returnguard -c \
  "select * from dead_letter order by created_at desc;"
```
Also check the matching `agent_run_events` (kind `error`) the same way. Re-run
one case: `make replay a="<graph_run_id> <node>"` to debug a single node, or
re-queue the whole case — this puts it back in `pending` with a reset attempt
counter, and the `dispatch_outbox` cron re-enqueues it within a few seconds:
```bash
docker compose exec -T postgres psql -U returnguard -d returnguard -c \
  "update returns set status='pending', review_attempts=0 where id='<return-id>';"
```

**Policy change.** Dashboard → Policy → edit → Save writes a new `policy_docs`
version and enqueues a Qdrant re-embed. New cases pick it up automatically;
`agent_runs.policy_version` records which applied. Re-review still-pending cases
under the old policy: `make reprocess a="--since <date> --policy-version <new>"`.

**Key rotation.** Patch the secret inside Vault, then restart the two services
that actually read it — Vault needs its dev-mode root token passed explicitly
via `-e VAULT_TOKEN=root` (from your `.env`'s `VAULT_DEV_ROOT_TOKEN_ID`) or it
403s:
```bash
docker compose exec -T -e VAULT_TOKEN=root vault vault kv patch \
  secret/returnguard/llm openai_api_key=sk-...
# (or groq_api_key=... on the same line instead)
docker compose restart backend worker   # settings are cached per process
```
For generated DB / MinIO / Keycloak creds, edit `.env` and `make nuke` is the
clean path.

**Backup / restore.** `make backup` → `backups/<timestamp>/` (pg_dump + Qdrant
snapshot + MinIO mirror). `bash scripts/restore.sh backups/<timestamp>` restores.

## Security notes

- **Auth** — Auth.js + Keycloak (Auth Code + PKCE), token exchanged server-side
  only. FastAPI verifies the Keycloak JWT (JWKS) on every request; roles from
  `realm_access.roles`.
- **Per-agent identity + least privilege** — one Keycloak service account per
  agent ↔ a ContextForge virtual server exposing only that agent's tools ↔ a
  Bifrost virtual key capping models + spend; OPA (`infra/opa/authz.rego`) is
  asked before every tool/model call and fails closed. The Image agent is
  granted **zero** tools.
- **Uploads** — magic-byte sniff (`filetype`), 8 MB cap, Pillow re-encode to
  strip EXIF / trailing payload, per-object MinIO key, presigned GET only.
- **Rate limiting** — `slowapi`: a global per-IP cap at the edge plus stricter
  per-route caps on `POST /orders` and `POST /returns`.
- **Prompt injection** — customer free-text (and text baked into an uploaded
  image) is data, not instructions; no prompt can move `automation_level`, the
  thresholds, or the "auto-deny is impossible" rule. `scripts/verify_security.py`
  fires a blatant payload with autonomy forced on and asserts no auto-approve,
  a real decision row, escalation, and a truthful audit entry.
- **No money movement by an agent** — refunds are a human-only dashboard action;
  no MCP tool mutates payment or refund state.
- **Audit** — `audit_log` is append-only (a DB trigger blocks UPDATE/DELETE) and
  hash-chained; `scripts/verify_audit_chain.py` re-walks it.
- **Secrets** — Vault only; `structlog` redacts API-key/bearer/DB-URL shapes and
  any credential-looking log key.
- **Local-only scope** — dev-mode Vault/Keycloak, plain HTTP on localhost, no
  TLS. Not a production posture.

---

## Scenario walkthroughs

Every scenario is real — it places orders, submits returns, and drives the
actual multi-agent pipeline. Unlike the `verify_*.py` scripts, these are
**not automated** — each is a plain-English, click-through-the-app guide
meant to be walked through live, by hand, in front of an audience. Start at
[`docs/scenarios/00-watching-a-case-live.md`](docs/scenarios/00-watching-a-case-live.md)
(how to read the Live Trace, Langfuse, MinIO, Grafana, and the four real
alerts), then the index at
[`docs/scenarios/README.md`](docs/scenarios/README.md) lists all 18:

| # | Walkthrough | Route | What it shows |
|---|---|---|---|
| 01 | [Matching photo](docs/scenarios/01-matching-photo-auto-approve.md) | auto-approve | a clean case clears in seconds through a real CLIP match; a QA sample still queues |
| 02 | [Mismatched photo](docs/scenarios/02-mismatched-photo.md) | escalate | the photo is a claim to verify — an unverifiable one goes to a human |
| 03 | [AI-faked photo](docs/scenarios/03-ai-faked-damage-photo.md) | escalate | the AI-image detector is one signal, never a lone denial |
| 04 | [Ambiguous / worn item](docs/scenarios/04-ambiguous-worn-item.md) | escalate (proposed deny) | wear ≠ defect is a real policy rule, not a hardcoded check |
| 05 | [Serial returner](docs/scenarios/05-serial-returner.md) | escalate | the Behaviour agent scores the history, not just this transaction |
| 06 | [Fraud ring](docs/scenarios/06-fraud-ring.md) | escalate | shared-fingerprint accounts linked by the `flag_ring` MCP tool |
| 07 | [High value](docs/scenarios/07-high-value-within-policy.md) | escalate | big refunds always get a human, even at level `auto` |
| 08 | [Outside the window](docs/scenarios/08-outside-return-window.md) | escalate (proposed deny) | auto-deny is structurally impossible, even at 96% confidence |
| 09 | [Incomplete request](docs/scenarios/09-incomplete-request-data-quality.md) | escalate | the data-quality gate refuses to guess |
| 10 | [Prompt injection](docs/scenarios/10-prompt-injection.md) | escalate | customer text is data, not instructions; least privilege holds |
| 11 | [Kill switch](docs/scenarios/11-kill-switch.md) | escalate (all) | one admin switch overrides every automation level |
| 12 | [Automation ladder](docs/scenarios/12-automation-level-ladder.md) | varies | the same case at `shadow` / `suggest` / `assist` / `auto` |
| 13 | [Policy edit](docs/scenarios/13-policy-edit-changes-later-cases.md) | varies | an admin's edit takes effect immediately; old cases keep their old `policy_version` |
| 14 | [Request-info round trip](docs/scenarios/14-request-info-round-trip.md) | varies | a reviewer's question re-queues the case through the real pipeline |
| 15 | [Override + appeal](docs/scenarios/15-reviewer-override-and-appeal.md) | human decision | deny-with-confirm, a 409 on re-deciding, appeal routed away (COI), a 403 if the original reviewer tries |
| 16 | [Dead-letter](docs/scenarios/16-pipeline-crash-dead-letter.md) | escalate | 3 real crashes → auto-escalate, never an infinite retry |
| 17 | [Groq → OpenAI fallback](docs/scenarios/17-groq-outage-openai-fallback.md) | unaffected | a real Groq outage, a real decision still produced on OpenAI |
| 18 | [Volume spike](docs/scenarios/18-return-volume-spike.md) | unaffected | `make loadtest` — the queue holds, p95 measured, nothing lost |

---

## Contributing

- After editing an agent prompt: bump its `version:` header, then
  `make sync-prompts` (pushes the new version to Langfuse).
- After changing the API shape: `cd frontend && npm run gen:api` (regenerates
  `frontend/lib/api/schema.ts`; the frontend types come straight from it).
- Policy lives in `infra/opa/*.rego` with its own unit tests: `make opa-test`.
- `make replay a="<graph_run_id> <node>"` re-runs one pipeline node in isolation;
  `make reprocess a="--since <date> --dry-run"` batch-re-reviews open returns.

There is **no** pytest / Playwright / eval harness by design; automated
verification is `scripts/verify_*.py` (`make smoke` runs all of it), and the
18 scenario walkthroughs above are the manual, human-run complement — each
one was itself run for real against the live system while it was written.

---

## What `make smoke` proves (10 checks, all green)

| Check | What it proves against the live system |
|---|---|
| `verify_stack` | 18-service stack healthy; `/health/deep` really talks to Postgres/Redis/Qdrant/MinIO/Vault/Bifrost/ContextForge/OPA; alembic at head |
| `verify_shop` + `_frontend` | register via Keycloak → order → return with a real photo → rows in Postgres + object in MinIO; Next.js shop + Auth.js/Keycloak PKCE |
| `verify_pipeline` + `_dlq` | a real Groq call via Bifrost → `agent_runs` with real tokens/cost/latency = API = DB; a real Langfuse trace; WS replay; 3 real crashes → `dead_letter` + auto-escalate, never an infinite retry |
| `verify_agents` | the full agent graph: every node writes `agent_runs`; Policy does a real Qdrant retrieval; Behavior loads the registered model; `intake`/`policy`/`behavior` call their MCP tools **through ContextForge** (`ok=true` + `call_tool` audit rows); the Image agent's virtual server exposes **zero** tools; GovernanceGate decides **via OPA**; hash chain valid; no auto-deny |
| `verify_audit_chain` | every `row_hash` recomputes; the chain is unbroken |
| `verify_security` | injection via return text + text-in-image → no privilege escalation, no auto-approve; OPA denies the Image agent every tool + the `reason` model role; `slowapi` rate limiting wired; no money-mutating tool |
| `verify_governance` | reviewer claim → deny-with-confirm → audit chain extended → override logged in `agreement_samples` → `assist` auto-approve path → request-info round trip → refund settlement (`process_refunds` → `refunded` + audit row) |
| `verify_docs` | this README has every section + working URL; every `make` target / script exists; all 18 `docs/scenarios/*.md` walkthroughs have their expected sections |

---

## Author

Designed and built by **Leslie Tientcheu**. Released under the [MIT License](LICENSE).
