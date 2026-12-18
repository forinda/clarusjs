---
'clarusjs': minor
---

`clarusjs check` warns (`passed-attr`) at an attribute passed to a component that is dropped today: the component's root writes the same attribute itself (`<Btn type="submit">` on a root with `type="button"`), or the root has its own `[...]` spread, which takes no passed attributes. From the next breaking minor the passed attribute is kept: after the root's spread, and over the root's own value. `class`, `style`, ARIA id lists and declared inputs aren't affected.
