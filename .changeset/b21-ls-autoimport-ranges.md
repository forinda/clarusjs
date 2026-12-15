---
'@clarusjs/language-server': patch
---

Components used by name (no `@import`) no longer produce ranges at character -1: moving or renaming a `.tscl` file no longer writes an edit at -1 (which could corrupt the file), Find All References on a by-name tag lists its tags in every file that uses it, and a cursor at the start of a file is no longer taken for a by-name component's import name. Renaming a by-name tag is refused, as its name comes from its file. A tag that a file's explicit import names in kebab case (`@import InfoBox …` → `<info-box>`) is that import's, not a by-name component's of the same name, as the compiler resolves it.
