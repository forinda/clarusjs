---
"clarusjs": patch
---

A falsy value bound to one of HTML's boolean attributes (`disabled`, `hidden`, `open`, `checked`, `required`, `inert` and the rest) now removes it, as in Vue: `[disabled]="selected.length"` with nothing selected rendered `disabled="0"`, which disables the button. `''` keeps the attribute on (as `disabled=""` does), and a string stays its value (`[hidden]="'until-found'"`). Spreads are unchanged.
