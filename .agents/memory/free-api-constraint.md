---
name: Free API constraint
description: Cost constraint for Avela Airways external API additions.
---

The user requires “all API's should be free” for Avela Airways. If an AI model fails or is paused, the assistant may fall back only to another currently free model; never use a paid model.

**Why:** The user explicitly specified this when requesting real ticket prices and weather.

**How to apply:** Use free eligible API/model access only, disclose quotas and non-commercial restrictions, and fail closed rather than introducing paid providers, model fallbacks, or overages.
