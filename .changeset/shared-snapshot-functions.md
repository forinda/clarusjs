---
'clarusjs': patch
---

`shared(from(store))` renders on the server when the store's state holds functions, as Zustand's `getState()` does with its actions (#1717). The server still renders from a copy of the store's starting value; functions (and anything else that can't be cloned) are kept by reference, and the data around them is copied.
