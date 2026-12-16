---
'clarusjs': patch
---

`clarusjs check` reports an event a component doesn't send by name (#833): `<star-rating (rtae)="…" />` gives `"rtae" is not an event of <star-rating>: close, rate, value-change` (or `…, which sends none`), instead of TypeScript's union of about 90 DOM event names. A near miss (`(clsoe)`) gets the same message, and every event is named however many the component has, an escaped one (`say"hi`) as declared. A DOM event bubbling from what the component renders is still accepted.
