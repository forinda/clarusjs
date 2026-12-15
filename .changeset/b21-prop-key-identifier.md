---
'clarusjs': patch
---

A prop that can't be a JavaScript name (`defProps<{ 'data-x': string }>()` or `'x=1'`, or a reserved word such as `class`, in `defProps<T>()` or `@input`) is now a compile error at the name, saying to rename it or pass it as an attribute. It used to compile to invalid JavaScript (`const { data-x } = __cl_props`) (#830).
