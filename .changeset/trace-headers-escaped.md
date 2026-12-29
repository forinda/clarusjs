---
"clarusjs": patch
"@clarusjs/devtools": patch
---

In dev, a page whose file name has characters beyond Latin-1 (an emoji) is served: the request trace's `Server-Timing` and `X-Clarusjs-Answered-By` headers write file names escaped, instead of the answer failing with a 500 (#2010). The devtools panel reads those names back as they are.
