---
'clarusjs': patch
---

A component whose root is a `<fragment>` or a lone `<slot />` gets a message that says what's wrong, that it renders no element, instead of "wrap these in one" (#2099). Still `CL0049`; the compiler and the `one-root` lint rule say it alike. Several roots keep their message.
