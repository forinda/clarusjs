---
'clarusjs': patch
---

`@transition` with a `duration`, under reduced motion: the element's enter and leave classes aren't added either, so its CSS animation no longer starts and gets cut off midway (it was removed at once, mid-animation). A CSS-only transition is still left to your stylesheet (#909).
