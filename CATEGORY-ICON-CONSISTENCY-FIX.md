# Category icon consistency fix

- Monthly Budget category dropdown now uses the same shared `opts()` renderer as Add Transaction.
- The Add Transaction category dropdown retains icons after switching between Expense and Income.
- Edit Transaction category dropdown continues to use the shared renderer.
- Budget cards, transaction rows, and expense donut legend display the same category icon labels.
- Added a sparkle icon to Auto (AI) and icons for Income/Expense option labels.

Validation: `node --check` passed for `public/lifeos-app.js` and `public/lifeos-logic.js`; targeted checks confirmed all category dropdown paths use the shared renderer.
