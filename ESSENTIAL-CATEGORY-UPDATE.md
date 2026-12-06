# Essential expense category

Added `Essential` as a first-class expense category, displayed as `📌 Essential`.

Where it is defined:
- `public/lifeos-logic.js`: `EXPENSE_CATEGORIES` (the source list used by transaction and monthly-budget dropdowns)
- `public/lifeos-app.js`: `OPTION_ICONS` (the shared icon/label renderer)

Also added aliases for older `essential`/`essentials`/`gas` values and a local-classifier rule for cooking gas/LPG. Petrol/diesel remain categorized as Transport by the earlier transport rule.

This is an application-code change; it does not directly write to the live Firestore database.
