# Scenario 17 — Groq goes down → the case still gets a real decision from OpenAI

**Route:** unaffected · **Group:** operational

See [00 — Watching a case live](00-watching-a-case-live.md) first.

> **This one needs one operator action.** A real provider outage cannot come from a
> customer form, so an operator has to genuinely break the connection to Groq. The way
> it was done for this walkthrough: replace the Groq key held by the LLM gateway with an invalid
> one, so Groq itself answers every request with "401 Invalid API Key". Afterwards the
> operator restores the real key. Everything after that point is the system's own
> behaviour.

## What this shows

Every model call goes through a gateway that knows a fallback provider. When the fast, cheap
provider is unavailable, the gateway quietly moves the call to the careful provider and the
case carries on to a real decision.

## Walkthrough

1. The operator breaks the Groq key in the gateway.
2. **As a customer**, submit a return with a photo.
3. **As a reviewer**, open the case and expand each agent in **Agent reasoning**.
4. The operator restores the Groq key.

## What happens behind the scenes

Real evidence from a live run:

- Calling Groq directly with the broken key returned `401 invalid_api_key`.
- The same request with a fallback attached was answered by **OpenAI** (`gpt-4o-mini`).
- Every agent that normally runs on a Groq model (planner, intake, policy, behaviour,
  decision) was served by `gpt-4o-mini` instead. Compare with a normal case, where those
  agents show `openai/gpt-oss-20b` or `openai/gpt-oss-120b`.
- The case completed all ten steps and was routed by the GovernanceGate as normal
  (this run escalated, with a proposed deny awaiting human confirmation).
- Cost per agent was slightly different, because OpenAI prices the same work differently.

Nothing in the shop or dashboard changed. A customer would not know anything happened.

## Watch it live

- **Case detail → Agent reasoning:** the **model** shown for each agent.
- **Langfuse** (http://localhost:3001): the same calls, with their model and cost.

## Why it matters

Reliability against a vendor outage is a configuration of the gateway, not custom retry
code scattered through the agents. Swapping or adding providers is a config change.
