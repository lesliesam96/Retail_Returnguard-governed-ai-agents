# ADR-0004 — OPA decides auto-approve vs escalate and per-agent grants

**Status:** accepted

**Context.** Governance rules must be real policy, unit-tested, and fail closed — not
an `if` buried in app code.

**Decision.** `infra/opa/governance.rego` returns `auto_approve` only when: no kill
switch, data-quality ok, proposed = approve, not high-value, no critic veto,
risk < threshold, confidence > threshold, and level is assist/auto. Everything else is
`escalate` (the default). Denial is never an output route, so auto-deny is structurally
impossible. `authz.rego` holds tool and model grants. Both have `*_test.rego` (`make opa-test`).
The QA-sampling dice roll and DB/audit writes stay in the worker.

**Consequences.** If OPA is unreachable, callers fail closed (escalate / deny the call).
