---
"@clarusjs/language-server": patch
---

A `verbatim` element's content is text to the language server, as it is to the compiler: renaming a component, or finding its references, no longer edits or lists a code sample that shows it, and semantic tokens no longer colour template syntax inside one (#2061).
