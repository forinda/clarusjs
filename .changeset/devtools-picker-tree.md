---
'@clarusjs/devtools': minor
---

Devtools in the page (#1651, #1652): a draggable button (or Alt+Shift+D) opens a drawer with the components and islands on the page as a tree. Islands show their attach mode, status, props, server state, live state and their size in the last build. **Pick** names the component under the pointer, selects it on click, and opens its file in the editor on Alt-click. It is read from the page's HTML alone, in a shadow root, with no change to the runtime.
