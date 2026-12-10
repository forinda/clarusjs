---
'@clarusjs/ui-primitives': minor
---

New behaviour: `calendarGrid(grid, { focus, onFocus, firstDay, min, max })` (#1215), the keys of a month of days
(WAI-ARIA's date grid): ← → a day (swapped right to left), ↑ ↓ a week, PageUp / PageDown a month (with Shift a year),
Home / End the week's first and last day, kept within `min` and `max`. `onFocus(day)` has the app show that day; then
its cell (`data-date="YYYY-MM-DD"`) gets focus. With it, `addDays` and `addMonths` for 'YYYY-MM-DD' strings, in UTC.
Not in the index: import `@clarusjs/ui-primitives/calendar-grid.js` (677 B gzip; the index is unchanged).
