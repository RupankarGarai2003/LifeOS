# Todo date navigation layout fix

- Fixed the Today shortcut: it now uses the same full-width shortcut styling as Tomorrow and Next day.
- Added non-shrinking flex sizing, min-content-safe widths, and no-wrap behavior to prevent the Today label overlapping neighboring controls.
- Kept the date picker and previous/next arrow controls intact.
- Added responsive spacing rules for narrow screens.

Validation:
- `node --check public/lifeos-app.js`
- `node --check public/lifeos-logic.js`
- `npm run test:logic` (20 tests passed)

A full Next.js production build and live Firebase integration test were not run in this environment.
