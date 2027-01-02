---
"clarusjs": minor
---

`render()` from `clarusjs/testing` types `props` (and `rerender()`'s) by the component's render, so a wrong or unknown prop is a `clarusjs check` error, as the testing guide said it was. A test that passed such a prop now fails the check (#2199).
