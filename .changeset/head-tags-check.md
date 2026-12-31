---
'clarusjs': patch
---

`head.tags` in the wrong shape (an object instead of `['meta', { … }]`) is now a config error naming the entry, such as `head.tags[0]`, instead of every request failing with "object is not iterable" (#2116). `clarusjs check` reports an option the plugin refuses on the config file, located, instead of crashing with a stack.
