# Scenario 14 — Reviewer asks the customer a question → the answer re-runs the pipeline

**Route:** varies · **Group:** governance controls

See [00 — Watching a case live](00-watching-a-case-live.md) first.

## What this shows

A reviewer does not have to decide blind. They can ask the customer a specific question.
When the customer answers, the case does not just get a note stuck on it: it genuinely goes
back through the whole agent pipeline, and every agent is shown the question and the answer.

## The situation

A customer says an item is "damaged" and uploads a photo. The system escalates it because
the photo is not a confident match and the account looks moderately risky. A reviewer wants
to know more.

## Walkthrough

1. **As a customer**, submit a return with reason *damaged* and a photo.
2. **As a reviewer** (`reviewer1@returnguard.local` / `reviewer1`), open the case from the
   queue and click **Claim**. In the decision note box, type a question, for example
   *"Which part is damaged, and did it arrive that way or happen during use?"* and click
   **Request info from customer**. The case status changes to **info requested**, and
   the customer gets an email (visible in MailHog at http://localhost:8025).
3. **As the customer**, open **My returns** → the return. A box reads *"The reviewer has a
   question:"* with the question. Type an answer and click
   **Send answer — this re-opens the review**.
4. **As the reviewer**, watch the case's **Live trace**: the pipeline runs again from the top.

## What happens behind the scenes

Real numbers from a live run:

- Before the answer the case had **11** recorded agent runs. After the customer answered it
  had **22**, so the whole pipeline ran a second time, not a note appended.
- Every agent receives the clarification as part of the case facts (the question the
  reviewer asked and the customer's answer).
- In this run the outcome did **not** change: the case escalated again, with a new Decision
  confidence of 0.86 instead of 0.90 and a new Critic veto. An answer does not guarantee a different
  outcome; it gives the agents a real chance to reach one.

One honest note on wording: the plain-English explanation text the system wrote for this case
describes the Critic's objection as "a human reviewer disagreed". That is the Critic **agent**
speaking, not a person. It is a known imprecision in the explanation wording.

## Watch it live

- **Live Trace:** a second `pipeline_start` followed by a full set of `node_start`/`node_end`
  events.
- **Audit trail:** a `request_info` entry from the reviewer.
- **MailHog** (http://localhost:8025): the real email asking the customer the question.

## Why it matters

Escalation should not end in a dead end. Giving a reviewer a way to get facts from the
customer, and giving the system the chance to reconsider with those facts, is what turns
"escalate" into a path forward.
