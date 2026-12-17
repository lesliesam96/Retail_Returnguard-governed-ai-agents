# ADR-0005 — Hash-chained audit log, appends serialised by advisory lock

**Status:** accepted

**Context.** The audit trail must be append-only and independently verifiable. An early
design used `SELECT tip ... FOR UPDATE`; under concurrency this forked the chain,
because a blocked `LIMIT 1` does not re-scan after the lock is released.

**Decision.** Every append (backend and worker) takes
`pg_advisory_xact_lock(742042)` in the same transaction as the business write, reads the
tip hash, and inserts the next row referencing it. `scripts/verify_audit_chain.py`
re-walks the chain.

**Consequences.** Audit appends are globally serialised — acceptable at this scale.
Any new writer must use the same lock key.
