---
"clarusjs": minor
---

**Breaking:** an attribute a parent passes to a component now wins over the one the component's root writes itself, and is added after the root's own `[...]` (#830 P3/P4, #825). `<card role="note">` on a root written `role="region"` renders `role="note"`; a passed `null` or `false` removes it. Before, the root's own won and the passed one was dropped, which `clarusjs check` warned about (`passed-attr`, now gone).

This covers the names a parent can pass: `id`, `role`, `tabindex`, `hidden`, `lang`, `dir`, `data-*`, `aria-*`, and an `@extends` component's element attributes (`type` on an `@extends button`). `class`, `style` and ARIA id lists still merge. An island whose root binds one of them itself carries the passed value to the browser (in its props, as `__cl_attrs`), so its binding doesn't overwrite it. A root with its own `[...]` still takes no passed `style`.

To keep a root's own value, don't pass that attribute, or declare it as an input.
