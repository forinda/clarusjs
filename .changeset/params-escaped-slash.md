---
'clarusjs': minor
---

A route param holding an escaped slash, backslash or NUL (`/users/a%2Fb`, `%5C`, `%00`) matches no route: pages and endpoints answer 404, and the client router doesn't take the link. Decoded, such a value read as another path (`a/b`), which a file or permission lookup keyed by the param could trust. Escaped spaces and other characters still decode. A link that relied on `%2F` inside a param needs another separator.
