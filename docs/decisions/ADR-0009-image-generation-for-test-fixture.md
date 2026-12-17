# ADR-0009 — Image-generation model enabled on the gateway, for fixtures only

**Status:** accepted

**Context.** Scenario 03 needs a real AI-generated "damage" photo, and the design (docs/DESIGN.md) says
fake samples must come from a real image-generation call through the gateway. The gateway's
OpenAI key only allowed chat and embedding models. The model name had to be re-checked
against the live catalog (CLAUDE.md): `gpt-image-1` no longer exists for this account; the
served family is `gpt-image-1-mini`, `gpt-image-2`, and later variants.

**Decision.** Add `gpt-image-1-mini` (cheapest) to the OpenAI key's model list in
`infra/bifrost/config.json`, which Bifrost re-reads on boot (config-sourced keys cannot be
edited through its API). The per-agent virtual keys are unchanged, so **no agent can
generate images**; only the admin token can, and it was used once to create
`docs/scenarios/assets/ai_generated_cracked_mug.jpg` (272 output tokens).

**Consequences.** The fixture is committed so the walkthrough is repeatable. Remove the model
from the config if image generation should not be reachable at all.
