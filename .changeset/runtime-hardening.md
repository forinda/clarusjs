---
'clarusjs': patch
---

Island props and state decoded in the browser drop a `__proto__` key, as the server already does, so a decoded object's prototype is always `Object.prototype`; in development the server warns once when it drops one.
In server-rendered HTML, a bound style property's value containing `;`, braces, a comment, an escape, an unpaired quote or parenthesis, or a `url()` the URL check refuses is left out, and a bound declaration string keeps its `;` but not the rest.
When a signal changes, every effect reading it runs even if one of them, or one's cleanup, throws: the first error is rethrown afterwards, and the effect whose cleanup threw keeps working.
