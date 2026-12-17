# ADR-0007 — Abstract model roles, per-agent grants, real gateway keys

**Status:** accepted

**Context.** Provider catalogs change (Groq's mid-2026 catalog dropped the llama-3.x
ids). Agents must also be limited in which models they can spend.

**Decision.** Code names only roles (`fast`, `reason`, `deep`, `vision`, `embed`),
resolved to ids in `worker/pipeline/models_config.py` with fallbacks (Groq → OpenAI).
Each agent holds a set of roles (e.g. image: `vision` only), enforced by OPA
`allow_model` on every call, with an offline mirror as the fail-closed fallback.
`scripts/bifrost_setup.py` also creates a Bifrost virtual key per agent carrying the
model scope, budget and rate limit.

**Consequences.** Model ids must be re-verified against the provider catalog whenever
they are wired (CLAUDE.md). Swapping a model is a config change.
