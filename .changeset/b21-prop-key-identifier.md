---
'clarusjs': patch
---

An `@input` whose name can't be a JavaScript variable (a reserved word such as `class`) is now a compile error at the name, saying what to write instead. It used to compile to invalid JavaScript (`const { class } = __cl_props`) (#830).
