# LIFEOS full-project audit — follow-up hardening

## Additional issues found and fixed

- Recurring series with a future occurrence could skip missing past occurrences. The recurrence reconciler now fills gaps between the earliest known occurrence and the latest known date/current date, then keeps the next upcoming occurrence. An occurrence completed early also advances the series.
- Legacy recurring tasks without `seriesId` previously received a new random series ID on every normalization. They now derive a stable fallback series ID from their task ID.
- Firebase saves could overlap and an older in-flight save could finish after a newer save. Cloud writes are now serialized and each queued write captures the intended user and data snapshot.
- Firebase account loads/listeners could finish after an account switch. Session sequence checks now ignore stale loads and snapshots.
- A different account's local cache could remain visible while its cloud request was pending or failed. The local workspace is now reset synchronously before the new account UI is unlocked when the owner UID differs.
- Dynamic legacy category labels and record IDs were inserted into HTML without escaping in option lists and data attributes. They are now HTML-escaped.
- Dashboard month-to-date and rolling 7-day totals now use canonical transaction types rather than assuming stored values are already normalized.
- Added `Essential` to the server-side AI classifier's expense category vocabulary so it matches the app's category list.

## Regression coverage

- Due list date boundaries and sidebar count.
- Tomorrow and next-day navigation.
- Recurrence gap backfilling, early completion, and idempotence.
- Expense/income/Todo category aliases and transaction type aliases.
- Invalid date rejection.
- HTML escaping of dynamic option labels and IDs.
- Serialized Firebase writes and stale-session protection.
- Account cache isolation before unlocking the UI.
- Stable legacy recurrence series IDs.
- AI classifier category vocabulary consistency.

## Validation

- `node --check public/lifeos-logic.js` — passed.
- `node --check public/lifeos-app.js` — passed.
- `node --test tests/*.test.mjs` — 18 tests passed.
- ZIP integrity — verified after packaging.
- Full Next.js production build — not verified. `npm ci --ignore-scripts --no-audit --no-fund` timed out in this environment, so dependencies were unavailable for a production build.

## Deployment/data notes

- No live Firebase database was modified by this audit.
- The app normalizes compatible legacy records when loaded and syncs the normalized state through the signed-in account.
- Keep a Firestore export/backup before deploying any data-migration build.
