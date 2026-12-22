---
'@clarusjs/ui-primitives': minor
---

`rovingFocus(el, { focusableWhenDisabled: true })` lets the arrow keys move onto `aria-disabled` items, so they can be found and their tooltip read (#1259); `[disabled]` ones still can't take focus. `<toolbar>` turns it on, as WAI-ARIA's toolbar pattern has it. And a group whose items are all `aria-disabled` now keeps its Tab stop on the first item, where before Tab skipped it (`[disabled]` items still can't take focus).
