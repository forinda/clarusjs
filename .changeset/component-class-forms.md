---
'clarusjs': minor
---

Every class and style form an element takes now works on a component tag too (#825 P1): `class="a {{ tone }}"`, a bound `[class]` (a string, an object or an array), `[class.name]` toggles, `[style]` with `style="…"`, and `[style.prop]` / `[style.--var]`. They fold at the call site into the one class and style the component's top-level element gets, follow an island's state, and `clarusjs check` types them as on an element. They were located errors before; a static `class` still merges at build time. The syntax is an addition.
