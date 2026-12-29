---
"clarusjs": patch
---

`@transition`: an `onEnter` or `onLeave` hook that throws is reported and the enter or leave still ends: its classes come off and `onAfterEnter`/`onAfterLeave` run, instead of `-enter-active` and `-enter-to` staying on the element (#1933).
