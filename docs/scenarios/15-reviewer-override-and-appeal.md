# Scenario 15 — Deny → appeal → a different reviewer decides

**Route:** human decision · **Group:** governance controls

See [00 — Watching a case live](00-watching-a-case-live.md) first.

## What this shows

Denial takes a deliberate confirmation. A denied customer can appeal. The appeal goes to a
**different** reviewer, and the system itself refuses to let the original reviewer rule on
their own decision.

## The situation

A customer returns an item and uploads a photo that does not match the product. The agents
escalate it, and a reviewer denies the return. The customer appeals.

## Walkthrough

1. **As a customer**, submit a return with a photo that clearly does not match the item.
2. **As reviewer 1**, open the case, click **Claim**, then click **Deny (confirm)**. A
   confirmation dialog appears. Confirm it. The case is now **denied**.
3. **As the customer**, open the denied return and click **Submit appeal** with your own
   explanation.
4. **As reviewer 1 again**, open **Appeals** and try to approve your own case.
5. **As reviewer 2**, open **Appeals** and click **Approve appeal**.

## What happens behind the scenes

Real results from a live run:

| Step | Result |
|---|---|
| Deny **without** the confirm step | rejected (HTTP 400) |
| Deny **with** the confirm step | accepted (200) |
| A second reviewer tries to decide the already-decided case | rejected (409) |
| Customer appeals | accepted, routed to a **different** reviewer than the one who denied it |
| Original reviewer tries to resolve the appeal | rejected (403): *"conflict of interest: you decided the original case"* |
| The different reviewer approves | accepted. Case becomes **approved**, refund **pending** |

The conflict-of-interest block is a real rule enforced by the server, not just a hidden
button.

## Watch it live

- **Appeals page:** the appeal shows who it is assigned to and who is excluded.
- **Audit trail:** `appeal_open` and `appeal_resolve` entries, plus the original deny. The
  hash chain still verifies afterwards.

## Why it matters

A wrong denial costs trust and possibly a refund someone was owed. This scenario shows the
safeguard around human decisions too: confirmation to deny, one decision per case, and
independent review on appeal.
