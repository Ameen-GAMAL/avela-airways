---
name: FAQ response caching
description: Chosen direction for caching recurring Ask Avela FAQ answers.
---

Use a small, deterministic allowlist of FAQ intents for the first version of Ask Avela response caching. Known paraphrases should map to the same canonical FAQ ID without an extra model call. Ambiguous, contextual, fare, weather, and reservation-flow questions should continue through the existing assistant path.

**Why:** The user preferred a deterministic FAQ allowlist to avoid extra model cost and keep cached answers predictable.

**How to apply:** Add curated FAQ intents and safe phrase variants; only confident standalone matches may use the FAQ cache.
