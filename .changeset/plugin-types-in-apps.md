---
'clarusjs': minor
'@clarusjs/create-plugin': patch
---

What plugins provide is typed in the app with no import of its own: the build, the dev server and `clarusjs check` write `.clarusjs/plugins.d.ts`, which imports each module a plugin provides, so the `declare module` blocks there type `app` and `useLocals()`. Add it to your tsconfig's `include` with the other `.clarusjs/` files. `clarusjs check` now runs the plugins' setup to find those modules; a setup that throws there is reported and the rest still checks. Generated plugins declare each value's type in its maker module. A plugin's env contract that an app also extends (`defineEnv({ extends: [notesEnv] })`) no longer clashes with itself when its module is loaded twice, once by package name and once by path. A key declared again by the same owner is one declaration. The generator no longer writes an empty "writes its files" test for a plugin without hooks or an adapter.
