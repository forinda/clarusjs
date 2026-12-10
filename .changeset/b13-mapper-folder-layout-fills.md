---
'clarusjs': patch
---

The TypeScript content mapper (`clarusjs mapper`, the editor's TypeScript for `.tscl`) wraps each page in its folder layouts (`+layout.tscl` in its folder or above), as `clarusjs check` does: a page's top-level `@slot('x') { … }` fill is checked against its layout's slots, so a fill for a slot the layout doesn't have is an error in the editor, and fill parameters are typed by the layout's slot. Config layouts (the plugin's `layouts` option) aren't read, as the mapper doesn't load the Vite config.
