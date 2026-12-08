---
name: Real-fare visual consistency
description: User's visual consistency requirement for real-fare booking screens.
---

The real-fare journey should use the same Avela visual system as demo mode across fare results, traveller entry and review, saved trips, and the reservation summary. For the fictional site's test-only virtual reservation, include deterministic simulated seat, gate, boarding-time, and barcode details, clearly marked as simulated rather than provider facts.

**Why:** The user wants the fictional site to feel realistic during testing while keeping the actual provider quote distinct from the simulated ticket details.

**How to apply:** Reuse Avela's established visual language and shared components on real-fare screens. Keep the fare, route, and flight offer fields sourced from the provider; generate only the boarding-pass styling details for the virtual reservation and retain its local-only boundary.
