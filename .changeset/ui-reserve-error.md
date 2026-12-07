---
'@clarusjs/ui': minor
---

`data-reserve-error` on a field, or on the form around it, keeps a line for each field's error (#780): showing or clearing it moves nothing below, so a press on the button under a field (a stepped form's "Next") isn't lost when the field's error appears as it is left. One line: a longer message ends in an ellipsis on screen and is still read out whole.
