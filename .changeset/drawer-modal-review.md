---
'@clarusjs/theme-docs': patch
---

The open phone drawer is a modal dialog named "Menu" (`role="dialog"`, `aria-modal="true"`); closed, and from 1024px, it is the "Pages" navigation as before. The sidebar's container is now a `<div role="navigation">` (a `<nav>` can't take the dialog role). Widening the page to the desktop layout with the drawer open closes it and frees the page, and a drawer opened before its island attached is made modal once it does. Opening it moves focus to its close button (the first control in the dialog), also when it was opened before its island attached; Escape still returns focus to ☰.
