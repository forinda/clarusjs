---
'@clarusjs/ui-primitives': patch
---

`typeahead()` leaves keys typed in a text field inside the list (an `<input>` filter, a `<textarea>`, an editable region) to that field instead of moving focus, and matches characters outside the Basic Multilingual Plane (`𝒳`, two UTF-16 units) as one character (#2045).
