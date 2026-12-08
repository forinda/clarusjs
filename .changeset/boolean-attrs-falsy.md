---
"clarusjs": patch
---

A falsy value bound to one of HTML's boolean attributes (`disabled`, `hidden`, `open`, `checked`, `required`, `inert` and the rest) now removes it, as in Vue: `[disabled]="selected.length"` with nothing selected rendered `disabled="0"`, which disables the button. `''` keeps the attribute on (as `disabled=""` does), and a string stays its value (`[hidden]="'until-found'"`). The same holds for a spread (`[...]`) and for attributes passed to a component's root: `{ disabled: 0 }` leaves it off.
