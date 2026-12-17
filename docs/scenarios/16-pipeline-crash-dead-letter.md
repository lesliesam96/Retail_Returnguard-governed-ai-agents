# Scenario 16 — A case crashes the pipeline three times → dead-letter → auto-escalate

**Route:** escalate · **Group:** operational

See [00 — Watching a case live](00-watching-a-case-live.md) first.

> **This one needs one operator action.** A real crash cannot be caused by filling out a
> customer form correctly, so an operator has to make something genuinely break. The
> worker has a documented switch that makes it raise a real exception right after it picks up a
> case. The repeat-failure handling that follows is the real production path, not a
> simulation. Ask whoever runs the demo to switch it on before you start and off afterwards.

## What this shows

If a case's processing crashes outright, the system tries a bounded number of times
(three), then writes a permanent, visible "failed" record and hands the case to a human.
It never retries forever and never silently drops the case.

## Walkthrough

1. The operator turns the crash switch on for the worker.
2. **As a customer**, submit any return with a photo.
3. **As a reviewer**, open the queue. Within a couple of minutes the case appears as
   **escalated**, with no agent decision attached (there is nothing for the agents to
   propose when processing itself failed).
4. Open the case and its **Live trace**.
5. The operator turns the crash switch off again.

## What happens behind the scenes

Real events from a live run, in order:

| Event | Detail |
|---|---|
| `pipeline_start` | try 1 |
| `error` | *"RuntimeError: forced pipeline error"* |
| `pipeline_start`, `error` | try 2, same error |
| `pipeline_start`, `error` | try 3, same error |
| `dead_letter` | `attempts: 3` |

The `dead_letter` table now holds a permanent row: the case, **3** attempts, and the last
error text. The case's status is **escalated** and its agent decision is empty. Nobody had to
notice anything was missing: the queue entry appeared on its own.

## Watch it live

- **Live Trace:** three `pipeline_start` / `error` pairs, then one `dead_letter`.
- **Alert rules** (`infra/prometheus/alerts.yml`): the pipeline-error alert is the real rule
  this behaviour relates to. This walkthrough did not wait for it to fire.

## Why it matters

Production systems fail. The difference between a good one and a bad one is whether a
failure is loud and bounded (three tries, then a human) or silent and endless.
