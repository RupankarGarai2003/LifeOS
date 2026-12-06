# Todo count and date navigation fix

- Sidebar Todo badge now uses the same date-aware selector as the current Due tab. It counts overdue + due-today + undated open tasks, and excludes tomorrow/future tasks.
- The Todo date pager now allows moving forward from today and includes Tomorrow and Next day shortcuts.
- Dashboard task metrics now use the same Due selector for dueToday, keeping the AI/task summary aligned with the Todo page.
- Added regression tests for completed-today with future recurring tasks, sidebar badge count, tomorrow/next-day shortcuts, and UI wiring.

Validation: `node --check public/lifeos-logic.js`, `node --check public/lifeos-app.js`, and `node --test tests/*.test.mjs`.
