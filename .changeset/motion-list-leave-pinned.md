---
"clarusjs": patch
---

`@transition` around `@for`: rows removed together each leave from their own place. A leaving row is pinned where it was (`position: absolute` at its offset and width), so the rows below move up at once instead of the leaving rows collapsing onto one spot. A `.list-leave-active { position: absolute }` rule is no longer needed.
