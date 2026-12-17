# ADR-0003 — ContextForge virtual server per agent for tool access

**Status:** accepted

**Context.** Every agent tool call must be scoped to that agent's grant, and the Image
agent must provably be unable to reach `flag_ring`.

**Decision.** IBM ContextForge fronts a plain MCP tools server. `scripts/mcp_setup.py`
creates one virtual server per agent with an explicit tool allow-list (image, planner,
critic, explanation get none). The OSS 0.5.0 build validates only its own JWTs, not
Keycloak's via JWKS, so the worker mints a ContextForge token per agent, mapped 1:1 to
that agent's Keycloak service account (which stays the identity of record in logs).

**Consequences.** The boundary is tested by actually calling a forbidden tool and
expecting a 403 (`verify_agents.py`, `verify_security.py`). No MCP tool can move money.
