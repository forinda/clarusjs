---
"clarusjs": patch
---

`@transition`: the 5-second cap on an enter or leave counts from its start, so a leave ends even while frames don't run (a hidden tab) and `out-in` still inserts the next branch; an `in-out` copy removed before its turn to leave runs no leave hooks; and a `@for` row's `--cl-enter` stagger index is removed from its inline style once it has entered (#1934).
