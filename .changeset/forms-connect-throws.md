---
"clarusjs": patch
---

`clarusjs/forms`: an engine that throws while connecting undoes what it took over (`novalidate`, its submit listeners), so the form keeps working as a plain one, with the browser's own checks and post, instead of every submit being cancelled (#1929).
