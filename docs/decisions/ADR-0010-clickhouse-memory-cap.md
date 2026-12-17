# ADR-0010 — ClickHouse memory cap raised from ~2 GB to 3.5 GB

**Status:** accepted

**Context.** ClickHouse (Langfuse's trace store) was capped at `max_server_memory_usage`
= 2,000,000,000 bytes (1.86 GiB), sized for a 7.75 GiB Docker VM. After the stack had
accumulated data and run for a few hours its idle RSS (~2.05 GiB) exceeded the cap, so
even `SELECT 1` failed with `MEMORY_LIMIT_EXCEEDED`. The container health check failed
continuously (1,016 consecutive failures) and `make up` timed out. A plain restart only
helped temporarily. Langfuse tracing is degraded while it is unhealthy.

**Decision.** With Docker now at ~11.6 GiB, raise the server cap to 3,500,000,000 bytes
and the per-query cap to 2,000,000,000 (`infra/clickhouse/low-mem.xml`).

**Consequences.** The full stack needs ~1.5 GB more headroom (README already says ~9 GB+;
12 GB recommended). On a smaller Docker VM, lower these values again and expect the
unhealthy-after-hours symptom.
