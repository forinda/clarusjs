---
'clarusjs': minor
---

`<icon [name]="item.icon" [map]="{ overview: 'lucide:layout-dashboard' }" />` (#777): a bound name picks from a map of icons, an object literal or a top-level `const` of the component's script. It compiles to the `@if` chain over static icons, so each icon is still drawn at build time and an island carries only the map's icons. `clarusjs check` types `[name]` against the map's keys.
