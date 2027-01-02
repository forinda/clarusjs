---
"clarusjs": patch
---

The `attribute-name` lint rule knows SVG's `switch`, `view`, `discard` and `mpath` and MathML Core's elements by name, so a component whose root is one (used inside its parent's `<svg>` or `<math>`) no longer gets "has no attribute" for `systemLanguage`, `mathvariant` and the like (#2213).
