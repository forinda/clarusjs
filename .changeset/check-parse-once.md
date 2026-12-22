---
'clarusjs': patch
---

`clarusjs check` parses each file once for its own reads (which components are islands, the generated types, `<icon>` names, the view registry, the component walks), sharing the build's read-only parse, instead of up to five times. On the docs site that is 935 parses instead of 2,002, about 0.5 s less parse time (#887).
