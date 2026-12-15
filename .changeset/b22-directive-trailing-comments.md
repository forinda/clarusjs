---
'clarusjs': patch
---

A comment after an `@event` or `@import` line, or several (`/* a */ // b`), is skipped: `@event change: string // note` no longer puts `// note` into the event's type (and `check`'s generated TypeScript), and `@import card from './card.tscl' // note` is no longer a malformed directive. A `//` inside a quoted specifier or string type stays. A `>` in a comment or string inside `@type Name<…>`'s type parameters no longer closes them (#1480).
