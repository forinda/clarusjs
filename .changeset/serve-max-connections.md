---
'clarusjs': minor
---

`clarusjs serve` and `serve()` read `MAX_CONNECTIONS`: the most connections open at once, for a server with no proxy in front to limit them. Node closes the ones past it. There is no limit by default, and a value that isn't a whole number of 1 or more stops the server at start.
