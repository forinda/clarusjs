---
"clarusjs": patch
---

`vite preview` serves a page whose param holds a `%XX` sequence (an `entries()` value such as `a%20b`) instead of a 404 (#2014).
