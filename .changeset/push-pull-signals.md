---
"clarusjs": minor
---

Signals are push-pull. A `derived()` is computed when made, then only when read and only if something it read has changed; an unchanged value no longer re-runs what reads it. Effects never run inside their own run: what an effect writes runs right after it. This fixes a derived read inside `batch()` returning a stale value, an effect reading two derived values of one state seeing them disagree, and a derived nothing reads recomputing on every write.

Code inside a `derived()` that has side effects now runs when the value is read, not on every change. Move side effects into an `effect()`.
