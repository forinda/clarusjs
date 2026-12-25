---
'clarusjs': minor
---

A `classMerge` option on the Vite plugin (#825 P6): a module path whose default export merges the class a parent passes to a component with the class of its top-level elements, `(own, passed) => string`, such as tailwind-merge's `twMerge`. It runs when the server renders (and at prerender), so the merger never reaches the browser; a block an island renders again in the browser joins the classes as written. The styles guide also shows the no-code alternative, a cascade layer for a component's own rules.
