# Scenario 18 — A burst of returns → the queue grows and drains, nothing is lost

**Route:** unaffected · **Group:** operational

See [00 — Watching a case live](00-watching-a-case-live.md) first.

> **This one needs one operator action.** A real spike cannot come from one person filling
> out a form, so an operator runs the built-in load test, which registers real customers,
> places real orders and submits **20 real returns** with photos, four at a time.
> Everything the system does with them is real: each one goes through the full agent pipeline
> and the paid model calls.

## What this shows

When far more returns arrive than the worker can handle at once, work waits in the queue
instead of crashing or being dropped, and every one is eventually decided.

## Walkthrough

1. The operator starts the load test (about 20 times the normal volume).
2. **As a reviewer**, open the dashboard queue and refresh it for a few minutes. Cases arrive
   in a stream, each showing as **in review** and then **escalated**.
3. Open **Grafana** (http://localhost:3002) and watch the queue and pipeline panels.

## What happens behind the scenes

Real results from a live run of 20 returns:

| Measure | Result |
|---|---|
| Returns submitted | 20 |
| Returns that reached a decision | **20 of 20** |
| Time for the whole burst | 217 seconds |
| Time to decision, typical (p50) | 38.4 seconds |
| Time to decision, slow end (p95) | 52.7 seconds |
| Throughput | about 5.5 decisions per minute |
| Dead-letters caused by the burst | 0 |

While the burst was running, the number of cases waiting or being processed rose from 4 to a
plateau of **8** and stayed there until the worker drained it, then fell to 0. The queue grew;
nothing crashed and nothing was lost. The audit chain still verified afterwards.

Throughput is limited by the number of workers. The load test prints the lever: adding worker
copies increases it.

## A real hiccup worth knowing about

The first attempt at this walkthrough was interrupted when Docker's virtual machine itself
ran out of memory and restarted. Four cases that were mid-processing were left marked **in
review**, and they did not decide themselves. Recovery of such cases happens when the worker
starts, not on a timer. When the worker was restarted (twice, in this run), it detected them
("reclaimed stuck returns: 4"). One finished normally. The other three had by then used up
their three allowed attempts, because the restarts cut their database connections mid-run
("the connection is closed"), so they landed in the permanent dead-letter record and were
**escalated to a human**. Nothing was lost or left silently stuck, but this is the
dead-letter path doing its job, not four clean completions. The 20 burst returns themselves
caused no dead-letters.

## Watch it live

- **Dashboard queue:** the stream of arriving cases.
- **Grafana:** queue and pipeline panels. The *queue waiting too long* alert (`QueueSLABreach`)
  is the real rule this behaviour relates to; this run did not wait for it to fire.

## Why it matters

Demand spikes are normal in retail (a sale, a recall). A good system slows down gracefully
and says how long it will take. A bad one drops work or falls over.
