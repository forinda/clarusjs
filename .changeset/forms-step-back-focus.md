---
'clarusjs': patch
---

`clarusjs/forms`: the browser's Back or Forward between steps no longer drops focus to `<body>`. When focus was in the step being hidden (or already on `<body>`), the step it lands on gets focus as `go()` gives it: its legend or heading, else its first control (#858).
