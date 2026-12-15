---
'@clarusjs/editor': minor
'@clarusjs/ui': patch
---

Suggestion options hold more than a label (#1145): `suggestion({ render(item, li) })` fills each option (the behaviour keeps its id, role and `aria-selected`), and by default an item's `hint` shows as `data-part="suggestion-hint"` and items with the same `group` come under a `data-part="suggestion-group"` heading (`role="presentation"`). `<editor-suggestions>` passes `hint` and `group` on from its commands and search answers.
 `@clarusjs/ui` styles the hint and the group heading.
