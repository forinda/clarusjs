---
"clarusjs": patch
---

An inline script whose text holds `<!--` no longer hides a later `<cl-head>` (or other head work) from the server: comments and script bodies are masked in one pass, in document order (#1956).
