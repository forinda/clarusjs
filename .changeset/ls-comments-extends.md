---
"@clarusjs/language-server": patch
---

Semantic tokens no longer colour `{{ }}` or `@if` inside an HTML comment, which the compiler copies as text (#2065).
