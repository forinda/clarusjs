---
'clarusjs': patch
---

A state written and written back before its readers look (`a = 1; a = 0` in one handler or `batch()`) no longer runs the effects and template parts reading it (#885 C8). Before, they ran with the same value they already showed. Each effect and derived value now remembers the value it last read from each state: about 32 B more memory per effect, and 37 B gzip of runtime.
