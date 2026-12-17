# ADR-0006 — Qdrant (not pgvector) for policy retrieval

**Status:** accepted

**Context.** Policy text is versioned in Postgres and searched semantically.

**Decision.** A purpose-built vector store, Qdrant, holds the single `policy_docs`
collection (1536-dim, cosine, `text-embedding-3-small` via Bifrost). It is rebuilt on
every policy edit (`reembed_policy`). Postgres stays the source of truth for versions,
so a past decision's `policy_version` is always recoverable. pgvector is deliberately unused.

**Consequences.** One more container; retrieval store is disposable and rebuildable
(`make reembed-policy`).
