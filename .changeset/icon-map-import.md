---
'clarusjs': minor
'@clarusjs/language-server': patch
---

An `<icon [map]>` can name a map imported from a module, from a component's `<script>` or with `@import` (#2135): `@import { STATUS } from '~/status-icons'` then `<icon [name]="status" [map]="STATUS" />`. The map is an `export const` of an object literal (`as const` and `satisfies` are fine). It is read from the module's text when the site builds and never run, so it costs no JavaScript and a component without state stays HTML. Several components can share one map.

- `clarusjs check` types `[name]` against the imported map's keys, and the editor reads the map too, unsaved edits included.
- In dev, editing the map module draws the new icons.
- New: `iconModule(specifier, fromFile, aliases?)` from `clarusjs/icons`, the compiler's `iconModule` option, and a fifth `iconModule` parameter to `checkIcons()`.
- `clarusjs check`'s `views.d.ts` now declares an `@import`ed value that an `@input` type names with `typeof` (`@input status: keyof typeof STATUS`), as it already did for a script's imports.
