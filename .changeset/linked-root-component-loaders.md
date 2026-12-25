---
'clarusjs': patch
---

A component's loader runs when the project is reached through a symlink or, on Windows, a short path (`C:\Users\RUNNER~1`): the build named the loader by one path and the server looked it up by the other, so the component rendered without its data.
