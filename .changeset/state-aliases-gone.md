---
"@clarusjs/ui-primitives": minor
---

**Breaking:** `enter()` and `exit()`, the autocomplete and the navigation menu no longer write the `data-open` and `data-closed` aliases (#910). They say their state as `data-state="open"` or `"closed"`, as they have since 0.7. Move `[data-open]` selectors to `[data-state='open']` and `[data-closed]` to `[data-state='closed']`. `@clarusjs/ui`'s stylesheet already selects on `data-state`.
