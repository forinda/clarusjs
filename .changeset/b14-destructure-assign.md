---
'clarusjs': minor
---

A destructuring assignment to states works (#883 C2): `[a, b] = [b, a]` swaps them, and `({ name, age } = profile)` or `[first, ...rest] = list` sets each state the pattern names, in a script function or an event handler, keeping the assignment's value. It used to fail to compile with "Assigning to rvalue". A default inside the pattern sees the states the pattern has already assigned, as in JavaScript and the server's render (`({ a, c = a } = p)` gives `c` the new `a`).
