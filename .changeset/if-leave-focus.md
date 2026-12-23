---
'clarusjs': minor
---

When an `@if` branch that holds focus goes (a panel's Close button, a step's Next), focus moves to the next focusable element after the block (the new branch's first, else what follows) instead of dropping to `<body>`. With `@transition`, it moves at once, not after the leave, and never into a copy still leaving (#909).
