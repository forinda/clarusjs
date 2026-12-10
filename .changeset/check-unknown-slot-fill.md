---
'clarusjs': patch
---

`clarusjs check` reports a `@slot('name')` fill for a slot the component (or a page's layout) doesn't have, at the fill's name, with the closest slot name: `<card> has no slot "titel": did you mean "title"? (its slots: footer, title)`. Before, check passed it and the render failed at build or request time with no location.
