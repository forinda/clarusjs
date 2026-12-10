---
'clarusjs': patch
---

A misspelt `@for` clause (`trak row.id`) or a `track` with no key is reported at the clause instead of the loop's head, saying what to write. A `@for` (or another block) left unclosed inside an element is reported at the element's closing tag as "the @for block opened at 6:3 is still open, close it with } first", not only "unexpected closing tag </ul>".
