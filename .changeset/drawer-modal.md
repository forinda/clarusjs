---
'@clarusjs/theme-docs': patch
---

The phone drawer (below 1024px) is modal: while it is open the rest of the page is inert, so Tab and assistive tech stay in it. Escape, a click outside and the close button still close it, and focus goes back to the menu button (#916).
