---
'clarusjs': patch
---

A spinner or other infinite animation inside a `@transition` branch no longer holds its enter or leave for 5 seconds (#909). Infinite animations are no longer waited for; the branch's own finite animations still are.
