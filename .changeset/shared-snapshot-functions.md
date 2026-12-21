---
'clarusjs': patch
---

`shared(from(store))` renders on the server when the store's state holds functions, as Zustand's `getState()` does with its actions (#1717). The server still renders from a copy of the store's starting value; functions are kept by reference, and the data around them (plain objects, arrays, Maps and Sets) is copied; any other value that can't be copied is an error naming it.
