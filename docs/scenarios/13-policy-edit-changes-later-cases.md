# Scenario 13 — An admin edits the policy → later cases use it, old cases keep theirs

**Route:** varies · **Group:** governance controls

See [00 — Watching a case live](00-watching-a-case-live.md) first.

## What this shows

The return policy is not buried in code. It is a real, versioned document an admin can
edit in the dashboard. The very next case is judged against the new wording, while a case
decided earlier still shows the exact older version it was judged against.

## The situation

A customer returns an item they bought 40 days ago, "changed my mind". The shop's
policy says returns are accepted within 30 days. An admin then widens the window to 45 days
and the identical case is submitted again.

## Walkthrough

1. **As a customer**, open an order that is about 40 days old (for a live demo, ask an admin
   to backdate one order). Go to **My orders** → the order → **Return this**, choose
   *no longer needed*, and **Submit return**.
2. **As an admin** (`admin1@returnguard.local` / `admin1`), open **Policy**. Find the
   **return-window** document and change "within 30 days" to "within 45 days". Click
   **Save new version + re-embed**. Wait about 20 seconds for the new wording to be indexed.
3. **As a different customer**, submit the same kind of return again (a 40-day-old order,
   same reason).
4. **As a reviewer**, open both cases side by side.

## What happens behind the scenes

Real output from a live run:

| | Before the edit | After the edit |
|---|---|---|
| **Policy version used** | 1 | 2 |
| **policy agent** | `eligible: "no"` — *"outside the 30‑day standard return window (40 > 30)"* | *"the order is 40 days old, which is within the 45‑day standard return window"* |
| **decision** | **deny**, confidence 0.99 | **escalate**, confidence 0.86 |
| **GovernanceGate** | escalate — *"auto-deny is never final; routed for human confirmation"* | escalate — critic veto |

The second case still went to a human, but for a different reason (the photo similarity was low),
not because of the return window. The policy change is what removed the window objection.
Re-opening the first case afterwards still shows policy version **1** and its original
30-day reasoning. It was never rewritten.

## Watch it live

- **Live Trace → `rag` event:** shows which policy document the Policy agent retrieved.
- **Case detail → Agent reasoning → policy:** the output records the `policy_version` it used.
- **Audit trail:** the edit is a real `edit_policy` entry with the admin's identity and the new
  version number.
- Afterwards an admin should edit the wording back. That creates version 3 (the original
  text) rather than deleting anything.

## Why it matters

A policy change in a business is a real event. Because the version is stored with every
decision, "why did we deny this last month?" always has a precise answer, even after the
policy has since changed.
