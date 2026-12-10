---
'clarusjs': patch
---

An object or a function passed to a component as an attribute (`<card [data-x]="{ a: 1 }" />`) no longer lands on its root element as `data-x="[object Object]"` (#825): it is skipped, as a spread skips it. A passed `aria-describedby` or `style` that is an object no longer adds `[object Object]` to the root's own value either.
