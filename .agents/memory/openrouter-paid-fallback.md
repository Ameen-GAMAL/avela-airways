---
name: OpenRouter paid fallback
description: User-set conditions for when the assistant may use paid OpenRouter models.
---

Paid OpenRouter models are a last resort: only use one after eligible free models fail or are unavailable, and never for a FAQ cache hit. Keep total spending at or below $100; fail closed unless the API key reports a non-resetting limit no higher than $100 and enough remaining budget.

**Why:** The user authorized at most $100 in total OpenRouter spending and wants paid requests only when free models cannot answer an uncached question.

**How to apply:** Keep deterministic FAQ cache lookup ahead of model calls, exhaust free-model fallback first, and verify the key limit before every paid completion, including follow-up completions after tools.
