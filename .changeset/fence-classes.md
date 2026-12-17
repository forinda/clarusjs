---
'@clarusjs/content': minor
---

A fenced code block takes classes in its info string (#1191): ` ```text {.error} ` renders `<div class="code-block language-text error">`, so a site can style kinds of output apart with CSS only. Several work (`{.error .wide}`), in braces of their own next to `{1,3}` line highlights.
