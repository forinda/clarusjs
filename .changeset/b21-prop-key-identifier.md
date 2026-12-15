---
'clarusjs': patch
---

A prop that can't be a JavaScript name (`defProps<{ 'data-x': string }>()` or `'x=1'`, or a reserved word such as `class` in `@input`) is now a compile error at the name, saying what to write instead. It used to compile to invalid JavaScript (`const { data-x } = __cl_props`) (#830).
