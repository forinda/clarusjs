---
"clarusjs": patch
---

A tag named like a built-in object key (`<constructor [title]="…">`) binds an attribute instead of failing the build, and `@extends constructor` is reported as an unknown element.

`<select [value]>` picks an option without a `value` by its rendered text when that text has `{{ }}` in it (`<option>{{ label }}</option>`), not only by text written out.

A built client route's shell and its `__data.json` share one `load()` call, so its head and its data describe the same page, and the shell keeps every `<html>` attribute when one has a `>` inside quotes.

A slot placed twice by a stateless component gives each copy of its elements their bound properties, attributes, spreads and `[use]` behaviours, not only the first copy.
