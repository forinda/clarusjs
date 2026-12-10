---
'clarusjs': patch
---

`clarusjs check` wraps each page in its folder layouts (`+layout.tscl`), as the build does, so a page's top-level `@slot('x') { … }` fill for its layout's slot is no longer reported as "@slot only works directly inside a component tag", and its fill parameters are typed by the layout's slot. `check()` takes the plugin's `layouts` option for config layouts too.
