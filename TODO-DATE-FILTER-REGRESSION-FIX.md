# Todo date-filter regression fix

## Root cause
The Due list had duplicated selection logic in the Todo renderer and the bulk-selection resolver. Both used `selectedDate >= today ? allIncompleteTasks : tasksDueExactlyOnSelectedDate`. That caused tomorrow's tasks to appear in today's list and caused Select All / bulk delete to target the same incorrect set.

## Fix
- Added the shared pure helper `selectDueTasks(tasks, selectedDate, currentDate)` in `public/lifeos-logic.js`.
- Past dates show incomplete tasks scheduled on that exact date.
- Today shows overdue tasks, tasks due today, and undated tasks; it never shows future-dated tasks.
- Future dates show overdue tasks plus tasks due on or before the selected date; later tasks remain hidden.
- Completed tasks are excluded from Due and remain in the Done tab by completion date.
- The Todo list, Due count, Dashboard's Today priorities, progress calculation, and bulk-selection resolver now share this date-aware rule where applicable.
- Date navigation rejects invalid calendar dates rather than accepting regex-shaped impossible dates.

## Regression tests
Run `npm run test:logic`.

Tests cover: all-today-complete -> zero today tasks; tomorrow tasks excluded from today; tomorrow view includes tomorrow plus overdue; past-date exact matching; invalid date rejection.

## Validation limits
JavaScript syntax and focused regression tests were run. A full Next.js production build and live Firebase integration test were not run because this archive does not include installed dependencies or Firebase credentials. No live Firestore documents were modified.
