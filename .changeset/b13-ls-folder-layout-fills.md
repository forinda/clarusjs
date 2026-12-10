---
'@clarusjs/language-server': patch
---

A page's top-level `@slot('x') { … }` fill for a slot of its folder layout (`+layout.tscl` in its folder or above) no longer shows "@slot only works directly inside a component tag": the server checks a page's fills against its folder layouts, as the build and `clarusjs check` do. An island page (one with its own script) still can't fill its layouts' slots: the editor now shows that error instead. Config layouts (the plugin's `layouts` option) aren't read, as the editor doesn't load the Vite config.
