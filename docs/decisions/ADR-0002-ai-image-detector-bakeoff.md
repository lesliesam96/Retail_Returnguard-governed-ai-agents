# ADR-0002 — AI-image detector chosen by empirical bake-off

**Status:** accepted

**Context.** The design (docs/DESIGN.md) forbids choosing the detector in advance; it must be picked
from a real labeled sample.

**Decision.** `ml/detector_bakeoff/run.py` scored three candidates on 6 real and 6
AI-generated images. Committed results (`bakeoff_results.json`):

| Detector | accuracy@0.5 | separation |
|---|---|---|
| Organika/sdxl-detector | 0.75 | 0.487 |
| umm-maybe/AI-image-detector | 0.50 | 0.061 |
| **haywoodsloan/ai-image-detector-deploy** | **0.917** | **0.818** |

The last one is used. Its score is a *signal* to the Decision agent, never a lone denial.

**Consequences.** Sample is small (12 images); the result is evidence, not a benchmark.
Re-run the bake-off if the detector is swapped.
