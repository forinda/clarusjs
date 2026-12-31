---
'clarusjs': patch
---

A form field or query parameter sent once, where the endpoint's schema declares an array, is a one-item array instead of a string the schema refuses: a list of checkboxes with one box ticked no longer answers 400 (#2128). Two or more values were already an array. JSON bodies are taken as sent, and a schema with no JSON Schema, or a union of a string and an array, gets the value as sent.
