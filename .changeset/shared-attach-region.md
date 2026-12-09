---
'clarusjs': patch
---

When an island attaches and a child component it renders would come out differently in the browser than on the server (for example, a `shared()` store seeded from the URL hash before attach), the child is now updated at attach. Before, it kept the server's HTML until the next change. Text holes and `@if` already did this. It is matched to the browser's render in place (text set, text nodes added or removed, an element of another tag replaced), so a field typed into before attach, an element clicked before attach and an island nested in it keep their DOM and state. Attributes stay the server's until the next change. A child inside an `<svg>` keeps SVG elements: the browser's render is parsed as SVG there, as `@if` and `@for` content is.
