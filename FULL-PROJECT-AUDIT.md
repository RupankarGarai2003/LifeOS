# LIFEOS full-project data consistency audit

## Fixes in this pass

- Added canonical category normalization for expense, income, and Todo categories.
- Normalized transaction type aliases (`debit`/`spend` -> `expense`, `credit`/`earning` -> `income`) before totals and reports.
- Fixed transport spelling aliases (`Transport`, `Transportation`, `Transportaion`, `Transportion`) to a single `Transport` key.
- Normalized legacy category aliases such as `Grocery`, `Paycheck`, and `Office`.
- Merged legacy `budgets[]` into the current month's `settings.monthlyBudgets` even when newer monthly budgets already exist; canonical aliases are merged without adding duplicate limits.
- Normalized legacy task status, priority, recurrence casing, and category values. Completed tasks without `completedAt` use their valid due date so they remain visible in Done history.
- Validated calendar dates rather than accepting date-shaped but impossible dates (for example, 2026-02-31).
- Rejected invalid transaction types, non-finite/non-positive amounts, and invalid transaction dates during state normalization and form submission.
- Added type-specific category choices to the Add Transaction dialog (income categories for income; expense categories for expenses).
- Grouped expense analytics and budget totals by canonical category so aliases cannot split a category across charts or budget calculations.
- Canonicalized category totals in monthly CSV exports while preserving the original category value on each transaction row.
- Added safe currency validation with INR fallback to prevent invalid stored currency codes from breaking money formatting.
- Added amount/date validation when editing transactions and validated export month values.
- Ensured AI category responses are validated against the selected record type so an expense category cannot become a Todo or income category.
- Cleared the AI request timeout when the request fails.

## Compatibility notes

- Existing Firestore shape remains `users/{uid}.data` with `settings`, `tasks`, and `transactions`.
- Existing monthly budgets in `settings.monthlyBudgets` are retained.
- Legacy un-dated `budgets[]` are imported into the current month only; older legacy format has no month field, so the original month cannot be inferred.
- Unknown historical category labels are preserved rather than silently renamed. Known aliases are canonicalized.
- This project code normalizes data when the app loads and then syncs the normalized state. It does not directly edit the live Firebase database from this build process.

## Validation performed

- `node --check public/lifeos-app.js`
- `node --check public/lifeos-logic.js`
- Logic tests for category aliases, transaction type aliases, valid/invalid calendar dates, and recurrence date calculations.
- Normalization tests against the supplied legacy data shapes: monthly map + legacy budget array, old task status/casing, transaction type aliases, category aliases, and invalid records.
- ZIP integrity check.

A full Next.js production build was not run because project dependencies are not installed in this environment.
