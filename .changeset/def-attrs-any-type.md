---
"clarusjs": minor
"@clarusjs/language-server": minor
---

`defAttrs()` takes every name a parent writes that isn't a prop, and any type.

- **Every name passes.** `defAttrs<'input'>()` and `defAttrs()` now take every name on the parent's tag that the component doesn't declare as a prop, attribute values only (a string, a number, a boolean; `style` may be an object). Before, only the names that tag took passed, and `defAttrs()` alone took only `id`, `role`, `data-*` and `aria-*`. An object or a function is never an attribute: declare it as a prop. A spread on the tag splits the same way, key by key. A component loader's data and a page's route data never become attributes.
- **Any type.** The type argument is for `clarusjs check` only, and may be a tag (now any element, `defAttrs<'marquee'>()` included), an element type (`HTMLInputElement`), or your own type, written there, as an alias or imported: `defAttrs<HTMLInputElement & { subs: number }>()`. It types the parent's tag (a required member is required there) and the variable inside the component.
- **`@attrs`**, the form without a script: `@attrs input` (or a type, or nothing), placed with `[...]="$attrs"`. The component stays stateless.
- **In an island,** the attributes follow a parent that re-renders it with new ones, in the template and in the script.
- The language server completes and highlights `@attrs`, and blanks it in the HTML view.

**Upgrading:** a component with `defAttrs()` that relied on a name not passing now receives it where it spreads `attrs`. Declare that name as a prop to keep it off the element.
