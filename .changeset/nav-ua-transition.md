---
'clarusjs': patch
---

With `viewTransitions()`, a page change the browser already animated (a swipe back on iOS or Android: `NavigateEvent.hasUAVisualTransition`) runs without a view transition, so it no longer plays twice. The page still swaps as before.
