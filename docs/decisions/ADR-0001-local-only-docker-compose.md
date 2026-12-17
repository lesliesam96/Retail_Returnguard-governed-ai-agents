# ADR-0001 — Local-only, Docker Compose, no cloud deployment

**Status:** accepted

**Context.** ReturnGuard is a portfolio project. Nothing may run on paid
cloud infrastructure (CLAUDE.md non-negotiable 5); the only paid dependencies are
the Groq and OpenAI API calls.

**Decision.** Everything runs on one machine via `docker-compose.yml`
(Postgres, Redis, Qdrant, MinIO, MailHog, Vault, Keycloak, Bifrost, OPA, ContextForge,
Langfuse, Prometheus, Grafana, backend, worker). The Next.js frontend runs on the host.
Local ML models run on CPU (`docker-compose.gpu.yml` is an opt-in override).
`make` is the single task entrypoint.

**Consequences.** ~9 GB RAM while up; first boot downloads images and model weights.
`make up-lite` skips the observability profile. No managed services, no deploy step.
