---
'@clarusjs/devtools': minor
---

The panel remembers which tab is shown and which route is selected across page reloads. A full page load reloads the panel, which used to reset it to the Page tab. Both are kept in sessionStorage, so they last for this browser tab only.
