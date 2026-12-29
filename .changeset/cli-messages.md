---
"clarusjs": patch
---

Smaller `clarusjs check` messages (#2028): `check` on a folder that doesn't exist says so (it made the folder before); `check --fix`'s help names the `<div>` it wraps several roots in; the context warning names a component by its tag as written (`<menu-item>`, not `<menuItem>`); and a `components.dirs` folder outside `src/`, which names no component, is reported by `check` and the build.
