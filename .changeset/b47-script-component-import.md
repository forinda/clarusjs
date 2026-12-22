---
'clarusjs': minor
---

New: a default import of a `.tscl` file in `<script>` (`import Card from './card.tscl'`) registers the component as `@import Card from './card.tscl'` does, so `<Card>` renders it and `clarusjs check` types its props, where the tag was printed as plain HTML before (#1765).
