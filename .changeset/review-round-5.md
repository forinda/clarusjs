---
"clarusjs": patch
---

Fixes from review: an effect whose `derived()` throws while it runs still depends on it, so fixing the input runs the effect again; a `for` loop's initializer counts as running on both sides when state resumes, even when its condition is a browser check; and a name a block declares for itself (`{ let n = 0; n++ }`) is no longer taken as a write to a top-level state of the same name.
