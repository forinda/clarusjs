---
'clarusjs': minor
---

List transitions (`@transition` around `@for`):

- A row that moves keeps its own inline `transform` and `transition-duration`: FLIP's inverse translate goes before the row's transform, and both come back as the move plays. Before, they were wiped after the first move (#911).
- A row entering gets `--cl-enter`, its place among the rows entering in that update (0, 1, 2…), for staggers: `transition-delay: calc(var(--cl-enter) * 40ms)`. A delay from `$index` held a row added to the end of a long list back by the whole list (#912).
