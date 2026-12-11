---
'@clarusjs/editor': patch
---

The shipped parts (`field.tscl`, `count.tscl`, `send.tscl`, `files.tscl`, `suggestions.tscl`, `toolbar.tscl`) type-check in a strict consumer's `tsc --runExternalCode` (#1174): their scripts' locals and parameters are typed, and a test checks every part under `strict` as a consumer would.
