---
"clarusjs": patch
---

`clarusjs check` warns (`context-provider`) where a page or layout uses a component that reads a string-keyed context without a default (`@context menu: T`, `defContext()`), directly or through the components it renders, and no page, layout or component around that use calls `provide('menu', …)`: the render would fail there (#864). It stays silent where it can't tell: around a component from a package, or a provider with a typed key.
