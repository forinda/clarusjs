---
"clarusjs": patch
---

`@empty` inside `@transition` no longer jumps (#912): when a list is cleared, it goes above the rows still leaving instead of below them, so it stays put once they're gone.
