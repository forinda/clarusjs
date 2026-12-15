---
'clarusjs': patch
---

A prop whose name isn't an identifier (`defProps<{ 'data-x': string }>()`) now works when read as `props['data-x']`, on the server, in the island and in `clarusjs check`, and its default can be given with a quoted key (`() => ({ 'data-x': 'v' })`) (#1474). A parent's `data-x="…"` already reached such a prop. `@input data-x` (or a destructured `'data-x'`) is an error saying to read it as `props['data-x']` from `defProps<T>()`, instead of "unknown or malformed directive". In `clarusjs check`, an error on a quoted prop written on a component's tag (`[aria-note]="…"`) is now placed at the attribute.
