# Quick-create UI update

- Added persistent top-bar buttons for `+ Transaction` and `+ Task`.
- Both buttons open a modal form instead of navigating to the corresponding page.
- Modal forms show a review step with explicit `Confirm & add` actions and Cancel controls.
- Removed the inline task and transaction creation forms from their pages to avoid duplicate entry points.
- New tasks inherit the currently selected Todo date; new transactions inherit the currently selected Finance date.
- Existing task/transaction submit handlers, AI categorization, recurrence behavior, Firebase sync, and undo notifications are retained.
