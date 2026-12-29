---
"clarusjs": patch
---

A `verbatim` element ends at its closing tag in any case and with space before the `>` (`</code\n  >`, as Prettier may lay it out). Before, only the exact `</code>` ended it, so formatting a file could turn the markup after a code sample into text, or fail to parse a valid file (#2020).
