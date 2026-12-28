---
"clarusjs": minor
"@clarusjs/language-server": minor
"@clarusjs/content": patch
---

`defAttrs()` takes every name a parent writes that isn't a prop, and any type.

- **Every name passes.** `defAttrs<'input'>()` and `defAttrs()` now take every name on the parent's tag that the component doesn't declare as a prop, attribute values only (a string, a number, a boolean; `style` may be an object). Before, only the names that tag took passed, and `defAttrs()` alone took only the usual names (`id`, `role`, `tabindex`, `hidden`, `lang`, `dir`, `style`, `data-*` and `aria-*`). An object or a function is never an attribute: declare it as a prop. A spread on the tag splits the same way, key by key. Every name comes only from a parent's tag: a component loader's data never becomes an attribute, nor what a layout gets from its page; a page's own route data passes only by the usual names, as before.
- **Any type.** The type argument is for `clarusjs check` only, and may be a tag (now any element, `defAttrs<'marquee'>()` included), an element type (`HTMLInputElement`), or your own type, written there, as an alias or imported: `defAttrs<HTMLInputElement & { subs: number }>()`. It types the parent's tag (a required member is required there) and the variable inside the component.
- **`@attrs`**, the form without a script: `@attrs input` (or a type, or nothing), placed with `[...]="$attrs"`. The component stays stateless.
- **In an island,** the attributes follow a parent that re-renders it with new ones, in the template and in the script.
- The language server completes and highlights `@attrs`, and blanks it in the HTML view; `@clarusjs/content`'s `.tscl` highlighting knows it too.

**Upgrading:** a component with `defAttrs()` that relied on a name not passing now receives it where it spreads `attrs`. Declare that name as a prop to keep it off the element.
