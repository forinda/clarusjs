---
'clarusjs': patch
---

A `@for` row added in the browser that holds a component providing context to its slot content (a menu, and the trigger and items in it reading `menu`) renders and wires as a server-rendered row does. Before, the row's parts threw "reads context "menu", which no component around it provides", and the row stayed at the end of the list (#1783).
