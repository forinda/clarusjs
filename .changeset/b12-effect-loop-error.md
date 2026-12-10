---
'clarusjs': patch
---

An effect that keeps re-triggering itself (it writes a signal it reads, every run, or two effects write each other's) now stops with the error "an effect keeps re-triggering itself" instead of a bare `RangeError: Maximum call stack size exceeded` (#885). A chain of effects each writing the next still runs (the limit is a thousand nested runs).
