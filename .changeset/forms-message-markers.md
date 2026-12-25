---
'clarusjs': patch
---

A field component inside an `[engine]` form attaches when it comes after the form (`attach="interaction"`, or a slower script): writing a message no longer removes the markers of a `{{ }}` inside the message element, so the field's island finds its holes. The message goes between them (#1827).
