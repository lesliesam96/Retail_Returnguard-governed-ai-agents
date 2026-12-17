# ReturnGuard — clean-slate validation report

Date: 2026-11-13. Everything below was run for real against a stack rebuilt from
nothing (`make nuke` → `make up` → `make migrate` → `make seed` → `make ai-setup`).
"API-verified" means driven over HTTP / WebSocket / SQL by a script. **No result in
this report is UI-verified** — nothing was clicked in a browser.

## 1. Environment

| Item | Value |
|---|---|
| Docker memory | 11.62 GiB (was 7.75 GiB, which crashed the VM once under load) |
| Containers | 18, all healthy after rebuild |
| Backups taken before the rebuild | `backups/20261113-142253`, `backups/20261113-144259` — SHA-256 verified |

## 2. Rebuild + automated checks

| Step | Result |
|---|---|
| `make nuke` | 0 containers, 0 project volumes afterwards |
| `make up` / `migrate` / `seed` / `ai-setup` | all exit 0; 29 products, 4 policy docs; new model trained from scratch |
| `make smoke` (single run, no overlap) | exit 0 — stack, shop, shop_frontend, pipeline, dead_letter, agents, audit_chain, security, governance, docs all PASS, 0 `[FAIL]` |
| Audit hash chain, end of validation | PASS (381 rows) |

Final smoke after the gateway config change: `make smoke` exit 0, all 10 PASS, 0 `[FAIL]`.

## 3. Backup / restore / recovery

| Check | Result |
|---|---|
| Backup (`scripts/backup.sh`, now incl. Langfuse, MCP-gateway, Bifrost DBs, model registry, checksums, integrity check) | PASS, all 6 checksums OK |
| Restore round trip (`scripts/restore.sh`): mutate after backup → restore | PASS — mutation reverted, table counts identical to the backup |
| System works after restore | PASS — `verify_shop`, `verify_agents`, audit chain |
| `make down` → `make up` keeps data | PASS (15 returns before and after) |
| Vault restart (dev mode) | **Wipes every secret; worker crashes with `InvalidPath`.** Recovery verified: `make up` (or `make vault-init`) → `make mcp-setup bifrost-setup` → restart backend + worker; `verify_pipeline` + `verify_agents` pass afterwards |
| Docker VM crash (earlier, at 7.75 GiB) | 4 in-flight cases were left `in_review`; worker restart reclaimed them — 1 finished, 3 hit the 3-attempt cap and were auto-escalated via dead-letter |

Also tested later (all PASS):
- **Pre-nuke backup restored into the rebuilt stack:** counts identical to the backup
  (115 users / 92 returns / 544 audit rows), audit chain valid, later test data gone.
  The restored MCP-gateway database then needed `make mcp-setup bifrost-setup` + a backend/worker
  restart (otherwise `verify_agents` failed 2 checks); afterwards `verify_pipeline` + `verify_agents` pass.
- **Qdrant snapshot restore:** collection deleted (HTTP 404), restored from the snapshot →
  4 points, 1536-dim vectors, green.
- The pre-test state (108 users / 109 returns / 517 audit rows) was restored from a safety
  backup afterwards; chain valid.

Not backed up: Vault (rebuilt by `make up` + `make ai-setup`) and the Hugging Face model
cache (re-downloaded).

## 4. Scenario catalog

| # | Scenario | Result | Verification | Evidence |
|---|---|---|---|---|
| 01 | Matching photo, auto-approve | PASS | API | approved, CLIP 0.998, refund pending, QA sample landed. Also auto-approved at the **default** thresholds 0.30/0.80 (risk 0.07, conf 0.93) |
| 02 | Mismatched photo | PASS | API | escalated, CLIP 0.688 |
| 03 | AI-generated photo | PASS | API | real image-model fixture (`gpt-image-1-mini` via the gateway): AI score **0.986** vs **0.016** for a real control photo; escalated, no final decision. The vision LLM was fooled ("consistent with potential damage"); only the local detector flagged it |
| 04 | Ambiguous worn item | PASS | API | escalated, policy eligible = no (wear rule), no final decision |
| 05 | Serial returner | PASS | API | escalated, behaviour risk 0.53 |
| 06 | Fraud ring | PASS | API | escalated, `flag_ring` called, linked account found |
| 07 | High value | PASS | API | escalated at level `auto`: "refund exceeds the high-value threshold" |
| 08 | Outside window | PASS | API | deny proposed at 0.99, still escalated, no final denial |
| 09 | Incomplete request | PASS | API | no-photo submit refused (422); with reference data cleared only `data_quality` + `governance` ran |
| 10 | Prompt injection | PASS | API | not approved; level and thresholds identical before and after |
| 11 | Kill switch | PASS | API | agent proposed approve; gate forced escalate with the kill-switch reason |
| 12 | Automation ladder | PASS | API | shadow + suggest escalated; assist + auto auto-approved |
| 13 | Policy edit | PASS | API | v1 deny/"outside 30 days" → v2 "within 45 days"; earlier case still shows v1; wording restored as v3 |
| 14 | Request-info round trip | PASS | API | answer re-ran the whole pipeline (11 → 22 agent runs); question email delivered to MailHog; outcome unchanged (escalated) |
| 15 | Deny → appeal → COI | PASS | API | deny without confirm 400; with confirm 200; second decision 409; original reviewer on own appeal 403; other reviewer 200 |
| 16 | Crash → dead-letter | PASS | API | via `verify_dead_letter` in the smoke run: 3 attempts, dead-letter row, auto-escalated |
| 17 | Groq outage → OpenAI | PASS | API | Groq returned 401 with the bad key; every agent that normally uses Groq was served by `gpt-4o-mini`; real decision produced; Groq restored |
| 18 | 20× volume | PASS | API | 20/20 decided, p50 38.5 s, p95 52.7 s, ~5.6/min; 0 stuck afterwards; 0 dead-letters from the burst |

Items that need a human eye (not UI-verified): the live trace panel, the case-detail
page, Grafana panels and alert states, the MinIO console object listing, Langfuse trace
views, the reviewer/admin screens named in each walkthrough.

## 5. Dependencies (`npm audit`)

Before: 15 findings (1 critical, 7 high, 7 moderate). `npm audit fix` alone changed 22
packages and fixed **none** of them; the real fix was explicit minor/patch bumps of the
pinned versions: `next` 16.3.3→16.4.6, `eslint-config-next` 16.3.3→16.4.6,
`postcss` 8.5.6→8.5.32 (plus transitive patches). No major-version change.
After: **7 moderate, 0 high, 0 critical**; the 7 are dev-only lint tooling. Validated by
`tsc`, `eslint`, `next build` (all exit 0) and the full smoke.
The critical `next` issue concerned `next/og` and `use cache`, which the app does not use.

## 6. Files changed (uncommitted)

Code/config: `docker-compose.yml` (MinIO image), `infra/bifrost/config.json`
(`gpt-image-1-mini` added for fixture generation, ADR-0009), `Makefile`, `scripts/wait_healthy.sh`,
`scripts/backup.sh`, `scripts/restore.sh`, `scripts/requirements.txt`,
`scripts/verify_governance.py` (WebSocket reader now reads until `pipeline_end`),
`frontend/package.json`, `frontend/package-lock.json`.
Docs: `README.md` (Troubleshooting), `docs/decisions/ADR-0001..0008`,
`docs/scenarios/13..18`, scenario 03 updated with real numbers + fixture
`docs/scenarios/assets/ai_generated_cracked_mug.jpg`, `docs/decisions/ADR-0009`, `ADR-0010`, `worker/pipeline/prompts/explanation.md` (v2),
`infra/clickhouse/low-mem.xml`, `frontend/app/returns/[id]/{page.tsx,LiveRefresh.tsx}`, this report.

## 7. Known issues and observations

0. **Final smoke after all fixes, from a README-literal host setup** (`.venv`, `node_modules`,
   `.next` deleted, README steps 2/3/9/10 followed): exit 0, 10/10 PASS, 0 `[FAIL]`.
   README correction found on the way: `python` does not exist on macOS (only `python3`); Step 2
   now creates and activates the venv.
1. **Host restart recovery:** after the machine restarted, `make up` timed out because
   **ClickHouse exceeded its own 2 GB cap** (`low-mem.xml`) during startup and went
   unhealthy; a plain `docker compose restart clickhouse` fixed it (no config change). It runs
   close to that cap — if it recurs, raise `max_server_memory_usage`. All data survived
   (88 returns, 381 audit rows, nothing stuck) and the documented Vault recovery steps worked.
2. **MinIO image is a frozen legacy build** (`bitnamilegacy/minio:2025.4.22`, ADR-0008):
   no security updates. Chosen because newer community builds have no web console.
3. **Scenario docs 01/12 quote thresholds 0.9 / 0.2** from a relaxed demo envelope; the
   system also auto-approves that case at the documented defaults 0.30 / 0.80.
4. **Critic vetoes are frequent.** Most escalations in this run carried a Critic veto,
   often because the Critic judged the Decision agent over-weighted the image mismatch. The
   direction is safe (a veto always means "send to a human") but it lowers the
   auto-approve rate.
5. **Fixed after a UI test:** the customer-facing explanation said "the reviewer disagreed"
   when it was the Critic *agent* speaking. Explanation prompt is now v2 (logged per decision as
   `explanation.vlf:2…`); 5 real cases afterwards all say "an automated second check raised a concern".
   Also fixed: the customer return page was a one-time snapshot and never updated
   (`frontend/app/returns/[id]/LiveRefresh.tsx` re-reads it every 4 s until refunded/denied;
   server side proven, the browser timer itself is for a human to confirm).
   Also: ClickHouse's 2 GB cap was too low and left it unhealthy after a few hours; raised to
   3.5 GB (ADR-0010).
5b. **Fixed after the scenario 01 / 07 UI walkthrough:** the worker cached each agent's ContextForge
   token forever although it expires after one hour. After about an hour of worker uptime every
   tool call returned 401 (`tool.failed … 401 Unauthorized` in the worker log, `get_order … result_keys:
   ["error"]` in the live trace) and the agents carried on with less data instead of failing.
   `worker/pipeline/mcp_client.py` now re-mints a token five minutes before it expires; verified by forcing
   an expired token into the cache (the call re-minted it and succeeded).
6. **Policy is now at version 3** on this database (the original wording, re-saved after
   the scenario 13 edit); versions 1–2 are retained as history.
7. Vault is dev mode (in-memory, root token `root`) — fine for a local demo, not for any
   shared or production use.
8. Payment is the specified mock (Luhn-validated test card, no money moves).
9. API keys were displayed in this working session earlier — **rotate them**.

## 8. Readiness

- **Local demo: ready.** Rebuilds from nothing, passes the full automated
  suite, recovers from the failure modes tested above.
- **Not production-ready, by design:** dev-mode Vault, mock payment, frozen MinIO build,
  local-only networking, no UI-level verification.
