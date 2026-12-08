---
"clarusjs": patch
---

`disableremoteplayback` and `disablepictureinpicture` are boolean attributes: a falsy value (`0`, `false`) removes them, as it does `disabled` or `muted`, instead of writing `"0"`.
