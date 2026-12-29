---
"@clarusjs/prettier-plugin": patch
---

With `endOfLine: "crlf"` (or `"auto"` on a CRLF file), formatting writes `\r\n` line ends, not `\r\r\n`, and formatting twice gives the same file: text in a `<pre>` no longer gains a `\r` on each run (#2066).
