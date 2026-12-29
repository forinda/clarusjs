---
'@clarusjs/devtools': patch
---

The devtools say when they're loading (#1986): the window shows "Loading the devtools…" until the panel's page has loaded, and the Page, Routes and Requests tabs show a loading row until the dev server's first answer, instead of "No components on this page." or an empty list. A failed load says what failed, with Retry; before, the error was dropped and the tab stayed empty.
