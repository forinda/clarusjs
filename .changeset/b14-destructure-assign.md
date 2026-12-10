---
'clarusjs': minor
---

A destructuring assignment to states works (#883 C2): `[a, b] = [b, a]` swaps them, and `({ name, age } = profile)` or `[first, ...rest] = list` sets each state the pattern names, in a script function or an event handler, keeping the assignment's value. It used to fail to compile with "Assigning to rvalue". A default inside the pattern sees the states the pattern has already assigned, as in JavaScript and the server's render (`({ a, c = a } = p)` gives `c` the new `a`). A pattern that awaits or yields (`({ a = await x } = p)`) is a located error saying to await the value first. If a target throws partway, the states assigned before it keep their new values, as in JavaScript.
