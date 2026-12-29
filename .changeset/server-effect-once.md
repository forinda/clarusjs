---
"clarusjs": patch
---

An `effect()` a server render makes runs once, as documented, and is stopped at once: its cleanup runs and it no longer stays subscribed to a store it read, so a later write outside the request (a timer, a webhook) doesn't re-run one per past request (#1894).
