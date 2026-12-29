---
"clarusjs": patch
---

A static `value="a&amp;b"` on a bound option, checkbox or radio is compared and written decoded (`a&b`), as the browser reads it: the server selects and checks it for state `'a&b'`, and picking it no longer writes `"a&amp;b"` (#1905).
