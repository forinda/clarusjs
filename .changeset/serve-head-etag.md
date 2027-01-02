---
"clarusjs": patch
---

`clarusjs serve` compression: a HEAD request says `Content-Encoding` as GET does when the answer's length isn't known (it said nothing), and a strong ETag is made weak on a compressed answer, so the gzip and identity bodies no longer share one strong validator (#2230).
