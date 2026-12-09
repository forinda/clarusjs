---
'clarusjs': patch
---

When an island attaches and a child component it renders would come out differently in the browser than on the server (for example, a `shared()` store seeded from the URL hash before attach), the child is now updated at attach. Before, it kept the server's HTML until the next change. Text holes and `@if` already did this.
