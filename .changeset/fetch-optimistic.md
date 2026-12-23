---
'clarusjs': minor
---

New: `action(fn, { optimistic: { key, update } })` in `clarusjs/fetch`. `update(current, input)` changes the cached entry at `key` as the call starts. Once the last edit of that key settles, the key is fetched again, so the server's answer wins. If every edit since the last confirmed value failed, that value comes back instead, with no request. A failure never undoes another edit of the key that is still in flight (#1106).
