---
"clarusjs": patch
---

`clarusjs/forms`: the browser's Back or Forward to one multi-step form's step no longer moves focus out of another form's steps; focus on a step element itself (`tabindex="-1"`) moves to the step it lands on (#858, #1512 review).
