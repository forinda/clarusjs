---
"clarusjs": patch
---

`clarusjs serve` checks its port: an empty or misspelt `PORT`, or a `--port` or `port` that isn't a whole number from 0 to 65535, stops it naming the setting, instead of listening on a random port (#2004).
