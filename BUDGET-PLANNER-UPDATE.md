# LIFEOS Monthly Budget Planner

- Added monthly budgets per expense category on the Finance page.
- Budget amounts are saved under `settings.monthlyBudgets` and sync with the user's existing Firebase document through the existing save flow.
- Shows total planned budget, spending in budgeted categories, remaining/over-budget amount, and category-level progress bars.
- Allows creating/updating a category limit and removing a limit with confirmation.
- Budgets are scoped to the month selected in Finance; changing the selected month shows that month's limits.
- Existing transaction records and monthly transaction-only CSV export are unchanged.
