---
'@clarusjs/devtools': minor
---

The endpoint runner sends form bodies: a handler with `files` opens on a form with a file picker per field and its body schema's other fields as text, and any endpoint can be switched from JSON to a form, with fields added or removed. The copied request builds the `FormData` (fetch) or uses `-F` and `--form-string` (curl).
