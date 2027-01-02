---
"clarusjs": minor
---

`render()`, `renderDocument()` and `renderText()` from `clarusjs/views` take a view's root attributes in their props (`id`, `class`, `role`, `data-*`, `aria-*`), as the runtime and a component's direct render do: `.clarusjs/views.d.ts` typed the inputs only, so `{ id: 'a' }` was TS2353 (#2234). The props may be left out when the view requires none: `render('emails/doc')` was TS2554 (#2235). New type: `ViewArgs<N>`.
