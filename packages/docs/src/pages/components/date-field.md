---
title: "Date and time fields"
group: "Components"
order: 18
description: "A date or a time typed in segments, each a spinbutton, in the locale's order and clock; bound as YYYY-MM-DD or HH:MM."
---

# Date and time fields

<p class="td-lead">A date or a time typed in segments (month, day, year; hour, minute), each a spinbutton, in the locale's order with its separators. A typed date with no calendar, for a birth date or a deadline.</p>

**Styled:** [Date and time fields on ui.clarusjs.com](https://ui.clarusjs.com/components/date-field), ready to copy, in plain CSS or Tailwind.

<part-date-field />

```tscl
@import uiDateField from '@clarusjs/ui-primitives/date-field.tscl'
@import uiTimeField from '@clarusjs/ui-primitives/time-field.tscl'

<ui-date-field id="dob" label="Date of birth" name="dob" [(value)]="born" />
<ui-time-field id="start" label="Starts at" name="start" [(value)]="start" />
```

- **`[(value)]`**: `'YYYY-MM-DD'` (`date-field`) or 24-hour `'HH:MM'` (`time-field`; `'HH:MM:SS'` with **`seconds`**) once every segment is filled, `''` until then. **`name`** sends it with a form.
- **`locale`** sets the segments' order and separators, and the 12- or 24-hour clock (`'en-US'` unless given; fixed so the server and the browser agree).
- **`min`** and **`max`** (`'YYYY-MM-DD'`): a date outside them gets `data-invalid`. The day keeps within its month (31 March becomes 30 April).
- **Keyboard:** ↑ ↓ step a segment (wrapping), PageUp and PageDown by ten, Home and End to its ends; digits fill a segment and move on; Backspace clears; ← → and Tab go between segments. On AM/PM, ↑ ↓ switch it, and `a` or `p` set it.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
