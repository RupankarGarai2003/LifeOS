# LIFEOS AI Coach

- Added a dashboard AI Coach that reviews aggregate Todo and Finance data.
- Immediate on-device recommendations work without an external AI key.
- Optional authenticated `/api/coach` endpoint provides deeper AI recommendations when `ANTHROPIC_API_KEY` is configured.
- The endpoint verifies the Firebase ID token and receives aggregate totals/category/task counts only; transaction descriptions and task titles are not sent.
- If the AI provider is not configured or unavailable, the UI keeps the local recommendations and remains usable.

To enable server AI, set `ANTHROPIC_API_KEY` in the deployment environment. `ANTHROPIC_MODEL` is optional.
